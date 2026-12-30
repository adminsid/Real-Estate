import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import { CRMPropertyInquiries } from './CRMPropertyInquiries'
import type { Contact } from './crm-types'

const contact: Contact = {id:'c1',first_name:'Jamie',last_name:'Buyer',email:null,phone:null,type:'buyer',status:'prospect',source:'listing_inquiry',notes:null,tags:[],address:null,assigned_to:'a1',created_at:'2026-10-30',updated_at:'2026-10-30'}
const render = (value:Contact,compact=false) => renderToStaticMarkup(createElement(StaticRouter,{location:'/'},createElement(CRMPropertyInquiries,{contact:value,compact})))
describe('CRM inquiry property display',()=>{
  it('shows linked property labels with unit numbers and safely encoded listing IDs',()=>{
    const html=render({...contact,listing_inquiries:[{listing_id:'property/1',listing_address:'123 Main St #4B'},{listing_id:'property2',listing_address:'456 Other St'}]})
    expect(html).toContain('123 Main St #4B')
    expect(html).toContain('456 Other St')
    expect(html).toContain('/inventory/listings/property%2F1')
    expect(html).not.toContain('Prospect mailing address')
  })
  it('summarizes multiple properties on contact rows and omits the section for unrelated contacts',()=>{
    expect(render(contact)).toBe('')
    const html=render({...contact,listing_inquiries:[{listing_id:'l1',listing_address:'123 Main St'},{listing_id:'l2',listing_address:'Other property'}]},true)
    expect(html).toContain('Property inquiry: 123 Main St')
    expect(html).toContain('+ more')
  })
})
