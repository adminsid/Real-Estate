import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'

export interface CrmScope {
  tenantId: string
  userId: string
  role: string
  isAssistant: boolean
  principalId: string | null
  assignmentId: string | null
}
export function tagKeySQL(expression: string) {
  for (const code of [9, 10, 11, 12, 13, 160])
    expression = `replace(${expression}, char(${code}), ' ')`
  for (let i = 0; i < 6; i++) expression = `replace(${expression}, '  ', ' ')`
  return `lower(trim(${expression}))`
}
export function sameTagSet(a: string[], b: string[]) {
  return JSON.stringify(a.map(tagKey).sort()) === JSON.stringify(b.map(tagKey).sort())
}
export const tagName = (name: string) => name.trim().replace(/[\s\u00a0]+/g, ' ')
// Match SQLite lower(), including for legacy tags migrated by SQL.
export const tagKey = (name: string) => tagName(name).replace(/[A-Z]/g, (c) => c.toLowerCase())
export function parseTagNames(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 30) return null
  const names = new Map<string, string>()
  for (const item of value) {
    if (typeof item !== 'string') return null
    const name = tagName(item)
    if (!name || name.length > 60 || /[\x00-\x1f\x7f]/.test(name)) return null
    names.set(tagKey(name), name)
  }
  return [...names.values()]
}
export function storedTagNames(value: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(value || '[]')
    if (!Array.isArray(parsed)) return []
    return [
      ...new Map(
        parsed
          .filter((v): v is string => typeof v === 'string' && !!v.trim())
          .map((v) => [tagKey(v), tagName(v)])
      ).values(),
    ]
  } catch {
    return []
  }
}
const idsFrom = (value: unknown): string[] | null => {
  if (value === undefined || value === null || value === '') return []
  if (typeof value !== 'string') return null
  const ids = [...new Set(value.split(','))]
  return ids.length <= 20 && ids.every((id) => /^[a-f0-9]{32}$/.test(id)) ? ids : null
}
export function contactTagFilter(input: { tags?: unknown; tag_mode?: unknown }) {
  const ids = idsFrom(input.tags),
    mode = input.tag_mode || 'any'
  if (!ids || !['any', 'all', 'none'].includes(String(mode))) return null
  if (mode === 'none')
    return {
      sql: 'NOT EXISTS (SELECT 1 FROM crm_contact_tags ct WHERE ct.tenant_id = contacts.tenant_id AND ct.contact_id = contacts.id)',
      args: [] as (string | number)[],
    }
  if (!ids.length) return { sql: '1=1', args: [] as (string | number)[] }
  const sub = `SELECT ${mode === 'all' ? 'COUNT(*)' : '1'} FROM crm_contact_tags ct WHERE ct.tenant_id = contacts.tenant_id AND ct.contact_id = contacts.id AND ct.tag_id IN (${ids.map(() => '?').join(',')})`
  return {
    sql: mode === 'all' ? `(${sub}) = ?` : `EXISTS (${sub})`,
    args: mode === 'all' ? [...ids, ids.length] : ids,
  }
}
const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&')
export function contactSearchFilter(search: string) {
  const pattern = `%${escapeLike(search.slice(0, 200))}%`
  return {
    sql: `(first_name LIKE ? ESCAPE '\\' OR last_name LIKE ? ESCAPE '\\' OR (first_name || ' ' || last_name) LIKE ? ESCAPE '\\' OR legal_name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR address LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM crm_contact_tags ct JOIN crm_tags t ON t.tenant_id = ct.tenant_id AND t.id = ct.tag_id WHERE ct.tenant_id = contacts.tenant_id AND ct.contact_id = contacts.id AND t.name LIKE ? ESCAPE '\\'))`,
    args: Array(8).fill(pattern) as string[],
  }
}
const management = (ctx: CrmScope) => ['admin', 'broker'].includes(ctx.role)
function scope(ctx: CrmScope, alias = 'contacts') {
  return {
    sql: `${alias}.tenant_id = ? AND ${alias}.is_active = 1${management(ctx) ? '' : ` AND ${alias}.assigned_to = ?`}`,
    args: management(ctx)
      ? [ctx.tenantId]
      : [ctx.tenantId, ctx.isAssistant ? ctx.principalId! : ctx.userId],
  }
}
export async function archivedTagAddition(
  db: D1Database,
  tenantId: string,
  names: string[],
  existing: string[] = []
) {
  const old = new Set(existing.map(tagKey)),
    added = names.filter((name) => !old.has(tagKey(name)))
  if (!added.length) return false
  return !!(await db
    .prepare(
      `SELECT id FROM crm_tags WHERE tenant_id=? AND is_archived=1 AND normalized_name IN (${added.map(() => '?').join(',')})`
    )
    .bind(tenantId, ...added.map(tagKey))
    .first())
}
export function activeTagGuard(tenantId: string, names: string[], existing: string[] = []) {
  const old = new Set(existing.map(tagKey)),
    added = names.map(tagKey).filter((key) => !old.has(key))
  return added.length
    ? {
        sql: 'NOT EXISTS (SELECT 1 FROM crm_tags atg WHERE atg.tenant_id=? AND atg.is_archived=1 AND atg.normalized_name IN (SELECT value FROM json_each(?)))',
        args: [tenantId, JSON.stringify(added)],
      }
    : { sql: '1=1', args: [] }
}
async function readBody<T extends object>(request: Request): Promise<T> {
  const value: unknown = await request.json()
  requireInput(
    value && typeof value === 'object' && !Array.isArray(value),
    'Expected a JSON object'
  )
  return value as T
}
function tagAudit(db: D1Database, ctx: CrmScope, ids: string[], mode: string, names: string[]) {
  return db
    .prepare(
      `INSERT INTO contact_audit_log(id,contact_id,tenant_id,user_id,acted_as_assistant_for,assistant_assignment_id,action,field_changes,created_at)
    SELECT lower(hex(randomblob(16))),id,tenant_id,?,?,?,'update',json_object('tags',json_object('operation',?,'values',json(?))),datetime('now')
    FROM contacts WHERE tenant_id=? AND assigned_to=? AND id IN (SELECT value FROM json_each(?)) AND changes()>0`
    )
    .bind(
      ctx.userId,
      ctx.principalId,
      ctx.assignmentId,
      mode,
      JSON.stringify(names),
      ctx.tenantId,
      ctx.principalId,
      JSON.stringify(ids)
    )
}
async function tagWrite(
  db: D1Database,
  ctx: CrmScope,
  statement: D1PreparedStatement,
  ids: string[],
  mode: string,
  names: string[]
) {
  const statements = ctx.isAssistant
    ? [statement, tagAudit(db, ctx, ids, mode, names)]
    : [statement]
  const results = await db.batch(statements)
  return results[0].meta.changes || 0
}
const response = (data: unknown, status = 200) =>
  Response.json(status < 400 ? { success: true, data } : { success: false, error: data }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
class InputError extends Error {}
function requireInput(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InputError(message)
}

export const VIEW_FILTER_KEYS = [
  'area',
  'view',
  'q',
  'action',
  'type',
  'budget_bracket',
  'assigned_to',
  'archived',
  'tags',
  'tag_mode',
  'show_tags',
] as const
function viewFilters(value: unknown): Record<string, string> {
  requireInput(
    !!value && typeof value === 'object' && !Array.isArray(value),
    'View filters are required'
  )
  const result: Record<string, string> = {}
  for (const key of VIEW_FILTER_KEYS) {
    const item = (value as Record<string, unknown>)[key]
    if (item === undefined || item === '') continue
    requireInput(typeof item === 'string' && item.length <= 700, 'Invalid view filter')
    result[key] = item
  }
  requireInput(['today', 'contacts'].includes(result.area || 'contacts'), 'Choose a contact view')
  requireInput(
    !result.view ||
      ['leads', 'deal_contacts', 'active_clients', 'sphere', 'all'].includes(result.view),
    'Unknown contact view'
  )
  requireInput(contactTagFilter(result), 'Invalid tag filter')
  requireInput(!result.q || result.q.length <= 200, 'Search is too long')
  return result
}

export async function crmOrganization(
  request: Request,
  db: D1Database,
  ctx: CrmScope
): Promise<Response | null> {
  const url = new URL(request.url),
    path = url.pathname,
    method = request.method
  if (!/^\/api\/contacts\/(tags(?:\/[^/]+)?|views(?:\/[^/]+)?|bulk\/tags|[^/]+\/tags)$/.test(path))
    return null
  try {
    if (path === '/api/contacts/tags' && method === 'GET') {
      const requestedIds = idsFrom(url.searchParams.get('ids'))
      requireInput(requestedIds, 'Invalid tags')
      const page = Math.max(1, Math.min(10000, Number(url.searchParams.get('page')) || 1))
      const q = escapeLike((url.searchParams.get('q') || '').trim().slice(0, 60))
      const access = scope(ctx, 'c')
      const manager = management(ctx)
      const includeArchived = url.searchParams.get('archived') === '1' || requestedIds.length > 0
      const rows = await db
        .prepare(
          `SELECT t.id,t.name,t.is_archived,COUNT(c.id) AS contact_count FROM crm_tags t
        LEFT JOIN crm_contact_tags ct ON ct.tenant_id=t.tenant_id AND ct.tag_id=t.id
        LEFT JOIN contacts c ON c.id=ct.contact_id AND c.tenant_id=ct.tenant_id AND ${access.sql}
        WHERE t.tenant_id=? ${includeArchived ? '' : 'AND t.is_archived=0'} AND t.name LIKE ? ESCAPE '\\'
        ${requestedIds.length ? `AND t.id IN (${requestedIds.map(() => '?').join(',')})` : ''}
        GROUP BY t.id ${manager ? '' : 'HAVING COUNT(c.id)>0'} ORDER BY t.name COLLATE NOCASE,t.id LIMIT 51 OFFSET ?`
        )
        .bind(...access.args, ctx.tenantId, `%${q}%`, ...requestedIds, (page - 1) * 50)
        .all()
      return response({
        tags: rows.results.slice(0, 50),
        hasMore: rows.results.length > 50,
      })
    }
    const contactTagMatch = path.match(/^\/api\/contacts\/([^/]+)\/tags$/)
    if (
      contactTagMatch &&
      !['bulk', 'tags', 'views'].includes(contactTagMatch[1]) &&
      method === 'PUT'
    ) {
      const body = await readBody<{ tags?: unknown; expectedTags?: unknown }>(request),
        names = parseTagNames(body.tags),
        expected = parseTagNames(body.expectedTags)
      requireInput(names, 'Choose up to 30 tags, each up to 60 characters')
      requireInput(expected, 'Refresh the contact before updating its tags')
      const access = scope(ctx)
      const current = await db
        .prepare(`SELECT tags FROM contacts WHERE id=? AND ${access.sql}`)
        .bind(contactTagMatch[1], ...access.args)
        .first<{ tags: string | null }>()
      if (!current) return response('Contact not found', 404)
      if (!sameTagSet(expected, storedTagNames(current.tags)))
        return response('Tags changed in another session. Refresh this contact and try again.', 409)
      if (await archivedTagAddition(db, ctx.tenantId, names, storedTagNames(current.tags)))
        return response('An archived tag cannot be added. Restore it first.', 400)
      const active = activeTagGuard(ctx.tenantId, names, storedTagNames(current.tags))
      const statement = db
        .prepare(
          `UPDATE contacts SET tags=?,updated_at=datetime('now') WHERE id=? AND ${access.sql} AND tags IS ? AND (${active.sql})`
        )
        .bind(
          JSON.stringify(names),
          contactTagMatch[1],
          ...access.args,
          current.tags,
          ...active.args
        )
      const changed = await tagWrite(db, ctx, statement, [contactTagMatch[1]], 'replace', names)
      return changed
        ? response({ updated: true })
        : response('Tags changed in another session. Refresh this contact and try again.', 409)
    }
    if (path === '/api/contacts/bulk/tags' && method === 'POST') {
      const body = await readBody<{
        contactIds?: unknown
        tags?: unknown
        mode?: unknown
      }>(request)
      const names = parseTagNames(body.tags)
      requireInput(names && names.length > 0, 'Choose 1–30 tags, each up to 60 characters')
      requireInput(['add', 'remove'].includes(String(body.mode)), 'Choose add or remove')
      requireInput(
        Array.isArray(body.contactIds) &&
          body.contactIds.length > 0 &&
          body.contactIds.length <= 100 &&
          body.contactIds.every((id) => typeof id === 'string' && id.length <= 150),
        'Select up to 100 contacts'
      )
      const ids = [...new Set(body.contactIds)] as string[]
      const access = scope(ctx),
        selected = JSON.stringify(ids)
      const current = await db
        .prepare(
          `SELECT tags FROM contacts WHERE ${access.sql} AND id IN (SELECT value FROM json_each(?))`
        )
        .bind(...access.args, selected)
        .all<{ tags: string | null }>()
      if (current.results.length !== ids.length)
        return response('One or more contacts are unavailable', 404)
      if (
        body.mode === 'add' &&
        current.results.some(
          (row) => new Set([...storedTagNames(row.tags), ...names].map(tagKey)).size > 30
        )
      )
        return response('A contact can have up to 30 tags. Remove a tag before adding more.', 400)
      const archived =
        body.mode === 'add'
          ? await db
              .prepare(
                `SELECT id FROM crm_tags WHERE tenant_id=? AND is_archived=1 AND normalized_name IN (${names.map(() => '?').join(',')})`
              )
              .bind(ctx.tenantId, ...names.map(tagKey))
              .first()
          : null
      requireInput(!archived, 'An archived tag cannot be added. Restore it first.')
      // Read the CURRENT JSON inside the update so concurrent additions are preserved.
      const incoming = JSON.stringify(names),
        keys = JSON.stringify(names.map(tagKey))
      const existing = `json_each(CASE WHEN json_valid(contacts.tags) THEN contacts.tags ELSE '[]' END)`
      const items =
        body.mode === 'add'
          ? `SELECT value AS name FROM ${existing} WHERE type='text' UNION ALL SELECT value AS name FROM json_each(?)`
          : `SELECT value AS name FROM ${existing} WHERE type='text' AND ${tagKeySQL('value')} NOT IN (SELECT value FROM json_each(?))`
      const candidates = scope(ctx, 'candidates')
      const capacity =
        body.mode === 'add'
          ? ` AND NOT EXISTS (SELECT 1 FROM contacts candidates WHERE ${candidates.sql} AND candidates.id IN (SELECT value FROM json_each(?)) AND (SELECT COUNT(*) FROM (SELECT ${tagKeySQL('value')} AS k FROM json_each(CASE WHEN json_valid(candidates.tags) THEN candidates.tags ELSE '[]' END) WHERE type='text' UNION SELECT value AS k FROM json_each(?)))>30)`
          : ''
      const active = activeTagGuard(ctx.tenantId, body.mode === 'add' ? names : [])
      const sql = `UPDATE contacts SET tags=(SELECT json_group_array(name) FROM (SELECT COALESCE((SELECT t.name FROM crm_tags t WHERE t.tenant_id=contacts.tenant_id AND t.normalized_name=${tagKeySQL('items.name')}), trim(items.name)) AS name FROM (${items}) items GROUP BY ${tagKeySQL('items.name')})), updated_at=datetime('now')
        WHERE ${access.sql} AND id IN (SELECT value FROM json_each(?)) AND (SELECT COUNT(*) FROM contacts WHERE ${access.sql} AND id IN (SELECT value FROM json_each(?)))=? ${capacity} AND (${active.sql})`
      const statement = db
        .prepare(sql)
        .bind(
          body.mode === 'add' ? incoming : keys,
          ...access.args,
          selected,
          ...access.args,
          selected,
          ids.length,
          ...(body.mode === 'add' ? [...candidates.args, selected, keys] : []),
          ...active.args
        )
      const changed = await tagWrite(db, ctx, statement, ids, String(body.mode), names)
      if (!changed) return response('Contacts or tags changed. Refresh and try again.', 409)
      return response({ updated: changed })
    }
    const tagMatch = path.match(/^\/api\/contacts\/tags\/([a-f0-9]{32})$/)
    if (tagMatch && method === 'PUT') {
      if (!management(ctx)) return response('Only brokers and admins can manage tags', 403)
      const id = tagMatch[1],
        body = await readBody<{
          name?: unknown
          isArchived?: unknown
          mergeInto?: unknown
        }>(request)
      const current = await db
        .prepare('SELECT id,name FROM crm_tags WHERE tenant_id=? AND id=?')
        .bind(ctx.tenantId, id)
        .first<{ id: string; name: string }>()
      if (!current) return response('Tag not found', 404)
      if (body.isArchived !== undefined) {
        requireInput(typeof body.isArchived === 'boolean', 'Invalid archive value')
        await db
          .prepare('UPDATE crm_tags SET is_archived=? WHERE tenant_id=? AND id=?')
          .bind(body.isArchived ? 1 : 0, ctx.tenantId, id)
          .run()
      } else {
        let target: { id: string; name: string } | null = null
        let name: string
        if (body.mergeInto !== undefined) {
          requireInput(
            typeof body.mergeInto === 'string' && body.mergeInto !== id,
            'Choose a different target tag'
          )
          target = await db
            .prepare('SELECT id,name FROM crm_tags WHERE tenant_id=? AND id=? AND is_archived=0')
            .bind(ctx.tenantId, body.mergeInto)
            .first<{ id: string; name: string }>()
          requireInput(target, 'Target tag is unavailable')
          name = target.name
        } else {
          const parsed = parseTagNames([body.name])
          requireInput(parsed, 'Enter a tag name up to 60 characters')
          name = parsed[0]
          const duplicate = await db
            .prepare('SELECT id FROM crm_tags WHERE tenant_id=? AND normalized_name=? AND id<>?')
            .bind(ctx.tenantId, tagKey(name), id)
            .first()
          if (duplicate)
            return response('A tag with this name already exists. Use Merge instead.', 409)
        }
        const statements = []
        if (!target)
          statements.push(
            db
              .prepare(
                'UPDATE crm_tags SET name=?,normalized_name=? WHERE tenant_id=? AND id=? AND name=?'
              )
              .bind(name, tagKey(name), ctx.tenantId, id, current.name)
          )
        const sourceGuard =
          'EXISTS (SELECT 1 FROM crm_tags sg WHERE sg.tenant_id=? AND sg.id=? AND sg.name=?)'
        const targetGuard =
          'EXISTS (SELECT 1 FROM crm_tags tg WHERE tg.tenant_id=? AND tg.id=? AND tg.name=? AND tg.is_archived=0)'
        const mergeGuard = target ? ` AND ${sourceGuard} AND ${targetGuard}` : ' AND changes()>0'
        const mergeArgs = target
          ? [ctx.tenantId, id, current.name, ctx.tenantId, target.id, target.name]
          : []
        // Use assignments to find every spelling of a legacy tag; rewriting snapshots
        // fires the same synchronization triggers as a normal contact edit.
        statements.push(
          db
            .prepare(
              `UPDATE contacts SET tags=(SELECT json_group_array(value) FROM (SELECT CASE WHEN ${tagKeySQL('j.value')}=? THEN ? ELSE j.value END AS value FROM json_each(contacts.tags) j WHERE j.type='text' GROUP BY ${tagKeySQL('CASE WHEN ' + tagKeySQL('j.value') + '=? THEN ? ELSE j.value END')})),updated_at=datetime('now')
          WHERE tenant_id=? AND id IN (SELECT contact_id FROM crm_contact_tags WHERE tenant_id=? AND tag_id=?) ${mergeGuard}`
            )
            .bind(
              tagKey(current.name),
              name,
              tagKey(current.name),
              name,
              ctx.tenantId,
              ctx.tenantId,
              id,
              ...mergeArgs
            )
        )
        if (target) {
          statements.push(
            db
              .prepare(
                `UPDATE crm_saved_views SET filters_json=json_set(filters_json,'$.tags',
            (SELECT group_concat(value,',') FROM (SELECT DISTINCT CASE WHEN value=? THEN ? ELSE value END AS value FROM json_each('["' || replace(COALESCE(json_extract(filters_json,'$.tags'),''),',','","') || '"]') WHERE value<>'')))
            WHERE tenant_id=? AND instr(COALESCE(json_extract(filters_json,'$.tags'),''),?)>0 ${mergeGuard}`
              )
              .bind(id, target.id, ctx.tenantId, id, ...mergeArgs)
          )
          statements.push(
            db
              .prepare(`DELETE FROM crm_tags WHERE tenant_id=? AND id=? ${mergeGuard}`)
              .bind(ctx.tenantId, id, ...mergeArgs)
          )
        }
        const results = await db.batch(statements)
        if (!(target ? results[results.length - 1] : results[0]).meta.changes)
          return response('Tag changed in another session. Refresh and try again.', 409)
      }
      return response({ id: body.mergeInto || id })
    }
    if (path === '/api/contacts/views' && method === 'GET') {
      const rows = await db
        .prepare(
          'SELECT id,name,filters_json FROM crm_saved_views WHERE tenant_id=? AND user_id=? ORDER BY name COLLATE NOCASE LIMIT 30'
        )
        .bind(ctx.tenantId, ctx.userId)
        .all<{ id: string; name: string; filters_json: string }>()
      return response(
        rows.results.map((row) => ({
          id: row.id,
          name: row.name,
          filters: JSON.parse(row.filters_json),
        }))
      )
    }
    const viewMatch = path.match(/^\/api\/contacts\/views\/([a-f0-9-]{36})$/)
    if ((path === '/api/contacts/views' && method === 'POST') || (viewMatch && method === 'PUT')) {
      const body = await readBody<{ name?: unknown; filters?: unknown }>(request)
      requireInput(
        typeof body.name === 'string' && !!body.name.trim() && body.name.trim().length <= 60,
        'Enter a view name up to 60 characters'
      )
      const filters = viewFilters(body.filters),
        id = viewMatch?.[1] || crypto.randomUUID()
      if (!viewMatch) {
        const count = await db
          .prepare('SELECT COUNT(*) AS n FROM crm_saved_views WHERE tenant_id=? AND user_id=?')
          .bind(ctx.tenantId, ctx.userId)
          .first<{ n: number }>()
        requireInput((count?.n || 0) < 30, 'You can save up to 30 views')
      }
      const duplicate = await db
        .prepare(
          'SELECT id FROM crm_saved_views WHERE tenant_id=? AND user_id=? AND name=? COLLATE NOCASE AND id<>?'
        )
        .bind(ctx.tenantId, ctx.userId, body.name.trim(), id)
        .first()
      if (duplicate) return response('A saved view already has this name', 409)
      if (viewMatch) {
        const row = await db
          .prepare(
            "UPDATE crm_saved_views SET name=?,filters_json=?,updated_at=datetime('now') WHERE tenant_id=? AND user_id=? AND id=? RETURNING id"
          )
          .bind(body.name.trim(), JSON.stringify(filters), ctx.tenantId, ctx.userId, id)
          .first()
        if (!row) return response('View not found', 404)
      } else
        await db
          .prepare(
            'INSERT INTO crm_saved_views(id,tenant_id,user_id,name,filters_json) VALUES(?,?,?,?,?)'
          )
          .bind(id, ctx.tenantId, ctx.userId, body.name.trim(), JSON.stringify(filters))
          .run()
      return response({ id })
    }
    if (viewMatch && method === 'DELETE') {
      const row = await db
        .prepare(
          'DELETE FROM crm_saved_views WHERE tenant_id=? AND user_id=? AND id=? RETURNING id'
        )
        .bind(ctx.tenantId, ctx.userId, viewMatch[1])
        .first()
      return row ? response({ deleted: true }) : response('View not found', 404)
    }
    return response('Organization endpoint not found', 404)
  } catch (error) {
    if (error instanceof InputError || error instanceof SyntaxError)
      return response(error instanceof InputError ? error.message : 'Invalid JSON', 400)
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed'))
      return response('A tag or view with this name was just created. Refresh and try again.', 409)
    throw error
  }
}
