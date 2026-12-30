import { editDealAgentName, dealAgentFields, type AgentTarget } from '../deal-agents'
import { describe, it, expect } from 'vitest'
import { licenseOutlineFields } from '../state-licenses'
describe('outline license display names', () => {
  it('formats an unambiguous NY surname-first name without changing the license facts', () => {
    const row = {
      name: 'SMITH JOHN',
      businessName: 'EXAMPLE REALTY LLC',
      address: '12 MAIN ST',
      licenseNumber: '10401234567',
      licenseType: 'REAL ESTATE SALESPERSON',
      expirationDate: '2028-01-01',
    }
    expect(licenseOutlineFields('sellingAgent', row)).toMatchObject({
      sellingAgentName: 'John Smith',
      sellingAgentLicense: row.licenseNumber,
      sellingAgentAddress: row.address,
    })
    expect(
      licenseOutlineFields('listingAgency', { ...row, name: row.businessName }).listingAgencyName
    ).toBe('EXAMPLE REALTY LLC')
  })
})

describe('agent display name corrections', () => {
  it.each<AgentTarget>(['sellingAgent', 'listingAgent', 'coSellingAgent', 'coListingAgent'])(
    'preserves selected facts for %s',
    (target) => {
      const original = {
        ...dealAgentFields(target, {
          id: 'person',
          name: 'SMITH JOHN',
          email: 'agent@example.test',
          phone: '9171111111',
          license: '10401234567',
          address: 'Business address',
          company: 'Agency',
          source: 'Workspace',
        }),
        [target + 'LicenseName']: 'SMITH JOHN',
        sellingAgencyName: 'Agency',
      }
      const edited = editDealAgentName(original, target, 'John Smith')
      expect(edited[target + 'Name']).toBe('John Smith')
      for (const key of Object.keys(original).filter((key) => key !== target + 'Name'))
        expect(edited[key]).toBe(original[key])
      expect(original[target + 'Name']).toBe('SMITH JOHN')
    }
  )
  it('formats comma-delimited and mixed-case NY registry names but preserves ambiguous compound order', () => {
    const base = {
      businessName: '',
      address: '',
      licenseNumber: '1040',
      licenseType: '',
      expirationDate: '',
    }
    expect(
      licenseOutlineFields('sellingAgent', { ...base, name: 'Abdullah Muhammad' }).sellingAgentName
    ).toBe('Muhammad Abdullah')
    expect(
      licenseOutlineFields('sellingAgent', { ...base, name: 'DE LA CRUZ, JUAN A' }).sellingAgentName
    ).toBe('Juan De La Cruz')
    expect(
      licenseOutlineFields('sellingAgent', { ...base, name: 'DE LA CRUZ JUAN' }).sellingAgentName
    ).toBe('De La Cruz Juan')
  })
})
