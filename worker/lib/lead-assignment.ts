import type { D1Database } from '@cloudflare/workers-types'

/** Inquiry routing is independent of the listing's displayed agent identity. */
export async function resolveLeadAssignment(db: D1Database, tenantId: string, preferredId: string) {
  if (preferredId) {
    const member = await db.prepare("SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('salesperson','broker','admin')")
      .bind(preferredId, tenantId).first<{ id: string }>()
    if (member) return { id: member.id, kind: 'agent' as const }
  }
  const broker = await db.prepare("SELECT id FROM users WHERE tenant_id=? AND is_active=1 AND role IN ('broker','admin') ORDER BY CASE role WHEN 'broker' THEN 0 ELSE 1 END,id LIMIT 1")
    .bind(tenantId).first<{ id: string }>()
  return broker ? { id: broker.id, kind: 'brokerage_fallback' as const } : { id: '', kind: 'pending' as const }
}
