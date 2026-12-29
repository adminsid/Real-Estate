import type { D1Database } from '@cloudflare/workers-types'
import { CURRENT_SOP_REVISION } from '../../src/domain/hr-org'

// Keep every filter in one WHERE clause so rows and pagination totals agree.
export function hrDirectoryQuery(url: URL, tenantId: string) {
  const integer = (key: string, fallback: number, max: number) => {
    const value = Number(url.searchParams.get(key))
    return Number.isSafeInteger(value) && value > 0 ? Math.min(value, max) : fallback
  }
  const page = integer('page', 1, 1000000)
  const limit = integer('limit', 50, 100)
  const params: (string | number)[] = [tenantId]
  const clauses = ['u.tenant_id = ?']
  if (url.searchParams.get('team') === '1')
    clauses.push("u.role IN ('salesperson','broker','assistant')")
  const search = url.searchParams.get('q')?.trim()
  if (search) {
    clauses.push('(u.name LIKE ? OR u.email LIKE ? OR u.license_number LIKE ?)')
    params.push(...Array(3).fill(`%${search}%`))
  }
  const role = url.searchParams.get('role')
  if (role && ['admin', 'broker', 'salesperson', 'assistant', 'vendor', 'partner'].includes(role)) {
    clauses.push('u.role = ?')
    params.push(role)
  }
  const access = url.searchParams.get('access')
  if (access === 'enabled' || access === 'disabled') {
    clauses.push('u.is_active = ?')
    params.push(access === 'enabled' ? 1 : 0)
  }
  if (access === 'unclaimed') clauses.push("substr(u.email,1,10) = 'unclaimed_'")
  const kind = url.searchParams.get('workflow')
  const status = url.searchParams.get('stage')
  if (
    (kind === 'onboarding' || kind === 'offboarding') &&
    ['not_started', 'in_progress', 'complete'].includes(status || '')
  ) {
    const workflow = `SELECT 1 FROM hr_agent_workflows w WHERE w.tenant_id=u.tenant_id AND w.user_id=u.id AND w.workflow=?`
    const complete = `(SELECT COUNT(*) FROM json_each(w.steps_json)) = 5`
    if (status === 'not_started')
      clauses.push(`NOT EXISTS (${workflow} AND w.started_at IS NOT NULL)`)
    else
      clauses.push(
        `EXISTS (${workflow} AND w.started_at IS NOT NULL AND ${status === 'complete' ? complete : `NOT (${complete})`})`
      )
    params.push(kind)
  }
  const where = clauses.join(' AND ')
  const sort =
    url.searchParams.get('sort') === 'name'
      ? 'u.name COLLATE NOCASE, u.id'
      : 'u.created_at DESC, u.id'
  return {
    rows: `SELECT u.* FROM users u WHERE ${where} ORDER BY ${sort} LIMIT ? OFFSET ?`,
    count: `SELECT COUNT(*) as cnt FROM users u WHERE ${where}`,
    params,
    page,
    limit,
    offset: (page - 1) * limit,
  }
}

export function buildFtsPrefixQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/[^a-zA-Z0-9@_.-]/g, ''))
    .filter((token) => token.length >= 2)
    .slice(0, 6)
  if (!tokens.length) return null
  return tokens.map((token) => `"${token.replace(/"/g, '')}"*`).join(' AND ')
}

export async function hasHrExtendedTables(db: D1Database): Promise<boolean> {
  try {
    const row = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hr_member_profiles'")
      .first<{ name?: string }>()
    return Boolean(row?.name)
  } catch {
    return false
  }
}

export interface EnhancedDirectoryOptions {
  useFts?: boolean
  sopRevision?: string
  currentYear?: number
  scopeClause?: string | null
  scopeParams?: string[]
}

// Scale-ready query builder joining hr_member_profiles, hr_offices, and hr_teams
// with FTS5 search, materialized compliance/workflow filters, and exception pills.
export function hrEnhancedDirectoryQuery(
  url: URL,
  tenantId: string,
  options: EnhancedDirectoryOptions = {}
) {
  const integer = (key: string, fallback: number, max: number) => {
    const value = Number(url.searchParams.get(key))
    return Number.isSafeInteger(value) && value > 0 ? Math.min(value, max) : fallback
  }
  const page = integer('page', 1, 1000000)
  const limit = integer('limit', 50, 100)
  const params: (string | number)[] = [tenantId]
  const clauses = ['u.tenant_id = ?']
  const sopRevision = options.sopRevision || CURRENT_SOP_REVISION
  const currentYear = options.currentYear || new Date().getUTCFullYear()

  if (url.searchParams.get('team') === '1') {
    clauses.push("u.role IN ('salesperson','broker','assistant')")
  }

  if (options.scopeClause) {
    clauses.push(options.scopeClause)
    if (options.scopeParams?.length) params.push(...options.scopeParams)
  }

  const search = url.searchParams.get('q')?.trim()
  if (search) {
    const ftsQuery = options.useFts ? buildFtsPrefixQuery(search) : null
    if (ftsQuery) {
      clauses.push(
        '(p.seq IN (SELECT rowid FROM hr_people_search WHERE hr_people_search MATCH ?) OR u.name LIKE ? OR u.email LIKE ? OR u.license_number LIKE ?)'
      )
      params.push(ftsQuery, `%${search}%`, `%${search}%`, `%${search}%`)
    } else {
      clauses.push(
        "(u.name LIKE ? OR u.email LIKE ? OR u.license_number LIKE ? OR COALESCE(o.name,'') LIKE ? OR COALESCE(tm.name,'') LIKE ?)"
      )
      params.push(...Array(5).fill(`%${search}%`))
    }
  }

  const role = url.searchParams.get('role')
  if (role && ['admin', 'broker', 'salesperson', 'assistant', 'vendor', 'partner'].includes(role)) {
    clauses.push('u.role = ?')
    params.push(role)
  }

  const access = url.searchParams.get('access')
  if (access === 'enabled' || access === 'disabled') {
    clauses.push('u.is_active = ?')
    params.push(access === 'enabled' ? 1 : 0)
  }
  if (access === 'unclaimed') clauses.push("substr(u.email,1,10) = 'unclaimed_'")

  const officeId = url.searchParams.get('office_id')?.trim()
  if (officeId) {
    if (officeId === 'unassigned') clauses.push('p.office_id IS NULL')
    else {
      clauses.push('p.office_id = ?')
      params.push(officeId)
    }
  }

  const teamId = url.searchParams.get('team_id')?.trim()
  if (teamId) {
    if (teamId === 'unassigned') clauses.push('p.primary_team_id IS NULL')
    else {
      clauses.push('p.primary_team_id = ?')
      params.push(teamId)
    }
  }

  const tier = url.searchParams.get('tier')?.trim()
  if (tier && ['new_licensee', 'team_leader', 'expert_agent', 'pro', 'elite', 'staff'].includes(tier)) {
    clauses.push('p.career_tier = ?')
    params.push(tier)
  }

  const dosStatus = url.searchParams.get('dos_status')?.trim()
  if (
    dosStatus &&
    ['verified', 'expiring_soon', 'expired', 'missing_from_dos', 'license_mismatch', 'untracked'].includes(
      dosStatus
    )
  ) {
    clauses.push("COALESCE(p.dos_status, 'untracked') = ?")
    params.push(dosStatus)
  }

  if (url.searchParams.get('sop_missing') === '1') {
    clauses.push("COALESCE(p.sop_revision_ack, '') != ?")
    params.push(sopRevision)
  }

  const exception = url.searchParams.get('exception')?.trim()
  if (exception === 'expiring_soon') {
    clauses.push(
      "u.is_active = 1 AND (p.dos_status = 'expiring_soon' OR (u.license_expiration_date IS NOT NULL AND u.license_expiration_date >= date('now') AND u.license_expiration_date <= date('now', '+60 days')))"
    )
  } else if (exception === 'expired') {
    clauses.push(
      "u.is_active = 1 AND (p.dos_status = 'expired' OR (u.license_expiration_date IS NOT NULL AND u.license_expiration_date < date('now')))"
    )
  } else if (exception === 'dos_drift') {
    clauses.push("u.is_active = 1 AND p.dos_status IN ('missing_from_dos', 'license_mismatch')")
  } else if (exception === 'missing_sop') {
    clauses.push("u.is_active = 1 AND COALESCE(p.sop_revision_ack, '') != ?")
    params.push(sopRevision)
  } else if (exception === 'stuck_onboarding') {
    clauses.push(
      "u.is_active = 1 AND p.onboarding_status = 'in_progress' AND p.onboarding_started_at IS NOT NULL AND p.onboarding_started_at <= datetime('now', '-7 days')"
    )
  } else if (exception === 'training_incomplete') {
    clauses.push("u.is_active = 1 AND COALESCE(p.training_year_completed, 0) < ?")
    params.push(currentYear)
  }

  const kind = url.searchParams.get('workflow')
  const stage = url.searchParams.get('stage')
  if (
    (kind === 'onboarding' || kind === 'offboarding') &&
    ['not_started', 'in_progress', 'complete'].includes(stage || '')
  ) {
    const col = kind === 'onboarding' ? 'p.onboarding_status' : 'p.offboarding_status'
    clauses.push(`COALESCE(${col}, 'not_started') = ?`)
    params.push(stage!)
  }

  const cursor = url.searchParams.get('cursor')?.trim()
  const sortMode = url.searchParams.get('sort') === 'name' ? 'name' : 'created'
  const whereBeforeCursor = clauses.join(' AND ')
  const countParams = [...params]

  if (cursor) {
    const sep = cursor.indexOf('|')
    if (sep > 0) {
      const cursorVal = cursor.slice(0, sep)
      const cursorId = cursor.slice(sep + 1)
      if (sortMode === 'name') {
        clauses.push('(lower(u.name) > lower(?) OR (lower(u.name) = lower(?) AND u.id > ?))')
        params.push(cursorVal, cursorVal, cursorId)
      } else {
        clauses.push('(u.created_at < ? OR (u.created_at = ? AND u.id > ?))')
        params.push(cursorVal, cursorVal, cursorId)
      }
    }
  }

  const where = clauses.join(' AND ')
  const orderBy = sortMode === 'name' ? 'u.name COLLATE NOCASE, u.id' : 'u.created_at DESC, u.id'
  const fromJoin = `
    FROM users u
    LEFT JOIN hr_member_profiles p ON p.user_id = u.id AND p.tenant_id = u.tenant_id
    LEFT JOIN hr_offices o ON o.id = p.office_id AND o.tenant_id = u.tenant_id
    LEFT JOIN hr_teams tm ON tm.id = p.primary_team_id AND tm.tenant_id = u.tenant_id
  `

  return {
    rows: `SELECT u.*,
        p.office_id AS hr_office_id,
        o.name AS hr_office_name,
        p.primary_team_id AS hr_team_id,
        tm.name AS hr_team_name,
        COALESCE(p.worker_classification, '1099_contractor') AS hr_worker_classification,
        p.career_tier AS hr_career_tier,
        p.role_kb_slug AS hr_role_kb_slug,
        COALESCE(p.dos_status, 'untracked') AS hr_dos_status,
        p.dos_license_type AS hr_dos_license_type,
        p.dos_last_synced_at AS hr_dos_last_synced_at,
        p.sop_revision_ack AS hr_sop_revision_ack,
        p.sop_acknowledged_at AS hr_sop_acknowledged_at,
        COALESCE(p.w9_status, 'missing') AS hr_w9_status,
        COALESCE(p.ica_status, 'missing') AS hr_ica_status,
        COALESCE(p.media_release_status, 'missing') AS hr_media_release_status,
        COALESCE(p.onboarding_status, 'not_started') AS hr_onboarding_status,
        p.onboarding_started_at AS hr_onboarding_started_at,
        COALESCE(p.offboarding_status, 'not_started') AS hr_offboarding_status,
        p.training_year_completed AS hr_training_year_completed,
        COALESCE(p.training_hours_ytd, 0) AS hr_training_hours_ytd,
        p.last_coaching_at AS hr_last_coaching_at,
        p.next_coaching_due AS hr_next_coaching_due,
        COALESCE(p.revision, 1) AS hr_profile_revision
      ${fromJoin}
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ?${cursor ? '' : ' OFFSET ?'}`,
    count: `SELECT COUNT(*) as cnt ${fromJoin} WHERE ${whereBeforeCursor}`,
    params,
    countParams,
    usesCursor: Boolean(cursor),
    sortMode,
    page,
    limit,
    offset: (page - 1) * limit,
  }
}
