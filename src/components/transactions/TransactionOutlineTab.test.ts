import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, vi } from 'vitest'
import { printDealOutline, TransactionOutlineTab } from './TransactionOutlineTab'
const state=vi.hoisted(()=>({locked:0,role:'salesperson',type:'sale'}))
vi.mock('@/context/AuthContext',()=>({useAuth:()=>({user:{role:state.role}})}))
vi.mock('./TransactionContext',()=>({useTransactionDetail:()=>({data:{transaction:{type:state.type,is_locked:state.locked,financials_version:1,price:850000,parties_involved:JSON.stringify({sellingPrice:'100',buyerName:'Buyer',sellerName:'Seller',sellingAgentName:'Alex BuyerAgent',listingAgentName:'Sam ListingAgent',additionalBuyers:[{name:'Second Buyer'}],additionalSellers:[{name:'Second Seller'}]})}}})}))
describe('deal outline overview',()=>{
  it('keeps the print sheet active until a nonblocking dialog closes',()=>{
    const classes=new Set<string>(),events=new EventTarget()
    vi.stubGlobal('document',{title:'Workspace',body:{classList:{add:(name:string)=>classes.add(name),remove:(name:string)=>classes.delete(name)}}})
    vi.stubGlobal('window',{addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),print:vi.fn()})
    try{
      printDealOutline('Deal_Outline_Example')
      expect(classes.has('print-active-deal-sheet')).toBe(true)
      expect(document.title).toBe('Deal_Outline_Example')
      events.dispatchEvent(new Event('afterprint'))
      expect(classes.has('print-active-deal-sheet')).toBe(false)
      expect(document.title).toBe('Workspace')
    }finally{vi.unstubAllGlobals()}
  })
  it('shows side-by-side buyer and seller party columns, financial price, additional parties, and missing prompts',()=>{
    const html=renderToStaticMarkup(createElement(TransactionOutlineTab,{onEdit:()=>{},onFinancials:()=>{}}))
    expect(html).toContain('aria-label="Party of Buyer"')
    expect(html).toContain('aria-label="Party of Seller"')
    expect(html).toContain('Buyer Side')
    expect(html).toContain('Seller Side')
    expect(html).toContain('Alex BuyerAgent')
    expect(html).toContain('Sam ListingAgent')
    expect(html).toContain('$850,000')
    expect(html).toContain('Second Buyer')
    expect(html).toContain('Second Seller')
    expect(html).toContain('Buyer’s attorney missing')
    expect(html).toContain('Preview / Print')
    expect(html).not.toContain('>100<')
  })
  it('labels side-by-side columns as Tenant and Landlord for lease deals',()=>{
    state.type='lease'
    try{
      const html=renderToStaticMarkup(createElement(TransactionOutlineTab,{onEdit:()=>{},onFinancials:()=>{}}))
      expect(html).toContain('aria-label="Party of Tenant"')
      expect(html).toContain('aria-label="Party of Landlord"')
      expect(html).toContain('Tenant Side')
      expect(html).toContain('Landlord Side')
    }finally{state.type='sale'}
  })
  it('disables editing a locked deal for a salesperson',()=>{
    state.locked=1
    const html=renderToStaticMarkup(createElement(TransactionOutlineTab,{onEdit:()=>{},onFinancials:()=>{}}))
    expect(html).toContain('This deal is locked')
    expect(html).toMatch(/<button type="button" disabled=""[^>]*>Edit outline/)
    state.locked=0
  })
})
