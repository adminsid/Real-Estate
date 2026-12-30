import type { D1Database } from '@cloudflare/workers-types'

export interface DuplicateRecord { id: string; name: string; detail?: string }
type Input = Record<string, unknown>
type Filter = { sql: string; params: (string | number)[] }
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
export const normalizedName = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, ' ')
const nameSql = (column: string) => `lower(trim(replace(replace(replace(replace(${column},char(9),' '),'  ',' '),'  ',' '),'  ',' ')))`
const phoneSql = (column: string) => `replace(replace(replace(replace(replace(replace(coalesce(${column},''),' ',''),'-',''),'(',''),')',''),'+',''),'.','')`

export function networkDuplicateFilter(tenant: string, owner: string, role: string, input: Input, excludeId = ''): Filter {
  const conditions = [`${nameSql('c.name')} = ?`]
  const values: (string | number)[] = [normalizedName(input.name)]
  const email = text(input.email).toLowerCase()
  if (email) { conditions.push('lower(trim(c.email)) = ?'); values.push(email) }
  const phones = new Set<string>()
  for (const raw of [input.phone, input.telephone]) {
    const digits = text(raw).replace(/\D/g, '')
    if (digits.length < 7) continue
    phones.add(digits)
    if (digits.length === 10) phones.add('1' + digits)
    if (digits.length === 11 && digits.startsWith('1')) phones.add(digits.slice(1))
  }
  if (phones.size) {
    const placeholders = [...phones].map(() => '?').join(',')
    conditions.push(`(${phoneSql('c.phone')} IN (${placeholders}) OR ${phoneSql('c.telephone')} IN (${placeholders}))`)
    values.push(...phones, ...phones)
  }
  return {
    sql: `c.tenant_id=? AND c.id!=? AND (c.created_by=? OR c.is_private=0 OR ?=1) AND (${conditions.join(' OR ')})`,
    params: [tenant, excludeId, owner, ['admin', 'broker'].includes(role) ? 1 : 0, ...values],
  }
}

export function dealDuplicateFilter(tenant: string, owner: string, role: string, input: Input): Filter {
  return {
    sql: `t.tenant_id=? AND t.is_active=1 AND t.type=?
      AND (?=1 OR t.assigned_to=? OR EXISTS(SELECT 1 FROM transaction_team team WHERE team.transaction_id=t.id AND team.user_id=?))
      AND ((${nameSql('t.name')}=?) OR (?!='' AND t.inventory_listing_id=?))`,
    params: [tenant, text(input.type) || 'sale', ['admin', 'broker'].includes(role) ? 1 : 0, owner, owner,
      normalizedName(input.name), text(input.inventory_listing_id), text(input.inventory_listing_id)],
  }
}

export async function networkDuplicates(db: D1Database, filter: Filter): Promise<DuplicateRecord[]> {
  const result = await db.prepare(`SELECT c.id,c.name,coalesce(nullif(c.company,''),nullif(c.email,''),c.phone) AS detail
    FROM network_connections c WHERE ${filter.sql} ORDER BY c.name,c.id LIMIT 5`).bind(...filter.params).all<DuplicateRecord>()
  return result.results || []
}

export async function dealDuplicates(db: D1Database, filter: Filter): Promise<DuplicateRecord[]> {
  const result = await db.prepare(`SELECT t.id,t.name,t.status AS detail FROM transactions t WHERE ${filter.sql}
    ORDER BY t.created_at DESC,t.id LIMIT 5`).bind(...filter.params).all<DuplicateRecord>()
  return result.results || []
}

export function duplicateResponse(matches: DuplicateRecord[], kind: 'deal' | 'contact'): Response {
  return Response.json({ success: false, code: 'POSSIBLE_DUPLICATE',
    error: `A matching ${kind} already exists. Review the existing record before creating a separate one.`, duplicates: matches }, { status: 409 })
}

export function validCreationRequestId(value: unknown) {
  return value === undefined || (typeof value === 'string' && /^[a-zA-Z0-9_-]{8,100}$/.test(value))
}

export async function creationId(kind: 'deal' | 'network', tenant: string, owner: string, requestId: unknown): Promise<string> {
  if (typeof requestId !== 'string') return crypto.randomUUID()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([kind, tenant, owner, requestId])))
  return `${kind}_${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`
}
