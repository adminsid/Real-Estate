import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../../workers/transactions/__tests__/helpers/sqlite'
import {
  existingListingLinks,
  listingAgentId,
  listingBranding,
  mintListingLinks,
  resolveListingLink,
  resolveLegacyListingLink,
  type ListingLinkDependencies,
} from '../listing-public-links'
const tenant = {
  id: 't1',
  name: 'Verified Brokerage',
  slug: 'verified',
  plan: 'pro',
  logo_url: '/company.png',
}
const raw = () => ({
  id: 'listing1',
  tenantId: 't1',
  createdBy: 'original',
  publicationStatus: 'public',
  access: { inviteOnlyToken: 'private-token-one' },
  data: { listAgentUserId: 'original' },
})
describe('stable listing links and canonical public identity', () => {
  let project = raw()
  let address = '123 Main Street'
  let available = true
  let deps: ListingLinkDependencies
  let sqlite: ReturnType<typeof sqliteD1>['sqlite']
  beforeEach(() => {
    const fixture = sqliteD1()
    sqlite = fixture.sqlite
    sqlite.exec(`CREATE TABLE users(id TEXT,tenant_id TEXT,name TEXT,email TEXT,phone TEXT,avatar_url TEXT,license_number TEXT,is_active INTEGER,role TEXT);
      INSERT INTO users VALUES('original','t1','Original Agent','original@real-brokerage.test','718-886-4321','/original.jpg','123',1,'salesperson');
      INSERT INTO users VALUES('sharer','t1','Presenting Agent','presenting@real-brokerage.test',NULL,'/presenter.jpg','456',1,'broker');
      INSERT INTO users VALUES('outsider','t2','Other Agent','other@real-brokerage.test',NULL,'/other.jpg','789',1,'salesperson');`)
    sqlite.exec("ALTER TABLE users ADD COLUMN professional_license_id TEXT")
    sqlite.exec(
      readFileSync(
        new URL('../../db/migrations/067_listing_public_links.sql', import.meta.url),
        'utf8'
      )
    )
    project = raw()
    address = '123 Main Street'
    available = true
    const listing = () =>
      available ? { id: project.id, address, listingAgentName: 'Original Agent' } : null
    deps = {
      db: fixture.db,
      internal: async (id, tenantId) =>
        id === project.id && tenantId === project.tenantId ? project : null,
      public: async () => (project.publicationStatus === 'public' ? listing() : null),
      invite: async (_id, token) => (token === project.access.inviteOnlyToken ? listing() : null),
    }
  })
  it('returns separate original and shared identities and stable aliases after address changes', async () => {
    const first = await mintListingLinks(deps, tenant, project, 'sharer')
    expect(first.listingAgentPath).toBe('/p/123-main-street')
    expect(first.sharedAgentPath).toMatch(/^\/s\/[a-f0-9]{10}$/)
    const original = await resolveListingLink(deps, tenant, 'p', '123-main-street')
    const shared = await resolveListingLink(
      deps,
      tenant,
      's',
      first.sharedAgentPath!.split('/').at(-1)!
    )
    expect(original).toMatchObject({
      mode: 'listing_agent',
      sharedBy: null,
      presentingAgent: null,
      listingAgent: { id: 'original', avatarUrl: '/original.jpg' },
    })
    expect(shared).toMatchObject({
      mode: 'shared_agent',
      sharedBy: 'sharer',
      presentingAgent: { id: 'sharer', avatarUrl: '/presenter.jpg' },
      listingAgent: { id: 'original' },
    })
    expect(shared!.company.companyLogoPublicUrl).toBe('/api/public/tenants/t1/logo')
    address = '125 New Address'
    expect(await mintListingLinks(deps, tenant, project, 'sharer')).toEqual(first)
    expect((await resolveListingLink(deps, tenant, 'p', '123-main-street'))!.listing.address).toBe(
      address
    )
  })
  it('keeps a verified agent portrait when the listing contains an older license snapshot', async () => {
    Object.assign(project.data, {
      listAgentFullName: 'Original Agent', listAgentEmail: 'original@real-brokerage.test', listAgentStateLicense: 'old-license',
    })
    const branding = await listingBranding(deps, tenant, project)
    expect(branding.listingAgent).toMatchObject({ id: 'original', avatarUrl: '/original.jpg' })
    // License verification for assignments remains strict; portrait matching does not rewrite the listing.
    expect(await listingAgentId(deps.db, tenant.id, project)).toBe('')
    expect(project.data).toHaveProperty('listAgentStateLicense', 'old-license')
  })
  it('does not attach a portrait when the stated name and email identify different people', async () => {
    Object.assign(project.data, { listAgentFullName: 'Presenting Agent', listAgentEmail: 'original@real-brokerage.test' })
    expect((await listingBranding(deps, tenant, project)).listingAgent).toBeNull()
  })
  it('resolves same-address collisions without ever reassigning an existing alias', async () => {
    await mintListingLinks(deps, tenant, project, 'sharer')
    project = { ...project, id: 'listing2' }
    const second = await mintListingLinks(deps, tenant, project, 'sharer')
    expect(second.listingAgentPath).toMatch(/^\/p\/123-main-street-[a-f0-9]{6}$/)
    expect(
      sqlite
        .prepare(
          "SELECT listing_id FROM listing_public_links WHERE kind='p' AND code='123-main-street'"
        )
        .get()!.listing_id
    ).toBe('listing1')
  })
  it('uses 128-bit invitation capabilities and revokes them on token rotation', async () => {
    project.publicationStatus = 'invite_only'
    const links = await mintListingLinks(deps, tenant, project, 'sharer')
    for (const path of [links.listingAgentPath, links.sharedAgentPath!]) {
      const [, kind, code] = path.split('/')
      expect(code).toMatch(/^[a-f0-9]{32}$/)
      const result = await resolveListingLink(deps, tenant, kind, code)
      expect(result!.private).toBe(true)
      expect(JSON.stringify(result)).not.toContain('private-token-one')
    }
    const [, kind, code] = links.sharedAgentPath!.split('/')
    project.access.inviteOnlyToken = 'private-token-two'
    expect(await resolveListingLink(deps, tenant, kind, code)).toBeNull()
    expect((await mintListingLinks(deps, tenant, project, 'sharer')).sharedAgentPath).not.toBe(
      links.sharedAgentPath
    )
  })
  it('enforces host tenant, current audience, publication and active presenting agent', async () => {
    const links = await mintListingLinks(deps, tenant, project, 'sharer')
    const code = links.sharedAgentPath!.split('/').at(-1)!
    expect(await resolveListingLink(deps, { ...tenant, id: 't2' }, 's', code)).toBeNull()
    available = false
    expect(await resolveListingLink(deps, tenant, 's', code)).toBeNull()
    available = true
    project.publicationStatus = 'private'
    expect(await resolveListingLink(deps, tenant, 's', code)).toBeNull()
    project.publicationStatus = 'public'
    sqlite.exec("UPDATE users SET is_active=0 WHERE id='sharer'")
    expect(await resolveListingLink(deps, tenant, 's', code)).toBeNull()
    expect(await resolveListingLink(deps, tenant, 'p', '123-main-street')).not.toBeNull()
  })
  it('rejects unavailable and foreign listings, never presents an outside agent as this user', async () => {
    await expect(
      mintListingLinks(deps, tenant, { ...project, tenantId: 't2' }, 'sharer')
    ).rejects.toThrow('not found')
    available = false
    await expect(mintListingLinks(deps, tenant, project, 'sharer')).rejects.toThrow('not available')
    available = true
    expect((await mintListingLinks(deps, tenant, project, 'outsider')).sharedAgentPath).toBeNull()
  })
  it('preserves original, shared and invitation access on old /p/listing-id URLs', async () => {
    const legacy = await resolveLegacyListingLink(deps, tenant, project.id, '', 'sharer')
    expect(legacy).toMatchObject({
      mode: 'shared_agent',
      sharedBy: 'sharer',
      presentingAgent: { id: 'sharer' },
    })
    expect(await resolveLegacyListingLink(deps, tenant, project.id, '', 'outsider')).toBeNull()
    project.publicationStatus = 'invite_only'
    expect(await resolveLegacyListingLink(deps, tenant, project.id)).toBeNull()
    const invited = await resolveLegacyListingLink(
      deps,
      tenant,
      project.id,
      project.access.inviteOnlyToken,
      'sharer'
    )
    expect(invited).toMatchObject({ private: true, mode: 'shared_agent', sharedBy: 'sharer' })
    expect(
      await resolveLegacyListingLink(deps, tenant, project.id, 'bad-token', 'sharer')
    ).toBeNull()
  })
  it('only preloads existing paths while current publication, review and visibility permit sharing', async () => {
    await mintListingLinks(deps, tenant, project, 'sharer')
    const current = {
      ...project,
      status: 'active',
      approvalStatus: 'approved',
      access: { ...project.access, visibility: 'Public' },
    }
    expect(await existingListingLinks(deps.db, tenant.id, current, 'sharer', true)).toMatchObject({
      listingAgentPath: '/p/123-main-street',
    })
    for (const unavailable of [
      { ...current, approvalStatus: 'rejected' },
      { ...current, approvalStatus: 'pending_review' },
      { ...current, status: 'expired' },
      { ...current, isArchived: 1 },
      { ...current, access: { ...current.access, visibility: 'Private' } },
      { ...current, tenantId: 't2' },
    ])
      expect(
        await existingListingLinks(deps.db, tenant.id, unavailable, 'sharer', true)
      ).toBeUndefined()
    expect(
      await existingListingLinks(deps.db, tenant.id, current, 'outsider', true)
    ).toBeUndefined()
  })
  it('does not substitute a creator portrait for an external original agent', async () => {
    project.data = { listAgentEmail: 'external@other-brokerage.test' } as any
    expect((await listingBranding(deps, tenant, project)).listingAgent).toBeNull()
    project.data = { listAgentEmail: 'original@real-brokerage.test' } as any
    expect((await listingBranding(deps, tenant, project)).listingAgent!.id).toBe('original')
    project.createdBy = 'sharer'
    expect(await listingAgentId(deps.db, tenant.id, project)).toBe('original')
  })
  it('uses the stated agent email when a legacy creator ID points to a different agent',async()=>{
    project.data={listAgentUserId:'original',listAgentFullName:'Presenting Agent',listAgentEmail:'Presenting@real-brokerage.test'} as any
    expect((await listingBranding(deps,tenant,project)).listingAgent?.id).toBe('sharer')
  })
  it('never substitutes an unrelated stored ID or creator for an explicit external agent',async()=>{
    project.data={listAgentUserId:'original',listAgentFullName:'External Agent',listAgentEmail:'external@other-brokerage.test'} as any
    expect((await listingBranding(deps,tenant,project)).listingAgent).toBeNull()
    project.data={listAgentFullName:'External Agent'} as any
    expect((await listingBranding(deps,tenant,project)).listingAgent).toBeNull()
  })

  it('keeps a shared presenting agent independent when the original listing agent changes',async()=>{
    const links=await mintListingLinks(deps,tenant,project,'sharer')
    sqlite.exec("INSERT INTO users VALUES('new-original','t1','New Original Agent','new@real-brokerage.test',NULL,NULL,'999',1,'salesperson',NULL)")
    project.data={listAgentUserId:'original',listAgentFullName:'New Original Agent',listAgentEmail:'new@real-brokerage.test'} as any
    const original=await resolveListingLink(deps,tenant,'p',links.listingAgentPath.split('/').at(-1)!)
    const shared=await resolveListingLink(deps,tenant,'s',links.sharedAgentPath!.split('/').at(-1)!)
    expect(original?.listingAgent?.id).toBe('new-original')
    expect(shared?.listingAgent?.id).toBe('new-original')
    expect(shared?.presentingAgent?.id).toBe('sharer')
  })

})
