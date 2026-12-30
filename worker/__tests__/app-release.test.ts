import { describe, expect, it, vi } from 'vitest'
vi.mock('__STATIC_CONTENT_MANIFEST', () => ({
  default: JSON.stringify({ 'app-release.json': 'release-content-hash.json' }),
}))
import handler from '../index'
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext
describe('public deployment release metadata', () => {
  it('returns only build identity from the deployed static manifest with no cache or session requirement', async () => {
    const get = vi.fn().mockResolvedValue({ id: 'new-release', builtAt: '2026-10-29T12:00:00Z' })
    const response = await handler.fetch(
      new Request('https://workspace.test/api/app-release'),
      { __STATIC_CONTENT: { get } } as never,
      ctx
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ id: 'new-release', builtAt: '2026-10-29T12:00:00Z' })
    expect(get).toHaveBeenCalledWith('release-content-hash.json', 'json')
  })
  it('fails closed when a deployment has no valid release metadata', async () => {
    const response = await handler.fetch(
      new Request('https://workspace.test/api/app-release'),
      { __STATIC_CONTENT: { get: async () => null } } as never,
      ctx
    )
    expect(response.status).toBe(503)
  })
})
