import { beforeEach,describe,it,expect } from 'vitest'
import { sqliteD1 } from '../../../workers/transactions/__tests__/helpers/sqlite'
import { resolveListingAgent, listingAgentService } from '../listing-agent'
let db:ReturnType<typeof sqliteD1>['db']
beforeEach(()=>{
 const fixture=sqliteD1();db=fixture.db
 fixture.sqlite.exec(`CREATE TABLE users(id TEXT,tenant_id TEXT,name TEXT,email TEXT,phone TEXT,license_number TEXT,professional_license_id TEXT,role TEXT,is_active INTEGER);
 INSERT INTO users VALUES('creator','tenant-a','Gobinda Lama','creator@verified.test',null,'10310000000','license-creator','broker',1),
 ('enisa','tenant-a','Enisa Pjetrovic','enisa@verified.test',null,'10401405155','license-enisa','salesperson',1),
 ('foreign','tenant-b','Enisa Pjetrovic','enisa@verified.test',null,'10401405155','license-foreign','salesperson',1),
 ('inactive','tenant-a','Inactive Agent','inactive@verified.test',null,'999','license-inactive','salesperson',0),
 ('vendor','tenant-a','Enisa Vendor','vendor@verified.test',null,null,null,'vendor',1);`)
})
describe('canonical listing agent assignment',()=>{
 it('replaces legacy creator identity with the unique stated agent and credential',async()=>{
  const result=await resolveListingAgent(db,'tenant-a',{listAgentUserId:'creator',listAgentFullName:'Enisa Pjetrovic',listAgentEmail:' Enisa@Verified.test ',listAgentStateLicense:'10401405155'})
  expect(result.conflict).toBe(false)
  expect(result.agent).toMatchObject({id:'enisa',professional_license_id:'license-enisa'})
 })
 it('never uses a creator or stale ID for an external or name-only original agent',async()=>{
  expect((await resolveListingAgent(db,'tenant-a',{listAgentUserId:'creator',listAgentEmail:'external@elsewhere.test'},'creator')).agent).toBeNull()
  expect((await resolveListingAgent(db,'tenant-a',{listAgentFullName:'External Agent'},'creator')).agent).toBeNull()
 })
 it.each([{listAgentFullName:'Gobinda Lama'},{listAgentStateLicense:'10310000000'}])('flags conflicting human identity facts: %o',async extra=>{
  expect(await resolveListingAgent(db,'tenant-a',{listAgentEmail:'enisa@verified.test',...extra})).toEqual({agent:null,conflict:true})
 })
 it('enforces tenant, membership activity and listing-agent roles',async()=>{
  for(const hints of [{listAgentUserId:'foreign'},{listAgentEmail:'inactive@verified.test'},{listAgentEmail:'vendor@verified.test'}])
   expect((await resolveListingAgent(db,'tenant-a',hints)).agent).toBeNull()
 })
 it('supports license-only matching and an unambiguous ID-only legacy record',async()=>{
  expect((await resolveListingAgent(db,'tenant-a',{listAgentStateLicense:'10401-405155'})).agent?.id).toBe('enisa')
  expect((await resolveListingAgent(db,'tenant-a',{listAgentUserId:'creator'})).agent?.id).toBe('creator')
 })
 it('rejects unauthenticated resolution before accessing membership data',async()=>{
  const response=await listingAgentService(new Request('https://internal/api/internal/listing-agent',{method:'POST',body:'{}'}),{DB:db,INTERNAL_API_SECRET:'test-secret'})
  expect(response.status).toBe(401)
 })
 it('searches only active eligible profiles in the requested tenant and treats wildcard input literally',async()=>{
  const search=async(q:string)=>{
   const response=await listingAgentService(new Request('https://internal/api/internal/listing-agent',{method:'POST',headers:{Authorization:'Bearer test-secret'},body:JSON.stringify({tenantId:'tenant-a',q})}),{DB:db,INTERNAL_API_SECRET:'test-secret'})
   expect(response.headers.get('Cache-Control')).toBe('no-store')
   return (await response.json()).agents
  }
  expect((await search('Enisa')).map((agent:{id:string})=>agent.id)).toEqual(['enisa'])
  expect(await search('%%')).toEqual([])
 })
})
