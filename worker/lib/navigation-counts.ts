import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'
import { projectVisibility, operationsManager } from './operations-access'
import { NEW_INQUIRY_FILTER } from './listing-inquiries'

export async function navigationCounts(db: D1Database, actor: AuthSession, crmPrincipal: string | null) {
  const management = operationsManager(actor)
  const visibility = projectVisibility(actor, 'p')
  const [inquiries, approvals] = await Promise.all([
    crmPrincipal ? db.prepare(`SELECT COUNT(*) AS n FROM listing_inquiries i
      JOIN contacts c ON c.id=i.contact_id AND c.tenant_id=i.tenant_id
      WHERE i.tenant_id=? AND i.is_archived=0 AND c.is_active=1 AND ${NEW_INQUIRY_FILTER}
      ${management ? '' : 'AND c.assigned_to=?'}`)
      .bind(actor.tenantId, ...(management ? [] : [crmPrincipal])).first<{n: number}>() : null,
    ['admin','broker','salesperson'].includes(actor.role) ? db.prepare(`SELECT COUNT(*) AS n
      FROM operations_project_tasks t JOIN operations_projects p ON p.id=t.project_id AND p.tenant_id=t.tenant_id
      WHERE t.tenant_id=? AND t.status='in_review' AND p.status NOT IN ('Complete','Paused')
      AND ${visibility.sql} ${management ? '' : "AND json_extract(CASE WHEN json_valid(t.details_json) THEN t.details_json ELSE '{}' END,'$.approverId')=?"}`)
      .bind(actor.tenantId, ...visibility.args, ...(management ? [] : [actor.userId])).first<{n: number}>() : null,
  ])
  return {inquiries: inquiries?.n || 0, approvals: approvals?.n || 0}
}
