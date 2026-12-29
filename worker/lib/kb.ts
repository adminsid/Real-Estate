/**
 * RE Workspace — Knowledge Base (Company Brain) Worker API
 *
 * Server-enforced Tier 1 / Tier 2 / Tier 3 access control, fail-closed Tier 3 defaults,
 * zero-leak out-of-tier filtering, Tier 3 audit trail, immutable revisions,
 * unanswered questions log, automated freshness sweeps, and Markdown sync/export.
 */

import type { D1Database } from '@cloudflare/workers-types'
import {
  KB_SPACES,
  KB_SPACE_MAP,
  KB_VALID_SPACES,
  buildPortableMarkdown,
  computeKbFreshness,
  extractWikiLinks,
  normalizeAccessTier,
  normalizeAudienceRoles,
  normalizeKbSlug,
  normalizeKbTags,
  resolveKbRoleProfile,
  slugifySegment,
  type KbAccessTier,
  type KbDocStatus,
  type KbDocumentDetail,
  type KbDocumentSummaryItem,
  type KbQuestion,
  type KbQuestionStatus,
  type KbRevision,
  type KbStartCard,
} from '../../src/domain/kb'

export interface KbSession {
  userId: string
  tenantId: string
  role: string
  name?: string
  email?: string
}

interface KbDocRow {
  id: string
  tenant_id: string
  slug: string
  source_path: string
  space: string
  title: string
  content_md: string
  summary_md: string | null
  owner_name: string
  owner_user_id: string | null
  access_tier: number
  audience_roles_json: string
  tags_json: string
  related_slugs_json: string
  status: string
  archive_reason: string | null
  review_by: string | null
  last_verified_at: string | null
  source_modified_at: string | null
  content_hash: string | null
  is_pinned: number
  views_30d: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

interface KbQuestionRow {
  id: string
  tenant_id: string
  question: string
  space: string
  category: string
  ask_count: number
  status: string
  answered_doc_slug: string | null
  answer_note: string | null
  asked_by_user_id: string | null
  asked_by_role: string | null
  resolved_by_user_id: string | null
  created_at: string
  updated_at: string
}

interface KbRevisionRow {
  id: string
  tenant_id: string
  document_id: string
  slug: string
  title: string
  content_md: string
  summary_md: string | null
  frontmatter_json: string
  change_note: string
  editor_user_id: string | null
  editor_name: string
  created_at: string
}

const ok = (data: unknown, status = 200) =>
  Response.json({ success: true, data }, { status, headers: { 'Cache-Control': 'private, no-store' } })

const err = (error: string, status = 400) =>
  Response.json({ success: false, error }, { status, headers: { 'Cache-Control': 'no-store' } })

function safeParseArray(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function excerptFromMarkdown(md: string | null | undefined, maxLen = 190): string | undefined {
  if (!md) return undefined
  const plain = md
    .replace(/^#+\s+/gm, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!plain) return undefined
  return plain.length > maxLen ? `${plain.slice(0, maxLen - 1)}…` : plain
}

function mapDocSummary(row: KbDocRow, now = new Date()): KbDocumentSummaryItem {
  const accessTier = normalizeAccessTier(row.access_tier)
  const freshness = computeKbFreshness(row.space, row.source_modified_at || row.updated_at, row.review_by, now)
  const status: KbDocStatus =
    row.status === 'live' || row.status === 'archived' || row.status === 'draft' ? row.status : 'draft'
  return {
    id: row.id,
    slug: row.slug,
    sourcePath: row.source_path,
    space: row.space,
    title: row.title,
    hasSummary: Boolean(row.summary_md && row.summary_md.trim().length > 0),
    summaryExcerpt: excerptFromMarkdown(row.summary_md || row.content_md),
    ownerName: row.owner_name || 'Unassigned',
    accessTier,
    audienceRoles: safeParseArray(row.audience_roles_json),
    tags: safeParseArray(row.tags_json),
    status,
    archiveReason: row.archive_reason || null,
    reviewBy: row.review_by || null,
    lastVerifiedAt: row.last_verified_at || null,
    sourceModifiedAt: row.source_modified_at || null,
    isPinned: Boolean(row.is_pinned),
    views30d: Number(row.views_30d || 0),
    freshnessScore: freshness.score,
    isStale: freshness.isStale,
    isOverdue: freshness.isOverdue,
    updatedAt: row.updated_at,
  }
}

function mapQuestion(row: KbQuestionRow): KbQuestion {
  const status: KbQuestionStatus =
    row.status === 'answered' || row.status === 'gap' || row.status === 'archived' ? row.status : 'open'
  return {
    id: row.id,
    question: row.question,
    space: row.space,
    category: row.category,
    askCount: Number(row.ask_count || 1),
    status,
    answeredDocSlug: row.answered_doc_slug || null,
    answerNote: row.answer_note || null,
    askedByRole: row.asked_by_role || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapRevision(row: KbRevisionRow): KbRevision {
  return {
    id: row.id,
    documentId: row.document_id,
    slug: row.slug,
    title: row.title,
    contentMd: row.content_md,
    summaryMd: row.summary_md || null,
    changeNote: row.change_note || '',
    editorUserId: row.editor_user_id || null,
    editorName: row.editor_name || 'System',
    createdAt: row.created_at,
  }
}

async function computeContentHash(parts: unknown): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(parts))
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24)
}

async function logKbAccess(
  db: D1Database,
  params: {
    tenantId: string
    documentId?: string | null
    slug: string
    accessTier: number
    userId: string
    userName?: string
    userRole: string
    action: 'view' | 'download' | 'create' | 'edit' | 'archive' | 'restore' | 'verify' | 'export' | 'sync'
    detail?: string | null
  },
) {
  try {
    await db
      .prepare(
        `INSERT INTO kb_access_logs
         (id, tenant_id, document_id, slug, access_tier, user_id, user_name, user_role, action, detail)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        `kblog_${crypto.randomUUID()}`,
        params.tenantId,
        params.documentId || null,
        params.slug,
        params.accessTier,
        params.userId,
        params.userName || '',
        params.userRole,
        params.action,
        params.detail || null,
      )
      .run()
  } catch {
    // Non-fatal in case audit insert encounters transient D1 error
  }
}

async function resolveUserName(db: D1Database, session: KbSession): Promise<string> {
  if (session.name) return session.name
  try {
    const row = await db.prepare('SELECT name FROM users WHERE id = ?').bind(session.userId).first<{ name: string }>()
    if (row?.name) return row.name
  } catch {
    // users table may not exist in isolated unit tests
  }
  return session.email || session.role
}

async function resolveHasWriteOverride(db: D1Database, session: KbSession): Promise<boolean> {
  if (session.role === 'admin' || session.role === 'broker') return true
  try {
    const row = await db
      .prepare("SELECT granted FROM user_permissions WHERE user_id = ? AND module = 'learning' AND action = 'write'")
      .bind(session.userId)
      .first<{ granted: number }>()
    return row?.granted === 1
  } catch {
    return false
  }
}

function decodeSlugFromSubpath(rawSubpath: string): string {
  try {
    return normalizeKbSlug(
      rawSubpath
        .split('/')
        .map((seg) => decodeURIComponent(seg))
        .join('/'),
    )
  } catch {
    return ''
  }
}

/** Verify Bearer secret for CLI sync/export without leaking timing info. */
function isValidSyncSecret(request: Request, syncSecret?: string): boolean {
  if (!syncSecret) return false
  const auth = request.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return false
  const provided = auth.slice(7).trim()
  if (!provided || provided.length !== syncSecret.length) return false
  let diff = 0
  for (let i = 0; i < provided.length; i++) {
    diff |= provided.charCodeAt(i) ^ syncSecret.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Resolve [[wiki-links]] strictly against the caller's accessible docs.
 * Out-of-tier targets return null so lower-tier sessions never learn Tier 3 titles or paths.
 */
async function resolveAccessibleWikiLinks(
  db: D1Database,
  tenantId: string,
  links: string[],
  maxTier: number,
  includeNonLive: boolean,
): Promise<Record<string, { slug: string; title: string; space: string; accessTier: KbAccessTier } | null>> {
  const result: Record<string, { slug: string; title: string; space: string; accessTier: KbAccessTier } | null> = {}
  if (links.length === 0) return result

  const candidates = new Set<string>()
  for (const link of links) {
    candidates.add(link)
    candidates.add(`${link}/README`)
    candidates.add(`${link}/index`)
  }

  const list = Array.from(candidates)
  const placeholders = list.map(() => '?').join(',')
  const statusClause = includeNonLive ? '' : "AND status = 'live'"
  const rows = await db
    .prepare(
      `SELECT slug, title, space, access_tier
       FROM kb_documents
       WHERE tenant_id = ? AND access_tier <= ? ${statusClause} AND slug IN (${placeholders})`,
    )
    .bind(tenantId, maxTier, ...list)
    .all<{ slug: string; title: string; space: string; access_tier: number }>()

  const bySlug = new Map<string, { slug: string; title: string; space: string; accessTier: KbAccessTier }>()
  for (const r of rows.results || []) {
    bySlug.set(r.slug, {
      slug: r.slug,
      title: r.title,
      space: r.space,
      accessTier: normalizeAccessTier(r.access_tier),
    })
  }

  for (const link of links) {
    result[link] = bySlug.get(link) || bySlug.get(`${link}/README`) || bySlug.get(`${link}/index`) || null
  }
  return result
}

/**
 * Run a full KB freshness sweep for one tenant and persist the snapshot into kb_freshness_runs.
 */
export async function runKbFreshnessSweep(
  db: D1Database,
  tenantId: string,
  triggeredBy = 'manual',
): Promise<{
  id: string
  totalDocs: number
  liveDocs: number
  draftDocs: number
  archivedDocs: number
  staleDocs: number
  overdueDocs: number
  openQuestions: number
  brokenLinks: number
  createdAt: string
}> {
  const now = new Date()
  const docsRes = await db
    .prepare('SELECT * FROM kb_documents WHERE tenant_id = ?')
    .bind(tenantId)
    .all<KbDocRow>()
  const rows = docsRes.results || []

  const slugSet = new Set(rows.map((r) => r.slug))
  const spaceSet = new Set(rows.map((r) => r.space))

  let liveDocs = 0
  let draftDocs = 0
  let archivedDocs = 0
  let staleDocs = 0
  let overdueDocs = 0
  let brokenLinks = 0

  for (const r of rows) {
    if (r.status === 'live') liveDocs++
    else if (r.status === 'draft') draftDocs++
    else if (r.status === 'archived') archivedDocs++

    if (r.status !== 'archived') {
      const f = computeKbFreshness(r.space, r.source_modified_at || r.updated_at, r.review_by, now)
      if (f.isStale) staleDocs++
      if (f.isOverdue) overdueDocs++

      const links = safeParseArray(r.related_slugs_json)
      for (const link of links) {
        if (link.startsWith('.agents/') || link.startsWith('.jobs/')) continue
        if (
          !slugSet.has(link) &&
          !slugSet.has(`${link}/README`) &&
          !slugSet.has(`${link}/index`) &&
          !spaceSet.has(link)
        ) {
          brokenLinks++
        }
      }
    }
  }

  const openQRow = await db
    .prepare("SELECT COUNT(*) AS cnt FROM kb_questions WHERE tenant_id = ? AND status IN ('open', 'gap')")
    .bind(tenantId)
    .first<{ cnt: number }>()
  const openQuestions = Number(openQRow?.cnt || 0)

  const id = `kbrun_${crypto.randomUUID()}`
  const createdAt = now.toISOString()
  await db
    .prepare(
      `INSERT INTO kb_freshness_runs
       (id, tenant_id, total_docs, live_docs, draft_docs, stale_docs, overdue_docs, open_questions, broken_links, summary_json, triggered_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      tenantId,
      rows.length,
      liveDocs,
      draftDocs,
      staleDocs,
      overdueDocs,
      openQuestions,
      brokenLinks,
      JSON.stringify({ archivedDocs }),
      triggeredBy,
      createdAt,
    )
    .run()

  return {
    id,
    totalDocs: rows.length,
    liveDocs,
    draftDocs,
    archivedDocs,
    staleDocs,
    overdueDocs,
    openQuestions,
    brokenLinks,
    createdAt,
  }
}

/**
 * Weekly scheduled maintenance hook invoked from worker/index.ts `scheduled()`.
 * Runs at most once per 7 days per tenant that has KB documents and posts a brokerage
 * management notification when documents are overdue or unanswered questions await review.
 */
export async function runScheduledKbMaintenance(db: D1Database): Promise<void> {
  try {
    const tenants = await db
      .prepare('SELECT DISTINCT tenant_id FROM kb_documents')
      .all<{ tenant_id: string }>()
    const sevenDaysAgo = Date.now() - 7 * 86_400_000

    for (const { tenant_id: tenantId } of tenants.results || []) {
      const latest = await db
        .prepare('SELECT created_at FROM kb_freshness_runs WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
        .bind(tenantId)
        .first<{ created_at: string }>()
      if (latest?.created_at && new Date(latest.created_at).getTime() > sevenDaysAgo) {
        continue
      }

      const run = await runKbFreshnessSweep(db, tenantId, 'cron')
      if (run.overdueDocs > 0 || run.openQuestions > 0) {
        try {
          const msg = `Weekly KB Freshness Sweep: ${run.overdueDocs} doc(s) overdue for review, ${run.openQuestions} open knowledge question(s). Open /resources/kb to review.`
          await db
            .prepare(
              `INSERT INTO notifications (id, tenant_id, user_id, title, message, type, created_at)
               VALUES (?, ?, NULL, ?, ?, 'system', datetime('now'))`,
            )
            .bind(`notif_kb_${crypto.randomUUID()}`, tenantId, 'Knowledge Base Freshness Digest', msg)
            .run()
        } catch {
          // notifications table schema may vary in minimal test DBs
        }
      }
    }
  } catch {
    // Non-fatal if migration hasn't been applied yet
  }
}

/**
 * Command Palette (`⌘K`) KB search — strictly enforces caller's tier and live-only visibility.
 */
export async function searchKbForPalette(
  db: D1Database,
  session: KbSession,
  query: string,
): Promise<Array<{ id: string; slug: string; title: string; space: string; accessTier: KbAccessTier }>> {
  const hasWrite = await resolveHasWriteOverride(db, session)
  const profile = resolveKbRoleProfile(session.role, hasWrite)
  if (!profile.canAccess || query.trim().length < 2) return []

  const like = `%${query.trim()}%`
  const statusClause = profile.canWrite ? "AND status != 'archived'" : "AND status = 'live'"
  try {
    const res = await db
      .prepare(
        `SELECT id, slug, title, space, access_tier
         FROM kb_documents
         WHERE tenant_id = ? AND access_tier <= ? ${statusClause}
           AND (title LIKE ? OR tags_json LIKE ? OR space LIKE ? OR slug LIKE ?)
         ORDER BY is_pinned DESC, views_30d DESC, updated_at DESC
         LIMIT 5`,
      )
      .bind(session.tenantId, profile.maxTier, like, like, like, like)
      .all<{ id: string; slug: string; title: string; space: string; access_tier: number }>()
    return (res.results || []).map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      space: r.space,
      accessTier: normalizeAccessTier(r.access_tier),
    }))
  } catch {
    return []
  }
}

/**
 * Main HTTP router for `/api/kb/*`.
 * Handles both normal Workspace session requests AND secret-authenticated CLI sync/export requests.
 */
export async function handleKbApi(
  request: Request,
  db: D1Database,
  session: KbSession | null,
  path: string,
  url: URL,
  options?: { syncSecret?: string },
): Promise<Response> {
  const method = request.method
  const syncAuthed = isValidSyncSecret(request, options?.syncSecret)

  // ── 1. CLI / Admin Sync Push: POST /api/kb/sync ─────────────────────────────
  if (path === '/api/kb/sync' && method === 'POST') {
    if (!syncAuthed && (!session || session.role !== 'admin')) {
      return err('Admin privileges or valid KB sync credential required', 403)
    }

    let body: {
      tenantId?: string
      dryRun?: boolean
      documents?: Array<{
        slug?: string
        sourcePath?: string
        space?: string
        title?: string
        contentMd?: string
        summaryMd?: string | null
        ownerName?: string
        accessTier?: number
        audienceRoles?: string[]
        tags?: string[]
        relatedSlugs?: string[]
        status?: string
        reviewBy?: string | null
        lastVerifiedAt?: string | null
        sourceModifiedAt?: string | null
        contentHash?: string | null
        isPinned?: boolean
      }>
    }
    try {
      body = await request.json()
    } catch {
      return err('Invalid JSON body', 400)
    }

    const tenantId = syncAuthed
      ? (request.headers.get('X-KB-Tenant-Id') || body.tenantId || '').trim()
      : session!.tenantId
    if (!tenantId) return err('tenantId is required', 400)
    if (!Array.isArray(body.documents)) return err('documents array is required', 400)

    const dryRun = Boolean(body.dryRun)
    const existingRes = await db
      .prepare('SELECT id, slug, content_hash FROM kb_documents WHERE tenant_id = ?')
      .bind(tenantId)
      .all<{ id: string; slug: string; content_hash: string | null }>()
    const existingBySlug = new Map((existingRes.results || []).map((r) => [r.slug, r]))

    let inserted = 0
    let updated = 0
    let unchanged = 0
    let invalid = 0

    const actorId = session?.userId || 'kb-sync-cli'
    const actorName = session ? await resolveUserName(db, session) : 'Company Brain Sync CLI'
    const actorRole = session?.role || 'admin'

    for (const item of body.documents) {
      const slug = normalizeKbSlug(item.slug || item.sourcePath || '')
      const title = String(item.title || '').trim()
      if (!slug || !title) {
        invalid++
        continue
      }

      const space = KB_VALID_SPACES.has(String(item.space || '')) ? String(item.space) : 'knowledge'
      const accessTier = normalizeAccessTier(item.accessTier)
      const status: KbDocStatus =
        item.status === 'live' || item.status === 'archived' || item.status === 'draft' ? item.status : 'live'
      const contentMd = String(item.contentMd || '')
      const summaryMd = item.summaryMd ? String(item.summaryMd) : null
      const tags = normalizeKbTags(item.tags || [space])
      const audienceRoles = normalizeAudienceRoles(item.audienceRoles, accessTier)
      const relatedSlugs =
        Array.isArray(item.relatedSlugs) && item.relatedSlugs.length > 0
          ? item.relatedSlugs.map((s) => normalizeKbSlug(s)).filter(Boolean)
          : extractWikiLinks(contentMd)
      const sourcePath = item.sourcePath ? String(item.sourcePath) : `${slug}.md`
      const ownerName = String(item.ownerName || 'Unassigned').trim() || 'Unassigned'
      const reviewBy = item.reviewBy ? String(item.reviewBy).slice(0, 10) : null
      const lastVerifiedAt = item.lastVerifiedAt ? String(item.lastVerifiedAt).slice(0, 10) : null
      const sourceModifiedAt = item.sourceModifiedAt
        ? String(item.sourceModifiedAt).slice(0, 10)
        : new Date().toISOString().slice(0, 10)
      const contentHash =
        item.contentHash ||
        (await computeContentHash({ title, space, accessTier, status, contentMd, summaryMd, tags, reviewBy }))

      const existing = existingBySlug.get(slug)
      if (existing && existing.content_hash === contentHash) {
        unchanged++
        continue
      }

      if (dryRun) {
        if (existing) updated++
        else inserted++
        continue
      }

      if (existing) {
        await db
          .prepare(
            `UPDATE kb_documents
             SET source_path = ?, space = ?, title = ?, content_md = ?, summary_md = ?,
                 owner_name = ?, access_tier = ?, audience_roles_json = ?, tags_json = ?,
                 related_slugs_json = ?, status = ?, review_by = ?, last_verified_at = COALESCE(?, last_verified_at),
                 source_modified_at = ?, content_hash = ?, is_pinned = ?, updated_by = ?, updated_at = datetime('now')
             WHERE id = ? AND tenant_id = ?`,
          )
          .bind(
            sourcePath,
            space,
            title,
            contentMd,
            summaryMd,
            ownerName,
            accessTier,
            JSON.stringify(audienceRoles),
            JSON.stringify(tags),
            JSON.stringify(relatedSlugs),
            status,
            reviewBy,
            lastVerifiedAt,
            sourceModifiedAt,
            contentHash,
            item.isPinned ? 1 : 0,
            actorId,
            existing.id,
            tenantId,
          )
          .run()

        await db
          .prepare(
            `INSERT INTO kb_revisions (id, tenant_id, document_id, slug, title, content_md, summary_md, frontmatter_json, change_note, editor_user_id, editor_name)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `kbrev_${crypto.randomUUID()}`,
            tenantId,
            existing.id,
            slug,
            title,
            contentMd,
            summaryMd,
            JSON.stringify({ space, ownerName, accessTier, status, reviewBy, tags, audienceRoles }),
            'Synced from company-brain Markdown source',
            actorId,
            actorName,
          )
          .run()
        updated++
      } else {
        const docId = `kbdoc_${crypto.randomUUID()}`
        await db
          .prepare(
            `INSERT INTO kb_documents
             (id, tenant_id, slug, source_path, space, title, content_md, summary_md, owner_name, access_tier,
              audience_roles_json, tags_json, related_slugs_json, status, review_by, last_verified_at,
              source_modified_at, content_hash, is_pinned, created_by, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            docId,
            tenantId,
            slug,
            sourcePath,
            space,
            title,
            contentMd,
            summaryMd,
            ownerName,
            accessTier,
            JSON.stringify(audienceRoles),
            JSON.stringify(tags),
            JSON.stringify(relatedSlugs),
            status,
            reviewBy,
            lastVerifiedAt,
            sourceModifiedAt,
            contentHash,
            item.isPinned ? 1 : 0,
            actorId,
            actorId,
          )
          .run()

        await db
          .prepare(
            `INSERT INTO kb_revisions (id, tenant_id, document_id, slug, title, content_md, summary_md, frontmatter_json, change_note, editor_user_id, editor_name)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `kbrev_${crypto.randomUUID()}`,
            tenantId,
            docId,
            slug,
            title,
            contentMd,
            summaryMd,
            JSON.stringify({ space, ownerName, accessTier, status, reviewBy, tags, audienceRoles }),
            'Initial sync from company-brain Markdown source',
            actorId,
            actorName,
          )
          .run()
        inserted++
      }
    }

    if (!dryRun) {
      await logKbAccess(db, {
        tenantId,
        slug: '*',
        accessTier: 3,
        userId: actorId,
        userName: actorName,
        userRole: actorRole,
        action: 'sync',
        detail: `inserted=${inserted} updated=${updated} unchanged=${unchanged} invalid=${invalid}`,
      })
      await runKbFreshnessSweep(db, tenantId, 'sync')
    }

    return ok({ tenantId, dryRun, inserted, updated, unchanged, invalid, totalProcessed: inserted + updated + unchanged })
  }

  // ── 2. Portable Export: GET /api/kb/export ──────────────────────────────────
  if (path === '/api/kb/export' && method === 'GET') {
    if (!syncAuthed && (!session || !['admin', 'broker'].includes(session.role))) {
      return err('Broker or Admin privileges required to export KB', 403)
    }

    const tenantId = syncAuthed
      ? (request.headers.get('X-KB-Tenant-Id') || url.searchParams.get('tenant_id') || '').trim()
      : session!.tenantId
    if (!tenantId) return err('tenant_id is required', 400)

    const rows = await db
      .prepare('SELECT * FROM kb_documents WHERE tenant_id = ? ORDER BY source_path ASC')
      .bind(tenantId)
      .all<KbDocRow>()

    const documents = (rows.results || []).map((r) => ({
      id: r.id,
      slug: r.slug,
      sourcePath: r.source_path,
      space: r.space,
      title: r.title,
      contentMd: r.content_md,
      summaryMd: r.summary_md,
      ownerName: r.owner_name,
      accessTier: normalizeAccessTier(r.access_tier),
      audienceRoles: safeParseArray(r.audience_roles_json),
      tags: safeParseArray(r.tags_json),
      status: r.status,
      archiveReason: r.archive_reason,
      reviewBy: r.review_by,
      lastVerifiedAt: r.last_verified_at,
      sourceModifiedAt: r.source_modified_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))

    await logKbAccess(db, {
      tenantId,
      slug: '*',
      accessTier: 3,
      userId: session?.userId || 'kb-sync-cli',
      userName: session ? await resolveUserName(db, session) : 'Company Brain Sync CLI',
      userRole: session?.role || 'admin',
      action: 'export',
      detail: `exported=${documents.length}`,
    })

    return ok({ exportedAt: new Date().toISOString(), tenantId, count: documents.length, documents })
  }

  // ── All remaining routes require an authenticated Workspace session ─────────
  if (!session) {
    return err('Authentication required', 401)
  }

  const hasWriteOverride = await resolveHasWriteOverride(db, session)
  const profile = resolveKbRoleProfile(session.role, hasWriteOverride)
  if (!profile.canAccess) {
    return err('Knowledge Base access is restricted to internal brokerage staff', 403)
  }

  const tenantId = session.tenantId
  const userName = await resolveUserName(db, session)

  // ── 3. List & Search Docs: GET /api/kb/docs ─────────────────────────────────
  if (path === '/api/kb/docs' && method === 'GET') {
    const space = (url.searchParams.get('space') || '').trim()
    const tag = (url.searchParams.get('tag') || '').trim().toLowerCase()
    const q = (url.searchParams.get('q') || '').trim()
    const tierParam = url.searchParams.get('tier')
    const statusParam = (url.searchParams.get('status') || '').trim()
    const myRoleOnly = url.searchParams.get('my_role') === '1' || url.searchParams.get('my_role') === 'true'
    const staleOnly = url.searchParams.get('stale') === '1' || url.searchParams.get('stale') === 'true'
    const sort = (url.searchParams.get('sort') || 'recent').trim()

    // Non-stewards strictly see live docs <= maxTier.
    // Stewards default to non-archived (live + draft) unless status is explicitly requested.
    const statusSql = profile.canWrite
      ? statusParam && ['live', 'draft', 'archived'].includes(statusParam)
        ? 'AND status = ?'
        : "AND status != 'archived'"
      : "AND status = 'live'"
    const statusBind =
      profile.canWrite && statusParam && ['live', 'draft', 'archived'].includes(statusParam) ? [statusParam] : []

    const allAccessibleRes = await db
      .prepare(
        `SELECT * FROM kb_documents
         WHERE tenant_id = ? AND access_tier <= ? ${profile.canWrite ? '' : "AND status = 'live'"}
         ORDER BY is_pinned DESC, updated_at DESC`,
      )
      .bind(tenantId, profile.maxTier)
      .all<KbDocRow>()
    const allAccessible = allAccessibleRes.results || []

    const now = new Date()
    const mappedAll = allAccessible.map((r) => mapDocSummary(r, now))

    // Space facets (excluding archived unless steward explicitly viewing archived)
    const spaceCounts: Record<string, number> = {}
    const tierCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0 }
    const statusCounts: Record<string, number> = { live: 0, draft: 0, archived: 0 }
    const tagCounts = new Map<string, number>()

    for (const d of mappedAll) {
      statusCounts[d.status] = (statusCounts[d.status] || 0) + 1
      if (d.status !== 'archived') {
        spaceCounts[d.space] = (spaceCounts[d.space] || 0) + 1
        tierCounts[d.accessTier] = (tierCounts[d.accessTier] || 0) + 1
        for (const t of d.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1)
      }
    }

    // Build personalized "Start Here for Your Role" cards strictly from accessible live docs
    const liveBySlug = new Map(mappedAll.filter((d) => d.status === 'live').map((d) => [d.slug, d]))
    const startHere: KbStartCard[] = []
    for (const s of profile.startSlugs) {
      const found = liveBySlug.get(s.slug)
      if (found) {
        startHere.push({ slug: found.slug, title: found.title, space: found.space, reason: s.reason })
      }
    }

    // Apply query filters
    let filtered = mappedAll.filter((d) => {
      if (!profile.canWrite) return d.status === 'live'
      if (statusParam === 'all') return true
      if (statusParam && ['live', 'draft', 'archived'].includes(statusParam)) return d.status === statusParam
      return d.status !== 'archived'
    })

    if (space && space !== 'all') {
      filtered = filtered.filter((d) => d.space === space)
    }
    if (tierParam && ['1', '2', '3'].includes(tierParam)) {
      const reqTier = Number(tierParam)
      if (reqTier <= profile.maxTier) {
        filtered = filtered.filter((d) => d.accessTier === reqTier)
      } else {
        filtered = []
      }
    }
    if (tag) {
      filtered = filtered.filter((d) => d.tags.includes(tag))
    }
    if (myRoleOnly) {
      filtered = filtered.filter((d) => d.audienceRoles.includes(session.role))
    }
    if (staleOnly && profile.canWrite) {
      filtered = filtered.filter((d) => d.isStale || d.isOverdue)
    }

    if (q) {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
      const contentBySlug = new Map(allAccessible.map((r) => [r.slug, `${r.content_md}\n${r.summary_md || ''}`.toLowerCase()]))
      const scored = filtered
        .map((d) => {
          const titleHay = `${d.title} ${d.slug} ${d.space} ${d.tags.join(' ')} ${d.ownerName}`.toLowerCase()
          const bodyHay = contentBySlug.get(d.slug) || ''
          let score = 0
          for (const term of terms) {
            if (d.title.toLowerCase().includes(term)) score += 10
            if (d.tags.some((t) => t.includes(term))) score += 6
            if (titleHay.includes(term)) score += 4
            if (bodyHay.includes(term)) score += 2
          }
          return { doc: d, score }
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || b.doc.updatedAt.localeCompare(a.doc.updatedAt))
      filtered = scored.map((x) => x.doc)
    } else if (sort === 'title') {
      filtered.sort((a, b) => a.title.localeCompare(b.title))
    } else if (sort === 'freshness') {
      filtered.sort((a, b) => a.freshnessScore - b.freshnessScore || a.title.localeCompare(b.title))
    } else if (sort === 'popular') {
      filtered.sort((a, b) => b.views30d - a.views30d || b.updatedAt.localeCompare(a.updatedAt))
    } else {
      filtered.sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          (b.sourceModifiedAt || b.updatedAt).localeCompare(a.sourceModifiedAt || a.updatedAt) ||
          a.title.localeCompare(b.title),
      )
    }

    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 30)
      .map(([name, count]) => ({ name, count }))

    // Avoid unused variables warning when building statusSql
    void statusSql
    void statusBind

    return ok({
      roleProfile: {
        role: profile.role,
        label: profile.label,
        maxTier: profile.maxTier,
        canWrite: profile.canWrite,
        canArchive: profile.canArchive,
        canViewAudit: profile.canViewAudit,
      },
      startHere,
      total: filtered.length,
      documents: filtered,
      facets: {
        spaces: KB_SPACES.filter((s) => (spaceCounts[s.id] || 0) > 0 || profile.canWrite).map((s) => ({
          id: s.id,
          label: s.label,
          color: s.color,
          count: spaceCounts[s.id] || 0,
        })),
        tiers: [1, 2, 3]
          .filter((t) => t <= profile.maxTier)
          .map((t) => ({ tier: t, count: tierCounts[t] || 0 })),
        statuses: profile.canWrite ? statusCounts : { live: statusCounts.live || 0 },
        topTags,
      },
    })
  }

  // ── 4. Create Document: POST /api/kb/docs ───────────────────────────────────
  if (path === '/api/kb/docs' && method === 'POST') {
    if (!profile.canWrite) {
      return err('Steward or Broker/Admin privileges required to create documents', 403)
    }

    let body: {
      title?: string
      space?: string
      slug?: string
      contentMd?: string
      summaryMd?: string | null
      ownerName?: string
      accessTier?: number
      audienceRoles?: string[]
      tags?: string[]
      status?: string
      reviewBy?: string | null
      isPinned?: boolean
      changeNote?: string
    }
    try {
      body = await request.json()
    } catch {
      return err('Invalid JSON body', 400)
    }

    const title = String(body.title || '').trim()
    if (!title) return err('Document title is required', 400)

    const space = KB_VALID_SPACES.has(String(body.space || '')) ? String(body.space) : 'operations'
    const slug =
      normalizeKbSlug(body.slug || '') || `${space}/${slugifySegment(title) || `doc-${Date.now()}`}`
    if (!slug) return err('Invalid document slug', 400)

    const accessTier = normalizeAccessTier(body.accessTier)
    if (accessTier > profile.maxTier) {
      return err('Cannot create a document above your role access tier', 403)
    }

    const status: KbDocStatus =
      body.status === 'live' || body.status === 'draft' ? body.status : 'draft'
    const contentMd = String(body.contentMd || '').trim()
    const summaryMd = body.summaryMd ? String(body.summaryMd).trim() : null
    const ownerName = String(body.ownerName || userName || 'Unassigned').trim()
    const tags = normalizeKbTags(body.tags?.length ? body.tags : [space])
    const audienceRoles = normalizeAudienceRoles(body.audienceRoles, accessTier)
    const relatedSlugs = extractWikiLinks(contentMd)
    const today = new Date().toISOString().slice(0, 10)
    const defaultReviewDays = KB_SPACE_MAP[space]?.fastMoving ? 90 : 180
    const reviewBy =
      body.reviewBy && /^\d{4}-\d{2}-\d{2}/.test(body.reviewBy)
        ? body.reviewBy.slice(0, 10)
        : new Date(Date.now() + defaultReviewDays * 86_400_000).toISOString().slice(0, 10)

    const existing = await db
      .prepare('SELECT id FROM kb_documents WHERE tenant_id = ? AND slug = ?')
      .bind(tenantId, slug)
      .first<{ id: string }>()
    if (existing) {
      return err(`A document with slug "${slug}" already exists`, 409)
    }

    const docId = `kbdoc_${crypto.randomUUID()}`
    const sourcePath = `${slug}.md`
    const contentHash = await computeContentHash({
      title,
      space,
      accessTier,
      status,
      contentMd,
      summaryMd,
      tags,
      reviewBy,
    })

    await db
      .prepare(
        `INSERT INTO kb_documents
         (id, tenant_id, slug, source_path, space, title, content_md, summary_md, owner_name, owner_user_id,
          access_tier, audience_roles_json, tags_json, related_slugs_json, status, review_by,
          last_verified_at, source_modified_at, content_hash, is_pinned, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        docId,
        tenantId,
        slug,
        sourcePath,
        space,
        title,
        contentMd,
        summaryMd,
        ownerName,
        session.userId,
        accessTier,
        JSON.stringify(audienceRoles),
        JSON.stringify(tags),
        JSON.stringify(relatedSlugs),
        status,
        reviewBy,
        today,
        today,
        contentHash,
        body.isPinned ? 1 : 0,
        session.userId,
        session.userId,
      )
      .run()

    await db
      .prepare(
        `INSERT INTO kb_revisions (id, tenant_id, document_id, slug, title, content_md, summary_md, frontmatter_json, change_note, editor_user_id, editor_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        `kbrev_${crypto.randomUUID()}`,
        tenantId,
        docId,
        slug,
        title,
        contentMd,
        summaryMd,
        JSON.stringify({ space, ownerName, accessTier, status, reviewBy, tags, audienceRoles }),
        String(body.changeNote || 'Created document'),
        session.userId,
        userName,
      )
      .run()

    await logKbAccess(db, {
      tenantId,
      documentId: docId,
      slug,
      accessTier,
      userId: session.userId,
      userName,
      userRole: session.role,
      action: 'create',
      detail: `status=${status}`,
    })

    const created = await db
      .prepare('SELECT * FROM kb_documents WHERE id = ?')
      .bind(docId)
      .first<KbDocRow>()
    return ok({ document: created ? mapDocSummary(created) : null, id: docId, slug }, 201)
  }

  // ── 5. Unanswered Questions Routes (/api/kb/questions*) ─────────────────────
  if (path === '/api/kb/questions' && method === 'GET') {
    const statusFilter = (url.searchParams.get('status') || '').trim()
    const whereStatus =
      statusFilter && ['open', 'answered', 'gap', 'archived'].includes(statusFilter)
        ? 'AND status = ?'
        : "AND status != 'archived'"
    const binds =
      statusFilter && ['open', 'answered', 'gap', 'archived'].includes(statusFilter)
        ? [tenantId, statusFilter]
        : [tenantId]
    const res = await db
      .prepare(
        `SELECT * FROM kb_questions
         WHERE tenant_id = ? ${whereStatus}
         ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'gap' THEN 1 ELSE 2 END, ask_count DESC, updated_at DESC
         LIMIT 100`,
      )
      .bind(...binds)
      .all<KbQuestionRow>()
    return ok({ questions: (res.results || []).map(mapQuestion) })
  }

  if (path === '/api/kb/questions' && method === 'POST') {
    let body: { question?: string; space?: string; category?: string }
    try {
      body = await request.json()
    } catch {
      return err('Invalid JSON body', 400)
    }
    const question = String(body.question || '').trim()
    if (question.length < 5) return err('Please enter a clear question (at least 5 characters)', 400)

    const space = KB_VALID_SPACES.has(String(body.space || '')) ? String(body.space) : 'general'
    const category = String(body.category || 'Other').trim().slice(0, 40) || 'Other'

    // Deduplicate case-insensitively against open/gap questions
    const existing = await db
      .prepare(
        `SELECT * FROM kb_questions
         WHERE tenant_id = ? AND status IN ('open', 'gap') AND LOWER(question) = LOWER(?)
         LIMIT 1`,
      )
      .bind(tenantId, question)
      .first<KbQuestionRow>()
    if (existing) {
      await db
        .prepare("UPDATE kb_questions SET ask_count = ask_count + 1, updated_at = datetime('now') WHERE id = ?")
        .bind(existing.id)
        .run()
      const refreshed = await db
        .prepare('SELECT * FROM kb_questions WHERE id = ?')
        .bind(existing.id)
        .first<KbQuestionRow>()
      return ok({ question: refreshed ? mapQuestion(refreshed) : mapQuestion(existing), deduplicated: true }, 200)
    }

    const qId = `kbq_${crypto.randomUUID()}`
    await db
      .prepare(
        `INSERT INTO kb_questions (id, tenant_id, question, space, category, ask_count, status, asked_by_user_id, asked_by_role)
         VALUES (?, ?, ?, ?, ?, 1, 'open', ?, ?)`,
      )
      .bind(qId, tenantId, question, space, category, session.userId, session.role)
      .run()
    const created = await db.prepare('SELECT * FROM kb_questions WHERE id = ?').bind(qId).first<KbQuestionRow>()
    return ok({ question: created ? mapQuestion(created) : null, deduplicated: false }, 201)
  }

  const qUpvoteMatch = path.match(/^\/api\/kb\/questions\/([^/]+)\/upvote$/)
  if (qUpvoteMatch && method === 'POST') {
    const qId = decodeURIComponent(qUpvoteMatch[1])
    const res = await db
      .prepare(
        "UPDATE kb_questions SET ask_count = ask_count + 1, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?",
      )
      .bind(qId, tenantId)
      .run()
    if (!res.meta.changes) return err('Question not found', 404)
    const updated = await db.prepare('SELECT * FROM kb_questions WHERE id = ?').bind(qId).first<KbQuestionRow>()
    return ok({ question: updated ? mapQuestion(updated) : null })
  }

  const qPatchMatch = path.match(/^\/api\/kb\/questions\/([^/]+)$/)
  if (qPatchMatch && (method === 'PATCH' || method === 'PUT')) {
    if (!profile.canWrite) return err('Steward privileges required to resolve questions', 403)
    const qId = decodeURIComponent(qPatchMatch[1])
    let body: { status?: string; answeredDocSlug?: string | null; answerNote?: string | null; space?: string }
    try {
      body = await request.json()
    } catch {
      return err('Invalid JSON body', 400)
    }

    const status = ['open', 'answered', 'gap', 'archived'].includes(String(body.status || ''))
      ? String(body.status)
      : 'answered'
    const answeredDocSlug = body.answeredDocSlug ? normalizeKbSlug(body.answeredDocSlug) : null
    const answerNote = body.answerNote ? String(body.answerNote).trim() : null
    const space = body.space && KB_VALID_SPACES.has(body.space) ? body.space : undefined

    const res = await db
      .prepare(
        `UPDATE kb_questions
         SET status = ?, answered_doc_slug = ?, answer_note = ?, space = COALESCE(?, space),
             resolved_by_user_id = ?, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`,
      )
      .bind(status, answeredDocSlug, answerNote, space || null, session.userId, qId, tenantId)
      .run()
    if (!res.meta.changes) return err('Question not found', 404)
    const updated = await db.prepare('SELECT * FROM kb_questions WHERE id = ?').bind(qId).first<KbQuestionRow>()
    return ok({ question: updated ? mapQuestion(updated) : null })
  }

  // ── 6. Governance Health, Freshness Sweep & Audit Log ───────────────────────
  if (path === '/api/kb/governance/health' && method === 'GET') {
    if (!profile.canViewAudit) {
      return err('Broker or Admin privileges required for KB governance dashboard', 403)
    }

    const now = new Date()
    const [docsRes, qRes, runsRes, logsRes] = await Promise.all([
      db.prepare('SELECT * FROM kb_documents WHERE tenant_id = ?').bind(tenantId).all<KbDocRow>(),
      db
        .prepare("SELECT COUNT(*) AS cnt FROM kb_questions WHERE tenant_id = ? AND status IN ('open', 'gap')")
        .bind(tenantId)
        .first<{ cnt: number }>(),
      db
        .prepare('SELECT * FROM kb_freshness_runs WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 10')
        .bind(tenantId)
        .all(),
      db
        .prepare('SELECT * FROM kb_access_logs WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50')
        .bind(tenantId)
        .all(),
    ])

    const rows = docsRes.results || []
    const slugSet = new Set(rows.map((r) => r.slug))
    const spaceSet = new Set(rows.map((r) => r.space))

    const bySpace = new Map<string, { count: number; totalScore: number; stale: number }>()
    const overdueQueue: KbDocumentSummaryItem[] = []
    const brokenLinks: Array<{ fromSlug: string; fromTitle: string; target: string }> = []
    let liveDocs = 0
    let draftDocs = 0
    let archivedDocs = 0
    let staleDocs = 0
    let missingSummary = 0
    let missingOwner = 0

    for (const r of rows) {
      const item = mapDocSummary(r, now)
      if (item.status === 'live') liveDocs++
      else if (item.status === 'draft') draftDocs++
      else archivedDocs++

      if (item.status !== 'archived') {
        if (!item.hasSummary) missingSummary++
        if (!item.ownerName || item.ownerName === 'Unassigned') missingOwner++
        if (item.isStale || item.isOverdue) {
          staleDocs++
          overdueQueue.push(item)
        }

        const agg = bySpace.get(item.space) || { count: 0, totalScore: 0, stale: 0 }
        agg.count++
        agg.totalScore += item.freshnessScore
        if (item.isStale || item.isOverdue) agg.stale++
        bySpace.set(item.space, agg)

        for (const link of safeParseArray(r.related_slugs_json)) {
          if (link.startsWith('.agents/') || link.startsWith('.jobs/')) continue
          if (
            !slugSet.has(link) &&
            !slugSet.has(`${link}/README`) &&
            !slugSet.has(`${link}/index`) &&
            !spaceSet.has(link)
          ) {
            brokenLinks.push({ fromSlug: item.slug, fromTitle: item.title, target: link })
          }
        }
      }
    }

    overdueQueue.sort((a, b) => a.freshnessScore - b.freshnessScore || (a.reviewBy || '9999').localeCompare(b.reviewBy || '9999'))

    const freshnessBySpace = Array.from(bySpace.entries())
      .map(([space, agg]) => ({
        space,
        label: KB_SPACE_MAP[space]?.label || space,
        color: KB_SPACE_MAP[space]?.color || '#6366F1',
        count: agg.count,
        avgScore: Math.round(agg.totalScore / agg.count),
        staleCount: agg.stale,
      }))
      .sort((a, b) => a.avgScore - b.avgScore || a.space.localeCompare(b.space))

    return ok({
      kpis: {
        totalDocs: rows.length,
        liveDocs,
        draftDocs,
        archivedDocs,
        staleDocs,
        missingSummary,
        missingOwner,
        openQuestions: Number(qRes?.cnt || 0),
        brokenLinksCount: brokenLinks.length,
      },
      freshnessBySpace,
      overdueQueue: overdueQueue.slice(0, 40),
      brokenLinks: brokenLinks.slice(0, 40),
      recentRuns: runsRes.results || [],
      recentAuditLogs: (logsRes.results || []).map((l: any) => ({
        id: l.id,
        slug: l.slug,
        accessTier: Number(l.access_tier),
        userId: l.user_id,
        userName: l.user_name,
        userRole: l.user_role,
        action: l.action,
        detail: l.detail || null,
        createdAt: l.created_at,
      })),
    })
  }

  if (path === '/api/kb/governance/sweep' && method === 'POST') {
    if (!profile.canViewAudit) {
      return err('Broker or Admin privileges required to trigger freshness sweep', 403)
    }
    const run = await runKbFreshnessSweep(db, tenantId, session.userId)
    return ok({ run })
  }

  // ── 7. Document-Scoped Routes (/api/kb/docs/<slug>[/action]) ────────────────
  if (path.startsWith('/api/kb/docs/')) {
    const rest = path.slice('/api/kb/docs/'.length)

    // 7a. Restore revision: POST /api/kb/docs/<slug>/revisions/<revId>/restore
    const revRestoreMatch = rest.match(/^(.+)\/revisions\/([^/]+)\/restore$/)
    if (revRestoreMatch && method === 'POST') {
      if (!profile.canWrite) return err('Steward privileges required to restore revisions', 403)
      const slug = decodeSlugFromSubpath(revRestoreMatch[1])
      const revId = decodeURIComponent(revRestoreMatch[2])
      if (!slug) return err('Invalid document slug', 400)

      const doc = await db
        .prepare('SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ? AND access_tier <= ?')
        .bind(tenantId, slug, profile.maxTier)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      const rev = await db
        .prepare('SELECT * FROM kb_revisions WHERE id = ? AND document_id = ? AND tenant_id = ?')
        .bind(revId, doc.id, tenantId)
        .first<KbRevisionRow>()
      if (!rev) return err('Revision not found', 404)

      const relatedSlugs = extractWikiLinks(rev.content_md)
      const today = new Date().toISOString().slice(0, 10)
      const contentHash = await computeContentHash({
        title: rev.title,
        space: doc.space,
        accessTier: doc.access_tier,
        status: doc.status,
        contentMd: rev.content_md,
        summaryMd: rev.summary_md,
      })

      await db
        .prepare(
          `UPDATE kb_documents
           SET title = ?, content_md = ?, summary_md = ?, related_slugs_json = ?,
               source_modified_at = ?, content_hash = ?, updated_by = ?, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`,
        )
        .bind(
          rev.title,
          rev.content_md,
          rev.summary_md,
          JSON.stringify(relatedSlugs),
          today,
          contentHash,
          session.userId,
          doc.id,
          tenantId,
        )
        .run()

      await db
        .prepare(
          `INSERT INTO kb_revisions (id, tenant_id, document_id, slug, title, content_md, summary_md, frontmatter_json, change_note, editor_user_id, editor_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `kbrev_${crypto.randomUUID()}`,
          tenantId,
          doc.id,
          doc.slug,
          rev.title,
          rev.content_md,
          rev.summary_md,
          rev.frontmatter_json || '{}',
          `Restored revision ${rev.id.slice(0, 12)} (${rev.created_at})`,
          session.userId,
          userName,
        )
        .run()

      await logKbAccess(db, {
        tenantId,
        documentId: doc.id,
        slug: doc.slug,
        accessTier: normalizeAccessTier(doc.access_tier),
        userId: session.userId,
        userName,
        userRole: session.role,
        action: 'restore',
        detail: `revision=${rev.id}`,
      })

      return ok({ restored: true, slug: doc.slug, revisionId: rev.id })
    }

    // 7b. Raw Markdown Download: GET /api/kb/docs/<slug>/raw
    if (rest.endsWith('/raw') && method === 'GET') {
      const slug = decodeSlugFromSubpath(rest.slice(0, -'/raw'.length))
      if (!slug) return err('Invalid document slug', 400)
      const statusClause = profile.canWrite ? '' : "AND status = 'live'"
      const doc = await db
        .prepare(`SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ? AND access_tier <= ? ${statusClause}`)
        .bind(tenantId, slug, profile.maxTier)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      const tier = normalizeAccessTier(doc.access_tier)
      if (tier >= 3) {
        await logKbAccess(db, {
          tenantId,
          documentId: doc.id,
          slug: doc.slug,
          accessTier: tier,
          userId: session.userId,
          userName,
          userRole: session.role,
          action: 'download',
        })
      }

      const md = buildPortableMarkdown({
        title: doc.title,
        createdAt: doc.created_at,
        sourceModifiedAt: doc.source_modified_at,
        updatedAt: doc.updated_at,
        ownerName: doc.owner_name,
        accessTier: tier,
        status: (doc.status === 'live' || doc.status === 'archived' ? doc.status : 'draft') as KbDocStatus,
        reviewBy: doc.review_by,
        audienceRoles: safeParseArray(doc.audience_roles_json),
        tags: safeParseArray(doc.tags_json),
        contentMd: doc.content_md,
      })

      const filename = `${slug.split('/').pop() || 'document'}.md`
      return new Response(md, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename.replace(/"/g, '')}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }

    // 7c. Verify / Mark Reviewed: POST /api/kb/docs/<slug>/verify
    if (rest.endsWith('/verify') && method === 'POST') {
      if (!profile.canWrite) return err('Steward privileges required to verify documents', 403)
      const slug = decodeSlugFromSubpath(rest.slice(0, -'/verify'.length))
      if (!slug) return err('Invalid document slug', 400)

      const doc = await db
        .prepare('SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ? AND access_tier <= ?')
        .bind(tenantId, slug, profile.maxTier)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      let body: { reviewBy?: string } = {}
      try {
        body = await request.json()
      } catch {
        // optional body
      }

      const today = new Date().toISOString().slice(0, 10)
      const days = KB_SPACE_MAP[doc.space]?.fastMoving ? 90 : 180
      const nextReview =
        body.reviewBy && /^\d{4}-\d{2}-\d{2}/.test(body.reviewBy)
          ? body.reviewBy.slice(0, 10)
          : new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

      await db
        .prepare(
          `UPDATE kb_documents
           SET last_verified_at = ?, source_modified_at = ?, review_by = ?, updated_by = ?, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`,
        )
        .bind(today, today, nextReview, session.userId, doc.id, tenantId)
        .run()

      await logKbAccess(db, {
        tenantId,
        documentId: doc.id,
        slug: doc.slug,
        accessTier: normalizeAccessTier(doc.access_tier),
        userId: session.userId,
        userName,
        userRole: session.role,
        action: 'verify',
        detail: `next_review_by=${nextReview}`,
      })

      const refreshed = await db.prepare('SELECT * FROM kb_documents WHERE id = ?').bind(doc.id).first<KbDocRow>()
      return ok({ document: refreshed ? mapDocSummary(refreshed) : null })
    }

    // 7d. Archive Document (mandatory reason): POST /api/kb/docs/<slug>/archive
    if (rest.endsWith('/archive') && method === 'POST') {
      if (!profile.canArchive) return err('Broker or Admin privileges required to archive documents', 403)
      const slug = decodeSlugFromSubpath(rest.slice(0, -'/archive'.length))
      if (!slug) return err('Invalid document slug', 400)

      let body: { reason?: string }
      try {
        body = await request.json()
      } catch {
        return err('Invalid JSON body', 400)
      }
      const reason = String(body.reason || '').trim()
      if (reason.length < 3) {
        return err('Archive reason is required ("Archive, don\'t delete" policy)', 400)
      }

      const doc = await db
        .prepare('SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ?')
        .bind(tenantId, slug)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      await db
        .prepare(
          `UPDATE kb_documents
           SET status = 'archived', archive_reason = ?, updated_by = ?, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`,
        )
        .bind(reason, session.userId, doc.id, tenantId)
        .run()

      await logKbAccess(db, {
        tenantId,
        documentId: doc.id,
        slug: doc.slug,
        accessTier: normalizeAccessTier(doc.access_tier),
        userId: session.userId,
        userName,
        userRole: session.role,
        action: 'archive',
        detail: reason,
      })

      return ok({ archived: true, slug: doc.slug, reason })
    }

    // 7e. Restore Archived Document: POST /api/kb/docs/<slug>/restore
    if (rest.endsWith('/restore') && method === 'POST') {
      if (!profile.canArchive) return err('Broker or Admin privileges required to restore archived documents', 403)
      const slug = decodeSlugFromSubpath(rest.slice(0, -'/restore'.length))
      if (!slug) return err('Invalid document slug', 400)

      const doc = await db
        .prepare('SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ?')
        .bind(tenantId, slug)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      await db
        .prepare(
          `UPDATE kb_documents
           SET status = 'live', archive_reason = NULL, updated_by = ?, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`,
        )
        .bind(session.userId, doc.id, tenantId)
        .run()

      await logKbAccess(db, {
        tenantId,
        documentId: doc.id,
        slug: doc.slug,
        accessTier: normalizeAccessTier(doc.access_tier),
        userId: session.userId,
        userName,
        userRole: session.role,
        action: 'restore',
        detail: 'Restored from archived to live',
      })

      return ok({ restored: true, slug: doc.slug })
    }

    // 7f. Read Single Document: GET /api/kb/docs/<slug>
    if (method === 'GET') {
      const slug = decodeSlugFromSubpath(rest)
      if (!slug) return err('Invalid document slug', 400)

      // Strict zero-leak filter: out-of-tier or draft/archived docs return 404
      const statusClause = profile.canWrite ? '' : "AND status = 'live'"
      const doc = await db
        .prepare(`SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ? AND access_tier <= ? ${statusClause}`)
        .bind(tenantId, slug, profile.maxTier)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      const tier = normalizeAccessTier(doc.access_tier)

      // Increment views counter and audit-log Tier 3 access (PRD §5.4)
      await db
        .prepare('UPDATE kb_documents SET views_30d = views_30d + 1 WHERE id = ?')
        .bind(doc.id)
        .run()
      if (tier >= 3) {
        await logKbAccess(db, {
          tenantId,
          documentId: doc.id,
          slug: doc.slug,
          accessTier: tier,
          userId: session.userId,
          userName,
          userRole: session.role,
          action: 'view',
        })
      }

      const wikiLinks = extractWikiLinks(`${doc.content_md}\n${doc.summary_md || ''}`)
      const resolvedLinks = await resolveAccessibleWikiLinks(db, tenantId, wikiLinks, profile.maxTier, profile.canWrite)

      let revisions: KbRevision[] = []
      if (profile.canWrite) {
        const revRes = await db
          .prepare('SELECT * FROM kb_revisions WHERE tenant_id = ? AND document_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 25')
          .bind(tenantId, doc.id)
          .all<KbRevisionRow>()
        revisions = (revRes.results || []).map(mapRevision)
      }

      const summary = mapDocSummary({ ...doc, views_30d: Number(doc.views_30d || 0) + 1 })
      const detail: KbDocumentDetail = {
        ...summary,
        contentMd: doc.content_md,
        summaryMd: doc.summary_md || null,
        relatedSlugs: safeParseArray(doc.related_slugs_json),
        resolvedLinks,
        createdAt: doc.created_at,
        createdBy: doc.created_by,
        updatedBy: doc.updated_by,
      }

      return ok({ document: detail, revisions })
    }

    // 7g. Update Document: PUT /api/kb/docs/<slug>
    if (method === 'PUT') {
      if (!profile.canWrite) return err('Steward or Broker/Admin privileges required to edit documents', 403)
      const slug = decodeSlugFromSubpath(rest)
      if (!slug) return err('Invalid document slug', 400)

      const doc = await db
        .prepare('SELECT * FROM kb_documents WHERE tenant_id = ? AND slug = ? AND access_tier <= ?')
        .bind(tenantId, slug, profile.maxTier)
        .first<KbDocRow>()
      if (!doc) return err('Document not found', 404)

      let body: {
        title?: string
        space?: string
        contentMd?: string
        summaryMd?: string | null
        ownerName?: string
        accessTier?: number
        audienceRoles?: string[]
        tags?: string[]
        status?: string
        reviewBy?: string | null
        isPinned?: boolean
        changeNote?: string
      }
      try {
        body = await request.json()
      } catch {
        return err('Invalid JSON body', 400)
      }

      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : doc.title
      const space = body.space && KB_VALID_SPACES.has(body.space) ? body.space : doc.space
      const nextTier =
        body.accessTier !== undefined ? normalizeAccessTier(body.accessTier) : normalizeAccessTier(doc.access_tier)
      if (nextTier > profile.maxTier) {
        return err('Cannot elevate document access tier above your own role tier', 403)
      }

      const status: KbDocStatus =
        body.status === 'live' || body.status === 'draft' || body.status === 'archived'
          ? body.status
          : (doc.status as KbDocStatus)
      if (status === 'archived' && !profile.canArchive) {
        return err('Broker or Admin privileges required to archive documents', 403)
      }

      const contentMd = body.contentMd !== undefined ? String(body.contentMd) : doc.content_md
      const summaryMd =
        body.summaryMd !== undefined ? (body.summaryMd ? String(body.summaryMd).trim() : null) : doc.summary_md
      const ownerName =
        typeof body.ownerName === 'string' && body.ownerName.trim() ? body.ownerName.trim() : doc.owner_name
      const tags = body.tags !== undefined ? normalizeKbTags(body.tags) : safeParseArray(doc.tags_json)
      const audienceRoles =
        body.audienceRoles !== undefined
          ? normalizeAudienceRoles(body.audienceRoles, nextTier)
          : normalizeAudienceRoles(safeParseArray(doc.audience_roles_json), nextTier)
      const relatedSlugs = extractWikiLinks(contentMd)
      const reviewBy =
        body.reviewBy !== undefined
          ? body.reviewBy && /^\d{4}-\d{2}-\d{2}/.test(body.reviewBy)
            ? body.reviewBy.slice(0, 10)
            : null
          : doc.review_by
      const isPinned = body.isPinned !== undefined ? (body.isPinned ? 1 : 0) : doc.is_pinned
      const today = new Date().toISOString().slice(0, 10)
      const contentHash = await computeContentHash({
        title,
        space,
        accessTier: nextTier,
        status,
        contentMd,
        summaryMd,
        tags,
        reviewBy,
      })

      await db
        .prepare(
          `UPDATE kb_documents
           SET space = ?, title = ?, content_md = ?, summary_md = ?, owner_name = ?,
               access_tier = ?, audience_roles_json = ?, tags_json = ?, related_slugs_json = ?,
               status = ?, review_by = ?, source_modified_at = ?, content_hash = ?,
               is_pinned = ?, updated_by = ?, updated_at = datetime('now')
           WHERE id = ? AND tenant_id = ?`,
        )
        .bind(
          space,
          title,
          contentMd,
          summaryMd,
          ownerName,
          nextTier,
          JSON.stringify(audienceRoles),
          JSON.stringify(tags),
          JSON.stringify(relatedSlugs),
          status,
          reviewBy,
          today,
          contentHash,
          isPinned,
          session.userId,
          doc.id,
          tenantId,
        )
        .run()

      await db
        .prepare(
          `INSERT INTO kb_revisions (id, tenant_id, document_id, slug, title, content_md, summary_md, frontmatter_json, change_note, editor_user_id, editor_name)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `kbrev_${crypto.randomUUID()}`,
          tenantId,
          doc.id,
          doc.slug,
          title,
          contentMd,
          summaryMd,
          JSON.stringify({ space, ownerName, accessTier: nextTier, status, reviewBy, tags, audienceRoles }),
          String(body.changeNote || 'Updated document'),
          session.userId,
          userName,
        )
        .run()

      await logKbAccess(db, {
        tenantId,
        documentId: doc.id,
        slug: doc.slug,
        accessTier: nextTier,
        userId: session.userId,
        userName,
        userRole: session.role,
        action: 'edit',
        detail: String(body.changeNote || `status=${status} tier=${nextTier}`),
      })

      const refreshed = await db.prepare('SELECT * FROM kb_documents WHERE id = ?').bind(doc.id).first<KbDocRow>()
      return ok({ document: refreshed ? mapDocSummary(refreshed) : null })
    }
  }

  return err('Knowledge Base endpoint not found', 404)
}
