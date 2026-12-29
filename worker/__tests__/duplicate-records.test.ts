import { describe, expect, it } from 'vitest'
import gateway from '../index'
import transactions, { type Env as TransactionEnv } from '../../workers/transactions/index'
import crm from '../../workers/crm/index'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import { signJWT } from '../lib/crypto'

const secret='test-jwt-secret-min-32-bytes-long-for-hs256!!!'
function setup() {
  const {sqlite,db}=sqliteD1()
  sqlite.exec(`CREATE TABLE users(id TEXT,tenant_id TEXT,role TEXT,is_active INTEGER);
    INSERT INTO users VALUES('agent','tenant','salesperson',1),('broker','tenant','broker',1);
    CREATE TABLE user_permissions(user_id TEXT,module TEXT,action TEXT,granted INTEGER);
    CREATE TABLE notifications(id TEXT PRIMARY KEY,tenant_id TEXT,message TEXT);
    CREATE TABLE contacts(id TEXT PRIMARY KEY,tenant_id TEXT,assigned_to TEXT,is_active INTEGER DEFAULT 1,first_name TEXT,last_name TEXT,type TEXT,budget_max REAL,lead_stage TEXT,qualification_status TEXT,status TEXT,updated_at TEXT);
    INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,type) VALUES('client','tenant','agent','Test','Client','buyer');
    CREATE TABLE contact_activities(id TEXT PRIMARY KEY,contact_id TEXT,tenant_id TEXT,user_id TEXT,type TEXT,title TEXT,body TEXT,occurred_at TEXT);
    CREATE TABLE network_connections(id TEXT PRIMARY KEY,tenant_id TEXT,created_by TEXT,name TEXT,title TEXT,company TEXT,email TEXT,phone TEXT,telephone TEXT,fax TEXT,website TEXT,poi TEXT,address TEXT,picture_url TEXT,type TEXT,notes TEXT,experience_rating INTEGER,experience_notes TEXT,is_private INTEGER,business_card_key TEXT);
    CREATE TABLE transactions(id TEXT PRIMARY KEY,tenant_id TEXT,assigned_to TEXT,inventory_listing_id TEXT,name TEXT,type TEXT,status TEXT,price REAL,commission_amount REAL,commission_rate REAL,target_close_date TEXT,
      commission_split_buyer_percent REAL,commission_split_co_broker_percent REAL,commission_split_referral_percent REAL,
      listed_date TEXT,expire_date TEXT,offer_date TEXT,offer_accepted_date TEXT,pending_date TEXT,home_inspection_date TEXT,possession_date TEXT,escrow_date TEXT,inspection_deadline TEXT,appraisal_date TEXT,closing_date TEXT,
      created_by_assistant INTEGER,assistant_assignment_id TEXT,is_active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT);
    CREATE TABLE transaction_team(transaction_id TEXT,user_id TEXT);
    CREATE TABLE transaction_parties(id TEXT PRIMARY KEY,transaction_id TEXT REFERENCES transactions(id),tenant_id TEXT,contact_id TEXT REFERENCES contacts(id),role TEXT,is_primary INTEGER);`)
  // D1 serializes transactional batches, including concurrent requests.
  const batch=db.batch.bind(db)
  let queue=Promise.resolve()
  db.batch=((statements: Parameters<typeof db.batch>[0])=>{
    const result=queue.then(()=>batch(statements))
    queue=result.then(()=>undefined,()=>undefined)
    return result
  }) as typeof db.batch
  const network=async(body:unknown,path='/api/network',method='POST',actor='agent')=>{
    const role=actor==='broker'?'broker':'salesperson'
    const jwt=await signJWT({userId:actor,tenantId:'tenant',role},secret)
    return gateway.fetch(new Request('https://workspace.primeamericany.com'+path,{
      method,headers:{Cookie:`re_session=${encodeURIComponent(jwt)}`,'Content-Type':'application/json'},body:JSON.stringify(body),
    }),{DB:db,JWT_SECRET:secret,APP_ENV:'test',__STATIC_CONTENT:{}} as never,{waitUntil(){},passThroughOnException(){}} as ExecutionContext)
  }
  const deal=(body:unknown,path='/api/transactions')=>transactions.fetch(new Request('https://internal'+path,{
    method:'POST',headers:{'X-User-Id':'agent','X-Tenant-Id':'tenant','X-User-Role':'salesperson'},body:JSON.stringify(body),
  }),{DB:db} as TransactionEnv)
  const legacyDeal=(body:unknown)=>crm.fetch(new Request('https://internal/api/contacts/client/convert-to-deal',{
    method:'POST',headers:{'X-User-Id':'agent','X-Tenant-Id':'tenant','X-User-Role':'salesperson'},body:JSON.stringify(body),
  }),{DB:db})
  return {sqlite,network,deal,legacyDeal}
}

describe('Network duplicate prevention through the real API',()=>{
  it('warns for matching names, normalized emails, or formatted phone numbers and allows an explicit separate contact',async()=>{
    const {network,sqlite}=setup()
    const first=await (await network({name:'Jane Smith',email:'Jane@Example.com',phone:'+1 (718) 555-0100'})).json()
    for(const input of [{name:'  JANE   SMITH '},{name:'Different Name',email:' jane@example.com '},{name:'Office Colleague',telephone:'7185550100'}]){
      const response=await network(input)
      expect(response.status,await response.clone().text()).toBe(409)
      expect((await response.json()).duplicates[0].id).toBe(first.data.id)
    }
    expect(sqlite.prepare('SELECT count(*) n FROM network_connections').get()?.n).toBe(1)
    expect((await network({name:'Office Colleague',phone:'7185550100',allow_duplicate:true})).status).toBe(200)
    expect(sqlite.prepare('SELECT count(*) n FROM network_connections').get()?.n).toBe(2)
  })
  it('reuses one result for retrying or concurrently submitting the same request',async()=>{
    const {network,sqlite}=setup()
    const body={name:'Retry Contact',creation_request_id:'network-request-01'}
    const results=await Promise.all([network(body),network(body)])
    expect(results.map(r=>r.status)).toEqual([200,200])
    const ids=await Promise.all(results.map(async r=>(await r.json()).data.id))
    expect(new Set(ids).size).toBe(1)
    expect(sqlite.prepare('SELECT count(*) n FROM network_connections').get()?.n).toBe(1)
  })
  it('guards competing submissions even when their request IDs differ',async()=>{
    const {network,sqlite}=setup()
    const results=await Promise.all([network({name:'Concurrent',creation_request_id:'concurrent-01'}),network({name:'Concurrent',creation_request_id:'concurrent-02'})])
    expect(results.map(r=>r.status).sort()).toEqual([200,409])
    expect(sqlite.prepare('SELECT count(*) n FROM network_connections').get()?.n).toBe(1)
  })
  it('does not expose other users’ private contacts or another tenant’s records',async()=>{
    const {network,sqlite}=setup()
    sqlite.exec("INSERT INTO network_connections(id,tenant_id,created_by,name,email,is_private) VALUES('private','tenant','other','Private','private@example.com',1),('foreign','other','agent','Foreign','foreign@example.com',0)")
    expect((await network({name:'Private',email:'private@example.com'})).status).toBe(200)
    expect((await network({name:'Foreign',email:'foreign@example.com'})).status).toBe(200)
  })
  it('checks shared cards and protects edits without silently merging records',async()=>{
    const {network,sqlite}=setup()
    sqlite.exec("INSERT INTO network_connections(id,tenant_id,created_by,name,email,is_private) VALUES('shared','tenant','other','Shared Attorney','shared@example.com',0)")
    expect((await network({name:'Shared Attorney'})).status).toBe(409)
    const own=await (await network({name:'My Attorney'})).json()
    expect((await network({name:'Shared Attorney'},`/api/network/${own.data.id}`,'PUT')).status).toBe(409)
    expect(sqlite.prepare('SELECT name FROM network_connections WHERE id=?').get(own.data.id)?.name).toBe('My Attorney')
  })
})

describe('deal duplicate prevention through the real API',()=>{
  it('protects the older CRM conversion endpoint as well',async()=>{
    const {legacyDeal,sqlite}=setup()
    const body={dealName:'Legacy Deal',creation_request_id:'legacy-request-01'}
    const first=await legacyDeal(body)
    expect(first.status,await first.clone().text()).toBe(200)
    expect((await legacyDeal(body)).status).toBe(200)
    expect((await legacyDeal({dealName:'Legacy Deal'})).status).toBe(409)
    expect((await legacyDeal({dealName:'Legacy Deal',allow_duplicate:true})).status).toBe(200)
    expect(sqlite.prepare('SELECT count(*) n FROM transactions').get()?.n).toBe(2)
  })
  it('warns for the same normalized address but allows a separate client, unit, or deal type',async()=>{
    const {deal,sqlite}=setup()
    const first=await (await deal({name:'12 Main St Unit 1',type:'sale'})).json()
    const duplicate=await deal({name:' 12  MAIN ST UNIT 1 ',type:'sale'})
    expect(duplicate.status,await duplicate.clone().text()).toBe(409)
    expect((await duplicate.json()).duplicates[0].id).toBe(first.data.id)
    expect((await deal({name:'12 Main St Unit 1',type:'sale',allow_duplicate:true})).status).toBe(200)
    expect((await deal({name:'12 Main St Unit 2',type:'sale'})).status).toBe(200)
    expect((await deal({name:'12 Main St Unit 1',type:'lease'})).status).toBe(200)
    expect(sqlite.prepare('SELECT count(*) n FROM transactions').get()?.n).toBe(4)
  })
  it('detects an existing listing reference even if the deal name differs',async()=>{
    const {deal}=setup()
    await deal({name:'Original name',inventory_listing_id:'listing-1'})
    expect((await deal({name:'Different name',inventory_listing_id:'listing-1'})).status).toBe(409)
  })
  it('replays concurrent creation once, including parties and notifications',async()=>{
    const {deal,sqlite}=setup()
    const body={name:'Retry Deal',creation_request_id:'deal-request-01',parties:[{contact_id:'client',role:'buyer',is_primary:true}]}
    const responses=await Promise.all([deal(body),deal(body)])
    expect(responses.map(r=>r.status)).toEqual([200,200])
    const ids=await Promise.all(responses.map(async r=>(await r.json()).data.id))
    expect(new Set(ids).size).toBe(1)
    for(const table of ['transactions','transaction_parties','notifications']) expect(sqlite.prepare(`SELECT count(*) n FROM ${table}`).get()?.n).toBe(1)
  })
  it('guards competing creations and rolls back a deal when its party cannot be saved',async()=>{
    const {deal,sqlite}=setup()
    const responses=await Promise.all([deal({name:'Concurrent Deal'}),deal({name:'Concurrent Deal'})])
    expect(responses.map(r=>r.status).sort()).toEqual([200,409])
    expect((await deal({name:'Invalid party',parties:[{contact_id:'missing',role:'buyer'}]})).status).toBe(500)
    expect(sqlite.prepare('SELECT count(*) n FROM transactions').get()?.n).toBe(1)
  })
  it('skips duplicates within an import and when the same file is imported again',async()=>{
    const {deal,sqlite}=setup()
    const input={transactions:[{name:'Imported Deal'},{name:' imported  DEAL '}]}
    expect((await (await deal(input,'/api/transactions/import')).json()).data).toMatchObject({count:1,skipped:1})
    expect((await (await deal(input,'/api/transactions/import')).json()).data).toMatchObject({count:0,skipped:2})
    expect(sqlite.prepare('SELECT count(*) n FROM transactions').get()?.n).toBe(1)
  })
})
