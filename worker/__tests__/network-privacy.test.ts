import { describe, expect, it } from 'vitest'
import handler from '../index'
import { signJWT } from '../lib/crypto'

const secret = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'

describe('new Network contact visibility', () => {
  it.each([
    [{}, 1], [{ is_private: true }, 1], [{ is_private: null }, 1],
    [{ is_private: false }, 0], [{ is_private: 0 }, 0],
  ])('defaults to private and respects explicit sharing: %j', async (visibility, expected) => {
    const writes: { sql: string; params: unknown[] }[] = []
    const env = {
      JWT_SECRET: secret, APP_ENV: 'test', __STATIC_CONTENT: {},
      DB: { prepare: (sql: string) => ({ bind: (...params: unknown[]) => ({
        first: async () => sql.includes('SELECT role FROM users') ? { role: 'admin' } : null,
        all: async () => ({results:[]}),
        run: async () => { writes.push({ sql, params }); return { success: true,meta:{changes:1} } },
      }) }) },
    }
    const jwt = await signJWT({ userId: 'u1', tenantId: 't1', role: 'admin' }, secret)
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com/api/network', {
      method: 'POST', headers: { Cookie: `re_session=${encodeURIComponent(jwt)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Contact', ...visibility }),
    }), env as never, { waitUntil() {}, passThroughOnException() {} } as ExecutionContext)
    expect(response.status).toBe(200)
    expect(writes[0].params[18]).toBe(expected)
    expect(writes.filter(write => write.sql.includes('INSERT INTO notifications'))).toHaveLength(expected ? 0 : 1)
  })
})
