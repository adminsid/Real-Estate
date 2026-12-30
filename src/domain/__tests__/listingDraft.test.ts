import { describe, expect, test } from 'vitest'
import { listingDraftPayload, listingCreateError, LISTING_DRAFT_PROPERTY_TYPES, NEW_LISTING_PATH } from '../listingDraft'
describe('manual listing draft creation',()=>{
  test('creates the same sparse address payload for Listings and Operations, without city/ZIP/price or record IDs',()=>{
    const payload=listingDraftPayload({address:' 999 Unlisted Road, Unit 4 ',propertyType:'Residential'})
    expect(payload).toEqual({name:'999 Unlisted Road, Unit 4',propertyType:'Residential',data:{propertyType:'Residential',fullAddress:'999 Unlisted Road, Unit 4'}})
    expect(JSON.stringify(payload)).not.toContain('streetAddress')
  })
  test.each(LISTING_DRAFT_PROPERTY_TYPES)('uses Inventory’s canonical %s property type',propertyType=>{
    const payload=listingDraftPayload({address:'999 Unlisted Road',propertyType,price:' '})
    expect(payload.data.propertyType).toBe(propertyType)
    expect(payload.data).not.toHaveProperty('listPrice')
  })
  test('accepts a valid optional price and preserves the complete address when a short title is supplied',()=>{
    const payload=listingDraftPayload({address:'999 Unlisted Road',name:'A manual draft',propertyType:'Residential Condo',price:'500000',city:'',zip:''})
    expect(payload.name).toBe('A manual draft');expect(payload.data.listPrice).toBe(500000);expect(payload.data.fullAddress).toBe('999 Unlisted Road')
  })
  test.each(['0','-1','not a number','Infinity'])('rejects an entered invalid price %s',price=>{
    expect(()=>listingDraftPayload({address:'999 Unlisted Road',propertyType:'Residential',price})).toThrow('Asking price')
  })
  test('retains server field details and real service errors',()=>{
    expect(listingCreateError({error:'Invalid project payload',issues:[{path:'data.listPrice',message:'Must be positive'}]})).toBe('Asking price: Must be positive')
    expect(listingCreateError({error:'Forbidden'})).toBe('Forbidden')
  })
  test('targets the Listings page for both creation shortcuts',()=>expect(NEW_LISTING_PATH).toBe('/listings?action=add-listing'))
})
