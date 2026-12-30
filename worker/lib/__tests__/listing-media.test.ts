import { afterEach, describe, expect, it, vi } from 'vitest'
import { listingMediaResponse, listingMediaURLs } from '../listing-media'
import { signJWT } from '../crypto'

const secret = 'synthetic-photo-test-secret-32-characters'
const origin = 'https://workspace.example.com'
const inventory = 'https://inventory.primeamericarealestate.com'
const asset = '/api/media/listing-a/photo.jpg'
const link = { tenant_id: 't1', listing_id: 'listing-a', audience: 'invite_only', invite_token: 'current-invitation', kind: 'p', code: 'share-code', agent_id: '' }
function env(overrides: Record<string, unknown> = {}) {
  return {
    INVENTORY_WORKER_URL: inventory, INTERNAL_API_SECRET: secret, JWT_SECRET: secret,
    DB: { prepare: (sql: string) => ({ bind: () => ({
      first: async () => sql.includes('tenant_hostnames') ? { id: 't1' }
        : sql.includes('listing_public_links') ? link
        : sql.includes('is_active=1') ? { role: 'salesperson' } : null,
      all: async () => ({ results: [] }),
    }) }) }, ...overrides,
  } as Parameters<typeof listingMediaResponse>[1]
}
afterEach(() => vi.unstubAllGlobals())
describe('listing media delivery', () => {
  it('returns same-origin URLs that carry the share alias without exposing invitation tokens', () => {
    const listing = listingMediaURLs({ id: 'listing-a', heroMediaUrl: asset, media: [{ mediaUrl: inventory + asset }, { mediaUrl: 'https://vendor.example/photo.jpg' }] }, origin, 'p/share-code')
    expect(listing.heroMediaUrl).toBe(origin + asset + '?share=p%2Fshare-code')
    expect(listing.media?.[0].mediaUrl).toBe(listing.heroMediaUrl)
    expect(listing.media?.[1].mediaUrl).toBe('https://vendor.example/photo.jpg')
  })
  it('authorizes guest image requests with the stored alias, preserves sizing and Accept, and streams privately', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response('photo', { headers: { 'Content-Type': 'image/webp' } }))
    vi.stubGlobal('fetch', upstream)
    const response = await listingMediaResponse(new Request(origin + asset + '?share=p/share-code&w=640', { headers: { Accept: 'image/webp' } }), env())
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('photo')
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    const [url, options] = upstream.mock.calls[0]
    expect(new URL(url).searchParams.get('accessToken')).toBe('current-invitation')
    expect(new URL(url).searchParams.get('accessMode')).toBe('invite')
    expect(new URL(url).searchParams.get('w')).toBe('640')
    expect(new Headers(options.headers).get('Accept')).toBe('image/webp')
    expect(new Headers(options.headers).has('Authorization')).toBe(false)
    expect(options.redirect).toBe('manual')
  })
  it('rejects a share alias for another listing before requesting any media', async () => {
    const upstream = vi.fn(); vi.stubGlobal('fetch', upstream)
    const response = await listingMediaResponse(new Request(origin + '/api/media/listing-b/photo.jpg?share=p/share-code'), env())
    expect(response.status).toBe(404)
    expect(upstream).not.toHaveBeenCalled()
  })
  it('forwards the authenticated Workspace identity, never the browser cookies', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response('photo'))
    vi.stubGlobal('fetch', upstream)
    const jwt = await signJWT({ userId: 'reader', tenantId: 't1', role: 'salesperson' }, secret)
    await listingMediaResponse(new Request(origin + asset, { headers: { Cookie: `re_session=${jwt}` } }), env())
    const headers = new Headers(upstream.mock.calls[0][1].headers)
    expect(headers.get('X-Tenant-Id')).toBe('t1')
    expect(headers.get('X-User-Id')).toBe('reader')
    expect(headers.get('X-User-Role')).toBe('salesperson')
    expect(headers.has('Cookie')).toBe(false)
  })
  it('keeps anonymous originals anonymous and preserves upstream revocation', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', upstream)
    const response = await listingMediaResponse(new Request(origin + asset), env())
    expect(response.status).toBe(404)
    expect(new Headers(upstream.mock.calls[0][1].headers).has('Authorization')).toBe(false)
  })
  it('rejects upstream redirects without forwarding credentials or exposing their destination', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { Location: 'https://outside.example/' } }))
    vi.stubGlobal('fetch', upstream)
    const response = await listingMediaResponse(new Request(origin + asset), env())
    expect(response.status).toBe(502)
    expect(response.headers.has('Location')).toBe(false)
    expect(upstream.mock.calls[0][1].redirect).toBe('manual')
  })
  it('does not use a viewer session to bypass a revoked invitation', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', upstream)
    const jwt = await signJWT({ userId: 'admin', tenantId: 't1', role: 'admin' }, secret)
    const response = await listingMediaResponse(new Request(origin + asset + '?share=p/share-code', { headers: { Cookie: `re_session=${jwt}` } }), env())
    expect(response.status).toBe(404)
    expect(new Headers(upstream.mock.calls[0][1].headers).has('Authorization')).toBe(false)
  })
  it.each(['unknown-host', 'missing-alias', 'disabled-agent'])('rejects %s without reading media', async reason => {
    const upstream = vi.fn(); vi.stubGlobal('fetch', upstream)
    const denied = env({ DB: { prepare: (sql: string) => ({ bind: () => ({ first: async () =>
      sql.includes('tenant_hostnames') ? reason === 'unknown-host' ? null : { id: 't1' }
      : sql.includes('listing_public_links') ? reason === 'missing-alias' ? null : link : null,
    }) }) } })
    const response = await listingMediaResponse(new Request(origin + asset + `?share=${reason === 'disabled-agent' ? 's' : 'p'}/share-code`), denied)
    expect(response.status).toBe(404)
    expect(upstream).not.toHaveBeenCalled()
  })
})
