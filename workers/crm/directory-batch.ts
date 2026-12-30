import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { activeTagGuard, parseTagNames, storedTagNames, tagKey, type CrmScope } from './tags'
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
export function check(test: unknown, msg: string, code = 400): asserts test {
  if (!test) throw new Problem(msg, code)
}
export function str(raw: unknown, max = 250) {
  if (raw == null) return ''
  check(
    typeof raw === 'string' && raw.length <= max && !raw.includes('\0'),
    'Invalid or oversized field',
  )
  return raw.trim()
}

type Value = number | string | null
type Item = { id: string; revision: number }
type Row = Item & {
  book: string
  assigned_to: string | null
  crm_id: string | null
  deleted_at: string | null
  archived: number
  merged_into: string | null
  name: string
  address: string
  email: string
  phone: string
  tags: string
  blocked: string
  organization: string
  household: string
  properties: string
  extra: string
  source: string | null
  follow_up: string | null
  next_action: string | null
}
type Inputs = {
  action: string
  db: D1Database
  ctx: CrmScope
  book: string
  where: string
  params: string[]
  body: Record<string, unknown>
}
const liveAgent =
  "SELECT 1 FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson','agent')"
const channels = ['call', 'sms', 'whatsapp', 'email', 'mail']
const batchSize = 40
const stale = 'Selection changed or expired. Refresh and review the contacts again.'
const actions = [
  'add',
  'remove',
  'edit',
  'promote',
  'inline',
  'archive',
  'restore',
  'trash',
  'recover',
  'purge',
  'assign',
  'merge',
  'list',
  'export',
  'print',
]

function validDate(value: unknown) {
  const day = str(value, 10)
  if (day) {
    const d = new Date(day + 'T00:00:00Z')
    check(!isNaN(+d) && d.toISOString().slice(0, 10) === day, 'Invalid date')
  }
  return day
}

type FieldOp = { mode: 'set' | 'clear'; value?: string }
function parseFieldOp(raw: unknown, max: number): FieldOp | null {
  if (raw == null) return null
  check(typeof raw === 'object' && !Array.isArray(raw), 'Invalid bulk field operation.')
  const rec = raw as Record<string, unknown>
  if (rec.mode === 'clear') return { mode: 'clear', value: '' }
  if (rec.mode === 'set') return { mode: 'set', value: str(rec.value, max) }
  check(rec.mode === 'keep' || rec.mode === undefined, 'Invalid field update mode.')
  return null
}

export async function batchDirectory({ action, db, ctx, book, where, params, body: b }: Inputs) {
  const { tenantId: t, userId: u } = ctx
  const manager = ['admin', 'broker'].includes(ctx.role)
  const sql = (q: string, ...args: Value[]) => db.prepare(q).bind(...args)
  check(actions.includes(action), 'Unknown bulk action', 404)
  if (['assign', 'export', 'print'].includes(action))
    check(manager && book !== 'private', 'Management access required', 403)
  if (['trash', 'recover', 'purge', 'merge'].includes(action))
    check(!ctx.isAssistant, 'Delete permission required', 403)
  if (action === 'purge') {
    check(manager, 'Management access required', 403)
    check(
      b.confirm === 'DELETE' && !b.token,
      'Select individual records and type DELETE to confirm.',
    )
  }
  if (action === 'merge') check(!b.token, 'Select two contacts individually.')
  if (action === 'inline') {
    check(!b.token, 'Inline edits apply to visible rows only.')
    const edits = b.edits
    check(
      Array.isArray(edits) && edits.length > 0 && edits.length <= batchSize,
      'Submit 1–40 edited rows at a time.',
    )
    const parsedEdits = edits.map((raw) => {
      check(raw && typeof raw === 'object' && !Array.isArray(raw), 'Invalid row edit.')
      const rec = raw as Record<string, unknown>
      const id = str(rec.id)
      const revision = Number(rec.revision)
      check(id && Number.isSafeInteger(revision), 'Missing record revision.')
      return { id, revision, rec }
    })
    const editIds = parsedEdits.map((e) => e.id)
    check(new Set(editIds).size === editIds.length, 'Duplicate row edit.')
    const editRows = (
      await sql(
        `SELECT d.* FROM directory_cards d WHERE ${where} AND d.deleted_at IS NULL AND d.id IN (SELECT value FROM json_each(?))`,
        ...params,
        JSON.stringify(editIds),
      ).all<Row>()
    ).results
    const rowById = new Map(editRows.map((r) => [r.id, r]))
    check(
      editRows.length === parsedEdits.length &&
        parsedEdits.every((e) => rowById.get(e.id)?.revision === e.revision),
      stale,
      409,
    )
    const work: D1PreparedStatement[] = []
    for (const { id, rec } of parsedEdits) {
      const c = rowById.get(id)!
      const name = Object.prototype.hasOwnProperty.call(rec, 'name') ? str(rec.name) : c.name
      const phone = Object.prototype.hasOwnProperty.call(rec, 'phone') ? str(rec.phone, 80) : c.phone || ''
      const email = Object.prototype.hasOwnProperty.call(rec, 'email') ? str(rec.email, 320) : c.email || ''
      const address = Object.prototype.hasOwnProperty.call(rec, 'address')
        ? str(rec.address, 800)
        : c.address || ''
      const organization = Object.prototype.hasOwnProperty.call(rec, 'organization')
        ? str(rec.organization)
        : c.organization || ''
      const household = Object.prototype.hasOwnProperty.call(rec, 'household')
        ? str(rec.household)
        : c.household || ''
      const source = Object.prototype.hasOwnProperty.call(rec, 'source')
        ? str(rec.source, 200)
        : c.source || ''
      const followUp = Object.prototype.hasOwnProperty.call(rec, 'follow_up')
        ? validDate(rec.follow_up)
        : c.follow_up || ''
      const nextAction = Object.prototype.hasOwnProperty.call(rec, 'next_action')
        ? str(rec.next_action)
        : c.next_action || ''
      const hasTags = Object.prototype.hasOwnProperty.call(rec, 'tags')
      const nextTags = hasTags ? parseTagNames(rec.tags) : storedTagNames(c.tags)
      check(name, 'Enter a name or company')
      check(!email || /^[^\s@<>?]+@[^\s@<>?]+$/.test(email), `Check email address for ${name}`)
      check(nextTags, 'Use up to 30 labels of 60 characters each')
      if (c.crm_id) check(name === c.name, 'Rename a linked contact in CRM')
      const tagGuard = hasTags ? activeTagGuard(t, nextTags, storedTagNames(c.tags)) : { sql: '1', args: [] as Value[] }
      work.push(
        sql(
          `INSERT INTO directory_events(tenant_id,card_id,actor_id,action,detail)
    VALUES(?,(SELECT d.id FROM directory_cards d WHERE ${where} AND d.id=? AND d.revision=? AND (${tagGuard.sql})),?,?,?)`,
          t,
          ...params,
          c.id,
          c.revision,
          ...tagGuard.args,
          u,
          'Updated',
          'Quick edit table',
        ),
      )
      const tagsJson = JSON.stringify(nextTags)
      if (c.crm_id) {
        work.push(
          sql(
            `UPDATE contacts SET phone=?,email=?,address=?,tags=?,source=?,next_follow_up_date=?,next_action=?,updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=?`,
            phone,
            email,
            address,
            tagsJson,
            source || null,
            followUp || null,
            nextAction || null,
            t,
            c.crm_id,
          ),
          sql(
            `UPDATE directory_cards SET organization=?,household=?,updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE tenant_id=? AND id=?`,
            organization,
            household,
            t,
            c.id,
          ),
        )
      } else {
        work.push(
          sql(
            `UPDATE directory_cards SET name=?,phone=?,email=?,address=?,organization=?,household=?,source=?,tags=?,follow_up=?,next_action=?,updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE tenant_id=? AND id=?`,
            name,
            phone,
            email,
            address,
            organization,
            household,
            source || null,
            tagsJson,
            followUp || null,
            nextAction || null,
            t,
            c.id,
          ),
        )
      }
    }
    await db.batch(work)
    return { processed: parsedEdits.length }
  }
  // A frozen set prevents shifting pages and newly matching contacts from being modified.
  let items: Item[]
  let cursor: string | undefined
  if (b.token) {
    const result = await sql(
      `SELECT card_id AS id,revision FROM directory_selection WHERE token=? AND tenant_id=? AND actor_id=? AND book=? AND expires>unixepoch() AND card_id>? ORDER BY card_id LIMIT 41`,
      str(b.token),
      t,
      u,
      book,
      str(b.cursor),
    ).all<Item>()
    items = result.results.slice(0, batchSize)
    check(items.length, stale, 409)
    if (result.results.length > batchSize) cursor = items[items.length - 1].id
  } else {
    check(
      Array.isArray(b.records) && b.records.length && b.records.length <= batchSize,
      'Select 1–40 records or all matches.',
    )
    items = b.records.map((item) => {
      check(item && str(item.id) && Number.isSafeInteger(item.revision), 'Missing record revision.')
      return { id: item.id, revision: item.revision }
    })
  }
  const ids = items.map((c) => c.id)
  check(new Set(ids).size === ids.length, 'Duplicate selection.')
  const rows = (
    await sql(
      `SELECT d.* FROM directory_cards d WHERE ${where} AND d.id IN (SELECT value FROM json_each(?))`,
      ...params,
      JSON.stringify(ids),
    ).all<Row>()
  ).results
  const versions = new Map(items.map((c) => [c.id, c.revision]))
  const trash = ['recover', 'purge'].includes(action)
  check(
    rows.length === items.length &&
      rows.every((c) => c.revision === versions.get(c.id) && !!c.deleted_at === trash),
    stale,
    409,
  )
  if (['print', 'export', 'list', 'archive', 'merge', 'promote'].includes(action))
    check(
      rows.every((c) => !c.archived),
      'Select only active contacts.',
    )
  if (action === 'restore')
    check(
      rows.every((c) => c.archived),
      'Select archived contacts.',
    )
  const result = { processed: rows.length, cursor }
  const work: D1PreparedStatement[] = []
  // A missing or stale row gives a NULL card_id and rolls the entire D1 batch back.
  function log(c: Row, event: string, detail = '', extra = '1', args: Value[] = []) {
    work.push(
      sql(
        `INSERT INTO directory_events(tenant_id,card_id,actor_id,action,detail)
    VALUES(?,(SELECT d.id FROM directory_cards d WHERE ${where} AND d.id=? AND d.revision=? AND (${extra})),?,?,?)`,
        t,
        ...params,
        c.id,
        c.revision,
        ...args,
        u,
        event,
        detail,
      ),
    )
  }
  function card(c: Row, set: string, ...args: Value[]) {
    work.push(
      sql(
        `UPDATE directory_cards SET ${set},updated_at=CURRENT_TIMESTAMP,revision=revision+1 WHERE tenant_id=? AND id=?`,
        ...args,
        t,
        c.id,
      ),
    )
  }
  function shared(c: Row, set: string, ...args: Value[]) {
    if (!c.crm_id) return card(c, set, ...args)
    work.push(
      sql(
        `UPDATE contacts SET ${set},updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND id=?`,
        ...args,
        t,
        c.crm_id,
      ),
    )
  }
  function markDeleted(c: Row, on: boolean) {
    if (c.crm_id) shared(c, 'is_active=?', on ? 0 : 1)
    else card(c, on ? 'deleted_at=CURRENT_TIMESTAMP' : 'deleted_at=NULL,merged_into=NULL')
  }
  function tags(c: Row, names: string[], event: string, detail: string) {
    const checked = parseTagNames(names)
    check(checked, 'Too many labels. Check the 30-label limit.')
    const guard = activeTagGuard(t, checked, storedTagNames(c.tags))
    log(c, event, detail, guard.sql, guard.args)
    return JSON.stringify(checked)
  }
  if (action === 'print' || action === 'export' || action === 'list') {
    const eligible = rows.filter(
      (c) => c.address?.trim() && !JSON.parse(c.blocked).includes('mail'),
    )
    if (action === 'list') {
      let listId = str(b.listId)
      if (!listId) {
        const name = str(b.name, 100)
        check(name, 'Name this postal mailing list.')
        listId = crypto.randomUUID()
        work.push(
          sql(
            'INSERT INTO directory_lists(id,tenant_id,actor_id,book,name) VALUES(?,?,?,?,?)',
            listId,
            t,
            u,
            book,
            name,
          ),
        )
      } else {
        check(
          await sql(
            'SELECT id FROM directory_lists WHERE tenant_id=? AND actor_id=? AND book=? AND id=?',
            t,
            u,
            book,
            listId,
          ).first(),
          'List is unavailable.',
          404,
        )
      }
      for (const c of eligible) {
        log(c, 'Added to mailing list', listId)
        work.push(
          sql(
            'INSERT OR IGNORE INTO directory_list_members(list_id,card_id) VALUES(?,?)',
            listId,
            c.id,
          ),
        )
      }
      if (work.length) await db.batch(work)
      return { ...result, listId, eligible: eligible.length }
    }
    const output = action === 'print' ? eligible : rows
    const purpose = action === 'print' ? 'Mailing labels' : 'Address book CSV'
    for (const c of output) log(c, purpose)
    work.push(
      sql(
        'INSERT INTO directory_exports(tenant_id,actor_id,purpose,record_ids) VALUES(?,?,?,?)',
        t,
        u,
        purpose,
        JSON.stringify(output.map((c) => c.id)),
      ),
    )
    await db.batch(work)
    return {
      ...result,
      rows: output.map((c) => {
        if (action === 'print') return { name: c.name, address: c.address }
        const blocked: string[] = JSON.parse(c.blocked)
        return {
          name: c.name,
          organization: c.organization || '',
          phone: blocked.includes('sms') || blocked.includes('call') ? '' : c.phone || '',
          email: blocked.includes('email') ? '' : c.email || '',
          address: blocked.includes('mail') ? '' : c.address || '',
          labels: storedTagNames(c.tags).join(', '),
          restricted: blocked.join(', '),
        }
      }),
    }
  }
  if (action === 'merge') {
    const keep = rows.find((c) => c.id === b.keep),
      other = rows.find((c) => c.id !== b.keep)
    check(rows.length === 2 && keep && other, 'Choose which of the two cards to keep.')
    check(keep.crm_id || !other.crm_id, 'Keep the CRM-linked contact.')
    check(
      keep.assigned_to === other.assigned_to,
      'Reassign the contacts to the same agent before merging.',
    )
    const mergedTags = tags(
      keep,
      [...new Set([...storedTagNames(keep.tags), ...storedTagNames(other.tags)])],
      'Merged duplicate',
      other.id,
    )
    const blocked = JSON.stringify([
      ...new Set([...JSON.parse(keep.blocked), ...JSON.parse(other.blocked)]),
    ])
    log(other, 'Merged into', keep.id)
    shared(
      keep,
      'phone=?,email=?,address=?,tags=?',
      keep.phone || other.phone || null,
      keep.email || other.email || null,
      keep.address || other.address || null,
      mergedTags,
    )
    card(
      keep,
      'organization=?,household=?,properties=?,extra=?,blocked=?',
      keep.organization || other.organization || null,
      keep.household || other.household || null,
      keep.properties || other.properties || null,
      keep.extra || other.extra || null,
      blocked,
    )
    work.push(
      sql(
        'INSERT OR IGNORE INTO directory_list_members(list_id,card_id) SELECT list_id,? FROM directory_list_members WHERE card_id=?',
        keep.id,
        other.id,
      ),
    )
    markDeleted(other, true)
    card(other, 'merged_into=?', keep.id)
    await db.batch(work)
    return { ...result, keeper: keep.id }
  }
  if (action === 'purge') {
    check(
      rows.every((c) => !c.crm_id && !c.merged_into && !JSON.parse(c.blocked).length),
      'CRM records, merged contacts and communication restrictions must be retained.',
    )
    for (const c of rows) {
      log(
        c,
        'Permanent deletion approved',
        '',
        "NOT EXISTS (SELECT 1 FROM directory_cards child WHERE child.merged_into=d.id) AND NOT EXISTS (SELECT 1 FROM directory_events e WHERE e.card_id=d.id AND e.action IN ('Merged duplicate','Merged into'))",
      )
    }
    const keys = JSON.stringify(ids)
    work.push(
      sql(
        'INSERT INTO directory_purges(card_id,tenant_id,actor_id,book,deleted_at) SELECT id,tenant_id,?,book,deleted_at FROM directory_cards WHERE tenant_id=? AND id IN (SELECT value FROM json_each(?))',
        u,
        t,
        keys,
      ),
    )
    for (const table of [
      'directory_favorites',
      'directory_events',
      'directory_list_members',
      'directory_selection',
    ])
      work.push(sql(`DELETE FROM ${table} WHERE card_id IN (SELECT value FROM json_each(?))`, keys))
    work.push(
      sql(
        'DELETE FROM directory_cards WHERE tenant_id=? AND deleted_at IS NOT NULL AND crm_id IS NULL AND id IN (SELECT value FROM json_each(?))',
        t,
        keys,
      ),
    )
    await db.batch(work)
    return result
  }
  if (action === 'promote') {
    check(
      book !== 'private',
      'Only active Brokerage or Prospecting contacts can start CRM.',
    )
    const kind = str(b.kind)
    const stage = str(b.stage)
    check(
      ['seller', 'buyer', 'both', 'vendor', 'referral', 'other'].includes(kind) &&
        ['lead', 'active_client', 'past_client'].includes(stage),
      'Choose role and stage',
    )
    const eligible = rows.filter((c) => !c.crm_id)
    for (const c of eligible) {
      const existingTags = storedTagNames(c.tags)
      const guard = activeTagGuard(t, existingTags)
      log(c, 'Started CRM', kind + ' · ' + stage, guard.sql, guard.args)
      if (book === 'prospect') card(c, "book='business'")
      const parts = c.name.trim().split(/\s+/)
      work.push(
        sql(
          `INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,email,phone,address,tags,source,type,lifecycle_stage,status,next_follow_up_date,next_action)
 SELECT id,tenant_id,assigned_to,?,?,email,phone,address,tags,source,?,?,?,follow_up,next_action FROM directory_cards WHERE id=? AND tenant_id=?`,
          parts[0] || c.name,
          parts.slice(1).join(' '),
          kind,
          stage,
          stage === 'active_client' ? 'active' : stage === 'past_client' ? 'closed' : 'prospect',
          c.id,
          t,
        ),
      )
    }
    if (work.length) await db.batch(work)
    return { ...result, promoted: eligible.length, skipped: rows.length - eligible.length }
  }
  if (action === 'edit') {
    const sourceOp = parseFieldOp(b.source, 200)
    const orgOp = parseFieldOp(b.organization, 250)
    const householdOp = parseFieldOp(b.household, 250)
    let followOp: { mode: 'set' | 'clear'; day: string; action: string } | null = null
    if (b.followUp != null) {
      check(typeof b.followUp === 'object' && !Array.isArray(b.followUp), 'Invalid follow-up update.')
      const rec = b.followUp as Record<string, unknown>
      if (rec.mode === 'clear') {
        followOp = { mode: 'clear', day: '', action: '' }
      } else if (rec.mode === 'set') {
        const day = validDate(rec.day)
        const nextAction = str(rec.action, 250)
        check(day && nextAction, 'Enter both a follow-up date and action')
        followOp = { mode: 'set', day, action: nextAction }
      } else {
        check(rec.mode === 'keep' || rec.mode === undefined, 'Invalid follow-up mode.')
      }
    }
    const addBlocked = Array.isArray(b.addBlocked) ? b.addBlocked.map((v) => str(v, 20)) : []
    const removeBlocked = Array.isArray(b.removeBlocked) ? b.removeBlocked.map((v) => str(v, 20)) : []
    check(
      addBlocked.every((k) => channels.includes(k)) && removeBlocked.every((k) => channels.includes(k)),
      'Invalid channel',
    )
    if (removeBlocked.length && !manager && book !== 'private') {
      throw new Problem('Only management can remove restrictions', 403)
    }
    const targetBookRaw = str(b.targetBook, 20)
    const targetBook = targetBookRaw && targetBookRaw !== book ? targetBookRaw : ''
    if (targetBook) {
      check(book !== 'private' && ['business', 'prospect'].includes(targetBook), 'Invalid book move.')
      if (targetBook === 'prospect') {
        check(
          rows.every((c) => !c.crm_id),
          'CRM-linked contacts must stay in Brokerage.',
        )
      }
    }
    check(
      sourceOp ||
        orgOp ||
        householdOp ||
        followOp ||
        addBlocked.length ||
        removeBlocked.length ||
        targetBook,
      'Choose at least one field to update.',
    )

    const summaryParts: string[] = []
    if (sourceOp) summaryParts.push(sourceOp.mode === 'clear' ? 'Cleared source' : 'Source: ' + sourceOp.value)
    if (orgOp) summaryParts.push(orgOp.mode === 'clear' ? 'Cleared organization' : 'Organization: ' + orgOp.value)
    if (householdOp)
      summaryParts.push(householdOp.mode === 'clear' ? 'Cleared household' : 'Household: ' + householdOp.value)
    if (followOp)
      summaryParts.push(
        followOp.mode === 'clear' ? 'Cleared follow-up' : `Follow-up: ${followOp.day} · ${followOp.action}`,
      )
    if (addBlocked.length) summaryParts.push('Restricted: +' + addBlocked.join(', '))
    if (removeBlocked.length) summaryParts.push('Unrestricted: -' + removeBlocked.join(', '))
    if (targetBook) summaryParts.push('Moved to ' + (targetBook === 'business' ? 'Brokerage' : 'Prospecting'))
    const detail = summaryParts.join(' | ').slice(0, 500)

    for (const c of rows) {
      log(c, 'Bulk updated', detail)

      const crmCols: string[] = []
      const crmArgs: Value[] = []
      const cardCols: string[] = []
      const cardArgs: Value[] = []

      if (sourceOp) {
        if (c.crm_id) {
          crmCols.push('source=?')
          crmArgs.push(sourceOp.mode === 'clear' ? null : sourceOp.value || null)
        } else {
          cardCols.push('source=?')
          cardArgs.push(sourceOp.mode === 'clear' ? null : sourceOp.value || null)
        }
      }
      if (followOp) {
        if (c.crm_id) {
          crmCols.push('next_follow_up_date=?', 'next_action=?')
          crmArgs.push(followOp.mode === 'clear' ? null : followOp.day, followOp.mode === 'clear' ? null : followOp.action)
        } else {
          cardCols.push('follow_up=?', 'next_action=?')
          cardArgs.push(followOp.mode === 'clear' ? null : followOp.day, followOp.mode === 'clear' ? null : followOp.action)
        }
      }
      if (orgOp) {
        cardCols.push('organization=?')
        cardArgs.push(orgOp.mode === 'clear' ? '' : orgOp.value || '')
      }
      if (householdOp) {
        cardCols.push('household=?')
        cardArgs.push(householdOp.mode === 'clear' ? '' : householdOp.value || '')
      }
      if (addBlocked.length || removeBlocked.length) {
        const currentBlocked = new Set<string>(JSON.parse(c.blocked || '[]'))
        for (const ch of addBlocked) currentBlocked.add(ch)
        for (const ch of removeBlocked) currentBlocked.delete(ch)
        cardCols.push('blocked=?')
        cardArgs.push(JSON.stringify([...currentBlocked]))
      }
      if (targetBook) {
        cardCols.push('book=?')
        cardArgs.push(targetBook)
      }

      if (crmCols.length) shared(c, crmCols.join(','), ...crmArgs)
      if (cardCols.length) card(c, cardCols.join(','), ...cardArgs)
    }
    await db.batch(work)
    return result
  }
  const target = str(b.agent)
  if (action === 'assign') check(await sql(liveAgent, target, t).first(), 'Choose an active agent.')
  const labels = parseTagNames(b.labels)
  if (action === 'add' || action === 'remove') check(labels?.length, 'Enter at least one label.')
  for (const c of rows) {
    switch (action) {
      case 'assign':
        log(
          c,
          'Reassigned',
          JSON.stringify({ previous_assignee: c.assigned_to, new_assignee: target }),
          `EXISTS(${liveAgent})`,
          [target, t],
        )
        shared(c, 'assigned_to=?', target)
        break
      case 'add':
      case 'remove': {
        const merged = new Map(storedTagNames(c.tags).map((name) => [tagKey(name), name]))
        for (const name of labels!) {
          if (action === 'add') merged.set(tagKey(name), name)
          else merged.delete(tagKey(name))
        }
        shared(
          c,
          'tags=?',
          tags(
            c,
            [...merged.values()],
            action === 'add' ? 'Added labels' : 'Removed labels',
            labels!.join(', '),
          ),
        )
        break
      }
      case 'archive':
      case 'restore':
        log(c, action === 'archive' ? 'Archived' : 'Restored')
        shared(c, c.crm_id ? 'is_archived=?' : 'archived=?', action === 'archive' ? 1 : 0)
        break
      case 'trash':
      case 'recover':
        log(c, action === 'trash' ? 'Moved to Trash' : 'Recovered from Trash')
        markDeleted(c, action === 'trash')
        break
    }
  }
  await db.batch(work)
  return result
}
