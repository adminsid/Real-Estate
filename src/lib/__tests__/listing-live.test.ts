import { afterEach,beforeEach,describe,it,expect,vi } from 'vitest'
import { createListingLive } from '../listing-live'
let visible=true,online=true,stop:(()=>void)|undefined
const changed=vi.fn()
class Socket {
  static instances:Socket[]=[]
  readyState=1
  onopen?:()=>void;onmessage?:(event:{data:string})=>void;onerror?:()=>void;onclose?:()=>void
  send=vi.fn();close=vi.fn(()=>this.onclose?.())
  constructor(readonly url:URL){Socket.instances.push(this)}
}
let win:EventTarget,doc:EventTarget
beforeEach(()=>{
  vi.useFakeTimers();Socket.instances=[];visible=true;online=true;changed.mockReset()
  win=Object.assign(new EventTarget(),{location:{href:'https://workspace.test/inventory/mls'}});doc=new EventTarget()
  Object.defineProperty(doc,'visibilityState',{get:()=>visible?'visible':'hidden'})
  vi.stubGlobal('window',win);vi.stubGlobal('document',doc);vi.stubGlobal('navigator',{get onLine(){return online}});vi.stubGlobal('WebSocket',Socket)
})
afterEach(()=>{stop?.();vi.useRealTimers();vi.unstubAllGlobals()})
describe('live listing reconciliation',()=>{
  it('refetches complete records immediately after a change hint and batches save bursts',async()=>{
    stop=createListingLive(false,changed)
    const socket=Socket.instances[0]
    expect(socket.url.href).toBe('wss://workspace.test/api/listings/live')
    socket.onmessage?.({data:'changed'});socket.onmessage?.({data:'changed'});socket.onmessage?.({data:'private data'})
    await vi.advanceTimersByTimeAsync(100)
    expect(changed).toHaveBeenCalledOnce()
  })
  it('reconciles on reconnection and periodically after a missed delivery',async()=>{
    stop=createListingLive(true,changed,'/api/public/listing-context/l1')
    expect(Socket.instances[0].url.searchParams.get('source')).toBe('/api/public/listing-context/l1')
    Socket.instances[0].onopen?.();await vi.advanceTimersByTimeAsync(100)
    expect(changed).toHaveBeenCalledTimes(1)
    Socket.instances[0].onclose?.();await vi.advanceTimersByTimeAsync(1000)
    expect(Socket.instances.length).toBe(2)
    Socket.instances[1].onopen?.();await vi.advanceTimersByTimeAsync(100)
    expect(changed).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(30000)
    expect(changed).toHaveBeenCalledTimes(3)
  })
  it('pauses hidden/offline and resumes with a fresh read without losing lifecycle cleanup',async()=>{
    stop=createListingLive(false,changed)
    visible=false;doc.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60000);expect(changed).not.toHaveBeenCalled()
    visible=true;online=false;win.dispatchEvent(new Event('focus'))
    expect(Socket.instances.length).toBe(1)
    online=true;win.dispatchEvent(new Event('online'));await vi.advanceTimersByTimeAsync(100)
    expect(changed).toHaveBeenCalledOnce();expect(Socket.instances.length).toBe(2)
    stop();await vi.advanceTimersByTimeAsync(60000);expect(changed).toHaveBeenCalledOnce()
  })
})
