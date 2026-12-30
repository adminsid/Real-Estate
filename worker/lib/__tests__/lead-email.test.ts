import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { sqliteD1 } from '../../../workers/transactions/__tests__/helpers/sqlite'
import { brokerageLeadEmail, deliverLeadEmails, handleLeadEmailRouting, leadEmailStatements, renderLeadEmail } from '../lead-email'
import type { Intake } from '../lead-intake'

function setup() {
  const {sqlite, db} = sqliteD1()
  sqlite.exec(`CREATE TABLE users(id TEXT,tenant_id TEXT,role TEXT,is_active INTEGER,email TEXT);
    INSERT INTO users VALUES('agent','tenant_primeamerica','salesperson',1,'agent@example.com'),('shared','tenant_primeamerica','salesperson',1,'shared@example.com'),('broker','other','broker',1,'other@example.com');
    CREATE TABLE listing_lead_intakes(tenant_id TEXT,id TEXT,listing_id TEXT,assigned_to TEXT,payload_json TEXT,status TEXT,PRIMARY KEY(tenant_id,id));`)
  sqlite.exec(readFileSync('worker/db/migrations/065_listing_lead_emails.sql','utf8'))
  sqlite.exec("ALTER TABLE users ADD COLUMN name TEXT; ALTER TABLE users ADD COLUMN phone TEXT; ALTER TABLE users ADD COLUMN license_number TEXT; ALTER TABLE users ADD COLUMN professional_license_id TEXT;")
  const actor = {tenantId:'tenant_primeamerica',userId:'manager',role:'broker'}
  const listing = {tenantId:actor.tenantId,address:'123 Main Street',data:{listAgentUserId:'agent'}}
  const intake: Intake = {tenant_id:actor.tenantId,id:'inquiry',listing_id:'listing',assigned_to:'shared',payload_json:JSON.stringify({firstName:'Jamie',lastName:'Buyer',email:'buyer@example.com',phone:'212-555-1234',notes:'Please arrange a tour.',occurredAt:'2026-10-17T14:00:00Z'}),status:'delivered',contact_id:null}
  async function route(mode: unknown, recipients?: unknown, override = actor, target = listing) {
    return handleLeadEmailRouting(new Request('https://workspace.test/settings',{method:'PUT',body:JSON.stringify({mode,recipients})}),db,override,'listing',target)
  }
  async function enqueue() {
    await db.batch([db.prepare('INSERT OR IGNORE INTO listing_lead_intakes VALUES(?,?,?,?,?,?)').bind(intake.tenant_id,intake.id,intake.listing_id,intake.assigned_to,intake.payload_json,intake.status), ...await leadEmailStatements(db,intake,listing,'https://workspace.test')])
  }
  const EMAIL = {send:vi.fn(async (_message: unknown) => undefined)}
  return {sqlite,db,actor,listing,intake,route,enqueue,EMAIL}
}

describe('listing lead email routing', () => {
  it('defaults to the main brokerage inbox and isolates other tenants',async()=>{
    const {db,enqueue,sqlite} = setup()
    await enqueue()
    expect(sqlite.prepare('SELECT recipient FROM listing_lead_email_jobs').get()).toMatchObject({recipient:'info@primeamericany.com'})
    expect(await brokerageLeadEmail(db,'other')).toBe('other@example.com')
    expect(await brokerageLeadEmail(db,'unknown')).toBeNull()
  })
  it('routes to the listing agent rather than the sharing agent, falling back if deactivated',async()=>{
    const {route,enqueue,sqlite} = setup()
    expect((await route('listing_agent')).status).toBe(200)
    await enqueue()
    expect(sqlite.prepare('SELECT recipient FROM listing_lead_email_jobs').get()).toMatchObject({recipient:'agent@example.com'})
    sqlite.exec("DELETE FROM listing_lead_email_jobs; UPDATE users SET is_active=0 WHERE id='agent'")
    await enqueue()
    expect(sqlite.prepare('SELECT recipient FROM listing_lead_email_jobs').get()).toMatchObject({recipient:'info@primeamericany.com'})
    expect((await route('listing_agent')).status).toBe(400)
  })
  it('does not mistake the creator for an unresolved listing agent',async()=>{
    const {db,actor} = setup()
    const response = await handleLeadEmailRouting(new Request('https://workspace.test/settings',{method:'PUT',body:JSON.stringify({mode:'listing_agent'})}),db,actor,'listing',{
      tenantId:actor.tenantId,createdBy:'shared',data:{listAgentFullName:'External Listing Agent'},
    })
    expect(response.status).toBe(400)
  })
  it('uses the canonical agent email instead of a stale user ID and returns the saved recipients',async()=>{
    const {db,actor,intake,sqlite} = setup()
    const target = {tenantId:actor.tenantId,createdBy:'shared',data:{listAgentUserId:'shared',listAgentEmail:'agent@example.com'}}
    const response = await handleLeadEmailRouting(new Request('https://workspace.test/settings',{method:'PUT',body:JSON.stringify({mode:'listing_agent'})}),db,actor,'listing',target)
    expect(response.status).toBe(200)
    expect((await response.json()).data).toMatchObject({mode:'listing_agent',effectiveRecipients:['agent@example.com'],listingAgentEmail:'agent@example.com'})
    await db.batch([db.prepare('INSERT INTO listing_lead_intakes VALUES(?,?,?,?,?,?)').bind(intake.tenant_id,intake.id,intake.listing_id,intake.assigned_to,intake.payload_json,intake.status),...await leadEmailStatements(db,intake,target,'https://workspace.test')])
    expect(sqlite.prepare('SELECT recipient FROM listing_lead_email_jobs').get()).toMatchObject({recipient:'agent@example.com'})
  })
  it('validates, deduplicates custom recipients and enforces management and tenant access',async()=>{
    const {route,actor,listing,enqueue,sqlite,db} = setup()
    expect((await route('custom',[])).status).toBe(400)
    expect((await route('custom',['bad\r\nBcc: x@y.com'])).status).toBe(400)
    expect((await route('custom',Array(11).fill('a@b.com'))).status).toBe(400)
    expect((await route('custom',['agent@example.com'],{...actor,role:'salesperson'})).status).toBe(403)
    expect((await route('brokerage',[],actor,{...listing,tenantId:'other'})).status).toBe(404)
    expect((await route('custom',[' Team@example.com ','team@example.com','second@example.com'])).status).toBe(200)
    await enqueue()
    await enqueue()
    expect(sqlite.prepare('SELECT COUNT(*) n FROM listing_lead_email_jobs').get()).toMatchObject({n:2})
    const response = await handleLeadEmailRouting(new Request('https://workspace.test/settings'),db,actor,'listing',listing)
    expect((await response.json()).data).toMatchObject({mode:'custom',recipients:['team@example.com','second@example.com'],brokerageEmail:'Info@PrimeAmericaNY.com'})
  })
  it('does not enqueue different content for a conflicting concurrent submission', async()=>{
    const {db,intake,listing,enqueue,sqlite} = setup()
    await enqueue()
    sqlite.exec('DELETE FROM listing_lead_email_jobs')
    await db.batch(await leadEmailStatements(db,{...intake,payload_json:intake.payload_json.replace('buyer@example.com','attacker@example.com')},listing,'https://workspace.test'))
    expect(sqlite.prepare('SELECT COUNT(*) n FROM listing_lead_email_jobs').get()).toMatchObject({n:0})
  })
  it('sends a rich email with reply-to and does not repeat accepted jobs',async()=>{
    const {db,EMAIL,enqueue,sqlite} = setup()
    await enqueue()
    await deliverLeadEmails({DB:db,EMAIL})
    await deliverLeadEmails({DB:db,EMAIL})
    expect(EMAIL.send).toHaveBeenCalledTimes(1)
    expect(EMAIL.send.mock.calls[0][0]).toMatchObject({to:'info@primeamericany.com',replyTo:'buyer@example.com',subject:'New lead: 123 Main Street — Jamie Buyer',html:expect.stringContaining('Follow up &amp; update CRM'),text:expect.stringContaining('Please arrange a tour.')})
    expect(sqlite.prepare('SELECT status,attempts FROM listing_lead_email_jobs').get()).toMatchObject({status:'sent',attempts:1})
  })
  it('retries only failed recipients, caps attempts and recovers expired leases',async()=>{
    const {db,EMAIL,route,enqueue,sqlite} = setup()
    await route('custom',['good@example.com','fail@example.com'])
    await enqueue()
    EMAIL.send.mockImplementation(async message => {if ((message as {to:string}).to==='fail@example.com') throw Object.assign(new Error('failed'),{code:'TEMPORARY'})})
    await deliverLeadEmails({DB:db,EMAIL})
    expect(sqlite.prepare("SELECT status,error_code FROM listing_lead_email_jobs WHERE recipient='fail@example.com'").get()).toMatchObject({status:'pending',error_code:'TEMPORARY'})
    for(let i=0;i<4;i++) {
      sqlite.exec("UPDATE listing_lead_email_jobs SET next_attempt_at=datetime('now','-1 minute') WHERE status='pending'")
      await deliverLeadEmails({DB:db,EMAIL})
    }
    expect(EMAIL.send).toHaveBeenCalledTimes(6)
    expect(sqlite.prepare("SELECT status,attempts FROM listing_lead_email_jobs WHERE recipient='fail@example.com'").get()).toMatchObject({status:'failed',attempts:5})
    sqlite.exec("UPDATE listing_lead_email_jobs SET status='sending',next_attempt_at=datetime('now','-1 minute') WHERE recipient='fail@example.com'")
    await deliverLeadEmails({DB:db,EMAIL})
    expect(sqlite.prepare("SELECT status,error_code FROM listing_lead_email_jobs WHERE recipient='fail@example.com'").get()).toMatchObject({status:'failed',error_code:'SEND_INTERRUPTED'})
  })
  it('escapes prospect content and accurately reports a CRM outage',()=>{
    const email = renderLeadEmail({name:'<script>alert(1)</script>',email:'buyer@example.com',phone:'',message:'<img src=x onerror=alert(1)>',property:'Main & First',listingUrl:'https://workspace.test/listing',crmUrl:'https://workspace.test/marketing/crm',receivedAt:'2026-10-17T14:00:00Z'},'review')
    expect(email.html).not.toContain('<script>')
    expect(email.html).not.toContain('<img src=x')
    expect(email.html).toContain('Main &amp; First')
    expect(email.text).toContain('CRM delivery needs brokerage review')
    expect(email.text).toContain('10:00 AM (New York)')
  })
})
