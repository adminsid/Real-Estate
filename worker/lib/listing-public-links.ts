import { listingMediaURLs } from './listing-media'
import { resolveListingAgent } from './listing-agent'
import type { D1Database } from '@cloudflare/workers-types'
import { avatarUrl } from '../../src/lib/avatar'
import type { TenantRow } from './tenant'

interface AgentRow {
  id: string
  name: string
  email: string
  phone: string | null
  avatar_url: string | null
  license_number: string | null
}
interface LinkRow {
  tenant_id: string
  kind: 'p' | 's'
  code: string
  listing_id: string
  agent_id: string
  audience: 'public' | 'invite_only'
  invite_token: string
  identity_key: string
}
export interface ListingLinkDependencies {
  db: D1Database
  mediaOrigin?: string
  internal: (id: string, tenant: string) => Promise<any | null>
  public: (id: string) => Promise<any | null>
  invite: (id: string, token: string) => Promise<any | null>
}
export function publicCompany(tenant: TenantRow) {
  return {
    companyName: tenant.name,
    companyLogoPublicUrl: tenant.logo_url
      ? `/api/public/tenants/${encodeURIComponent(tenant.id)}/logo`
      : null,
    companyAddress: tenant.company_address || null,
    companyTelephone: tenant.company_telephone || null,
    companyFax: tenant.company_fax || null,
  }
}
export async function publicAgent(db: D1Database, tenant: TenantRow, id: string) {
  if (!id) return null
  const row = await db
    .prepare(
      "SELECT id,name,email,phone,avatar_url,license_number FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('salesperson','broker','admin')"
    )
    .bind(id, tenant.id)
    .first<AgentRow>()
  return row
    ? {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        avatarUrl: avatarUrl(row.avatar_url),
        licenseNumber: row.license_number,
        ...publicCompany(tenant),
      }
    : null
}
export async function listingAgentId(db: D1Database, tenantId: string, raw: any): Promise<string> {
  const result=await resolveListingAgent(db,tenantId,raw?.data || {},raw?.createdBy || '')
  return result.agent?.id || ''
}
export async function listingIdentity(db: D1Database, tenant: TenantRow, raw: any) {
  const data = raw?.data || {}
  // A listing's historical credential does not change who owns a verified name/email profile.
  // Keep credential validation in listingAgentId and the assignment service; never rewrite the snapshot here.
  const hints = typeof data.listAgentFullName === 'string' && data.listAgentFullName.trim()
    && typeof data.listAgentEmail === 'string' && data.listAgentEmail.trim()
    ? { listAgentFullName: data.listAgentFullName, listAgentEmail: data.listAgentEmail }
    : data
  const result = await resolveListingAgent(db, tenant.id, hints, raw?.createdBy || '')
  return publicAgent(db, tenant, result.agent?.id || '')
}
function invitationToken(raw: any): string {
  return raw?.access?.inviteOnlyToken || raw?.data?.inviteOnlyToken || ''
}
function audience(raw: any): string {
  return raw?.publicationStatus || raw?.publication_status || ''
}
export async function listingBranding(deps: ListingLinkDependencies, tenant: TenantRow, raw: any) {
  return {
    listingAgent: await listingIdentity(deps.db, tenant, raw),
    company: publicCompany(tenant),
  }
}
export async function mintListingLinks(
  deps: ListingLinkDependencies,
  tenant: TenantRow,
  raw: any,
  userId: string
) {
  if (!raw?.id || raw.tenantId !== tenant.id) throw new Error('Listing not found')
  const access = audience(raw)
  const token = access === 'invite_only' ? invitationToken(raw) : ''
  if (!['public', 'invite_only'].includes(access) || (access === 'invite_only' && !token))
    throw new Error('Publish the listing or enable invitation access in Inventory first.')
  const published =
    access === 'invite_only' ? await deps.invite(raw.id, token) : await deps.public(raw.id)
  if (!published)
    throw new Error(
      'This listing is not available to visitors. Check approval and publication in Inventory.'
    )
  const tokenHash = token
    ? Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
      )
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('')
    : ''
  const sharedAgent = await publicAgent(deps.db, tenant, userId)
  const mint = async (kind: 'p' | 's', agentId: string) => {
    const identity = JSON.stringify([raw.id, kind, agentId, access, tokenHash])
    const previous = await deps.db
      .prepare('SELECT * FROM listing_public_links WHERE tenant_id=? AND identity_key=?')
      .bind(tenant.id, identity)
      .first<LinkRow>()
    if (previous) return `/${kind}/${previous.code}`
    const street = [published.address, published.unitNumber].filter(Boolean).join(' ')
    const slug =
      street
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 70) || 'property'
    for (let attempt = 0; attempt < 4; attempt++) {
      // Invitations use a 128-bit capability. Public aliases convey no private access.
      const random = crypto.randomUUID().replace(/-/g, '')
      const code =
        access === 'invite_only'
          ? random
          : kind === 'p'
            ? slug + (attempt ? `-${random.slice(0, 6)}` : '')
            : random.slice(0, 10)
      await deps.db
        .prepare(
          'INSERT OR IGNORE INTO listing_public_links(tenant_id,kind,code,listing_id,agent_id,audience,invite_token,identity_key,created_by) VALUES(?,?,?,?,?,?,?,?,?)'
        )
        .bind(tenant.id, kind, code, raw.id, agentId, access, token, identity, userId)
        .run()
      const created = await deps.db
        .prepare('SELECT * FROM listing_public_links WHERE tenant_id=? AND identity_key=?')
        .bind(tenant.id, identity)
        .first<LinkRow>()
      if (created) return `/${kind}/${created.code}`
    }
    throw new Error('Unable to create a share link. Please try again.')
  }
  return {
    listingAgentPath: await mint('p', ''),
    sharedAgentPath: sharedAgent ? await mint('s', userId) : null,
  }
}
export async function resolveListingLink(
  deps: ListingLinkDependencies,
  tenant: TenantRow,
  kind: string,
  code: string
) {
  if (!['p', 's'].includes(kind) || !/^[a-zA-Z0-9_-]{1,100}$/.test(code)) return null
  const link = await deps.db
    .prepare('SELECT * FROM listing_public_links WHERE tenant_id=? AND kind=? AND code=?')
    .bind(tenant.id, kind, code)
    .first<LinkRow>()
  if (!link) return null
  const [raw, listing] = await Promise.all([
    deps.internal(link.listing_id, tenant.id),
    link.audience === 'invite_only'
      ? deps.invite(link.listing_id, link.invite_token)
      : deps.public(link.listing_id),
  ])
  if (!raw || raw.tenantId !== tenant.id || raw.isArchived || raw.is_archived || !listing)
    return null
  // Revalidate current audience and invitation token on every access; old capabilities expire on rotation.
  if (
    audience(raw) !== link.audience ||
    (link.audience === 'invite_only' && invitationToken(raw) !== link.invite_token)
  )
    return null
  const [branding, presentingAgent] = await Promise.all([
    listingBranding(deps, tenant, raw),
    kind === 's' ? publicAgent(deps.db, tenant, link.agent_id) : Promise.resolve(null),
  ])
  if (kind === 's' && !presentingAgent) return null
  return {
    listing: listingMediaURLs(listing, deps.mediaOrigin, `${kind}/${code}`),
    ...branding,
    presentingAgent,
    mode: kind === 's' ? 'shared_agent' : 'listing_agent',
    sharedBy: presentingAgent?.id || null,
    shareCode: `${kind}/${code}`,
    private: link.audience === 'invite_only',
  }
}

/** Keep the former /p/:listingId?inviteToken=&sharedBy= links compatible. */
export async function resolveLegacyListingLink(
  deps: ListingLinkDependencies,
  tenant: TenantRow,
  id: string,
  token = '',
  sharedBy = ''
) {
  const [raw, listing, presentingAgent] = await Promise.all([
    deps.internal(id, tenant.id),
    token ? deps.invite(id, token) : deps.public(id),
    sharedBy ? publicAgent(deps.db, tenant, sharedBy) : Promise.resolve(null),
  ])
  if (!listing || raw?.tenantId !== tenant.id || (sharedBy && !presentingAgent)) return null
  return {
    listing: listingMediaURLs(listing, deps.mediaOrigin, '', token),
    ...(await listingBranding(deps, tenant, raw)),
    presentingAgent,
    mode: presentingAgent ? 'shared_agent' : 'listing_agent',
    sharedBy: presentingAgent?.id || null,
    shareCode: '',
    private: !!token,
  }
}

/** Read already-issued aliases alongside the authorized detail; never reissue on every dialog open. */
export async function existingListingLinks(
  db: D1Database,
  tenantId: string,
  raw: any,
  userId: string,
  allowShared: boolean
) {
  const access = audience(raw)
  const visibility = raw?.access?.visibility || raw?.data?.accessVisibility
  const expected = access === 'public' ? 'Public' : 'Invite Only'
  if (
    raw?.tenantId !== tenantId ||
    !['public', 'invite_only'].includes(access) ||
    visibility !== expected ||
    raw.isArchived ||
    raw.is_archived
  )
    return undefined
  if (access === 'public' && (raw.approvalStatus || raw.approval_status) !== 'approved')
    return undefined
  // Inventory returns its effective, New York business-date-adjusted market status.
  if (
    String(raw.status || raw.listingStatus || raw.data?.listingStatus).toLowerCase() === 'expired'
  )
    return undefined
  const token = access === 'invite_only' ? invitationToken(raw) : ''
  if (access === 'invite_only' && !token) return undefined
  const rows = await db
    .prepare(
      "SELECT kind,code,agent_id FROM listing_public_links WHERE tenant_id=? AND listing_id=? AND audience=? AND invite_token=? AND (kind='p' OR agent_id=?)"
    )
    .bind(tenantId, raw.id, access, token, userId)
    .all<LinkRow>()
  const original = rows.results.find((row) => row.kind === 'p')
  const shared = rows.results.find((row) => row.kind === 's' && row.agent_id === userId)
  if (!original || (allowShared && !shared)) return undefined
  return {
    listingAgentPath: `/p/${original.code}`,
    sharedAgentPath: allowShared && shared ? `/s/${shared.code}` : null,
  }
}
