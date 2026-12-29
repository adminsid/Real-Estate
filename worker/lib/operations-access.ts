import type { AuthSession } from './auth'
import type { Env } from '../index'
export const operationsManager = (actor: AuthSession) =>
  ['admin', 'broker'].includes(actor.role)
export function projectVisibility(
  actor: AuthSession,
  alias = 'operations_projects',
) {
  if (!['admin', 'broker', 'salesperson', 'assistant'].includes(actor.role))
    return { sql: '0', args: [] as string[] }
  if (operationsManager(actor)) return { sql: '1', args: [] as string[] }
  return {
    sql: `(${actor.role === 'assistant' ? '0' : `${alias}.owner_user_id=?`} OR EXISTS(SELECT 1 FROM operations_project_members m JOIN users u ON u.id=m.user_id AND u.tenant_id=m.tenant_id AND u.is_active=1 WHERE m.project_id=${alias}.id AND m.tenant_id=${alias}.tenant_id AND m.user_id=? AND m.state='accepted'))`,
    args:
      actor.role === 'assistant'
        ? [actor.userId]
        : [actor.userId, actor.userId],
  }
}
export async function projectAccess(env: Env, actor: AuthSession, id: string) {
  const visibility = projectVisibility(actor)
  return env.DB.prepare(
    `SELECT id,owner_user_id FROM operations_projects WHERE id=? AND tenant_id=? AND ${visibility.sql}`,
  )
    .bind(id, actor.tenantId, ...visibility.args)
    .first<{ id: string; owner_user_id: string | null }>()
}
export function projectCapabilities(
  actor: AuthSession,
  ownerId: string | null,
) {
  const management = operationsManager(actor)
  return {
    manage:
      management || (actor.role === 'salesperson' && ownerId === actor.userId),
    transfer: management,
    delete: management,
    approve: actor.role !== 'assistant',
  }
}
export async function projectRoster(
  env: Env,
  actor: AuthSession,
  projectId?: string,
) {
  if (!projectId) {
    if (!operationsManager(actor))
      return actor.role === 'salesperson'
        ? (
            await env.DB.prepare(
              'SELECT id,name,role,avatar_url AS avatarUrl FROM users WHERE id=? AND tenant_id=? AND is_active=1',
            )
              .bind(actor.userId, actor.tenantId)
              .all()
          ).results
        : []
    return (
      await env.DB.prepare(
        "SELECT id,name,role,avatar_url AS avatarUrl FROM users WHERE tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson') ORDER BY name",
      )
        .bind(actor.tenantId)
        .all()
    ).results
  }
  return (
    await env.DB.prepare(
      `SELECT u.id,u.name,u.role,u.avatar_url AS avatarUrl FROM users u WHERE u.tenant_id=? AND u.is_active=1 AND u.role IN ('admin','broker','salesperson','assistant') AND (u.role IN ('admin','broker') OR u.id=(SELECT owner_user_id FROM operations_projects WHERE id=? AND tenant_id=?) OR EXISTS(SELECT 1 FROM operations_project_members m WHERE m.tenant_id=u.tenant_id AND m.project_id=? AND m.user_id=u.id AND m.state='accepted')) ORDER BY u.name`,
    )
      .bind(actor.tenantId, projectId, actor.tenantId, projectId)
      .all()
  ).results
}
export async function projectAssignments(
  env: Env,
  actor: AuthSession,
  projectId: string,
  ownerId: string | null,
  tasks: unknown,
  existing: Array<{ id: string; ownerId?: string; approverId?: string }> = [],
) {
  if (!Array.isArray(tasks)) return null
  for (const task of tasks) {
    const previous = existing.find((old) => old.id === task.id)
    for (const key of ['ownerId', 'approverId'] as const) {
      const id = task[key]
      if (!id) continue
      if (previous?.[key] === id) continue
      const user = await env.DB.prepare(
        'SELECT id,role FROM users WHERE id=? AND tenant_id=? AND is_active=1',
      )
        .bind(id, actor.tenantId)
        .first<{ id: string; role: string }>()
      if (
        !user ||
        !['admin', 'broker', 'salesperson', 'assistant'].includes(user.role) ||
        (key === 'approverId' && user.role === 'assistant')
      )
        return 'Select an eligible active workspace user'
      // Preserve historical assignments on unchanged work while management invites existing teammates.
      const member =
        id === ownerId ||
        operationsManager({ ...actor, role: user.role }) ||
        (await env.DB.prepare(
          "SELECT user_id FROM operations_project_members WHERE project_id=? AND tenant_id=? AND user_id=? AND state='accepted'",
        )
          .bind(projectId, actor.tenantId, id)
          .first())
      if (!member)
        return 'Invite this person to the project and wait for acceptance before assigning work'
    }
  }
  return null
}
