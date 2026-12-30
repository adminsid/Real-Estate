import type { Env } from '../index'
import type { AuthSession } from './auth'
import { verifyJWT } from './crypto'
import { canImpersonate } from './permissions'
import { projectAccess } from './operations-access'
export interface ProjectLiveIdentity extends AuthSession {
  expiresAt: number
}
export async function currentProjectActor(
  env: Env,
  identity: AuthSession,
  projectId: string,
) {
  const user = await env.DB.prepare(
    'SELECT role,name,avatar_url FROM users WHERE id=? AND tenant_id=? AND is_active=1',
  )
    .bind(identity.userId, identity.tenantId)
    .first<{ role: string; name: string; avatar_url: string | null }>()
  if (!user) return null
  if (identity.impersonatedBy) {
    const principal = await env.DB.prepare(
      'SELECT role FROM users WHERE id=? AND tenant_id=? AND is_active=1',
    )
      .bind(identity.impersonatedBy, identity.tenantId)
      .first<{ role: string }>()
    if (!principal || !canImpersonate(principal.role, user.role)) return null
  }
  const actor = { ...identity, role: user.role }
  if (!(await projectAccess(env, actor, projectId))) return null
  return {
    actor,
    name: (user.name || identity.userId).slice(0, 120),
    avatarUrl: user.avatar_url,
  }
}
export async function notifyProjectLive(
  env: Env,
  tenantId: string,
  projectId: string,
) {
  if (!env.OPERATIONS_LIVE) return
  try {
    const room = env.OPERATIONS_LIVE.get(
      env.OPERATIONS_LIVE.idFromName(`${tenantId}:${projectId}`),
    )
    const response = await room.fetch(
      new Request('https://project-room/changed', {
        method: 'POST',
        headers: { 'X-Project-Id': projectId, 'X-Tenant-Id': tenantId },
      }),
    )
    if (!response.ok) console.error('Project update notification unavailable')
  } catch {
    console.error('Project update notification unavailable')
  }
}
export async function openProjectLive(
  request: Request,
  env: Env,
  actor: AuthSession,
  projectId: string,
) {
  if (request.method !== 'GET') return new Response(null, { status: 405 })
  if (request.headers.get('Origin') !== new URL(request.url).origin)
    return new Response(null, { status: 403 })
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
    return new Response(null, { status: 426 })
  if (!(await projectAccess(env, actor, projectId)))
    return new Response(null, { status: 404 })
  if (!env.OPERATIONS_LIVE) return new Response(null, { status: 503 })
  const token = request.headers
    .get('Cookie')
    ?.match(/(?:^|;\s*)re_session=([^;]+)/)?.[1]
  const claims = token
    ? await verifyJWT(decodeURIComponent(token), env.JWT_SECRET)
    : null
  if (!claims?.exp) return new Response(null, { status: 401 })
  const identity: ProjectLiveIdentity = {
    ...actor,
    expiresAt: Math.min(claims.exp * 1000, Date.now() + 15 * 60 * 1000),
  }
  return env.OPERATIONS_LIVE.get(
    env.OPERATIONS_LIVE.idFromName(`${actor.tenantId}:${projectId}`),
  ).fetch(
    new Request('https://project-room/connect', {
      headers: {
        Upgrade: 'websocket',
        'X-Project-Id': projectId,
        'X-Tenant-Id': actor.tenantId,
        'X-Project-Actor': JSON.stringify(identity),
      },
    }),
  )
}
