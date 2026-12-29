import { beforeEach,describe,it,expect,vi } from 'vitest'
vi.mock('../lib/auth',()=>({requireAuth:vi.fn(async()=>({tenantId:'tenant-a',userId:'agent-a',role:'salesperson'}))}))
vi.mock('../lib/permissions',()=>({can:vi.fn(async()=>true)}))
vi.mock('../lib/tenant',()=>({resolveTenantForHostname:vi.fn(async()=>({id:'tenant-a'}))}))
import { listingLiveRoute } from '../lib/listing-live-routes'
import { ListingEvents } from '../lib/listing-events'
const rooms:string[]=[]
const fetchRoom=vi.fn(async()=>new Response(null,{status:204}))
const env={INTERNAL_API_SECRET:'test-secret',LISTING_EVENTS:{idFromName:(name:string)=>name,get:(name:string)=>{rooms.push(name);return {fetch:fetchRoom}}}} as never
const published=vi.fn(async()=> 'listing-a')
beforeEach(()=>{rooms.length=0;vi.clearAllMocks()})
describe('listing change channels',()=>{
  it('requires service authentication and validates tenant and listing IDs for publishing',async()=>{
    for(const [secret,body,status] of [['wrong',{tenantId:'tenant-a',listingId:'l1'},401],['test-secret',{tenantId:'tenant-a'},400],['test-secret',{tenantId:'bad/tenant',listingId:'l1'},400]] as const){
      const response=await listingLiveRoute(new Request('https://workspace.test/api/internal/listing-change',{method:'POST',headers:{Authorization:`Bearer ${secret}`},body:JSON.stringify(body)}),env,published)
      expect(response.status).toBe(status)
    }
    expect(rooms).toEqual([])
  })
  it('invalidates only the private room for private-only changes',async()=>{
    await listingLiveRoute(new Request('https://workspace.test/api/internal/listing-change',{method:'POST',headers:{Authorization:'Bearer test-secret'},body:JSON.stringify({tenantId:'tenant-a',listingId:'l1'})}),env,published)
    expect(rooms).toEqual(['tenant-a:workspace'])
  })
  it('also invalidates public directories for a published, unpublished or deleted public listing',async()=>{
    await listingLiveRoute(new Request('https://workspace.test/api/internal/listing-change',{method:'POST',headers:{Authorization:'Bearer test-secret'},body:JSON.stringify({tenantId:'tenant-a',listingId:'l1',publicChanged:true,publicContentChanged:true})}),env,published)
    expect(rooms).toContain('tenant-a:public')
    expect(rooms).toContain('tenant-a:listing:l1')
  })
  it('rejects cross-origin socket connections before authorizing data',async()=>{
    const response=await listingLiveRoute(new Request('https://workspace.test/api/listings/live',{headers:{Origin:'https://attacker.test',Upgrade:'websocket'}}),env,published)
    expect(response.status).toBe(403);expect(rooms).toEqual([])
  })
  it('checks the public link or invitation before subscribing to a listing-specific room',async()=>{
    const url='https://workspace.test/api/public/listings/live?source='+encodeURIComponent('/api/public/listing-context/l1?inviteToken=capability')
    await listingLiveRoute(new Request(url,{headers:{Origin:'https://workspace.test',Upgrade:'websocket'}}),env,published)
    expect(published).toHaveBeenCalledWith('/api/public/listing-context/l1?inviteToken=capability')
    expect(rooms).toEqual(['tenant-a:listing:listing-a'])
    rooms.length=0
    const response=await listingLiveRoute(new Request(url,{headers:{Origin:'https://workspace.test',Upgrade:'websocket'}}),env,async()=>null)
    expect(response.status).toBe(404);expect(rooms).toEqual([])
  })
  it('broadcasts only a literal change signal and cannot accept client writes',async()=>{
    const send=vi.fn(),close=vi.fn()
    const room=new ListingEvents({getWebSockets:()=>[{send,close}]} as never,{} as never)
    await room.fetch(new Request('https://internal/',{method:'POST',body:'private data must never be forwarded'}))
    expect(send).toHaveBeenCalledWith('changed')
    room.webSocketMessage({close} as never)
    expect(close).toHaveBeenCalledWith(1008,'Read only')
  })
})

it('closes previously authorized public sockets after access or invitation changes',async()=>{
  const send=vi.fn(),close=vi.fn()
  const room=new ListingEvents({getWebSockets:()=>[{send,close}]} as never,{} as never)
  await room.fetch(new Request('https://internal/',{method:'POST',headers:{'X-Revoke':'1'}}))
  expect(send).toHaveBeenCalledWith('changed')
  expect(close).toHaveBeenCalledWith(1008,'Listing access changed')
})
