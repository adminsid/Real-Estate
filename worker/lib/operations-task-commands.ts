import type { Env } from '../index'
import type { AuthSession } from './auth'
import {
  taskAssetSnapshot,
  type ProjectAsset,
  type ProjectTask,
  type ProjectRecord,
} from '../../src/domain/operations'
import { readOperationsBody } from './operations-body'
import { projectAccess } from './operations-access'
export interface SharedTextState {
  taskId: string
  generation: string
  state: string
}
export interface OperationsWrite {
  actor?: AuthSession
  taskId?: string
  textState?: SharedTextState
}
export type ProjectSave = (
  id: string,
  body: Record<string, unknown>,
  options?: OperationsWrite,
) => Promise<Response>
export type ProjectLoad = (id: string) => Promise<ProjectRecord | null>
const editable = new Set([
  'title',
  'owner',
  'ownerId',
  'dueDate',
  'status',
  'phase',
  'description',
  'caption',
  'approverId',
  'requiresApproval',
  'blockedBy',
  'assetIds',
  'presetKey',
  'platform',
  'publishDate',
  'publicationStatus',
  'schedulerUrl',
])
const reviewFields = [
  'title',
  'description',
  'caption',
  'platform',
  'assetIds',
  'requiresApproval',
  'approverId',
]
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const fail = (error: string, status = 400) =>
  Response.json(
    { success: false, error },
    { status, headers: { 'Cache-Control': 'private, no-store' } },
  )
/** Retry only unrelated project changes. Changes to a touched task field require user review. */
export async function saveTaskCommand(
  env: Env,
  actor: AuthSession,
  id: string,
  taskId: string,
  changes: Record<string, unknown> | null,
  expected: Record<string, unknown> | null,
  load: ProjectLoad,
  save: ProjectSave,
  textState?: SharedTextState,
  expectedAssets?: ProjectAsset[],
) {
  if (changes && Object.keys(changes).some((key) => !editable.has(key)))
    return fail('This task field cannot be changed')
  if (!taskId || !/^[A-Za-z0-9:_-]{1,120}$/.test(taskId))
    return fail('Invalid task ID')
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!(await projectAccess(env, actor, id)))
      return fail('Project not found', 404)
    const project = await load(id)
    if (!project) return fail('Project not found', 404)
    const old = project.tasks.find((t) => t.id === taskId)
    if (expected === null && old)
      return fail('This deliverable already exists', 409)
    if (expected !== null && !old)
      return fail('Deliverable was removed. Your draft is retained.', 409)
    if (!changes && !old) return fail('Deliverable not found', 404)
    const keys = changes ? Object.keys(changes) : Object.keys(expected || {})
    if (changes && ['approved', 'done'].includes(String(changes.status)))
      keys.push(...reviewFields)
    if (
      old &&
      keys.some(
        (key) =>
          !Object.hasOwn(expected || {}, key) ||
          (!same(old[key as keyof ProjectTask], expected?.[key]) &&
            !same(old[key as keyof ProjectTask], changes?.[key])),
      )
    )
      return fail(
        'This deliverable changed in a field you edited. Your draft is retained; review the latest version.',
        409,
      )
    if (
      changes &&
      ['approved', 'done'].includes(String(changes.status)) &&
      old
    ) {
      if (
        !Array.isArray(expectedAssets) ||
        taskAssetSnapshot(old.assetIds, expectedAssets) !==
          taskAssetSnapshot(old.assetIds, project.assets)
      )
        return fail(
          'An attached asset changed during review. Reopen the deliverable and review the latest assets.',
          409,
        )
    }
    const next = changes ? { ...old, ...changes, id: taskId } : null
    const tasks = old
      ? project.tasks.flatMap((t) =>
          t.id === taskId ? (next ? [next] : []) : [t],
        )
      : [...project.tasks, next]
    const response = await save(
      id,
      { version: project.version, tasks },
      { actor, taskId, textState },
    )
    if (response.status !== 409) return response
  }
  return fail('The project is busy. Your draft is retained; retry.', 409)
}
export async function operationsTaskRoute(
  request: Request,
  env: Env,
  actor: AuthSession,
  load: ProjectLoad,
  save: ProjectSave,
) {
  const path = new URL(request.url).pathname
  const match = path.match(
    /^\/api\/operations\/projects\/([\w-]+)\/(tasks|comments)(?:\/([\w:-]+))?$/,
  )
  if (!match) return null
  const [, id, kind, taskId] = match
  if (!(await projectAccess(env, actor, id)))
    return fail('Project not found', 404)
  let body: Record<string, unknown>
  try {
    body = await readOperationsBody(request)
  } catch (error) {
    return fail((error as Error).message)
  }
  if (kind === 'comments') {
    if (request.method !== 'POST' || taskId)
      return fail('Method not allowed', 405)
    if (typeof body.id !== 'string' || !/^[A-Za-z0-9:_-]{1,120}$/.test(body.id))
      return fail('Comment command ID is required')
    for (let attempt = 0; attempt < 4; attempt++) {
      const project = await load(id)
      if (!project) return fail('Project not found', 404)
      const response = await save(
        id,
        { version: project.version, comments: [body] },
        { actor },
      )
      if (response.status !== 409) return response
    }
    return fail('The project is busy. Retry your comment.', 409)
  }
  if (!['PATCH', 'POST', 'DELETE'].includes(request.method))
    return fail('Method not allowed', 405)
  const expected = body.expected,
    changes = request.method === 'DELETE' ? null : body.changes
  if (
    (expected !== null &&
      (!expected || typeof expected !== 'object' || Array.isArray(expected))) ||
    (changes !== null &&
      (!changes || typeof changes !== 'object' || Array.isArray(changes)))
  )
    return fail('Task changes and the previous values are required')
  if ((request.method === 'POST') !== (expected === null))
    return fail('Use POST for a new deliverable and PATCH for existing work')
  return saveTaskCommand(
    env,
    actor,
    id,
    taskId || String(body.taskId || ''),
    changes as Record<string, unknown> | null,
    expected as Record<string, unknown> | null,
    load,
    save,
    undefined,
    body.expectedAssets as ProjectAsset[] | undefined,
  )
}
