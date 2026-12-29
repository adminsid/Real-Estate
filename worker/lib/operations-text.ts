import * as Y from 'yjs'
import type { Env } from '../index'
import type { ProjectTask } from '../../src/domain/operations'
export const TEXT_FIELDS = ['description', 'caption'] as const
export const encodeTextState = (bytes: Uint8Array) => {
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}
export function decodeTextState(value: unknown) {
  if (typeof value !== 'string' || value.length > 270000)
    throw new Error('Shared text update is too large')
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
}
export function textDocument(
  task: Pick<ProjectTask, 'description' | 'caption'>,
  state?: string,
) {
  const doc = new Y.Doc()
  if (state) Y.applyUpdate(doc, decodeTextState(state))
  const changed = TEXT_FIELDS.some(
    (key) => doc.getText(key).toString() !== String(task[key] || ''),
  )
  if (changed) {
    for (const key of TEXT_FIELDS) {
      const text = doc.getText(key)
      text.delete(0, text.length)
      text.insert(0, String(task[key] || ''))
    }
  }
  return { doc, changed }
}
export async function loadTaskText(
  env: Env,
  tenantId: string,
  projectId: string,
  task: ProjectTask,
) {
  const row = await env.DB.prepare(
    'SELECT generation,state FROM operations_task_text WHERE task_id=? AND tenant_id=? AND project_id=?',
  )
    .bind(task.id, tenantId, projectId)
    .first<{ generation: string; state: string }>()
  const loaded = textDocument(task, row?.state)
  let generation = row?.generation || crypto.randomUUID()
  if (!row || loaded.changed) {
    generation = crypto.randomUUID()
    const result = await env.DB.prepare(
      `INSERT INTO operations_task_text(task_id,tenant_id,project_id,generation,state,updated_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM operations_project_tasks WHERE id=? AND tenant_id=? AND project_id=? AND COALESCE(json_extract(details_json,'$.description'),'')=? AND COALESCE(json_extract(details_json,'$.caption'),'')=?)
      ON CONFLICT(task_id) DO UPDATE SET generation=excluded.generation,state=excluded.state,updated_at=excluded.updated_at WHERE operations_task_text.generation=?`,
    )
      .bind(
        task.id,
        tenantId,
        projectId,
        generation,
        encodeTextState(Y.encodeStateAsUpdate(loaded.doc)),
        new Date().toISOString(),
        task.id,
        tenantId,
        projectId,
        task.description || '',
        task.caption || '',
        row?.generation || '',
      )
      .run()
    if (!result.meta.changes) {
      loaded.doc.destroy()
      throw new Error(
        'Deliverable changed. Reconnect and review the saved text; your draft is retained.',
      )
    }
  }
  return { doc: loaded.doc, generation }
}
export function applyTaskText(doc: Y.Doc, update: unknown) {
  Y.applyUpdate(doc, decodeTextState(update))
  if (
    [...doc.share.keys()].some(
      (key) => !TEXT_FIELDS.includes(key as (typeof TEXT_FIELDS)[number]),
    )
  )
    throw new Error('Invalid shared text field')
  const changes = {
    description: doc.getText('description').toString(),
    caption: doc.getText('caption').toString(),
  }
  if (Object.values(changes).some((value) => value.length > 5000))
    throw new Error(
      'Descriptions and captions must be 5,000 characters or fewer',
    )
  const state = encodeTextState(Y.encodeStateAsUpdate(doc))
  if (state.length > 270000)
    throw new Error(
      'Shared text history is full. Keep your draft and contact management.',
    )
  return { changes, state }
}
