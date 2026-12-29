import type { Env } from '../index'
import type { AuthSession } from './auth'
import {
  buildHrOnboardingProgress,
  type OnboardingSignals,
  type UserOnboardingState,
} from '../../src/domain/onboarding'

const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
const ok = (data: unknown) => json({ success: true, data })
const err = (error: string, status = 400) =>
  json({ success: false, error }, status)

interface StoredOnboardingPrefs {
  dismissed?: boolean
  completedSteps?: string[]
  dismissedTips?: string[]
}

function parseDisplayPrefs(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function readStoredOnboarding(prefs: Record<string, unknown>): Required<StoredOnboardingPrefs> {
  const raw = prefs.onboarding
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { dismissed: false, completedSteps: [], dismissedTips: [] }
  }
  const rec = raw as Record<string, unknown>
  return {
    dismissed: Boolean(rec.dismissed),
    completedSteps: Array.isArray(rec.completedSteps)
      ? rec.completedSteps.filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0,
        )
      : [],
    dismissedTips: Array.isArray(rec.dismissedTips)
      ? rec.dismissedTips.filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0,
        )
      : [],
  }
}

async function safeCount(
  env: Env,
  sql: string,
  args: unknown[],
): Promise<number> {
  try {
    const row = await env.DB.prepare(sql)
      .bind(...args)
      .first<{ cnt?: number }>()
    return Number(row?.cnt || 0)
  } catch {
    return 0
  }
}

async function safeHrWorkflow(env: Env, tenantId: string, userId: string) {
  try {
    const row = await env.DB.prepare(
      `SELECT status, started_at, steps_json
       FROM hr_agent_workflows
       WHERE tenant_id = ? AND user_id = ? AND workflow = 'onboarding'`,
    )
      .bind(tenantId, userId)
      .first<{
        status: string | null
        started_at: string | null
        steps_json: string | null
      }>()
    return buildHrOnboardingProgress(row || null)
  } catch {
    return null
  }
}

export async function handleUserOnboarding(
  request: Request,
  env: Env,
  session: AuthSession,
): Promise<Response> {
  const method = request.method

  if (method === 'GET') {
    const [settingsRow, userRow, hrOnboarding] = await Promise.all([
      env.DB.prepare('SELECT display_prefs FROM user_settings WHERE user_id = ?')
        .bind(session.userId)
        .first<{ display_prefs: string | null }>()
        .catch(() => null),
      env.DB.prepare(
        'SELECT avatar_url, phone FROM users WHERE id = ? AND tenant_id = ?',
      )
        .bind(session.userId, session.tenantId)
        .first<{ avatar_url: string | null; phone: string | null }>()
        .catch(() => null),
      safeHrWorkflow(env, session.tenantId, session.userId),
    ])

    const prefs = parseDisplayPrefs(settingsRow?.display_prefs)
    const stored = readStoredOnboarding(prefs)
    const isManager = ['admin', 'broker'].includes(session.role)
    const nowIso = new Date().toISOString()

    const [
      personalContacts,
      personalBookmarks,
      ownProjects,
      acceptedMemberships,
      pendingInvitations,
      pendingReviews,
      networkCount,
      activeTeamCount,
    ] = await Promise.all([
      safeCount(
        env,
        'SELECT COUNT(*) AS cnt FROM directory_cards WHERE tenant_id = ? AND (created_by = ? OR assigned_to = ?) AND archived = 0',
        [session.tenantId, session.userId, session.userId],
      ),
      safeCount(
        env,
        "SELECT COUNT(*) AS cnt FROM workspace_bookmarks WHERE tenant_id = ? AND owner_user_id = ? AND scope = 'personal'",
        [session.tenantId, session.userId],
      ),
      safeCount(
        env,
        'SELECT COUNT(*) AS cnt FROM operations_projects WHERE tenant_id = ? AND owner_user_id = ?',
        [session.tenantId, session.userId],
      ),
      safeCount(
        env,
        "SELECT COUNT(*) AS cnt FROM operations_project_members WHERE tenant_id = ? AND user_id = ? AND state = 'accepted'",
        [session.tenantId, session.userId],
      ),
      safeCount(
        env,
        "SELECT COUNT(*) AS cnt FROM operations_project_members WHERE tenant_id = ? AND user_id = ? AND state = 'pending' AND expires_at > ?",
        [session.tenantId, session.userId, nowIso],
      ),
      isManager
        ? safeCount(
            env,
            "SELECT COUNT(*) AS cnt FROM operations_project_tasks t JOIN operations_projects p ON p.id=t.project_id AND p.tenant_id=t.tenant_id WHERE p.tenant_id = ? AND p.status NOT IN ('Complete','Paused') AND t.status = 'in_review'",
            [session.tenantId],
          )
        : Promise.resolve(0),
      safeCount(
        env,
        'SELECT COUNT(*) AS cnt FROM network_connections WHERE tenant_id = ?',
        [session.tenantId],
      ),
      isManager
        ? safeCount(
            env,
            'SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ? AND is_active = 1',
            [session.tenantId],
          )
        : Promise.resolve(1),
    ])

    const customizedDashboard = Boolean(
      (prefs.dashboardLayout && typeof prefs.dashboardLayout === 'object') ||
        (Array.isArray(prefs.pinnedApps) && prefs.pinnedApps.length > 0),
    )

    const signals: OnboardingSignals = {
      hasAvatar: Boolean(userRow?.avatar_url && userRow.avatar_url.trim()),
      hasPhone: Boolean(userRow?.phone && userRow.phone.trim()),
      hasContacts: personalContacts > 0,
      hasBookmarks: personalBookmarks > 0,
      hasProjects: ownProjects > 0 || acceptedMemberships > 0,
      hasAcceptedProjects: acceptedMemberships > 0,
      pendingInvitations,
      pendingReviews,
      hasNetwork: networkCount > 0,
      customizedDashboard,
      activeTeamCount,
    }

    const payload: UserOnboardingState = {
      role: session.role,
      dismissed: stored.dismissed,
      completedSteps: stored.completedSteps,
      dismissedTips: stored.dismissedTips,
      signals,
      hrOnboarding,
    }
    return ok(payload)
  }

  if (method === 'PUT') {
    let body: Record<string, unknown>
    try {
      body = (await request.json()) as Record<string, unknown>
    } catch {
      return err('Invalid JSON body', 400)
    }

    const row = await env.DB.prepare(
      'SELECT display_prefs FROM user_settings WHERE user_id = ?',
    )
      .bind(session.userId)
      .first<{ display_prefs: string | null }>()

    const prefs = parseDisplayPrefs(row?.display_prefs)
    const current = readStoredOnboarding(prefs)

    if (body.reset === true) {
      current.dismissed = false
    }
    if (body.resetOnboarding === true) {
      current.dismissed = false
      current.completedSteps = []
    }
    if (body.resetTips === true) {
      current.dismissedTips = []
    }
    if (typeof body.dismissed === 'boolean') {
      current.dismissed = body.dismissed
    }
    if (typeof body.completeStep === 'string' && body.completeStep.trim()) {
      const id = body.completeStep.trim().slice(0, 64)
      if (!current.completedSteps.includes(id)) {
        current.completedSteps = [...current.completedSteps, id].slice(0, 32)
      }
    }
    if (typeof body.uncompleteStep === 'string' && body.uncompleteStep.trim()) {
      const id = body.uncompleteStep.trim()
      current.completedSteps = current.completedSteps.filter((s) => s !== id)
    }
    if (typeof body.dismissTip === 'string' && body.dismissTip.trim()) {
      const tip = body.dismissTip.trim().slice(0, 64)
      if (!current.dismissedTips.includes(tip)) {
        current.dismissedTips = [...current.dismissedTips, tip].slice(0, 50)
      }
    }

    prefs.onboarding = current
    await env.DB.prepare(
      `INSERT INTO user_settings (user_id, display_prefs, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         display_prefs = excluded.display_prefs,
         updated_at = datetime('now')`,
    )
      .bind(session.userId, JSON.stringify(prefs))
      .run()

    return ok(current)
  }

  return err('Method not allowed', 405)
}
