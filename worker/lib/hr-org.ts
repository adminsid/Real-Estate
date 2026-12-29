import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'
import { newId } from './crypto'
import {
  CAREER_TIERS,
  COACHING_PROGRAMS,
  CURRENT_SOP_REVISION,
  DOS_STATUSES,
  TRAINING_SOURCES,
  WORKER_CLASSIFICATIONS,
  type HRCoachingNote,
  type HRMemberProfile,
  type HROffice,
  type HRSummary,
  type HRTeam,
  type HRTrainingRecord,
} from '../../src/domain/hr-org'

const respond = (data: unknown, status = 200) =>
  Response.json(status < 400 ? { success: true, data } : { success: false, error: data }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `team-${Date.now()}`
  )
}

function isoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
}

function defaultRoleKbSlug(role: string): string | null {
  switch (role) {
    case 'broker':
      return 'people/roles/broker-of-record'
    case 'salesperson':
      return 'people/roles/licensed-agent'
    case 'assistant':
      return 'people/roles/office-admin'
    case 'admin':
      return 'people/roles/ceo'
    default:
      return null
  }
}

export async function ensureMemberProfile(
  db: D1Database,
  tenantId: string,
  userId: string,
  actorId?: string
): Promise<number | null> {
  try {
    const existing = await db
      .prepare('SELECT seq FROM hr_member_profiles WHERE tenant_id = ? AND user_id = ?')
      .bind(tenantId, userId)
      .first<{ seq: number }>()
    if (existing) return existing.seq

    const user = await db
      .prepare('SELECT role, license_number, license_expiration_date FROM users WHERE id = ? AND tenant_id = ?')
      .bind(userId, tenantId)
      .first<{ role: string; license_number: string | null; license_expiration_date: string | null }>()
    if (!user) return null

    const primaryOffice = await db
      .prepare('SELECT id FROM hr_offices WHERE tenant_id = ? AND is_primary = 1 AND is_active = 1 LIMIT 1')
      .bind(tenantId)
      .first<{ id: string }>()

    const classification =
      user.role === 'assistant'
        ? 'va_contractor'
        : user.role === 'admin'
          ? 'w2_employee'
          : '1099_contractor'

    let dosStatus = 'untracked'
    if (user.license_number?.trim() && user.license_expiration_date) {
      const today = new Date().toISOString().slice(0, 10)
      const plus60 = new Date(Date.now() + 60 * 86400 * 1000).toISOString().slice(0, 10)
      dosStatus =
        user.license_expiration_date < today
          ? 'expired'
          : user.license_expiration_date <= plus60
            ? 'expiring_soon'
            : 'verified'
    }

    await db
      .prepare(
        `INSERT OR IGNORE INTO hr_member_profiles (
          tenant_id, user_id, office_id, worker_classification, role_kb_slug, dos_status, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        tenantId,
        userId,
        primaryOffice?.id || null,
        classification,
        defaultRoleKbSlug(user.role),
        dosStatus,
        actorId || null
      )
      .run()

    const created = await db
      .prepare('SELECT seq FROM hr_member_profiles WHERE tenant_id = ? AND user_id = ?')
      .bind(tenantId, userId)
      .first<{ seq: number }>()
    return created?.seq ?? null
  } catch {
    return null
  }
}

export async function syncHrSearchRow(db: D1Database, tenantId: string, userId: string): Promise<void> {
  try {
    const seq = await ensureMemberProfile(db, tenantId, userId)
    if (seq === null) return
    const row = await db
      .prepare(
        `SELECT p.seq, u.name, u.email, u.phone, u.license_number, u.title,
                o.name AS office_name, tm.name AS team_name
         FROM hr_member_profiles p
         JOIN users u ON u.id = p.user_id AND u.tenant_id = p.tenant_id
         LEFT JOIN hr_offices o ON o.id = p.office_id
         LEFT JOIN hr_teams tm ON tm.id = p.primary_team_id
         WHERE p.tenant_id = ? AND p.user_id = ?`
      )
      .bind(tenantId, userId)
      .first<{
        seq: number
        name: string | null
        email: string | null
        phone: string | null
        license_number: string | null
        title: string | null
        office_name: string | null
        team_name: string | null
      }>()
    if (!row) return
    await db.prepare('DELETE FROM hr_people_search WHERE rowid = ?').bind(row.seq).run()
    await db
      .prepare(
        `INSERT INTO hr_people_search(rowid, name, email, phone, license_number, title, office_name, team_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        row.seq,
        row.name || '',
        row.email || '',
        row.phone || '',
        row.license_number || '',
        row.title || '',
        row.office_name || '',
        row.team_name || ''
      )
      .run()
  } catch {
    // Graceful no-op when FTS table is absent in minimal test fixtures
  }
}

export async function recomputeTrainingRollup(
  db: D1Database,
  tenantId: string,
  userId: string
): Promise<void> {
  const year = new Date().getUTCFullYear()
  const yearPrefix = `${year}-`
  const stats = await db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(hours), 0) AS total_hours
       FROM hr_training_records
       WHERE tenant_id = ? AND user_id = ? AND completed_at LIKE ?`
    )
    .bind(tenantId, userId, `${yearPrefix}%`)
    .first<{ cnt: number; total_hours: number }>()
  const cnt = Number(stats?.cnt || 0)
  const totalHours = Number(stats?.total_hours || 0)
  await ensureMemberProfile(db, tenantId, userId)
  await db
    .prepare(
      `UPDATE hr_member_profiles
       SET training_hours_ytd = ?,
           training_year_completed = CASE WHEN ? > 0 THEN ? ELSE NULL END,
           updated_at = datetime('now')
       WHERE tenant_id = ? AND user_id = ?`
    )
    .bind(totalHours, cnt, year, tenantId, userId)
    .run()
}

export async function getHRSummary(db: D1Database, tenantId: string): Promise<HRSummary> {
  const currentYear = new Date().getUTCFullYear()
  const today = new Date().toISOString().slice(0, 10)

  const [peopleAgg, orgAgg, recAgg] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) AS total_active_team,
          SUM(CASE WHEN p.dos_status = 'expiring_soon'
            OR (u.license_expiration_date IS NOT NULL AND u.license_expiration_date >= date('now') AND u.license_expiration_date <= date('now', '+60 days'))
            THEN 1 ELSE 0 END) AS expiring_soon,
          SUM(CASE WHEN p.dos_status = 'expired'
            OR (u.license_expiration_date IS NOT NULL AND u.license_expiration_date < date('now'))
            THEN 1 ELSE 0 END) AS expired,
          SUM(CASE WHEN p.dos_status IN ('missing_from_dos', 'license_mismatch') THEN 1 ELSE 0 END) AS dos_drift,
          SUM(CASE WHEN COALESCE(p.sop_revision_ack, '') != ? THEN 1 ELSE 0 END) AS missing_sop,
          SUM(CASE WHEN p.onboarding_status = 'in_progress' AND p.onboarding_started_at IS NOT NULL AND p.onboarding_started_at <= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS stuck_onboarding,
          SUM(CASE WHEN u.role IN ('salesperson', 'broker') THEN 1 ELSE 0 END) AS training_eligible,
          SUM(CASE WHEN u.role IN ('salesperson', 'broker') AND COALESCE(p.training_year_completed, 0) >= ? THEN 1 ELSE 0 END) AS training_completed
         FROM users u
         LEFT JOIN hr_member_profiles p ON p.user_id = u.id AND p.tenant_id = u.tenant_id
         WHERE u.tenant_id = ? AND u.is_active = 1 AND u.role IN ('salesperson', 'broker', 'assistant')`
      )
      .bind(CURRENT_SOP_REVISION, currentYear, tenantId)
      .first<Record<string, number | null>>(),
    db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM hr_offices WHERE tenant_id = ? AND is_active = 1) AS offices_count,
          (SELECT COUNT(*) FROM hr_teams WHERE tenant_id = ? AND status = 'active') AS teams_count`
      )
      .bind(tenantId, tenantId)
      .first<{ offices_count: number; teams_count: number }>(),
    db
      .prepare(
        `SELECT
          SUM(CASE WHEN stage NOT IN ('joined', 'archived') THEN 1 ELSE 0 END) AS active_prospects,
          SUM(CASE WHEN stage NOT IN ('joined', 'archived') AND do_not_contact = 0 AND next_follow_up_at IS NOT NULL AND next_follow_up_at <= ? THEN 1 ELSE 0 END) AS follow_ups_due
         FROM hr_recruiting_prospects
         WHERE tenant_id = ?`
      )
      .bind(today, tenantId)
      .first<{ active_prospects: number | null; follow_ups_due: number | null }>()
      .catch(() => ({ active_prospects: 0, follow_ups_due: 0 })),
  ])

  const trainingEligible = Number(peopleAgg?.training_eligible || 0)
  const trainingCompleted = Number(peopleAgg?.training_completed || 0)
  return {
    totalActiveTeam: Number(peopleAgg?.total_active_team || 0),
    expiringSoon: Number(peopleAgg?.expiring_soon || 0),
    expired: Number(peopleAgg?.expired || 0),
    dosDrift: Number(peopleAgg?.dos_drift || 0),
    missingSop: Number(peopleAgg?.missing_sop || 0),
    stuckOnboarding: Number(peopleAgg?.stuck_onboarding || 0),
    trainingCompleted,
    trainingEligible,
    trainingPct: trainingEligible > 0 ? Math.round((trainingCompleted / trainingEligible) * 100) : 0,
    activeProspects: Number(recAgg?.active_prospects || 0),
    recruitingFollowUpsDue: Number(recAgg?.follow_ups_due || 0),
    officesCount: Number(orgAgg?.offices_count || 0),
    teamsCount: Number(orgAgg?.teams_count || 0),
    currentSopRevision: CURRENT_SOP_REVISION,
  }
}

export async function handleHROrg(
  request: Request,
  db: D1Database,
  session: AuthSession,
  canWrite: boolean
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method

  // GET /api/hr/summary
  if (path === '/api/hr/summary' && method === 'GET') {
    const summary = await getHRSummary(db, session.tenantId)
    return respond({ summary })
  }

  // ── Offices ────────────────────────────────────────────────────────────────
  if (path === '/api/hr/offices' && method === 'GET') {
    const rows = await db
      .prepare(
        `SELECT o.*,
          u.name AS manager_name,
          (SELECT COUNT(*) FROM hr_member_profiles p WHERE p.tenant_id = o.tenant_id AND p.office_id = o.id) AS member_count,
          (SELECT COUNT(*) FROM hr_teams t WHERE t.tenant_id = o.tenant_id AND t.office_id = o.id AND t.status = 'active') AS team_count
         FROM hr_offices o
         LEFT JOIN users u ON u.id = o.manager_user_id AND u.tenant_id = o.tenant_id
         WHERE o.tenant_id = ?
         ORDER BY o.is_primary DESC, o.is_active DESC, o.name COLLATE NOCASE`
      )
      .bind(session.tenantId)
      .all<HROffice>()
    return respond({ offices: rows.results })
  }

  if (path === '/api/hr/offices' && method === 'POST') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const body = await request.json<{
      name?: string
      code?: string
      dosLicenseNumber?: string
      addressLine1?: string
      city?: string
      state?: string
      zip?: string
      county?: string
      managerUserId?: string | null
      isPrimary?: boolean
    }>()
    const name = body.name?.trim()
    if (!name) return respond('Office name is required', 400)
    const dosLicense = body.dosLicenseNumber?.trim().toUpperCase() || null
    if (dosLicense) {
      const conflict = await db
        .prepare('SELECT id FROM hr_offices WHERE tenant_id = ? AND dos_license_number = ?')
        .bind(session.tenantId, dosLicense)
        .first()
      if (conflict) return respond('An office with this NY DOS license number already exists', 409)
    }
    const id = `off_${newId().replace(/-/g, '').slice(0, 12)}`
    if (body.isPrimary) {
      await db.prepare('UPDATE hr_offices SET is_primary = 0 WHERE tenant_id = ?').bind(session.tenantId).run()
    }
    await db
      .prepare(
        `INSERT INTO hr_offices (
          id, tenant_id, name, code, dos_license_number, address_line1, city, state, zip, county, manager_user_id, is_primary
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        name,
        body.code?.trim().toUpperCase() || null,
        dosLicense,
        body.addressLine1?.trim() || null,
        body.city?.trim() || null,
        body.state?.trim().toUpperCase() || 'NY',
        body.zip?.trim() || null,
        body.county?.trim() || null,
        body.managerUserId || null,
        body.isPrimary ? 1 : 0
      )
      .run()
    const office = await db
      .prepare('SELECT * FROM hr_offices WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HROffice>()
    return respond({ office }, 201)
  }

  const officeMatch = path.match(/^\/api\/hr\/offices\/([^/]+)$/)
  if (officeMatch && method === 'PUT') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const officeId = officeMatch[1]
    const existing = await db
      .prepare('SELECT id FROM hr_offices WHERE id = ? AND tenant_id = ?')
      .bind(officeId, session.tenantId)
      .first()
    if (!existing) return respond('Office not found', 404)
    const body = await request.json<{
      name?: string
      code?: string | null
      dosLicenseNumber?: string | null
      addressLine1?: string | null
      city?: string | null
      state?: string
      zip?: string | null
      county?: string | null
      managerUserId?: string | null
      isPrimary?: boolean
      isActive?: boolean
    }>()
    const name = body.name?.trim()
    if (!name) return respond('Office name is required', 400)
    const dosLicense = body.dosLicenseNumber?.trim().toUpperCase() || null
    if (dosLicense) {
      const conflict = await db
        .prepare('SELECT id FROM hr_offices WHERE tenant_id = ? AND dos_license_number = ? AND id != ?')
        .bind(session.tenantId, dosLicense, officeId)
        .first()
      if (conflict) return respond('Another office already uses this NY DOS license number', 409)
    }
    if (body.isPrimary) {
      await db.prepare('UPDATE hr_offices SET is_primary = 0 WHERE tenant_id = ?').bind(session.tenantId).run()
    }
    await db
      .prepare(
        `UPDATE hr_offices SET
          name = ?, code = ?, dos_license_number = ?, address_line1 = ?, city = ?, state = ?,
          zip = ?, county = ?, manager_user_id = ?, is_primary = COALESCE(?, is_primary),
          is_active = COALESCE(?, is_active), updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        name,
        body.code?.trim().toUpperCase() || null,
        dosLicense,
        body.addressLine1?.trim() || null,
        body.city?.trim() || null,
        body.state?.trim().toUpperCase() || 'NY',
        body.zip?.trim() || null,
        body.county?.trim() || null,
        body.managerUserId || null,
        body.isPrimary === undefined ? null : body.isPrimary ? 1 : 0,
        body.isActive === undefined ? null : body.isActive ? 1 : 0,
        officeId,
        session.tenantId
      )
      .run()
    const office = await db
      .prepare('SELECT * FROM hr_offices WHERE id = ? AND tenant_id = ?')
      .bind(officeId, session.tenantId)
      .first<HROffice>()
    return respond({ office })
  }

  // ── Teams ──────────────────────────────────────────────────────────────────
  if (path === '/api/hr/teams' && method === 'GET') {
    const officeId = url.searchParams.get('office_id')?.trim()
    const status = url.searchParams.get('status')?.trim()
    const clauses = ['t.tenant_id = ?']
    const params: string[] = [session.tenantId]
    if (officeId) {
      clauses.push('t.office_id = ?')
      params.push(officeId)
    }
    if (status && ['active', 'archived'].includes(status)) {
      clauses.push('t.status = ?')
      params.push(status)
    }
    const rows = await db
      .prepare(
        `SELECT t.*,
          o.name AS office_name,
          u.name AS team_leader_name,
          (SELECT COUNT(*) FROM hr_member_profiles p WHERE p.tenant_id = t.tenant_id AND p.primary_team_id = t.id) AS member_count
         FROM hr_teams t
         LEFT JOIN hr_offices o ON o.id = t.office_id AND o.tenant_id = t.tenant_id
         LEFT JOIN users u ON u.id = t.team_leader_id AND u.tenant_id = t.tenant_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY t.status ASC, t.name COLLATE NOCASE`
      )
      .bind(...params)
      .all<HRTeam>()
    return respond({ teams: rows.results })
  }

  if (path === '/api/hr/teams' && method === 'POST') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const body = await request.json<{
      name?: string
      officeId?: string | null
      teamLeaderId?: string | null
      defaultCareerTier?: string | null
    }>()
    const name = body.name?.trim()
    if (!name) return respond('Team name is required', 400)
    const slug = slugify(name)
    const existing = await db
      .prepare('SELECT id FROM hr_teams WHERE tenant_id = ? AND slug = ?')
      .bind(session.tenantId, slug)
      .first()
    if (existing) return respond('A team with this name already exists', 409)

    const id = `tm_${newId().replace(/-/g, '').slice(0, 12)}`
    await db
      .prepare(
        `INSERT INTO hr_teams (id, tenant_id, office_id, name, slug, team_leader_id, default_career_tier)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        body.officeId || null,
        name,
        slug,
        body.teamLeaderId || null,
        body.defaultCareerTier || null
      )
      .run()

    if (body.teamLeaderId) {
      await assignPrimaryTeam(db, session.tenantId, body.teamLeaderId, id, 'team_leader', session.userId)
    }

    const team = await db
      .prepare('SELECT * FROM hr_teams WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRTeam>()
    return respond({ team }, 201)
  }

  const teamMatch = path.match(/^\/api\/hr\/teams\/([^/]+)$/)
  if (teamMatch && method === 'PUT') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const teamId = teamMatch[1]
    const existing = await db
      .prepare('SELECT id FROM hr_teams WHERE id = ? AND tenant_id = ?')
      .bind(teamId, session.tenantId)
      .first()
    if (!existing) return respond('Team not found', 404)
    const body = await request.json<{
      name?: string
      officeId?: string | null
      teamLeaderId?: string | null
      defaultCareerTier?: string | null
      status?: 'active' | 'archived'
    }>()
    const name = body.name?.trim()
    if (!name) return respond('Team name is required', 400)
    await db
      .prepare(
        `UPDATE hr_teams SET
          name = ?, office_id = ?, team_leader_id = ?, default_career_tier = ?,
          status = COALESCE(?, status), updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        name,
        body.officeId || null,
        body.teamLeaderId || null,
        body.defaultCareerTier || null,
        body.status && ['active', 'archived'].includes(body.status) ? body.status : null,
        teamId,
        session.tenantId
      )
      .run()
    if (body.teamLeaderId) {
      await assignPrimaryTeam(db, session.tenantId, body.teamLeaderId, teamId, 'team_leader', session.userId)
    }
    const team = await db
      .prepare('SELECT * FROM hr_teams WHERE id = ? AND tenant_id = ?')
      .bind(teamId, session.tenantId)
      .first<HRTeam>()
    return respond({ team })
  }

  // ── Member Extended Profile ────────────────────────────────────────────────
  const profileMatch = path.match(/^\/api\/hr\/users\/([^/]+)\/profile$/)
  if (profileMatch && method === 'GET') {
    const userId = profileMatch[1]
    await ensureMemberProfile(db, session.tenantId, userId, session.userId)
    const profile = await db
      .prepare(
        `SELECT p.*, o.name AS office_name, tm.name AS team_name
         FROM hr_member_profiles p
         LEFT JOIN hr_offices o ON o.id = p.office_id AND o.tenant_id = p.tenant_id
         LEFT JOIN hr_teams tm ON tm.id = p.primary_team_id AND tm.tenant_id = p.tenant_id
         WHERE p.tenant_id = ? AND p.user_id = ?`
      )
      .bind(session.tenantId, userId)
      .first<HRMemberProfile>()
    if (!profile) return respond('Team member not found', 404)
    return respond({ profile })
  }

  if (profileMatch && method === 'PUT') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const userId = profileMatch[1]
    const target = await db
      .prepare('SELECT id FROM users WHERE id = ? AND tenant_id = ?')
      .bind(userId, session.tenantId)
      .first()
    if (!target) return respond('Team member not found', 404)

    await ensureMemberProfile(db, session.tenantId, userId, session.userId)
    const current = await db
      .prepare('SELECT * FROM hr_member_profiles WHERE tenant_id = ? AND user_id = ?')
      .bind(session.tenantId, userId)
      .first<HRMemberProfile>()
    if (!current) return respond('Profile not found', 404)

    const body = await request.json<{
      revision?: number
      officeId?: string | null
      primaryTeamId?: string | null
      workerClassification?: string
      careerTier?: string | null
      roleKbSlug?: string | null
      dosStatus?: string
      sopRevisionAck?: string | null
      w9Status?: 'missing' | 'on_file' | 'verified'
      icaStatus?: 'missing' | 'signed'
      mediaReleaseStatus?: 'missing' | 'signed'
    }>()

    if (body.revision !== undefined && body.revision !== current.revision) {
      return respond('This profile changed in another session. Refresh before saving again.', 409)
    }

    const validClassifications = new Set<string>(WORKER_CLASSIFICATIONS.map((c) => c.id))
    const validTiers = new Set<string>(CAREER_TIERS.map((t) => t.id))
    const validDos = new Set<string>(DOS_STATUSES)

    const workerClassification =
      body.workerClassification && validClassifications.has(body.workerClassification)
        ? body.workerClassification
        : current.worker_classification
    const careerTier =
      body.careerTier === undefined
        ? current.career_tier
        : body.careerTier && validTiers.has(body.careerTier)
          ? body.careerTier
          : null
    const dosStatus =
      body.dosStatus && validDos.has(body.dosStatus) ? body.dosStatus : current.dos_status
    const w9Status =
      body.w9Status && ['missing', 'on_file', 'verified'].includes(body.w9Status)
        ? body.w9Status
        : current.w9_status
    const icaStatus =
      body.icaStatus && ['missing', 'signed'].includes(body.icaStatus)
        ? body.icaStatus
        : current.ica_status
    const mediaReleaseStatus =
      body.mediaReleaseStatus && ['missing', 'signed'].includes(body.mediaReleaseStatus)
        ? body.mediaReleaseStatus
        : current.media_release_status

    const officeId = body.officeId === undefined ? current.office_id : body.officeId || null
    const primaryTeamId =
      body.primaryTeamId === undefined ? current.primary_team_id : body.primaryTeamId || null
    const roleKbSlug =
      body.roleKbSlug === undefined ? current.role_kb_slug : body.roleKbSlug?.trim() || null
    const sopRev =
      body.sopRevisionAck === undefined
        ? current.sop_revision_ack
        : body.sopRevisionAck?.trim() || null
    const sopAckAt =
      sopRev && sopRev !== current.sop_revision_ack
        ? new Date().toISOString()
        : sopRev
          ? current.sop_acknowledged_at
          : null

    const res = await db
      .prepare(
        `UPDATE hr_member_profiles SET
          office_id = ?, primary_team_id = ?, worker_classification = ?, career_tier = ?,
          role_kb_slug = ?, dos_status = ?, sop_revision_ack = ?, sop_acknowledged_at = ?,
          w9_status = ?, ica_status = ?, media_release_status = ?,
          revision = revision + 1, updated_at = datetime('now'), updated_by = ?
         WHERE tenant_id = ? AND user_id = ? AND revision = ?`
      )
      .bind(
        officeId,
        primaryTeamId,
        workerClassification,
        careerTier,
        roleKbSlug,
        dosStatus,
        sopRev,
        sopAckAt,
        w9Status,
        icaStatus,
        mediaReleaseStatus,
        session.userId,
        session.tenantId,
        userId,
        current.revision
      )
      .run()

    if (res.meta.changes !== 1) {
      return respond('This profile changed in another session. Refresh before saving again.', 409)
    }

    if (body.primaryTeamId !== undefined && primaryTeamId !== current.primary_team_id) {
      await syncTeamMembership(db, session.tenantId, userId, primaryTeamId)
    }

    await syncHrSearchRow(db, session.tenantId, userId)
    const updated = await db
      .prepare(
        `SELECT p.*, o.name AS office_name, tm.name AS team_name
         FROM hr_member_profiles p
         LEFT JOIN hr_offices o ON o.id = p.office_id AND o.tenant_id = p.tenant_id
         LEFT JOIN hr_teams tm ON tm.id = p.primary_team_id AND tm.tenant_id = p.tenant_id
         WHERE p.tenant_id = ? AND p.user_id = ?`
      )
      .bind(session.tenantId, userId)
      .first<HRMemberProfile>()
    return respond({ profile: updated })
  }

  // ── Training & CE Records ──────────────────────────────────────────────────
  const trainingMatch = path.match(/^\/api\/hr\/users\/([^/]+)\/training$/)
  if (trainingMatch && method === 'GET') {
    const userId = trainingMatch[1]
    const rows = await db
      .prepare(
        `SELECT r.*, u.name AS verified_by_name
         FROM hr_training_records r
         LEFT JOIN users u ON u.id = r.verified_by AND u.tenant_id = r.tenant_id
         WHERE r.tenant_id = ? AND r.user_id = ?
         ORDER BY r.completed_at DESC, r.created_at DESC`
      )
      .bind(session.tenantId, userId)
      .all<HRTrainingRecord>()
    return respond({ records: rows.results })
  }

  if (trainingMatch && method === 'POST') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const userId = trainingMatch[1]
    const target = await db
      .prepare('SELECT id FROM users WHERE id = ? AND tenant_id = ?')
      .bind(userId, session.tenantId)
      .first()
    if (!target) return respond('Team member not found', 404)

    const body = await request.json<{
      source?: string
      title?: string
      hours?: number
      completedAt?: string
      certificateRef?: string | null
    }>()
    const validSources = new Set<string>(TRAINING_SOURCES.map((s) => s.id))
    const source = body.source && validSources.has(body.source) ? body.source : 'nyceacademy'
    const title = body.title?.trim()
    const completedAt = isoDate(body.completedAt)
    const hours = Number(body.hours ?? 0)
    if (!title) return respond('Course or training title is required', 400)
    if (!completedAt) return respond('Completion date (YYYY-MM-DD) is required', 400)
    if (!Number.isFinite(hours) || hours < 0 || hours > 500) return respond('Invalid training hours', 400)

    const id = `trn_${newId().replace(/-/g, '').slice(0, 12)}`
    await db
      .prepare(
        `INSERT INTO hr_training_records (id, tenant_id, user_id, source, title, hours, completed_at, certificate_ref, verified_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        userId,
        source,
        title,
        hours,
        completedAt,
        body.certificateRef?.trim() || null,
        session.userId
      )
      .run()
    await recomputeTrainingRollup(db, session.tenantId, userId)
    const record = await db
      .prepare('SELECT * FROM hr_training_records WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRTrainingRecord>()
    return respond({ record }, 201)
  }

  const trainingDeleteMatch = path.match(/^\/api\/hr\/users\/([^/]+)\/training\/([^/]+)$/)
  if (trainingDeleteMatch && method === 'DELETE') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const [, userId, recordId] = trainingDeleteMatch
    await db
      .prepare('DELETE FROM hr_training_records WHERE id = ? AND user_id = ? AND tenant_id = ?')
      .bind(recordId, userId, session.tenantId)
      .run()
    await recomputeTrainingRollup(db, session.tenantId, userId)
    return respond({ deleted: true })
  }

  // ── Opt-In Coaching & Mentorship Notes ─────────────────────────────────────
  const coachingMatch = path.match(/^\/api\/hr\/users\/([^/]+)\/coaching$/)
  if (coachingMatch && method === 'GET') {
    const userId = coachingMatch[1]
    const rows = await db
      .prepare(
        `SELECT c.*, u.name AS coach_name
         FROM hr_coaching_notes c
         LEFT JOIN users u ON u.id = c.coach_user_id AND u.tenant_id = c.tenant_id
         WHERE c.tenant_id = ? AND c.user_id = ?
         ORDER BY c.session_date DESC, c.created_at DESC`
      )
      .bind(session.tenantId, userId)
      .all<HRCoachingNote>()
    return respond({ notes: rows.results })
  }

  if (coachingMatch && method === 'POST') {
    if (!canWrite) return respond('HR write permission is required', 403)
    const userId = coachingMatch[1]
    const target = await db
      .prepare('SELECT id FROM users WHERE id = ? AND tenant_id = ?')
      .bind(userId, session.tenantId)
      .first()
    if (!target) return respond('Team member not found', 404)

    const body = await request.json<{
      sessionDate?: string
      program?: string
      goalsSummary?: string
      actionItems?: string | null
      nextCheckInDate?: string | null
    }>()
    const validPrograms = new Set<string>(COACHING_PROGRAMS.map((p) => p.id))
    const program = body.program && validPrograms.has(body.program) ? body.program : 'one_on_one'
    const sessionDate = isoDate(body.sessionDate) || new Date().toISOString().slice(0, 10)
    const goalsSummary = body.goalsSummary?.trim()
    const nextCheckInDate = body.nextCheckInDate ? isoDate(body.nextCheckInDate) : null
    if (!goalsSummary) return respond('Coaching summary is required', 400)

    const id = `cch_${newId().replace(/-/g, '').slice(0, 12)}`
    await db
      .prepare(
        `INSERT INTO hr_coaching_notes (id, tenant_id, user_id, coach_user_id, session_date, program, goals_summary, action_items, next_check_in_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        userId,
        session.userId,
        sessionDate,
        program,
        goalsSummary,
        body.actionItems?.trim() || null,
        nextCheckInDate
      )
      .run()

    await ensureMemberProfile(db, session.tenantId, userId, session.userId)
    await db
      .prepare(
        `UPDATE hr_member_profiles
         SET last_coaching_at = ?, next_coaching_due = COALESCE(?, next_coaching_due), updated_at = datetime('now')
         WHERE tenant_id = ? AND user_id = ?`
      )
      .bind(sessionDate, nextCheckInDate, session.tenantId, userId)
      .run()

    const note = await db
      .prepare('SELECT * FROM hr_coaching_notes WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRCoachingNote>()
    return respond({ note }, 201)
  }

  return null
}

async function syncTeamMembership(
  db: D1Database,
  tenantId: string,
  userId: string,
  teamId: string | null,
  role: 'team_leader' | 'co_lead' | 'agent' | 'assistant' = 'agent'
): Promise<void> {
  await db
    .prepare(
      `UPDATE hr_team_memberships SET left_at = datetime('now')
       WHERE tenant_id = ? AND user_id = ? AND is_primary = 1 AND left_at IS NULL`
    )
    .bind(tenantId, userId)
    .run()
  if (!teamId) return
  await db
    .prepare(
      `INSERT INTO hr_team_memberships (id, tenant_id, team_id, user_id, membership_role, is_primary)
       VALUES (?, ?, ?, ?, ?, 1)`
    )
    .bind(`tm_m_${newId().replace(/-/g, '').slice(0, 12)}`, tenantId, teamId, userId, role)
    .run()
}

export async function assignPrimaryTeam(
  db: D1Database,
  tenantId: string,
  userId: string,
  teamId: string,
  role: 'team_leader' | 'co_lead' | 'agent' | 'assistant',
  actorId: string
): Promise<void> {
  await ensureMemberProfile(db, tenantId, userId, actorId)
  await syncTeamMembership(db, tenantId, userId, teamId, role)
  await db
    .prepare(
      `UPDATE hr_member_profiles SET primary_team_id = ?, updated_at = datetime('now'), updated_by = ?
       WHERE tenant_id = ? AND user_id = ?`
    )
    .bind(teamId, actorId, tenantId, userId)
    .run()
  await syncHrSearchRow(db, tenantId, userId)
}
