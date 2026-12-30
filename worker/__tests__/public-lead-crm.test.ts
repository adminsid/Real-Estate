import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import gateway, { type Env } from '../index'
import crm from '../../workers/crm/index'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import { handleListingInquiries } from '../lib/listing-inquiries'
import { handleLeadEmailRouting } from '../lib/lead-email'
import { processIntake, type Intake } from '../lib/lead-intake'

const origin = 'https://workspace.primeamericany.com'
const tenantId = 'tenant_primeamerica'
const agentId = 'agent-inquiry-test'
const listing = {
  id: 'listing-inquiry-test', name: '123 Main Street', tenantId, createdBy: agentId,
  data: { listAgentUserId: agentId },
}
const form = {
  listingId: listing.id, inquiryId: 'inquiry-test', first_name: 'Jamie', last_name: 'Buyer',
  email: 'jamie@example.com', phone: '(212) 555-1234', notes: 'Please contact me about the property.',
  marketingConsent: false,
}
let store: ReturnType<typeof sqliteD1>
let background: Promise<unknown>[]
let env: Env
let crmFetch: ReturnType<typeof vi.fn>

beforeEach(() => {
  store = sqliteD1()
  for (const file of readdirSync('worker/db/migrations').filter(file => file.endsWith('.sql')).sort()) {
    store.sqlite.exec(readFileSync(`worker/db/migrations/${file}`, 'utf8'))
  }
  store.sqlite.prepare(`INSERT INTO users(id,tenant_id,email,password_hash,name,role) VALUES(?,?,?,?,?,?)`)
    .run(agentId, tenantId, 'agent@example.com', 'unused-test-hash', 'Assigned Agent', 'salesperson')
  store.sqlite.prepare(`INSERT INTO users(id,tenant_id,email,password_hash,name,role) VALUES(?,?,?,?,?,?)`)
    .run('broker-inquiry-test', tenantId, 'broker@example.com', 'unused-test-hash', 'Broker', 'broker')
  background = []
  crmFetch = vi.fn(async (input: string, init?: RequestInit) => crm.fetch(new Request(input, init), { DB: store.db }))
  env = {
    DB: store.db, CRM: { fetch: crmFetch }, INTERNAL_API_SECRET: 'inquiry-integration-secret',
    INVENTORY_WORKER_URL: 'https://inventory.test', APP_BASE_URL: origin, EMAIL: { send: vi.fn(async () => undefined) },
  } as unknown as Env
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(listing)))
})

afterEach(async () => {
  await Promise.allSettled(background)
  vi.unstubAllGlobals()
  store.sqlite.close()
})

async function submit(overrides: Partial<typeof form> & { shareCode?: string; sharedBy?: string } = {}) {
  const response = await gateway.fetch(new Request(`${origin}/api/public/lead`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, ...overrides }),
  }), env, { waitUntil: (promise: Promise<unknown>) => background.push(promise), passThroughOnException() {} } as ExecutionContext)
  await Promise.allSettled(background)
  return response
}

async function crmContacts(userId = agentId) {
  const response = await crm.fetch(new Request('https://crm.internal/api/contacts?lifecycle_stage=inquiries', {
    headers: { 'X-User-Id': userId, 'X-Tenant-Id': tenantId, 'X-User-Role': 'salesperson' },
  }), { DB: store.db })
  expect(response.status).toBe(200)
  return (await response.json() as { data: { contacts: Array<{ id: string; assigned_to: string; email: string; notes: string }> } }).data.contacts
}

describe('public contact form to CRM with production migrations', () => {
  it('delivers the contact, property inquiry, activity, consent, and agent notification', async () => {
    const response = await submit()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true, data: { inquiryId: form.inquiryId } })
    expect(crmFetch).toHaveBeenCalledTimes(1)
    const contacts = await crmContacts()
    expect(contacts).toHaveLength(1)
    expect(contacts[0]).toMatchObject({ assigned_to: agentId, email: form.email, notes: form.notes })
    expect(await crmContacts('another-agent')).toHaveLength(0)
    expect(store.sqlite.prepare('SELECT status,contact_id FROM listing_lead_intakes').get()).toMatchObject({ status: 'delivered', contact_id: contacts[0].id })
    expect(store.sqlite.prepare('SELECT listing_id,consent_status,consent_captured_at FROM contact_source_links').get()).toMatchObject({ listing_id: listing.id, consent_status: 'property_contact_only', consent_captured_at: expect.any(String) })
    const inquiries = await handleListingInquiries(new Request(`${origin}/api/listing-inquiries?qualification=unqualified`), store.db,
      { tenantId, userId: agentId, role: 'salesperson' }, async () => listing)
    expect(await inquiries.json()).toMatchObject({ success: true, data: { total: 1, inquiries: [{ contact_id: contacts[0].id, listing_id: listing.id, listing_address: listing.name }] } })
    expect(store.sqlite.prepare('SELECT type,body FROM contact_activities').get()).toMatchObject({ type: 'inquiry', body: form.notes })
    expect(store.sqlite.prepare('SELECT user_id,type FROM notifications').get()).toMatchObject({ user_id: agentId, type: 'leads' })
    expect(store.sqlite.prepare('SELECT status FROM listing_lead_email_jobs').get()).toMatchObject({ status: 'sent' })
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM showings').get()).toMatchObject({ total: 0 })
  })

  it('exposes the originating property on the CRM contact and keeps it separate from the person address', async () => {
    await submit()
    const contact = (await crmContacts())[0]
    const detail = await crm.fetch(new Request(`https://crm.internal/api/contacts/${contact.id}?section=overview`, {
      headers:{'X-User-Id':agentId,'X-Tenant-Id':tenantId,'X-User-Role':'salesperson'},
    }),{DB:store.db})
    expect((await detail.json()).data.contact).toMatchObject({address:null,listing_inquiries:[{listing_id:listing.id,listing_address:listing.name}]})
    expect(contact).toMatchObject({listing_inquiries:[{listing_id:listing.id,listing_address:listing.name}]})
  })

  it('repairs the property label on an existing received inquiry without resending or duplicating it', async () => {
    await submit()
    store.sqlite.exec('UPDATE listing_inquiries SET listing_address=NULL')
    const sent = vi.mocked(env.EMAIL.send).mock.calls.length
    store.sqlite.exec(readFileSync('worker/db/migrations/068_listing_inquiry_addresses.sql','utf8'))
    expect(store.sqlite.prepare('SELECT listing_address FROM listing_inquiries').get()).toMatchObject({listing_address:listing.name})
    store.sqlite.exec("UPDATE listing_inquiries SET listing_address='Agent-confirmed property label'")
    store.sqlite.exec(readFileSync('worker/db/migrations/068_listing_inquiry_addresses.sql','utf8'))
    expect(store.sqlite.prepare('SELECT listing_address FROM listing_inquiries').get()).toMatchObject({listing_address:'Agent-confirmed property label'})
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM contacts').get()).toMatchObject({total:1})
    expect(env.EMAIL.send).toHaveBeenCalledTimes(sent)
  })

  it('keeps separate property inquiries, unit numbers, and the prospect mailing address', async () => {
    await submit()
    const contact = (await crmContacts())[0]
    store.sqlite.prepare('UPDATE contacts SET address=? WHERE id=?').run('Prospect mailing address',contact.id)
    const second = {...listing,id:'second-property',name:'456 Other Street',data:{listAgentUserId:agentId,unitNumber:'9C',city:'Queens',stateOrProvince:'NY',postalCode:'11377'}}
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json(second)))
    await submit({listingId:second.id,inquiryId:'second-property-inquiry'})
    const contacts = await crmContacts()
    expect(contacts).toHaveLength(1)
    expect(contacts[0]).toMatchObject({address:'Prospect mailing address',listing_inquiries:expect.arrayContaining([
      expect.objectContaining({listing_id:listing.id,listing_address:listing.name}),
      expect.objectContaining({listing_id:second.id,listing_address:'456 Other Street #9C, Queens, NY 11377'}),
    ])})
  })

  it.each([
    { listAgentFullName: 'Name-only Listing Agent' },
    { listAgentEmail: 'external-agent@example.com' },
    { listAgentUserId: agentId, listAgentFullName: 'Different Snapshot Name' },
  ])('keeps an inquiry when listing agent metadata cannot resolve: %o', async (data) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...listing, data })))
    const response = await submit()
    expect(response.status).toBe(200)
    const contacts = await crmContacts('broker-inquiry-test')
    expect(contacts).toHaveLength(1)
    expect(contacts[0]).toMatchObject({ assigned_to: 'broker-inquiry-test', email: form.email, notes: form.notes })
    expect(store.sqlite.prepare('SELECT status,assigned_to FROM listing_lead_intakes').get()).toMatchObject({ status: 'delivered', assigned_to: 'broker-inquiry-test' })
    const payload = JSON.parse(String(store.sqlite.prepare('SELECT payload_json FROM listing_lead_intakes').get()?.payload_json))
    expect(payload.metadata).toMatchObject({ assignment: 'brokerage_fallback', listingAgent: data })
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM listing_inquiries').get()).toMatchObject({ total: 1 })
    expect((await submit()).status).toBe(200)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM contacts').get()).toMatchObject({ total: 1 })
  })

  it('accepts the public alias form when the displayed agent has no Workspace identity', async () => {
    const raw = { ...listing, publicationStatus: 'public', data: { listAgentFullName: 'Unlinked Listing Agent', listAgentEmail: 'unlinked@example.com', accessVisibility: 'Public' } }
    store.sqlite.prepare(`INSERT INTO listing_public_links(tenant_id,kind,code,listing_id,audience,identity_key,created_by)
      VALUES(?,'p','public-alias',?,'public','test-public-link',?)`).run(tenantId, listing.id, agentId)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('/api/external/listings') ? { listings: [raw] } : raw)))
    const response = await submit({ shareCode: 'p/public-alias' })
    expect(response.status).toBe(200)
    expect(await crmContacts('broker-inquiry-test')).toHaveLength(1)
  })

  it('rejects an invalid sharing identity rather than assigning across tenants', async () => {
    const response = await submit({ sharedBy: 'inactive-or-foreign-agent' })
    expect(response.status).toBe(409)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM listing_lead_intakes').get()).toMatchObject({ total: 0 })
    expect(crmFetch).not.toHaveBeenCalled()
  })

  it('rejects cross-tenant listings and revoked aliases without saving or dispatching data', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...listing, tenantId: 'other-tenant' })))
    expect((await submit()).status).toBe(409)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(listing)))
    expect((await submit({ shareCode: 'p/revoked-link' })).status).toBe(409)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM listing_lead_intakes').get()).toMatchObject({ total: 0 })
    expect(crmFetch).not.toHaveBeenCalled()
  })

  it('retains an inquiry for brokerage review even when no active assignee is available', async () => {
    store.sqlite.exec('UPDATE users SET is_active=0')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...listing, data: { listAgentFullName: 'Unlinked Agent' } })))
    expect((await submit()).status).toBe(200)
    const saved = store.sqlite.prepare('SELECT status,payload_json FROM listing_lead_intakes').get()
    expect(saved).toMatchObject({ status: 'pending' })
    expect(JSON.parse(String(saved?.payload_json))).toMatchObject({ email: form.email, phone: form.phone, notes: form.notes })
    expect(crmFetch).not.toHaveBeenCalled()
    expect(store.sqlite.prepare('SELECT status FROM listing_lead_email_jobs').get()).toMatchObject({ status: 'sent' })
    store.sqlite.exec("UPDATE users SET is_active=1 WHERE id='broker-inquiry-test'")
    const intake = store.sqlite.prepare('SELECT * FROM listing_lead_intakes').get() as unknown as Intake
    expect(await processIntake(env, intake, origin)).toBe('delivered')
    expect(await crmContacts('broker-inquiry-test')).toHaveLength(1)
  })

  it('retains the submission even when its tenant has no broker or notification mailbox', async () => {
    store.sqlite.exec("INSERT INTO tenants(id,name,slug) VALUES('empty-tenant','Empty Brokerage','empty-brokerage')")
    store.sqlite.prepare('UPDATE tenant_hostnames SET tenant_id=? WHERE hostname=?').run('empty-tenant', new URL(origin).hostname)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...listing, tenantId: 'empty-tenant', data: { listAgentFullName: 'Unlinked Agent' } })))
    expect((await submit()).status).toBe(200)
    expect(store.sqlite.prepare('SELECT tenant_id,status FROM listing_lead_intakes').get()).toMatchObject({ tenant_id: 'empty-tenant', status: 'pending' })
    expect(crmFetch).not.toHaveBeenCalled()
    expect(env.EMAIL.send).not.toHaveBeenCalled()
  })

  it('saves custom email recipients without changing the CRM owner or the share link', async () => {
    const endpoint = new Request(`${origin}/api/listings/${listing.id}/lead-email-routing`, {method:'PUT',body:JSON.stringify({mode:'custom',recipients:['my-alerts@example.com']})})
    const actor = {tenantId,userId:'broker-inquiry-test',role:'broker'}
    const saved = await handleLeadEmailRouting(endpoint,store.db,actor,listing.id,listing)
    expect(saved.status).toBe(200)
    expect((await saved.json()).data).toMatchObject({mode:'custom',effectiveRecipients:['my-alerts@example.com'],crmAssignment:{kind:'agent',name:'Assigned Agent'}})
    const reloaded = await handleLeadEmailRouting(new Request(endpoint.url),store.db,actor,listing.id,listing)
    expect((await reloaded.json()).data).toMatchObject({mode:'custom',effectiveRecipients:['my-alerts@example.com']})
    expect((await submit()).status).toBe(200)
    expect((await crmContacts())[0]).toMatchObject({assigned_to:agentId})
    expect(env.EMAIL.send).toHaveBeenCalledWith(expect.objectContaining({to:'my-alerts@example.com'}))
  })

  it('does not duplicate contacts, source evidence, notifications, or email on a retry', async () => {
    expect((await submit()).status).toBe(200)
    expect((await submit()).status).toBe(200)
    for (const table of ['contacts', 'contact_source_links', 'contact_activities', 'listing_inquiries', 'notifications', 'listing_lead_email_jobs']) {
      expect(store.sqlite.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get()).toMatchObject({ total: 1 })
    }
    expect(crmFetch).toHaveBeenCalledTimes(1)
    expect(env.EMAIL.send).toHaveBeenCalledTimes(1)
  })

  it('keeps a saved submission idempotent when its original agent becomes unavailable', async () => {
    expect((await submit()).status).toBe(200)
    store.sqlite.prepare('UPDATE users SET is_active=0 WHERE id=?').run(agentId)
    expect((await submit()).status).toBe(200)
    expect(store.sqlite.prepare('SELECT status,assigned_to FROM listing_lead_intakes').get()).toMatchObject({ status: 'delivered', assigned_to: agentId })
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM contacts').get()).toMatchObject({ total: 1 })
    expect(crmFetch).toHaveBeenCalledTimes(1)
  })

  it('links a returning prospect to the same contact and property while preserving separate consent evidence', async () => {
    await submit()
    await submit({ inquiryId: 'second-inquiry', marketingConsent: true, email: 'JAMIE@example.com' })
    expect(await crmContacts()).toHaveLength(1)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM listing_inquiries').get()).toMatchObject({ total: 1 })
    expect(store.sqlite.prepare('SELECT consent_status FROM contact_source_links ORDER BY source_id').all()).toEqual([
      expect.objectContaining({ consent_status: 'property_contact_only' }),
      expect.objectContaining({ consent_status: 'property_and_marketing' }),
    ])
  })

  it('saves the submission during a CRM outage and delivers it once when retried', async () => {
    crmFetch.mockRejectedValueOnce(new Error('CRM temporarily unavailable'))
    expect((await submit()).status).toBe(200)
    expect(await crmContacts()).toHaveLength(0)
    expect(store.sqlite.prepare('SELECT status FROM listing_lead_intakes').get()).toMatchObject({ status: 'failed' })
    const intake = store.sqlite.prepare('SELECT * FROM listing_lead_intakes').get() as unknown as Intake
    expect(await processIntake(env, intake, origin)).toBe('delivered')
    expect(await crmContacts()).toHaveLength(1)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS total FROM contact_source_links').get()).toMatchObject({ total: 1 })
  })
})
