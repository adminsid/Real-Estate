import type { D1Database } from '@cloudflare/workers-types'
import { durationLabel } from '../../../src/domain/connect-client-access'
import { clientAccessPolicy, clientDevice } from './client-access'
import { getSession, type AuthSession } from '../auth'
import { generateToken } from '../crypto'
import { can, canImpersonate } from '../permissions'
import { emailAddress, fail, json, redirect, sendConnectEmail, type Background, type ConnectConfig, type ConnectEnv } from './config'

export const connectStaffRole = (role: string) => ['salesperson', 'broker', 'admin'].includes(role)
export const connectManager = (staff: StaffIdentity) => !staff.broker_id && ['broker', 'admin'].includes(staff.role)

const clientSessionCookie = 'pa_connect'
const staffSessionCookie = 'pa_connect_staff'
const challengeCookie = 'pa_connect_code'
const stateCookie = 'pa_connect_handoff'
const temporaryClientLifetime = 12 * 60 * 60
const staffLifetime = 6 * 60 * 60
const nowSeconds = () => Math.floor(Date.now() / 1000)
export const professionalConnectRequest = (request: Request) => /^\/connect\/agent(?:\/|$)/.test(new URL(request.url).pathname)
export const validToken = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

interface StaffKeys {
  tenant_id: string
  user_id: string
  broker_id: string | null
  audit_id: string | null
}

export interface StaffIdentity extends StaffKeys {
  kind: 'agent'
  name: string
  role: string
  canWrite: boolean
  brokerName: string | null
}

export interface ClientIdentity {
  kind: 'client'
  tenant_id: string
  contact_id: string
  access_id: string
  email: string
  name: string
  agentName: string
  agentTitle: string | null
}

export type ConnectIdentity = StaffIdentity | ClientIdentity

function productionCookie(config: ConnectConfig, name: string) {
  return config.origin.startsWith('https:') ? '__Host-' + name : name
}

function tokenCookie(request: Request, config: ConnectConfig, key: string) {
  const name = productionCookie(config, key)
  const pair = (request.headers.get('Cookie') || '').split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(name + '='))
  return pair?.slice(name.length + 1) || ''
}

function cookie(config: ConnectConfig, name: string, value: string, ttl: number, persistent = true) {
  const tls = config.origin.startsWith('https:') ? '; Secure' : ''
  const expiry = persistent ? '; Max-Age=' + ttl : ''
  return productionCookie(config, name) + '=' + value + '; Path=/; HttpOnly; SameSite=Lax' + expiry + tls
}

async function digest(secret: string, purpose: string, value: string) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode('prime-america-connect/' + purpose + '\n' + value))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function withinLimit(env: ConnectEnv, key: string, max: number, period: number, now: number) {
  const row = await env.DB.prepare(`
    INSERT INTO connect_rate_limits(id,hits,until_at) VALUES (?,1,?)
    ON CONFLICT(id) DO UPDATE SET
      hits=CASE WHEN until_at<=? THEN 1 ELSE hits+1 END,
      until_at=CASE WHEN until_at<=? THEN excluded.until_at ELSE until_at END
    WHERE until_at<=? OR hits<?
    RETURNING hits`
  ).bind(await digest(env.JWT_SECRET, 'rate', key), now + period, now, now, now, max).first()
  return Boolean(row)
}

const eligibleAccess = `
  a.revoked_at IS NULL AND (a.accepted_at IS NOT NULL OR (a.emailed_at IS NOT NULL AND a.expires_at>?))
  AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND lower(trim(c.email))=a.email AND u.is_active=1
  AND u.role IN ('salesperson','broker','admin')`
const accessJoin = `JOIN contacts c ON c.id=a.contact_id AND c.tenant_id=a.tenant_id
  JOIN users u ON u.id=c.assigned_to AND u.tenant_id=c.tenant_id`

function loginCode() {
  const random = new Uint32Array(1)
  do { crypto.getRandomValues(random) } while (random[0] >= 4_294_000_000)
  return String(random[0] % 1_000_000).padStart(6, '0')
}

export async function requestLoginCode(
  request: Request, env: ConnectEnv, config: ConnectConfig, body: Record<string, unknown>, ctx: Background,
) {
  const email = emailAddress(body.email)
  if (!email) fail(400, 'Enter a valid email address.')
  const { policy } = await clientAccessPolicy(env.DB, config.tenant)
  const now = nowSeconds()
  let token = generateToken()
  const result = () => json({ sent: true }, 202, { 'Set-Cookie': cookie(config, challengeCookie, token, policy.codeLifetime) })
  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  if (!await withinLimit(env, 'ip:' + ip, 25, 600, now)) return result()
  if (!await withinLimit(env, 'email:' + config.tenant + ':' + email, 3, 600, now)) return result()
  const access = await env.DB.prepare(`
    SELECT a.id FROM connect_access a ${accessJoin} WHERE a.tenant_id=? AND a.email=? AND ${eligibleAccess}`
  ).bind(config.tenant, email, now).first<{ id: string }>()
  if (!access) return result()

  const previous = tokenCookie(request, config, challengeCookie)
  if (validToken(previous)) {
    const ownChallenge = await env.DB.prepare(`SELECT id FROM connect_challenges
      WHERE COALESCE(browser_id,id)=? AND access_id=? AND expires_at>? AND redeemed_by IS NULL LIMIT 1`)
      .bind(await digest(env.JWT_SECRET, 'challenge', previous), access.id, now).first()
    if (ownChallenge) token = previous
  }
  const browser = await digest(env.JWT_SECRET, 'challenge', token)
  const challenge = crypto.randomUUID()
  let code: string, codeHash: string
  do {
    code = loginCode()
    codeHash = await digest(env.JWT_SECRET, 'code', browser + ':' + code)
  } while (await env.DB.prepare(`SELECT id FROM connect_challenges
    WHERE COALESCE(browser_id,id)=? AND code_digest=? AND expires_at>? AND redeemed_by IS NULL LIMIT 1`)
    .bind(browser, codeHash, now).first())
  await env.DB.prepare(`INSERT INTO connect_challenges(id,browser_id,access_id,code_digest,expires_at)
    VALUES (?,?,?,?,?)`).bind(challenge, browser, access.id, codeHash, now + policy.codeLifetime).run()
  ctx.waitUntil((async () => {
    await sendConnectEmail(env, email, 'Your Connect sign-in code',
      'Your Prime America Connect code is ' + code + '.\n\nIt expires in ' + durationLabel(policy.codeLifetime) + '. Enter it in the browser that requested it.')
    const statements = [env.DB.prepare('UPDATE connect_challenges SET delivered_at=? WHERE id=?').bind(nowSeconds(), challenge)]
    if (policy.expireOnResend) statements.push(env.DB.prepare(`DELETE FROM connect_challenges
      WHERE access_id=? AND redeemed_by IS NULL AND rowid<(SELECT rowid FROM connect_challenges WHERE id=?)`)
      .bind(access.id, challenge))
    await env.DB.batch(statements)
  })().catch(async () => {
    await env.DB.prepare('DELETE FROM connect_challenges WHERE id=?').bind(challenge).run()
    console.warn('connect_login_email_failed')
  }))
  return result()
}

export async function verifyLoginCode(
  request: Request, env: ConnectEnv, config: ConnectConfig, body: Record<string, unknown>,
) {
  const invalid = () => fail(401, 'That code could not be verified. Check it or request a new code.')
  const challengeToken = tokenCookie(request, config, challengeCookie)
  const code = body.code
  if (!validToken(challengeToken) || typeof code !== 'string' || !/^\d{6}$/.test(code)) return invalid()
  if (body.remember !== undefined && typeof body.remember !== 'boolean') fail(400, 'Choose whether to stay signed in.')
  const { policy } = await clientAccessPolicy(env.DB, config.tenant)
  const remember = body.remember !== false
  const lifetime = remember ? policy.sessionLifetime : Math.min(temporaryClientLifetime, policy.sessionLifetime)
  const now = nowSeconds()
  const browser = await digest(env.JWT_SECRET, 'challenge', challengeToken)
  const codeHash = await digest(env.JWT_SECRET, 'code', browser + ':' + code)
  const candidate = await env.DB.prepare(`SELECT id FROM connect_challenges
    WHERE COALESCE(browser_id,id)=? AND code_digest=? AND (delivered_at IS NOT NULL OR browser_id IS NULL) AND expires_at>?
      AND redeemed_by IS NULL AND attempts<6 ORDER BY rowid DESC LIMIT 1`).bind(browser, codeHash, now).first<{ id: string }>()
  if (!candidate) {
    await env.DB.prepare(`UPDATE connect_challenges SET attempts=attempts+1
      WHERE COALESCE(browser_id,id)=? AND expires_at>? AND redeemed_by IS NULL AND attempts<6`).bind(browser, now).run()
    return invalid()
  }
  const session = generateToken()
  const sessionHash = await digest(env.JWT_SECRET, 'session', session)
  const statements = [
    env.DB.prepare(`UPDATE connect_challenges SET attempts=attempts+1
      WHERE COALESCE(browser_id,id)=? AND id<>? AND expires_at>? AND redeemed_by IS NULL AND attempts<6`)
      .bind(browser, candidate.id, now),
    env.DB.prepare(`UPDATE connect_challenges SET attempts=attempts+1,redeemed_by=?
      WHERE id=? AND code_digest=? AND (delivered_at IS NOT NULL OR browser_id IS NULL) AND expires_at>? AND redeemed_by IS NULL AND attempts<6 AND EXISTS (
        SELECT 1 FROM connect_access a ${accessJoin} WHERE a.id=connect_challenges.access_id
        AND a.tenant_id=? AND ${eligibleAccess})`)
      .bind(sessionHash, candidate.id, codeHash, now, config.tenant, now),
    env.DB.prepare(`INSERT INTO connect_sessions(id,tenant_id,access_id,expires_at,created_at,last_seen_at,device,remembered)
      SELECT ?,?,access_id,?,?,?,?,? FROM connect_challenges WHERE id=? AND redeemed_by=?`)
      .bind(sessionHash, config.tenant, now + lifetime, now, now, clientDevice(request), Number(remember), candidate.id, sessionHash),
    env.DB.prepare(`UPDATE connect_access SET accepted_at=COALESCE(accepted_at,?)
      WHERE id=(SELECT access_id FROM connect_sessions WHERE id=?)`).bind(now, sessionHash),
  ]
  if (policy.sessionLimit) statements.push(env.DB.prepare(`DELETE FROM connect_sessions
    WHERE tenant_id=? AND access_id=(SELECT access_id FROM connect_challenges WHERE id=?)
      AND (expires_at<=? OR created_at+?<=? OR (?<>0 AND last_seen_at+?<=?))`)
    .bind(config.tenant, candidate.id, now, policy.sessionLifetime, now, policy.inactivity, policy.inactivity, now))
  if (policy.sessionLimit) statements.push(env.DB.prepare(`DELETE FROM connect_sessions
    WHERE tenant_id=? AND access_id=(SELECT access_id FROM connect_challenges WHERE id=?)
      AND id NOT IN (SELECT id FROM connect_sessions WHERE tenant_id=?
        AND access_id=(SELECT access_id FROM connect_challenges WHERE id=?) ORDER BY created_at DESC,rowid DESC LIMIT ?)
      AND EXISTS(SELECT 1 FROM connect_sessions WHERE id=?)`)
    .bind(config.tenant, candidate.id, config.tenant, candidate.id, policy.sessionLimit, sessionHash))
  const [, redeemed, created] = await env.DB.batch(statements)
  if (!redeemed.meta.changes || !created.meta.changes) return invalid()
  const headers = new Headers()
  await preserveLegacyStaffSession(request,env,config,headers)
  headers.append('Set-Cookie', cookie(config, clientSessionCookie, session, lifetime, remember))
  headers.append('Set-Cookie', cookie(config, challengeCookie, '', 0))
  return json({ authorized: true }, 200, headers)
}

export async function staffIdentity(db: D1Database, keys: StaffKeys) {
  const operator = await db.prepare(`
    SELECT name,role FROM users WHERE id=? AND tenant_id=? AND is_active=1`
  ).bind(keys.user_id, keys.tenant_id).first<{ name: string; role: string }>()
  if (!operator || !connectStaffRole(operator.role) || !await can(keys.user_id, operator.role, 'crm', 'read', db)) return null
  let brokerName = null
  if (keys.broker_id) {
    const auditor = await db.prepare(`
      SELECT u.name,u.role FROM users u JOIN impersonation_audit_log l ON l.impersonator_id=u.id
      WHERE l.id=? AND l.target_user_id=? AND l.tenant_id=? AND l.ended_at IS NULL
      AND unixepoch(l.started_at)+7200>? AND u.id=? AND u.tenant_id=l.tenant_id AND u.is_active=1
    `).bind(keys.audit_id, keys.user_id, keys.tenant_id, nowSeconds(), keys.broker_id).first<typeof operator>()
    if (!auditor || !canImpersonate(auditor.role, operator.role) || !await can(keys.broker_id, auditor.role, 'crm', 'read', db)) return null
    brokerName = auditor.name
  }
  const canWrite = !brokerName && await can(keys.user_id, operator.role, 'crm', 'write', db)
  return { ...keys, ...operator, kind: 'agent' as const, canWrite, brokerName }
}

export async function workspaceOperator(request: Request, env: ConnectEnv, config: ConnectConfig) {
  const session = await getSession(request, env.JWT_SECRET, env.DB)
  if (!session) fail(401, 'Sign in to Workspace to continue.')
  if (session.tenantId !== config.tenant) fail(403, 'Connect is unavailable for this account.')
  return session
}

export async function staffFromWorkspace(env: ConnectEnv, session: AuthSession) {
  const staff = await staffIdentity(env.DB, {
    tenant_id: session.tenantId,
    user_id: session.userId,
    broker_id: session.impersonatedBy || null,
    audit_id: session.impersonationLogId || null,
  })
  if (!staff) fail(403, 'Connect is unavailable for this Workspace role.')
  return staff
}

export function startStaffHandoff(request: Request, config: ConnectConfig) {
  const state = generateToken()
  const launch = new URL('/api/connect/handoff', config.workspace)
  launch.searchParams.set('state', state)
  const contact = new URL(request.url).searchParams.get('contact')
  if (contact && /^[\w-]{1,180}$/.test(contact)) launch.searchParams.set('contact', contact)
  return redirect(launch.href, new Headers({ 'Set-Cookie': cookie(config, stateCookie, state, 300) }))
}

export async function issueStaffHandoff(
  request: Request, env: ConnectEnv, config: ConnectConfig, session: AuthSession,
) {
  const url = new URL(request.url)
  const state = url.searchParams.get('state')
  if (!validToken(state)) fail(400, 'Start from the Connect sign-in page.')
  const staff = await staffFromWorkspace(env, session)
  const token = generateToken()
  const now = nowSeconds()
  const expires = Math.min(now + (staff.broker_id ? 7200 : staffLifetime), session.expiresAt || now + 300)
  const hint = url.searchParams.get('contact')
  await env.DB.prepare(`
    INSERT INTO connect_handoffs(id,state_digest,tenant_id,user_id,broker_id,audit_id,contact_hint,expires_at,session_until)
    VALUES (?,?,?,?,?,?,?,?,?)`
  ).bind(
    await digest(env.JWT_SECRET, 'handoff', token), await digest(env.JWT_SECRET, 'state', state),
    staff.tenant_id, staff.user_id, staff.broker_id, staff.audit_id,
    hint && /^[\w-]{1,180}$/.test(hint) ? hint : null, now + 90, expires,
  ).run()
  const callback = new URL('/connect/agent/complete', config.origin)
  callback.searchParams.set('ticket', token)
  return redirect(callback.href)
}

export async function redeemStaffHandoff(request: Request, env: ConnectEnv, config: ConnectConfig) {
  const token = new URL(request.url).searchParams.get('ticket')
  const state = tokenCookie(request, config, stateCookie)
  const fallback = () => redirect(config.origin + '/connect/agent/?signin=agent')
  if (!validToken(token) || !validToken(state)) return fallback()

  const now = nowSeconds()
  const ticket = await digest(env.JWT_SECRET, 'handoff', token)
  const stateHash = await digest(env.JWT_SECRET, 'state', state)
  const row = await env.DB.prepare(`
    SELECT tenant_id,user_id,broker_id,audit_id,contact_hint,session_until FROM connect_handoffs
    WHERE id=? AND state_digest=? AND tenant_id=? AND expires_at>? AND session_until>? AND redeemed_by IS NULL`
  ).bind(ticket, stateHash, config.tenant, now, now).first<StaffKeys & { contact_hint: string | null; session_until: number }>()
  if (!row || !await staffIdentity(env.DB, row)) return fallback()
  const session = generateToken()
  const sessionHash = await digest(env.JWT_SECRET, 'session', session)
  const [claimed] = await env.DB.batch([
    env.DB.prepare('UPDATE connect_handoffs SET redeemed_by=? WHERE id=? AND redeemed_by IS NULL AND expires_at>?')
      .bind(sessionHash, ticket, now),
    env.DB.prepare(`
      INSERT INTO connect_sessions(id,tenant_id,user_id,broker_id,audit_id,expires_at)
      SELECT ?,tenant_id,user_id,broker_id,audit_id,session_until FROM connect_handoffs WHERE id=? AND redeemed_by=?`
    ).bind(sessionHash, ticket, sessionHash),
  ])
  if (!claimed.meta.changes) return fallback()
  const headers = new Headers()
  headers.append('Set-Cookie', cookie(config, staffSessionCookie, session, row.session_until - now))
  headers.append('Set-Cookie', cookie(config, stateCookie, '', 0))
  const next = row.contact_hint ? '/connect/agent/clients/' + encodeURIComponent(row.contact_hint) : '/connect/agent/'
  return redirect(config.origin + next, headers)
}

export async function preserveLegacyStaffSession(request: Request, env: ConnectEnv, config: ConnectConfig, headers: Headers) {
  if (tokenCookie(request, config, staffSessionCookie)) return
  const token = tokenCookie(request, config, clientSessionCookie)
  if (!validToken(token)) return
  const now = nowSeconds()
  const row = await env.DB.prepare('SELECT tenant_id,user_id,broker_id,audit_id,expires_at FROM connect_sessions WHERE id=? AND tenant_id=? AND user_id IS NOT NULL AND expires_at>?')
    .bind(await digest(env.JWT_SECRET, 'session', token), config.tenant, now).first<StaffKeys & {expires_at:number}>()
  if (row && await staffIdentity(env.DB,row)) headers.append('Set-Cookie',cookie(config,staffSessionCookie,token,row.expires_at-now))
}

export async function getConnectIdentity(request: Request, env: ConnectEnv, config: ConnectConfig, activity = false): Promise<ConnectIdentity | null> {
  const professional = professionalConnectRequest(request)
  const token = professional ? tokenCookie(request, config, staffSessionCookie) || tokenCookie(request, config, clientSessionCookie) : tokenCookie(request, config, clientSessionCookie)
  if (!validToken(token)) return null
  const sessionHash = await digest(env.JWT_SECRET, 'session', token)
  const now = nowSeconds()
  const session = await env.DB.prepare(`
    SELECT tenant_id,user_id,broker_id,audit_id,access_id,
      COALESCE(NULLIF(created_at,0),MAX(0,expires_at-604800)) AS created_at,
      COALESCE(NULLIF(last_seen_at,0),MAX(0,expires_at-604800)) AS last_seen_at FROM connect_sessions
    WHERE id=? AND tenant_id=? AND expires_at>?`
  ).bind(sessionHash, config.tenant, now).first<StaffKeys & { access_id: string | null; created_at: number; last_seen_at: number }>()
  if (!session) return null
  if (professional) return session.user_id ? staffIdentity(env.DB, session) : null
  if (session.user_id || !session.access_id) return null
  const { policy } = await clientAccessPolicy(env.DB, config.tenant)
  if (session.created_at + policy.sessionLifetime <= now ||
    (policy.inactivity && session.last_seen_at + policy.inactivity <= now)) return null
  const client = await env.DB.prepare(`
    SELECT a.tenant_id,a.contact_id,a.id AS access_id,a.email,trim(c.first_name || ' ' || c.last_name) AS name,
      u.name AS agentName,u.title AS agentTitle
    FROM connect_access a ${accessJoin}
    WHERE a.tenant_id=? AND a.id=? AND a.accepted_at IS NOT NULL AND ${eligibleAccess}`
  ).bind(config.tenant, session.access_id, now).first<Omit<ClientIdentity, 'kind'>>()
  if (client && activity) {
    await env.DB.prepare('UPDATE connect_sessions SET created_at=CASE WHEN created_at=0 THEN ? ELSE created_at END,last_seen_at=? WHERE id=? AND tenant_id=? AND (created_at=0 OR last_seen_at<?)')
      .bind(session.created_at, now, sessionHash, config.tenant, now).run()
  }
  return client ? { ...client, kind: 'client' } : null
}

export async function signOut(request: Request, env: ConnectEnv, config: ConnectConfig) {
  const professional = professionalConnectRequest(request)
  const staffToken = tokenCookie(request, config, staffSessionCookie)
  const token = professional ? staffToken || tokenCookie(request, config, clientSessionCookie) : tokenCookie(request, config, clientSessionCookie)
  if (validToken(token)) {
    await env.DB.prepare('DELETE FROM connect_sessions WHERE id=? AND tenant_id=? AND ' +
      (professional ? 'user_id IS NOT NULL' : 'user_id IS NULL AND access_id IS NOT NULL'))
      .bind(await digest(env.JWT_SECRET, 'session', token), config.tenant).run()
  }
  const headers = new Headers()
  if (!professional) await preserveLegacyStaffSession(request,env,config,headers)
  headers.append('Set-Cookie', cookie(config, professional ? staffSessionCookie : clientSessionCookie, '', 0))
  if (!professional) headers.append('Set-Cookie', cookie(config, challengeCookie, '', 0))
  // Do not clear the client cookie from a professional response, including legacy logout.
  // Deleting the professional row also invalidates any legacy cookie that still references it.
  return json({}, 200, headers)
}

export async function expireConnectCredentials(db: D1Database) {
  const now = nowSeconds()
  await db.batch([
    db.prepare('DELETE FROM connect_sessions WHERE expires_at<=?').bind(now),
    db.prepare('DELETE FROM connect_challenges WHERE expires_at<=?').bind(now),
    db.prepare('DELETE FROM connect_handoffs WHERE expires_at<=?').bind(now),
    db.prepare('DELETE FROM connect_rate_limits WHERE until_at<=?').bind(now),
  ])
}
