import type { Env } from '../index'
import type { AuthSession } from './auth'
import { projectAccess, projectVisibility } from './operations-access'
export type WorkspaceRead = (path: string) => Promise<Response>
export type RecordKind = 'contact' | 'listing' | 'deal'
const paths = {
  contact: '/api/contacts',
  listing: '/api/listings',
  deal: '/api/transactions',
}
const routes = {
  contact: '/marketing/crm',
  listing: '/inventory/listings',
  deal: '/transactions',
}
export const recordId = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9:_-]{1,120}$/.test(id)
export const recordKind = (kind: unknown): kind is RecordKind =>
  ['contact', 'listing', 'deal'].includes(String(kind))
export async function workspaceJSON(read: WorkspaceRead, path: string) {
  try {
    const response = await read(path)
    if (!response.ok) return { status: response.status, value: null }
    const json = (await response.json()) as Record<string, unknown>
    return { status: response.status, value: json.data ?? json }
  } catch (error) {
    return {
      status: error instanceof Response ? error.status : 503,
      value: null,
    }
  }
}
export async function connectedRecord(
  read: WorkspaceRead,
  kind: RecordKind,
  id: string,
) {
  const result = await workspaceJSON(
    read,
    `${paths[kind]}/${encodeURIComponent(id)}${kind === 'contact' ? '?section=connection' : kind === 'listing' ? '?connection=1' : ''}`,
  )
  const data = result.value as Record<string, unknown> | null
  const value = (
    kind === 'deal'
      ? data?.transaction
      : kind === 'contact'
        ? data?.contact
        : data
  ) as Record<string, unknown> | null
  return { status: result.status, value: value?.id === id ? value : null, data }
}
export function connectionSummary(
  kind: RecordKind,
  id: string,
  result: Awaited<ReturnType<typeof connectedRecord>>,
) {
  if (!result.value)
    return { kind, state: result.status >= 500 ? 'unavailable' : 'restricted' }
  const value = result.value
  const label =
    kind === 'contact'
      ? `${value.first_name || ''} ${value.last_name || ''}`.trim()
      : String(value.address || value.name || '')
  return {
    kind,
    id,
    state: 'linked',
    label: label.slice(0, 400),
    status: String(value.status || '').slice(0, 80),
    detail: String(value.city || value.status || '').slice(0, 120),
    href: `${routes[kind]}/${encodeURIComponent(id)}`,
  }
}
export async function validateConnections(
  links: { dealId?: string; listingId?: string; crmContactId?: string },
  read: WorkspaceRead,
) {
  for (const [kind, id] of [
    ['contact', links.crmContactId],
    ['listing', links.listingId],
    ['deal', links.dealId],
  ] as [RecordKind, string | undefined][]) {
    if (!id) continue
    if (!recordId(id))
      return { message: `${kind} reference is invalid`, status: 400 }
    const record = await connectedRecord(read, kind, id)
    if (!record.value)
      return {
        message: `${kind} record is unavailable or outside your access`,
        status: record.status >= 500 ? 503 : record.status === 403 ? 403 : 404,
      }
    if (
      kind === 'deal' &&
      links.listingId &&
      record.value.inventory_listing_id &&
      record.value.inventory_listing_id !== links.listingId
    )
      return {
        message:
          'This Deal belongs to a different listing. Review the connections before saving.',
        status: 409,
      }
  }
  return null
}
const reply = (data: unknown, status = 200) =>
  Response.json(
    { success: status < 400, ...(status < 400 ? { data } : { error: data }) },
    { status, headers: { 'Cache-Control': 'private, no-store' } },
  )
export async function operationsConnections(
  request: Request,
  env: Env,
  actor: AuthSession,
  read: WorkspaceRead,
) {
  const url = new URL(request.url),
    path = url.pathname
  if (request.method !== 'GET') return null
  const connection = path.match(
    /^\/api\/operations\/projects\/([\w-]+)\/connections$/,
  )
  if (connection) {
    if (!(await projectAccess(env, actor, connection[1])))
      return reply('Project not found', 404)
    const project = await env.DB.prepare(
      'SELECT deal_id,listing_id,crm_contact_id FROM operations_projects WHERE id=? AND tenant_id=?',
    )
      .bind(connection[1], actor.tenantId)
      .first<{ deal_id: string; listing_id: string; crm_contact_id: string }>()
    if (!project) return reply('Project not found', 404)
    return reply(
      await Promise.all(
        (['listing', 'contact', 'deal'] as const).map(async (kind) => {
          const id =
            kind === 'listing'
              ? project.listing_id
              : kind === 'contact'
                ? project.crm_contact_id
                : project.deal_id
          return id
            ? connectionSummary(kind, id, await connectedRecord(read, kind, id))
            : { kind, state: 'empty' }
        }),
      ),
    )
  }
  if (!['/api/operations/related', '/api/operations/source'].includes(path))
    return null
  const kind = url.searchParams.get('type'),
    id = url.searchParams.get('id')
  if (!recordKind(kind) || !recordId(id))
    return reply('Choose a valid workspace record', 400)
  const source = await connectedRecord(read, kind, id)
  if (!source.value)
    return reply(
      'Record unavailable or outside your access',
      source.status >= 500 ? 503 : 404,
    )
  if (path.endsWith('/related')) {
    const visible = projectVisibility(actor),
      column =
        kind === 'deal'
          ? 'deal_id'
          : kind === 'listing'
            ? 'listing_id'
            : 'crm_contact_id'
    const rows = await env.DB.prepare(
      `SELECT id,name,current_stage AS currentStage,status FROM operations_projects WHERE tenant_id=? AND ${column}=? AND ${visible.sql} ORDER BY updated_at DESC,id LIMIT 21`,
    )
      .bind(actor.tenantId, id, ...visible.args)
      .all()
    return reply({
      projects: rows.results.slice(0, 20),
      hasMore: rows.results.length > 20,
      canCreate: actor.role !== 'assistant',
    })
  }
  if (actor.role === 'assistant')
    return reply('Assistants cannot create projects', 403)
  const prefill: Record<string, string> = {
    propertyAddress:
      kind === 'listing'
        ? String(source.value.address || source.value.name || '')
        : kind === 'deal'
          ? String(source.value.name || '')
          : '',
    clientName:
      kind === 'contact'
        ? `${source.value.first_name || ''} ${source.value.last_name || ''}`.trim()
        : '',
  }
  prefill[
    kind === 'listing'
      ? 'listingId'
      : kind === 'contact'
        ? 'crmContactId'
        : 'dealId'
  ] = id
  if (kind === 'deal') {
    const listingId = source.value.inventory_listing_id
    if (recordId(listingId)) {
      const listing = await connectedRecord(read, 'listing', listingId)
      if (listing.value) {
        prefill.listingId = listingId
        prefill.propertyAddress = String(
          listing.value.address ||
            listing.value.name ||
            prefill.propertyAddress,
        )
      }
    }
    const parties = source.data?.parties
    const primary = Array.isArray(parties)
      ? parties.filter(
          (p) =>
            p.is_primary &&
            ['buyer', 'seller', 'tenant', 'landlord'].includes(p.role),
        )
      : []
    if (primary.length === 1 && recordId(primary[0].contact_id)) {
      const contact = await connectedRecord(
        read,
        'contact',
        primary[0].contact_id,
      )
      if (contact.value) {
        prefill.crmContactId = primary[0].contact_id
        prefill.clientName =
          `${contact.value.first_name || ''} ${contact.value.last_name || ''}`.trim()
      }
    }
    if (recordId(source.value.assigned_to)) {
      const owner = await env.DB.prepare(
        "SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson')",
      )
        .bind(source.value.assigned_to, actor.tenantId)
        .first<{ id: string }>()
      if (owner && ['admin', 'broker'].includes(actor.role))
        prefill.ownerUserId = owner.id
    }
  }
  return reply({ prefill, source: connectionSummary(kind, id, source) })
}
