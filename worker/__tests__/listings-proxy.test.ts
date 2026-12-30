/**
 * listings-proxy.test.ts
 * Regression tests for the gateway -> Inventory listings proxy.
 *
 * Covers:
 *   - Proxy targets the configured canonical Inventory origin.
 *   - Upstream non-JSON 4xx/5xx does not throw (no undefined helper crash).
 *   - Gateway returns structured JSON for upstream failures.
 *   - INTERNAL_API_SECRET Bearer header is sent to Inventory.
 *   - No raw browser Cookie header is forwarded to Inventory.
 *   - Successful upstream JSON is passed through.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import handler from '../index'
import { signJWT } from '../lib/crypto'
import { getListingStreet, formatListingStatus } from '../../src/domain/listingDisplay'
import { matchListingStatus } from '../../src/pages/inventory/MLS'

const TEST_JWT_SECRET = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'
const TEST_INTERNAL_SECRET = 'test-internal-secret-value-do-not-share'
const INVENTORY_ORIGIN = 'https://inventory.primeamericarealestate.com'

// ── Helpers ──────────────────────────────────────────────────────────────────

async function createSessionCookie(userId: string, tenantId: string, role: string): Promise<string> {
  const jwt = await signJWT({ userId, tenantId, role }, TEST_JWT_SECRET)
  return `re_session=${encodeURIComponent(jwt)}`
}

function makeEnv(overrides: Record<string, any> = {}) {
  return {
    __STATIC_CONTENT: {},
    DB: {
      prepare: (query: string) => ({
        bind: (...params: any[]) => ({
          first: async () => query === 'SELECT role FROM users WHERE id=? AND tenant_id=? AND is_active=1' && params[0] === 'u1' && params[1] === 't1' ? {role:'admin'} : null,
          all: async () => ({ results: [] }),
          run: async () => ({}),
        }),
      }),
    } as unknown as any,
    EMAIL_TOKENS_KV: {
      get: async () => null,
      put: async () => {},
      delete: async () => {},
    } as unknown as any,
    EMAIL: { send: async () => {} },
    JWT_SECRET: TEST_JWT_SECRET,
    INTERNAL_API_SECRET: TEST_INTERNAL_SECRET,
    APP_NAME: 'Test',
    APP_ENV: 'test',
    APP_BASE_URL: 'https://workspace.primeamericany.com',
    FROM_EMAIL: 'test@example.com',
    INVENTORY_WORKER_URL: INVENTORY_ORIGIN,
    CRM: {} as any,
    TRANSACTIONS: {} as any,
    ASSETS_BUCKET: {} as any,
    ANALYTICS: {} as any,
    ...overrides,
  }
}

function makeCtx(): ExecutionContext {
  return {
    waitUntil: async () => {},
    passThroughOnException: () => {},
  } as unknown as ExecutionContext
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('Listings proxy — /api/listings', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('streams an Inventory photo archive back to Workspace', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('zip bytes', {
      headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="listing-photos.zip"' },
    }))
    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const path = '/api/listings/listing-1/photos/download'
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com' + path, {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'all' }),
    }), makeEnv(), makeCtx())
    expect(vi.mocked(globalThis.fetch).mock.calls[0][0]).toBe(INVENTORY_ORIGIN + path)
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="listing-photos.zip"')
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(await response.text()).toBe('zip bytes')
  })

  it.each([201, 400])('preserves manual listing creation payloads and upstream %s responses', async (status) => {
    const payload = { name: '999 Unlisted Road', propertyType: 'Residential', data: { fullAddress: '999 Unlisted Road' } }
    const result = status === 201
      ? { id: 'manual-listing', ...payload }
      : { error: 'Invalid project payload', issues: [{ path: 'data.listPrice', message: 'Number must be greater than 0' }] }
    const upstream = vi.fn().mockResolvedValue(Response.json(result, { status }))
    globalThis.fetch = upstream
    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com/api/listings', {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }), makeEnv(), makeCtx())
    expect(response.status).toBe(status)
    expect(await response.json()).toEqual(result)
    expect(upstream).toHaveBeenCalledTimes(1)
    expect(await new Response(upstream.mock.calls[0][1].body).json()).toEqual(payload)
  })

  it.each(['draft', 'pending_review', 'approved'])('keeps Active Inventory records in the Workspace Active view with %s approval', async (approvalStatus) => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({
      listings: [{
        id: 'l-active', name: 'Active Inventory Listing', status: 'active',
        listingStatus: 'active', approvalStatus, data: { listingStatus: 'Active' },
      }],
    }))

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    }), makeEnv(), makeCtx())
    expect(response.status).toBe(200)
    const { listings } = await response.json() as any
    expect(listings[0].approval_status).toBe(approvalStatus)
    expect(listings.filter((listing: any) => matchListingStatus(listing, 'active')).map((listing: any) => listing.id)).toEqual(['l-active'])
    expect(listings.filter((listing: any) => matchListingStatus(listing, 'draft'))).toEqual([])
  })

  it('preserves server directory pagination metadata',async()=>{
    const upstream=vi.fn().mockResolvedValue(Response.json({listings:[{id:'l1',name:'Verified listing',status:'active',data:{}}],total:43,page:2,limit:20}));globalThis.fetch=upstream
    const cookie=await createSessionCookie('u1','t1','admin')
    const response=await handler.fetch(new Request('https://workspace.primeamericany.com/api/listings?directory=1&page=2&limit=20',{headers:{Cookie:cookie}}),makeEnv(),makeCtx())
    const body=await response.json()
    expect(body).toMatchObject({total:43,page:2,limit:20})
    expect(body.listings[0]).not.toHaveProperty('raw')
    expect(new URL(String(upstream.mock.calls[0][0])).searchParams.get('directory')).toBe('1')
  })

  it('targets the configured canonical Inventory origin', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ listings: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(200)

    const lastCall = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1] as any
    const url = lastCall[0] as string
    expect(url).toBe(`${INVENTORY_ORIGIN}/api/listings`)
  })

  it('sends INTERNAL_API_SECRET Bearer header to Inventory', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ listings: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(200)

    const lastCall = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1] as any
    const headers = lastCall[1]?.headers as Record<string, string>
    expect(headers?.Authorization).toBe(`Bearer ${TEST_INTERNAL_SECRET}`)
  })

  it('does NOT forward raw browser Cookie header to Inventory', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ listings: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie, 'X-Custom': 'keep-me' },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(200)

    const lastCall = fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1] as any
    const headers = lastCall[1]?.headers as Record<string, string>
    expect(headers?.Cookie).toBeUndefined()
    expect(headers?.['X-Custom']).toBeUndefined()
  })

  it('returns structured JSON for upstream non-JSON 404 without throwing', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('error code: 1042', {
        status: 404,
        headers: { 'Content-Type': 'text/plain' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body).toEqual({
      success: false,
      error: 'Listing service is temporarily unavailable',
    })
  })

  it('returns structured JSON for upstream non-JSON 502 without throwing', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('<html>Bad Gateway</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body).toEqual({
      success: false,
      error: 'Listing service is temporarily unavailable',
    })
  })

  it('returns structured JSON when upstream JSON parse fails', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response('not-json', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body).toEqual({
      success: false,
      error: 'Listing service returned invalid response',
    })
  })

  it('returns structured JSON when upstream fetch throws', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body).toEqual({
      success: false,
      error: 'Failed to connect to listing service',
    })
  })

  it('normalizes and passes through successful Inventory JSON response', async () => {
    const upstreamPayload = {
      listings: [
        { id: 'l1', name: 'Test Listing', data: { listPrice: 999000, city: 'NY', bedroomsTotal: 3 } },
      ],
    }
    const expectedNormalized = {
      id: 'l1',
      address: 'Test Listing',
      unitNumber: null,
      city: 'NY',
      state: '',
      zip: null,
      price: 999000,
      status: '',
      type: '',
      propertyType: '',
      bedrooms: 3,
      bathrooms: null,
      sqft: null,
      description: '',
      heroMediaUrl: null,
      listingAgentEmail: null,
      listingAgentName: null,
      listingAgentPhone: null,
      listingAgentBrokerage: null,
      lotSize: null,
      yearBuilt: null,
      propertySubtype: '',
      mlsNumber: '',
      neighborhood: '',
      county: '',
      mlsAreaMajor: '',
      mlsAreaMinor: '',
      schoolDistrict: '',
      elementarySchool: '',
      middleOrJuniorSchool: '',
      highSchool: '',
      latitude: null,
      longitude: null,
      onMarketDate: null,
      media: [],
      approval_status: null,
      publication_status: null,
      assigned_to: null,
      isArchived: false,
      createdAt: null,
      updatedAt: null,
      documents: [],
      virtualTourUrl: null,
      presentation: expect.objectContaining({ primaryFacts:[{id:'price',label:'Asking Price',value:'$999,000'},{id:'beds',label:'Bedrooms',value:'3'}] }),
      createdBy: null,
      editUrl: 'https://inventory.primeamericarealestate.com/listings/l1',
      readOnlyUrl: null,
      editToken: null,
      inviteOnlyToken: null,
    }
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(upstreamPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/json')
    const body = await res.json()
    expect(body).toEqual({ listings: [expectedNormalized] })
  })

  it('normalizes authenticated detail GET and returns structured fields', async () => {
    const upstreamBundle = {
      id: 'l1',
      name: '123 Main St, Brooklyn, NY',
      status: 'active',
      data: {
        listPrice: 850000,
        city: 'Brooklyn',
        stateOrProvince: 'NY',
        postalCode: '11201',
        bedroomsTotal: 2,
        bathroomsTotalInteger: 1,
        livingArea: 900,
        publicRemarks: 'Charming brownstone',
        streetNumber: '123',
        streetName: 'Main',
        streetSuffix: 'St',
      },
      heroMediaUrl: '/media/hero.jpg',
    }
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(upstreamBundle), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings/l1', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.id).toBe('l1')
    expect(body.address).toBe('123 Main St')
    expect(body.price).toBe(850000)
    expect(body.city).toBe('Brooklyn')
    expect(body.state).toBe('NY')
    expect(body.zip).toBe('11201')
    expect(body.bedrooms).toBe(2)
    expect(body.bathrooms).toBe(1)
    expect(body.sqft).toBe(900)
    expect(body.description).toBe('Charming brownstone')
    expect(body.heroMediaUrl).toBe('/media/hero.jpg')
  })

  it('keeps the address empty when source address data is missing', async () => {
    const upstreamPayload = {
      listings: [{ id: 'l2', data: {} }],
    }
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(upstreamPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    const body = await res.json()
    expect(body.listings[0].address).toBe('')
    expect(body.listings[0].price).toBeNull()
  })

  it('returns 401 for unauthenticated requests', async () => {
    globalThis.fetch = vi.fn()

    const request = new Request('https://workspace.primeamericany.com/api/listings')
    const res = await handler.fetch(request, makeEnv(), makeCtx())
    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.success).toBe(false)
    expect(body.error).toMatch(/Unauthorized/i)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('does not leak INTERNAL_API_SECRET in error responses', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new Error('network error'))
    globalThis.fetch = fetchSpy

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const request = new Request('https://workspace.primeamericany.com/api/listings', {
      headers: { Cookie: cookie },
    })

    const res = await handler.fetch(request, makeEnv(), makeCtx())
    const bodyText = await res.text()
    expect(bodyText).not.toContain(TEST_INTERNAL_SECRET)
  })
  it('forwards the authenticated member email for Inventory ownership checks instead of browser-supplied identity',async()=>{
    const db={prepare:(sql:string)=>({bind:()=>({first:async()=>sql.includes('SELECT role FROM users')?{role:'salesperson'}:sql.includes('SELECT professional_license_id,email')?{professional_license_id:'license-current',email:'selected@verified.test'}:null,all:async()=>({results:[]})})})}
    const spy=vi.fn(async()=>Response.json({id:'l1',name:'Listing',data:{}}));globalThis.fetch=spy
    const cookie=await createSessionCookie('u1','t1','salesperson')
    const response=await handler.fetch(new Request('https://workspace.primeamericany.com/api/listings/l1',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'application/json','X-User-Email':'attacker@elsewhere.test'},body:'{}'}),makeEnv({DB:db}),makeCtx())
    expect(response.status).toBe(200)
    const headers=spy.mock.calls[0][1].headers
    expect(headers['X-User-Email']).toBe('selected@verified.test')
    expect(headers['X-User-License-Id']).toBe('license-current')
    expect(headers['X-User-Id']).toBe('u1')
  })

})

describe('Public Listing DTO security', () => {
  const originalFetch = globalThis.fetch
  afterEach(() => {
    vi.unstubAllGlobals()
    globalThis.fetch = originalFetch
  })

  const ALLOWED_PUBLIC_KEYS = [
    'id', 'address', 'unitNumber', 'city', 'state', 'zip', 'price', 'status',
    'type', 'propertyType', 'bedrooms', 'bathrooms', 'sqft',
    'description', 'heroMediaUrl', 'media', 'presentation', 'virtualTourUrl',
    'listingAgentEmail', 'listingAgentName', 'listingAgentPhone', 'listingAgentBrokerage',
    'lotSize', 'yearBuilt', 'propertySubtype', 'mlsNumber', 'neighborhood',
    'county', 'mlsAreaMajor', 'mlsAreaMinor', 'schoolDistrict',
    'elementarySchool', 'middleOrJuniorSchool', 'highSchool',
    'latitude', 'longitude', 'onMarketDate',
  ]

  function makeUpstreamListing(overrides: Record<string, any> = {}) {
    return {
      id: 'l1',
      name: '123 Main St',
      status: 'active',
      data: {
        listPrice: 850000,
        city: 'Brooklyn',
        stateOrProvince: 'NY',
        postalCode: '11201',
        bedroomsTotal: 2,
        bathroomsTotalInteger: 1,
        livingArea: 900,
        publicRemarks: 'Charming brownstone',
      },
      heroMediaUrl: '/media/hero.jpg',
      media: [
        { id: 'm1', mediaUrl: '/media/1.jpg', caption: 'Front', orderIndex: 0, type: 'image', secretToken: 'abc123' },
      ],
      ...overrides,
    }
  }

  function makePublicEnv() {
    const env=makeEnv()
    const prepare=env.DB.prepare
    env.DB.prepare=(sql:string)=>sql.includes('FROM tenants')?{bind:()=>({first:async()=>({id:'t1'})})}:prepare(sql)
    return env
  }

  it.each([
    ['/api/public/listings', false],
    ['/api/public/listings/l1', false],
    ['/api/public/listings/l1?inviteToken=token-123', true],
  ])('preserves the unit number through %s into the preview heading', async (path, invited) => {
    const upstream = makeUpstreamListing({ data: { unitNumber: '4B', city: 'Brooklyn', stateOrProvince: 'NY' } })
    globalThis.fetch = vi.fn(async () => Response.json(invited ? upstream : { listings: [upstream] }))
    const response = await handler.fetch(new Request(`https://workspace.primeamericany.com${path}`), makePublicEnv(), makeCtx())
    const body = await response.json()
    const listing = Array.isArray(body.data) ? body.data[0] : body.data
    expect(listing.unitNumber).toBe('4B')
    expect(getListingStreet(listing)).toBe('123 Main St #4B')
    expect(listing).not.toHaveProperty('raw')
  })

  it.each(['under_contract', 'pending', 'sold', 'rented'])('opens a still-published %s listing by ID', async (status) => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const target = new URL(String(input))
      const listings = target.searchParams.get('status') === 'all' ? [makeUpstreamListing({ status })] : []
      return Response.json({ listings })
    })
    globalThis.fetch = fetchSpy
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com/api/public/listings/l1'), makePublicEnv(), makeCtx())
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.data.status).toBe(status)
    expect(formatListingStatus(body.data.status)).toBe(status === 'under_contract' ? 'Under Contract' : status[0].toUpperCase() + status.slice(1))
    expect(new URL(String(fetchSpy.mock.calls[0][0])).pathname).toBe('/api/external/listings')
  })

  it('public list response never contains raw', async () => {
    const upstream = [makeUpstreamListing()]
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ listings: upstream }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    globalThis.fetch = fetchSpy

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings'),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data)).toBe(true)
    for (const item of body.data) {
      expect(item).not.toHaveProperty('raw')
      expect(item).not.toHaveProperty('secretToken')
    }
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(`${INVENTORY_ORIGIN}/api/external/listings?tenant_id=t1`)
  })

  it('scopes public browsing by hostname before the upstream limit',async()=>{
    const spy=vi.fn().mockResolvedValue(Response.json({listings:[]}));globalThis.fetch=spy
    const response=await handler.fetch(new Request('https://workspace.primeamericany.com/api/public/listings?limit=6'),makePublicEnv(),makeCtx())
    expect(response.status).toBe(200)
    const upstream=new URL(String(spy.mock.calls[0][0]))
    expect(upstream.searchParams.get('tenant_id')).toBe('t1')
    expect(upstream.searchParams.get('limit')).toBe('6')
  })

  it('public detail response never contains raw', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(makeUpstreamListing()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings/l1'),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(body.data).not.toHaveProperty('raw')
    expect(body.data).not.toHaveProperty('secretToken')
  })

  it('public list response contains only allowlisted keys', async () => {
    const upstream = [makeUpstreamListing()]
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ listings: upstream }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings'),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    const item = body.data[0]
    const actualKeys = Object.keys(item).sort()
    expect(actualKeys).toEqual(ALLOWED_PUBLIC_KEYS.sort())
  })

  it('public detail response contains only allowlisted keys', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(makeUpstreamListing()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings/l1'),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    const item = body.data
    const actualKeys = Object.keys(item).sort()
    expect(actualKeys).toEqual(ALLOWED_PUBLIC_KEYS.sort())
  })

  it('preserves safe location, area, and education fields needed by lead views', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      Response.json(makeUpstreamListing({
        data: {
          listPrice: 850000,
          city: 'Queens',
          stateOrProvince: 'NY',
          postalCode: '11377',
          latitude: 40.743,
          longitude: -73.902,
          county: 'Queens',
          mlsAreaMajor: 'Woodside',
          mlsAreaMinor: 'Queens 02',
          schoolDistrict: 'District 30',
          elementarySchool: 'PS 11',
          middleOrJuniorSchool: 'IS 125',
          highSchool: 'William Cullen Bryant High School',
        },
      }))
    )

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings/l1'),
      makePublicEnv(),
      makeCtx(),
    )
    const body = await res.json()

    expect(body.data).toMatchObject({
      latitude: 40.743,
      longitude: -73.902,
      county: 'Queens',
      mlsAreaMajor: 'Woodside',
      mlsAreaMinor: 'Queens 02',
      schoolDistrict: 'District 30',
      elementarySchool: 'PS 11',
      middleOrJuniorSchool: 'IS 125',
      highSchool: 'William Cullen Bryant High School',
    })
  })

  it('does not expose saved map settings for an unavailable public listing',async()=>{
    globalThis.fetch=vi.fn().mockResolvedValue(Response.json({listings:[]}))
    const response=await handler.fetch(new Request('https://workspace.primeamericany.com/api/public/listings/private-id/map-settings'),makePublicEnv(),makeCtx())
    expect(response.status).toBe(404)
  })

  it('treats an empty saved amenity category list as show all for an available listing', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ listings:[makeUpstreamListing()] }))
    const env = makePublicEnv()
    env.DB = {
      prepare: () => ({
        bind: () => ({
          first: async () => ({ lat: 40.743, lng: -73.902, categories: '[]' }),
        }),
      }),
    } as any

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings/l1/map-settings'),
      env,
      makeCtx(),
    )
    expect(await res.json()).toMatchObject({ success: true, data: { categories: null } })
  })

  it('loads public amenities through a server-side GET request and reports provider availability', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(Response.json({
      elements: [{ type: 'node', id: 1, lat: 40.744, lon: -73.901, tags: { amenity: 'school', name: 'PS 11' } }],
    }))
    globalThis.fetch = fetchSpy

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/amenities?lat=40.743&lng=-73.902&radius=1000'),
      makePublicEnv(),
      makeCtx(),
    )
    const body = await res.json()

    expect(body).toMatchObject({ available: true, elements: [{ id: 1 }] })
    expect(fetchSpy.mock.calls[0][0]).toContain('https://overpass-api.de/api/interpreter?data=')
    expect(fetchSpy.mock.calls[0][1]).not.toHaveProperty('method', 'POST')
  })

  it('uses the request execution context when caching successful amenity responses', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({
      elements: [{ type: 'node', id: 1, lat: 40.744, lon: -73.901, tags: { amenity: 'school', name: 'PS 11' } }],
    }))
    const cachePut = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('caches', {
      default: {
        match: vi.fn().mockResolvedValue(undefined),
        put: cachePut,
      },
    })
    const waitUntil = vi.fn()
    const ctx = { waitUntil, passThroughOnException: vi.fn() } as unknown as ExecutionContext

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/amenities?lat=40.743&lng=-73.902&radius=1000'),
      makePublicEnv(),
      ctx,
    )

    expect(res.status).toBe(200)
    expect(cachePut).toHaveBeenCalledOnce()
    expect(waitUntil).toHaveBeenCalledOnce()
  })

  it('falls back to the official NYC Facilities Database when Overpass is unavailable', async () => {
    const fetchSpy = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const requestUrl = String(input)
      if (requestUrl.startsWith('https://data.cityofnewyork.us/resource/ji82-xba5.json')) {
        return Response.json([{
          uid: 'school-1',
          facname: 'PS 11 Kathryn Phelan',
          facdomain: 'EDUCATION, CHILD WELFARE, AND YOUTH',
          facgroup: 'EDUCATION',
          facsubgrp: 'PUBLIC K-12 SCHOOLS',
          factype: 'ELEMENTARY SCHOOL - PUBLIC',
          latitude: '40.744',
          longitude: '-73.901',
        }])
      }
      return new Response('Unavailable', { status: 503 })
    })
    globalThis.fetch = fetchSpy

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/amenities?lat=40.743&lng=-73.902&radius=1000'),
      makePublicEnv(),
      makeCtx(),
    )
    const body = await res.json()

    expect(body).toMatchObject({
      available: true,
      elements: [{
        type: 'nyc_facility',
        id: 'school-1',
        lat: 40.744,
        lon: -73.901,
        tags: {
          name: 'PS 11 Kathryn Phelan',
          amenity: 'school',
          facility_type: 'ELEMENTARY SCHOOL - PUBLIC',
        },
      }],
    })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('scrubs media metadata to safe fields only', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify(
          makeUpstreamListing({
            media: [
              { id: 'm1', mediaUrl: '/media/1.jpg', caption: 'Front', orderIndex: 0, type: 'image', secretToken: 'abc123', internalPath: '/private/bucket' },
            ],
          })
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings/l1'),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    const media = body.data.media
    expect(media).toHaveLength(1)
    expect(media[0]).toEqual({
      id: 'm1',
      mediaUrl: '/media/1.jpg',
      caption: 'Front',
      orderIndex: 0,
      type: 'image',
    })
    expect(media[0]).not.toHaveProperty('secretToken')
    expect(media[0]).not.toHaveProperty('internalPath')
  })

  it('authenticated list response also strips raw', async () => {
    const upstream = [makeUpstreamListing()]
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ listings: upstream }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/listings', {
        headers: { Cookie: cookie },
      }),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    expect(Array.isArray(body.listings)).toBe(true)
    for (const item of body.listings) {
      expect(item).not.toHaveProperty('raw')
      expect(item).not.toHaveProperty('secretToken')
    }
  })

  it('authenticated detail response also strips raw', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(makeUpstreamListing()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    )

    const cookie = await createSessionCookie('u1', 't1', 'admin')
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/listings/l1', {
        headers: { Cookie: cookie },
      }),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    expect(body).not.toHaveProperty('raw')
    expect(body).not.toHaveProperty('secretToken')
  })

  it('missing optional fields retain intentional fallbacks', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          listings: [{ id: 'l-empty', data: {} }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings'),
      makePublicEnv(),
      makeCtx()
    )
    const body = await res.json()
    const item = body.data[0]
    expect(item.address).toBe('')
    expect(item.price).toBeNull()
    expect(item.city).toBe('')
    expect(item.state).toBe('')
    expect(item.zip).toBeNull()
    expect(item.bedrooms).toBeNull()
    expect(item.bathrooms).toBeNull()
    expect(item.sqft).toBeNull()
    expect(item.description).toBe('')
    expect(item.heroMediaUrl).toBeNull()
    expect(item.media).toEqual([])
  })

  it('opens an invite-only listing through its share token', async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const target = String(input)
      if (target.includes('/api/shared/invite/l-invite/token-123')) {
        return Response.json(makeUpstreamListing({ id: 'l-invite' }))
      }
      return Response.json({ listings: [] })
    })
    globalThis.fetch = fetchSpy

    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/public/listings/l-invite?inviteToken=token-123'),
      makePublicEnv(),
      makeCtx()
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ success: true, data: { id: 'l-invite' } })
    expect(fetchSpy).toHaveBeenCalledWith(
      `${INVENTORY_ORIGIN}/api/shared/invite/l-invite/token-123`,
      expect.anything(),
    )
  })
  it.each(['application/pdf', 'image/png'])('keeps a plan-only %s listing out of the photo hero', async type => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ listings: [makeUpstreamListing({
      heroMediaUrl: '', media: [{ id: 'plan', mediaUrl: '/api/media/l1/plan', type, role: 'floorplan' }],
    })] }))
    const response = await handler.fetch(new Request('https://workspace.primeamericany.com/api/public/listings'), makePublicEnv(), makeCtx())
    const listing = (await response.json()).data[0]
    expect(listing.heroMediaUrl).toBeNull()
    expect(listing.media[0]).toMatchObject({ type, role: 'floorplan' })
  })
  it('refreshes every source-owned field group from the complete record, preserving media order and safe extra facts', async () => {
    let version=1
    globalThis.fetch=vi.fn(async()=>Response.json({listings:[makeUpstreamListing({
      name:'Updated address '+version,propertyType:'Residential Condo',
      data:{fullAddress:'Updated address '+version,listPrice:version*100000,bedroomsTotal:version,bathroomsFull:version,heatingTypes:'System '+version,schoolDistrict:'District '+version,latitude:0,longitude:-73,virtualTourUrl:'https://tour.test/'+version},
      media:[{id:'m'+version,mediaUrl:'/photo'+version+'.jpg',sortOrder:version,mediaType:'image/jpeg'}],
      propertyDetails:[{title:'Complete property facts',facts:[{id:'poolYN',label:'Pool',value:version===1?'Yes':'No'}]}],
    })]}))
    const read=async()=>{const response=await handler.fetch(new Request('https://workspace.primeamericany.com/api/public/listings'),makePublicEnv(),makeCtx());expect(response.headers.get('Cache-Control')).toBe('no-store');return (await response.json()).data[0]}
    const first=await read();version=2;const latest=await read()
    expect(latest).toMatchObject({address:'Updated address 2',price:200000,bedrooms:2,bathrooms:2,schoolDistrict:'District 2',latitude:0,virtualTourUrl:'https://tour.test/2',media:[{id:'m2',mediaUrl:'/photo2.jpg',orderIndex:2}],propertyDetails:[{facts:[{id:'poolYN',value:'No'}]}]})
    expect(latest.presentation.sections.flatMap((section:any)=>section.facts)).toContainEqual({id:'heating',label:'Heating',value:'System 2'})
    expect(first.propertyDetails[0].facts[0].value).toBe('Yes')
    expect(latest).not.toHaveProperty('raw')
  })

})
