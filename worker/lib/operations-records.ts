import type { Env } from '../index'
import type { AuthSession } from './auth'
import { projectAccess, projectCapabilities } from './operations-access'
import {
  connectedRecord,
  connectionSummary,
  workspaceJSON,
  recordId,
  recordKind,
  type WorkspaceRead,
} from './operations-connections'
export async function searchOperationsRecords(
  request: Request,
  env: Env,
  session: AuthSession,
  read: WorkspaceRead,
) {
  const reply = (data: unknown, status = 200) =>
    Response.json(
      { success: status < 400, ...(status < 400 ? { data } : { error: data }) },
      { status, headers: { 'Cache-Control': 'private, no-store' } },
    )
  if (session.role === 'assistant')
    return reply('Only the lead or management can link records', 403)
  const params = new URL(request.url).searchParams,
    projectId = params.get('projectId')
  if (projectId) {
    const access = await projectAccess(env, session, projectId)
    if (!access) return reply('Project not found', 404)
    if (!projectCapabilities(session, access.owner_user_id).manage)
      return reply('Only the lead or management can link records', 403)
  }
  const kind = params.get('type'),
    id = params.get('id'),
    q = (params.get('q') || '').trim().slice(0, 120)
  if (!recordKind(kind) || (id && !recordId(id)))
    return reply('Choose a valid record', 400)
  if (id) {
    const result = await connectedRecord(read, kind, id)
    if (!result.value)
      return result.status >= 500
        ? reply('Record service unavailable', 503)
        : reply({ records: [] })
    const summary = connectionSummary(kind, id, result)
    return reply({
      records: [{ id, label: summary.label, detail: summary.detail || '' }],
    })
  }
  if (q.length < 2) return reply({ records: [] })
  const query = new URLSearchParams({
    q,
    limit: '10',
    compact: '1',
    directory: '1',
    page: '1',
  })
  const result = await workspaceJSON(
    read,
    `${kind === 'contact' ? '/api/contacts' : kind === 'listing' ? '/api/listings' : '/api/transactions'}?${query}`,
  )
  if (!result.value)
    return reply(
      result.status === 403
        ? 'No access to these records'
        : 'Record service unavailable',
      result.status === 403 ? 403 : 503,
    )
  const value = result.value as Record<string, unknown>
  const rows = Array.isArray(value)
    ? value
    : kind === 'contact'
      ? value.contacts
      : kind === 'listing'
        ? value.listings
        : value.transactions
  if (!Array.isArray(rows))
    return reply('Record service returned an invalid response', 502)
  const records = rows
    .map((row) => ({
      id: String(row.id || ''),
      label:
        kind === 'contact'
          ? `${row.first_name || row.firstName || ''} ${row.last_name || row.lastName || ''}`.trim()
          : String(row.address || row.name || ''),
      detail: String(row.status || row.email || ''),
    }))
    .filter(
      (row) =>
        recordId(row.id) &&
        `${row.label} ${row.detail}`.toLowerCase().includes(q.toLowerCase()),
    )
    .slice(0, 10)
  return reply({ records })
}
