import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchStateLicenses } from '../state-licenses'
import { licenseOutlineFields } from '../../../src/domain/state-licenses'

afterEach(() => vi.unstubAllGlobals())

describe('NY state license lookup', () => {
  it('searches safely and copies agency license facts without inventing contact data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json([{
      business_name: 'Example Realty', license_holder_name: 'Broker Name', license_number: '10991234567',
      license_type: 'CORPORATE BROKER', business_address_1: '12 Main St', business_address_2: 'Suite 2',
      business_city: 'Queens', business_state: 'NY', business_zip: '11379', license_expiration_date: '2028-01-01T00:00:00.000',
    }]))
    vi.stubGlobal('fetch', fetchMock)
    const url = new URL('https://test/api/state-licenses?kind=agency')
    url.searchParams.set('q', "O'Brien_%")
    const response = await searchStateLicenses(url)
    const { data } = await response.json()
    const upstream = fetchMock.mock.calls[0][0] as URL
    expect(upstream.origin).toBe('https://data.ny.gov')
    expect(upstream.searchParams.get('$where')).toContain("contains(upper(business_name),'O''BRIEN_%')")
    expect(upstream.searchParams.get('$where')).toContain("'CORPORATE BROKER'")
    expect(upstream.searchParams.get('$limit')).toBe('25')
    expect(data[0]).toMatchObject({ name: 'Example Realty', address: '12 Main St, Suite 2, Queens, NY 11379', expirationDate: '2028-01-01' })
    expect(licenseOutlineFields('listingAgency', data[0])).toEqual({
      listingAgencyName: 'Example Realty', listingAgencyAddress: '12 Main St, Suite 2, Queens, NY 11379', listingAgencyLicense: '10991234567',
    })
    expect(licenseOutlineFields('coSellingAgent', { ...data[0], name: 'NAME BROKER' })).toMatchObject({ coSellingAgentName: 'Broker Name', coSellingAgentLicense: '10991234567' })
  })

  it('searches individual licenses by name or license without substituting the business license', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json([{ license_holder_name: 'Test Agent', business_name: 'Example Realty', license_number: '10401234567', license_type: 'REAL ESTATE SALESPERSON' }]))
    vi.stubGlobal('fetch', fetchMock)
    const response = await searchStateLicenses(new URL('https://test/api/state-licenses?q=Test'))
    expect((await response.json()).data[0].name).toBe('Test Agent')
    const upstream = fetchMock.mock.calls[0][0] as URL
    expect(upstream.searchParams.get('$where')).toContain("'REAL ESTATE SALESPERSON'")
    expect(upstream.searchParams.get('$where')).not.toContain("'CORPORATE BROKER'")
  })

  it('rejects invalid input without querying the upstream service', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    for (const suffix of ['q=a', 'q=ab&kind=other', `q=${'a'.repeat(101)}`]) {
      expect((await searchStateLicenses(new URL(`https://test/api/state-licenses?${suffix}`))).status).toBe(400)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([null, {}, [{ license_number: 123 }]])('reports malformed upstream data as unavailable', async body => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)))
    expect((await searchStateLicenses(new URL('https://test/api/state-licenses?q=Test'))).status).toBe(502)
  })

  it('reports upstream failures without returning a misleading empty search', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')))
    expect((await searchStateLicenses(new URL('https://test/api/state-licenses?q=Test'))).status).toBe(502)
  })
})
