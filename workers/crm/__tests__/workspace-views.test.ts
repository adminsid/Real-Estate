import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sqliteD1 } from '../../transactions/__tests__/helpers/sqlite'
import worker from '../index'
import { readFileSync } from 'node:fs'

let store: ReturnType<typeof sqliteD1>
beforeEach(() => {
  store = sqliteD1()
  store.sqlite.exec('CREATE TABLE directory_exports(tenant_id TEXT,actor_id TEXT,purpose TEXT,record_ids TEXT)')
  store.sqlite.exec(`
    CREATE TABLE contacts(id TEXT PRIMARY KEY, tenant_id TEXT, assigned_to TEXT, first_name TEXT, last_name TEXT,
      email TEXT, phone TEXT, directory_blocked TEXT, address TEXT, type TEXT DEFAULT 'buyer', status TEXT DEFAULT 'prospect', source TEXT,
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
  store.sqlite.exec(readFileSync('worker/db/migrations/077_contact_legal_name.sql', 'utf8'))
})
afterEach(() => store.sqlite.close())

async function call(path: string, options: { role?: string; user?: string; body?: object; assistant?: boolean; transactions?: boolean } = {}) {
  return worker.fetch(new Request(`https://crm.internal/api/contacts${path}`, {
    method: options.body ? 'POST' : 'GET',
    headers: { 'X-User-Id': options.user || 'agent', 'X-Tenant-Id': 'tenant', 'X-User-Role': options.role || 'salesperson',
      ...(options.assistant ? { 'X-Internal-Principal-Id': 'agent', 'X-Internal-Assignment-Id': 'assignment', 'X-Internal-Can-Contacts': '1', 'X-Internal-Can-Transactions': options.transactions ? '1' : '0' } : {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  }), { DB: store.db })
}

describe('CRM workspace organization', () => {
  it('includes only tenant-scoped inquiry property links in compact lists and contact overviews',async()=>{
    const list=await(await call('?lifecycle_stage=inquiries&compact=1')).json()
    expect(list.data.contacts[0].listing_inquiries).toEqual([expect.objectContaining({listing_id:'listing1',listing_address:'123 Main Street #4B'})])
    const overview=await(await call('/inquiry?section=overview')).json()
    expect(overview.data.contact.listing_inquiries).toEqual([expect.objectContaining({listing_id:'listing1',listing_address:'123 Main Street #4B'})])
    expect((await call('/inquiry?section=overview',{user:'other'})).status).toBe(404)
  })
  it('computes the dashboard counts with a single scoped database read',async()=>{
    const prepare=vi.spyOn(store.db,'prepare')
    const stats=await(await call('/stats?client_date=2026-10-28')).json()
    expect(stats.data).toMatchObject({total:5,leads:1,dealContacts:3,inquiries:1,overdue:1,needsFollowUp:2})
    expect(prepare).toHaveBeenCalledTimes(1)
  })
  it('loads only the requested profile section while preserving the canonical contact facts',async()=>{
    const overview=await(await call('/lead?section=overview')).json()
    expect(overview.data.contact).toMatchObject({id:'lead',source:'Referral',last_contacted_at:'2026-10-26T14:00:00Z'})
    expect(overview.data.activities).toHaveLength(1)
    expect(overview.data.transactions).toEqual([])
    expect(overview.data.consentEvidence).toEqual([])
    const related=await(await call('/linked?section=related')).json()
    expect(related.data.activities).toEqual([])
    expect(related.data.transactions.map((deal:{id:string})=>deal.id)).toEqual(['deal'])
  })
  it('separates old outline contacts and linked prospects while preserving real prospect history', async () => {
    const leads = await (await call('?lifecycle_stage=leads')).json()
    expect(leads.data.total).toBe(1)
    expect(leads.data.contacts.map((contact: { id: string }) => contact.id)).toEqual(['lead'])
    expect(leads.data.contacts[0].last_contacted_at).toBe('2026-10-26T14:00:00Z')
    const deals = await (await call('?lifecycle_stage=deal_contacts')).json()
    expect(deals.data.total).toBe(3)
    expect(deals.data.contacts.find((contact: { id: string }) => contact.id === 'linked').linked_deals).toEqual([
      expect.objectContaining({ id: 'deal', name: '123 Main Street', party_role: 'buyer' }),
    ])
    expect(store.sqlite.prepare("SELECT source,lifecycle_stage FROM contacts WHERE id='linked'").get()).toMatchObject({source:'CSV Import',lifecycle_stage:'lead'})
  })

  it('keeps list totals, view counts, pagination, and exports consistent', async () => {
    const stats = await (await call('/stats?client_date=2026-10-28')).json()
    expect(stats.data).toMatchObject({total:5,leads:1,dealContacts:3,activeClients:1,inquiries:1,overdue:1,needsFollowUp:2})
    const page = await (await call('?lifecycle_stage=deal_contacts&limit=1&page=2')).json()
    expect(page.data.total).toBe(3)
    expect(page.data.contacts).toHaveLength(1)
    const exported = await (await call('/bulk/export',{role:'broker',body:{assigned_to:'agent',lifecycle_stage:'leads'}})).json()
    expect(exported.data.count).toBe(1)
    expect(exported.data.csv).toContain('Real,Prospect')
    expect(exported.data.csv).not.toContain('Deal,Person')
  })

  it('uses the client date for Today and applies follow-up filters before pagination', async () => {
    const due = await (await call('?lifecycle_stage=today&client_date=2026-10-28&limit=1')).json()
    expect(due.data.total).toBe(3)
    expect(due.data.contacts[0].id).toBe('lead')
    const overdue = await (await call('?lifecycle_stage=all&action=overdue&client_date=2026-10-28')).json()
    expect(overdue.data.total).toBe(1)
    const missing = await (await call('?lifecycle_stage=all&action=no_next_action')).json()
    expect(missing.data.total).toBe(2)
  })

  it('honors broker ownership filters and assistant contact-only scope', async () => {
    const stats = await (await call('/stats?assigned_to=other',{role:'broker'})).json()
    expect(stats.data).toMatchObject({total:1,leads:1,dealContacts:0})
    const assistant = await (await call('?lifecycle_stage=deal_contacts',{role:'assistant',user:'assistant',assistant:true})).json()
    expect(assistant.data.total).toBe(3)
    for (const contact of assistant.data.contacts) expect(contact.linked_deals).toEqual([])
    const salesperson = await (await call('?lifecycle_stage=all&assigned_to=other')).json()
    expect(salesperson.data.total).toBe(5)
    expect(salesperson.data.contacts.map((contact: { id: string }) => contact.id)).not.toContain('other')
  })

  it('does not expose a team-only deal to an assistant whose principal does not own it', async () => {
    store.sqlite.exec("INSERT INTO transaction_team VALUES('hidden','agent')")
    const response = await (await call('?lifecycle_stage=deal_contacts',{role:'assistant',user:'assistant',assistant:true,transactions:true})).json()
    const linked = response.data.contacts.find((contact: { id: string }) => contact.id === 'linked')
    expect(linked.linked_deals.map((deal: { id: string }) => deal.id)).toEqual(['deal'])
  })

  it('keeps last contact accurate after many later notes and filters by logged communication', async () => {
    for (let i=0;i<25;i++) store.sqlite.prepare("INSERT INTO contact_activities(id,tenant_id,contact_id,type,title,occurred_at) VALUES(?,'tenant','lead','note','Note','2026-10-28T14:00:00Z')").run(`note-${i}`)
    const detail = await (await call('/lead')).json()
    expect(detail.data.activities).toHaveLength(20)
    expect(detail.data.contact.last_contacted_at).toBe('2026-10-26T14:00:00Z')
    const list = await (await call('?lifecycle_stage=all&action=uncontacted')).json()
    expect(list.data.contacts.map((contact: { id: string }) => contact.id)).not.toContain('lead')
    expect(list.data.total).toBe(4)
  })
})

describe('follow-up completion', () => {
  it('logs completion and sets the next action atomically without changing qualification', async () => {
    const response = await call('/lead/follow-up',{body:{complete:true,nextFollowUpDate:'2026-11-02',nextAction:'Discuss next steps'}})
    expect(response.status).toBe(200)
    expect(store.sqlite.prepare("SELECT next_action,next_follow_up_date,qualification_status FROM contacts WHERE id='lead'").get()).toMatchObject({next_action:'Discuss next steps',next_follow_up_date:'2026-11-02',qualification_status:'unqualified'})
    expect(store.sqlite.prepare("SELECT COUNT(*) n FROM contact_activities WHERE type='note'").get()?.n).toBe(1)
  })

  it('rolls back the schedule when the completion activity fails', async () => {
    store.sqlite.exec("CREATE TRIGGER fail_activity BEFORE INSERT ON contact_activities BEGIN SELECT RAISE(ABORT,'Activity unavailable'); END")
    await expect(call('/lead/follow-up',{body:{complete:true,nextFollowUpDate:null,nextAction:null}})).rejects.toThrow('Activity unavailable')
    expect(store.sqlite.prepare("SELECT next_action FROM contacts WHERE id='lead'").get()?.next_action).toBe('Call prospect')
  })

  it('reschedules without logging a completed call and rejects invalid or unauthorized updates', async () => {
    expect((await call('/lead/follow-up',{body:{complete:false,nextFollowUpDate:'2026-11-03',nextAction:'Call later'}})).status).toBe(200)
    expect(store.sqlite.prepare('SELECT COUNT(*) n FROM contact_activities').get()?.n).toBe(1)
    for (const date of ['2026-02-30','invalid']) expect((await call('/lead/follow-up',{body:{complete:false,nextFollowUpDate:date,nextAction:'Call'}})).status).toBe(400)
    expect((await call('/other/follow-up',{body:{complete:true}})).status).toBe(404)
    expect((await call('/foreign/follow-up',{body:{complete:true}})).status).toBe(404)
  })

  it('rejects stale completion requests without clearing a newer schedule', async () => {
    const response = await call('/lead/follow-up',{body:{complete:true,expectedDate:'2026-10-20',expectedAction:'Old action'}})
    expect(response.status).toBe(409)
    expect(store.sqlite.prepare("SELECT next_action FROM contacts WHERE id='lead'").get()?.next_action).toBe('Call prospect')
    expect(store.sqlite.prepare('SELECT COUNT(*) n FROM contact_activities').get()?.n).toBe(1)
  })

  it('does not log completion when a concurrent contact change prevents the guarded update', async () => {
    store.sqlite.exec("CREATE TRIGGER changed_owner BEFORE UPDATE OF next_follow_up_date ON contacts WHEN OLD.id='lead' BEGIN UPDATE contacts SET assigned_to='other',next_action='Changed plan' WHERE id=OLD.id; SELECT RAISE(IGNORE); END")
    expect((await call('/lead/follow-up',{body:{complete:true}})).status).toBe(409)
    expect(store.sqlite.prepare("SELECT next_action FROM contacts WHERE id='lead'").get()?.next_action).toBe('Changed plan')
    expect(store.sqlite.prepare('SELECT COUNT(*) n FROM contact_activities').get()?.n).toBe(1)
  })
})
