import { notifyProjectLive } from './operations-live'
import { readOperationsBody } from './operations-body'
import type { Env } from '../index'
import type { AuthSession } from './auth'
import {
  operationsManager,
  projectAccess,
  projectCapabilities,
} from './operations-access'
const ok = (data: unknown) =>
  Response.json(
    { success: true, data },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
const err = (error: string, status = 400) =>
  Response.json(
    { success: false, error },
    { status, headers: { 'Cache-Control': 'private, no-store' } },
  )
export async function handleOperationsTeam(
  request: Request,
  env: Env,
  actor: AuthSession,
  author: string,
) {
  const url = new URL(request.url),
    path = url.pathname,
    method = request.method
  if (path === '/api/operations/invitations' && method === 'GET') {
    const invitations = await env.DB.prepare(
      `SELECT m.project_id AS projectId,p.name AS projectName,u.name AS invitedBy,m.revision,m.expires_at AS expiresAt FROM operations_project_members m JOIN operations_projects p ON p.id=m.project_id AND p.tenant_id=m.tenant_id LEFT JOIN users u ON u.id=m.invited_by AND u.tenant_id=m.tenant_id WHERE m.tenant_id=? AND m.user_id=? AND m.state='pending' AND m.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') ORDER BY m.invited_at DESC LIMIT 100`,
    )
      .bind(actor.tenantId, actor.userId)
      .all()
    return ok(invitations.results)
  }
  const match = path.match(
    /^\/api\/operations\/projects\/([A-Za-z0-9_-]+)\/team(?:\/(invite|accept|decline|remove|leave|transfer))?$/,
  )
  if (!match) return null
  const [, projectId, action] = match
  const responding = ['accept', 'decline'].includes(action)
  const access = await projectAccess(env, actor, projectId)
  if (!access && !responding) return err('Project not found', 404)
  const manage =
    !!access && projectCapabilities(actor, access.owner_user_id).manage
  if (method === 'GET' && !action) {
    const members = await env.DB.prepare(
      `SELECT m.user_id AS id,u.name,u.role,u.avatar_url AS avatarUrl,CASE WHEN m.state='pending' AND m.expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 'expired' ELSE m.state END AS state,m.revision FROM operations_project_members m JOIN users u ON u.id=m.user_id AND u.tenant_id=m.tenant_id WHERE m.project_id=? AND m.tenant_id=? ORDER BY u.name`,
    )
      .bind(projectId, actor.tenantId)
      .all()
    const candidates = manage
      ? (
          await env.DB.prepare(
            "SELECT id,name,role,avatar_url AS avatarUrl FROM users WHERE tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson','assistant') ORDER BY name",
          )
            .bind(actor.tenantId)
            .all()
        ).results
      : []
    return ok({
      members: members.results,
      candidates,
      canManage: manage,
      canTransfer: operationsManager(actor),
    })
  }
  if (method !== 'POST' || !action) return err('Method not allowed', 405)
  let body: Record<string, unknown>
  try {
    body = await readOperationsBody(request, 4096)
  } catch (error) {
    return err((error as Error).message)
  }
  const target =
    responding || action === 'leave' ? actor.userId : String(body.userId || '')
  const user = await env.DB.prepare(
    'SELECT id,name,role,is_active FROM users WHERE id=? AND tenant_id=?',
  )
    .bind(target, actor.tenantId)
    .first<{ id: string; name: string; role: string; is_active: number }>()
  if (!user) return err('Select a member of this workspace')
  if (
    ['invite', 'transfer', 'accept'].includes(action) &&
    (!user.is_active ||
      !['admin', 'broker', 'salesperson', 'assistant'].includes(user.role))
  )
    return err('Select an active eligible member of this workspace')
  const revision = body.revision
  const now = new Date().toISOString(),
    command = crypto.randomUUID()
  const project = await env.DB.prepare(
    'SELECT owner_user_id,version FROM operations_projects WHERE id=? AND tenant_id=?',
  )
    .bind(projectId, actor.tenantId)
    .first<{ owner_user_id: string | null; version: number }>()
  if (!project) return err('Project not found', 404)
  if (target === project.owner_user_id && action !== 'transfer')
    return err('The project lead cannot be removed or invited')
  const member = await env.DB.prepare(
    'SELECT * FROM operations_project_members WHERE project_id=? AND tenant_id=? AND user_id=?',
  )
    .bind(projectId, actor.tenantId, target)
    .first<{ state: string; revision: number; expires_at: string }>()
  const managerGuard = "(owner_user_id=? OR ? IN ('admin','broker'))"
  let guard = '',
    args: unknown[] = [],
    message = '',
    ownerChange = false
  if (responding) {
    if (
      !member ||
      member.state !== 'pending' ||
      member.revision !== revision ||
      member.expires_at <= now
    )
      return err('This invitation is no longer pending', 409)
    guard =
      "EXISTS(SELECT 1 FROM operations_project_members m WHERE m.project_id=operations_projects.id AND m.tenant_id=operations_projects.tenant_id AND m.user_id=? AND m.state='pending' AND m.revision=? AND m.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))"
    args = [target, revision]
    message = `${author} ${action === 'accept' ? 'accepted' : 'declined'} the project invitation.`
  } else if (action === 'invite') {
    if (!manage)
      return err('Only the lead or management can invite teammates', 403)
    if (
      member &&
      (member.state === 'accepted' ||
        (member.state === 'pending' && member.expires_at > now))
    )
      return err(
        'This person is already on the team or has a pending invitation',
        409,
      )
    guard = managerGuard
    args = [actor.userId, actor.role]
    message = `${author} invited ${user.name} to the project.`
  } else if (action === 'remove' || action === 'leave') {
    if (action === 'remove' && !manage)
      return err('Only the lead or management can remove teammates', 403)
    if (
      !member ||
      !['pending', 'accepted'].includes(member.state) ||
      member.revision !== revision
    )
      return err('Team membership changed. Reload and retry.', 409)
    guard = `${action === 'remove' ? managerGuard : '1'} AND EXISTS(SELECT 1 FROM operations_project_members m WHERE m.project_id=operations_projects.id AND m.tenant_id=operations_projects.tenant_id AND m.user_id=? AND m.revision=? AND m.state IN ('pending','accepted'))`
    args =
      action === 'remove'
        ? [actor.userId, actor.role, target, revision]
        : [target, revision]
    message =
      action === 'leave'
        ? `${author} left the project.`
        : `${author} removed ${user.name} from the project.`
  } else if (action === 'transfer') {
    if (!operationsManager(actor))
      return err('Only management can transfer project ownership', 403)
    if (user.role === 'assistant')
      return err('An assistant cannot lead a project')
    guard = "? IN ('admin','broker')"
    args = [actor.role]
    ownerChange = true
    message = `${author} assigned ${user.name} as project lead.`
  } else return err('Unknown team action')
  const winner =
    'EXISTS(SELECT 1 FROM operations_projects WHERE id=? AND tenant_id=? AND last_command_id=?)'
  const winArgs = [projectId, actor.tenantId, command]
  const activeGuard =
    'EXISTS(SELECT 1 FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role=?)'
  const targetRoles =
    action === 'transfer'
      ? "'admin','broker','salesperson'"
      : "'admin','broker','salesperson','assistant'"
  const targetGuard = ['invite', 'transfer', 'accept'].includes(action)
    ? ` AND EXISTS(SELECT 1 FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN (${targetRoles}))`
    : ''
  const statements = [
    env.DB.prepare(
      `UPDATE operations_projects SET version=version+1,last_command_id=?,updated_at=?,${ownerChange ? 'owner_user_id=?,owner=?' : 'owner_user_id=owner_user_id'} WHERE id=? AND tenant_id=? AND version=? AND (${guard}) AND ${activeGuard}${targetGuard}`,
    ).bind(
      command,
      now,
      ...(ownerChange ? [target, user.name] : []),
      projectId,
      actor.tenantId,
      project.version,
      ...args,
      actor.userId,
      actor.tenantId,
      actor.role,
      ...(targetGuard ? [target, actor.tenantId] : []),
    ),
  ]
  if (action === 'invite') {
    const expires = new Date(Date.now() + 7 * 86400000).toISOString()
    statements.push(
      env.DB.prepare(
        `INSERT INTO operations_project_members(tenant_id,project_id,user_id,state,invited_by,invited_at,expires_at,revision) SELECT ?,?,?,'pending',?,?,?,? WHERE ${winner} ON CONFLICT(project_id,user_id) DO UPDATE SET state='pending',invited_by=excluded.invited_by,invited_at=excluded.invited_at,expires_at=excluded.expires_at,accepted_at=NULL,revoked_at=NULL,revision=excluded.revision`,
      ).bind(
        actor.tenantId,
        projectId,
        target,
        actor.userId,
        now,
        expires,
        (member?.revision || 0) + 1,
        ...winArgs,
      ),
    )
  } else if (ownerChange) {
    // Membership never silently preserves the previous lead's access.
    statements.push(
      env.DB.prepare(
        `UPDATE operations_project_members SET state='revoked',revoked_at=?,revision=revision+1 WHERE project_id=? AND tenant_id=? AND user_id IN (?,?) AND ${winner}`,
      ).bind(
        now,
        projectId,
        actor.tenantId,
        target,
        project.owner_user_id,
        ...winArgs,
      ),
    )
  } else
    statements.push(
      env.DB.prepare(
        `UPDATE operations_project_members SET state=?,accepted_at=?,revoked_at=?,revision=revision+1 WHERE project_id=? AND tenant_id=? AND user_id=? AND revision=? AND ${winner}`,
      ).bind(
        action === 'accept'
          ? 'accepted'
          : action === 'decline'
            ? 'declined'
            : 'revoked',
        action === 'accept' ? now : null,
        ['remove', 'leave'].includes(action) ? now : null,
        projectId,
        actor.tenantId,
        target,
        revision,
        ...winArgs,
      ),
    )
  statements.push(
    env.DB.prepare(
      `INSERT INTO operations_project_comments(id,tenant_id,project_id,author,author_user_id,message,created_at,kind) SELECT ?,?,?,?,?,?,?,'system' WHERE ${winner}`,
    ).bind(
      crypto.randomUUID(),
      actor.tenantId,
      projectId,
      author,
      actor.userId,
      message,
      now,
      ...winArgs,
    ),
    env.DB.prepare(
      `INSERT INTO operations_project_audit_events(id,tenant_id,project_id,task_id,actor_user_id,actor_name,event_type,summary,payload_json,created_at)
       SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${winner}`,
    ).bind(
      crypto.randomUUID(),
      actor.tenantId,
      projectId,
      null,
      actor.userId,
      author,
      `team_${action}`,
      message,
      JSON.stringify({ targetUserId: target, action }),
      now,
      ...winArgs,
    ),
  )
  const results = await env.DB.batch(statements)
  if (results[0].meta.changes !== 1)
    return err('Project or invitation changed. Reload and retry.', 409)
  await notifyProjectLive(env, actor.tenantId, projectId)
  return ok({ changed: true })
}
