import {describe,it,expect} from 'vitest'
import {sqliteD1} from './helpers/sqlite'
import {dealContactRoutes} from '../deal-contacts'
import {outlinePosting} from '../outline-posting'
import {readFileSync} from 'node:fs'
function fixture(){
 const f=sqliteD1()
 f.sqlite.exec(`CREATE TABLE transactions(id TEXT PRIMARY KEY,tenant_id TEXT,assigned_to TEXT,is_active INTEGER,is_locked INTEGER,parties_involved TEXT,updated_at TEXT);
 CREATE TABLE transaction_team(transaction_id TEXT,tenant_id TEXT,user_id TEXT);
 CREATE TABLE contacts(id TEXT PRIMARY KEY,tenant_id TEXT,assigned_to TEXT,first_name TEXT,last_name TEXT,email TEXT,phone TEXT,address TEXT,is_active INTEGER DEFAULT 1,type TEXT,status TEXT,source TEXT,lifecycle_stage TEXT);
 CREATE TABLE transaction_parties(id TEXT PRIMARY KEY,transaction_id TEXT,tenant_id TEXT,contact_id TEXT,role TEXT,is_primary INTEGER);
 INSERT INTO transactions VALUES('deal','tenant','owner',1,0,'{"buyerContactId":"one","buyerName":"Historical name"}',NULL);
 INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,email) VALUES('one','tenant','owner','One','Buyer','one@example.test'),('two','tenant','owner','Two','Buyer','two@example.test'),('private','tenant','other','Private','Contact',NULL),('foreign','other','owner','Foreign','Contact',NULL);`)
 f.sqlite.exec(readFileSync('worker/db/migrations/077_contact_legal_name.sql','utf8'))
 return f
}
const ctx={tenantId:'tenant',userId:'owner',effectiveUserId:'owner',role:'salesperson',isAssistant:false,canReadContacts:true,canWriteContacts:true}
const req=(body:unknown)=>new Request('https://test/api/transactions/deal/parties',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
describe('deal CRM relationships',()=>{
 it('rolls back a new CRM contact if linking fails',async()=>{
  const {db,sqlite}=fixture()
  sqlite.exec("CREATE TRIGGER fail_party BEFORE INSERT ON transaction_parties BEGIN SELECT RAISE(ABORT,'test failure'); END")
  await expect(dealContactRoutes(req({role:'buyer',new_contact:{firstName:'Atomic',lastName:'Person'},creation_request_id:'request-atomic'}),db,ctx)).rejects.toThrow('test failure')
  expect(sqlite.prepare("SELECT COUNT(*) n FROM contacts WHERE first_name='Atomic'").get()?.n).toBe(0)
 })
 it('allows a scoped assistant on the principal’s deal but not unrelated deals',async()=>{
  const {db}=fixture()
  expect((await dealContactRoutes(req({contact_id:'one',role:'buyer'}),db,{...ctx,userId:'helper',role:'assistant',isAssistant:true}))?.status).toBe(200)
  expect((await dealContactRoutes(req({contact_id:'one',role:'buyer'}),db,{...ctx,userId:'helper',effectiveUserId:'elsewhere',role:'assistant',isAssistant:true}))?.status).toBe(403)
 })

 it('links idempotently, changes role, sets one primary, and unlinks without deleting CRM or outline facts',async()=>{
  const {db,sqlite}=fixture()
  for(const id of ['one','one','two'])expect((await dealContactRoutes(req({contact_id:id,role:'buyer',is_primary:true}),db,ctx))?.status).toBe(200)
  expect(sqlite.prepare('SELECT COUNT(*) n FROM transaction_parties').get()?.n).toBe(2)
  expect(sqlite.prepare('SELECT contact_id FROM transaction_parties WHERE is_primary=1').get()?.contact_id).toBe('two')
  await dealContactRoutes(req({contact_id:'one',role:'co_buyer',is_primary:false}),db,ctx)
  const p=sqlite.prepare("SELECT id FROM transaction_parties WHERE contact_id='one'").get()!
  expect((await dealContactRoutes(new Request('https://test/api/transactions/deal/parties/'+p.id,{method:'DELETE'}),db,ctx))?.status).toBe(200)
  expect(sqlite.prepare("SELECT id FROM contacts WHERE id='one'").get()).toBeTruthy()
  expect(JSON.parse(String(sqlite.prepare('SELECT parties_involved FROM transactions').get()?.parties_involved))).toEqual({buyerName:'Historical name'})
 })
 it('enforces contact visibility, deal ownership, CRM permissions and locks, including broker override',async()=>{
  const {db,sqlite}=fixture()
  for(const id of ['private','foreign'])expect((await dealContactRoutes(req({contact_id:id,role:'buyer'}),db,ctx))?.status).toBe(404)
  expect((await dealContactRoutes(req({contact_id:'one',role:'buyer'}),db,{...ctx,userId:'outsider',effectiveUserId:'outsider'}))?.status).toBe(403)
  expect((await dealContactRoutes(req({contact_id:'one',role:'buyer'}),db,{...ctx,canReadContacts:false}))?.status).toBe(403)
  sqlite.exec('UPDATE transactions SET is_locked=1')
  expect((await dealContactRoutes(req({contact_id:'one',role:'buyer'}),db,ctx))?.status).toBe(403)
  expect((await dealContactRoutes(req({contact_id:'one',role:'buyer'}),db,{...ctx,userId:'boss',effectiveUserId:'boss',role:'broker'}))?.status).toBe(200)
 })
 it('creates and links atomically, retries without duplicates, and reports matching existing contacts',async()=>{
  const {db,sqlite}=fixture()
  const payload={role:'buyer',new_contact:{firstName:'New',lastName:'Person',legalName:'  Newton Q. Person Jr.  ',email:'new@example.test'},creation_request_id:'request-123456'}
  expect((await dealContactRoutes(req(payload),db,{...ctx,canWriteContacts:false}))?.status).toBe(403)
  const created=await dealContactRoutes(req(payload),db,ctx)
  expect(created?.status).toBe(200)
  expect((await created?.json())?.data.contact).toMatchObject({first_name:'New',legal_name:'Newton Q. Person Jr.'})
  const retried=await dealContactRoutes(req({...payload,new_contact:{...payload.new_contact,legalName:'Different Name'}}),db,ctx)
  expect(retried?.status).toBe(200)
  expect((await retried?.json())?.data.contact.legal_name).toBe('Newton Q. Person Jr.')
  expect(sqlite.prepare("SELECT COUNT(*) n FROM contacts WHERE email='new@example.test'").get()?.n).toBe(1)
  expect(sqlite.prepare('SELECT COUNT(*) n FROM transaction_parties').get()?.n).toBe(1)
  expect((await dealContactRoutes(req({...payload,creation_request_id:'request-654321'}),db,ctx))?.status).toBe(409)
  expect(sqlite.prepare("SELECT lifecycle_stage FROM contacts WHERE email='new@example.test'").get()?.lifecycle_stage).toBe('lead')
 })
 it('preserves extra parties during explicit outline saves and never creates contacts from unlinked names',async()=>{
  const {db,sqlite}=fixture()
  await dealContactRoutes(req({contact_id:'one',role:'buyer',is_primary:true}),db,ctx)
  await dealContactRoutes(req({contact_id:'two',role:'co_buyer'}),db,ctx)
  await db.batch(await outlinePosting(db,'tenant','owner','deal',{crmLinkMode:'explicit',buyerContactId:'one',buyerName:'Edited snapshot',sellerName:'Unlinked name'}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM transaction_parties').get()?.n).toBe(2)
  expect(sqlite.prepare('SELECT COUNT(*) n FROM contacts').get()?.n).toBe(4)
  expect(sqlite.prepare("SELECT first_name FROM contacts WHERE id='one'").get()?.first_name).toBe('One')
  await expect(outlinePosting(db,'tenant','owner','deal',{crmLinkMode:'explicit',buyerContactId:'foreign'})).rejects.toThrow('unavailable')
 })
})
