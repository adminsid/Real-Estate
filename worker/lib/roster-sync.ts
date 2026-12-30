import type { RosterSyncResult, RosterReviewReason } from '../../src/domain/hr-roster-sync'

export class RosterSyncError extends Error {}

interface NyLicenseRow {
  business_name?: string
  business_address_1?: string
  business_city?: string
  business_state?: string
  business_zip?: string
  county?: string
  license_holder_name?: string
  license_expiration_date?: string
  license_number?: string
  license_type?: string
}

function escapeSocrataLiteral(value: string): string {
  return value.replace(/'/g, "''")
}

function isoDatePart(value?: string | null): string | null {
  if (!value) return null
  const date = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null
}

async function fetchPaginatedBusinessRoster(
  fieldSelect: string,
  businessName: string
): Promise<NyLicenseRow[]> {
  const whereByBusiness = `upper(business_name)=upper('${escapeSocrataLiteral(businessName)}')`
  const pageSize = 1000
  const maxPages = 15 // supports up to 15,000 active agents per brokerage
  const all: NyLicenseRow[] = []

  for (let page = 0; page < maxPages; page++) {
    const companyUrl =
      `https://data.ny.gov/resource/yg7h-zjbf.json?$select=${encodeURIComponent(fieldSelect)}` +
      `&$where=${encodeURIComponent(whereByBusiness)}` +
      `&$limit=${pageSize}&$offset=${page * pageSize}`
    const companyRes = await fetch(companyUrl)
    if (!companyRes.ok) {
      throw new RosterSyncError('Failed to load company agent roster from NY dataset')
    }
    const rows = await companyRes.json<NyLicenseRow[]>()
    if (!Array.isArray(rows)) {
      throw new RosterSyncError('NY DOS returned an invalid roster payload. No Workspace changes were saved.')
    }
    all.push(...rows)
    if (rows.length < pageSize) break
  }
  return all
}

async function loadAdditionalOfficeLicenses(
  db: D1Database,
  tenantId: string,
  primaryLicense: string
): Promise<string[]> {
  try {
    const table = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hr_offices'")
      .first<{ name?: string }>()
    if (!table?.name) return []
    const rows = await db
      .prepare(
        `SELECT dos_license_number FROM hr_offices
         WHERE tenant_id = ? AND is_active = 1
           AND dos_license_number IS NOT NULL AND TRIM(dos_license_number) != ''`
      )
      .bind(tenantId)
      .all<{ dos_license_number?: string | null }>()
    const extra: string[] = []
    for (const row of rows.results || []) {
      const lic = (row.dos_license_number || '').trim().toUpperCase()
      if (lic && lic !== primaryLicense && !extra.includes(lic)) extra.push(lic)
    }
    return extra
  } catch {
    return []
  }
}

async function syncMemberDosStatuses(
  db: D1Database,
  tenantId: string,
  syncedAt: string,
  updates: Array<{ userId: string; status: string; licenseType: string | null }>
): Promise<void> {
  if (!updates.length) return
  try {
    const table = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hr_member_profiles'")
      .first<{ name?: string }>()
    if (!table?.name) return
    const stmts: D1PreparedStatement[] = []
    for (const item of updates) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO hr_member_profiles (tenant_id, user_id, dos_status, dos_license_type, dos_last_synced_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(tenant_id, user_id) DO UPDATE SET
               dos_status = excluded.dos_status,
               dos_license_type = COALESCE(excluded.dos_license_type, hr_member_profiles.dos_license_type),
               dos_last_synced_at = excluded.dos_last_synced_at,
               updated_at = datetime('now')`
          )
          .bind(tenantId, item.userId, item.status, item.licenseType, syncedAt)
      )
    }
    // Batch in chunks of 100 to stay well within D1 batch limits for 1,000+ agents
    for (let i = 0; i < stmts.length; i += 100) {
      await db.batch(stmts.slice(i, i + 100))
    }
  } catch {
    // Graceful no-op on minimal test fixtures without hr_member_profiles
  }
}

export async function syncCompanyLicenseDataFromNY(
  db: D1Database, tenantId: string, companyLicenseNumber: string,
): Promise<RosterSyncResult & { autoCreatedUsers: number }> {
  const normalizedLicense = companyLicenseNumber.trim().toUpperCase()
  if (!normalizedLicense) {
    throw new RosterSyncError('Company license number is required for NY dataset sync')
  }

  const fieldSelect = 'business_name,business_address_1,business_city,business_state,business_zip,county,license_holder_name,license_expiration_date,license_number,license_type'
  const whereByLicense = `license_number='${escapeSocrataLiteral(normalizedLicense)}'`
  const lookupUrl = `https://data.ny.gov/resource/yg7h-zjbf.json?$select=${encodeURIComponent(fieldSelect)}&$where=${encodeURIComponent(whereByLicense)}&$limit=5`

  const lookupRes = await fetch(lookupUrl)
  if (!lookupRes.ok) {
    throw new RosterSyncError('Failed to query NY active license dataset')
  }
  const lookupRows = await lookupRes.json<NyLicenseRow[]>()
  if (!Array.isArray(lookupRows) || lookupRows.length === 0) {
    throw new RosterSyncError('No NY active record found for the provided company license number')
  }

  const primary = lookupRows[0]
  const businessName = (primary.business_name || '').trim()
  if (!businessName) {
    throw new RosterSyncError('NY dataset returned an invalid business profile for this license number')
  }

  const seenBusinesses = new Set<string>([businessName.toUpperCase()])
  const companyRows = await fetchPaginatedBusinessRoster(fieldSelect, businessName)

  // Multi-office support: also pull any distinct business names associated with active branch offices
  const extraOfficeLicenses = await loadAdditionalOfficeLicenses(db, tenantId, normalizedLicense)
  for (const branchLicense of extraOfficeLicenses) {
    const branchUrl = `https://data.ny.gov/resource/yg7h-zjbf.json?$select=${encodeURIComponent(fieldSelect)}&$where=${encodeURIComponent(`license_number='${escapeSocrataLiteral(branchLicense)}'`)}&$limit=5`
    const branchRes = await fetch(branchUrl).catch(() => null)
    if (!branchRes || !branchRes.ok) continue
    const branchRows = await branchRes.json<NyLicenseRow[]>().catch(() => [])
    const branchBusiness = (branchRows[0]?.business_name || '').trim()
    if (!branchBusiness || seenBusinesses.has(branchBusiness.toUpperCase())) continue
    seenBusinesses.add(branchBusiness.toUpperCase())
    const extraRows = await fetchPaginatedBusinessRoster(fieldSelect, branchBusiness)
    companyRows.push(...extraRows)
  }

  if (!Array.isArray(companyRows) || !companyRows.length) {
    throw new RosterSyncError('NY DOS returned an empty or incomplete roster. No Workspace changes were saved; try again later.')
  }
  const dedup = new Map<string, NyLicenseRow>()
  for (const row of companyRows) {
    const key = (row.license_number || '').trim().toUpperCase()
    if (!key) throw new RosterSyncError('NY DOS returned a record without a license number. No changes were saved.')
    const previous = dedup.get(key)
    if (previous && isoDatePart(previous.license_expiration_date) !== isoDatePart(row.license_expiration_date)) {
      throw new RosterSyncError('NY DOS returned conflicting expiration dates for one license. No changes were saved.')
    }
    dedup.set(key, row)
  }

  const agents = Array.from(dedup.values()).sort((a, b) => (a.license_holder_name || '').localeCompare(b.license_holder_name || ''))
  const syncedAt = new Date().toISOString()

  const payload = {
    dataset: 'yg7h-zjbf',
    syncedAt,
    businessName,
    syncedBusinesses: Array.from(seenBusinesses),
    businessAddress: {
      line1: primary.business_address_1 || null,
      city: primary.business_city || null,
      state: primary.business_state || null,
      zip: primary.business_zip || null,
      county: primary.county || null,
    },
    totalAgents: agents.length,
    truncated: agents.length > 2500,
    agents: agents.slice(0, 2500).map((row) => ({
      licenseHolderName: row.license_holder_name || null,
      licenseNumber: row.license_number || null,
      licenseType: row.license_type || null,
      licenseExpirationDate: isoDatePart(row.license_expiration_date),
    })),
  }

  const users = await db.prepare(`
    SELECT id, name, email, license_number, role, license_state, license_expiration_date
    FROM users WHERE tenant_id = ?
      AND (role IN ('salesperson', 'broker') OR COALESCE(license_number, '') != '')
    ORDER BY name COLLATE NOCASE, id
  `).bind(tenantId).all<{
    id: string; name: string; email: string; license_number: string | null
    role: string; license_state: string | null; license_expiration_date: string | null
  }>()
  const people = users.results || []
  const licenseKey = (value: string | null | undefined) => (value || '').trim().toUpperCase()
  const licenseCounts = new Map<string, number>()
  for (const person of people) {
    if (licenseKey(person.license_state) && licenseKey(person.license_state) !== 'NY') continue
    const key = licenseKey(person.license_number)
    if (key) licenseCounts.set(key, (licenseCounts.get(key) || 0) + 1)
  }
  const updatedUsersList: RosterSyncResult['updatedUsersList'] = []
  const unchangedUsersList: RosterSyncResult['unchangedUsersList'] = []
  const reviewUsersList: RosterSyncResult['reviewUsersList'] = []
  const dosStatusUpdates: Array<{ userId: string; status: string; licenseType: string | null }> = []
  const matchedKeys = new Set<string>()
  const statements: D1PreparedStatement[] = []
  const today = syncedAt.slice(0, 10)
  const plus60 = new Date(Date.now() + 60 * 86400 * 1000).toISOString().slice(0, 10)

  for (const person of people) {
    const key = licenseKey(person.license_number)
    const state = licenseKey(person.license_state)
    const agent = dedup.get(key)
    const expirationDate = isoDatePart(agent?.license_expiration_date)
    const profile = { id: person.id, name: person.name, email: person.email, licenseNumber: person.license_number }
    let reason: RosterReviewReason | undefined
    if (state && state !== 'NY') reason = 'other_state'
    else if (!key) reason = 'missing_license'
    else if ((licenseCounts.get(key) || 0) > 1) reason = 'duplicate_license'
    else if (!agent) reason = 'not_found'
    else if (!expirationDate) reason = 'missing_expiration'
    // A registry record with any NY Workspace association is not a new person.
    if (agent && (!state || state === 'NY')) matchedKeys.add(key)
    if (reason || !expirationDate) {
      reviewUsersList.push({ ...profile, reason: reason || 'missing_expiration' })
      const computedStatus =
        reason === 'not_found'
          ? 'missing_from_dos'
          : reason === 'duplicate_license'
            ? 'license_mismatch'
            : 'untracked'
      dosStatusUpdates.push({ userId: person.id, status: computedStatus, licenseType: agent?.license_type || null })
      continue
    }

    const computedStatus =
      expirationDate < today ? 'expired' : expirationDate <= plus60 ? 'expiring_soon' : 'verified'
    dosStatusUpdates.push({ userId: person.id, status: computedStatus, licenseType: agent?.license_type || null })

    const previousExpirationDate = isoDatePart(person.license_expiration_date)
    if (previousExpirationDate === expirationDate && person.license_state === 'NY') {
      unchangedUsersList.push({ ...profile, expirationDate })
      continue
    }
    statements.push(db.prepare(`
      UPDATE users SET license_state = 'NY', license_expiration_date = ?, updated_at = datetime('now')
      WHERE id = ? AND tenant_id = ?
        AND license_number IS ? AND license_state IS ? AND license_expiration_date IS ?
    `).bind(expirationDate, person.id, tenantId, person.license_number, person.license_state, person.license_expiration_date))
    updatedUsersList.push({ ...profile, previousExpirationDate, expirationDate, previousState: person.license_state })
  }
  const registryOnlyList = agents.filter((agent) => !matchedKeys.has(licenseKey(agent.license_number))).map((agent) => ({
    name: agent.license_holder_name || 'Unknown agent', licenseNumber: licenseKey(agent.license_number),
    expirationDate: isoDatePart(agent.license_expiration_date),
  }))
  // Commit credential changes and the successful-sync snapshot together.
  statements.push(db.prepare(`
    UPDATE tenants SET company_license_number = ?, company_license_holder_name = ?,
      company_license_type = ?, company_license_expiration_date = ?,
      company_license_synced_at = ?, company_agents_json = ? WHERE id = ?
  `).bind(normalizedLicense, primary.license_holder_name || null, primary.license_type || null,
    isoDatePart(primary.license_expiration_date), syncedAt, JSON.stringify(payload), tenantId))
  const saved = await db.batch(statements)
  for (let index = updatedUsersList.length - 1; index >= 0; index--) {
    if (saved[index].meta.changes === 1) continue
    const [person] = updatedUsersList.splice(index, 1)
    reviewUsersList.push({ id: person.id, name: person.name, email: person.email, licenseNumber: person.licenseNumber, reason: 'profile_changed' })
  }
  await syncMemberDosStatuses(db, tenantId, syncedAt, dosStatusUpdates)
  return {
    businessName, totalAgents: agents.length, workspaceUsers: people.length,
    matchedUsers: updatedUsersList.length + unchangedUsersList.length,
    licenseNumber: normalizedLicense, licenseHolderName: primary.license_holder_name || null,
    licenseType: primary.license_type || null, licenseExpirationDate: isoDatePart(primary.license_expiration_date), syncedAt,
    updatedUsers: updatedUsersList.length, unchangedUsers: unchangedUsersList.length,
    updatedUsersList, unchangedUsersList, reviewUsersList, registryOnlyList,
    autoCreatedUsers: 0,
  }
}
