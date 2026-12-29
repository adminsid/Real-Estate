import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import {
  VALID_BOOKMARK_TYPES,
  inferBookmarkMetadata,
  normalizeBookmarkUrl,
  normalizeCollectionSlug,
  normalizeTags,
  type BookmarkResourceType,
  type BookmarkRoleVisibility,
  type BookmarkScope,
  type WorkspaceBookmark,
} from '../../src/domain/bookmarks'
import { BOOKMARK_SEED_VERSION, BROKERAGE_SEED_BOOKMARKS } from './bookmark-seed'

export interface BookmarkSession {
  userId: string
  tenantId: string
  role: string
}

interface BookmarkRow {
  id: string
  tenant_id: string
  scope: BookmarkScope
  owner_user_id: string | null
  url: string
  canonical_url: string
  domain: string
  title: string
  description: string
  collection: string
  resource_type: string
  tags_json: string
  role_visibility: string
  click_count: number
  last_clicked_at: string | null
  created_at: string
  updated_at: string
  starred?: number
  pinned_to_dashboard?: number
}

const ok = (data: unknown, status = 200) =>
  Response.json({ success: true, data }, { status, headers: { 'Cache-Control': 'private, no-store' } })

const err = (error: string, status = 400) =>
  Response.json({ success: false, error }, { status, headers: { 'Cache-Control': 'no-store' } })

const isManager = (role: string) => role === 'admin' || role === 'broker'

function mapRow(r: BookmarkRow): WorkspaceBookmark {
  let tags: string[] = []
  try {
    const parsed = JSON.parse(r.tags_json || '[]')
    if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === 'string')
  } catch {
    tags = []
  }
  const rt = VALID_BOOKMARK_TYPES.has(r.resource_type as BookmarkResourceType)
    ? (r.resource_type as BookmarkResourceType)
    : 'portal'
  return {
    id: r.id,
    scope: r.scope === 'brokerage' ? 'brokerage' : 'personal',
    ownerUserId: r.owner_user_id || null,
    url: r.url,
    canonicalUrl: r.canonical_url,
    domain: r.domain,
    title: r.title,
    description: r.description || '',
    collection: r.collection || 'general',
    resourceType: rt,
    tags,
    roleVisibility: r.role_visibility === 'admin_broker' ? 'admin_broker' : 'all',
    clickCount: Number(r.click_count || 0),
    lastClickedAt: r.last_clicked_at || null,
    starred: Boolean(r.starred),
    pinnedToDashboard: Boolean(r.pinned_to_dashboard),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

export async function ensureBrokerageBookmarksSeeded(
  db: D1Database,
  tenantId: string,
  force = false,
): Promise<{ inserted: number }> {
  try {
    if (!force) {
      const state = await db
        .prepare('SELECT seed_version FROM workspace_bookmark_seed_state WHERE tenant_id = ?')
        .bind(tenantId)
        .first<{ seed_version: number }>()
      if (state && Number(state.seed_version) >= BOOKMARK_SEED_VERSION) {
        return { inserted: 0 }
      }
    }

    const existing = await db
      .prepare("SELECT canonical_url FROM workspace_bookmarks WHERE tenant_id = ? AND scope = 'brokerage'")
      .bind(tenantId)
      .all<{ canonical_url: string }>()
    const existingSet = new Set((existing.results || []).map((r) => r.canonical_url))

    const statements: D1PreparedStatement[] = []
    let inserted = 0
    for (const item of BROKERAGE_SEED_BOOKMARKS) {
      const norm = normalizeBookmarkUrl(item.url)
      if (!norm || existingSet.has(norm.canonicalUrl)) continue
      existingSet.add(norm.canonicalUrl)
      inserted++
      statements.push(
        db
          .prepare(
            `INSERT INTO workspace_bookmarks
             (id, tenant_id, scope, owner_user_id, url, canonical_url, domain, title, description, collection, resource_type, tags_json, role_visibility, created_by)
             VALUES (?, ?, 'brokerage', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system')`,
          )
          .bind(
            `bm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
            tenantId,
            norm.url,
            norm.canonicalUrl,
            norm.domain,
            item.title,
            item.description,
            normalizeCollectionSlug(item.collection),
            item.resourceType,
            JSON.stringify(normalizeTags(item.tags)),
            item.roleVisibility === 'admin_broker' ? 'admin_broker' : 'all',
          ),
      )
    }

    // Batch in chunks of 50 to stay well within D1 batch limits
    for (let i = 0; i < statements.length; i += 50) {
      await db.batch(statements.slice(i, i + 50))
    }

    await db
      .prepare(
        `INSERT INTO workspace_bookmark_seed_state (tenant_id, seed_version, seeded_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(tenant_id) DO UPDATE SET seed_version = excluded.seed_version, seeded_at = datetime('now')`,
      )
      .bind(tenantId, BOOKMARK_SEED_VERSION)
      .run()

    return { inserted }
  } catch (e) {
    // Graceful no-op if migration hasn't been applied in minimal unit test DBs
    console.error('ensureBrokerageBookmarksSeeded error:', e)
    return { inserted: 0 }
  }
}

function visibilityClause(session: BookmarkSession): { sql: string; args: string[] } {
  const manager = isManager(session.role)
  const brokerageCond = manager
    ? "b.scope = 'brokerage'"
    : "b.scope = 'brokerage' AND b.role_visibility = 'all'"
  return {
    sql: `b.tenant_id = ? AND ((b.scope = 'personal' AND b.owner_user_id = ?) OR (${brokerageCond}))`,
    args: [session.tenantId, session.userId],
  }
}

export async function searchBookmarksForPalette(
  db: D1Database,
  session: BookmarkSession,
  q: string,
): Promise<Array<{ id: string; title: string; url: string; domain: string; collection: string; scope: BookmarkScope }>> {
  try {
    const tokens = q
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 5)
    if (tokens.length === 0) return []

    const vis = visibilityClause(session)
    let sql = `SELECT b.id, b.title, b.url, b.domain, b.collection, b.scope
      FROM workspace_bookmarks b
      LEFT JOIN workspace_bookmark_stars s ON s.bookmark_id = b.id AND s.user_id = ?
      WHERE ${vis.sql}`
    const args: string[] = [session.userId, ...vis.args]
    for (const tok of tokens) {
      const pat = `%${tok}%`
      sql +=
        ' AND (lower(b.title) LIKE ? OR lower(b.domain) LIKE ? OR lower(b.description) LIKE ? OR lower(b.tags_json) LIKE ? OR lower(b.collection) LIKE ?)'
      args.push(pat, pat, pat, pat, pat)
    }
    sql += ' ORDER BY COALESCE(s.pinned_to_dashboard, 0) DESC, (s.bookmark_id IS NOT NULL) DESC, b.click_count DESC, b.title COLLATE NOCASE ASC LIMIT 6'
    const res = await db.prepare(sql).bind(...args).all<{
      id: string
      title: string
      url: string
      domain: string
      collection: string
      scope: BookmarkScope
    }>()
    return res.results || []
  } catch {
    return []
  }
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true
  if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^0\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true
  if (h === '[::1]' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true
  return false
}

function decodeHtml(s: string): string {
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export async function handleBookmarksApi(
  request: Request,
  db: D1Database,
  session: BookmarkSession,
  path: string,
  url: URL,
): Promise<Response> {
  const method = request.method
  const manager = isManager(session.role)

  // GET /api/bookmarks/pinned — fast list of Dashboard-pinned bookmarks for current user
  if (path === '/api/bookmarks/pinned' && method === 'GET') {
    await ensureBrokerageBookmarksSeeded(db, session.tenantId)
    const vis = visibilityClause(session)
    const rows = await db
      .prepare(
        `SELECT b.*, 1 AS starred, s.pinned_to_dashboard
         FROM workspace_bookmarks b
         INNER JOIN workspace_bookmark_stars s ON s.bookmark_id = b.id AND s.user_id = ? AND s.pinned_to_dashboard = 1
         WHERE ${vis.sql}
         ORDER BY s.created_at ASC, b.title COLLATE NOCASE ASC
         LIMIT 24`,
      )
      .bind(session.userId, ...vis.args)
      .all<BookmarkRow>()
    return ok({ bookmarks: (rows.results || []).map(mapRow) })
  }

  // POST /api/bookmarks/seed-defaults — idempotently add any new curated brokerage defaults
  if (path === '/api/bookmarks/seed-defaults' && method === 'POST') {
    if (!manager) return err('Only brokers or admins can manage brokerage defaults', 403)
    const result = await ensureBrokerageBookmarksSeeded(db, session.tenantId, true)
    return ok(result)
  }

  // POST /api/bookmarks/preview-url — safely fetch HTML title & meta description for a pasted URL
  if (path === '/api/bookmarks/preview-url' && method === 'POST') {
    const body = await request.json<{ url?: string }>().catch(() => ({ url: '' }))
    const draft = inferBookmarkMetadata(body.url || '')
    if (!draft) return err('Enter a valid http(s) website URL', 400)

    let fetchedTitle = ''
    let fetchedDescription = ''
    try {
      const parsed = new URL(draft.url)
      if (!isBlockedHost(parsed.hostname) && draft.resourceType !== 'pdf') {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 3500)
        try {
          const resp = await fetch(draft.url, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
              'User-Agent': 'PrimeAmericaWorkspaceBot/1.0 (+https://primeamericarealestate.com)',
              Accept: 'text/html,application/xhtml+xml',
            },
          })
          const contentType = resp.headers.get('content-type') || ''
          if (resp.ok && contentType.includes('text/html')) {
            const reader = resp.body?.getReader()
            let html = ''
            if (reader) {
              const decoder = new TextDecoder()
              while (html.length < 48000) {
                const { done, value } = await reader.read()
                if (done) break
                html += decoder.decode(value, { stream: true })
                if (html.toLowerCase().includes('</head>')) break
              }
              void reader.cancel().catch(() => {})
            }
            const ogTitle =
              html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
              html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1]
            const docTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
            const metaDesc =
              html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
              html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1] ||
              html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1]
            fetchedTitle = decodeHtml(ogTitle || docTitle || '').slice(0, 180)
            fetchedDescription = decodeHtml(metaDesc || '').slice(0, 350)
          }
        } finally {
          clearTimeout(timer)
        }
      }
    } catch {
      // Fallback smoothly to inferred metadata
    }

    return ok({
      ...draft,
      title: fetchedTitle || draft.title,
      description: fetchedDescription || draft.description,
      fetchedFromWeb: Boolean(fetchedTitle || fetchedDescription),
    })
  }

  // POST /api/bookmarks/import — bulk import up to 200 bookmarks per batch (deduped by canonical_url)
  if (path === '/api/bookmarks/import' && method === 'POST') {
    const body = await request
      .json<{
        scope?: BookmarkScope
        defaultCollection?: string
        defaultTags?: string[]
        roleVisibility?: BookmarkRoleVisibility
        items?: Array<{
          url: string
          title?: string
          description?: string
          collection?: string
          resourceType?: BookmarkResourceType
          tags?: string[]
        }>
      }>()
      .catch(() => null)

    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return err('Provide at least one bookmark to import', 400)
    }
    if (body.items.length > 200) {
      return err('Import up to 200 bookmarks per batch', 400)
    }

    const scope: BookmarkScope = body.scope === 'brokerage' ? 'brokerage' : 'personal'
    if (scope === 'brokerage' && !manager) {
      return err('Only brokers or admins can import into the Brokerage Library', 403)
    }
    const roleVisibility: BookmarkRoleVisibility =
      scope === 'brokerage' && body.roleVisibility === 'admin_broker' ? 'admin_broker' : 'all'
    const defaultTags = normalizeTags(body.defaultTags || [])
    const defaultCol = body.defaultCollection ? normalizeCollectionSlug(body.defaultCollection) : null

    const existingRows = await db
      .prepare(
        scope === 'brokerage'
          ? "SELECT canonical_url FROM workspace_bookmarks WHERE tenant_id = ? AND scope = 'brokerage'"
          : "SELECT canonical_url FROM workspace_bookmarks WHERE tenant_id = ? AND scope = 'personal' AND owner_user_id = ?",
      )
      .bind(...(scope === 'brokerage' ? [session.tenantId] : [session.tenantId, session.userId]))
      .all<{ canonical_url: string }>()
    const existingSet = new Set((existingRows.results || []).map((r) => r.canonical_url))

    const statements: D1PreparedStatement[] = []
    let inserted = 0
    let skipped = 0
    let invalid = 0

    for (const raw of body.items) {
      const inferred = inferBookmarkMetadata(
        raw.url || '',
        raw.title,
        undefined,
        raw.description,
        [...(raw.tags || []), ...defaultTags],
      )
      if (!inferred) {
        invalid++
        continue
      }
      if (existingSet.has(inferred.canonicalUrl)) {
        skipped++
        continue
      }
      existingSet.add(inferred.canonicalUrl)
      inserted++

      const col = raw.collection ? normalizeCollectionSlug(raw.collection) : defaultCol || inferred.collection
      const rt =
        raw.resourceType && VALID_BOOKMARK_TYPES.has(raw.resourceType)
          ? raw.resourceType
          : inferred.resourceType

      statements.push(
        db
          .prepare(
            `INSERT INTO workspace_bookmarks
             (id, tenant_id, scope, owner_user_id, url, canonical_url, domain, title, description, collection, resource_type, tags_json, role_visibility, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `bm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
            session.tenantId,
            scope,
            scope === 'personal' ? session.userId : null,
            inferred.url,
            inferred.canonicalUrl,
            inferred.domain,
            inferred.title,
            inferred.description,
            col,
            rt,
            JSON.stringify(inferred.tags),
            roleVisibility,
            session.userId,
          ),
      )
    }

    for (let i = 0; i < statements.length; i += 50) {
      await db.batch(statements.slice(i, i + 50))
    }

    return ok({ inserted, skipped, invalid })
  }

  // POST /api/bookmarks/bulk — mass edit / move / tag / star / pin / copy / delete up to 200 bookmarks
  if (path === '/api/bookmarks/bulk' && method === 'POST') {
    const body = await request
      .json<{
        ids?: string[]
        action?: string
        collection?: string
        tags?: string[]
        resourceType?: BookmarkResourceType
        roleVisibility?: BookmarkRoleVisibility
      }>()
      .catch(() => null)

    const ids = Array.isArray(body?.ids)
      ? Array.from(new Set(body!.ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)))
      : []
    const action = body?.action || ''
    if (ids.length === 0 || ids.length > 200) {
      return err('Select 1 to 200 bookmarks for bulk actions', 400)
    }

    const vis = visibilityClause(session)
    const rowsRes = await db
      .prepare(
        `SELECT b.* FROM workspace_bookmarks b
         WHERE ${vis.sql} AND b.id IN (SELECT value FROM json_each(?))`,
      )
      .bind(...vis.args, JSON.stringify(ids))
      .all<BookmarkRow>()
    const rows = rowsRes.results || []
    if (rows.length === 0) return err('No matching bookmarks found', 404)

    const canModify = (r: BookmarkRow) =>
      r.scope === 'personal' ? r.owner_user_id === session.userId : manager

    const stmts: D1PreparedStatement[] = []
    let affected = 0

    if (['star', 'unstar', 'pin', 'unpin'].includes(action)) {
      for (const r of rows) {
        affected++
        if (action === 'star') {
          stmts.push(
            db
              .prepare(
                `INSERT INTO workspace_bookmark_stars (user_id, bookmark_id, pinned_to_dashboard)
                 VALUES (?, ?, 0) ON CONFLICT(user_id, bookmark_id) DO NOTHING`,
              )
              .bind(session.userId, r.id),
          )
        } else if (action === 'unstar') {
          stmts.push(
            db
              .prepare('DELETE FROM workspace_bookmark_stars WHERE user_id = ? AND bookmark_id = ?')
              .bind(session.userId, r.id),
          )
        } else if (action === 'pin') {
          stmts.push(
            db
              .prepare(
                `INSERT INTO workspace_bookmark_stars (user_id, bookmark_id, pinned_to_dashboard)
                 VALUES (?, ?, 1)
                 ON CONFLICT(user_id, bookmark_id) DO UPDATE SET pinned_to_dashboard = 1`,
              )
              .bind(session.userId, r.id),
          )
        } else {
          stmts.push(
            db
              .prepare(
                'UPDATE workspace_bookmark_stars SET pinned_to_dashboard = 0 WHERE user_id = ? AND bookmark_id = ?',
              )
              .bind(session.userId, r.id),
          )
        }
      }
    } else if (action === 'copy_to_brokerage') {
      if (!manager) return err('Only brokers or admins can publish to the Brokerage Library', 403)
      const existingRes = await db
        .prepare("SELECT canonical_url FROM workspace_bookmarks WHERE tenant_id = ? AND scope = 'brokerage'")
        .bind(session.tenantId)
        .all<{ canonical_url: string }>()
      const existingSet = new Set((existingRes.results || []).map((r) => r.canonical_url))
      for (const r of rows) {
        if (r.scope === 'brokerage' || existingSet.has(r.canonical_url)) continue
        existingSet.add(r.canonical_url)
        affected++
        stmts.push(
          db
            .prepare(
              `INSERT INTO workspace_bookmarks
               (id, tenant_id, scope, owner_user_id, url, canonical_url, domain, title, description, collection, resource_type, tags_json, role_visibility, created_by)
               VALUES (?, ?, 'brokerage', NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'all', ?)`,
            )
            .bind(
              `bm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
              session.tenantId,
              r.url,
              r.canonical_url,
              r.domain,
              r.title,
              r.description,
              r.collection,
              r.resource_type,
              r.tags_json,
              session.userId,
            ),
        )
      }
    } else {
      const editable = rows.filter(canModify)
      if (editable.length === 0) {
        return err('You do not have permission to edit these brokerage bookmarks', 403)
      }

      if (action === 'move') {
        const col = normalizeCollectionSlug(body?.collection)
        for (const r of editable) {
          affected++
          stmts.push(
            db
              .prepare("UPDATE workspace_bookmarks SET collection = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
              .bind(col, r.id, session.tenantId),
          )
        }
      } else if (action === 'set_type') {
        const rt = body?.resourceType
        if (!rt || !VALID_BOOKMARK_TYPES.has(rt)) return err('Choose a valid resource type', 400)
        for (const r of editable) {
          affected++
          stmts.push(
            db
              .prepare("UPDATE workspace_bookmarks SET resource_type = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
              .bind(rt, r.id, session.tenantId),
          )
        }
      } else if (action === 'set_visibility') {
        if (!manager) return err('Management access required', 403)
        const visVal: BookmarkRoleVisibility = body?.roleVisibility === 'admin_broker' ? 'admin_broker' : 'all'
        for (const r of editable.filter((x) => x.scope === 'brokerage')) {
          affected++
          stmts.push(
            db
              .prepare("UPDATE workspace_bookmarks SET role_visibility = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
              .bind(visVal, r.id, session.tenantId),
          )
        }
      } else if (action === 'add_tags' || action === 'remove_tags') {
        const delta = normalizeTags(body?.tags || [])
        if (delta.length === 0) return err('Enter at least one tag', 400)
        const deltaSet = new Set(delta)
        for (const r of editable) {
          affected++
          const current = normalizeTags(
            (() => {
              try {
                return JSON.parse(r.tags_json || '[]')
              } catch {
                return []
              }
            })(),
          )
          const next =
            action === 'add_tags'
              ? normalizeTags([...current, ...delta])
              : current.filter((t) => !deltaSet.has(t))
          stmts.push(
            db
              .prepare("UPDATE workspace_bookmarks SET tags_json = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
              .bind(JSON.stringify(next), r.id, session.tenantId),
          )
        }
      } else if (action === 'delete') {
        for (const r of editable) {
          affected++
          stmts.push(
            db.prepare('DELETE FROM workspace_bookmark_stars WHERE bookmark_id = ?').bind(r.id),
            db
              .prepare('DELETE FROM workspace_bookmarks WHERE id = ? AND tenant_id = ?')
              .bind(r.id, session.tenantId),
          )
        }
      } else {
        return err('Unknown bulk action', 400)
      }
    }

    for (let i = 0; i < stmts.length; i += 50) {
      await db.batch(stmts.slice(i, i + 50))
    }

    return ok({ affected, skipped: rows.length - affected })
  }

  // GET /api/bookmarks — paginated search + facets for 1,000's of URLs
  if (path === '/api/bookmarks' && method === 'GET') {
    await ensureBrokerageBookmarksSeeded(db, session.tenantId)

    const scopeParam = url.searchParams.get('scope') || 'personal'
    const collection = (url.searchParams.get('collection') || '').trim()
    const resourceType = (url.searchParams.get('resource_type') || '').trim()
    const tag = (url.searchParams.get('tag') || '').trim().toLowerCase()
    const domain = (url.searchParams.get('domain') || '').trim().toLowerCase()
    const q = (url.searchParams.get('q') || '').trim()
    const sort = url.searchParams.get('sort') || 'popular'
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1)
    const limit = Math.min(100, Math.max(10, parseInt(url.searchParams.get('limit') || '60', 10) || 60))
    const offset = (page - 1) * limit

    const vis = visibilityClause(session)
    let whereSql = vis.sql
    const whereArgs: (string | number)[] = [...vis.args]

    if (scopeParam === 'personal') {
      whereSql += " AND b.scope = 'personal' AND b.owner_user_id = ?"
      whereArgs.push(session.userId)
    } else if (scopeParam === 'brokerage') {
      whereSql += " AND b.scope = 'brokerage'"
    } else if (scopeParam === 'starred') {
      whereSql += ' AND s.bookmark_id IS NOT NULL'
    }

    if (collection && collection !== 'all') {
      whereSql += ' AND b.collection = ?'
      whereArgs.push(collection)
    }
    if (resourceType && resourceType !== 'all') {
      whereSql += ' AND b.resource_type = ?'
      whereArgs.push(resourceType)
    }
    if (domain) {
      whereSql += ' AND lower(b.domain) = ?'
      whereArgs.push(domain)
    }
    if (tag) {
      whereSql += ' AND lower(b.tags_json) LIKE ?'
      whereArgs.push(`%"${tag}"%`)
    }
    if (q) {
      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6)
      for (const tok of tokens) {
        const pat = `%${tok}%`
        whereSql +=
          ' AND (lower(b.title) LIKE ? OR lower(b.domain) LIKE ? OR lower(b.url) LIKE ? OR lower(b.description) LIKE ? OR lower(b.tags_json) LIKE ? OR lower(b.collection) LIKE ?)'
        whereArgs.push(pat, pat, pat, pat, pat, pat)
      }
    }

    const orderBy =
      sort === 'recent'
        ? 'b.created_at DESC, b.id DESC'
        : sort === 'title'
          ? 'b.title COLLATE NOCASE ASC, b.id ASC'
          : sort === 'domain'
            ? 'b.domain COLLATE NOCASE ASC, b.title COLLATE NOCASE ASC'
            : 'COALESCE(s.pinned_to_dashboard, 0) DESC, (s.bookmark_id IS NOT NULL) DESC, b.click_count DESC, b.title COLLATE NOCASE ASC'

    const baseJoin = `FROM workspace_bookmarks b LEFT JOIN workspace_bookmark_stars s ON s.bookmark_id = b.id AND s.user_id = ?`

    // Scope-only clause for collection facet counts (so clicking a collection still shows sibling counts)
    let facetScopeSql = vis.sql
    const facetScopeArgs: (string | number)[] = [...vis.args]
    if (scopeParam === 'personal') {
      facetScopeSql += " AND b.scope = 'personal' AND b.owner_user_id = ?"
      facetScopeArgs.push(session.userId)
    } else if (scopeParam === 'brokerage') {
      facetScopeSql += " AND b.scope = 'brokerage'"
    } else if (scopeParam === 'starred') {
      facetScopeSql += ' AND s.bookmark_id IS NOT NULL'
    }

    const [rowsRes, countRes, scopeCountsRes, collectionCountsRes, typeCountsRes] = await Promise.all([
      db
        .prepare(
          `SELECT b.*, (s.bookmark_id IS NOT NULL) AS starred, COALESCE(s.pinned_to_dashboard, 0) AS pinned_to_dashboard
           ${baseJoin} WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        )
        .bind(session.userId, ...whereArgs, limit, offset)
        .all<BookmarkRow>(),
      db
        .prepare(`SELECT COUNT(*) AS total ${baseJoin} WHERE ${whereSql}`)
        .bind(session.userId, ...whereArgs)
        .first<{ total: number }>(),
      db
        .prepare(
          `SELECT
             SUM(CASE WHEN b.scope = 'personal' THEN 1 ELSE 0 END) AS personal,
             SUM(CASE WHEN b.scope = 'brokerage' THEN 1 ELSE 0 END) AS brokerage,
             SUM(CASE WHEN s.bookmark_id IS NOT NULL THEN 1 ELSE 0 END) AS starred,
             COUNT(*) AS all_count
           ${baseJoin} WHERE ${vis.sql}`,
        )
        .bind(session.userId, ...vis.args)
        .first<{ personal: number; brokerage: number; starred: number; all_count: number }>(),
      db
        .prepare(
          `SELECT b.collection, COUNT(*) AS n ${baseJoin} WHERE ${facetScopeSql} GROUP BY b.collection ORDER BY n DESC`,
        )
        .bind(session.userId, ...facetScopeArgs)
        .all<{ collection: string; n: number }>(),
      db
        .prepare(
          `SELECT b.resource_type, COUNT(*) AS n ${baseJoin} WHERE ${facetScopeSql} GROUP BY b.resource_type ORDER BY n DESC`,
        )
        .bind(session.userId, ...facetScopeArgs)
        .all<{ resource_type: string; n: number }>(),
    ])

    const total = Number(countRes?.total || 0)
    return ok({
      bookmarks: (rowsRes.results || []).map(mapRow),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      facets: {
        scopes: {
          personal: Number(scopeCountsRes?.personal || 0),
          brokerage: Number(scopeCountsRes?.brokerage || 0),
          starred: Number(scopeCountsRes?.starred || 0),
          all: Number(scopeCountsRes?.all_count || 0),
        },
        collections: (collectionCountsRes.results || []).map((c) => ({
          id: c.collection,
          count: Number(c.n || 0),
        })),
        resourceTypes: (typeCountsRes.results || []).map((t) => ({
          id: t.resource_type,
          count: Number(t.n || 0),
        })),
      },
    })
  }

  // POST /api/bookmarks — create a single bookmark
  if (path === '/api/bookmarks' && method === 'POST') {
    const body = await request
      .json<{
        scope?: BookmarkScope
        url?: string
        title?: string
        description?: string
        collection?: string
        resourceType?: BookmarkResourceType
        tags?: string[] | string
        roleVisibility?: BookmarkRoleVisibility
        pinnedToDashboard?: boolean
      }>()
      .catch(() => null)

    const inferred = inferBookmarkMetadata(
      body?.url || '',
      body?.title,
      undefined,
      body?.description,
      normalizeTags(body?.tags || []),
    )
    if (!inferred) return err('Enter a valid http(s) website URL', 400)

    const scope: BookmarkScope = body?.scope === 'brokerage' ? 'brokerage' : 'personal'
    if (scope === 'brokerage' && !manager) {
      return err('Only brokers or admins can add to the Brokerage Library', 403)
    }

    const dup = await db
      .prepare(
        scope === 'brokerage'
          ? "SELECT id, title FROM workspace_bookmarks WHERE tenant_id = ? AND scope = 'brokerage' AND canonical_url = ?"
          : "SELECT id, title FROM workspace_bookmarks WHERE tenant_id = ? AND scope = 'personal' AND owner_user_id = ? AND canonical_url = ?",
      )
      .bind(
        ...(scope === 'brokerage'
          ? [session.tenantId, inferred.canonicalUrl]
          : [session.tenantId, session.userId, inferred.canonicalUrl]),
      )
      .first<{ id: string; title: string }>()
    if (dup) {
      return err(`Already saved as "${dup.title}" in ${scope === 'brokerage' ? 'Brokerage Library' : 'My Bookmarks'}.`, 409)
    }

    const id = `bm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
    const col = body?.collection ? normalizeCollectionSlug(body.collection) : inferred.collection
    const rt =
      body?.resourceType && VALID_BOOKMARK_TYPES.has(body.resourceType)
        ? body.resourceType
        : inferred.resourceType
    const roleVisibility: BookmarkRoleVisibility =
      scope === 'brokerage' && body?.roleVisibility === 'admin_broker' ? 'admin_broker' : 'all'

    await db
      .prepare(
        `INSERT INTO workspace_bookmarks
         (id, tenant_id, scope, owner_user_id, url, canonical_url, domain, title, description, collection, resource_type, tags_json, role_visibility, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        session.tenantId,
        scope,
        scope === 'personal' ? session.userId : null,
        inferred.url,
        inferred.canonicalUrl,
        inferred.domain,
        inferred.title,
        inferred.description,
        col,
        rt,
        JSON.stringify(inferred.tags),
        roleVisibility,
        session.userId,
      )
      .run()

    if (body?.pinnedToDashboard) {
      await db
        .prepare(
          `INSERT INTO workspace_bookmark_stars (user_id, bookmark_id, pinned_to_dashboard)
           VALUES (?, ?, 1) ON CONFLICT(user_id, bookmark_id) DO UPDATE SET pinned_to_dashboard = 1`,
        )
        .bind(session.userId, id)
        .run()
    }

    const created = await db
      .prepare(
        `SELECT b.*, (s.bookmark_id IS NOT NULL) AS starred, COALESCE(s.pinned_to_dashboard, 0) AS pinned_to_dashboard
         FROM workspace_bookmarks b
         LEFT JOIN workspace_bookmark_stars s ON s.bookmark_id = b.id AND s.user_id = ?
         WHERE b.id = ?`,
      )
      .bind(session.userId, id)
      .first<BookmarkRow>()

    return ok({ bookmark: created ? mapRow(created) : null }, 201)
  }

  // Individual bookmark routes: /api/bookmarks/:id(/star|/click)?
  const starMatch = path.match(/^\/api\/bookmarks\/([^/]+)\/star$/)
  if (starMatch && method === 'POST') {
    const bookmarkId = starMatch[1]
    const vis = visibilityClause(session)
    const exists = await db
      .prepare(`SELECT b.id FROM workspace_bookmarks b WHERE b.id = ? AND ${vis.sql}`)
      .bind(bookmarkId, ...vis.args)
      .first()
    if (!exists) return err('Bookmark not found', 404)

    const body = await request
      .json<{ starred?: boolean; pinnedToDashboard?: boolean }>()
      .catch(() => ({} as { starred?: boolean; pinnedToDashboard?: boolean }))
    const current = await db
      .prepare('SELECT pinned_to_dashboard FROM workspace_bookmark_stars WHERE user_id = ? AND bookmark_id = ?')
      .bind(session.userId, bookmarkId)
      .first<{ pinned_to_dashboard: number }>()

    const nextPinned =
      typeof body.pinnedToDashboard === 'boolean'
        ? body.pinnedToDashboard
        : Boolean(current?.pinned_to_dashboard)
    const nextStarred =
      typeof body.starred === 'boolean'
        ? body.starred || nextPinned
        : nextPinned || !current

    if (!nextStarred && !nextPinned) {
      await db
        .prepare('DELETE FROM workspace_bookmark_stars WHERE user_id = ? AND bookmark_id = ?')
        .bind(session.userId, bookmarkId)
        .run()
    } else {
      await db
        .prepare(
          `INSERT INTO workspace_bookmark_stars (user_id, bookmark_id, pinned_to_dashboard)
           VALUES (?, ?, ?)
           ON CONFLICT(user_id, bookmark_id) DO UPDATE SET pinned_to_dashboard = excluded.pinned_to_dashboard`,
        )
        .bind(session.userId, bookmarkId, nextPinned ? 1 : 0)
        .run()
    }

    return ok({ id: bookmarkId, starred: nextStarred, pinnedToDashboard: nextPinned })
  }

  const clickMatch = path.match(/^\/api\/bookmarks\/([^/]+)\/click$/)
  if (clickMatch && method === 'POST') {
    const bookmarkId = clickMatch[1]
    const vis = visibilityClause(session)
    await db
      .prepare(
        `UPDATE workspace_bookmarks SET click_count = click_count + 1, last_clicked_at = datetime('now')
         WHERE id = ? AND id IN (SELECT b.id FROM workspace_bookmarks b WHERE b.id = ? AND ${vis.sql})`,
      )
      .bind(bookmarkId, bookmarkId, ...vis.args)
      .run()
    return ok({ recorded: true })
  }

  const itemMatch = path.match(/^\/api\/bookmarks\/([^/]+)$/)
  if (itemMatch && (method === 'PUT' || method === 'DELETE')) {
    const bookmarkId = itemMatch[1]
    const existing = await db
      .prepare('SELECT * FROM workspace_bookmarks WHERE id = ? AND tenant_id = ?')
      .bind(bookmarkId, session.tenantId)
      .first<BookmarkRow>()
    if (!existing) return err('Bookmark not found', 404)

    const allowed =
      existing.scope === 'personal' ? existing.owner_user_id === session.userId : manager
    if (!allowed) return err('Forbidden', 403)

    if (method === 'DELETE') {
      await db.batch([
        db.prepare('DELETE FROM workspace_bookmark_stars WHERE bookmark_id = ?').bind(bookmarkId),
        db
          .prepare('DELETE FROM workspace_bookmarks WHERE id = ? AND tenant_id = ?')
          .bind(bookmarkId, session.tenantId),
      ])
      return ok({ deleted: true })
    }

    const body = await request
      .json<{
        url?: string
        title?: string
        description?: string
        collection?: string
        resourceType?: BookmarkResourceType
        tags?: string[] | string
        roleVisibility?: BookmarkRoleVisibility
      }>()
      .catch(() => ({} as Record<string, unknown>))

    let nextUrl = existing.url
    let nextCanonical = existing.canonical_url
    let nextDomain = existing.domain
    if (typeof body.url === 'string' && body.url.trim()) {
      const norm = normalizeBookmarkUrl(body.url)
      if (!norm) return err('Enter a valid http(s) website URL', 400)
      nextUrl = norm.url
      nextCanonical = norm.canonicalUrl
      nextDomain = norm.domain
    }

    const nextTitle =
      typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : existing.title
    const nextDescription =
      typeof body.description === 'string' ? body.description.trim().slice(0, 400) : existing.description
    const nextCollection =
      typeof body.collection === 'string' ? normalizeCollectionSlug(body.collection) : existing.collection
    const nextType =
      typeof body.resourceType === 'string' && VALID_BOOKMARK_TYPES.has(body.resourceType as BookmarkResourceType)
        ? body.resourceType
        : existing.resource_type
    const nextTags =
      body.tags !== undefined
        ? JSON.stringify(normalizeTags(body.tags))
        : existing.tags_json
    const nextVisibility =
      existing.scope === 'brokerage' &&
      (body.roleVisibility === 'all' || body.roleVisibility === 'admin_broker')
        ? body.roleVisibility
        : existing.role_visibility

    await db
      .prepare(
        `UPDATE workspace_bookmarks
         SET url = ?, canonical_url = ?, domain = ?, title = ?, description = ?, collection = ?, resource_type = ?, tags_json = ?, role_visibility = ?, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`,
      )
      .bind(
        nextUrl,
        nextCanonical,
        nextDomain,
        nextTitle,
        nextDescription,
        nextCollection,
        nextType,
        nextTags,
        nextVisibility,
        bookmarkId,
        session.tenantId,
      )
      .run()

    const updated = await db
      .prepare(
        `SELECT b.*, (s.bookmark_id IS NOT NULL) AS starred, COALESCE(s.pinned_to_dashboard, 0) AS pinned_to_dashboard
         FROM workspace_bookmarks b
         LEFT JOIN workspace_bookmark_stars s ON s.bookmark_id = b.id AND s.user_id = ?
         WHERE b.id = ?`,
      )
      .bind(session.userId, bookmarkId)
      .first<BookmarkRow>()

    return ok({ bookmark: updated ? mapRow(updated) : null })
  }

  return err('Bookmarks endpoint not found', 404)
}
