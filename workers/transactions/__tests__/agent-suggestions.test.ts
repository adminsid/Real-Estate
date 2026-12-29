import { DatabaseSync } from 'node:sqlite'
import { describe, it, expect } from 'vitest'
import type { D1Database } from '@cloudflare/workers-types'
import { agentSuggestions } from '../agent-suggestions'
import { dealAgentFields } from '../../../src/domain/deal-agents'

function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE users(id TEXT,tenant_id TEXT,name TEXT,email TEXT,phone TEXT,license_number TEXT,role TEXT,is_active INTEGER);
    CREATE TABLE transactions(id TEXT,tenant_id TEXT,assigned_to TEXT,is_active INTEGER,parties_involved TEXT,updated_at TEXT);
    CREATE TABLE transaction_team(transaction_id TEXT,tenant_id TEXT,user_id TEXT);
    CREATE TABLE network_connections(id TEXT,tenant_id TEXT,created_by TEXT,name TEXT,email TEXT,phone TEXT,telephone TEXT,address TEXT,company TEXT,is_private INTEGER,type TEXT);`)
  const add = (id:string,tenant:string,owner:string,name:string,license:string) => db.prepare('INSERT INTO transactions VALUES(?,?,?,1,?,?)').run(id,tenant,owner,JSON.stringify({ listingAgentName:name,listingAgentEmail:id+'@example.test',listingAgentLicense:license }), '2026-11-02')
  add('own','a','owner','Natalie Ferrigno','license-1')
  add('team','a','another','Natalie Team','license-2')
  add('hidden','a','another','Natalie Hidden','license-3')
  add('outside','b','owner','Natalie Outside','license-4')
  db.exec("INSERT INTO transaction_team VALUES('team','a','owner'); INSERT INTO users VALUES('profile','a','Natalie Ferrigno','natalie@example.test',NULL,'license-1','salesperson',0);")
  db.exec("INSERT INTO network_connections VALUES('private','a','another','Natalie Private','private@example.test',NULL,NULL,NULL,NULL,1,'agent'),('public','a','another','Natalie Public','public@example.test',NULL,NULL,NULL,NULL,0,'agent');")
  const d1 = { prepare: (sql:string) => ({ bind: (...args: (string|number)[]) => ({ all: async () => ({results:db.prepare(sql).all(...args)}) }) }) } as unknown as D1Database
  return { db,d1 }
}
const ctx = {tenantId:'a',userId:'owner',effectiveUserId:'owner',role:'salesperson',isAssistant:false,canAccessContacts:true}
describe('deal agent directory',()=>{
  it('includes disabled profiles as contacts, deduplicates licensed identities, and protects private data',async()=>{
    const {db,d1}=fixture()
    try {
      const rows=await agentSuggestions(d1,ctx,'Natalie')
      expect(rows.map(r=>r.name)).toEqual(['Natalie Ferrigno','Natalie Team','Natalie Public'])
      expect(rows[0].source).toBe('Workspace')
      expect(await agentSuggestions(d1,ctx,'%_')).toEqual([])
      expect(await agentSuggestions(d1,ctx,"' OR 1=1--")).toEqual([])
    } finally {db.close()}
  })
  it('keeps assistants within principal-owned deals and honors contact scope',async()=>{
    const {db,d1}=fixture()
    try {
      const rows=await agentSuggestions(d1,{...ctx,userId:'assistant',role:'assistant',isAssistant:true,canAccessContacts:false},'Natalie')
      expect(rows.map(r=>r.name)).toEqual(['Natalie Ferrigno'])
    } finally {db.close()}
  })
  it('allows tenant management to reuse past agent snapshots without leaking another tenant',async()=>{
    const {db,d1}=fixture()
    try {
      const rows=await agentSuggestions(d1,{...ctx,role:'broker'},'Natalie')
      expect(rows.map(r=>r.name)).toContain('Natalie Hidden')
      expect(rows.map(r=>r.name)).toContain('Natalie Private')
      expect(rows.map(r=>r.name)).not.toContain('Natalie Outside')
    } finally {db.close()}
  })
  it('clears previous contact details when replacing or removing a selection',()=>{
    expect(dealAgentFields('listingAgent')).toMatchObject({listingAgentName:'',listingAgentEmail:'',listingAgentCell:'',listingAgentLicense:'',listingAgentSourceId:''})
  })
})
