import { describe, expect, it } from 'vitest'
import { matchingNetworkContacts, networkAttorneyFields, type NetworkOutlineContact } from './network-outline'

const attorney: NetworkOutlineContact = {
  id: 'attorney-1', name: 'Jane Smith', company: 'Smith Law', address: '12 Main St',
  email: 'jane@example.com', phone: '(718) 555-0100', fax: '718-555-0101',
}

describe('outline Network autocomplete', () => {
  it.each(['jane', 'SMITH LAW', 'law jane', 'jane@example', '7185550100'])('finds a saved contact with %s', query => {
    expect(matchingNetworkContacts([attorney], query)).toEqual([attorney])
  })
  it('requires two characters, supports manual entry, and limits suggestions', () => {
    expect(matchingNetworkContacts([attorney], 'j')).toEqual([])
    expect(matchingNetworkContacts([attorney], 'New Attorney')).toEqual([])
    expect(matchingNetworkContacts(Array.from({ length: 20 }, (_, i) => ({ ...attorney, id: String(i) })), 'Jane')).toHaveLength(8)
  })
  it('copies all saved attorney fields to the selected side', () => {
    expect(networkAttorneyFields('buyer', attorney)).toEqual({
      buyerAttorneyNetworkId: 'attorney-1', buyerAttorneyName: 'Jane Smith', buyerAttorneyFirm: 'Smith Law',
      buyerAttorneyAddress: '12 Main St', buyerAttorneyEmail: 'jane@example.com',
      buyerAttorneyPhone: '(718) 555-0100', buyerAttorneyFax: '718-555-0101',
    })
    expect(networkAttorneyFields('seller', attorney).sellerAttorneyName).toBe('Jane Smith')
  })
  it('clears missing details rather than retaining a previous attorney’s information', () => {
    expect(networkAttorneyFields('buyer', { id: 'new', name: 'Different Attorney' })).toMatchObject({
      buyerAttorneyFirm: '', buyerAttorneyAddress: '', buyerAttorneyEmail: '', buyerAttorneyPhone: '', buyerAttorneyFax: '',
    })
    expect(networkAttorneyFields('seller', { id: 'fallback', name: 'Attorney', telephone: '555-0123', poi: 'Office' })).toMatchObject({
      sellerAttorneyPhone: '555-0123', sellerAttorneyAddress: 'Office',
    })
  })
})
