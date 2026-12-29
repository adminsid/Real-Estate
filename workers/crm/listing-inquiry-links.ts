import type { D1Database } from '@cloudflare/workers-types'

export interface ListingInquiryLink { contact_id: string; listing_id: string; listing_address: string | null }

/** One tenant-scoped read for the already-authorized contacts on the page. */
export async function listingInquiryLinks(db: D1Database, tenantId: string, contactIds: string[]) {
  const byContact = new Map<string, ListingInquiryLink[]>()
  if (!contactIds.length) return byContact
  const rows = await db.prepare(`SELECT contact_id,listing_id,listing_address FROM (
    SELECT contact_id,listing_id,listing_address,
      ROW_NUMBER() OVER(PARTITION BY contact_id ORDER BY updated_at DESC,id) AS position
    FROM listing_inquiries WHERE tenant_id=? AND contact_id IN (SELECT value FROM json_each(?))
  ) WHERE position<=10 ORDER BY contact_id,position`).bind(tenantId, JSON.stringify(contactIds)).all<ListingInquiryLink>()
  for (const row of rows.results) {
    const links = byContact.get(row.contact_id) || []
    links.push(row)
    byContact.set(row.contact_id, links)
  }
  return byContact
}
