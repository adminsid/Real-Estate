import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'
import { generateToken, newId } from './crypto'
import { roleAtLeast } from './permissions'
import { getTenant } from './tenant'
import { sendInvitationEmail } from './email'
import {
  RECRUITING_SOURCES,
  RECRUITING_STAGES,
  type DosProspectRow,
  type HRRecruitingEvent,
  type HRRecruitingProspect,
  type HRScope,
  type RecruitingStage,
} from '../../src/domain/hr-org'
import { ensureMemberProfile, syncHrSearchRow } from './hr-org'

export interface HRRecruitingEnv {
  DB: D1Database
  DOS_DB?: D1Database
  EMAIL?: { send: (msg: any) => Promise<void> }
  APP_BASE_URL: string
}

const respond = (data: unknown, status = 200) =>
  Response.json(status < 400 ? { success: true, data } : { success: false, error: data }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })

const INDIVIDUAL_LICENSE_TYPES = [
  'REAL ESTATE SALESPERSON',
  'ASSOCIATE BROKER',
  'INDIVIDUAL BROKER',
]

function escapeSocrata(value: string): string {
  return value.replace(/'/g, "''")
}

function isoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const date = value.trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
}

function buildDosFtsQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-zA-Z0-9-]/g, ''))
    .filter((t) => t.length >= 2)
    .slice(0, 6)
  if (!tokens.length) return null
  return tokens.map((t) => `"${t}"*`).join(' AND ')
}

async function hasDosMirrorRows(dosDb?: D1Database): Promise<boolean> {
  if (!dosDb) return false
  try {
    const row = await dosDb
      .prepare('SELECT 1 AS ok FROM ny_dos_licenses WHERE is_active = 1 LIMIT 1')
      .first<{ ok: number }>()
    return Boolean(row?.ok)
  } catch {
    return false
  }
}

interface MirrorLicenseRow {
  license_number: string
  license_holder_name: string
  license_type: string
  business_name: string | null
  business_address: string | null
  business_city: string | null
  business_state: string | null
  business_zip: string | null
  county: string | null
  expiration_date: string | null
  first_seen_at: string | null
  prev_business_name: string | null
  moved_brokerage_at: string | null
}

interface SocrataLicenseRow {
  license_number?: string
  license_holder_name?: string
  license_type?: string
  business_name?: string
  business_address_1?: string
  business_address_2?: string
  business_city?: string
  business_state?: string
  business_zip?: string
  county?: string
  license_expiration_date?: string
}

async function searchDosMirror(
  dosDb: D1Database,
  url: URL
): Promise<{
  rows: Omit<DosProspectRow, 'inPipeline' | 'prospectId' | 'prospectStage'>[]
  total: number
  lastSyncAt: string | null
}> {
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 25))
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0)
  const clauses = ['l.is_active = 1']
  const params: (string | number)[] = []

  const q = url.searchParams.get('q')?.trim()
  if (q) {
    const fts = buildDosFtsQuery(q)
    if (fts) {
      clauses.push('l.seq IN (SELECT rowid FROM ny_dos_search WHERE ny_dos_search MATCH ?)')
      params.push(fts)
    } else {
      clauses.push('(l.license_holder_name LIKE ? OR l.business_name LIKE ? OR l.license_number LIKE ?)')
      params.push(`%${q}%`, `%${q}%`, `%${q}%`)
    }
  }

  const county = url.searchParams.get('county')?.trim()
  if (county) {
    clauses.push("upper(COALESCE(l.county, '')) = upper(?)")
    params.push(county)
  }

  const zip = url.searchParams.get('zip')?.trim()
  if (zip) {
    clauses.push('l.business_zip LIKE ?')
    params.push(`${zip}%`)
  }

  const businessName = url.searchParams.get('business_name')?.trim()
  if (businessName) {
    clauses.push('l.business_name LIKE ?')
    params.push(`%${businessName}%`)
  }

  const licenseType = url.searchParams.get('license_type')?.trim().toUpperCase()
  if (licenseType && INDIVIDUAL_LICENSE_TYPES.includes(licenseType)) {
    clauses.push('l.license_type = ?')
    params.push(licenseType)
  }

  const expiringDays = Number(url.searchParams.get('expiring_days'))
  if (Number.isInteger(expiringDays) && expiringDays > 0 && expiringDays <= 730) {
    const today = new Date().toISOString().slice(0, 10)
    const end = new Date(Date.now() + expiringDays * 86400 * 1000).toISOString().slice(0, 10)
    clauses.push('l.expiration_date >= ? AND l.expiration_date <= ?')
    params.push(today, end)
  }

  if (url.searchParams.get('new_only') === '1') {
    const since = new Date(Date.now() - 30 * 86400 * 1000).toISOString()
    clauses.push('l.first_seen_at >= ?')
    params.push(since)
  }

  if (url.searchParams.get('moved_only') === '1') {
    const since = new Date(Date.now() - 60 * 86400 * 1000).toISOString()
    clauses.push('l.moved_brokerage_at IS NOT NULL AND l.moved_brokerage_at >= ?')
    params.push(since)
  }

  const where = clauses.join(' AND ')
  const orderBy =
    Number.isInteger(expiringDays) && expiringDays > 0
      ? 'l.expiration_date ASC, l.license_holder_name COLLATE NOCASE'
      : url.searchParams.get('moved_only') === '1'
        ? 'l.moved_brokerage_at DESC, l.license_holder_name COLLATE NOCASE'
        : url.searchParams.get('new_only') === '1'
          ? 'l.first_seen_at DESC, l.license_holder_name COLLATE NOCASE'
          : 'l.license_holder_name COLLATE NOCASE, l.license_number'

  const [list, count, lastRun] = await Promise.all([
    dosDb
      .prepare(`SELECT l.* FROM ny_dos_licenses l WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
      .bind(...params, limit, offset)
      .all<MirrorLicenseRow>(),
    dosDb
      .prepare(`SELECT COUNT(*) AS cnt FROM ny_dos_licenses l WHERE ${where}`)
      .bind(...params)
      .first<{ cnt: number }>(),
    dosDb
      .prepare("SELECT finished_at FROM ny_dos_sync_runs WHERE status = 'succeeded' ORDER BY finished_at DESC LIMIT 1")
      .first<{ finished_at: string | null }>()
      .catch(() => null),
  ])

  return {
    rows: (list.results || []).map((row) => ({
      licenseNumber: row.license_number,
      licenseHolderName: row.license_holder_name,
      licenseType: row.license_type,
      businessName: row.business_name || '',
      businessAddress: row.business_address || '',
      businessCity: row.business_city || '',
      businessState: row.business_state || 'NY',
      businessZip: row.business_zip || '',
      county: row.county || '',
      expirationDate: row.expiration_date || '',
      firstSeenAt: row.first_seen_at,
      prevBusinessName: row.prev_business_name,
      movedBrokerageAt: row.moved_brokerage_at,
    })),
    total: Number(count?.cnt || 0),
    lastSyncAt: lastRun?.finished_at || null,
  }
}

async function searchDosSocrataLive(url: URL): Promise<{
  rows: Omit<DosProspectRow, 'inPipeline' | 'prospectId' | 'prospectStage'>[]
  total: number
  lastSyncAt: null
}> {
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 25))
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0)

  const clauses: string[] = []
  const licenseType = url.searchParams.get('license_type')?.trim().toUpperCase()
  if (licenseType && INDIVIDUAL_LICENSE_TYPES.includes(licenseType)) {
    clauses.push(`license_type='${escapeSocrata(licenseType)}'`)
  } else {
    clauses.push(`license_type in (${INDIVIDUAL_LICENSE_TYPES.map((t) => `'${t}'`).join(',')})`)
  }

  const q = url.searchParams.get('q')?.trim()
  if (q && q.length >= 2) {
    const terms = q
      .toUpperCase()
      .split(/\s+/)
      .slice(0, 5)
      .map((term) => escapeSocrata(term))
    const fields = ['license_holder_name', 'license_number', 'business_name']
    clauses.push(
      `(${fields.map((field) => `(${terms.map((term) => `contains(upper(${field}),'${term}')`).join(' AND ')})`).join(' OR ')})`
    )
  }

  const county = url.searchParams.get('county')?.trim()
  if (county) {
    clauses.push(`upper(county)='${escapeSocrata(county.toUpperCase())}'`)
  }

  const zip = url.searchParams.get('zip')?.trim()
  if (zip) {
    clauses.push(`starts_with(business_zip,'${escapeSocrata(zip)}')`)
  }

  const businessName = url.searchParams.get('business_name')?.trim()
  if (businessName) {
    clauses.push(`contains(upper(business_name),'${escapeSocrata(businessName.toUpperCase())}')`)
  }

  const expiringDays = Number(url.searchParams.get('expiring_days'))
  if (Number.isInteger(expiringDays) && expiringDays > 0 && expiringDays <= 730) {
    const today = new Date().toISOString().slice(0, 10)
    const end = new Date(Date.now() + expiringDays * 86400 * 1000).toISOString().slice(0, 10)
    clauses.push(`license_expiration_date >= '${today}T00:00:00.000' AND license_expiration_date <= '${end}T23:59:59.000'`)
  }

  const upstream = new URL('https://data.ny.gov/resource/yg7h-zjbf.json')
  upstream.searchParams.set(
    '$select',
    'license_number,license_holder_name,license_type,business_name,business_address_1,business_address_2,business_city,business_state,business_zip,county,license_expiration_date'
  )
  upstream.searchParams.set('$where', clauses.join(' AND '))
  upstream.searchParams.set(
    '$order',
    Number.isInteger(expiringDays) && expiringDays > 0
      ? 'license_expiration_date ASC, license_holder_name ASC'
      : 'license_holder_name ASC, license_number ASC'
  )
  upstream.searchParams.set('$limit', String(limit))
  upstream.searchParams.set('$offset', String(offset))

  const res = await fetch(upstream, { signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw new Error('NY DOS open data service unavailable')
  const raw = await res.json<SocrataLicenseRow[]>()
  if (!Array.isArray(raw)) throw new Error('Invalid NY DOS response')

  const rows = raw
    .filter((row) => row.license_number)
    .map((row) => ({
      licenseNumber: String(row.license_number || '').trim().toUpperCase(),
      licenseHolderName: String(row.license_holder_name || '').trim(),
      licenseType: String(row.license_type || '').trim(),
      businessName: String(row.business_name || '').trim(),
      businessAddress: [row.business_address_1, row.business_address_2].filter(Boolean).join(', '),
      businessCity: String(row.business_city || '').trim(),
      businessState: String(row.business_state || 'NY').trim(),
      businessZip: String(row.business_zip || '').trim(),
      county: String(row.county || '').trim(),
      expirationDate: isoDate(row.license_expiration_date) || '',
      firstSeenAt: null,
      prevBusinessName: null,
      movedBrokerageAt: null,
    }))

  return { rows, total: offset + rows.length + (rows.length === limit ? limit : 0), lastSyncAt: null }
}

export async function handleHRRecruiting(
  request: Request,
  env: HRRecruitingEnv,
  session: AuthSession,
  canWrite: boolean,
  scope?: HRScope
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method
  const db = env.DB
  const effectiveWrite = scope ? scope.canWriteRecruiting : canWrite
  const effectiveInvite = scope ? scope.canInvite : canWrite
  const officeScoped =
    scope?.kind === 'branch_manager' && scope.managedOfficeIds.length > 0
      ? scope.managedOfficeIds
      : null

  if (scope && !scope.canReadRecruiting) {
    return respond('Recruiting access is not enabled for your HR scope', 403)
  }

  // ── GET /api/hr/dos/prospects — Search NY DOS Mirror (or live fallback) ────
  if (path === '/api/hr/dos/prospects' && method === 'GET') {
    const useMirror = await hasDosMirrorRows(env.DOS_DB)
    try {
      const result = useMirror
        ? await searchDosMirror(env.DOS_DB!, url)
        : await searchDosSocrataLive(url)

      const licenseNumbers = result.rows.map((r) => r.licenseNumber).filter(Boolean)
      const pipelineByLicense = new Map<string, { id: string; stage: RecruitingStage }>()
      const rosterLicenses = new Set<string>()

      if (licenseNumbers.length) {
        const placeholders = licenseNumbers.map(() => '?').join(',')
        const [existingProspects, existingUsers] = await Promise.all([
          db
            .prepare(
              `SELECT id, license_number, stage FROM hr_recruiting_prospects
               WHERE tenant_id = ? AND license_number IN (${placeholders})`
            )
            .bind(session.tenantId, ...licenseNumbers)
            .all<{ id: string; license_number: string; stage: RecruitingStage }>(),
          db
            .prepare(
              `SELECT upper(license_number) AS lic FROM users
               WHERE tenant_id = ? AND is_active = 1 AND upper(license_number) IN (${placeholders})`
            )
            .bind(session.tenantId, ...licenseNumbers)
            .all<{ lic: string }>(),
        ])
        for (const p of existingProspects.results || []) {
          if (p.license_number) pipelineByLicense.set(p.license_number.toUpperCase(), { id: p.id, stage: p.stage })
        }
        for (const u of existingUsers.results || []) {
          if (u.lic) rosterLicenses.add(u.lic.toUpperCase())
        }
      }

      const prospects: Array<DosProspectRow & { alreadyOnRoster: boolean }> = result.rows.map((row) => {
        const match = pipelineByLicense.get(row.licenseNumber.toUpperCase())
        return {
          ...row,
          inPipeline: Boolean(match),
          prospectId: match?.id || null,
          prospectStage: match?.stage || null,
          alreadyOnRoster: rosterLicenses.has(row.licenseNumber.toUpperCase()),
        }
      })

      return respond({
        prospects,
        total: result.total,
        source: useMirror ? 'dos_mirror' : 'ny_open_data_live',
        lastSyncAt: result.lastSyncAt,
      })
    } catch {
      return respond('NY DOS prospect search is temporarily unavailable. Try again shortly.', 502)
    }
  }

  // ── GET /api/hr/recruiting — List tenant recruiting pipeline ───────────────
  if (path === '/api/hr/recruiting' && method === 'GET') {
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 25))
    const offset = (page - 1) * limit
    const clauses = ['p.tenant_id = ?']
    const params: (string | number)[] = [session.tenantId]

    const stage = url.searchParams.get('stage')?.trim()
    if (stage && RECRUITING_STAGES.some((s) => s.id === stage)) {
      clauses.push('p.stage = ?')
      params.push(stage)
    } else if (url.searchParams.get('include_archived') !== '1') {
      clauses.push("p.stage != 'archived'")
    }

    const source = url.searchParams.get('source')?.trim()
    if (source && RECRUITING_SOURCES.some((s) => s.id === source)) {
      clauses.push('p.source = ?')
      params.push(source)
    }

    const officeId = url.searchParams.get('office_id')?.trim()
    if (officeScoped) {
      const allowed = officeId && officeScoped.includes(officeId) ? [officeId] : officeScoped
      clauses.push(`p.target_office_id IN (${allowed.map(() => '?').join(',')})`)
      params.push(...allowed)
    } else if (officeId) {
      clauses.push('p.target_office_id = ?')
      params.push(officeId)
    }

    const teamId = url.searchParams.get('team_id')?.trim()
    if (teamId) {
      clauses.push('p.target_team_id = ?')
      params.push(teamId)
    }

    const recruiterId = url.searchParams.get('recruiter_id')?.trim()
    if (recruiterId) {
      clauses.push('p.assigned_recruiter_id = ?')
      params.push(recruiterId)
    }

    if (url.searchParams.get('follow_up_due') === '1') {
      const today = new Date().toISOString().slice(0, 10)
      clauses.push("p.stage NOT IN ('joined', 'archived') AND p.do_not_contact = 0 AND p.next_follow_up_at IS NOT NULL AND p.next_follow_up_at <= ?")
      params.push(today)
    }

    const q = url.searchParams.get('q')?.trim()
    if (q) {
      clauses.push('(p.full_name LIKE ? OR p.email LIKE ? OR p.license_number LIKE ? OR p.current_brokerage LIKE ?)')
      params.push(...Array(4).fill(`%${q}%`))
    }

    const where = clauses.join(' AND ')
    const [rows, countRow, stageRows] = await Promise.all([
      db
        .prepare(
          `SELECT p.*,
            o.name AS target_office_name,
            tm.name AS target_team_name,
            u.name AS assigned_recruiter_name
           FROM hr_recruiting_prospects p
           LEFT JOIN hr_offices o ON o.id = p.target_office_id AND o.tenant_id = p.tenant_id
           LEFT JOIN hr_teams tm ON tm.id = p.target_team_id AND tm.tenant_id = p.tenant_id
           LEFT JOIN users u ON u.id = p.assigned_recruiter_id AND u.tenant_id = p.tenant_id
           WHERE ${where}
           ORDER BY
             CASE WHEN p.next_follow_up_at IS NOT NULL AND p.stage NOT IN ('joined','archived') THEN 0 ELSE 1 END,
             p.next_follow_up_at ASC,
             p.updated_at DESC
           LIMIT ? OFFSET ?`
        )
        .bind(...params, limit, offset)
        .all<HRRecruitingProspect>(),
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM hr_recruiting_prospects p WHERE ${where}`)
        .bind(...params)
        .first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT stage, COUNT(*) AS cnt FROM hr_recruiting_prospects WHERE tenant_id = ?${
            officeScoped ? ` AND target_office_id IN (${officeScoped.map(() => '?').join(',')})` : ''
          } GROUP BY stage`
        )
        .bind(session.tenantId, ...(officeScoped || []))
        .all<{ stage: RecruitingStage; cnt: number }>(),
    ])

    const stageCounts: Record<string, number> = {}
    for (const s of RECRUITING_STAGES) stageCounts[s.id] = 0
    for (const row of stageRows.results || []) stageCounts[row.stage] = Number(row.cnt || 0)

    return respond({
      prospects: rows.results || [],
      total: Number(countRow?.cnt || 0),
      page,
      limit,
      stageCounts,
    })
  }

  // ── POST /api/hr/recruiting — Add recruiting prospect ──────────────────────
  if (path === '/api/hr/recruiting' && method === 'POST') {
    if (!effectiveWrite) return respond('HR write permission is required', 403)
    const body = await request.json<{
      fullName?: string
      email?: string | null
      phone?: string | null
      source?: string
      sourceDetail?: string | null
      licenseNumber?: string | null
      licenseType?: string | null
      currentBrokerage?: string | null
      businessCity?: string | null
      businessZip?: string | null
      county?: string | null
      licenseExpirationDate?: string | null
      targetRole?: 'salesperson' | 'broker' | 'assistant'
      targetOfficeId?: string | null
      targetTeamId?: string | null
      targetCareerTier?: string | null
      assignedRecruiterId?: string | null
      nextFollowUpAt?: string | null
      notes?: string | null
    }>()

    const fullName = body.fullName?.trim()
    if (!fullName) return respond('Prospect full name is required', 400)

    const licenseNumber = body.licenseNumber?.trim().toUpperCase() || null
    if (licenseNumber) {
      const existing = await db
        .prepare('SELECT id, stage FROM hr_recruiting_prospects WHERE tenant_id = ? AND license_number = ?')
        .bind(session.tenantId, licenseNumber)
        .first<{ id: string; stage: string }>()
      if (existing) {
        return Response.json(
          { success: false, error: 'This NY DOS license is already in your recruiting pipeline.', data: { existingId: existing.id, stage: existing.stage } },
          { status: 409, headers: { 'Cache-Control': 'no-store' } }
        )
      }
    }

    const email = body.email?.trim().toLowerCase() || null
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond('Invalid email address format', 400)
    }

    const validSources = new Set<string>(RECRUITING_SOURCES.map((s) => s.id))
    const source = body.source && validSources.has(body.source) ? body.source : licenseNumber ? 'ny_dos' : 'other'
    const targetRole =
      body.targetRole && ['salesperson', 'broker', 'assistant'].includes(body.targetRole)
        ? body.targetRole
        : 'salesperson'

    const id = `prs_${newId().replace(/-/g, '').slice(0, 12)}`
    const now = new Date().toISOString()

    await db
      .prepare(
        `INSERT INTO hr_recruiting_prospects (
          id, tenant_id, full_name, email, phone, source, source_detail,
          license_number, license_type, current_brokerage, business_city, business_zip, county,
          license_expiration_date, dos_snapshot_at, stage, target_role, target_office_id,
          target_team_id, target_career_tier, assigned_recruiter_id, next_follow_up_at, notes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'prospect', ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        fullName,
        email,
        body.phone?.trim() || null,
        source,
        body.sourceDetail?.trim() || null,
        licenseNumber,
        body.licenseType?.trim() || null,
        body.currentBrokerage?.trim() || null,
        body.businessCity?.trim() || null,
        body.businessZip?.trim() || null,
        body.county?.trim() || null,
        isoDate(body.licenseExpirationDate),
        licenseNumber ? now : null,
        targetRole,
        officeScoped
          ? body.targetOfficeId && officeScoped.includes(body.targetOfficeId)
            ? body.targetOfficeId
            : officeScoped[0]
          : body.targetOfficeId || null,
        body.targetTeamId || null,
        body.targetCareerTier || null,
        body.assignedRecruiterId || session.userId,
        isoDate(body.nextFollowUpAt),
        body.notes?.trim() || null,
        session.userId
      )
      .run()

    await db
      .prepare(
        `INSERT INTO hr_recruiting_events (id, tenant_id, prospect_id, actor_id, event_type, detail_json)
         VALUES (?, ?, ?, ?, 'created', ?)`
      )
      .bind(
        `rev_${newId().replace(/-/g, '').slice(0, 12)}`,
        session.tenantId,
        id,
        session.userId,
        JSON.stringify({ source, licenseNumber })
      )
      .run()

    const prospect = await db
      .prepare('SELECT * FROM hr_recruiting_prospects WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRRecruitingProspect>()
    return respond({ prospect }, 201)
  }

  // ── GET / PATCH / DELETE /api/hr/recruiting/:id ────────────────────────────
  const itemMatch = path.match(/^\/api\/hr\/recruiting\/([^/]+)$/)
  if (itemMatch && method === 'GET') {
    const id = itemMatch[1]
    const [prospect, events] = await Promise.all([
      db
        .prepare(
          `SELECT p.*, o.name AS target_office_name, tm.name AS target_team_name, u.name AS assigned_recruiter_name
           FROM hr_recruiting_prospects p
           LEFT JOIN hr_offices o ON o.id = p.target_office_id AND o.tenant_id = p.tenant_id
           LEFT JOIN hr_teams tm ON tm.id = p.target_team_id AND tm.tenant_id = p.tenant_id
           LEFT JOIN users u ON u.id = p.assigned_recruiter_id AND u.tenant_id = p.tenant_id
           WHERE p.id = ? AND p.tenant_id = ?`
        )
        .bind(id, session.tenantId)
        .first<HRRecruitingProspect>(),
      db
        .prepare(
          `SELECT e.*, u.name AS actor_name
           FROM hr_recruiting_events e
           LEFT JOIN users u ON u.id = e.actor_id AND u.tenant_id = e.tenant_id
           WHERE e.tenant_id = ? AND e.prospect_id = ?
           ORDER BY e.created_at DESC`
        )
        .bind(session.tenantId, id)
        .all<HRRecruitingEvent>(),
    ])
    if (!prospect) return respond('Prospect not found', 404)
    if (officeScoped && (!prospect.target_office_id || !officeScoped.includes(prospect.target_office_id))) {
      return respond('Prospect is outside your managed office scope', 403)
    }
    return respond({ prospect, events: events.results || [] })
  }

  if (itemMatch && method === 'PATCH') {
    if (!effectiveWrite) return respond('HR write permission is required', 403)
    const id = itemMatch[1]
    const current = await db
      .prepare('SELECT * FROM hr_recruiting_prospects WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRRecruitingProspect>()
    if (!current) return respond('Prospect not found', 404)
    if (officeScoped && (!current.target_office_id || !officeScoped.includes(current.target_office_id))) {
      return respond('Prospect is outside your managed office scope', 403)
    }

    const body = await request.json<{
      revision?: number
      fullName?: string
      email?: string | null
      phone?: string | null
      stage?: RecruitingStage
      targetRole?: 'salesperson' | 'broker' | 'assistant'
      targetOfficeId?: string | null
      targetTeamId?: string | null
      targetCareerTier?: string | null
      assignedRecruiterId?: string | null
      nextFollowUpAt?: string | null
      doNotContact?: boolean
      notes?: string | null
    }>()

    if (body.revision !== undefined && body.revision !== current.revision) {
      return respond('This prospect changed in another session. Refresh before saving again.', 409)
    }

    const email =
      body.email === undefined ? current.email : body.email?.trim().toLowerCase() || null
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond('Invalid email address format', 400)
    }

    const validStages = new Set<string>(RECRUITING_STAGES.map((s) => s.id))
    const nextStage =
      body.stage && validStages.has(body.stage) ? body.stage : current.stage
    const nextRole =
      body.targetRole && ['salesperson', 'broker', 'assistant'].includes(body.targetRole)
        ? body.targetRole
        : current.target_role

    if (
      officeScoped &&
      body.targetOfficeId !== undefined &&
      (!body.targetOfficeId || !officeScoped.includes(body.targetOfficeId))
    ) {
      return respond('Cannot move prospect outside your managed office scope', 403)
    }

    const res = await db
      .prepare(
        `UPDATE hr_recruiting_prospects SET
          full_name = ?, email = ?, phone = ?, stage = ?, target_role = ?,
          target_office_id = ?, target_team_id = ?, target_career_tier = ?,
          assigned_recruiter_id = ?, next_follow_up_at = ?, do_not_contact = ?,
          notes = ?, revision = revision + 1, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ? AND revision = ?`
      )
      .bind(
        body.fullName?.trim() || current.full_name,
        email,
        body.phone === undefined ? current.phone : body.phone?.trim() || null,
        nextStage,
        nextRole,
        body.targetOfficeId === undefined ? current.target_office_id : body.targetOfficeId || null,
        body.targetTeamId === undefined ? current.target_team_id : body.targetTeamId || null,
        body.targetCareerTier === undefined ? current.target_career_tier : body.targetCareerTier || null,
        body.assignedRecruiterId === undefined ? current.assigned_recruiter_id : body.assignedRecruiterId || null,
        body.nextFollowUpAt === undefined ? current.next_follow_up_at : isoDate(body.nextFollowUpAt),
        body.doNotContact === undefined ? current.do_not_contact : body.doNotContact ? 1 : 0,
        body.notes === undefined ? current.notes : body.notes?.trim() || null,
        id,
        session.tenantId,
        current.revision
      )
      .run()

    if (res.meta.changes !== 1) {
      return respond('This prospect changed in another session. Refresh before saving again.', 409)
    }

    if (nextStage !== current.stage) {
      await db
        .prepare(
          `INSERT INTO hr_recruiting_events (id, tenant_id, prospect_id, actor_id, event_type, detail_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `rev_${newId().replace(/-/g, '').slice(0, 12)}`,
          session.tenantId,
          id,
          session.userId,
          nextStage === 'archived' ? 'archived' : 'stage_changed',
          JSON.stringify({ from: current.stage, to: nextStage })
        )
        .run()
    }

    const updated = await db
      .prepare('SELECT * FROM hr_recruiting_prospects WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRRecruitingProspect>()
    return respond({ prospect: updated })
  }

  // ── POST /api/hr/recruiting/:id/events — Log outreach or note ──────────────
  const eventsMatch = path.match(/^\/api\/hr\/recruiting\/([^/]+)\/events$/)
  if (eventsMatch && method === 'POST') {
    if (!effectiveWrite) return respond('HR write permission is required', 403)
    const id = eventsMatch[1]
    const prospect = await db
      .prepare('SELECT id, stage, do_not_contact, target_office_id FROM hr_recruiting_prospects WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<{ id: string; stage: RecruitingStage; do_not_contact: number; target_office_id: string | null }>()
    if (!prospect) return respond('Prospect not found', 404)
    if (officeScoped && (!prospect.target_office_id || !officeScoped.includes(prospect.target_office_id))) {
      return respond('Prospect is outside your managed office scope', 403)
    }

    const body = await request.json<{
      eventType?: 'outreach_logged' | 'nyceacademy_invite' | 'note'
      channel?: string
      summary?: string
      nextFollowUpAt?: string | null
    }>()
    const eventType =
      body.eventType && ['outreach_logged', 'nyceacademy_invite', 'note'].includes(body.eventType)
        ? body.eventType
        : 'note'
    const summary = body.summary?.trim()
    if (!summary) return respond('Event summary is required', 400)
    if ((eventType === 'outreach_logged' || eventType === 'nyceacademy_invite') && prospect.do_not_contact === 1) {
      return respond('This prospect is marked Do Not Contact.', 400)
    }

    const eventId = `rev_${newId().replace(/-/g, '').slice(0, 12)}`
    const now = new Date().toISOString()
    await db
      .prepare(
        `INSERT INTO hr_recruiting_events (id, tenant_id, prospect_id, actor_id, event_type, detail_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        eventId,
        session.tenantId,
        id,
        session.userId,
        eventType,
        JSON.stringify({ channel: body.channel?.trim() || null, summary })
      )
      .run()

    const isOutreach = eventType === 'outreach_logged' || eventType === 'nyceacademy_invite'
    const nextStage = isOutreach && prospect.stage === 'prospect' ? 'contacted' : prospect.stage
    const nextFollowUp = body.nextFollowUpAt === undefined ? undefined : isoDate(body.nextFollowUpAt)

    await db
      .prepare(
        `UPDATE hr_recruiting_prospects SET
          stage = ?,
          last_contacted_at = CASE WHEN ? = 1 THEN ? ELSE last_contacted_at END,
          next_follow_up_at = CASE WHEN ? = 1 THEN ? ELSE next_follow_up_at END,
          revision = revision + 1,
          updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        nextStage,
        isOutreach ? 1 : 0,
        now,
        nextFollowUp !== undefined ? 1 : 0,
        nextFollowUp ?? null,
        id,
        session.tenantId
      )
      .run()

    return respond({ id: eventId, stage: nextStage }, 201)
  }

  // ── POST /api/hr/recruiting/:id/invite — 1-Click Convert to Workspace Invite
  const inviteMatch = path.match(/^\/api\/hr\/recruiting\/([^/]+)\/invite$/)
  if (inviteMatch && method === 'POST') {
    if (!effectiveInvite) return respond('HR invitation permission is required', 403)
    const id = inviteMatch[1]
    const prospect = await db
      .prepare('SELECT * FROM hr_recruiting_prospects WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<HRRecruitingProspect>()
    if (!prospect) return respond('Prospect not found', 404)
    if (officeScoped && (!prospect.target_office_id || !officeScoped.includes(prospect.target_office_id))) {
      return respond('Prospect is outside your managed office scope', 403)
    }
    if (prospect.do_not_contact === 1) return respond('Cannot invite a prospect marked Do Not Contact', 400)
    if (prospect.converted_user_id) return respond('This prospect has already joined the workspace', 409)

    const body = await request.json<{
      email?: string
      role?: 'salesperson' | 'broker' | 'assistant'
      targetOfficeId?: string | null
      targetTeamId?: string | null
      targetCareerTier?: string | null
    }>().catch(() => ({} as Record<string, undefined>))

    const email = (body.email || prospect.email || '').trim().toLowerCase()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond('A valid email address is required before sending an invitation', 400)
    }

    const role =
      body.role && ['salesperson', 'broker', 'assistant'].includes(body.role)
        ? body.role
        : prospect.target_role || 'salesperson'

    if (session.role !== 'admin' && roleAtLeast(role, 'broker')) {
      return respond('Only admins can invite broker or admin-level users', 403)
    }

    const existingUser = await db
      .prepare('SELECT id FROM users WHERE email = ? AND tenant_id = ?')
      .bind(email, session.tenantId)
      .first()
    if (existingUser) return respond('This email is already a member of your workspace', 409)

    const inviter = await db
      .prepare('SELECT name FROM users WHERE id = ?')
      .bind(session.userId)
      .first<{ name: string }>()
    const tenant = await getTenant(db, session.tenantId)
    if (!inviter || !tenant) return respond('Tenant or inviter not found', 500)

    const targetOfficeId = body.targetOfficeId === undefined ? prospect.target_office_id : body.targetOfficeId
    const targetTeamId = body.targetTeamId === undefined ? prospect.target_team_id : body.targetTeamId
    const targetCareerTier = body.targetCareerTier === undefined ? prospect.target_career_tier : body.targetCareerTier

    const inviteId = newId()
    const token = generateToken()
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

    await db
      .prepare(
        `INSERT INTO invitations (
          id, tenant_id, invited_by, email, name, role, token, expires_at,
          prospect_id, target_office_id, target_team_id, target_career_tier,
          license_number, license_type, license_expiration_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        inviteId,
        session.tenantId,
        session.userId,
        email,
        prospect.full_name,
        role,
        token,
        expiresAt,
        prospect.id,
        targetOfficeId || null,
        targetTeamId || null,
        targetCareerTier || null,
        prospect.license_number || null,
        prospect.license_type || null,
        prospect.license_expiration_date || null
      )
      .run()

    if (env.EMAIL) {
      await sendInvitationEmail(
        env.EMAIL,
        email,
        prospect.full_name,
        inviter.name,
        tenant.name,
        role,
        token,
        env.APP_BASE_URL
      )
    }

    await db
      .prepare(
        `UPDATE hr_recruiting_prospects SET
          email = ?, stage = 'invited', target_role = ?, target_office_id = ?,
          target_team_id = ?, target_career_tier = ?, invitation_id = ?,
          revision = revision + 1, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        email,
        role,
        targetOfficeId || null,
        targetTeamId || null,
        targetCareerTier || null,
        inviteId,
        prospect.id,
        session.tenantId
      )
      .run()

    await db
      .prepare(
        `INSERT INTO hr_recruiting_events (id, tenant_id, prospect_id, actor_id, event_type, detail_json)
         VALUES (?, ?, ?, ?, 'workspace_invited', ?)`
      )
      .bind(
        `rev_${newId().replace(/-/g, '').slice(0, 12)}`,
        session.tenantId,
        prospect.id,
        session.userId,
        JSON.stringify({ invitationId: inviteId, email, role })
      )
      .run()

    return respond({ invitationId: inviteId, stage: 'invited', email }, 201)
  }

  return null
}

/**
 * Called from /api/auth/accept-invite after creating the new user row.
 * Hydrates license details, hr_member_profiles, team membership, onboarding start,
 * and marks any linked hr_recruiting_prospects row as joined.
 */
export async function hydrateAcceptedInvitation(
  db: D1Database,
  userId: string,
  invite: {
    id: string
    tenant_id: string
    invited_by: string
    role: string
    prospect_id?: string | null
    target_office_id?: string | null
    target_team_id?: string | null
    target_career_tier?: string | null
    license_number?: string | null
    license_type?: string | null
    license_expiration_date?: string | null
  }
): Promise<void> {
  try {
    if (invite.license_number) {
      await db
        .prepare(
          `UPDATE users SET license_number = ?, license_state = 'NY', license_expiration_date = ?, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(invite.license_number, invite.license_expiration_date || null, userId, invite.tenant_id)
        .run()
    }

    const seq = await ensureMemberProfile(db, invite.tenant_id, userId, invite.invited_by)
    if (seq !== null) {
      const now = new Date().toISOString()
      await db
        .prepare(
          `UPDATE hr_member_profiles SET
            office_id = COALESCE(?, office_id),
            primary_team_id = COALESCE(?, primary_team_id),
            career_tier = COALESCE(?, career_tier),
            dos_license_type = COALESCE(?, dos_license_type),
            onboarding_status = 'in_progress',
            onboarding_started_at = COALESCE(onboarding_started_at, ?),
            updated_at = datetime('now')
           WHERE tenant_id = ? AND user_id = ?`
        )
        .bind(
          invite.target_office_id || null,
          invite.target_team_id || null,
          invite.target_career_tier || null,
          invite.license_type || null,
          now,
          invite.tenant_id,
          userId
        )
        .run()

      if (invite.target_team_id) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO hr_team_memberships (id, tenant_id, team_id, user_id, membership_role, is_primary)
             VALUES (?, ?, ?, ?, 'agent', 1)`
          )
          .bind(`tm_m_${newId().replace(/-/g, '').slice(0, 12)}`, invite.tenant_id, invite.target_team_id, userId)
          .run()
      }

      // Automatically start onboarding workflow for invited agents/staff
      await db
        .prepare(
          `INSERT OR IGNORE INTO hr_agent_workflows (
            tenant_id, user_id, workflow, revision, started_at, steps_json, updated_at, updated_by, completed_steps, total_steps, status
          ) VALUES (?, ?, 'onboarding', 1, ?, '{}', ?, ?, 0, 9, 'in_progress')`
        )
        .bind(invite.tenant_id, userId, now, now, invite.invited_by)
        .run()

      await syncHrSearchRow(db, invite.tenant_id, userId)
    }

    if (invite.prospect_id) {
      await db
        .prepare(
          `UPDATE hr_recruiting_prospects SET
            stage = 'joined', converted_user_id = ?, revision = revision + 1, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`
        )
        .bind(userId, invite.prospect_id, invite.tenant_id)
        .run()
      await db
        .prepare(
          `INSERT INTO hr_recruiting_events (id, tenant_id, prospect_id, actor_id, event_type, detail_json)
           VALUES (?, ?, ?, ?, 'joined', ?)`
        )
        .bind(
          `rev_${newId().replace(/-/g, '').slice(0, 12)}`,
          invite.tenant_id,
          invite.prospect_id,
          userId,
          JSON.stringify({ invitationId: invite.id, userId })
        )
        .run()
    }
  } catch {
    // Non-fatal in minimal test schemas without 086/087 tables
  }
}
