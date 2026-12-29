import { describe, expect, it } from 'vitest'
import handler from '../index'
import { signJWT } from '../lib/crypto'

const secret = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'

describe('deal compensation directory', () => {
  it.each(['broker', 'salesperson'])('returns active tenant agents to a %s without exposing HR data', async role => {
    const queries: { sql: string; params: unknown[] }[] = []
    const agents = [{ id: 'agent-with-hr-plan', name: 'Test Agent', email: 'agent@example.com', role: 'salesperson', phone: '555-0100', license_number: '10401234567' }]
    const env = {
      JWT_SECRET: secret, APP_ENV: 'test', __STATIC_CONTENT: {},
      DB: { prepare: (sql: string) => ({ bind: (...params: unknown[]) => ({
        first: async () => sql.includes('SELECT role FROM users') ? { role } : null,
        all: async () => { queries.push({ sql, params }); return { results: agents } },
      }) }) },
    }
    const jwt = await signJWT({ userId: 'u1', tenantId: 't1', role }, secret)
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com/api/directory/users', {
      headers: { Cookie: `re_session=${encodeURIComponent(jwt)}` },
    }), env as never, { waitUntil() {}, passThroughOnException() {} } as ExecutionContext)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true, data: agents })
    expect(queries[0].sql).toContain('tenant_id = ?')
    expect(queries[0].sql).toContain('is_active = 1')
    expect(queries[0].sql).not.toContain('SELECT *')
    expect(queries[0].params).toEqual(['t1'])
  })
})
