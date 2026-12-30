import { describe, it, expect, vi, afterEach } from 'vitest'
import handler from '../index'
import { signJWT } from '../lib/crypto'

const SECRET = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'
const URL = 'https://workspace.primeamericany.com/api/tenant/sync-ny-license'
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext
const agent = {
  license_holder_name: 'JANE AGENT', license_number: '10401234567',
  license_type: 'REAL ESTATE SALESPERSON', license_expiration_date: '2028-06-30T00:00:00.000',
}
const user = {
  id: 'u1', name: 'Jane Agent', email: 'jane@example.com', role: 'salesperson',
  license_number: '10401234567', license_state: 'NY', license_expiration_date: '2026-06-30', is_active: 1,
}
type StateAgent = Partial<typeof agent>
type WorkspaceUser = Omit<typeof user, 'license_number' | 'license_expiration_date'> & {
  license_number: string | null; license_expiration_date: string | null
}
async function sync({ users = [user], agents = [agent], role = 'admin', companyLicense = '10999999999', authenticated = true, failWrite = false, concurrentEdit = false }:
  { users?: WorkspaceUser[]; agents?: StateAgent[]; role?: string; companyLicense?: string | null; authenticated?: boolean; failWrite?: boolean; concurrentEdit?: boolean } = {}) {
  const writes: { query: string; args: unknown[] }[] = []
  const queries: string[] = []
  const primary = { ...agent, business_name: 'PRIME AMERICA REAL ESTATE', license_number: '10999999999' }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | globalThis.URL) => {
    const request = new globalThis.URL(String(input))
    return Response.json(request.searchParams.get('$limit') === '5' ? [primary] : agents)
  }))
  const db = {
    prepare(query: string) {
      queries.push(query)
      return { bind(...args: unknown[]) {
        return {
          first: async () => query.includes('FROM users WHERE id') ? { role, is_active: 1 }
            : query.includes('company_license_number FROM tenants') ? { company_license_number: companyLicense } : null,
          all: async () => ({ results: users }),
          run: async () => {
            if (failWrite && query.includes('UPDATE users')) throw new Error('Database unavailable')
            writes.push({ query, args })
            return { success: true, meta: { changes: concurrentEdit && query.includes('UPDATE users') ? 0 : 1 } }
          },
        }
      } }
    },
    async batch(statements: { run(): Promise<unknown> }[]) {
      if (failWrite) throw new Error('Database unavailable')
      return Promise.all(statements.map((statement) => statement.run()))
    },
  }
  const jwt = await signJWT({ userId: 'admin1', tenantId: 'tenant1', role }, SECRET)
  const response = await handler.fetch(new Request(URL, {
    method: 'POST', headers: authenticated ? { Cookie: `re_session=${encodeURIComponent(jwt)}` } : {},
  }), { DB: db, JWT_SECRET: SECRET } as any, ctx)
  const json = await response.json<any>()
  return { response, json, result: json.data?.licenseSync, writes, queries }
}

afterEach(() => vi.unstubAllGlobals())

describe('POST /api/tenant/sync-ny-license', () => {
  it('rejects unauthenticated requests', async () => {
    expect((await sync({ authenticated: false })).response.status).toBe(401)
  })
  it('rejects salespeople', async () => {
    expect((await sync({ role: 'salesperson' })).response.status).toBe(403)
  })
  it('requires a configured company license', async () => {
    expect((await sync({ companyLicense: null })).response.status).toBe(400)
  })
  it('updates the matching license expiration and reports before and after', async () => {
    const { response, result, writes } = await sync()
    expect(response.status).toBe(200)
    expect(writes.find((write) => write.query.includes('UPDATE users'))?.args).toContain('2028-06-30')
    expect(result.updatedUsers).toBe(1)
    expect(result.updatedUsersList).toEqual([expect.objectContaining({
      id: 'u1', name: 'Jane Agent', licenseNumber: '10401234567',
      previousExpirationDate: '2026-06-30', expirationDate: '2028-06-30',
    })])
  })
  it.each([
    ['different license', { license_number: '10409999999' }],
    ['missing license', { license_number: null }],
    ['another state', { license_state: 'NJ' }],
  ])('does not use a similar name to overwrite an agent with %s', async (_, overrides) => {
    const { result, writes } = await sync({ users: [{ ...user, ...overrides }] })
    expect(writes.filter((write) => write.query.includes('UPDATE users'))).toHaveLength(0)
    expect(result.reviewUsersList).toHaveLength(1)
    expect(result.registryOnlyList).toHaveLength(1)
  })
  it('does not rewrite an unchanged license', async () => {
    const { result, writes } = await sync({ users: [{ ...user, license_expiration_date: '2028-06-30' }] })
    expect(writes.filter((write) => write.query.includes('UPDATE users'))).toHaveLength(0)
    expect(result.unchangedUsers).toBe(1)
  })
  it('keeps the existing expiration when NY DOS has no date and flags it for review', async () => {
    const { result, writes } = await sync({ agents: [{ ...agent, license_expiration_date: undefined }] })
    expect(writes.filter((write) => write.query.includes('UPDATE users'))).toHaveLength(0)
    expect(result.reviewUsersList[0].reason).toBe('missing_expiration')
  })
  it('refuses ambiguous workspace license ownership', async () => {
    const { result, writes } = await sync({ users: [user, { ...user, id: 'u2', name: 'Another Person' }] })
    expect(writes.filter((write) => write.query.includes('UPDATE users'))).toHaveLength(0)
    expect(result.reviewUsersList.map((person: { reason: string }) => person.reason)).toEqual(['duplicate_license', 'duplicate_license'])
  })
  it('reports registry-only records without claiming profiles were created or users removed', async () => {
    const { result, writes } = await sync({ users: [{ ...user, license_number: '10409999999' }] })
    expect(result.autoCreatedUsers).toBe(0)
    expect(result.registryOnlyList).toEqual([expect.objectContaining({ name: 'JANE AGENT', licenseNumber: '10401234567' })])
    expect(writes.some((write) => /INSERT INTO users|DELETE FROM users|is_active\s*=/.test(write.query))).toBe(false)
  })
  it('rejects an invalid registry response before saving a successful sync', async () => {
    const { response, writes, json } = await sync({ agents: [] })
    expect(json.error).toContain('empty or incomplete roster')
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(writes).toHaveLength(0)
  })
  it('guards concurrent HR edits and reports a skipped update instead of a false before/after', async () => {
    const { result, writes } = await sync({ concurrentEdit: true })
    const update = writes.find((write) => write.query.includes('UPDATE users'))!
    expect(update.query).toMatch(/license_number IS \? AND license_state IS \? AND license_expiration_date IS \?/)
    expect(update.args.slice(-3)).toEqual(['10401234567', 'NY', '2026-06-30'])
    expect(result.updatedUsers).toBe(0)
    expect(result.reviewUsersList[0].reason).toBe('profile_changed')
  })
  it('does not record a successful sync if the database update fails', async () => {
    const { response, writes } = await sync({ failWrite: true })
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(writes).toHaveLength(0)
  })
})
