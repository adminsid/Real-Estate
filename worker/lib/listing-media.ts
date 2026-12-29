import type { Env } from '../index'
import { getSession } from './auth'
import { can } from './permissions'
import { resolveTenantForHostname } from './tenant'

interface MediaListing {
  id: string
  heroMediaUrl?: string | null
  media?: { mediaUrl: string }[]
}

/** Absolute same-origin URLs also work in older clients that resolve relative URLs against Inventory. */
export function listingMediaURLs<T extends MediaListing>(listing: T, origin?: string, share = '', inviteToken = ''): T {
  if (!origin) return listing
  const rewrite = (value: string) => {
    const source = new URL(value, 'https://inventory.primeamericarealestate.com')
    if (source.origin !== 'https://inventory.primeamericarealestate.com' || !source.pathname.startsWith(`/api/media/${encodeURIComponent(listing.id)}/`)) return value
    const target = new URL(source.pathname, origin)
    if (share) target.searchParams.set('share', share)
    else if (inviteToken) {
      target.searchParams.set('accessMode', 'invite')
      target.searchParams.set('accessToken', inviteToken)
    }
    return target.href
  }
  return {
    ...listing,
    heroMediaUrl: listing.heroMediaUrl ? rewrite(listing.heroMediaUrl) : listing.heroMediaUrl,
    ...(listing.media ? { media: listing.media.map(media => ({ ...media, mediaUrl: rewrite(media.mediaUrl) })) } : {}),
  }
}

interface MediaLink {
  listing_id: string
  audience: 'public' | 'invite_only'
  invite_token: string
  agent_id: string
}

/** Inventory rechecks the current asset, audience, token and tenant before serving originals or derivatives. */
export async function listingMediaResponse(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const fail = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } })
  if (!['GET', 'HEAD'].includes(request.method)) return fail(405)
  const match = url.pathname.match(/^\/api\/media\/([\w-]+)\/(?:documents\/)?([^/]+)$/)
  if (!match || /%2f|%5c|%00/i.test(match[2])) return fail(404)
  const target = new URL(url.pathname, env.INVENTORY_WORKER_URL)
  const headers = new Headers({ Accept: request.headers.get('Accept') || '*/*' })
  const width = url.searchParams.get('w')
  if (width) {
    if (!['320', '640', '960', '1280', '1920', '2560'].includes(width)) return fail(400)
    target.searchParams.set('w', width)
  }
  const share = url.searchParams.get('share')
  if (share) {
    const alias = share.match(/^([ps])\/([\w-]{1,100})$/)
    if (!alias) return fail(404)
    const tenant = await resolveTenantForHostname(url.hostname, env.DB)
    if (!tenant) return fail(404)
    const link = await env.DB.prepare('SELECT listing_id,audience,invite_token,agent_id FROM listing_public_links WHERE tenant_id=? AND kind=? AND code=?')
      .bind(tenant.id, alias[1], alias[2]).first<MediaLink>()
    if (!link || link.listing_id !== match[1]) return fail(404)
    if (alias[1] === 's') {
      const agent = await env.DB.prepare("SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('salesperson','broker','admin')")
        .bind(link.agent_id, tenant.id).first()
      if (!agent) return fail(404)
    }
    if (link.audience === 'invite_only') {
      if (!link.invite_token) return fail(404)
      target.searchParams.set('accessMode', 'invite')
      target.searchParams.set('accessToken', link.invite_token)
    } else if (link.audience !== 'public') return fail(404)
    // Do not attach the viewer's session: an admin viewing an old share must not bypass revocation.
  } else if (url.searchParams.get('accessMode') === 'invite' && url.searchParams.get('accessToken')) {
    target.searchParams.set('accessMode', 'invite')
    target.searchParams.set('accessToken', url.searchParams.get('accessToken')!)
  } else {
    const session = await getSession(request, env.JWT_SECRET, env.DB)
    if (session) {
      if (!await can(session.userId, session.role, 'listings', 'read', env.DB)) return fail(403)
      headers.set('Authorization', `Bearer ${env.INTERNAL_API_SECRET}`)
      headers.set('X-Tenant-Id', session.tenantId)
      headers.set('X-User-Id', session.userId)
      headers.set('X-User-Role', session.role)
    }
  }
  const upstream = await fetch(target.href, { method: request.method, headers, redirect: 'manual' })
  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel()
    return fail(502)
  }
  const responseHeaders = new Headers(upstream.headers)
  responseHeaders.set('Cache-Control', 'private, no-store')
  responseHeaders.set('Referrer-Policy', 'no-referrer')
  responseHeaders.set('X-Content-Type-Options', 'nosniff')
  responseHeaders.delete('Set-Cookie')
  return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers: responseHeaders })
}
