import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sqliteD1 } from '../../transactions/__tests__/helpers/sqlite'
import worker from '../index'
import { readFileSync } from 'node:fs'
import { crmOrganization, parseTagNames } from '../tags'

let store: ReturnType<typeof sqliteD1>
beforeEach(() => {
  store = sqliteD1()
  store.sqlite.exec('CREATE TABLE directory_exports(tenant_id TEXT,actor_id TEXT,purpose TEXT,record_ids TEXT)')
  store.sqlite.exec(`
    CREATE TABLE contacts(id TEXT PRIMARY KEY, directory_created_by TEXT, tenant_id TEXT, assigned_to TEXT, first_name TEXT, last_name TEXT,
      email TEXT, phone TEXT, address TEXT, type TEXT DEFAULT 'buyer', status TEXT DEFAULT 'prospect', source TEXT,
      lifecycle_stage TEXT DEFAULT 'lead', qualification_status TEXT DEFAULT 'unqualified', lead_stage TEXT,
      tags TEXT, notes TEXT, is_active INTEGER DEFAULT 1, is_archived INTEGER DEFAULT 0,
      budget_max REAL, next_follow_up_date TEXT, next_action TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE transactions(id TEXT PRIMARY KEY, tenant_id TEXT, assigned_to TEXT, name TEXT, status TEXT, type TEXT DEFAULT 'sale', price REAL, target_close_date TEXT, is_active INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE transaction_parties(id TEXT, tenant_id TEXT, transaction_id TEXT, contact_id TEXT, role TEXT, is_primary INTEGER DEFAULT 0);
    CREATE TABLE transaction_team(transaction_id TEXT, user_id TEXT);
    CREATE TABLE users(id TEXT, tenant_id TEXT, name TEXT, role TEXT, is_active INTEGER DEFAULT 1);
    CREATE TABLE contact_activities(id TEXT PRIMARY KEY, tenant_id TEXT, contact_id TEXT, user_id TEXT, type TEXT, title TEXT, body TEXT, occurred_at TEXT);
    CREATE TABLE contact_source_links(id TEXT, tenant_id TEXT, contact_id TEXT, source_type TEXT, consent_status TEXT, consent_captured_at TEXT, created_at TEXT);
    CREATE TABLE listing_inquiries(id TEXT PRIMARY KEY,tenant_id TEXT,contact_id TEXT,listing_id TEXT,listing_address TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO listing_inquiries(id,tenant_id,contact_id,listing_id,listing_address) VALUES('inquiry-link','tenant','inquiry','listing1','123 Main Street #4B'),('foreign-link','foreign','inquiry','private-listing','Other tenant property');
    INSERT INTO users VALUES('agent','tenant','Alex Agent','salesperson',1),('other','tenant','Other Agent','salesperson',1);
    INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,source,lifecycle_stage,next_follow_up_date,next_action) VALUES
      ('lead','tenant','agent','Real','Prospect','Referral','lead','2026-10-27','Call prospect'),
      ('outline','tenant','agent','Deal','Person','deal_outline','lead','2026-10-28','Check documents'),
      ('linked','tenant','agent','Existing','Person','CSV Import','lead',NULL,NULL),
      ('client','tenant','agent','Active','Client','Referral','active_client',NULL,NULL),
      ('inquiry','tenant','agent','New','Inquiry','listing_inquiry','inquiry','2026-10-28','First response'),
      ('other','tenant','other','Other','Prospect','Referral','lead',NULL,NULL),
      ('foreign','foreign','agent','Foreign','Person','Referral','lead',NULL,NULL);
    INSERT INTO transactions(id,tenant_id,assigned_to,name,status) VALUES
      ('deal','tenant','agent','123 Main Street','under_contract'),
      ('hidden','tenant','other','Private deal','lead'),('foreign','foreign','agent','Foreign deal','lead');
    INSERT INTO transaction_parties(id,tenant_id,transaction_id,contact_id,role) VALUES('p1','tenant','deal','linked','buyer'),('p2','tenant','deal','client','seller'),
      ('p3','tenant','hidden','linked','seller'),('p4','foreign','foreign','lead','buyer');
    INSERT INTO contact_activities VALUES('a','tenant','lead','agent','call','Discovery call',NULL,'2026-10-26T14:00:00Z');
  `)
  for (const column of [
    'source_listing_id TEXT',
    'budget_min REAL',
    'timeline TEXT',
    'financing_readiness TEXT',
    'move_date TEXT',
    'seller_motivation TEXT',
    'representation_status TEXT',
    'urgency TEXT',
    'preferred_contact_method TEXT',
    'language TEXT',
    'created_by_assistant INTEGER DEFAULT 0',
    'updated_by_assistant INTEGER DEFAULT 0',
    'assistant_assignment_id TEXT',
  ])
    store.sqlite.exec('ALTER TABLE contacts ADD COLUMN ' + column)
  store.sqlite.exec(
    'CREATE TABLE contact_audit_log(id TEXT PRIMARY KEY,contact_id TEXT,tenant_id TEXT,user_id TEXT,acted_as_assistant_for TEXT,assistant_assignment_id TEXT,action TEXT,field_changes TEXT,created_at TEXT)'
  )
  store.sqlite.exec(readFileSync('worker/db/migrations/069_crm_tags_and_saved_views.sql', 'utf8'))
  store.sqlite.exec(readFileSync('worker/db/migrations/077_contact_legal_name.sql', 'utf8'))
})
afterEach(() => store.sqlite.close())

it('stores, finds, updates and clears a legal name independently of the contact name', async () => {
  const created = await call('', {
    body: { firstName: 'Liz', lastName: 'Chen', legalName: '  Elizabeth Mei Chen  ' },
  })
  expect(created.status).toBe(201)
  const { data: { contact } } = await created.json()
  expect(contact).toMatchObject({ first_name: 'Liz', last_name: 'Chen', legal_name: 'Elizabeth Mei Chen' })
  const result = await (await call('?q=Elizabeth%20Mei')).json()
  expect(result.data.contacts.map((row: { id: string }) => row.id)).toEqual([contact.id])
  const other = await (await call('?q=Elizabeth%20Mei', { user: 'other' })).json()
  expect(other.data.contacts).toEqual([])

  const path = '/' + contact.id
  const edited = await call(path, { method: 'PUT', body: { firstName: 'Beth' } })
  expect((await edited.json()).data.contact.legal_name).toBe('Elizabeth Mei Chen')
  const invalid = await call(path, { method: 'PUT', body: { legalName: 123 } })
  expect(invalid.status).toBe(400)
  const cleared = await call(path, { method: 'PUT', body: { legalName: '   ' } })
  expect((await cleared.json()).data.contact).toMatchObject({ first_name: 'Beth', legal_name: null })
})

async function call(
  path: string,
  options: {
    role?: string
    user?: string
    body?: object
    method?: string
    assistant?: boolean
    transactions?: boolean
  } = {}
) {
  return worker.fetch(
    new Request(`https://crm.internal/api/contacts${path}`, {
      method: options.method ?? (options.body ? 'POST' : 'GET'),
      headers: {
        'X-User-Id': options.user || 'agent',
        'X-Tenant-Id': 'tenant',
        'X-User-Role': options.role || 'salesperson',
        ...(options.assistant
          ? {
              'X-Internal-Principal-Id': 'agent',
              'X-Internal-Assignment-Id': 'assignment',
              'X-Internal-Can-Contacts': '1',
              'X-Internal-Can-Transactions': options.transactions ? '1' : '0',
            }
          : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    }),
    { DB: store.db }
  )
}

const ctx = {
  tenantId: 'tenant',
  userId: 'agent',
  role: 'salesperson',
  isAssistant: false,
  principalId: null,
  assignmentId: null,
}
async function organize(
  path: string,
  body?: object,
  role = 'salesperson',
  method = body ? 'POST' : 'GET',
  user = 'agent'
) {
  const response = await crmOrganization(
    new Request('https://crm.internal/api/contacts' + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    store.db,
    { ...ctx, role, userId: user }
  )
  return response!
}
function tag(id: string, names: string[]) {
  store.sqlite.prepare('UPDATE contacts SET tags=? WHERE id=?').run(JSON.stringify(names), id)
}
function tagId(name: string) {
  return store.sqlite.prepare('SELECT id FROM crm_tags WHERE name=?').get(name)!.id as string
}

describe('CRM tags and personal saved views', () => {
  it('preserves legacy JSON and indexes existing valid tags without merging tenants', () => {
    const legacy = sqliteD1()
    legacy.sqlite.exec(`CREATE TABLE contacts(id TEXT PRIMARY KEY,tenant_id TEXT,tags TEXT);
      INSERT INTO contacts VALUES('one','t1','["Brooklyn"," brooklyn ","  First  time buyer  "]'),('two','t2','["Brooklyn"]'),('bad','t1','broken');`)
    legacy.sqlite.exec(
      readFileSync('worker/db/migrations/069_crm_tags_and_saved_views.sql', 'utf8')
    )
    expect(legacy.sqlite.prepare('SELECT COUNT(*) AS n FROM crm_tags').get()?.n).toBe(3)
    expect(legacy.sqlite.prepare('SELECT COUNT(*) AS n FROM crm_contact_tags').get()?.n).toBe(3)
    expect(legacy.sqlite.prepare("SELECT tags FROM contacts WHERE id='bad'").get()?.tags).toBe(
      'broken'
    )
    legacy.sqlite.close()
  })
  it('creates a contact with indexed tags and validates archived and malformed tag input',async()=>{
    const create=(tags:unknown)=>worker.fetch(new Request('https://crm.internal/api/contacts',{method:'POST',headers:{'X-User-Id':'agent','X-Tenant-Id':'tenant','X-User-Role':'salesperson'},body:JSON.stringify({firstName:'New',lastName:'Person',tags})}),{DB:store.db})
    const created=await create([' City ','city','Campaign'])
    expect(created.status).toBe(201)
    const id=(await created.json()).data.contact.id
    expect(store.sqlite.prepare('SELECT COUNT(*) n FROM crm_contact_tags WHERE contact_id=?').get(id)?.n).toBe(2)
    expect((await create('City')).status).toBe(400)
    store.sqlite.prepare('UPDATE crm_tags SET is_archived=1 WHERE id=?').run(tagId('Campaign'))
    expect((await create(['Campaign'])).status).toBe(400)
  })
  it('normalizes names and validates limits without changing contact lifecycle', async () => {
    expect(parseTagNames([' Brooklyn ', 'brooklyn', 'First   time buyer'])).toEqual([
      'brooklyn',
      'First time buyer',
    ])
    for (const invalid of ['text', [null], [''], ['x'.repeat(61)], Array(31).fill('x')])
      expect(parseTagNames(invalid)).toBeNull()
    tag('lead', ['Brooklyn', 'Campaign'])
    tag('outline', ['brooklyn'])
    expect(store.sqlite.prepare('SELECT COUNT(*) AS n FROM crm_tags').get()?.n).toBe(2)
    expect(
      store.sqlite.prepare("SELECT lifecycle_stage FROM contacts WHERE id='outline'").get()
        ?.lifecycle_stage
    ).toBe('lead')
  })
  it('filters any/all/untagged before pagination and uses identical export and total filters', async () => {
    tag('lead', ['Brooklyn', 'Campaign'])
    tag('outline', ['Brooklyn'])
    tag('inquiry', ['Campaign'])
    const a = tagId('Brooklyn'),
      b = tagId('Campaign')
    const any = await (
      await call(`?lifecycle_stage=all&tags=${a},${b}&tag_mode=any&limit=1`)
    ).json()
    expect(any.data.total).toBe(3)
    expect(any.data.contacts).toHaveLength(1)
    const all = await (await call(`?lifecycle_stage=all&tags=${a},${b}&tag_mode=all`)).json()
    expect(all.data.contacts.map((c: { id: string }) => c.id)).toEqual(['lead'])
    const none = await (await call('?lifecycle_stage=all&tag_mode=none')).json()
    expect(none.data.total).toBe(2)
    const leads = await (await call(`?lifecycle_stage=leads&tags=${a}`)).json()
    expect(leads.data.total).toBe(1)
    const stats = await (await call(`/stats?tags=${a},${b}&tag_mode=all&client_date=2026-10-28`)).json()
    expect(stats.data).toMatchObject({total:1,overdue:1,needsFollowUp:0})
    const exported = await (
      await call('/bulk/export', {
        role: 'broker', body: { assigned_to:'agent', lifecycle_stage: 'all', tags: `${a},${b}`, tag_mode: 'all' },
      })
    ).json()
    expect(exported.data.count).toBe(1)
    expect(exported.data.csv).toContain('Real,Prospect')
    const search = await (await call('?lifecycle_stage=all&q=Campaign')).json()
    expect(search.data.total).toBe(2)
    expect((await call('?tags=invalid')).status).toBe(400)
  })
  it('limits tag names and counts to visible contacts, including delegated access', async () => {
    tag('lead', ['Visible'])
    tag('other', ['Other private'])
    tag('foreign', ['Foreign private'])
    const own = await (await organize('/tags')).json()
    expect(own.data.tags.map((t: { name: string }) => t.name)).toEqual(['Visible'])
    expect(own.data.tags[0].contact_count).toBe(1)
    const broker = await (await organize('/tags', undefined, 'broker')).json()
    expect(broker.data.tags.map((t: { name: string }) => t.name)).toEqual([
      'Other private',
      'Visible',
    ])
    const assistant = await crmOrganization(
      new Request('https://crm.internal/api/contacts/tags'),
      store.db,
      {
        ...ctx,
        userId: 'assistant',
        role: 'assistant',
        isAssistant: true,
        principalId: 'agent',
        assignmentId: 'assignment',
      }
    )
    expect((await assistant!.json()).data.tags).toEqual(own.data.tags)
    expect(
      (await organize('/tags/' + tagId('Visible'), { name: 'Changed' }, 'salesperson', 'PUT'))
        .status
    ).toBe(403)
  })
  it('bulk adds without replacing other tags, removes only selected tags, and rejects inaccessible sets', async () => {
    tag('lead', ['Keep'])
    expect(
      (
        await organize('/bulk/tags', {
          contactIds: ['lead', 'linked'],
          tags: ['Brooklyn'],
          mode: 'add',
        })
      ).status
    ).toBe(200)
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual(expect.arrayContaining(['Keep', 'Brooklyn']))
    await organize('/bulk/tags', {
      contactIds: ['lead'],
      tags: ['Brooklyn'],
      mode: 'remove',
    })
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual(['Keep'])
    expect(
      (
        await organize('/bulk/tags', {
          contactIds: ['lead', 'other'],
          tags: ['Denied'],
          mode: 'add',
        })
      ).status
    ).toBe(404)
    expect(
      store.sqlite.prepare("SELECT COUNT(*) n FROM crm_tags WHERE name='Denied'").get()?.n
    ).toBe(0)
    expect(
      (
        await organize(
          '/bulk/tags',
          { contactIds: ['foreign'], tags: ['Denied'], mode: 'add' },
          'broker'
        )
      ).status
    ).toBe(404)
  })
  it('renames and merges without losing assignments and updates saved-view tag references', async () => {
    tag('lead', ['Brooklyn', 'Campaign'])
    tag('linked', ['Brooklyn'])
    const id = tagId('Brooklyn'),
      target = tagId('Campaign')
    expect(
      (await organize('/tags/' + id, { name: 'Brooklyn North' }, 'broker', 'PUT')).status
    ).toBe(200)
    expect(tagId('Brooklyn North')).toBe(id)
    const view = await (
      await organize('/views', {
        name: 'Buyers',
        filters: {
          area: 'contacts',
          view: 'leads',
          tags: id + ',' + target,
          tag_mode: 'all',
        },
      })
    ).json()
    expect((await organize('/tags/' + id, { mergeInto: target }, 'broker', 'PUT')).status).toBe(200)
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual(['Campaign'])
    expect(
      store.sqlite.prepare('SELECT COUNT(*) n FROM crm_contact_tags WHERE tag_id=?').get(target)?.n
    ).toBe(2)
    const views = await (await organize('/views')).json()
    expect(views.data.find((v: { id: string }) => v.id === view.data.id).filters.tags).toBe(target)
    expect((await organize('/tags/' + target, { isArchived: true }, 'broker', 'PUT')).status).toBe(
      200
    )
    expect((await (await organize('/tags')).json()).data.tags).toEqual([])
    expect((await (await call(`?lifecycle_stage=all&tags=${target}`)).json()).data.total).toBe(2)
    expect(
      (
        await organize('/bulk/tags', {
          contactIds: ['lead'],
          tags: ['Campaign'],
          mode: 'add',
        })
      ).status
    ).toBe(400)
  })
  it('normalizes legacy inner whitespace for merge and bulk removal and rejects stale direct edits', async () => {
    tag('lead', ['Hot  Buyer', 'Keep'])
    tag('linked', ['Target'])
    const old = tagId('Hot Buyer'),
      target = tagId('Target')
    expect((await organize('/tags/' + old, { mergeInto: target }, 'broker', 'PUT')).status).toBe(
      200
    )
    expect(store.sqlite.prepare('SELECT id FROM crm_tags WHERE id=?').get(old)).toBeUndefined()
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual(expect.arrayContaining(['Target', 'Keep']))
    tag('lead', ['Hot  Buyer', 'Keep'])
    await organize('/bulk/tags', {
      contactIds: ['lead'],
      tags: ['Hot Buyer'],
      mode: 'remove',
    })
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual(['Keep'])
    expect(
      (await organize('/lead/tags', { tags: ['Replaced'], expectedTags: [] }, 'salesperson', 'PUT'))
        .status
    ).toBe(409)
    expect(
      (
        await organize(
          '/lead/tags',
          { tags: ['Updated'], expectedTags: ['Keep'] },
          'salesperson',
          'PUT'
        )
      ).status
    ).toBe(200)
    expect(
      (await organize('/other/tags', { tags: [], expectedTags: [] }, 'salesperson', 'PUT')).status
    ).toBe(404)
  })
  it('preserves concurrent tags when editing other fields and rejects stale edited tags', async () => {
    tag('lead', ['Original', 'Concurrent'])
    const update = (body: object) =>
      worker.fetch(
        new Request('https://crm.internal/api/contacts/lead', {
          method: 'PUT',
          headers: {
            'X-User-Id': 'agent',
            'X-Tenant-Id': 'tenant',
            'X-User-Role': 'salesperson',
          },
          body: JSON.stringify(body),
        }),
        { DB: store.db }
      )
    expect((await update({ phone: '123' })).status).toBe(200)
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual(['Original', 'Concurrent'])
    expect(
      (
        await update({
          phone: '456',
          tags: ['Original', 'New'],
          expectedTags: ['Original'],
        })
      ).status
    ).toBe(409)
    expect(store.sqlite.prepare("SELECT phone FROM contacts WHERE id='lead'").get()?.phone).toBe(
      '123'
    )
  })
  it('audits delegated tagging atomically and rolls back when audit recording fails', async () => {
    const delegated = {
      ...ctx,
      role: 'assistant',
      userId: 'assistant',
      isAssistant: true,
      principalId: 'agent',
      assignmentId: 'assignment',
    }
    const update = () =>
      crmOrganization(
        new Request('https://crm.internal/api/contacts/bulk/tags', {
          method: 'POST',
          body: JSON.stringify({
            contactIds: ['lead'],
            tags: ['Delegated'],
            mode: 'add',
          }),
        }),
        store.db,
        delegated
      )
    expect((await update())!.status).toBe(200)
    expect(
      store.sqlite.prepare('SELECT user_id,acted_as_assistant_for FROM contact_audit_log').get()
    ).toMatchObject({ user_id: 'assistant', acted_as_assistant_for: 'agent' })
    tag('lead', [])
    store.sqlite.exec(
      "CREATE TRIGGER fail_tag_audit BEFORE INSERT ON contact_audit_log BEGIN SELECT RAISE(ABORT,'Audit unavailable'); END"
    )
    await expect(update()).rejects.toThrow('Audit unavailable')
    expect(
      JSON.parse(
        store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string
      )
    ).toEqual([])
  })
  it('rejects a stale merge source or archived target without changing assignments or saved filters',async()=>{
    tag('lead',['Source']);tag('linked',['Target'])
    const source=tagId('Source'),target=tagId('Target')
    await organize('/views',{name:'Source view',filters:{area:'contacts',tags:source}})
    const original=store.db.batch.bind(store.db)
    const spy=vi.spyOn(store.db,'batch').mockImplementationOnce(async statements=>{
      store.sqlite.prepare('UPDATE crm_tags SET name=?,normalized_name=? WHERE id=?').run('Changed source','changed source',source)
      store.sqlite.prepare('UPDATE contacts SET tags=? WHERE id=?').run('["Changed source"]','lead')
      return original(statements)
    })
    expect((await organize('/tags/'+source,{mergeInto:target},'broker','PUT')).status).toBe(409)
    expect(store.sqlite.prepare('SELECT tag_id FROM crm_contact_tags WHERE contact_id=?').get('lead')?.tag_id).toBe(source)
    spy.mockRestore()
    vi.spyOn(store.db,'batch').mockImplementationOnce(async statements=>{store.sqlite.prepare('UPDATE crm_tags SET is_archived=1 WHERE id=?').run(target);return original(statements)})
    expect((await organize('/tags/'+source,{mergeInto:target},'broker','PUT')).status).toBe(409)
    expect((await(await organize('/views')).json()).data[0].filters.tags).toBe(source)
    expect(store.sqlite.prepare('SELECT tag_id FROM crm_contact_tags WHERE contact_id=?').get('lead')?.tag_id).toBe(source)
  })
  it('rejects an archive that races with bulk tagging and enforces the per-contact limit',async()=>{
    tag('lead',['Existing']);tag('linked',['Active'])
    const id=tagId('Active'),original=store.db.batch.bind(store.db)
    vi.spyOn(store.db,'batch').mockImplementationOnce(async statements=>{store.sqlite.prepare('UPDATE crm_tags SET is_archived=1 WHERE id=?').run(id);return original(statements)})
    expect((await organize('/bulk/tags',{contactIds:['lead'],tags:['Active'],mode:'add'})).status).toBe(409)
    expect(JSON.parse(store.sqlite.prepare("SELECT tags FROM contacts WHERE id='lead'").get()!.tags as string)).toEqual(['Existing'])
    tag('lead',Array.from({length:30},(_,i)=>'Tag '+i))
    expect((await organize('/bulk/tags',{contactIds:['lead'],tags:['New'],mode:'add'})).status).toBe(400)
  })
  it('keeps saved views private and reusable across sessions, with rename and deletion', async () => {
    const created = await (
      await organize('/views', {
        name: 'My leads',
        filters: {
          area: 'contacts',
          view: 'leads',
          q: 'Alex',
          show_tags: '1',
          page: '9',
          ignored: 'x',
        },
      })
    ).json()
    const id = created.data.id
    const own = await (await organize('/views')).json()
    expect(own.data[0].filters).toEqual({
      area: 'contacts',
      view: 'leads',
      q: 'Alex',
      show_tags: '1',
    })
    expect(
      (await (await organize('/views', undefined, 'broker', 'GET', 'other')).json()).data
    ).toEqual([])
    expect(
      (await organize('/views/' + id, { name: 'Stolen', filters: {} }, 'broker', 'PUT', 'other'))
        .status
    ).toBe(404)
    expect(
      (
        await organize(
          '/views/' + id,
          { name: 'Renamed', filters: { area: 'contacts', view: 'all' } },
          'salesperson',
          'PUT'
        )
      ).status
    ).toBe(200)
    expect(
      (await organize('/views/' + id, undefined, 'salesperson', 'DELETE', 'other')).status
    ).toBe(404)
    expect((await organize('/views/' + id, undefined, 'salesperson', 'DELETE')).status).toBe(200)
    expect((await organize('/views', { name: 'Bad', filters: { area: 'showings' } })).status).toBe(
      400
    )
  })
})
