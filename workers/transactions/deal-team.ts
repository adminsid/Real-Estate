import type { D1Database } from '@cloudflare/workers-types'
export interface DealActor {
  tenantId: string
  userId: string
  effectiveUserId: string | null
  role: string
  isAssistant: boolean
}
export interface DealAccess {
  id: string
  assigned_to: string | null
  is_locked: number
  canManageTeam: boolean
}
const managers = (a: DealActor) => !a.isAssistant && ['admin', 'broker'].includes(a.role)
export async function dealAccess(
  db: D1Database,
  actor: DealActor,
  id: string,
  listingAccess?: (listingId: string) => Promise<boolean>
): Promise<DealAccess | null> {
  const tx = await db
    .prepare('SELECT * FROM transactions WHERE id=? AND tenant_id=? AND is_active=1')
    .bind(id, actor.tenantId)
    .first<DealAccess & { inventory_listing_id?: string | null }>()
  if (!tx) return null
  const owner = tx.assigned_to === actor.effectiveUserId,
    manager = managers(actor)
  const member =
    !owner && !manager && !actor.isAssistant
      ? await db
          .prepare(
            'SELECT 1 FROM transaction_team WHERE transaction_id=? AND tenant_id=? AND user_id=?'
          )
          .bind(id, actor.tenantId, actor.userId)
          .first()
      : null
  // Listing ownership is an existing independent grant, just like management;
  // removing a team assignment must not revoke another source of authorization.
  const listing =
    !owner && !manager && !member && !actor.isAssistant && tx.inventory_listing_id && listingAccess
      ? await listingAccess(tx.inventory_listing_id)
      : false
  if (!owner && !manager && !member && !listing) return null
  return {
    ...tx,
    canManageTeam: !actor.isAssistant && (manager || tx.assigned_to === actor.userId),
  }
}
export function dealRouteId(path: string) {
  const match = path.match(/^\/api\/transactions\/([^/]+)(?:\/|$)/)
  const collections = new Set([
    'agent-suggestions',
    'listings',
    'templates',
    'results',
    'import',
    'stats',
    'outcomes',
    'financial-plans',
    'financial-accounts',
  ])
  return match && !collections.has(match[1]) ? match[1] : null
}
const result = (data: unknown, status = 200) =>
  Response.json(status < 400 ? { success: true, data } : { success: false, error: data }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
const roles = "('admin','broker','salesperson','agent','associate_broker')"
export async function dealTeamRoutes(
  request: Request,
  db: D1Database,
  actor: DealActor,
  tx: DealAccess
): Promise<Response | null> {
  const path = new URL(request.url).pathname,
    match = path.match(/^\/api\/transactions\/([^/]+)\/(team-candidates|team)(?:\/([^/]+))?$/)
  if (!match) return null
  if (!tx.canManageTeam)
    return result('Only the deal owner or brokerage management can manage sharing', 403)
  if (tx.is_locked && !managers(actor))
    return result('This deal is locked. A broker or admin can manage sharing.', 403)
  if (match[2] === 'team-candidates' && request.method === 'GET') {
    const rows = await db
      .prepare(
        `SELECT u.id,u.name,u.email,u.license_number,u.role FROM users u WHERE u.tenant_id=? AND u.is_active=1 AND u.role IN ${roles} AND u.id<>? AND u.id<>?
   AND NOT EXISTS(SELECT 1 FROM transaction_team t WHERE t.transaction_id=? AND t.tenant_id=u.tenant_id AND t.user_id=u.id) ORDER BY u.name COLLATE NOCASE,u.id LIMIT 1000`
      )
      .bind(actor.tenantId, tx.assigned_to || '', actor.userId, tx.id)
      .all()
    return result(rows.results)
  }
  const guard = `EXISTS(SELECT 1 FROM transactions tx WHERE tx.id=? AND tx.tenant_id=? AND tx.is_active=1 AND (?=1 OR (tx.assigned_to=? AND COALESCE(tx.is_locked,0)=0)))`
  const args = [tx.id, actor.tenantId, managers(actor) ? 1 : 0, actor.userId]
  if (match[2] === 'team' && !match[3] && request.method === 'POST') {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return result('Invalid JSON', 400)
    }
    const userId =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).user_id
        : null
    if (typeof userId !== 'string' || !userId || userId.length > 150)
      return result('Choose a workspace member', 400)
    if (userId === tx.assigned_to) return result('The owner already has access', 400)
    const eligible = await db
      .prepare(
        `SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ${roles}`
      )
      .bind(userId, actor.tenantId)
      .first()
    if (!eligible) return result('Choose an active agent, broker, or admin in this workspace', 400)
    const existing = await db
      .prepare(
        'SELECT id FROM transaction_team WHERE transaction_id=? AND tenant_id=? AND user_id=?'
      )
      .bind(tx.id, actor.tenantId, userId)
      .first()
    if (existing) return result('This member already has access', 409)
    const write = await db
      .prepare(
        `INSERT INTO transaction_team(id,transaction_id,tenant_id,user_id,role) SELECT ?,?,?,?,'co-agent'
   WHERE ${guard} AND EXISTS(SELECT 1 FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ${roles})
   AND (SELECT COUNT(*) FROM transaction_team WHERE transaction_id=? AND tenant_id=?)<4
   AND NOT EXISTS(SELECT 1 FROM transaction_team WHERE transaction_id=? AND tenant_id=? AND user_id=?)`
      )
      .bind(
        crypto.randomUUID(),
        tx.id,
        actor.tenantId,
        userId,
        ...args,
        userId,
        actor.tenantId,
        tx.id,
        actor.tenantId,
        tx.id,
        actor.tenantId,
        userId
      )
      .run()
    return write.meta.changes
      ? result({ added: true })
      : result('Sharing changed or the four-member limit was reached. Refresh and try again.', 409)
  }
  if (match[2] === 'team' && match[3] && request.method === 'DELETE') {
    const write = await db
      .prepare(
        `DELETE FROM transaction_team WHERE transaction_id=? AND tenant_id=? AND user_id=? AND ${guard}`
      )
      .bind(tx.id, actor.tenantId, match[3], ...args)
      .run()
    return write.meta.changes
      ? result({ removed: true })
      : result('Member unavailable or sharing changed. Refresh and try again.', 409)
  }
  return result('Sharing endpoint not found', 404)
}
