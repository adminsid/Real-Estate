import { connectResource } from '../../../scripts/mls-grid/connect-native-page.mjs'
import { getConnectIdentity } from './auth'
import { fail, type Background, type ConnectConfig, type ConnectEnv } from './config'

export const nativeSearchRequest = (url: URL) => /^\/connect\/agent\/media\/[a-f0-9]{64}$/.test(url.pathname) || (url.pathname === '/connect/search' || url.pathname === '/connect/agent/search') ||
  url.pathname === '/' && url.search.length > 1 || url.pathname !== '/' && connectResource(url.pathname)

export async function searchRead(env: ConnectEnv, config: ConnectConfig, path: string, headers?: Headers, method = 'GET') {
  if (!env.CONNECT_SEARCH) fail(503, 'Property search is being prepared. Please try again shortly.')
  return env.CONNECT_SEARCH.fetch(new Request(config.origin + path, { headers, method }))
}

export async function nativeSearch(request: Request, env: ConnectEnv, config: ConnectConfig, _ctx: Background) {
  const url = new URL(request.url)
  const page = (url.pathname === '/connect/search' || url.pathname === '/connect/agent/search') || url.pathname === '/' || url.pathname.startsWith('/listing/') || ['/guide','/how-it-works','/market-analysis','/copyright'].includes(url.pathname)
  if (page && !url.searchParams.has('saved')) {
    if (!config.search) fail(503,'Search is being prepared.')
    const target=new URL((url.pathname==='/connect/search'||url.pathname==='/connect/agent/search')?'/':url.pathname,config.search)
    target.search=url.search
    for(const key of ['connect','connectSave','native'])target.searchParams.delete(key)
    return new Response(null,{status:302,headers:{Location:target.href}})
  }
  const actor = await getConnectIdentity(request, env, config)
  if (!actor) {
    if (url.pathname.startsWith('/api/') || url.pathname.includes('/media/') || /\.(mjs|css|woff2|json|png|svg)$/.test(url.pathname)) fail(401, 'Sign in to Connect to continue.')
    return new Response(null, { status: 302, headers: { Location: '/connect/?returnTo=' + encodeURIComponent(url.pathname + url.search) } })
  }
  const enrich = request.method === 'POST' && /^\/api\/listing\/[\w-]{1,40}\/[\w-]{1,120}\/enrich$/.test(url.pathname)
  if (!['GET', 'HEAD'].includes(request.method) && !enrich) fail(405, 'Method unavailable.')
  if (enrich && (request.headers.get('Origin') !== config.origin || request.headers.get('Content-Type')?.split(';')[0] !== 'application/json')) fail(403, 'Request origin rejected.')
  let path = (url.pathname === '/connect/search' || url.pathname === '/connect/agent/search') ? '/' : url.pathname.replace(/^\/connect\/agent(?=\/media\/)/, '')
  const params = new URLSearchParams(url.search)
  if (params.has('saved')) {
    if (actor.kind !== 'client') fail(403, 'Open a search shared with your account.')
    const saved = await env.DB.prepare('SELECT query FROM connect_saved_searches WHERE tenant_id=? AND contact_id=? AND id=?')
      .bind(actor.tenant_id, actor.contact_id, params.get('saved')).first<{ query: string }>()
    if (!saved) fail(404, 'This saved search is unavailable.')
    return new Response(null, { status: 302, headers: { Location: config.search + '/?' + saved.query + '&browse=1' } })
  }
  if (path === '/') params.set('browse', '1')
  const headers = new Headers()
  if (enrich) { headers.set('Origin', config.origin); headers.set('Content-Type', 'application/json') }
  headers.set('X-Connect-Client', actor.kind === 'client' ? '1' : '0')
  if (actor.kind === 'agent' && actor.brokerName) headers.set('X-Connect-Supervision', 'Viewing as ' + actor.name + ' · Signed in as ' + actor.brokerName)
  const response = await searchRead(env, config, path + (params.size ? '?' + params : ''), headers, enrich ? 'POST' : 'GET')
  return request.method === 'HEAD' ? new Response(null, response) : response
}
