import { batchDirectory, Problem, check, str } from './directory-batch'
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { parseTagNames, archivedTagAddition, type CrmScope } from './tags'

type Fields = Record<string, unknown>
type Card = {
  id: string
  book: string
  name: string
  crm_id: string | null
  revision: number
  assigned_to: string | null
  blocked: string
  phone: string
  email: string
  address: string
  tags: string
  archived: number
}
const roles = ['admin', 'broker']
const channel = ['call', 'sms', 'whatsapp', 'email', 'mail']
const token = () => crypto.randomUUID()
function date(value: unknown) {
  const day = str(value, 10)
  if (day) {
    const d = new Date(day + 'T00:00:00Z')
    check(!isNaN(+d) && d.toISOString().slice(0, 10) === day, 'Invalid date')
  }
  return day
}
function fields(b: Fields) {
  const name = str(b.name),
    phone = str(b.phone, 80),
    email = str(b.email, 320),
    tags = parseTagNames(b.tags ?? [])
  check(name, 'Enter a name or company')
  check(!email || /^[^\s@<>?]+@[^\s@<>?]+$/.test(email), 'Check email address')
  check(tags, 'Use up to 30 labels of 60 characters each')
  const blocked = b.blocked ?? []
  check(Array.isArray(blocked) && blocked.every((k) => channel.includes(k)), 'Invalid channel')
  return {
    name,
    phone,
    email,
    address: str(b.address, 800),
    organization: str(b.organization),
    household: str(b.household),
    properties: str(b.properties, 1500),
    extra: str(b.extra, 3000),
    tags: JSON.stringify(tags),
    blocked: JSON.stringify(blocked),
  }
}
const reply = (data: unknown) =>
  Response.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } })
export async function directory(request: Request, db: D1Database, ctx: CrmScope) {
  try {
    return await handle(request, db, ctx)
  } catch (e) {
    const known = e instanceof Problem
    const stale =
      String(e).includes('directory_events.card_id') || String(e).includes('directory_cards.id')
    return Response.json(
      {
        success: false,
        error: known
          ? e.message
          : stale
            ? 'Record changed. Refresh and review.'
            : 'Unable to process address book request',
      },
      { status: known ? e.status : stale ? 409 : 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
async function handle(request: Request, db: D1Database, ctx: CrmScope) {
  const { tenantId: t, userId: u, role } = ctx,
    manager = roles.includes(role),
    agent = ctx.principalId || u
  const url = new URL(request.url),
    p = url.searchParams
  const route = url.pathname.slice('/api/contacts/directory'.length)
  const isRead = request.method === 'GET'
  check(isRead || request.method === 'POST', 'Method not allowed', 405)
  const book = p.get('book') || 'business',
    personal = book === 'private'
  check(['private', 'business', 'prospect'].includes(book), 'Invalid book')
  check(!personal || !ctx.isAssistant, 'Personal records are not delegated', 403)
  const all = manager && !personal
  const where = 'd.tenant_id=? AND d.book=?' + (all ? '' : ' AND d.assigned_to=?')
  const params = all ? [t, book] : [t, book, agent]
  const sql = (query: string, ...args: (string | number | null)[]) =>
    db.prepare(query).bind(...args)
  const select = `SELECT d.*,
 CASE WHEN d.deleted_at IS NOT NULL AND EXISTS (SELECT 1 FROM directory_events me WHERE me.card_id=d.id AND me.action IN ('Merged duplicate','Merged into')) THEN 1 ELSE 0 END AS merge_history,
 a.name AS agent,a.is_active AS agent_active,c.name AS creator,
 EXISTS(SELECT 1 FROM directory_favorites f WHERE f.user_id=? AND f.card_id=d.id) AS favorite
 FROM directory_cards d LEFT JOIN users a ON a.id=d.assigned_to AND a.tenant_id=d.tenant_id
 LEFT JOIN users c ON c.id=d.created_by AND c.tenant_id=d.tenant_id WHERE ${where}`
  if (isRead && route === '/agents' && all) {
    return reply(
      (
        await sql(
          `SELECT id,name,is_active FROM users WHERE tenant_id=? AND role IN ('broker','admin','salesperson','agent') ORDER BY is_active DESC,name`,
          t,
        ).all()
      ).results,
    )
  }
  if (isRead && route === '/counts') {
    const scopeSql = manager ? '' : ' AND assigned_to=?'
    const scopeArgs = manager ? [] : [agent]
    const [publicRes, privRow] = await Promise.all([
      sql(
        `SELECT book, COUNT(*) AS n FROM directory_cards WHERE tenant_id=? AND deleted_at IS NULL AND archived=0 AND book IN ('business','prospect')${scopeSql} GROUP BY book`,
        t,
        ...scopeArgs,
      ).all<{ book: string; n: number }>(),
      !ctx.isAssistant
        ? sql(
            `SELECT COUNT(*) AS n FROM directory_cards WHERE tenant_id=? AND book='private' AND assigned_to=? AND deleted_at IS NULL AND archived=0`,
            t,
            agent,
          ).first<{ n: number }>()
        : Promise.resolve(null),
    ])
    const counts = { business: 0, prospect: 0, private: 0 }
    for (const r of publicRes.results || []) {
      if (r.book === 'business') counts.business = Number(r.n || 0)
      else if (r.book === 'prospect') counts.prospect = Number(r.n || 0)
    }
    if (privRow) {
      counts.private = Number(privRow.n || 0)
    }
    return reply({
      ...counts,
      total: counts.business + counts.prospect + counts.private,
    })
  }
  if (isRead && route === '/lists') {
    return reply(
      (
        await sql(
          'SELECT id,name FROM directory_lists WHERE tenant_id=? AND actor_id=? AND book=? ORDER BY created_at DESC,name',
          t,
          u,
          book,
        ).all()
      ).results,
    )
  }
  const snapshot = !isRead && route === '/selection'
  if ((isRead && (!route || route === '/sources')) || snapshot) {
    const view = p.get('view') || 'all'
    check(
      [
        'all',
        'favorites',
        'due',
        'missing',
        'sellers',
        'disclosures',
        'plain',
        'mail',
        'unassigned',
        'archived',
        'trash',
      ].includes(view),
      'Invalid view',
    )
    check(view !== 'unassigned' || all, 'Management access required', 403)
    const sourceKey = "trim(coalesce(d.source,''),char(9,10,13,32)) COLLATE NOCASE"
    let scope =
      view === 'trash'
        ? ' AND d.deleted_at IS NOT NULL'
        : ' AND d.deleted_at IS NULL AND d.archived=?'
    const scoped: (string | number)[] = [...params]
    if (view !== 'trash') scoped.push(view === 'archived' ? 1 : 0)
    if (all && p.get('agent')) {
      scope += ' AND d.assigned_to=?'
      scoped.push(str(p.get('agent')))
    }
    // List origins across every page in this book and assignment, independent of search text.
    if (isRead && route === '/sources') {
      const options = await sql(
        `SELECT DISTINCT ${sourceKey} AS origin FROM directory_cards d
        WHERE ${where}${scope} ORDER BY origin COLLATE NOCASE`,
        ...scoped,
      ).all<{ origin: string }>()
      return reply(options.results.map((item) => item.origin))
    }
    let q = select + scope
    const args: (string | number)[] = [u, ...scoped]
    // Omitted means all sources. An explicit empty value matches unrecorded origins.
    if (p.has('source')) {
      q += ` AND ${sourceKey}=?`
      args.push(str(p.get('source'), 2000))
    }
    if (p.get('list')) {
      q += ` AND EXISTS(SELECT 1 FROM directory_list_members m JOIN directory_lists l ON l.id=m.list_id WHERE m.card_id=d.id AND l.id=? AND l.tenant_id=d.tenant_id AND l.actor_id=? AND l.book=d.book) AND d.address>'' AND d.blocked NOT LIKE '%"mail"%'`
      args.push(str(p.get('list')), u)
    }
    if (p.get('focus')) {
      q += ' AND d.id=?'
      args.push(str(p.get('focus')))
    }
    const words = str(p.get('q'), 150).match(/[\p{L}\p{N}]+/gu)
    if (words) {
      q += ' AND d.seq IN (SELECT rowid FROM directory_search WHERE directory_search MATCH ?)'
      args.push(words.map((w) => '"' + w + '"*').join(' AND '))
    }
    if (view === 'disclosures')
      q +=
        " AND (d.agency_disclosure IN ('requested','sent') OR d.discrimination_disclosure IN ('requested','sent'))"
    if (view === 'favorites') q += ' AND favorite=1'
    if (view === 'missing')
      q += " AND (COALESCE(d.follow_up,'')='' OR COALESCE(d.next_action,'')='')"
    if (view === 'due') {
      q += " AND d.follow_up>'' AND d.follow_up<=?"
      args.push(date(p.get('today')) || new Date().toISOString().slice(0, 10))
    }
    if (view === 'sellers') q += " AND d.kind IN ('seller','both') AND d.stage='active_client'"
    if (view === 'mail') q += ` AND d.address>'' AND d.blocked NOT LIKE '%"mail"%'`
    if (view === 'unassigned' && all) q += ' AND COALESCE(a.is_active,0)=0'
    if (view === 'plain') q += ' AND d.crm_id IS NULL'

    // Composable field-completeness & data-hygiene filters (also honored by /selection snapshots)
    const tri = (name: string) => {
      const v = p.get(name) || ''
      check(v === '' || v === 'yes' || v === 'no', `Invalid ${name} filter`)
      return v
    }
    const hasPhone = tri('has_phone')
    if (hasPhone === 'yes') q += " AND trim(coalesce(d.phone,''))>''"
    else if (hasPhone === 'no') q += " AND trim(coalesce(d.phone,''))=''"

    const hasEmail = tri('has_email')
    if (hasEmail === 'yes') q += " AND trim(coalesce(d.email,''))>''"
    else if (hasEmail === 'no') q += " AND trim(coalesce(d.email,''))=''"

    const hasFullName = tri('has_full_name')
    if (hasFullName === 'yes') q += " AND instr(trim(coalesce(d.name,'')),' ')>0"
    else if (hasFullName === 'no') q += " AND instr(trim(coalesce(d.name,'')),' ')=0"

    const hasAddress = tri('has_address')
    if (hasAddress === 'yes') q += " AND trim(coalesce(d.address,''))>''"
    else if (hasAddress === 'no') q += " AND trim(coalesce(d.address,''))=''"

    const hasOrg = tri('has_org')
    if (hasOrg === 'yes') q += " AND trim(coalesce(d.organization,''))>''"
    else if (hasOrg === 'no') q += " AND trim(coalesce(d.organization,''))=''"

    const hasTags = tri('has_tags')
    if (hasTags === 'yes') q += " AND trim(coalesce(d.tags,'')) NOT IN ('','[]')"
    else if (hasTags === 'no') q += " AND trim(coalesce(d.tags,'')) IN ('','[]')"

    const restricted = p.get('restricted') || ''
    check(
      restricted === '' || restricted === 'any' || restricted === 'none' || channel.includes(restricted),
      'Invalid restriction filter',
    )
    if (restricted === 'any') q += " AND trim(coalesce(d.blocked,'[]')) NOT IN ('','[]')"
    else if (restricted === 'none') q += " AND trim(coalesce(d.blocked,'[]')) IN ('','[]')"
    else if (restricted) q += ` AND d.blocked LIKE '%"${restricted}"%'`

    const crmLink = p.get('crm_link') || ''
    check(crmLink === '' || crmLink === 'linked' || crmLink === 'unlinked', 'Invalid CRM link filter')
    if (crmLink === 'linked') q += ' AND d.crm_id IS NOT NULL'
    else if (crmLink === 'unlinked') q += ' AND d.crm_id IS NULL'

    if (snapshot) {
      const key = token()
      const [, inserted] = await db.batch([
        sql('DELETE FROM directory_selection WHERE expires<unixepoch()'),
        sql(
          `INSERT INTO directory_selection(token,tenant_id,actor_id,book,card_id,revision,expires)
          SELECT ?,?,?,?,id,revision,unixepoch()+3600 FROM (${q})`,
          key,
          t,
          u,
          book,
          ...args,
        ),
      ])
      return reply({ token: key, count: inserted.meta.changes })
    }
    const countQ = q
    const countArgs = [...args]
    if (p.get('after')) {
      q += ' AND (d.name COLLATE NOCASE,d.id)>(?,?)'
      args.push(str(p.get('after'), 600), str(p.get('key')))
    }
    const [countRow, pageRes] = await Promise.all([
      sql(`SELECT COUNT(*) AS total FROM (${countQ})`, ...countArgs).first<{ total: number }>(),
      sql(q + ' ORDER BY d.name COLLATE NOCASE,d.id LIMIT 41', ...args).all<Card>(),
    ])
    const rows = pageRes.results || []
    const total = Number(countRow?.total ?? 0)
    return reply({ cards: rows.slice(0, 40), more: rows.length > 40, total })
  }
  if (isRead && route === '/history') {
    const id = str(p.get('id'))
    const events = await sql(
      `SELECT e.action,e.detail,e.created_at,a.name AS actor FROM directory_events e JOIN directory_cards d ON d.id=e.card_id
 JOIN users a ON e.actor_id=a.id AND a.tenant_id=e.tenant_id WHERE ${where} AND e.tenant_id=d.tenant_id AND d.id=? ORDER BY e.seq DESC LIMIT 60`,
      ...params,
      id,
    ).all()
    return reply(events.results)
  }
  check(!isRead, 'Not found', 404)
  const text = await request.text()
  check(text.length <= 180000, 'Request too large', 413)
  let b: Fields
  try {
    b = JSON.parse(text)
  } catch {
    throw new Problem('Invalid JSON')
  }
  check(b && typeof b === 'object', 'Expected an object')
  if (route.startsWith('/batch/')) {
    const action = route.slice('/batch/'.length)
    check(
      action && request.headers.get('X-Internal-Directory-Action') === action,
      'Refresh Workspace before continuing.',
      403,
    )
    return reply(await batchDirectory({ action, db, ctx, book, where, params, body: b }))
  }
  const batch: D1PreparedStatement[] = []
  // Keep the three searches separate. With an OR SQLite scanned the full book per row.
  function signal(f: ReturnType<typeof fields>) {
    const digits = f.phone.replace(/\D/g, '')
    const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
    const clauses = [
      'SELECT 1 FROM directory_cards d INDEXED BY directory_name WHERE ' +
        where +
        ' AND d.name COLLATE NOCASE=?',
    ]
    const args = [...params, f.name]
    if (f.email) {
      clauses.push(
        'SELECT 1 FROM directory_cards d INDEXED BY directory_email WHERE ' +
          where +
          ' AND lower(d.email)=?',
      )
      args.push(...params, f.email.toLowerCase())
    }
    if (national) {
      clauses.push(
        'SELECT 1 FROM directory_cards d INDEXED BY directory_phone WHERE ' +
          where +
          ' AND d.digits IN (?,?)',
      )
      args.push(...params, national, national.length === 10 ? '1' + national : national)
    }
    return { query: clauses.join(' UNION ALL '), args, national }
  }
  function create(input: Fields, source: string, guard?: ReturnType<typeof signal>) {
    const f = fields(input),
      id = 'con_' + token()
    batch.push(
      sql(
        `INSERT INTO directory_cards(id,tenant_id,book,assigned_to,created_by,source,name,phone,email,address,organization,household,properties,extra,tags,blocked)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? ${guard ? 'WHERE NOT EXISTS (' + guard.query + ')' : ''}`,
        id,
        t,
        book,
        agent,
        u,
        source,
        ...Object.values(f),
        ...(guard?.args || []),
      ),
      sql(
        "INSERT INTO directory_events(tenant_id,card_id,actor_id,action,detail) SELECT tenant_id,id,?,'Created',? FROM directory_cards WHERE id=? AND tenant_id=?",
        u,
        source,
        id,
        t,
      ),
    )
    return id
  }
  if (route === '/create') {
    const source = str(b.source, 200) || 'Address book'
    const id = create(b, source)
    await db.batch(batch)
    return reply({ id })
  }
  if (route === '/check' || route === '/import') {
    check(
      Array.isArray(b.rows) && b.rows.length > 0 && b.rows.length <= 15,
      'Use 1–15 records per request',
    )
    const results: string[] = [],
      seen = new Set<string>(),
      positions: number[] = []
    for (const input of b.rows) {
      check(input && typeof input === 'object', 'Invalid source row')
      const f = fields(input),
        guard = signal(f),
        email = f.email.toLowerCase()
      const keys = [
        'n:' + f.name.toLowerCase(),
        ...(guard.national ? ['p:' + guard.national] : []),
        ...(email ? ['e:' + email] : []),
      ]
      const match = keys.some((k) => seen.has(k))
      keys.forEach((k) => seen.add(k))
      if (match) {
        results.push('Review')
        continue
      }
      if (route === '/check') {
        const existing = await sql(guard.query + ' LIMIT 1', ...guard.args).first()
        results.push(existing ? 'Review' : 'Ready')
      } else {
        positions.push(results.length)
        create(input, b.format === 'vCard' ? 'vCard' : 'Google CSV', guard)
        results.push('Ready')
      }
    }
    if (batch.length) {
      const saved = await db.batch(batch)
      positions.forEach((position, i) => {
        if (!saved[i * 2].meta.changes) results[position] = 'Review'
      })
    }
    return reply(results)
  }
  if (route === '/labels') {
    check(all, 'Broker or admin required', 403)
    check(Array.isArray(b.ids) && b.ids.length > 0 && b.ids.length <= 40, 'Select up to 40 records')
    const ids = b.ids.map((id) => str(id))
    const rows = (
      await sql(
        `SELECT d.id,d.name,d.address FROM directory_cards d WHERE ${where} AND d.deleted_at IS NULL AND d.id IN (${ids.map(() => '?')}) AND d.archived=0 AND d.address>'' AND d.blocked NOT LIKE '%"mail"%' ORDER BY d.name`,
        ...params,
        ...ids,
      ).all<Card>()
    ).results
    const seen = new Set<string>()
    const labels = rows.filter((r) => {
      const key = r.address.toLowerCase().replace(/\s+/g, ' ').trim()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    await sql(
      'INSERT INTO directory_exports(tenant_id,actor_id,purpose,record_ids) VALUES(?,?,?,?)',
      t,
      u,
      'Mailing labels',
      JSON.stringify(labels.map((l) => l.id)),
    ).run()
    return reply(labels)
  }
  if (route === '/transfer') {
    check(all, 'Broker or admin required', 403)
    const target = str(b.agent)
    check(
      Array.isArray(b.records) && b.records.length && b.records.length <= 40,
      'Select up to 40 records',
    )
    check(
      await sql(
        `SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson','agent')`,
        target,
        t,
      ).first(),
      'Choose an active agent',
    )
    const ids = b.records.map((record) => str(record?.id))
    const revisions = new Map(b.records.map((record) => [record.id, record.revision]))
    const cards = (
      await sql(
        `SELECT id,assigned_to,revision,crm_id FROM directory_cards d WHERE ${where} AND d.deleted_at IS NULL AND id IN (${ids.map(() => '?')})`,
        ...params,
        ...ids,
      ).all<Card>()
    ).results
    check(
      cards.length === ids.length && cards.every((c) => revisions.get(c.id) === c.revision),
      'Selection changed. Refresh and review.',
      409,
    )
    for (const c of cards) {
      batch.push(
        sql(
          `INSERT INTO directory_events(tenant_id,card_id,actor_id,action,detail) VALUES(?,(SELECT d.id FROM directory_cards d
 WHERE ${where} AND d.id=? AND d.revision=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND tenant_id=? AND is_active=1)),?,'Reassigned',?)`,
          t,
          ...params,
          c.id,
          c.revision,
          target,
          t,
          u,
          (c.assigned_to || 'Unassigned') + ' → ' + target,
        ),
      )
      batch.push(
        c.crm_id
          ? sql(
              "UPDATE contacts SET assigned_to=?,updated_at=datetime('now') WHERE tenant_id=? AND id=?",
              target,
              t,
              c.id,
            )
          : sql(
              "UPDATE directory_cards SET assigned_to=?,revision=revision+1,updated_at=datetime('now') WHERE tenant_id=? AND id=?",
              target,
              t,
              c.id,
            ),
      )
    }
    await db.batch(batch)
    return reply({ id: ids[0], updated: ids.length })
  }
  const id = str(b.id)
  const row = await sql(
    select + ' AND d.deleted_at IS NULL AND d.id=?',
    u,
    ...params,
    id,
  ).first<Card>()
  check(row, 'Contact unavailable', 404)
  if (route === '/favorite') {
    await sql(
      b.value
        ? 'INSERT OR IGNORE INTO directory_favorites(user_id,card_id) VALUES(?,?)'
        : 'DELETE FROM directory_favorites WHERE user_id=? AND card_id=?',
      u,
      id,
    ).run()
    return reply({ id })
  }
  check(row.revision === b.revision, 'Record changed. Refresh and review.', 409)
  // Guard actor scope and revision in the same transaction as every mutation.
  // A stale scalar subquery yields NULL, aborting the batch via the NOT NULL constraint.
  const event = (action: string, detail: string) =>
    batch.push(
      sql(
        `INSERT INTO directory_events(tenant_id,card_id,actor_id,action,detail)
 VALUES(?,(SELECT d.id FROM directory_cards d WHERE ${where} AND d.id=? AND d.revision=?),?,?,?)`,
        t,
        ...params,
        id,
        row.revision,
        u,
        action,
        detail,
      ),
    )
  const update = (set: string, ...args: (string | number | null)[]) =>
    batch.push(
      sql(
        `UPDATE directory_cards SET ${set},revision=revision+1,updated_at=datetime('now') WHERE tenant_id=? AND id=?`,
        ...args,
        t,
        id,
      ),
    )
  const crm = (set: string, ...args: (string | number | null)[]) =>
    batch.push(
      sql(
        `UPDATE contacts SET ${set},updated_at=datetime('now') WHERE tenant_id=? AND id=?`,
        ...args,
        t,
        id,
      ),
    )
  if (route === '/assign') {
    check(all, 'Broker or admin required', 403)
    const target = str(b.agent)
    check(
      await sql(
        `SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson','agent')`,
        target,
        t,
      ).first(),
      'Choose an active agent',
    )
    event('Reassigned', (row.assigned_to || 'Unassigned') + ' → ' + target)
    if (row.crm_id) crm('assigned_to=?', target)
    else update('assigned_to=?', target)
  } else if (route === '/archive') {
    event(b.value ? 'Archived' : 'Restored', '')
    if (row.crm_id) crm('is_archived=?', b.value ? 1 : 0)
    else update('archived=?', b.value ? 1 : 0)
  } else if (route === '/edit') {
    const f = fields(b)
    const hasSource = Object.prototype.hasOwnProperty.call(b, 'source')
    const nextSource = hasSource ? str(b.source, 200) : null
    if (!manager && !personal)
      check(
        JSON.parse(row.blocked).every((k: string) => JSON.parse(f.blocked).includes(k)),
        'Only management can remove restrictions',
        403,
      )
    event('Updated', 'Communication restrictions ' + f.blocked)
    if (row.crm_id) {
      check(
        !(await archivedTagAddition(db, t, JSON.parse(f.tags), JSON.parse(row.tags || '[]'))),
        'Check archived labels',
      )
      check(f.name === row.name, 'Rename a linked contact in CRM')
      if (hasSource) {
        crm('phone=?,email=?,address=?,tags=?,source=?', f.phone, f.email, f.address, f.tags, nextSource || null)
      } else {
        crm('phone=?,email=?,address=?,tags=?', f.phone, f.email, f.address, f.tags)
      }
      update(
        'organization=?,household=?,properties=?,extra=?,blocked=?',
        f.organization,
        f.household,
        f.properties,
        f.extra,
        f.blocked,
      )
    } else if (hasSource) {
      update(
        'name=?,phone=?,email=?,address=?,organization=?,household=?,properties=?,extra=?,tags=?,blocked=?,source=?',
        ...Object.values(f),
        nextSource || null,
      )
    } else {
      update(
        'name=?,phone=?,email=?,address=?,organization=?,household=?,properties=?,extra=?,tags=?,blocked=?',
        ...Object.values(f),
      )
    }
  } else if (route === '/follow') {
    const day = date(b.day),
      action = str(b.action)
    check(day && action, 'Enter both a follow-up date and action')
    event('Follow-up', day + ' · ' + action)
    if (row.crm_id) crm('next_follow_up_date=?,next_action=?', day, action)
    else update('follow_up=?,next_action=?', day, action)
  } else if (route === '/log') {
    const action = str(b.action),
      detail = str(b.detail, 1500)
    check(
      [
        ...channel,
        'note',
        'meeting',
        'Disclosures requested',
        'Disclosures sent',
        'Disclosures signed',
      ].includes(action) && detail,
      'Choose an outcome and add details',
    )
    const disclosure = action.startsWith('Disclosures')
    const outcome = disclosure
      ? (b.forms === 'both'
          ? 'Both forms'
          : b.forms === 'agency'
            ? 'Agency'
            : 'Anti-discrimination') +
        ' · ' +
        detail
      : detail
    event(action, outcome)
    if (disclosure) {
      check(
        book === 'business' && ['agency', 'discrimination', 'both'].includes(str(b.forms)),
        'Choose the confirmed disclosure forms',
      )
      const state = action.split(' ')[1]
      if (b.forms === 'both')
        update('agency_disclosure=?,discrimination_disclosure=?', state, state)
      else
        update(b.forms === 'agency' ? 'agency_disclosure=?' : 'discrimination_disclosure=?', state)
    }
    if (row.crm_id)
      batch.push(
        sql(
          'INSERT INTO contact_activities(id,contact_id,tenant_id,user_id,type,title,body) VALUES(?,?,?,?,?,?,?)',
          token(),
          id,
          t,
          u,
          action.startsWith('Disclosures') ? 'note' : action,
          action,
          outcome,
        ),
      )
  } else if (route === '/promote') {
    check(
      !personal && !row.archived && !row.crm_id,
      'Only active, unlinked business contacts or prospects can start CRM',
    )
    const kind = str(b.kind),
      stage = str(b.stage)
    check(
      ['seller', 'buyer', 'both', 'vendor', 'referral', 'other'].includes(kind) &&
        ['lead', 'active_client', 'past_client'].includes(stage),
      'Choose role and stage',
    )
    check(
      !(await archivedTagAddition(db, t, JSON.parse(row.tags || '[]'))),
      'Check archived labels',
    )
    event('Started CRM', kind + ' · ' + stage)
    if (book === 'prospect') update("book='business'")
    const parts = row.name.split(/\s+/)
    batch.push(
      sql(
        `INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,email,phone,address,tags,source,type,lifecycle_stage,status,next_follow_up_date,next_action)
 SELECT id,tenant_id,assigned_to,?,?,email,phone,address,tags,source,?,?,?,follow_up,next_action FROM directory_cards WHERE id=? AND tenant_id=?`,
        parts[0],
        parts.slice(1).join(' '),
        kind,
        stage,
        stage === 'active_client' ? 'active' : stage === 'past_client' ? 'closed' : 'prospect',
        id,
        t,
      ),
    )
  } else throw new Problem('Not found', 404)
  await db.batch(batch)
  return reply({ id })
}
