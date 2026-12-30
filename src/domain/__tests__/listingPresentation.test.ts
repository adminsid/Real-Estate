import { describe, expect, it } from 'vitest'
import { getListingPresentation, resolveListingPresentationId } from '../listingPresentation'

describe('listing presentation profiles', () => {
  it.each([
    [{ propertyType: 'Residential', propertySubtype: 'Condominium' }, 'condo'],
    [{ propertyType: 'Residential', propertySubtype: 'Stock Cooperative' }, 'coop'],
    [{ propertyType: 'Residential Income', propertySubtype: 'Duplex' }, 'residential-income'],
    [{ propertyType: 'Rental' }, 'rental'],
    [{ propertyType: 'Land' }, 'land'],
    [{ propertyType: 'Commercial Sale' }, 'commercial-sale'],
    [{ propertyType: 'Commercial Lease' }, 'commercial-lease'],
    [{ propertyType: 'Business Opportunity' }, 'business-opportunity'],
  ])('selects the correct presentation for %o', (listing, expected) => {
    expect(resolveListingPresentationId(listing)).toBe(expected)
  })

  it('prioritizes condo charges without inventing unavailable facts', () => {
    const result = getListingPresentation({
      propertyType: 'Residential', propertySubtype: 'Condominium', price: 650000,
      bedrooms: 2, bathrooms: 2, raw: { data: { AssociationFee: 825 } },
    })
    expect(result.primaryFacts).toContainEqual({ id: 'common', label: 'Common Charges', value: '$825/mo' })
    expect(JSON.stringify(result)).not.toContain('Turn-Key')
    expect(result.primaryFacts.some((item) => item.id === 'taxes')).toBe(false)
  })

  it('uses rental-specific labels and disables mortgage affordability', () => {
    const result = getListingPresentation({ propertyType: 'Rental', price: 3200, availabilityDate: 'October 1' })
    expect(result.priceLabel).toBe('Monthly Rent')
    expect(result.primaryFacts[0]).toEqual({ id: 'rent', label: 'Monthly Rent', value: '$3,200/mo' })
    expect(result.showAffordability).toBe(false)
    expect(result.inquiryAction).toBe('Request Rental Showing')
  })

  it('surfaces investment facts for residential income property', () => {
    const result = getListingPresentation({ propertyType: 'Residential Income', numberOfUnitsTotal: 4, netOperatingIncome: 72000, capRate: 6.25 })
    expect(result.primaryFacts.map((item) => item.id)).toEqual(['units', 'noi', 'cap-rate'])
  })
})

describe('Inventory field naming and units',()=>{
  it.each([
    ['Residential Condo','condo'],['Residential Co-op','coop'],['Residential Multi 2-4','residential-income'],['Commercial Multi 5+','residential-income'],
  ])('recognizes the Inventory type %s',(propertyType,id)=>expect(resolveListingPresentationId({propertyType})).toBe(id))
  it('uses the actual source field names for systems, tax, zoning and community charges',()=>{
    const result=getListingPresentation({propertyType:'Residential Condo',heatingTypes:'Heat pump',coolingTypes:'Central Air',flooringTypes:'Hardwood',roofType:'Slate',sewerTypes:'Public',waterSourceTypes:'Public',taxesAnnual:12000,commonCharges:600,zoningCode:'R5'})
    const facts=result.sections.flatMap(section=>section.facts)
    for(const value of ['Heat pump','Central Air','Hardwood','Slate','Public','$12,000','R5'])expect(facts.some(fact=>fact.value===value)).toBe(true)
    expect(result.primaryFacts.find(fact=>fact.id==='common')?.value).toBe('$600/mo')
  })
  it('preserves acres and annual fee frequency rather than mislabelling them as square feet or monthly',()=>{
    expect(getListingPresentation({propertyType:'Land',lotSizeArea:2,lotSizeUnits:'Acres'}).primaryFacts.find(fact=>fact.id==='lot-area')?.value).toBe('2 acres')
    expect(getListingPresentation({propertyType:'Residential Condo',associationFee:1200,associationFeeFrequency:'Annually'}).primaryFacts.find(fact=>fact.id==='common')?.value).toBe('$1,200/yr')
  })
})
