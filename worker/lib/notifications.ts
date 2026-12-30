import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'

const reply = (data: unknown, status = 200) =>
  Response.json(status < 400 ? { success: true, data } : { success: false, error: data }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })

export async function handleNotifications(request: Request, db: D1Database, session: AuthSession) {
  const path = new URL(request.url).pathname
  const method = request.method
  const privileged = ['broker', 'admin'].includes(session.role) ? 1 : 0
  const scope = 'n.tenant_id=? AND (n.user_id=? OR (n.user_id IS NULL AND ?=1))'
  if (path === '/api/notifications' && method === 'GET') {
    const rows = await db
      .prepare(
        `SELECT n.*,COALESCE(st.is_read,0) AS is_read
      FROM notifications n LEFT JOIN notification_states st
      ON st.notification_id=n.id AND st.tenant_id=n.tenant_id AND st.user_id=?
      WHERE ${scope} AND COALESCE(st.dismissed,0)=0
      ORDER BY n.created_at DESC,n.id DESC LIMIT 100`
      )
      .bind(session.userId, session.tenantId, session.userId, privileged)
      .all()
    const data = rows.results || []
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(data))
    )
    const etag =
      '"' +
      Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('') +
      '"'
    const headers = { ETag: etag, 'Cache-Control': 'no-store' }
    if (request.headers.get('If-None-Match') === etag)
      return new Response(null, { status: 304, headers })
    return Response.json({ success: true, data }, { headers })
  }
  const all = path === '/api/notifications/read-all' && method === 'POST'
  const match = path.match(/^\/api\/notifications\/([^/]+)(\/read)?$/)
  const dismiss = method === 'DELETE' && match && !match[2]
  const read = method === 'POST' && match?.[2] === '/read'
  if (!all && !dismiss && !read) return reply('Not found', 404)

  let id = ''
  if (!all) {
    try {
      id = decodeURIComponent(match![1])
    } catch {
      return reply('Invalid notification ID', 400)
    }
    if (!id || id.length > 512 || /[/\\\u0000-\u001f\u007f]/.test(id))
      return reply('Invalid notification ID', 400)
  }
  const result = await db
    .prepare(
      `INSERT INTO notification_states(tenant_id,notification_id,user_id,is_read,dismissed)
    SELECT n.tenant_id,n.id,?,1,? FROM notifications n WHERE ${scope} ${all ? '' : 'AND n.id=?'}
    ON CONFLICT(tenant_id,notification_id,user_id) DO UPDATE SET
    is_read=1,dismissed=MAX(notification_states.dismissed,excluded.dismissed)`
    )
    .bind(
      session.userId,
      dismiss ? 1 : 0,
      session.tenantId,
      session.userId,
      privileged,
      ...(all ? [] : [id])
    )
    .run()
  // An absent or inaccessible notification must not look like a saved dismissal.
  if (!all && !(result.meta.changes > 0)) return reply('Notification not found', 404)
  return reply({ success: true, updated: result.meta.changes })
}
