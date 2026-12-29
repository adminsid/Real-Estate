import { isServiceRequest } from './service-auth'
import type { Env } from '../index'
import { requireAuth } from './auth'
import { can } from './permissions'
import { resolveTenantForHostname } from './tenant'
export async function listingLiveRoute(request: Request, env: Env, publicListing: (source: string) => Promise<string | null>): Promise<Response> {
  const url = new URL(request.url)
  const fail = (status: number) => new Response(null, { status })
  if (!env.LISTING_EVENTS) return fail(503)
  let tenantId: string, listingId = '', publicChanged = false, publicContentChanged = false, revokePublic = false
  const internal = url.pathname.startsWith('/api/internal/')
  if (internal) {
    if (request.method !== (url.pathname.endsWith('listing-live') ? 'GET' : 'POST')) return fail(405)
    if (!await isServiceRequest(request,env.INTERNAL_API_SECRET)) return fail(401)
    if (url.pathname.endsWith('listing-live')) {
      const tenant = request.headers.get('X-Tenant-Id') || ''
      if (!/^[\w-]{1,120}$/.test(tenant)) return fail(400)
      return env.LISTING_EVENTS.get(env.LISTING_EVENTS.idFromName(`${tenant}:workspace`)).fetch(request)
    }
    if (Number(request.headers.get('Content-Length')) > 2048) return fail(413)
    const body = await request.json().catch(() => null)
    if (!body || typeof body.tenantId !== 'string' || !/^[\w-]{1,120}$/.test(body.tenantId)) return fail(400)
    if (typeof body.listingId !== 'string' || !/^[\w-]{1,120}$/.test(body.listingId)) return fail(400)
    tenantId = body.tenantId
    listingId = body.listingId
    publicChanged = body.publicChanged === true
    publicContentChanged = body.publicContentChanged === true
    revokePublic = body.revokePublic === true
  } else {
    if (request.method !== 'GET') return fail(405)
    if (request.headers.get('Origin') !== url.origin) return fail(403)
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return fail(426)
    if (url.pathname === '/api/listings/live') {
      const session = await requireAuth(request, env.JWT_SECRET, env.DB)
      if (!await can(session.userId, session.role, 'listings', 'read', env.DB)) return fail(403)
      tenantId = session.tenantId
    } else {
      const tenant = await resolveTenantForHostname(url.hostname, env.DB)
      if (!tenant) return fail(404)
      tenantId = tenant.id
      const source = url.searchParams.get('source') || ''
      const feed = /^\/api\/public\/listings(?:\?[^#]*)?$/.test(source)
      if (!feed && !/^\/api\/public\/(?:listing-context\/[^/?]+|listing-links\/[ps]\/[^/?]+)(?:\?[^#]*)?$/.test(source)) return fail(400)
      if (source.length > 1200) return fail(400)
      if (!feed) {
        const id = await publicListing(source)
        if (!id) return fail(404)
        listingId = id
      }
    }
  }
  // Per-listing public rooms require the existing publication/invitation checks.
  const room = (audience: string) => env.LISTING_EVENTS.get(env.LISTING_EVENTS.idFromName(`${tenantId}:${audience}`))
  if (url.pathname === '/api/internal/listing-change') {
    await Promise.all(['workspace',...(publicContentChanged || revokePublic ? [`listing:${listingId}`] : []),...(publicChanged ? ['public'] : [])].map(audience => room(audience).fetch(new Request('https://listing-events/', { method: 'POST', headers:revokePublic && audience.startsWith('listing:') ? {'X-Revoke':'1'} : {} }))))
    return fail(204)
  }
  return room(url.pathname === '/api/listings/live' ? 'workspace' : listingId ? `listing:${listingId}` : 'public').fetch(request)
}
