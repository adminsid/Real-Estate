import type { D1Database } from '@cloudflare/workers-types'
import { dedupeDealAgents, type DealAgent } from '../../src/domain/deal-agents'
export async function agentSuggestions(db: D1Database, ctx: { tenantId: string; userId: string; effectiveUserId: string; role: string; isAssistant: boolean; canAccessContacts: boolean }, query: string) {
  const q = query.trim()
  if (q.length < 2 || q.length > 100) return []
  const pattern = '%' + q.replace(/[\\%_]/g, '\\$&') + '%'
  const manager = !ctx.isAssistant && ['admin', 'broker'].includes(ctx.role) ? 1 : 0
  const [profiles, deals, network] = await Promise.all([
    db.prepare(`SELECT id,name,email,phone,license_number AS license,NULL AS address,NULL AS company,'Workspace' AS source
      FROM users WHERE tenant_id=? AND role IN ('admin','broker','salesperson','agent','associate_broker')
      AND name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 25`).bind(ctx.tenantId,pattern).all<DealAgent>(),
    db.prepare(`WITH agents AS (
      SELECT t.id || ':' || p.value AS id,
        json_extract(t.parties_involved, '$.' || p.value || 'Name') AS name,
        json_extract(t.parties_involved, '$.' || p.value || 'Email') AS email,
        json_extract(t.parties_involved, '$.' || p.value || 'Cell') AS phone,
        json_extract(t.parties_involved, '$.' || p.value || 'License') AS license,
        json_extract(t.parties_involved, '$.' || p.value || 'Address') AS address,
        json_extract(t.parties_involved, CASE WHEN p.value IN ('sellingAgent','coSellingAgent') THEN '$.sellingAgencyName' ELSE '$.listingAgencyName' END) AS company,
        'Saved deal' AS source, t.updated_at
      FROM transactions t, json_each('["sellingAgent","listingAgent","coSellingAgent","coListingAgent"]') p
      WHERE t.tenant_id=? AND t.is_active=1 AND json_valid(t.parties_involved)
      AND (?=1 OR t.assigned_to=? OR (?=0 AND EXISTS (
        SELECT 1 FROM transaction_team team WHERE team.transaction_id=t.id AND team.tenant_id=t.tenant_id AND team.user_id=?)))
    ) SELECT * FROM agents WHERE name LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT 100`)
      .bind(ctx.tenantId,manager,ctx.effectiveUserId,ctx.isAssistant ? 1 : 0,ctx.effectiveUserId,pattern).all<DealAgent>(),
    ctx.canAccessContacts ? db.prepare(`SELECT id,name,email,COALESCE(phone,telephone) AS phone,NULL AS license,address,company,'Network' AS source
      FROM network_connections WHERE tenant_id=? AND (created_by=? OR is_private=0 OR ?=1)
      AND type IN ('colleague','agent','broker','real_estate_agent') AND name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 25`)
      .bind(ctx.tenantId,ctx.userId,manager,pattern).all<DealAgent>() : Promise.resolve({ results: [] }),
  ])
  return dedupeDealAgents([...profiles.results,...deals.results,...network.results])
}
