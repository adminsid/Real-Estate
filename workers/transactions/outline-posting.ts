import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { networkDuplicateFilter, normalizedName } from '../../worker/lib/duplicate-records'

const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null
async function identity(parts: unknown[]) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)))
  return 'outline:' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Build consequences for the caller's atomic deal batch. Existing canonical facts are never overwritten. */
export async function outlinePosting(db: D1Database, tenant: string, owner: string, deal: string, outline: Record<string, unknown>, actor = { userId: owner, role: 'salesperson' }): Promise<D1PreparedStatement[]> {
  const writes: D1PreparedStatement[] = []
  const contacts = new Map<string,string>()
  if (outline.crmLinkMode === 'explicit') {
    const selected = [
      {id:text(outline.buyerContactId),role:'buyer',primary:1},
      {id:text(outline.sellerContactId),role:'seller',primary:1},
      ...(Array.isArray(outline.additionalBuyers)?outline.additionalBuyers:[]).map(p=>({id:text(p?.contactId),role:'co_buyer',primary:0})),
      ...(Array.isArray(outline.additionalSellers)?outline.additionalSellers:[]).map(p=>({id:text(p?.contactId),role:'co_seller',primary:0})),
    ]
    for(const party of selected){
      if(!party.id)continue
      const contact=await db.prepare('SELECT id FROM contacts WHERE id=? AND tenant_id=? AND is_active=1 AND (assigned_to=? OR ?=1)')
        .bind(party.id,tenant,actor.role==='assistant'?owner:actor.userId,['admin','broker'].includes(actor.role)?1:0).first()
      if(!contact)throw Error('Selected CRM contact is unavailable')
      if(party.primary)writes.push(db.prepare('UPDATE transaction_parties SET is_primary=0 WHERE transaction_id=? AND tenant_id=? AND role=?').bind(deal,tenant,party.role))
      writes.push(db.prepare('DELETE FROM transaction_parties WHERE transaction_id=? AND tenant_id=? AND contact_id=?').bind(deal,tenant,party.id))
      writes.push(db.prepare('INSERT INTO transaction_parties(id,transaction_id,tenant_id,contact_id,role,is_primary) VALUES(?,?,?,?,?,?)').bind(await identity([tenant,deal,party.role,party.id]),deal,tenant,party.id,party.role,party.primary))
    }
  }
  for (const role of outline.crmLinkMode === 'explicit' ? [] : ['buyer','seller']) {
    const name = text(outline[role+'Name'])
    // Existing relationships survive edits to historical outline text.
    const linked = await db.prepare('SELECT id FROM transaction_parties WHERE transaction_id=? AND tenant_id=? AND role=? LIMIT 1').bind(deal,tenant,role).first()
    if(linked)continue
    if (!name) continue
    const email = text(outline[role+'Email'])?.toLowerCase() || null
    const phone = text(outline[role+'Phone'])
    const generated = await identity([tenant, deal, role, name, email, phone])
    const existing = await db.prepare('SELECT id,assigned_to,is_active FROM contacts WHERE tenant_id=? AND (id=? OR (? IS NOT NULL AND lower(email)=?)) ORDER BY id LIMIT 1')
      .bind(tenant,generated,email,email).first<{id:string;assigned_to:string|null;is_active:number}>()
    if (existing && existing.is_active !== 1) throw Error('Inactive outline contact requires broker recovery')
    if (existing && existing.assigned_to !== owner) throw Error('Outline contact ownership requires broker review')
    const id = existing?.id || (email && contacts.get(email)) || generated
    if (!existing && !(email && contacts.has(email))) {
      const [first,...last] = name.split(/\s+/)
      // A transaction role does not establish a representation agreement.
      // CRM's Deal Contacts view uses origin/party links separately from lifecycle.
      writes.push(db.prepare(`INSERT OR IGNORE INTO contacts(id,tenant_id,assigned_to,first_name,last_name,email,phone,type,status,source,address,tags,lifecycle_stage)
        VALUES(?,?,?,?,?,?,?,?,'prospect','deal_outline',?,?,'lead')`).bind(id,tenant,owner,first,last.join(' ')||'-',email,phone,role,text(outline[role+'Address']),JSON.stringify(['deal_outline'])))
    }
    if (email) contacts.set(email,id)
    writes.push(db.prepare('INSERT OR IGNORE INTO transaction_parties(id,transaction_id,tenant_id,contact_id,role,is_primary) VALUES(?,?,?,?,?,1)')
      .bind(await identity([tenant,deal,role,id]),deal,tenant,id,role))
  }
  for (const role of ['buyerAttorney','sellerAttorney']) {
    const name=text(outline[role+'Name']); if(!name)continue
    const networkId = text(outline[role+'NetworkId'])
    if (networkId) {
      const selected = await db.prepare(`SELECT id FROM network_connections WHERE tenant_id=? AND id=?
        AND (created_by IN (?,?) OR is_private=0 OR ?=1)`)
        .bind(tenant,networkId,owner,actor.userId,['admin','broker'].includes(actor.role) ? 1 : 0).first()
      if (!selected) throw Error('Selected Network contact is unavailable. Choose another contact or enter the attorney name manually.')
      // The outline keeps an editable snapshot; selecting an existing contact never creates or overwrites one.
      continue
    }
    const email=text(outline[role+'Email'])?.toLowerCase()||null
    const phone=text(outline[role+'Phone'])
    // Identity is independent of deal and buyer/seller side. Ambiguous matches stay as outline snapshots.
    const id=await identity([tenant,owner,normalizedName(name),email,phone?.replace(/\D/g,'') || null])
    const filter=networkDuplicateFilter(tenant,owner,'salesperson',{name,email,phone})
    writes.push(db.prepare(`INSERT OR IGNORE INTO network_connections(id,tenant_id,created_by,name,title,email,phone,type,notes,is_private)
      SELECT ?,?,?,?,'Attorney',?,?,'attorney',?,1
      WHERE NOT EXISTS(SELECT 1 FROM network_connections c WHERE ${filter.sql})`)
      .bind(id,tenant,owner,name,email,phone,'Captured from deal outline',...filter.params))
  }
  return writes
}
