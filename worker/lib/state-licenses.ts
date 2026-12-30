import type { StateLicense } from '../../src/domain/state-licenses'

interface LicenseRow {
  business_name?: string
  business_address_1?: string
  business_address_2?: string
  business_city?: string
  business_state?: string
  business_zip?: string
  license_holder_name?: string
  license_number?: string
  license_type?: string
  license_expiration_date?: string
}

const individualTypes = ['REAL ESTATE SALESPERSON', 'ASSOCIATE BROKER', 'INDIVIDUAL BROKER']
const agencyTypes = ['CORPORATE BROKER', 'LIMITED LIABILITY BROKER', 'PARTNERSHIP BROKER', 'TRADENAME BROKER', 'INDIVIDUAL BROKER', 'REAL ESTATE BRANCH OFFICE', 'REAL ESTATE PRINCIPAL OFFICE']

export async function searchStateLicenses(url: URL): Promise<Response> {
  const query = (url.searchParams.get('q') || '').trim()
  const kind = url.searchParams.get('kind') || 'agent'
  if (query.length < 2 || query.length > 100 || !['agent', 'agency'].includes(kind)) {
    return Response.json({ success: false, error: 'Enter 2–100 characters and choose agent or agency.' }, { status: 400 })
  }
  // Escape SoQL string literals. contains treats percent and underscore literally.
  const terms = query.toUpperCase().split(/\s+/).map(term => term.replace(/'/g, "''"))
  const types = kind === 'agency' ? agencyTypes : individualTypes
  const fields = kind === 'agency' ? ['business_name', 'license_holder_name', 'license_number'] : ['license_holder_name', 'license_number']
  const upstream = new URL('https://data.ny.gov/resource/yg7h-zjbf.json')
  upstream.searchParams.set('$select', 'business_name,business_address_1,business_address_2,business_city,business_state,business_zip,license_holder_name,license_number,license_type,license_expiration_date')
  upstream.searchParams.set('$where', `license_type in (${types.map(type => `'${type}'`).join(',')}) AND (${fields.map(field => `(${terms.map(term => `contains(upper(${field}),'${term}')`).join(' AND ')})`).join(' OR ')})`)
  upstream.searchParams.set('$order', 'license_holder_name,license_number')
  upstream.searchParams.set('$limit', '25')
  try {
    const response = await fetch(upstream, { signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error('State license service unavailable')
    const rows = await response.json<LicenseRow[]>()
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' ||
      Object.values(row).some(value => typeof value !== 'string'))) throw new Error('Invalid state license response')
    const data: StateLicense[] = rows.filter(row => row.license_number).map(row => ({
      name: (kind === 'agency' ? row.business_name : row.license_holder_name) || row.license_holder_name || row.business_name || '',
      businessName: row.business_name || '',
      address: [row.business_address_1, row.business_address_2, row.business_city, [row.business_state, row.business_zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      licenseNumber: row.license_number!,
      licenseType: row.license_type || '',
      expirationDate: row.license_expiration_date?.slice(0, 10) || '',
    }))
    return Response.json({ success: true, data })
  } catch {
    return Response.json({ success: false, error: 'NY state license search is unavailable. Try again or enter the details manually.' }, { status: 502 })
  }
}
