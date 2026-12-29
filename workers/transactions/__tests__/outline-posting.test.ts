import { describe,it,expect } from 'vitest'
import { sqliteD1 } from './helpers/sqlite'
import { outlinePosting } from '../outline-posting'
function setup(){
 const result=sqliteD1()
 result.sqlite.exec(`CREATE TABLE contacts(id TEXT PRIMARY KEY,tenant_id TEXT,is_active INTEGER DEFAULT 1,assigned_to TEXT,first_name TEXT,last_name TEXT,email TEXT,phone TEXT,type TEXT,status TEXT,source TEXT,address TEXT,tags TEXT,lifecycle_stage TEXT DEFAULT 'lead');
 CREATE TABLE transaction_parties(id TEXT PRIMARY KEY,transaction_id TEXT,tenant_id TEXT,contact_id TEXT REFERENCES contacts(id),role TEXT,is_primary INTEGER);
 CREATE TABLE network_connections(id TEXT PRIMARY KEY,tenant_id TEXT,created_by TEXT,name TEXT,title TEXT,email TEXT,phone TEXT,telephone TEXT,company TEXT,type TEXT,notes TEXT,is_private INTEGER DEFAULT 0);`)
 return result
}
describe('atomic outline consequences',()=>{
 it('records deal origin without treating either party as a represented client',async()=>{
  const {db,sqlite}=setup()
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{buyerName:'Buyer Person',sellerName:'Seller Person'}))
  const rows=sqlite.prepare('SELECT source,status,lifecycle_stage FROM contacts').all()
  expect(rows).toHaveLength(2)
  for(const row of rows) expect(row).toMatchObject({source:'deal_outline',status:'prospect',lifecycle_stage:'lead'})
 })
 it('reuses an attorney across deals and both sides even without an email address',async()=>{
  const {db,sqlite}=setup()
  await db.batch(await outlinePosting(db,'tenant','agent','deal-one',{buyerAttorneyName:'Same Attorney',buyerAttorneyPhone:'(718) 555-0100',sellerAttorneyName:'Same Attorney',sellerAttorneyPhone:'7185550100'}))
  await db.batch(await outlinePosting(db,'tenant','agent','deal-two',{buyerAttorneyName:' same  ATTORNEY ',buyerAttorneyPhone:'+1 718-555-0100'}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM network_connections').get()?.n).toBe(1)
 })
 it('does not copy a matching brokerage contact into a new private card',async()=>{
  const {db,sqlite}=setup()
  sqlite.exec("INSERT INTO network_connections(id,tenant_id,created_by,name,email,is_private) VALUES('shared-contact','tenant','other','Attorney','attorney@example.com',0)")
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{buyerAttorneyName:'Attorney',buyerAttorneyEmail:'ATTORNEY@example.com'}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM network_connections').get()?.n).toBe(1)
 })
 it('reuses selected shared contacts without duplicating or overwriting their records',async()=>{
  const {db,sqlite}=setup()
  sqlite.exec("INSERT INTO network_connections(id,tenant_id,created_by,name,type,is_private) VALUES('shared','tenant','other','Original Attorney','attorney',0)")
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{buyerAttorneyName:'Edited snapshot',buyerAttorneyNetworkId:'shared'}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM network_connections').get()?.n).toBe(1)
  expect(sqlite.prepare('SELECT name FROM network_connections').get()?.name).toBe('Original Attorney')
 })
 it('rejects inaccessible private contacts and other tenants’ contacts',async()=>{
  const {db,sqlite}=setup()
  sqlite.exec("INSERT INTO network_connections(id,tenant_id,created_by,name,is_private) VALUES('private','tenant','other','Private',1),('foreign','other','agent','Foreign',0)")
  for(const id of ['private','foreign','missing']){
   await expect(outlinePosting(db,'tenant','agent','deal',{buyerAttorneyName:'Attorney',buyerAttorneyNetworkId:id})).rejects.toThrow('unavailable')
  }
 })
 it('allows a broker to reuse their own private contact on an agent’s deal',async()=>{
  const {db,sqlite}=setup()
  sqlite.exec("INSERT INTO network_connections(id,tenant_id,created_by,name,is_private) VALUES('private','tenant','broker','Attorney',1)")
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{sellerAttorneyName:'Attorney',sellerAttorneyNetworkId:'private'},{userId:'broker',role:'broker'}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM network_connections').get()?.n).toBe(1)
 })
 it('creates attorney Network contacts as private',async()=>{
  const {db,sqlite}=setup()
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{buyerAttorneyName:'Test Attorney'}))
  expect(sqlite.prepare('SELECT is_private FROM network_connections').get()?.is_private).toBe(1)
 })
 it('replays without duplicate people or replacing canonical names',async()=>{
  const {db,sqlite}=setup();const outline={buyerName:'Synthetic Buyer',buyerEmail:'buyer@example.com'}
  await db.batch(await outlinePosting(db,'tenant','agent','deal',outline))
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{...outline,buyerName:'Changed snapshot'}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM contacts').get()?.n).toBe(1)
  expect(sqlite.prepare('SELECT first_name FROM contacts').get()?.first_name).toBe('Synthetic')
  expect(sqlite.prepare('SELECT COUNT(*) n FROM transaction_parties').get()?.n).toBe(1)
 })
 it('preserves linked buyers when outline text is cleared and rejects new inactive matches',async()=>{
  const {db,sqlite}=setup();const outline={buyerName:'Synthetic Buyer',buyerEmail:'buyer@example.com'}
  await db.batch(await outlinePosting(db,'tenant','agent','deal',outline))
  await db.batch(await outlinePosting(db,'tenant','agent','deal',{buyerName:''}))
  expect(sqlite.prepare('SELECT COUNT(*) n FROM transaction_parties').get()?.n).toBe(1)
  sqlite.exec('DELETE FROM transaction_parties; UPDATE contacts SET is_active=0')
  await expect(outlinePosting(db,'tenant','agent','deal',outline)).rejects.toThrow('Inactive')
 })
 it('rolls back all outline records when a later batch statement fails',async()=>{
  const {db,sqlite}=setup()
  const writes=await outlinePosting(db,'tenant','agent','deal',{buyerName:'Synthetic Buyer',buyerAttorneyName:'Synthetic Attorney'})
  writes.push(db.prepare("INSERT INTO contacts(id) VALUES('collision')"),db.prepare("INSERT INTO contacts(id) VALUES('collision')"))
  await expect(db.batch(writes)).rejects.toThrow()
  expect(sqlite.prepare('SELECT COUNT(*) n FROM contacts').get()?.n).toBe(0)
  expect(sqlite.prepare('SELECT COUNT(*) n FROM transaction_parties').get()?.n).toBe(0)
  expect(sqlite.prepare('SELECT COUNT(*) n FROM network_connections').get()?.n).toBe(0)
 })
 it('does not transfer a different owner’s contact through an outline',async()=>{
  const {db,sqlite}=setup();sqlite.exec("INSERT INTO contacts(id,tenant_id,assigned_to,email) VALUES('existing','tenant','other','buyer@example.com')")
  await expect(outlinePosting(db,'tenant','agent','deal',{buyerName:'Buyer',buyerEmail:'buyer@example.com'})).rejects.toThrow('ownership')
 })
})
