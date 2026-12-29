import type { D1Database, ExecutionContext, Fetcher } from '@cloudflare/workers-types'

type TransactionalEmail = {
  to: string
  from: { email: string; name: string }
  subject: string
  text: string
  html: string
}

export interface ConnectEnv {
  CONNECT_SEARCH?: Pick<Fetcher, 'fetch'>
  DB: D1Database
  EMAIL?: { send(message: TransactionalEmail): Promise<unknown> }
  JWT_SECRET: string
  FROM_EMAIL: string
  APP_BASE_URL: string
  CONNECT_ORIGIN?: string
  CONNECT_TENANT_ID?: string
  CONNECT_SEARCH_ORIGIN?: string
}

export interface ConnectConfig {
  origin: string
  workspace: string
  search: string | null
  tenant: string
}

export type Background = Pick<ExecutionContext, 'waitUntil'>

export function applicationOrigin(input?: string): string | null {
  if (!input) return null
  try {
    const url = new URL(input)
    const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
    if (
      (url.protocol !== 'https:' && !loopback) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash
    ) return null
    return url.origin
  } catch {
    return null
  }
}

export function getConnectConfig(env: ConnectEnv): ConnectConfig | null {
  const origin = applicationOrigin(env.CONNECT_ORIGIN)
  const workspace = applicationOrigin(env.APP_BASE_URL)
  if (!origin || !workspace || !env.CONNECT_TENANT_ID || !env.JWT_SECRET) return null
  return { origin, workspace, tenant: env.CONNECT_TENANT_ID, search: applicationOrigin(env.CONNECT_SEARCH_ORIGIN) }
}

export function isConnectRequest(url: URL, config: ConnectConfig): boolean {
  return url.origin === config.origin && (
    config.origin !== config.workspace || url.pathname === '/connect' || url.pathname.startsWith('/connect/')
  )
}

export class ConnectError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export function fail(status: number, message: string): never {
  throw new ConnectError(status, message)
}

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json({ success: true, data }, { status, headers })
}

export function connectError(error: unknown) {
  if (error instanceof ConnectError) return Response.json({ success: false, error: error.message }, { status: error.status })
  console.error('connect_request_failed')
  return Response.json({ success: false, error: 'Connect is temporarily unavailable.' }, { status: 503 })
}

export async function readBody(request: Request, origin: string): Promise<Record<string, unknown>> {
  if (request.headers.get('Origin') !== origin) fail(403, 'Invalid request origin.')
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json' || !request.body) {
    fail(400, 'Send a JSON request.')
  }
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let raw = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 12_288) fail(413, 'This request is too large.')
      raw += decoder.decode(chunk.value, { stream: true })
    }
  } finally {
    await reader.cancel()
  }
  try {
    const body: unknown = JSON.parse(raw + decoder.decode())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>
  } catch { /* The error below also covers malformed JSON. */ }
  return fail(400, 'Check the request and try again.')
}

export function emailAddress(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ? email : null
}

function safeText(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

export async function sendConnectEmail(env: ConnectEnv, to: string, subject: string, text: string) {
  if (!env.EMAIL || !emailAddress(env.FROM_EMAIL)) fail(503, 'Connect email is unavailable.')
  await env.EMAIL.send({
    from: { email: env.FROM_EMAIL, name: 'Prime America Real Estate' },
    to, subject, text,
    html: '<div style="font:16px/1.6 system-ui;color:#162a32;max-width:560px;margin:24px auto">' +
      '<p style="font-weight:bold">Prime America Connect</p>' +
      text.split('\n\n').map(line => '<p>' + safeText(line).replace(/\n/g, '<br>') + '</p>').join('') +
      '</div>',
  })
}

export function redirect(location: string, headers?: Headers) {
  const responseHeaders = new Headers(headers)
  responseHeaders.set('Location', location)
  responseHeaders.set('Cache-Control', 'private, no-store')
  responseHeaders.set('Referrer-Policy', 'no-referrer')
  return new Response(null, { status: 303, headers: responseHeaders })
}
