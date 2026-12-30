/**
 * search.test.ts
 * Regression tests for GET /api/search (Command Palette).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import handler from '../index'
import { signJWT } from '../lib/crypto'

const TEST_JWT_SECRET = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'
const TEST_INTERNAL_SECRET = 'test-internal-secret-value-do-not-share'

async function createSessionCookie(userId: string, tenantId: string, role: string): Promise<string> {
  const jwt = await signJWT({ userId, tenantId, role }, TEST_JWT_SECRET)
  return `re_session=${encodeURIComponent(jwt)}`
}

function makeEnv(overrides: Record<string, any> = {}) {
  return {
    __STATIC_CONTENT: {},
    DB: {
      prepare: (query: string) => ({
        bind: (...params: any[]) => ({
          first: async () => query === 'SELECT role FROM users WHERE id=? AND tenant_id=? AND is_active=1' && params[0] === 'u1' && params[1] === 't1' ? {role:'salesperson'} : null,
          all: async () => ({ results: [] }),
          run: async () => ({}),
        }),
      }),
    } as unknown as any,
    EMAIL_TOKENS_KV: {
      get: async () => null,
      put: async () => {},
      delete: async () => {},
    } as unknown as any,
    EMAIL: { send: async () => {} },
    JWT_SECRET: TEST_JWT_SECRET,
    INTERNAL_API_SECRET: TEST_INTERNAL_SECRET,
    APP_NAME: 'Test',
    APP_ENV: 'test',
    APP_BASE_URL: 'https://workspace.primeamericany.com',
    FROM_EMAIL: 'test@example.com',
    INVENTORY_WORKER_URL: 'https://inventory.primeamericarealestate.com',
    CRM: {} as any,
    TRANSACTIONS: {} as any,
    ASSETS_BUCKET: {} as any,
    ANALYTICS: {} as any,
    ...overrides,
  }
}

function makeCtx(): ExecutionContext {
  return {
    waitUntil: async () => {},
    passThroughOnException: () => {},
  } as unknown as ExecutionContext
}

describe('GET /api/search', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('returns 401 for unauthenticated requests', async () => {
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/search?q=test'),
      makeEnv(),
      makeCtx()
    )
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.success).toBe(false)
    expect(body.error).toMatch(/Unauthorized/i)
  })

  it('returns empty arrays for a query shorter than 2 characters', async () => {
    const cookie = await createSessionCookie('u1', 't1', 'salesperson')
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/search?q=a', {
        headers: { Cookie: cookie },
      }),
      makeEnv(),
      makeCtx()
    )

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(body.data.contacts).toEqual([])
    expect(body.data.transactions).toEqual([])
    expect(body.data.listings).toEqual([])
  })

  it('returns structured results for a valid authenticated query', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ summary: 'search', listings: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const env = makeEnv({
      DB: {
        prepare: (query: string) => ({
          bind: (...params: any[]) => ({
            first: async () => query === 'SELECT role FROM users WHERE id=? AND tenant_id=? AND is_active=1' && params[0] === 'u1' && params[1] === 't1' ? {role:'salesperson'} : null,
            all: async () => ({
              results: [
                { id: 'c1', first_name: 'Alice', last_name: 'Smith', email: 'alice@test', phone: '555-1234', status: 'active' },
              ],
            }),
            run: async () => ({}),
          }),
        }),
      } as unknown as any,
    })

    const cookie = await createSessionCookie('u1', 't1', 'salesperson')
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/search?q=alice', {
        headers: { Cookie: cookie },
      }),
      env,
      makeCtx()
    )

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data.contacts)).toBe(true)
    expect(body.data.contacts.length).toBeGreaterThanOrEqual(0)
    expect(Array.isArray(body.data.transactions)).toBe(true)
    expect(Array.isArray(body.data.listings)).toBe(true)

    const inventoryCall = fetchSpy.mock.calls.at(-1) as any
    const headers = new Headers(inventoryCall[1]?.headers)
    expect(headers.get('Authorization')).toBe(`Bearer ${TEST_INTERNAL_SECRET}`)
    expect(headers.get('X-User-Id')).toBe('u1')
    expect(headers.get('X-Tenant-Id')).toBe('t1')
    expect(headers.get('X-User-Role')).toBe('salesperson')
  })

  it('does not expose /api/hr/search as a second divergent endpoint', async () => {
    const cookie = await createSessionCookie('u1', 't1', 'salesperson')
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/hr/search?q=test', {
        headers: { Cookie: cookie },
      }),
      makeEnv(),
      makeCtx()
    )

    // /api/hr/search falls into the HR block, passes auth, but fails role check
    // and never reaches a search handler. It is not a second search endpoint.
    expect(res.status).toBe(403)
  })

  it('searches Inventory by address across statuses and returns compact listing results', async () => {
    const fetchSpy = vi.fn(async (input: string) => {
      const target = new URL(input)
      if (target.searchParams.get('directory') !== '1' ||
          target.searchParams.get('summary') !== 'search' ||
          target.searchParams.get('view') !== 'all' ||
          target.searchParams.get('status') !== 'all' ||
          target.searchParams.get('q') !== '23-10 31st Ave' ||
          target.searchParams.get('limit') !== '5') return Response.json({ summary: 'search', listings: [] })

      return Response.json({ summary: 'search', listings: [
        { id: 'closed', name: 'Seller engagement', status: 'closed', data: { fullAddress: '23-10 31st Ave', city: 'Astoria' } },
        { id: 'archive', name: 'Earlier listing', status: 'expired', isArchived: true, data: { fullAddress: '23-10 31st Ave', unitNumber: '2B' } },
      ] })
    })
    globalThis.fetch = fetchSpy
    const cookie = await createSessionCookie('u1', 't1', 'salesperson')
    const response = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/search?q=%2023-10%2031st%20Ave%20', { headers: { Cookie: cookie } }),
      makeEnv(),
      makeCtx()
    )

    expect(response.status).toBe(200)
    expect((await response.json()).data.listings).toEqual([
      expect.objectContaining({ id: 'closed', address: '23-10 31st Ave', status: 'closed', city: 'Astoria' }),
      expect.objectContaining({ id: 'archive', address: '23-10 31st Ave', status: 'expired', unitNumber: '2B', isArchived: true }),
    ])
  })
})
