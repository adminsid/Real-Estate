import type { D1Database } from '@cloudflare/workers-types'
import {
  CODE_LIFETIMES, DEFAULT_CLIENT_ACCESS, INACTIVITY_LIMITS, SESSION_LIFETIMES, SESSION_LIMITS,
  type ClientAccessPolicy,
} from '../../../src/domain/connect-client-access'
import { fail, json, readBody, type ConnectConfig, type ConnectEnv } from './config'
import type { StaffIdentity } from './auth'

interface PolicyRow {
  code_lifetime: number
  inactivity: number
  session_lifetime: number
  session_limit: number
  expire_on_resend: number
  version: number
}

export async function clientAccessPolicy(db: D1Database, tenant: string) {
  const row = await db.prepare('SELECT * FROM connect_client_policies WHERE tenant_id=?').bind(tenant).first<PolicyRow>()
  const policy: ClientAccessPolicy = row ? {
    codeLifetime: row.code_lifetime, inactivity: row.inactivity, sessionLifetime: row.session_lifetime,
    sessionLimit: row.session_limit, expireOnResend: Boolean(row.expire_on_resend),
  } : { ...DEFAULT_CLIENT_ACCESS }
  return { policy, version: row?.version ?? 0 }
}

function policyBody(body: Record<string, unknown>): ClientAccessPolicy {
  const oneOf = (choices: readonly number[], value: unknown): value is number => typeof value === 'number' && choices.includes(value)
  if (!oneOf(CODE_LIFETIMES, body.codeLifetime) || !oneOf(INACTIVITY_LIMITS, body.inactivity) ||
    !oneOf(SESSION_LIFETIMES, body.sessionLifetime) || !oneOf(SESSION_LIMITS, body.sessionLimit) ||
    typeof body.expireOnResend !== 'boolean') fail(400, 'Choose valid client access settings.')
  return {
    codeLifetime: body.codeLifetime, inactivity: body.inactivity, sessionLifetime: body.sessionLifetime,
    sessionLimit: body.sessionLimit, expireOnResend: body.expireOnResend,
  }
}

export function clientDevice(request: Request) {
  const agent = request.headers.get('User-Agent') || ''
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Browser'
  const device = /iPhone|iPad/.test(agent) ? 'iOS' : /Android/.test(agent) ? 'Android' : /Windows/.test(agent) ? 'Windows' : /Macintosh|Mac OS X/.test(agent) ? 'Mac' : /Linux/.test(agent) ? 'Linux' : ''
  return device ? `${browser} on ${device}` : browser
}

export async function manageClientAccess(request: Request, env: ConnectEnv, config: ConnectConfig, staff: StaffIdentity) {
  if (staff.broker_id || !['broker', 'admin'].includes(staff.role)) fail(403, 'Brokerage management access is required.')
  const url = new URL(request.url)
  const { policy, version } = await clientAccessPolicy(env.DB, config.tenant)
  if (url.pathname === '/api/connect/client-access') {
    if (request.method === 'GET') return json({ policy, version, canEdit: staff.canWrite })
    if (request.method !== 'POST') fail(405, 'Method unavailable.')
    if (!staff.canWrite) fail(403, 'This Workspace session can only view client access.')
    const body = await readBody(request, config.workspace)
    const next = policyBody(body)
    if (!Number.isSafeInteger(body.version) || Number(body.version) < 0) fail(400, 'Reload the current settings before saving.')
    if (body.version !== version) fail(409, 'These settings changed elsewhere. Reload before saving again.')
    const now = Math.floor(Date.now() / 1000)
    const [saved] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO connect_client_policies
        (tenant_id,code_lifetime,inactivity,session_lifetime,session_limit,expire_on_resend,version,updated_by,updated_at)
        VALUES (?,?,?,?,?,?,1,?,?) ON CONFLICT(tenant_id) DO UPDATE SET
        code_lifetime=excluded.code_lifetime,inactivity=excluded.inactivity,session_lifetime=excluded.session_lifetime,
        session_limit=excluded.session_limit,expire_on_resend=excluded.expire_on_resend,
        version=connect_client_policies.version+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at
        WHERE connect_client_policies.version=?`)
        .bind(config.tenant, next.codeLifetime, next.inactivity, next.sessionLifetime, next.sessionLimit,
          Number(next.expireOnResend), staff.user_id, now, body.version),
      env.DB.prepare(`INSERT INTO connect_client_access_audit(tenant_id,actor_id,action,created_at)
        SELECT ?,?,'policy_updated',? WHERE changes()>0`).bind(config.tenant, staff.user_id, now),
    ])
    if (!saved.meta.changes) fail(409, 'These settings changed elsewhere. Reload before saving again.')
    return json({ ...await clientAccessPolicy(env.DB, config.tenant), canEdit: staff.canWrite })
  }

  if (request.method === 'POST') {
    if (!staff.canWrite) fail(403, 'This Workspace session can only view client sessions.')
    const body = await readBody(request, config.workspace)
    const all = body.action === 'end_client'
    if ((!all && body.action !== 'end_session') || typeof body.id !== 'string' ||
      !(all ? /^[\w-]{1,180}$/ : /^[a-f0-9]{64}$/).test(body.id)) fail(400, 'Choose a client session to end.')
    const match = all ? 'a.contact_id=?' : 's.id=?'
    // Resolve the tenant-scoped contact first; staff sessions are never managed here.
    const target = await env.DB.prepare(`SELECT a.contact_id FROM connect_sessions s
      JOIN connect_access a ON a.id=s.access_id AND a.tenant_id=s.tenant_id
      WHERE s.tenant_id=? AND ${match} LIMIT 1`).bind(config.tenant, body.id).first<{ contact_id: string }>()
    if (!target) fail(404, 'This client session is no longer available.')
    const now = Math.floor(Date.now() / 1000)
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM connect_sessions WHERE tenant_id=? AND access_id IS NOT NULL AND ${all
        ? 'access_id IN (SELECT id FROM connect_access WHERE tenant_id=? AND contact_id=?)' : 'id=?'}`)
        .bind(...(all ? [config.tenant, config.tenant, body.id] : [config.tenant, body.id])),
      env.DB.prepare('INSERT INTO connect_client_access_audit(tenant_id,actor_id,action,contact_id,created_at) VALUES (?,?,?,?,?)')
        .bind(config.tenant, staff.user_id, all ? 'client_sessions_ended' : 'session_ended', target.contact_id, now),
    ])
    return json({ ended: true })
  }
  if (request.method !== 'GET') fail(405, 'Method unavailable.')
  const now = Math.floor(Date.now() / 1000)
  const query = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 100)
  const offset = Math.min(10000, Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0)))
  const { results } = await env.DB.prepare(`SELECT s.id,a.contact_id AS contactId,
    trim(c.first_name || ' ' || c.last_name) AS name,a.email,s.device,COALESCE(NULLIF(s.created_at,0),s.expires_at-604800) AS createdAt,
    COALESCE(NULLIF(s.last_seen_at,0),s.expires_at-604800) AS lastSeenAt,MIN(s.expires_at,COALESCE(NULLIF(s.created_at,0),s.expires_at-604800)+?) AS expiresAt,s.remembered
    FROM connect_sessions s JOIN connect_access a ON a.id=s.access_id AND a.tenant_id=s.tenant_id
    JOIN contacts c ON c.id=a.contact_id AND c.tenant_id=a.tenant_id
    JOIN users u ON u.id=c.assigned_to AND u.tenant_id=c.tenant_id
    WHERE s.tenant_id=? AND s.expires_at>? AND COALESCE(NULLIF(s.created_at,0),s.expires_at-604800)+?>?
      AND (?=0 OR COALESCE(NULLIF(s.last_seen_at,0),s.expires_at-604800)+?>?) AND a.revoked_at IS NULL AND a.accepted_at IS NOT NULL
      AND lower(trim(c.email))=a.email AND c.is_active=1 AND COALESCE(c.is_archived,0)=0
      AND u.is_active=1 AND u.role IN ('salesperson','broker','admin')
      AND (?='' OR instr(lower(c.first_name || ' ' || c.last_name || ' ' || a.email),?)>0)
    ORDER BY s.last_seen_at DESC,s.rowid DESC LIMIT 51 OFFSET ?`)
    .bind(policy.sessionLifetime, config.tenant, now, policy.sessionLifetime, now,
      policy.inactivity, policy.inactivity, now, query, query, offset).all()
  return json({ sessions: results.slice(0, 50), more: results.length > 50, canEdit: staff.canWrite })
}
