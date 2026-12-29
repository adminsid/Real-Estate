import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
vi.mock('@cloudflare/kv-asset-handler', () => {
  class NotFoundError extends Error {}
  return {
    NotFoundError,
    getAssetFromKV: vi.fn(async ({ request }: { request: Request }) => {
      if (new URL(request.url).pathname === '/index.html')
        return new Response(
          '<html><head><title>Workspace</title></head><body><div id="root"></div></body></html>'
        )
      throw new NotFoundError()
    }),
  }
})
import handler from '../index'
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext
const raw = {
  id: 'listing1',
  tenantId: 'tenant1',
  name: '35 Verified Street',
  publicationStatus: 'public',
  approvalStatus: 'approved',
  createdBy: 'agent1',
  access: { editToken: 'PRIVATE-EDIT-TOKEN' },
  data: {
    listAgentUserId: 'agent1',
    publicRemarks: 'Bright rooms </script><img src=x onerror=alert(1)>',
    listPrice: 850000,
    streetName: 'Verified Street',
    accessVisibility: 'Public',
  },
  media: [],
}
afterEach(() => vi.unstubAllGlobals())
let env: any
beforeEach(() => {
  const { sqlite, db } = sqliteD1()
  sqlite.exec(`CREATE TABLE tenants(id TEXT,name TEXT,slug TEXT,plan TEXT); INSERT INTO tenants VALUES('tenant1','Verified Brokerage','verified','pro');
    CREATE TABLE tenant_hostnames(tenant_id TEXT,hostname TEXT,verified INTEGER); INSERT INTO tenant_hostnames VALUES('tenant1','workspace.test',1);
    CREATE TABLE users(id TEXT,tenant_id TEXT,name TEXT,email TEXT,phone TEXT,avatar_url TEXT,license_number TEXT,role TEXT,is_active INTEGER);
    INSERT INTO users VALUES('agent1','tenant1','Original Agent','agent@verified.test','718-886-4321','/agent.png','123','salesperson',1);`)
  sqlite.exec('ALTER TABLE users ADD COLUMN professional_license_id TEXT')
  env = {
    DB: db,
    INVENTORY_WORKER_URL: 'https://inventory.test',
    INTERNAL_API_SECRET: 'internal-secret',
    __STATIC_CONTENT: {},
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      new URL(url).pathname === '/api/external/listings'
        ? Response.json({ listings: [raw] })
        : Response.json(raw)
    )
  )
})
describe('listing first-page loading', () => {
  it('serves workspace HTML without waiting on a public Inventory lookup', async () => {
    const response = await handler.fetch(
      new Request('https://workspace.test/inventory/listings/listing1'),
      env,
      ctx
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('<title>Workspace</title>')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('embeds the already-validated public context and preloads the hero without caching invitation data', async () => {
    const response = await handler.fetch(
      new Request('https://workspace.test/public/listings/listing1'),
      env,
      ctx
    )
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const match = html.match(
      /<script id="listing-public-data" type="application\/json">(.*?)<\/script>/s
    )
    expect(match).not.toBeNull()
    const boot = JSON.parse(match![1])
    expect(boot.endpoint).toBe('/api/public/listing-context/listing1')
    expect(boot.data.listing.id).toBe('listing1')
    expect(boot.data.listingAgent.id).toBe('agent1')
    expect(html).not.toContain('PRIVATE-EDIT-TOKEN')
    expect(html).not.toContain('</script><img')
    expect(boot.data.listing).not.toHaveProperty('raw')
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2)
  })
  it('preloads the same authorized 1280px hero variant that the gallery displays', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const record = { ...raw, heroMediaUrl: '/api/media/listing1/hero.jpg' }
      return new URL(url).pathname === '/api/external/listings' ? Response.json({ listings: [record] }) : Response.json(record)
    }))
    const response = await handler.fetch(new Request('https://workspace.test/public/listings/listing1'), env, ctx)
    const html = await response.text()
    expect(html).toContain('rel="preload" as="image" href="https://workspace.test/api/media/listing1/hero.jpg?w=1280"')
  })
})
