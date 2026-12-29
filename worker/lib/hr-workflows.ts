import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'
import { HR_STEPS, emptyHRWorkflow, hrProgress, type HRWorkflow, type HRWorkflowAction, type HRWorkflowKind, type HRWorkflows } from '../../src/domain/hr-workflow'
import type { HRScope } from '../../src/domain/hr-org'
import { canAccessUserInScope, hrScopePeopleFilter } from './hr-scope'

interface WorkflowRow {
  user_id: string
  workflow: HRWorkflowKind
  revision: number
  started_at: string | null
  steps_json: string
  updated_at: string | null
  updated_by: string | null
}

const respond = (data: unknown, status = 200) => Response.json(
  status < 400 ? { success: true, data } : { success: false, error: data },
  { status, headers: { 'Cache-Control': 'no-store' } },
)

function decode(row: WorkflowRow): HRWorkflow {
  return { revision: row.revision, startedAt: row.started_at, steps: JSON.parse(row.steps_json), updatedAt: row.updated_at, updatedBy: row.updated_by }
}

function validAction(value: unknown, workflow: HRWorkflowKind): value is HRWorkflowAction {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const input = value as Record<string, unknown>
  if (!Number.isSafeInteger(input.revision) || Number(input.revision) < 0) return false
  const stepIds: readonly string[] = HR_STEPS[workflow].map(step => step.id)
  if (input.action === 'start' || input.action === 'reset') return true
  if (input.action === 'step') return typeof input.stepId === 'string' && stepIds.includes(input.stepId) && typeof input.completed === 'boolean'
  if (input.action === 'import') return Array.isArray(input.completedSteps) && input.completedSteps.length <= stepIds.length && input.completedSteps.every(step => typeof step === 'string' && stepIds.includes(step))
  return false
}

async function hasMaterializedWorkflowColumns(db: D1Database): Promise<boolean> {
  try {
    const info = await db.prepare('PRAGMA table_info(hr_agent_workflows)').all<{ name: string }>()
    return info.results.some((col) => col.name === 'completed_steps')
  } catch {
    return false
  }
}

async function syncProfileWorkflowStatus(
  db: D1Database,
  tenantId: string,
  userId: string,
  kind: HRWorkflowKind,
  next: HRWorkflow,
  actorId: string
): Promise<void> {
  try {
    const table = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hr_member_profiles'")
      .first<{ name?: string }>()
    if (!table?.name) return
    const progress = hrProgress(next, kind)
    const now = next.updatedAt || new Date().toISOString()
    await db
      .prepare('INSERT OR IGNORE INTO hr_member_profiles (tenant_id, user_id, updated_by) VALUES (?, ?, ?)')
      .bind(tenantId, userId, actorId)
      .run()
    if (kind === 'onboarding') {
      await db
        .prepare(`UPDATE hr_member_profiles
          SET onboarding_status = ?,
              onboarding_started_at = ?,
              onboarding_completed_at = ?,
              w9_status = CASE WHEN ? = 1 AND w9_status = 'missing' THEN 'on_file' ELSE w9_status END,
              ica_status = CASE WHEN ? = 1 THEN 'signed' ELSE ica_status END,
              media_release_status = CASE WHEN ? = 1 THEN 'signed' ELSE media_release_status END,
              sop_revision_ack = CASE WHEN ? = 1 AND COALESCE(sop_revision_ack, '') = '' THEN '2.0' ELSE sop_revision_ack END,
              sop_acknowledged_at = CASE WHEN ? = 1 AND sop_acknowledged_at IS NULL THEN ? ELSE sop_acknowledged_at END,
              updated_at = ?, updated_by = ?
          WHERE tenant_id = ? AND user_id = ?`)
        .bind(
          progress.status,
          next.startedAt,
          progress.status === 'complete' ? now : null,
          next.steps.w9 ? 1 : 0,
          next.steps.ica ? 1 : 0,
          next.steps.media_release ? 1 : 0,
          next.steps.sop_ack ? 1 : 0,
          next.steps.sop_ack ? 1 : 0,
          next.steps.sop_ack?.completedAt || now,
          now,
          actorId,
          tenantId,
          userId
        )
        .run()
    } else {
      await db
        .prepare(`UPDATE hr_member_profiles
          SET offboarding_status = ?, updated_at = ?, updated_by = ?
          WHERE tenant_id = ? AND user_id = ?`)
        .bind(progress.status, now, actorId, tenantId, userId)
        .run()
    }
  } catch {
    // Non-fatal in minimal test fixtures
  }
}

export async function handleHRWorkflows(
  request: Request,
  db: D1Database,
  session: AuthSession,
  scope?: HRScope
): Promise<Response> {
  if (scope) {
    if (!scope.canReadWorkflows) return respond('HR workflow access denied', 403)
    if (request.method !== 'GET' && !scope.canWriteWorkflows) {
      return respond('HR workflow write permission is required', 403)
    }
  } else if (!['admin', 'broker'].includes(session.role)) {
    return respond('HR access requires broker or admin role', 403)
  }
  const path = new URL(request.url).pathname
  if (path === '/api/hr/workflows' && request.method === 'GET') {
    const ids = new URL(request.url).searchParams.get('user_ids')?.split(',').filter(Boolean).slice(0, 100)
    const scopeFilter = hrScopePeopleFilter(scope, 'p')
    const joinProfiles = scopeFilter.clause
      ? ' JOIN hr_member_profiles p ON p.user_id=w.user_id AND p.tenant_id=w.tenant_id'
      : ''
    const extraWhere = scopeFilter.clause ? ` AND ${scopeFilter.clause}` : ''
    const rows = await db
      .prepare(
        `SELECT w.* FROM hr_agent_workflows w JOIN users u ON u.id=w.user_id AND u.tenant_id=w.tenant_id${joinProfiles}
         WHERE w.tenant_id=? AND u.role IN ('salesperson','broker','assistant')${ids?.length ? ` AND w.user_id IN (${ids.map(() => '?').join(',')})` : ''}${extraWhere}`
      )
      .bind(session.tenantId, ...(ids || []), ...scopeFilter.params)
      .all<WorkflowRow>()
    const workflows: HRWorkflows = {}
    for (const row of rows.results) {
      workflows[row.user_id] ||= {}
      workflows[row.user_id][row.workflow] = decode(row)
    }
    const editors: Record<string,string> = {}
    if (ids?.length === 1) {
      const authors = new Set<string>()
      for (const row of rows.results) {
        const value = decode(row)
        if (value.updatedBy) authors.add(value.updatedBy)
        for (const step of Object.values(value.steps)) authors.add(step.completedBy)
      }
      const authorIds = [...authors].slice(0,100)
      if (authorIds.length) {
        const people = await db.prepare(`SELECT id,name FROM users WHERE tenant_id=? AND id IN (${authorIds.map(() => '?').join(',')})`).bind(session.tenantId,...authorIds).all<{ id: string; name: string }>()
        for (const person of people.results) editors[person.id] = person.name
      }
    }
    return respond({ workflows, editors })
  }

  const match = path.match(/^\/api\/hr\/workflows\/([^/]+)\/(onboarding|offboarding)$/)
  if (!match || request.method !== 'PATCH') return respond('Not found', 404)
  const userId = match[1]
  const kind = match[2] as HRWorkflowKind
  const target = await db.prepare("SELECT id FROM users WHERE id=? AND tenant_id=? AND role IN ('salesperson','broker','assistant')")
    .bind(userId, session.tenantId).first<{ id: string }>()
  if (!target) return respond('Team member not found', 404)
  if (scope && !(await canAccessUserInScope(db, session.tenantId, userId, scope))) {
    return respond('Team member is outside your managed HR scope', 403)
  }
  if (Number(request.headers.get('Content-Length') || 0) > 8192) return respond('Request too large', 413)
  let action: unknown
  try { action = await request.json() } catch { return respond('Invalid JSON', 400) }
  if (!validAction(action, kind)) return respond('Invalid workflow action', 400)

  const row = await db.prepare('SELECT * FROM hr_agent_workflows WHERE tenant_id=? AND user_id=? AND workflow=?')
    .bind(session.tenantId, userId, kind).first<WorkflowRow>()
  const current = row ? decode(row) : emptyHRWorkflow()
  if (current.revision !== action.revision) return respond('This checklist changed. Refresh it before saving again.', 409)
  if (action.action === 'import' && current.revision !== 0) return respond('Shared progress already exists. Browser progress cannot overwrite it.', 409)
  if (action.action === 'step' && !current.startedAt) return respond('Start this workflow before completing its steps.', 400)

  const now = new Date().toISOString()
  const steps = { ...current.steps }
  let startedAt = current.startedAt
  if (action.action === 'reset') {
    for (const key of Object.keys(steps)) delete steps[key]
    startedAt = null
  } else if (action.action === 'step') {
    if (action.completed) steps[action.stepId] = { completedAt: now, completedBy: session.userId, source: 'manual' }
    else delete steps[action.stepId]
  } else {
    startedAt ||= now
    if (action.action === 'import') for (const key of action.completedSteps) {
      steps[key] = { completedAt: now, completedBy: session.userId, source: 'browser_import' }
    }
  }
  const next: HRWorkflow = { revision: current.revision + 1, startedAt, steps, updatedAt: now, updatedBy: session.userId }
  const progress = hrProgress(next, kind)
  const materialized = await hasMaterializedWorkflowColumns(db)

  const result = materialized
    ? await db.prepare(`INSERT INTO hr_agent_workflows(tenant_id,user_id,workflow,revision,started_at,steps_json,updated_at,updated_by,completed_steps,total_steps,status)
        VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,user_id,workflow) DO UPDATE SET
        revision=excluded.revision,started_at=excluded.started_at,steps_json=excluded.steps_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by,
        completed_steps=excluded.completed_steps,total_steps=excluded.total_steps,status=excluded.status
        WHERE hr_agent_workflows.revision=?`)
        .bind(session.tenantId, userId, kind, next.revision, startedAt, JSON.stringify(steps), now, session.userId, progress.completed, progress.total, progress.status, action.revision).run()
    : await db.prepare(`INSERT INTO hr_agent_workflows(tenant_id,user_id,workflow,revision,started_at,steps_json,updated_at,updated_by)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,user_id,workflow) DO UPDATE SET
        revision=excluded.revision,started_at=excluded.started_at,steps_json=excluded.steps_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by
        WHERE hr_agent_workflows.revision=?`)
        .bind(session.tenantId, userId, kind, next.revision, startedAt, JSON.stringify(steps), now, session.userId, action.revision).run()

  if (result.meta.changes !== 1) return respond('This checklist changed. Refresh it before saving again.', 409)
  await syncProfileWorkflowStatus(db, session.tenantId, userId, kind, next, session.userId)
  return respond({ workflow: next })
}
