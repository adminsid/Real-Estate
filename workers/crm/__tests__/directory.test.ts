import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../transactions/__tests__/helpers/sqlite'
import worker from '../index'

let store: ReturnType<typeof sqliteD1>
const migration = (name: string) => readFileSync('worker/db/migrations/' + name + '.sql', 'utf8')
beforeEach(() => {
  store = sqliteD1()
  store.sqlite.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE tenants(id TEXT PRIMARY KEY);
 INSERT INTO tenants VALUES('t'),('other');
 CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT,name TEXT,role TEXT,is_active INTEGER DEFAULT 1);
 INSERT INTO users VALUES('a','t','Agent A','salesperson',1),('b','t','Agent B','salesperson',1),
 ('admin','t','Broker','broker',1),('x','other','Outside','broker',1),('old','t','Inactive','salesperson',0),('helper','t','Helper','assistant',1);
 ${migration('002_contacts')}
 ALTER TABLE contacts ADD COLUMN next_action TEXT;
 ALTER TABLE contacts ADD COLUMN next_follow_up_date TEXT;
 ${migration('011_crm_mailing_lists')}
 ${migration('016_lists_is_shared')}
 ${migration('018_mailing_list_shares')}
 ${migration('043_crm_lifecycle_and_listing_inquiries')}
 ${migration('054_normalized_contact_phone')}
 ${migration('069_crm_tags_and_saved_views')}
 ${migration('077_contact_legal_name')}
 INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name) VALUES('crm','t','a','Legacy','Client');
 ${migration('078_workspace_directory')}
 ${migration('080_directory_bulk_actions')}
 ${migration('081_directory_source')}`)
})
afterEach(() => store.sqlite.close())
async function call(path = '', body?: object, user = 'a', book = 'business') {
  const role = ['admin', 'x'].includes(user)
    ? 'broker'
    : user === 'helper'
      ? 'assistant'
      : 'salesperson'
  const full = path.startsWith('!')
    ? path.slice(1)
    : '/directory' + path + (path.includes('?') ? '&' : '?') + 'book=' + book
  const req = new Request('https://crm.internal/api/contacts' + full, {
    headers: {
      'X-User-Id': user,
      'X-Internal-Directory-Action': path.startsWith('/batch/') ? path.slice(7) : '',
      'X-User-Role': role,
      'X-Tenant-Id': user === 'x' ? 'other' : 't',
      'X-Internal-Principal-Id': 'a',
      'X-Internal-Assignment-Id': 'as',
      'X-Internal-Can-Contacts': '1',
    },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  })
  const r = await worker.fetch(req, { DB: store.db })
  return { status: r.status, ...((await r.json()) as any) }
}
describe('Brokerage directory', () => {
  it('projects existing and new CRM contacts, including edits and archive', async () => {
    expect((await call()).data.cards[0]).toMatchObject({
      id: 'crm',
      creator: null,
      name: 'Legacy Client',
    })
    store.sqlite.exec(
      "UPDATE contacts SET first_name='Renamed',phone='(212) 555-0100' WHERE id='crm'; INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name) VALUES('next','t','a','Another','Client')",
    )
    expect((await call('?q=212555')).data.cards[0].name).toBe('Renamed Client')
    expect((await call('?q=Legacy')).data.cards).toHaveLength(0)
    expect((await call('?q=Anot')).data.cards).toHaveLength(1)
    expect((await call('!/batch-archive', { contactIds: ['crm'] }, 'b')).data.modified).toBe(0)
    expect((await call('!/batch-archive', { contactIds: ['crm'] })).data.modified).toBe(1)
    expect((await call('?view=archived')).data.cards[0].id).toBe('crm')
  })
  it('isolates personal records even from management, assistants and other tenants', async () => {
    const {
      data: { id },
    } = await call('/create', { name: 'Private only' }, 'a', 'private')
    expect((await call('', undefined, 'a', 'private')).data.cards).toHaveLength(1)
    for (const user of ['b', 'admin', 'x']) {
      expect((await call('?q=Private', undefined, user, 'private')).data.cards).toEqual([])
      expect(
        (await call('/log', { id, revision: 1, action: 'note', detail: 'x' }, user, 'private'))
          .status,
      ).toBe(404)
    }
    expect((await call('', undefined, 'helper', 'private')).status).toBe(403)
    expect(
      (await call('/promote', { id, revision: 1, stage: 'lead', kind: 'buyer' }, 'a', 'private'))
        .status,
    ).toBe(400)
    expect((await call('?q=Private', undefined, 'admin')).data.cards).toEqual([])
  })
  it('previews, rechecks duplicate signals, retains labels and requires explicit CRM promotion', async () => {
    const rows = [
      { name: 'A', tags: ['Queens'], email: 'a@example.test', phone: '(718) 555-0100' },
      { name: 'B', phone: '7185550100' },
      { name: 'C', email: 'A@example.test' },
      { name: 'D' },
    ]
    expect((await call('/check', { rows })).data).toEqual(['Ready', 'Review', 'Review', 'Ready'])
    expect((await call()).data.cards.length).toBe(1)
    expect((await call('/import', { rows })).data[0]).toBe('Ready')
    expect((await call('/import', { rows })).data).toEqual(Array(4).fill('Review'))
    const card = (await call('?q=Queens')).data.cards[0]
    expect(card.crm_id).toBeNull()
    expect(
      (await call('/promote', { ...card, kind: 'seller', stage: 'active_client' })).status,
    ).toBe(200)
    expect((await call('?view=sellers')).data.cards[0].crm_id).toBe(card.id)
    expect(
      (await call('/follow', { id: card.id, revision: 1, day: '2026-12-31', action: 'Call' }))
        .status,
    ).toBe(409)
  })
  it('retains creator, CRM history and assignment through agent departure', async () => {
    const {
      data: { id },
    } = await call('/create', { name: 'One' }, 'a', 'prospect')
    expect(
      (await call('/promote', { id, revision: 1, kind: 'other', stage: 'lead' }, 'a', 'prospect'))
        .status,
    ).toBe(200)
    const card = (await call('?q=One')).data.cards[0]
    const key = { id, revision: card.revision }
    expect(
      (
        await call('/log', {
          ...key,
          action: 'Disclosures requested',
          forms: 'both',
          detail: 'Both forms',
        })
      ).status,
    ).toBe(200)
    key.revision++
    expect((await call('/assign', { ...key, agent: 'b' })).status).toBe(403)
    store.sqlite.exec("UPDATE users SET is_active=0 WHERE id='a'")
    expect((await call('?view=unassigned', undefined, 'admin')).data.cards.length).toBe(2)
    for (const agent of ['old', 'x', 'a'])
      expect((await call('/assign', { ...key, agent }, 'admin')).status).toBe(400)
    expect((await call('/assign', { ...key, agent: 'b' }, 'admin')).status).toBe(200)
    expect((await call('?q=One')).data.cards).toEqual([])
    const reassigned = (await call('?q=One', undefined, 'b')).data.cards[0]
    expect(reassigned).toMatchObject({ creator: 'Agent A', agent: 'Agent B', crm_id: id })
    expect(
      (await call('/history?id=' + id, undefined, 'b')).data.map((e: any) => e.action),
    ).toEqual(['Reassigned', 'Disclosures requested', 'Started CRM', 'Created'])
    expect((await call('/history?id=' + id, undefined, 'a')).data).toHaveLength(0)
    expect(
      store.sqlite.prepare('SELECT user_id FROM contact_activities WHERE contact_id=?').get(id),
    ).toMatchObject({ user_id: 'a' })
    expect(
      (
        await call(
          '/follow',
          { id, revision: reassigned.revision, day: '2026-12-28', action: 'Call' },
          'b',
        )
      ).status,
    ).toBe(200)
    expect(
      (await call('?view=due&today=2026-12-28', undefined, 'b')).data.cards[0].next_action,
    ).toBe('Call')
  })
  it('limits export, deduplicates addresses, honors restrictions and audits labels', async () => {
    const ids = []
    for (const [name, address, blocked] of [
      ['A', '1 Main', []],
      ['B', '1 MAIN', []],
      ['C', '2 Main', ['mail']],
    ])
      ids.push((await call('/create', { name, address, blocked })).data.id)
    expect((await call('!/bulk/export', {})).status).toBe(403)
    expect((await call('/labels', { ids })).status).toBe(403)
    expect((await call('/labels', { ids }, 'admin')).data).toHaveLength(1)
    expect(store.sqlite.prepare('SELECT actor_id FROM directory_exports').get()).toMatchObject({
      actor_id: 'admin',
    })
    expect((await call('/edit', { id: ids[2], revision: 1, name: 'C', blocked: [] })).status).toBe(
      403,
    )
  })
  it('preserves assignment and history when an audit fails', async () => {
    store.sqlite.exec(
      "CREATE TRIGGER deny BEFORE INSERT ON directory_events BEGIN SELECT RAISE(ABORT,'no writes'); END",
    )
    expect((await call('/assign', { id: 'crm', revision: 1, agent: 'b' }, 'admin')).status).toBe(
      500,
    )
    expect(store.sqlite.prepare('SELECT assigned_to FROM contacts').get()).toMatchObject({
      assigned_to: 'a',
    })
  })
  it('uses stable cursor ordering for identical names and keeps favorites personal', async () => {
    for (let i = 0; i < 45; i++)
      store.sqlite
        .prepare(
          "INSERT INTO directory_cards(id,tenant_id,book,name,assigned_to) VALUES(?,'t','business','Same','a')",
        )
        .run('item' + i)
    const first = (await call('?q=same')).data
    expect(first.more).toBe(true)
    const {
      data: { id: created },
    } = await call('/create', { name: 'Z Last Person' })
    expect((await call('?focus=' + created)).data.cards.map((c: { id: string }) => c.id)).toEqual([
      created,
    ])
    expect((await call('?focus=' + created, undefined, 'b')).data.cards).toEqual([])
    const key = first.cards[39].id
    const second = (await call('?q=same&after=Same&key=' + key)).data
    expect(new Set([...first.cards, ...second.cards].map((c) => c.id)).size).toBe(45)
    await call('/favorite', { id: key, value: true })
    expect((await call('?view=favorites')).data.cards[0].id).toBe(key)
    expect((await call('?view=favorites', undefined, 'admin')).data.cards).toEqual([])
  })
})
it('transfers a mixed batch atomically and rejects stale or foreign selections', async () => {
  const {
    data: { id },
  } = await call('/create', { name: 'New lead' })
  const records = [
    { id, revision: 1 },
    { id: 'crm', revision: 1 },
  ]
  expect((await call('/transfer', { agent: 'b', records }, 'a')).status).toBe(403)
  expect((await call('/transfer', { agent: 'b', records }, 'x')).status).toBe(400)
  expect(
    (
      await call(
        '/transfer',
        { agent: 'b', records: [records[0], { id: 'crm', revision: 2 }] },
        'admin',
      )
    ).status,
  ).toBe(409)
  expect((await call()).data.cards).toHaveLength(2)
  expect((await call('/transfer', { agent: 'b', records }, 'admin')).data.updated).toBe(2)
  expect((await call()).data.cards).toHaveLength(0)
  expect((await call('', undefined, 'b')).data.cards).toHaveLength(2)
  expect(
    store.sqlite.prepare("SELECT assigned_to FROM contacts WHERE id='crm'").get(),
  ).toMatchObject({ assigned_to: 'b' })
  expect(
    store.sqlite
      .prepare("SELECT count(*) AS n FROM directory_events WHERE action='Reassigned'")
      .get(),
  ).toMatchObject({ n: 2 })
})
it('propagates restrictions to CRM, scopes shared lists and prevents reassignment from the legacy edit endpoint', async () => {
  const {
    data: { id },
  } = await call('/create', { name: 'Example', blocked: ['email'] })
  await call('/promote', { id, revision: 1, kind: 'other', stage: 'lead' })
  expect(
    store.sqlite.prepare('SELECT directory_blocked FROM contacts WHERE id=?').get(id),
  ).toMatchObject({ directory_blocked: '["email"]' })
  store.sqlite.exec(
    "INSERT INTO mailing_lists(id,tenant_id,name,created_by,is_shared) VALUES('list','t','Example','a',1); INSERT INTO mailing_list_members(id,tenant_id,list_id,contact_id,added_by) VALUES('entry','t','list','crm','a')",
  )
  expect((await call('!/lists/list/members', undefined, 'b')).data).toHaveLength(0)
  expect((await call('!/lists/list/members', undefined, 'a')).data).toHaveLength(1)
  const response = await worker.fetch(
    new Request('https://crm.internal/api/contacts/crm', {
      headers: { 'X-User-Id': 'a', 'X-Tenant-Id': 't', 'X-User-Role': 'salesperson' },
      method: 'PUT',
      body: JSON.stringify({ assignedTo: 'b' }),
    }),
    { DB: store.db },
  )
  expect(response.status).toBe(403)
})
it('audits previous and current CRM assignments in the same transaction', async () => {
  const result = await call('!/bulk/assign', { assignedTo: 'b', contactIds: ['crm'] }, 'admin')
  expect(result.status).toBe(200)
  const event = (await call('/history?id=crm', undefined, 'b')).data[0]
  expect(JSON.parse(event.detail)).toMatchObject({ previous_assignee: 'a', new_assignee: 'b' })
})

it('keeps individual forms pending until each is confirmed signed', async () => {
  const log = (revision: number, action: string, forms: string) =>
    call('/log', { id: 'crm', revision, action, forms, detail: 'Confirmed by office' })
  expect((await log(1, 'Disclosures requested', 'both')).status).toBe(200)
  expect((await log(2, 'Disclosures sent', 'both')).status).toBe(200)
  expect((await log(3, 'Disclosures signed', 'agency')).status).toBe(200)
  expect((await call('?view=disclosures')).data.cards[0]).toMatchObject({
    agency_disclosure: 'signed',
    discrimination_disclosure: 'sent',
  })
  expect((await log(4, 'Disclosures signed', 'discrimination')).status).toBe(200)
  expect((await call('?view=disclosures')).data.cards).toHaveLength(0)
})

it('never treats an empty member export as all contacts, and suppresses restricted members', async () => {
  store.sqlite.exec(
    "UPDATE contacts SET email='sample@example.test' WHERE id='crm'; UPDATE directory_cards SET blocked='[\"email\"]' WHERE id='crm'",
  )
  expect((await call('!/bulk/export', { contactIds: [] }, 'admin')).status).toBe(400)
  expect(
    (await call('!/bulk/export', { contactIds: ['crm'], channel: 'email' }, 'admin')).data.count,
  ).toBe(0)
  expect((await call('!/bulk/export', { contactIds: ['crm'] }, 'admin')).data.count).toBe(1)
})

describe('bulk address book workflows', () => {
  const get = async (filter = '', actor = 'admin', book = 'business') =>
    (await call(filter, undefined, actor, book)).data.cards
  const apply = (
    action: string,
    records: any[],
    extra: object = {},
    actor = 'admin',
    book = 'business',
  ) => call('/batch/' + action, { records, ...extra }, actor, book)
  it('round trips active and archived cards through Trash, including both CRM entry points', async () => {
    await call('/create', { name: 'Card' })
    const first = await get()
    expect((await apply('archive', first)).status).toBe(200)
    const archived = await get('?view=archived')
    expect(archived).toHaveLength(2)
    expect((await apply('trash', archived)).status).toBe(200)
    expect(await get('?view=archived')).toHaveLength(0)
    const trashed = await get('?view=trash')
    expect(trashed).toHaveLength(2)
    expect(store.sqlite.prepare('SELECT is_active FROM contacts').get()?.is_active).toBe(0)
    expect((await call('/edit', { ...trashed[0], name: 'Oops' }, 'admin')).status).toBe(404)
    expect((await apply('purge', trashed, { confirm: 'DELETE' })).status).toBe(400)
    expect((await apply('recover', trashed)).status).toBe(200)
    expect(await get()).toHaveLength(0)
    expect((await apply('restore', await get('?view=archived'))).status).toBe(200)
    expect(await get()).toHaveLength(2)
    expect((await call('!/bulk/delete', { contactIds: ['crm'] }, 'admin')).status).toBe(200)
    expect((await get('?view=trash'))[0].id).toBe('crm')
    await apply('recover', await get('?view=trash'))
    expect(store.sqlite.prepare('SELECT is_active FROM contacts').get()?.is_active).toBe(1)
    expect((await call('/history?id=crm')).data.map((x: any) => x.action)).toContain(
      'Moved to Trash',
    )
  })
  it('rejects stale, duplicate, cross-scope and forged selections without partial writes', async () => {
    await call('/create', { name: 'Two' }, 'b')
    const both = await get()
    expect((await apply('trash', both, {}, 'a')).status).toBe(409)
    expect((await apply('trash', both, {}, 'x')).status).toBe(409)
    expect((await apply('trash', both, {}, 'helper')).status).toBe(403)
    expect((await apply('archive', [both[0], both[0]])).status).toBe(400)
    store.sqlite.exec("UPDATE contacts SET phone='5550123'")
    expect((await apply('archive', both)).status).toBe(409)
    expect(await get()).toHaveLength(2)
    expect((await apply('assign', await get(), { agent: 'old' })).status).toBe(400)
    expect((await apply('assign', await get(), { agent: 'b' })).status).toBe(200)
    expect(await get('', 'a')).toHaveLength(0)
    expect(await get('', 'b')).toHaveLength(2)
  })
  it('freezes every filtered page and rechecks access and versions per chunk', async () => {
    store.sqlite.exec(
      "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<89) INSERT INTO directory_cards(id,tenant_id,assigned_to,book,name) SELECT 's'||x,'t',CASE WHEN x<86 THEN 'a' ELSE 'b' END,'business','Target '||x FROM n",
    )
    const { data: scope } = await call('/selection?q=Target&agent=a', {}, 'admin')
    expect(scope.count).toBe(85)
    await call('/create', { name: 'Target late arrival' })
    expect((await call('/batch/archive', scope, 'b')).status).toBe(409)
    let cursor: string | undefined
    for (const size of [40, 40, 5]) {
      const next = await call('/batch/archive', { ...scope, cursor }, 'admin')
      expect(next.data.processed).toBe(size)
      cursor = next.data.cursor
    }
    expect(cursor).toBeUndefined()
    expect(await get('?q=Target')).toHaveLength(5)
    expect((await call('/batch/archive', scope, 'admin')).status).toBe(409)
    store.sqlite.exec('UPDATE directory_selection SET expires=0')
    expect((await call('/batch/restore', scope, 'admin')).status).toBe(409)
  })
  it('respects favorites, private ownership and assistant limits', async () => {
    await call('/create', { name: 'Only me' }, 'a', 'private')
    const [card] = await get('', 'a', 'private')
    await call('/favorite', { id: card.id, value: true }, 'a', 'private')
    const scope = (await call('/selection?view=favorites', {}, 'a', 'private')).data
    expect(scope.count).toBe(1)
    expect((await call('/batch/archive', scope, 'admin', 'private')).status).toBe(409)
    expect((await call('/batch/archive', scope, 'a', 'business')).status).toBe(409)
    expect((await apply('export', [card], {}, 'admin', 'private')).status).toBe(403)
    expect((await call('/batch/archive', scope, 'a', 'private')).status).toBe(200)
    expect(await get('?view=archived', 'a', 'private')).toHaveLength(1)
  })
  it('updates labels in both stores without resurrecting archived tags', async () => {
    await call('/create', { name: 'Standalone' })
    expect(
      (await apply('add', await get(), { labels: ['Queens', 'queens', 'Seller'] })).status,
    ).toBe(200)
    expect(await get('?q=queens')).toHaveLength(2)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS n FROM crm_contact_tags').get()?.n).toBe(2)
    expect((await apply('remove', await get(), { labels: ['QUEENS'] })).status).toBe(200)
    expect(await get('?q=Queens')).toHaveLength(0)
    store.sqlite.exec("UPDATE crm_tags SET is_archived=1 WHERE normalized_name='queens'")
    expect((await apply('add', await get(), { labels: ['Queens'] })).status).toBe(409)
    expect((await get()).every((c: any) => c.tags === '["Seller"]')).toBe(true)
  })
  it('creates scoped postal lists and respects restrictions on later export and printing', async () => {
    await call('/create', {
      name: 'Mail',
      address: '1 Test Road',
      email: 'a@example.test',
      phone: '2125550101',
      blocked: ['sms', 'email'],
    })
    await call('/create', { name: 'Skip', address: '2 Test Road', blocked: ['mail'] })
    const rows = await get()
    const result = await apply('list', rows, { name: 'Route 1' })
    expect(result.data.eligible).toBe(1)
    const path = '?list=' + result.data.listId
    expect(await get(path)).toHaveLength(1)
    expect(await get(path, 'a')).toHaveLength(0)
    expect((await call('/lists', undefined, 'admin')).data[0].name).toBe('Route 1')
    expect((await apply('print', rows)).data.rows).toHaveLength(1)
    const csv = await apply('export', rows)
    expect(csv.data.rows.find((r: any) => r.name === 'Mail')).toMatchObject({
      phone: '',
      email: '',
    })
    expect(csv.data.rows.find((r: any) => r.name === 'Skip').address).toBe('')
    expect(store.sqlite.prepare('SELECT count(*) n FROM directory_exports').get()?.n).toBe(2)
    expect((await apply('export', rows, {}, 'a')).status).toBe(403)
    store.sqlite.exec(`UPDATE directory_cards SET blocked='["mail"]' WHERE name='Mail'`)
    expect(await get(path)).toHaveLength(0)
  })
  it('merges with explicit survivor, retains opt-outs, history and the recoverable duplicate', async () => {
    const {
      data: { id },
    } = await call('/create', {
      name: 'Duplicate',
      phone: '2125550111',
      blocked: ['sms'],
      tags: ['Lead'],
    })
    const pair = await get()
    expect((await apply('merge', pair, { keep: id })).status).toBe(400)
    expect((await apply('merge', pair, { keep: 'crm' })).status).toBe(200)
    const keeper = (await get())[0]
    expect(keeper).toMatchObject({
      id: 'crm',
      phone: '2125550111',
      blocked: '["sms"]',
      tags: '["Lead"]',
    })
    expect(
      store.sqlite.prepare('SELECT directory_blocked FROM contacts').get()?.directory_blocked,
    ).toBe('["sms"]')
    const duplicates = await get('?view=trash')
    expect(duplicates[0]).toMatchObject({ id, merged_into: 'crm' })
    expect((await apply('purge', duplicates, { confirm: 'DELETE' })).status).toBe(400)
    expect((await apply('recover', duplicates)).status).toBe(200)
    expect(await get()).toHaveLength(2)
    expect((await call('/history?id=' + id)).data.map((r: any) => r.action)).toContain(
      'Merged into',
    )
  })
  it('permits only typed, management-authorized permanent deletion of unlinked cards in Trash', async () => {
    await call('/create', { name: 'Mistake' })
    const rows = await get('?q=Mistake')
    expect((await apply('purge', rows, { confirm: 'DELETE' })).status).toBe(409)
    await apply('trash', rows)
    const deleted = await get('?view=trash')
    expect((await apply('purge', deleted)).status).toBe(400)
    expect((await apply('purge', deleted, { confirm: 'DELETE' }, 'a')).status).toBe(403)
    expect((await apply('purge', deleted, { confirm: 'DELETE' })).status).toBe(200)
    expect(await get('?view=trash')).toHaveLength(0)
    expect(
      store.sqlite
        .prepare("SELECT count(*) n FROM directory_search WHERE directory_search MATCH 'Mistake'")
        .get()?.n,
    ).toBe(0)
    expect(store.sqlite.prepare('SELECT actor_id FROM directory_purges').get()?.actor_id).toBe(
      'admin',
    )
  })
})

describe('address book source filter', () => {
  it('only lists recorded sources for the effective book, person, agent and archive status', async () => {
    store.sqlite
      .exec(`INSERT INTO directory_cards(id,tenant_id,assigned_to,created_by,book,name,source,archived,deleted_at) VALUES
    ('mine','t','a','a','business','One','Google CSV',0,NULL),
    ('mine2','t','a','a','business','Two',' google csv ',0,NULL),
    ('mine3','t','a','a','business','Three','   ',0,NULL),
    ('mine4','t','a','a','business','Four','Referral & Partner',0,NULL),
    ('archive','t','a','a','business','Old','vCard',1,NULL),
    ('trash','t','a','a','business','Gone','Retired',0,'2026-01-01'),
    ('their','t','b','b','business','Other','Walk-in',0,NULL),
    ('private','t','a','a','private','Home','Personal source',0,NULL),
    ('prospect','t','a','a','prospect','Future','Postal',0,NULL),
    ('other','other','x','x','business','External','Outside',0,NULL)`)
    const sources = async (user = 'a', book = 'business', query = '') =>
      (await call('/sources' + query, undefined, user, book)).data.map((value: string) =>
        value.toLowerCase(),
      )
    expect(await sources()).toEqual(['', 'google csv', 'referral & partner'])
    expect(await sources('helper')).toEqual(await sources())
    expect(await sources('admin')).toEqual(['', 'google csv', 'referral & partner', 'walk-in'])
    expect(await sources('admin', 'business', '?agent=b')).toEqual(['walk-in'])
    expect(await sources('a', 'business', '?agent=b')).toEqual(await sources())
    expect(await sources('admin', 'private')).toEqual([])
    expect(await sources('a', 'private')).toEqual(['personal source'])
    expect(await sources('a', 'prospect')).toEqual(['postal'])
    expect(await sources('a', 'business', '?view=archived')).toEqual(['vcard'])
    expect(await sources('a', 'business', '?view=trash')).toEqual(['retired'])
    expect((await call('?source=')).data.cards.map((r: any) => r.id).sort()).toEqual([
      'crm',
      'mine3',
    ])
    expect((await call('?source=google+CSV')).data.cards).toHaveLength(2)
    expect((await call('?source=Referral+%26+Partner')).data.cards[0].id).toBe('mine4')
    expect((await call('?source=Walk-in')).data.cards).toEqual([])
    expect((await call('?source=%25')).data.cards).toEqual([])
    expect((await call('?view=trash&source=retired')).data.cards).toHaveLength(1)
    expect((await call('?view=archived&source=vCard')).data.cards).toHaveLength(1)
  })

  it('uses one filtered set for search, keyset paging and bulk action snapshots', async () => {
    store.sqlite.exec(`WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<48)
    INSERT INTO directory_cards(id,tenant_id,assigned_to,book,name,source)
    SELECT 'row'||x,'t',CASE WHEN x=48 THEN 'b' ELSE 'a' END,'business',
      CASE WHEN x=47 THEN 'Other' ELSE 'Target' END,CASE WHEN x=46 THEN 'vCard' ELSE 'Google CSV' END FROM n`)
    const query = '?q=Target&source=Google+CSV&agent=a'
    const first = (await call(query, undefined, 'admin')).data
    expect(first.more).toBe(true)
    expect(first.cards).toHaveLength(40)
    const second = (
      await call(query + '&after=Target&key=' + first.cards[39].id, undefined, 'admin')
    ).data
    expect(second.cards).toHaveLength(5)
    const scope = (await call('/selection' + query, {}, 'admin')).data
    expect(scope.count).toBe(45)
    const { cursor } = (await call('/batch/archive', scope, 'admin')).data
    expect((await call('/batch/archive', { ...scope, cursor }, 'admin')).data.processed).toBe(5)
    const remaining = (await call('', undefined, 'admin')).data.cards.map((r: any) => r.id).sort()
    expect(remaining).toEqual(['crm', 'row46', 'row47', 'row48'])
  })
})

describe('address book totals and mass editing', () => {
  it('returns filtered total on list reads and scoped book counts from /counts', async () => {
    store.sqlite.exec(`INSERT INTO directory_cards(id,tenant_id,assigned_to,created_by,book,name,source,archived) VALUES
      ('b1','t','a','a','business','Alpha','Open House',0),
      ('b2','t','b','b','business','Beta','Referral',0),
      ('b_arch','t','a','a','business','Old','Referral',1),
      ('p1','t','a','a','prospect','Prospect One','Farming',0),
      ('priv1','t','a','a','private','Mom','Personal',0),
      ('priv2','t','b','b','private','Dad','Personal',0)`)

    // Salesperson a sees crm + b1 in business (2), p1 in prospect (1), priv1 in private (1)
    expect((await call('/counts', undefined, 'a')).data).toEqual({
      business: 2,
      prospect: 1,
      private: 1,
      total: 4,
    })

    // Broker sees all business (3) + prospect (1) + own private (0)
    expect((await call('/counts', undefined, 'admin')).data).toEqual({
      business: 3,
      prospect: 1,
      private: 0,
      total: 4,
    })

    // Assistant cannot see private contacts (0)
    expect((await call('/counts', undefined, 'helper')).data).toEqual({
      business: 2,
      prospect: 1,
      private: 0,
      total: 3,
    })

    // Filtered list returns exact matching total alongside page rows
    const filtered = (await call('?source=Open+House', undefined, 'admin')).data
    expect(filtered.total).toBe(1)
    expect(filtered.cards).toHaveLength(1)
  })

  it('supports bulk edit fields across selected cards and syncs CRM-linked records', async () => {
    const {
      data: { id: plainId },
    } = await call('/create', { name: 'Plain Contact', source: 'Google CSV' }, 'a', 'business')
    const crmCard = (await call('?q=Legacy', undefined, 'a')).data.cards[0]
    const plainCard = (await call('?q=Plain', undefined, 'a')).data.cards[0]

    // Non-manager cannot remove restrictions
    expect(
      (
        await call(
          '/batch/edit',
          {
            records: [{ id: plainId, revision: plainCard.revision }],
            removeBlocked: ['mail'],
          },
          'a',
        )
      ).status,
    ).toBe(403)

    // Bulk edit source, organization, household, follow-up, and add DNC restriction
    const res = await call(
      '/batch/edit',
      {
        records: [
          { id: crmCard.id, revision: crmCard.revision },
          { id: plainCard.id, revision: plainCard.revision },
        ],
        source: { mode: 'set', value: '2026 Farming List' },
        organization: { mode: 'set', value: 'Prime Group' },
        household: { mode: 'set', value: 'Smith Family' },
        followUp: { mode: 'set', day: '2027-02-15', action: 'Spring check-in' },
        addBlocked: ['mail'],
      },
      'a',
    )
    expect(res.status).toBe(200)
    expect(res.data.processed).toBe(2)

    const updatedCrm = (await call('?q=Legacy', undefined, 'a')).data.cards[0]
    const updatedPlain = (await call('?q=Plain', undefined, 'a')).data.cards[0]
    expect(updatedCrm).toMatchObject({
      source: '2026 Farming List',
      organization: 'Prime Group',
      household: 'Smith Family',
      follow_up: '2027-02-15',
      next_action: 'Spring check-in',
    })
    expect(JSON.parse(updatedCrm.blocked)).toEqual(['mail'])
    expect(updatedPlain).toMatchObject({
      source: '2026 Farming List',
      organization: 'Prime Group',
      follow_up: '2027-02-15',
    })

    // CRM table itself stays in sync
    const crmRow = store.sqlite
      .prepare('SELECT source, next_follow_up_date, next_action, directory_blocked FROM contacts WHERE id=?')
      .get('crm') as any
    expect(crmRow).toMatchObject({
      source: '2026 Farming List',
      next_follow_up_date: '2027-02-15',
      next_action: 'Spring check-in',
      directory_blocked: '["mail"]',
    })

    // Cannot move CRM-linked contact to Prospecting
    expect(
      (
        await call(
          '/batch/edit',
          {
            records: [{ id: updatedCrm.id, revision: updatedCrm.revision }],
            targetBook: 'prospect',
          },
          'a',
        )
      ).status,
    ).toBe(400)

    // Unlinked contact can move to Prospecting
    expect(
      (
        await call(
          '/batch/edit',
          {
            records: [{ id: updatedPlain.id, revision: updatedPlain.revision }],
            targetBook: 'prospect',
          },
          'a',
        )
      ).status,
    ).toBe(200)
    expect((await call('?q=Plain', undefined, 'a', 'prospect')).data.cards).toHaveLength(1)
  })

  it('bulk promotes unlinked contacts to CRM and skips already-linked CRM contacts', async () => {
    const {
      data: { id: pId },
    } = await call('/create', { name: 'Jane Prospect' }, 'a', 'prospect')
    const prospectCard = (await call('', undefined, 'a', 'prospect')).data.cards[0]

    const promoted = await call(
      '/batch/promote',
      {
        records: [{ id: pId, revision: prospectCard.revision }],
        kind: 'buyer',
        stage: 'lead',
      },
      'a',
      'prospect',
    )
    expect(promoted.status).toBe(200)
    expect(promoted.data).toMatchObject({ processed: 1, promoted: 1, skipped: 0 })

    // Now in business book and linked to CRM; promoting mixed selection skips CRM-linked ones
    const businessCards = (await call('', undefined, 'a', 'business')).data.cards
    const {
      data: { id: uId },
    } = await call('/create', { name: 'Unlinked Biz' }, 'a', 'business')
    const allBiz = (await call('', undefined, 'a', 'business')).data.cards
    const linked = allBiz.find((c: any) => c.id === pId)
    const unlinked = allBiz.find((c: any) => c.id === uId)
    expect(businessCards.length).toBeGreaterThanOrEqual(2)

    const mixed = await call(
      '/batch/promote',
      {
        records: [
          { id: linked.id, revision: linked.revision },
          { id: unlinked.id, revision: unlinked.revision },
        ],
        kind: 'seller',
        stage: 'active_client',
      },
      'a',
      'business',
    )
    expect(mixed.status).toBe(200)
    expect(mixed.data).toMatchObject({ processed: 2, promoted: 1, skipped: 1 })
  })

  it('saves distinct row edits atomically via /batch/inline and enforces CRM name lock', async () => {
    const {
      data: { id: plainId },
    } = await call('/create', { name: 'Typo Name' }, 'a', 'business')
    const cards = (await call('', undefined, 'a', 'business')).data.cards
    const crmCard = cards.find((c: any) => c.id === 'crm')
    const plainCard = cards.find((c: any) => c.id === plainId)

    // Reject renaming CRM-linked card via inline edit
    expect(
      (
        await call(
          '/batch/inline',
          {
            edits: [{ id: crmCard.id, revision: crmCard.revision, name: 'Illegal Rename' }],
          },
          'a',
        )
      ).status,
    ).toBe(400)

    // Save distinct edits on both rows in one atomic batch
    const res = await call(
      '/batch/inline',
      {
        edits: [
          {
            id: plainCard.id,
            revision: plainCard.revision,
            name: 'Fixed Name',
            phone: '(212) 555-0199',
            source: 'Open House',
            organization: 'Acme LLC',
            tags: ['VIP', 'Queens'],
          },
          {
            id: crmCard.id,
            revision: crmCard.revision,
            name: crmCard.name,
            email: 'legacy@example.com',
            source: 'Referral',
            follow_up: '2027-03-01',
            next_action: 'Follow up call',
          },
        ],
      },
      'a',
    )
    expect(res.status).toBe(200)
    expect(res.data.processed).toBe(2)

    const refreshed = (await call('', undefined, 'a', 'business')).data.cards
    expect(refreshed.find((c: any) => c.id === plainId)).toMatchObject({
      name: 'Fixed Name',
      phone: '(212) 555-0199',
      source: 'Open House',
      organization: 'Acme LLC',
    })
    expect(refreshed.find((c: any) => c.id === 'crm')).toMatchObject({
      email: 'legacy@example.com',
      source: 'Referral',
      follow_up: '2027-03-01',
      next_action: 'Follow up call',
    })
  })

  it('filters Address Book and CRM contacts by phone, email, full name, address, organization, labels, restrictions, and CRM link', async () => {
    store.sqlite.exec(`INSERT INTO directory_cards(id,tenant_id,assigned_to,created_by,book,name,phone,email,address,organization,tags,blocked,source) VALUES
      ('full','t','a','a','business','Jane Doe','(212) 555-0101','jane@example.com','123 Main St, NY','Prime Realty','["VIP"]','[]','Referral'),
      ('single','t','a','a','business','Madonna','','madonna@example.com','','','[]','["mail"]',''),
      ('nophone','t','a','a','business','Bob Builder','','','','Build Co','["Buyer"]','["call","sms"]','Open House')`)

    // Address book individual & combined field filters + exact totals + /selection snapshot
    expect((await call('?has_phone=yes', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['full'])
    expect((await call('?has_phone=no', undefined, 'a')).data.total).toBe(3) // crm + single + nophone
    expect((await call('?has_email=yes', undefined, 'a')).data.cards.map((c: any) => c.id).sort()).toEqual(['full', 'single'])
    expect((await call('?has_full_name=no', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['single'])
    expect((await call('?has_full_name=yes&has_phone=yes&has_email=yes', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['full'])
    expect((await call('?has_address=yes', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['full'])
    expect((await call('?has_org=yes', undefined, 'a')).data.cards.map((c: any) => c.id).sort()).toEqual(['full', 'nophone'])
    expect((await call('?has_tags=yes', undefined, 'a')).data.cards.map((c: any) => c.id).sort()).toEqual(['full', 'nophone'])
    expect((await call('?has_tags=no', undefined, 'a')).data.cards.map((c: any) => c.id).sort()).toEqual(['crm', 'single'])
    expect((await call('?restricted=mail', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['single'])
    expect((await call('?restricted=any', undefined, 'a')).data.cards.map((c: any) => c.id).sort()).toEqual(['nophone', 'single'])
    expect((await call('?restricted=none', undefined, 'a')).data.cards.map((c: any) => c.id).sort()).toEqual(['crm', 'full'])
    expect((await call('?crm_link=linked', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['crm'])
    expect((await call('?crm_link=unlinked&has_phone=yes', undefined, 'a')).data.cards.map((c: any) => c.id)).toEqual(['full'])

    // Selection snapshot honors field filters
    const snap = (await call('/selection?has_phone=no&has_email=no', {}, 'a')).data
    expect(snap.count).toBe(2) // crm + nophone

    // Rejects invalid filter values
    expect((await call('?has_phone=maybe', undefined, 'a')).status).toBe(400)
    expect((await call('?restricted=fax', undefined, 'a')).status).toBe(400)

    // CRM /api/contacts field filters + matching total count
    store.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS transactions(id TEXT PRIMARY KEY, tenant_id TEXT, name TEXT, status TEXT, assigned_to TEXT, is_active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS transaction_parties(id TEXT PRIMARY KEY, tenant_id TEXT, transaction_id TEXT, contact_id TEXT, role TEXT);
      CREATE TABLE IF NOT EXISTS transaction_team(transaction_id TEXT, user_id TEXT);
      CREATE TABLE IF NOT EXISTS listing_inquiries(id TEXT PRIMARY KEY, tenant_id TEXT, contact_id TEXT, listing_id TEXT, listing_address TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,phone,email,address,source,directory_blocked) VALUES
        ('c_full','t','a','Alice','Smith','2125550111','alice@example.com','10 Park Ave','Referral','[]'),
        ('c_noname','t','a','Prince','','','prince@example.com','','','["email"]');
    `)

    const crmPhone = (await call('!?has_phone=yes&lifecycle_stage=all', undefined, 'a')).data
    expect(crmPhone.total).toBe(1)
    expect(crmPhone.contacts.map((c: any) => c.id)).toEqual(['c_full'])

    const crmIncompleteName = (await call('!?has_full_name=no&lifecycle_stage=all', undefined, 'a')).data
    expect(crmIncompleteName.total).toBe(1)
    expect(crmIncompleteName.contacts.map((c: any) => c.id)).toEqual(['c_noname'])

    const crmAddress = (await call('!?has_address=yes&has_source=yes&lifecycle_stage=all', undefined, 'a')).data
    expect(crmAddress.total).toBe(1)
    expect(crmAddress.contacts[0].id).toBe('c_full')

    const crmRestricted = (await call('!?restricted=email&lifecycle_stage=all', undefined, 'a')).data
    expect(crmRestricted.total).toBe(1)
    expect(crmRestricted.contacts[0].id).toBe('c_noname')

    expect((await call('!?has_email=invalid&lifecycle_stage=all', undefined, 'a')).status).toBe(400)
  })
})
