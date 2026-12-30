/**
 * Marketing Campaigns, Action Protocols & Resumable Outreach Runs API (ADR 030)
 *
 * Handles:
 * - /api/protocols/*            (Action Protocol registry + user LLM/pacing preferences)
 * - /api/outreach/preview-link  (SSRF-safe OG link inspector)
 * - /api/campaigns/*            (Reusable Campaign Packs + R2 media uploads)
 * - /api/outreach/runs/*        (Resumable Rapid-Send Runs with live CRM scope, cooldown, opt-out sync)
 */
import type { D1Database, D1PreparedStatement, R2Bucket, R2Object, R2ObjectBody } from '@cloudflare/workers-types'
import {
  BROKERAGE_SEED_PROTOCOLS,
  PROTOCOL_SEED_VERSION,
  VALID_PROTOCOL_CATEGORIES,
  VALID_PROTOCOL_MODES,
  VALID_RUN_CHANNELS,
  appendUtmParams,
  channelHandoffLink,
  normalizeSlug,
  renderPersonalizedMessage,
  validateProtocolSpec,
  type ActionProtocol,
  type CampaignCompliance,
  type CampaignMediaAsset,
  type CampaignPack,
  type CampaignSubjectFields,
  type CampaignSubjectType,
  type CampaignType,
  type DestinationVersion,
  type LinkPreviewSnapshot,
  type OutreachRun,
  type PiiPolicy,
  type ProtocolCategory,
  type ProtocolMode,
  type ProtocolPreferences,
  type ProtocolRoleVisibility,
  type ProtocolScope,
  type ProtocolSpec,
  type RunChannel,
} from '../../src/domain/outreach-protocols'
import { cleanSingleEmail, cleanSinglePhone } from '../../src/domain/contact-links'
import { inspectLinkPreview } from './link-preview'

export interface OutreachSession {
  userId: string
  tenantId: string
  role: string
  impersonatedBy?: string | null
  isAssistant?: boolean
  principalId?: string | null
  canAccessContacts?: number
}

const ok = (data: unknown, status = 200) =>
  Response.json({ success: true, data }, { status, headers: { 'Cache-Control': 'private, no-store' } })

const err = (error: string, status = 400) =>
  Response.json({ success: false, error }, { status, headers: { 'Cache-Control': 'no-store' } })

const isManager = (role: string) => role === 'admin' || role === 'broker'
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
const newPublicToken = () => crypto.randomUUID().replace(/-/g, '').slice(0, 24)

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Unauthenticated public handler for opt-in shareable media cards:
 * - GET/HEAD /m/:token       -> Branded HTML page with Open Graph tags + image/video/PDF viewer
 * - GET/HEAD /m/:token/file  -> Direct R2 media stream (supports Range requests for mobile video)
 */
export async function handlePublicCampaignMedia(
  request: Request,
  db: D1Database,
  assetsBucket: R2Bucket | undefined,
  path: string,
  url: URL,
): Promise<Response> {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405 })
  }
  const match = path.match(/^\/m\/([a-zA-Z0-9_-]{12,64})(\/file)?$/)
  if (!match) return new Response('Not found', { status: 404 })
  const [, token, isFile] = match

  const row = await db
    .prepare(
      `SELECT m.*
       FROM campaign_public_media m
       JOIN marketing_campaigns c ON c.id = m.campaign_id
       WHERE m.token = ? AND m.is_active = 1 AND c.status != 'archived'`,
    )
    .bind(token)
    .first<Record<string, any>>()
  if (!row) {
    return new Response('This media link is no longer active.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

  if (isFile) {
    if (!assetsBucket) return new Response('Media storage unavailable', { status: 503 })
    const rangeHeader = request.headers.get('Range')
    let obj: R2ObjectBody | R2Object | null = null
    let status = 200
    const headers = new Headers({
      'Content-Type': row.mime_type || 'application/octet-stream',
      'Content-Disposition': 'inline',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    })

    if (request.method === 'HEAD') {
      obj = await assetsBucket.head(row.r2_key)
      if (!obj) return new Response('Media file missing', { status: 404 })
      headers.set('Content-Length', String(obj.size))
      return new Response(null, { status: 200, headers })
    }

    if (rangeHeader && /^bytes=\d+-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-')
      const offset = Number(startStr)
      const head = await assetsBucket.head(row.r2_key)
      if (!head) return new Response('Media file missing', { status: 404 })
      const end = endStr ? Math.min(Number(endStr), head.size - 1) : head.size - 1
      if (offset >= 0 && offset <= end && offset < head.size) {
        const length = end - offset + 1
        obj = await assetsBucket.get(row.r2_key, { range: { offset, length } })
        if (!obj) return new Response('Media file missing', { status: 404 })
        status = 206
        headers.set('Content-Range', `bytes ${offset}-${end}/${head.size}`)
        headers.set('Content-Length', String(length))
      }
    }

    if (!obj) {
      obj = await assetsBucket.get(row.r2_key)
      if (!obj) return new Response('Media file missing', { status: 404 })
      headers.set('Content-Length', String(obj.size))
    }

    return new Response((obj as R2ObjectBody).body, { status, headers })
  }

  // Render public Open Graph landing page
  const pageUrl = `${url.origin}/m/${token}`
  const fileUrl = `${url.origin}/m/${token}/file`
  const title = escapeHtml(String(row.title || 'Shared Media'))
  const description = escapeHtml(
    String(row.description || `Shared by ${row.agent_name || row.brokerage_name || 'Prime America Real Estate'}`),
  )
  const brokerage = escapeHtml(String(row.brokerage_name || 'Prime America Real Estate'))
  const agentName = escapeHtml(String(row.agent_name || ''))
  const cleanPhone = cleanSinglePhone(row.agent_phone)
  const kind = String(row.media_kind || 'other')
  const mime = escapeHtml(String(row.mime_type || 'application/octet-stream'))

  const ogMediaMeta =
    kind === 'image'
      ? `
  <meta property="og:type" content="website" />
  <meta property="og:image" content="${fileUrl}" />
  <meta property="og:image:secure_url" content="${fileUrl}" />
  <meta property="og:image:type" content="${mime}" />
  ${row.width ? `<meta property="og:image:width" content="${Number(row.width)}" />` : ''}
  ${row.height ? `<meta property="og:image:height" content="${Number(row.height)}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${fileUrl}" />`
      : kind === 'video'
        ? `
  <meta property="og:type" content="video.other" />
  <meta property="og:video" content="${fileUrl}" />
  <meta property="og:video:secure_url" content="${fileUrl}" />
  <meta property="og:video:type" content="${mime}" />
  <meta name="twitter:card" content="summary" />`
        : `
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary" />`

  const viewerHtml =
    kind === 'image'
      ? `<img src="${fileUrl}" alt="${title}" style="width:100%;max-height:75vh;object-fit:contain;background:#0f172a;display:block" />`
      : kind === 'video'
        ? `<video controls playsinline preload="metadata" style="width:100%;max-height:75vh;background:#000;display:block"><source src="${fileUrl}" type="${mime}" />Your browser does not support video playback.</video>`
        : `<div style="padding:40px 24px;text-align:center;background:#f8fafc"><p style="margin:0 0 16px;font-size:15px;color:#334155">Document ready to view</p><a href="${fileUrl}" style="display:inline-block;background:#2A3F54;color:#fff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600">Open / Download File</a></div>`

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} · ${brokerage}</title>
  <meta name="description" content="${description}" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:site_name" content="${brokerage}" />
  <meta property="og:url" content="${pageUrl}" />${ogMediaMeta}
</head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#F7F4ED;color:#1e293b">
  <main style="max-width:720px;margin:24px auto;padding:0 16px">
    <div style="background:#fff;border-radius:18px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 8px 30px rgba(15,23,42,0.08)">
      <div style="background:#2A3F54;border-bottom:3px solid #B99306;padding:18px 22px;color:#fff;display:flex;justify-content:space-between;align-items:center;gap:12px">
        <div>
          <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#f3d26b;font-weight:700">${brokerage}</div>
          <h1 style="margin:4px 0 0;font-size:18px;font-weight:700">${title}</h1>
        </div>
        <a href="${fileUrl}" download style="background:rgba(255,255,255,0.14);color:#fff;padding:8px 14px;border-radius:10px;text-decoration:none;font-size:12px;font-weight:600;white-space:nowrap">Download</a>
      </div>
      ${viewerHtml}
      <div style="padding:18px 22px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;border-top:1px solid #f1f5f9">
        <div style="font-size:13px;color:#475569">
          ${description ? `<p style="margin:0 0 6px;color:#1e293b">${description}</p>` : ''}
          ${agentName ? `<span style="font-weight:600;color:#2A3F54">${agentName}</span>` : ''}
        </div>
        ${cleanPhone ? `<a href="tel:${cleanPhone}" style="background:#2A3F54;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-size:13px;font-weight:600">Call ${escapeHtml(cleanPhone)}</a>` : ''}
      </div>
    </div>
  </main>
</body>
</html>`

  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  })
}

const VALID_CAMPAIGN_TYPES = new Set<CampaignType>([
  'outreach',
  'listing_promo',
  'open_house',
  'market_report',
  'social',
  'paid_ad',
  'direct_mail',
  'recruiting',
  'other',
])
const VALID_SUBJECT_TYPES = new Set<CampaignSubjectType>([
  'standalone',
  'listing',
  'open_house',
  'tour',
  'brand_asset',
  'deal',
])

const ALLOWED_MEDIA_MIMES: Record<string, { kind: CampaignMediaAsset['kind']; ext: string }> = {
  'image/jpeg': { kind: 'image', ext: 'jpg' },
  'image/png': { kind: 'image', ext: 'png' },
  'image/webp': { kind: 'image', ext: 'webp' },
  'image/gif': { kind: 'image', ext: 'gif' },
  'video/mp4': { kind: 'video', ext: 'mp4' },
  'video/quicktime': { kind: 'video', ext: 'mov' },
  'application/pdf': { kind: 'pdf', ext: 'pdf' },
}
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MB hard cap

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function mapProtocolRow(r: Record<string, any>): ActionProtocol {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    scope: r.scope as ProtocolScope,
    ownerUserId: r.owner_user_id ?? null,
    slug: r.slug,
    name: r.name,
    description: r.description || '',
    category: r.category as ProtocolCategory,
    mode: r.mode as ProtocolMode,
    channelKey: r.channel_key ?? null,
    piiPolicy: r.pii_policy as PiiPolicy,
    spec: safeJson<ProtocolSpec>(r.protocol_spec_json, {
      version: 1,
      mode: r.mode,
      category: r.category,
      piiPolicy: r.pii_policy,
      allowedSchemes: ['https'],
      allowedHosts: [],
    }),
    roleVisibility: (r.role_visibility || 'all') as ProtocolRoleVisibility,
    isDefault: !!r.is_default,
    isActive: !!r.is_active,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function mapCampaignRow(r: Record<string, any>): CampaignPack {
  const rawComp = safeJson<Record<string, any>>(r.compliance_json, {})
  const subjectFields: CampaignSubjectFields =
    rawComp && typeof rawComp._subjectFields === 'object' && rawComp._subjectFields
      ? (rawComp._subjectFields as CampaignSubjectFields)
      : {}
  const { _subjectFields: _ignored, ...compliance } = rawComp
  return {
    id: r.id,
    tenantId: r.tenant_id,
    ownerUserId: r.owner_user_id,
    visibility: r.visibility === 'brokerage' ? 'brokerage' : 'personal',
    title: r.title,
    campaignType: (r.campaign_type || 'outreach') as CampaignType,
    subjectType: (r.subject_type || 'standalone') as CampaignSubjectType,
    subjectId: r.subject_id ?? null,
    subjectLabel: r.subject_label || '',
    subjectFields,
    status: (r.status || 'draft') as CampaignPack['status'],
    masterSubject: r.master_subject || '',
    masterBody: r.master_body || '',
    variants: safeJson<string[]>(r.variants_json, []).filter((v) => typeof v === 'string'),
    primaryLinkUrl: r.primary_link_url ?? null,
    utmCampaign: r.utm_campaign ?? null,
    linkPreview: safeJson<LinkPreviewSnapshot | null>(r.link_preview_json, null),
    mediaAssets: safeJson<CampaignMediaAsset[]>(r.media_assets_json, []),
    destinationVersions: safeJson<Record<string, DestinationVersion>>(r.destination_versions_json, {}),
    compliance: compliance as CampaignCompliance,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

function packComplianceWithSubjectFields(
  compliance: CampaignCompliance,
  subjectFields?: CampaignSubjectFields,
): string {
  const clean: Record<string, unknown> = { ...(compliance || {}) }
  if (subjectFields && typeof subjectFields === 'object') {
    const sf: Record<string, string> = {}
    for (const [k, v] of Object.entries(subjectFields)) {
      if (typeof v === 'string' && v.trim()) sf[k] = v.trim().slice(0, 240)
    }
    if (Object.keys(sf).length > 0) clean._subjectFields = sf
  }
  return JSON.stringify(clean)
}

function mapRunRow(r: Record<string, any>): OutreachRun {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    campaignId: r.campaign_id,
    campaignTitle: r.campaign_title ?? undefined,
    ownerUserId: r.owner_user_id,
    sourceBook: r.source_book,
    sourceRef: r.source_ref ?? null,
    channel: r.channel as RunChannel,
    executionMode: r.execution_mode === 'transport' ? 'transport' : 'handoff',
    cooldownDays: Number(r.cooldown_days ?? 7),
    dailyPaceCap: Number(r.daily_pace_cap ?? 100),
    status: r.status,
    totalCount: Number(r.total_count ?? 0),
    eligibleCount: Number(r.eligible_count ?? 0),
    excludedCount: Number(r.excluded_count ?? 0),
    launchedCount: Number(r.launched_count ?? 0),
    sentCount: Number(r.sent_count ?? 0),
    skippedCount: Number(r.skipped_count ?? 0),
    optedOutCount: Number(r.opted_out_count ?? 0),
    startedAt: r.started_at,
    completedAt: r.completed_at ?? null,
    updatedAt: r.updated_at,
  }
}

/**
 * Auto-seeds built-in brokerage Action Protocols once per tenant.
 */
export async function ensureSeedProtocols(db: D1Database, tenantId: string): Promise<void> {
  const seed = await db
    .prepare('SELECT seed_version FROM workspace_protocol_seed_state WHERE tenant_id = ?')
    .bind(tenantId)
    .first<{ seed_version: number }>()
  if (seed && seed.seed_version >= PROTOCOL_SEED_VERSION) return

  const stmts: D1PreparedStatement[] = []
  for (const p of BROKERAGE_SEED_PROTOCOLS) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO workspace_action_protocols
           (id, tenant_id, scope, owner_user_id, slug, name, description, category, mode, channel_key, pii_policy, protocol_spec_json, role_visibility, is_default, is_active)
           VALUES (?, ?, 'brokerage', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        )
        .bind(
          `proto_${tenantId.slice(0, 12)}_${p.slug}`,
          tenantId,
          p.slug,
          p.name,
          p.description,
          p.category,
          p.mode,
          p.channelKey,
          p.piiPolicy,
          JSON.stringify(p.spec),
          p.roleVisibility,
          p.isDefault ? 1 : 0,
        ),
    )
  }
  stmts.push(
    db
      .prepare(
        `INSERT INTO workspace_protocol_seed_state (tenant_id, seed_version, seeded_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(tenant_id) DO UPDATE SET seed_version = excluded.seed_version, seeded_at = excluded.seeded_at`,
      )
      .bind(tenantId, PROTOCOL_SEED_VERSION),
  )
  await db.batch(stmts)
}

async function getUserProtocolPreferences(
  db: D1Database,
  userId: string,
  tenantId: string,
): Promise<ProtocolPreferences> {
  const row = await db
    .prepare(
      'SELECT preferred_llm_slug, default_pace_cap, default_cooldown_days FROM workspace_protocol_preferences WHERE user_id = ? AND tenant_id = ?',
    )
    .bind(userId, tenantId)
    .first<{ preferred_llm_slug: string; default_pace_cap: number; default_cooldown_days: number }>()
  return {
    preferredLlmSlug: row?.preferred_llm_slug || 'llm_chatgpt',
    defaultPaceCap: row?.default_pace_cap ?? 100,
    defaultCooldownDays: row?.default_cooldown_days ?? 7,
  }
}

async function getAgentAndTenantMeta(db: D1Database, session: OutreachSession) {
  const [userRow, tenantRow] = await Promise.all([
    db
      .prepare('SELECT name, email, phone, title FROM users WHERE id = ? AND tenant_id = ?')
      .bind(session.userId, session.tenantId)
      .first<{ name: string | null; email: string | null; phone: string | null; title: string | null }>(),
    db
      .prepare('SELECT name FROM tenants WHERE id = ?')
      .bind(session.tenantId)
      .first<{ name: string | null }>(),
  ])
  return {
    agent: {
      name: userRow?.name || '',
      email: userRow?.email || '',
      phone: userRow?.phone || '',
      title: userRow?.title || '',
    },
    tenant: {
      name: tenantRow?.name || 'Prime America Real Estate',
    },
  }
}

async function getTodaySentCount(
  db: D1Database,
  tenantId: string,
  ownerUserId: string,
  channel: RunChannel,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM outreach_run_items i
       JOIN outreach_runs r ON r.id = i.run_id
       WHERE r.tenant_id = ? AND r.owner_user_id = ? AND r.channel = ?
         AND i.state = 'sent' AND i.confirmed_at >= date('now')`,
    )
    .bind(tenantId, ownerUserId, channel)
    .first<{ cnt: number }>()
  return Number(row?.cnt ?? 0)
}

function hasUsableDestination(
  channel: RunChannel,
  rec: { phone?: string | null; email?: string | null; address?: string | null },
): boolean {
  if (channel === 'email') return !!cleanSingleEmail(rec.email)
  if (channel === 'mail') return !!(rec.address && rec.address.trim().length >= 5)
  return !!cleanSinglePhone(rec.phone)
}

function parseBlockedList(raw: string | null | undefined): string[] {
  return safeJson<unknown[]>(raw, []).filter((v): v is string => typeof v === 'string')
}

function canViewRun(run: OutreachRun, session: OutreachSession): boolean {
  if (run.tenantId !== session.tenantId) return false
  // Private book runs are strictly private to the owner—even from brokers/admins—and forbid impersonation
  if (run.sourceBook === 'private') {
    if (session.impersonatedBy || session.isAssistant) return false
    return run.ownerUserId === session.userId
  }
  if (isManager(session.role)) return true
  const actor = session.principalId || session.userId
  return run.ownerUserId === session.userId || run.ownerUserId === actor
}

function canOperateRun(run: OutreachRun, session: OutreachSession): boolean {
  if (run.tenantId !== session.tenantId) return false
  if (run.sourceBook === 'private') {
    if (session.impersonatedBy || session.isAssistant) return false
    return run.ownerUserId === session.userId
  }
  return run.ownerUserId === session.userId || isManager(session.role)
}

function effectiveMessageForChannel(
  campaign: CampaignPack,
  channel: RunChannel,
  variantIndex: number,
): { subject: string; body: string; linkUrl: string } {
  const override = campaign.destinationVersions[channel] || {}
  const variants = campaign.variants.filter((v) => v.trim().length > 0)
  let baseBody = override.body?.trim() || campaign.masterBody
  if (!override.body?.trim() && variants.length > 0 && variantIndex > 0) {
    // Index 0 is masterBody, indices 1..N are variants (wrapping cleanly)
    const allPool = [campaign.masterBody, ...variants].filter((v) => v.trim().length > 0)
    baseBody = allPool[variantIndex % allPool.length] || campaign.masterBody
  }
  const rawLink = override.linkUrl?.trim() || campaign.primaryLinkUrl?.trim() || ''
  const linkUrl =
    rawLink && campaign.utmCampaign
      ? appendUtmParams(rawLink, { source: channel, medium: 'outreach', campaign: campaign.utmCampaign })
      : rawLink

  const body = linkUrl && !baseBody.includes(rawLink) && !baseBody.includes('{{campaign.link}}')
    ? `${baseBody.trim()}\n\n${linkUrl}`.trim()
    : baseBody

  return {
    subject: override.subject?.trim() || campaign.masterSubject || campaign.title,
    body,
    linkUrl,
  }
}

export async function handleOutreachApi(
  request: Request,
  db: D1Database,
  session: OutreachSession,
  path: string,
  url: URL,
  opts?: { assetsBucket?: R2Bucket; fetchImpl?: typeof fetch; appBaseUrl?: string },
): Promise<Response> {
  const method = request.method

  // ── 1. Link Preview Preflight Inspector ──────────────────────────────────
  if (path === '/api/outreach/preview-link' && method === 'POST') {
    const body = await request.json<{ url?: string; forceRefresh?: boolean }>().catch(() => null)
    if (!body?.url || typeof body.url !== 'string') return err('URL is required', 400)
    const result = await inspectLinkPreview(db, session.tenantId, body.url, {
      forceRefresh: !!body.forceRefresh,
      fetchImpl: opts?.fetchImpl,
    })
    if (!result.ok) return err(result.error, 400)
    return ok({ preview: result.preview, cached: result.cached })
  }

  // ── 2. Action Protocols Registry (/api/protocols/*) ──────────────────────
  if (path === '/api/protocols' && method === 'GET') {
    await ensureSeedProtocols(db, session.tenantId)
    const manager = isManager(session.role)
    const category = url.searchParams.get('category') || ''
    const params: unknown[] = [session.tenantId, session.userId]
    let sql = `SELECT * FROM workspace_action_protocols
               WHERE tenant_id = ? AND is_active = 1
                 AND ((scope = 'brokerage' ${manager ? '' : "AND role_visibility = 'all'"})
                   OR (scope = 'personal' AND owner_user_id = ?))`
    if (category && VALID_PROTOCOL_CATEGORIES.has(category as ProtocolCategory)) {
      sql += ' AND category = ?'
      params.push(category)
    }
    sql += ' ORDER BY scope DESC, is_default DESC, name ASC'
    const rows = await db.prepare(sql).bind(...params).all<Record<string, any>>()
    const preferences = await getUserProtocolPreferences(db, session.userId, session.tenantId)
    return ok({
      protocols: (rows.results || []).map(mapProtocolRow),
      preferences,
    })
  }

  if (path === '/api/protocols/preferences' && method === 'PUT') {
    const body = await request
      .json<{ preferredLlmSlug?: string; defaultPaceCap?: number; defaultCooldownDays?: number }>()
      .catch(() => null)
    if (!body) return err('Invalid JSON body', 400)
    const current = await getUserProtocolPreferences(db, session.userId, session.tenantId)
    const preferredLlmSlug =
      typeof body.preferredLlmSlug === 'string' && body.preferredLlmSlug.trim()
        ? normalizeSlug(body.preferredLlmSlug)
        : current.preferredLlmSlug
    const defaultPaceCap =
      typeof body.defaultPaceCap === 'number' && Number.isFinite(body.defaultPaceCap)
        ? Math.max(10, Math.min(1000, Math.round(body.defaultPaceCap)))
        : current.defaultPaceCap
    const defaultCooldownDays =
      typeof body.defaultCooldownDays === 'number' && Number.isFinite(body.defaultCooldownDays)
        ? Math.max(0, Math.min(90, Math.round(body.defaultCooldownDays)))
        : current.defaultCooldownDays

    await db
      .prepare(
        `INSERT INTO workspace_protocol_preferences (user_id, tenant_id, preferred_llm_slug, default_pace_cap, default_cooldown_days, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id, tenant_id) DO UPDATE SET
           preferred_llm_slug = excluded.preferred_llm_slug,
           default_pace_cap = excluded.default_pace_cap,
           default_cooldown_days = excluded.default_cooldown_days,
           updated_at = excluded.updated_at`,
      )
      .bind(session.userId, session.tenantId, preferredLlmSlug, defaultPaceCap, defaultCooldownDays)
      .run()

    return ok({ preferences: { preferredLlmSlug, defaultPaceCap, defaultCooldownDays } })
  }

  if (path === '/api/protocols' && method === 'POST') {
    const body = await request.json<Record<string, any>>().catch(() => null)
    if (!body) return err('Invalid JSON body', 400)
    const scope: ProtocolScope = body.scope === 'brokerage' ? 'brokerage' : 'personal'
    if (scope === 'brokerage' && !isManager(session.role)) {
      return err('Only admins or brokers can create brokerage protocols', 403)
    }
    const name = String(body.name || '').trim().slice(0, 100)
    if (!name) return err('Protocol name is required', 400)
    const slug = normalizeSlug(String(body.slug || name))
    if (!slug) return err('Valid protocol slug is required', 400)
    const category = body.category as ProtocolCategory
    const mode = body.mode as ProtocolMode
    const piiPolicy: PiiPolicy = body.piiPolicy === 'recipient_only' ? 'recipient_only' : 'forbid_client_pii'
    const roleVisibility: ProtocolRoleVisibility = body.roleVisibility === 'admin_broker' ? 'admin_broker' : 'all'

    const specValidation = validateProtocolSpec(body.spec || {}, category, mode, piiPolicy)
    if (!specValidation.ok) return err(specValidation.error, 400)

    const id = newId('proto')
    try {
      await db
        .prepare(
          `INSERT INTO workspace_action_protocols
           (id, tenant_id, scope, owner_user_id, slug, name, description, category, mode, channel_key, pii_policy, protocol_spec_json, role_visibility, is_default, is_active, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .bind(
          id,
          session.tenantId,
          scope,
          scope === 'personal' ? session.userId : null,
          slug,
          name,
          String(body.description || '').trim().slice(0, 300),
          category,
          mode,
          specValidation.spec.channelKey ?? null,
          piiPolicy,
          JSON.stringify(specValidation.spec),
          roleVisibility,
          body.isDefault ? 1 : 0,
          session.userId,
        )
        .run()
    } catch (e) {
      if (String(e).includes('UNIQUE')) return err('A protocol with that slug already exists in this scope.', 409)
      throw e
    }
    const created = await db.prepare('SELECT * FROM workspace_action_protocols WHERE id = ?').bind(id).first<Record<string, any>>()
    return ok({ protocol: mapProtocolRow(created!) }, 201)
  }

  const protoMatch = path.match(/^\/api\/protocols\/([^/]+)$/)
  if (protoMatch && (method === 'PUT' || method === 'DELETE')) {
    const id = protoMatch[1]
    const existing = await db
      .prepare('SELECT * FROM workspace_action_protocols WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<Record<string, any>>()
    if (!existing) return err('Protocol not found', 404)
    if (existing.scope === 'brokerage' && !isManager(session.role)) return err('Management access required', 403)
    if (existing.scope === 'personal' && existing.owner_user_id !== session.userId) return err('Forbidden', 403)

    if (method === 'DELETE') {
      await db.prepare('DELETE FROM workspace_action_protocols WHERE id = ? AND tenant_id = ?').bind(id, session.tenantId).run()
      return ok({ deleted: true })
    }

    const body = await request.json<Record<string, any>>().catch(() => null)
    if (!body) return err('Invalid JSON body', 400)
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : existing.name
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 300) : existing.description
    const category = (body.category || existing.category) as ProtocolCategory
    const mode = (body.mode || existing.mode) as ProtocolMode
    const piiPolicy = (body.piiPolicy || existing.pii_policy) as PiiPolicy
    const mergedSpec = { ...safeJson<ProtocolSpec>(existing.protocol_spec_json, {} as ProtocolSpec), ...(body.spec || {}) }
    const specValidation = validateProtocolSpec(mergedSpec, category, mode, piiPolicy)
    if (!specValidation.ok) return err(specValidation.error, 400)

    await db
      .prepare(
        `UPDATE workspace_action_protocols
         SET name = ?, description = ?, category = ?, mode = ?, channel_key = ?, pii_policy = ?,
             protocol_spec_json = ?, role_visibility = ?, is_active = ?, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`,
      )
      .bind(
        name,
        description,
        category,
        mode,
        specValidation.spec.channelKey ?? null,
        piiPolicy,
        JSON.stringify(specValidation.spec),
        body.roleVisibility === 'admin_broker' ? 'admin_broker' : 'all',
        body.isActive === false ? 0 : 1,
        id,
        session.tenantId,
      )
      .run()

    const updated = await db.prepare('SELECT * FROM workspace_action_protocols WHERE id = ?').bind(id).first<Record<string, any>>()
    return ok({ protocol: mapProtocolRow(updated!) })
  }

  // ── 3. Campaign Media Read (/api/campaigns/media/:tenantId/:campaignId/:file) ─
  const mediaReadMatch = path.match(/^\/api\/campaigns\/media\/([^/]+)\/([^/]+)\/([^/]+)$/)
  if (mediaReadMatch && method === 'GET') {
    const [, reqTenant, campaignId, fileName] = mediaReadMatch
    if (reqTenant !== session.tenantId) return err('Forbidden', 403)
    if (!opts?.assetsBucket) return err('Asset storage unavailable', 503)
    if (!/^[a-zA-Z0-9._-]+$/.test(fileName) || !/^[a-zA-Z0-9_-]+$/.test(campaignId)) return err('Invalid media key', 400)
    const obj = await opts.assetsBucket.get(`campaigns/${reqTenant}/${campaignId}/${fileName}`)
    if (!obj) return err('Media asset not found', 404)
    const headers = new Headers()
    headers.set('Content-Type', obj.httpMetadata?.contentType || 'application/octet-stream')
    headers.set('Cache-Control', 'private, max-age=3600')
    return new Response(obj.body, { status: 200, headers })
  }

  // ── 4. Reusable Campaign Packs (/api/campaigns/*) ────────────────────────
  if (path === '/api/campaigns' && method === 'GET') {
    const status = url.searchParams.get('status') || ''
    const type = url.searchParams.get('type') || ''
    const params: unknown[] = [session.tenantId, session.userId]
    let sql = `SELECT * FROM marketing_campaigns
               WHERE tenant_id = ? AND (owner_user_id = ? OR visibility = 'brokerage')`
    if (status && ['draft', 'ready', 'archived'].includes(status)) {
      sql += ' AND status = ?'
      params.push(status)
    } else {
      sql += " AND status != 'archived'"
    }
    if (type && VALID_CAMPAIGN_TYPES.has(type as CampaignType)) {
      sql += ' AND campaign_type = ?'
      params.push(type)
    }
    sql += ' ORDER BY updated_at DESC LIMIT 100'
    const rows = await db.prepare(sql).bind(...params).all<Record<string, any>>()
    return ok({ campaigns: (rows.results || []).map(mapCampaignRow) })
  }

  if (path === '/api/campaigns' && method === 'POST') {
    const body = await request.json<Record<string, any>>().catch(() => null)
    if (!body) return err('Invalid JSON body', 400)
    const title = String(body.title || '').trim().slice(0, 160)
    if (!title) return err('Campaign title is required', 400)
    const visibility = body.visibility === 'brokerage' && isManager(session.role) ? 'brokerage' : 'personal'
    const campaignType: CampaignType = VALID_CAMPAIGN_TYPES.has(body.campaignType) ? body.campaignType : 'outreach'
    const subjectType: CampaignSubjectType = VALID_SUBJECT_TYPES.has(body.subjectType) ? body.subjectType : 'standalone'
    const status = ['draft', 'ready', 'archived'].includes(body.status) ? body.status : 'draft'
    const variants = Array.isArray(body.variants)
      ? body.variants.filter((v: unknown) => typeof v === 'string').map((v: string) => v.slice(0, 4000)).slice(0, 10)
      : []
    const mediaAssets = Array.isArray(body.mediaAssets) ? body.mediaAssets.slice(0, 20) : []
    const destinationVersions =
      body.destinationVersions && typeof body.destinationVersions === 'object' && !Array.isArray(body.destinationVersions)
        ? body.destinationVersions
        : {}
    const compliance =
      body.compliance && typeof body.compliance === 'object' && !Array.isArray(body.compliance) ? body.compliance : {}
    const subjectFields: CampaignSubjectFields =
      body.subjectFields && typeof body.subjectFields === 'object' && !Array.isArray(body.subjectFields)
        ? body.subjectFields
        : {}

    const id = newId('cmp')
    await db
      .prepare(
        `INSERT INTO marketing_campaigns
         (id, tenant_id, owner_user_id, visibility, title, campaign_type, subject_type, subject_id, subject_label,
          status, master_subject, master_body, variants_json, primary_link_url, utm_campaign, link_preview_json,
          media_assets_json, destination_versions_json, compliance_json, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        session.tenantId,
        session.userId,
        visibility,
        title,
        campaignType,
        subjectType,
        body.subjectId ? String(body.subjectId).slice(0, 120) : null,
        String(body.subjectLabel || subjectFields.address || '').trim().slice(0, 200),
        status,
        String(body.masterSubject || '').trim().slice(0, 200),
        String(body.masterBody || '').slice(0, 8000),
        JSON.stringify(variants),
        body.primaryLinkUrl ? String(body.primaryLinkUrl).trim().slice(0, 2048) : null,
        body.utmCampaign ? normalizeSlug(String(body.utmCampaign)) : null,
        body.linkPreview ? JSON.stringify(body.linkPreview) : null,
        JSON.stringify(mediaAssets),
        JSON.stringify(destinationVersions),
        packComplianceWithSubjectFields(compliance, subjectFields),
        session.userId,
      )
      .run()

    const created = await db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').bind(id).first<Record<string, any>>()
    return ok({ campaign: mapCampaignRow(created!) }, 201)
  }

  const campaignMediaMatch = path.match(/^\/api\/campaigns\/([^/]+)\/media$/)
  if (campaignMediaMatch && method === 'POST') {
    const id = campaignMediaMatch[1]
    const existing = await db
      .prepare('SELECT * FROM marketing_campaigns WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<Record<string, any>>()
    if (!existing) return err('Campaign not found', 404)
    if (existing.owner_user_id !== session.userId && !isManager(session.role)) return err('Forbidden', 403)

    const currentMedia = safeJson<CampaignMediaAsset[]>(existing.media_assets_json, [])
    if (currentMedia.length >= 20) return err('Maximum 20 media assets per campaign', 400)

    const ct = (request.headers.get('content-type') || '').toLowerCase()
    let asset: CampaignMediaAsset

    if (ct.includes('multipart/form-data')) {
      if (!opts?.assetsBucket) return err('Asset storage unavailable', 503)
      const form = await request.formData()
      const file = form.get('file')
      if (!file || typeof file === 'string') return err('Attach a file to upload', 400)
      const mime = (file.type || '').toLowerCase()
      const spec = ALLOWED_MEDIA_MIMES[mime]
      if (!spec) return err('Supported formats: JPG, PNG, WebP, GIF, MP4, MOV, or PDF.', 400)
      if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) return err('File must be between 1 byte and 50 MB.', 400)

      const assetId = newId('med')
      const fileName = `${assetId}.${spec.ext}`
      const r2Key = `campaigns/${session.tenantId}/${id}/${fileName}`
      await opts.assetsBucket.put(r2Key, await file.arrayBuffer(), {
        httpMetadata: { contentType: mime },
      })
      const width = Number(form.get('width') || 0) || null
      const height = Number(form.get('height') || 0) || null
      asset = {
        id: assetId,
        name: file.name.slice(0, 140),
        kind: spec.kind,
        mime,
        bytes: file.size,
        width,
        height,
        url: `/api/campaigns/media/${session.tenantId}/${id}/${fileName}`,
        r2Key,
      }
    } else {
      const body = await request.json<Record<string, any>>().catch(() => null)
      if (!body || !body.url) return err('Media URL is required', 400)
      const rawUrl = String(body.url).trim()
      if (!rawUrl.startsWith('https://') && !rawUrl.startsWith('/api/')) {
        return err('External media references must use HTTPS', 400)
      }
      asset = {
        id: newId('med'),
        name: String(body.name || 'Attached asset').trim().slice(0, 140),
        kind: ['image', 'video', 'pdf', 'canva_link', 'other'].includes(body.kind) ? body.kind : 'other',
        mime: String(body.mime || 'application/octet-stream').slice(0, 80),
        bytes: typeof body.bytes === 'number' && Number.isFinite(body.bytes) ? body.bytes : null,
        width: typeof body.width === 'number' ? body.width : null,
        height: typeof body.height === 'number' ? body.height : null,
        url: rawUrl.slice(0, 2048),
        canvaLink: body.canvaLink ? String(body.canvaLink).trim().slice(0, 2048) : null,
        posterUrl: body.posterUrl ? String(body.posterUrl).trim().slice(0, 2048) : null,
      }
    }

    const nextMedia = [...currentMedia, asset]
    await db
      .prepare("UPDATE marketing_campaigns SET media_assets_json = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
      .bind(JSON.stringify(nextMedia), id, session.tenantId)
      .run()
    return ok({ asset, mediaAssets: nextMedia }, 201)
  }

  // Toggle opt-in public shareable media card (/m/:token) for an uploaded R2 asset
  const mediaPublishMatch = path.match(/^\/api\/campaigns\/([^/]+)\/media\/([^/]+)\/publish$/)
  if (mediaPublishMatch && method === 'POST') {
    const [, campaignId, assetId] = mediaPublishMatch
    const existing = await db
      .prepare('SELECT * FROM marketing_campaigns WHERE id = ? AND tenant_id = ?')
      .bind(campaignId, session.tenantId)
      .first<Record<string, any>>()
    if (!existing) return err('Campaign not found', 404)
    if (existing.owner_user_id !== session.userId && !isManager(session.role)) return err('Forbidden', 403)

    const currentMedia = safeJson<CampaignMediaAsset[]>(existing.media_assets_json, [])
    const idx = currentMedia.findIndex((m) => m.id === assetId)
    if (idx === -1) return err('Media asset not found', 404)
    const asset = currentMedia[idx]
    if (!asset.r2Key) return err('Only uploaded workspace media files can generate a public media card link.', 400)

    const body = await request.json<{ publish?: boolean; title?: string; description?: string }>().catch(() => ({} as any))
    const publish = body?.publish !== false
    const baseOrigin = (opts?.appBaseUrl || url.origin).replace(/\/+$/, '')

    if (!publish) {
      await db
        .prepare("UPDATE campaign_public_media SET is_active = 0, updated_at = datetime('now') WHERE tenant_id = ? AND campaign_id = ? AND asset_id = ?")
        .bind(session.tenantId, campaignId, assetId)
        .run()
      const updatedAsset: CampaignMediaAsset = { ...asset, publicToken: null, publicShareUrl: null }
      const nextMedia = currentMedia.map((m, i) => (i === idx ? updatedAsset : m))
      await db
        .prepare("UPDATE marketing_campaigns SET media_assets_json = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
        .bind(JSON.stringify(nextMedia), campaignId, session.tenantId)
        .run()
      return ok({ asset: updatedAsset, mediaAssets: nextMedia, publicShareUrl: null })
    }

    const meta = await getAgentAndTenantMeta(db, session)
    const existingPublic = await db
      .prepare('SELECT token FROM campaign_public_media WHERE tenant_id = ? AND campaign_id = ? AND asset_id = ?')
      .bind(session.tenantId, campaignId, assetId)
      .first<{ token: string }>()
    const token = existingPublic?.token || newPublicToken()
    const title = String(body?.title || existing.title || asset.name || 'Shared Property Media').trim().slice(0, 160)
    const description = String(body?.description || existing.master_subject || '').trim().slice(0, 300)
    const publicShareUrl = `${baseOrigin}/m/${token}`

    await db
      .prepare(
        `INSERT INTO campaign_public_media
         (token, tenant_id, campaign_id, asset_id, r2_key, title, description, media_kind, mime_type, byte_size, width, height, agent_name, agent_phone, brokerage_name, is_active, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(tenant_id, campaign_id, asset_id) DO UPDATE SET
           title = excluded.title,
           description = excluded.description,
           is_active = 1,
           agent_name = excluded.agent_name,
           agent_phone = excluded.agent_phone,
           updated_at = datetime('now')`,
      )
      .bind(
        token,
        session.tenantId,
        campaignId,
        assetId,
        asset.r2Key,
        title,
        description,
        asset.kind === 'canva_link' ? 'other' : asset.kind,
        asset.mime || 'application/octet-stream',
        asset.bytes ?? null,
        asset.width ?? null,
        asset.height ?? null,
        meta.agent.name,
        meta.agent.phone,
        meta.tenant.name,
        session.userId,
      )
      .run()

    const updatedAsset: CampaignMediaAsset = { ...asset, publicToken: token, publicShareUrl }
    const nextMedia = currentMedia.map((m, i) => (i === idx ? updatedAsset : m))
    await db
      .prepare("UPDATE marketing_campaigns SET media_assets_json = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
      .bind(JSON.stringify(nextMedia), campaignId, session.tenantId)
      .run()

    const linkPreview: LinkPreviewSnapshot = {
      url: publicShareUrl,
      canonicalUrl: publicShareUrl,
      httpStatus: 200,
      title,
      description: description || `Shared by ${meta.agent.name || meta.tenant.name}`,
      siteName: new URL(publicShareUrl).hostname,
      imageUrl: asset.kind === 'image' ? `${publicShareUrl}/file` : null,
      imageMime: asset.kind === 'image' ? asset.mime : null,
      imageBytes: asset.kind === 'image' ? asset.bytes : null,
      imageWidth: asset.kind === 'image' ? asset.width ?? null : null,
      imageHeight: asset.kind === 'image' ? asset.height ?? null : null,
      videoUrl: asset.kind === 'video' ? `${publicShareUrl}/file` : null,
      twitterCard: asset.kind === 'image' ? 'summary_large_image' : 'summary',
      internalDomain: true,
      internalAuthority: 'verified_public',
      fetchedAt: new Date().toISOString(),
      error: null,
    }

    return ok({ asset: updatedAsset, mediaAssets: nextMedia, publicShareUrl, linkPreview })
  }

  // Duplicate Campaign Pack (strips active public media tokens on clone)
  const campaignDupMatch = path.match(/^\/api\/campaigns\/([^/]+)\/duplicate$/)
  if (campaignDupMatch && method === 'POST') {
    const srcId = campaignDupMatch[1]
    const existing = await db
      .prepare('SELECT * FROM marketing_campaigns WHERE id = ? AND tenant_id = ?')
      .bind(srcId, session.tenantId)
      .first<Record<string, any>>()
    if (!existing) return err('Campaign not found', 404)
    const canRead = existing.owner_user_id === session.userId || existing.visibility === 'brokerage' || isManager(session.role)
    if (!canRead) return err('Campaign not found', 404)

    const src = mapCampaignRow(existing)
    const id = newId('cmp')
    const clonedMedia = src.mediaAssets.map((m) => ({ ...m, publicToken: null, publicShareUrl: null }))
    await db
      .prepare(
        `INSERT INTO marketing_campaigns
         (id, tenant_id, owner_user_id, visibility, title, campaign_type, subject_type, subject_id, subject_label,
          status, master_subject, master_body, variants_json, primary_link_url, utm_campaign, link_preview_json,
          media_assets_json, destination_versions_json, compliance_json, created_by)
         VALUES (?, ?, ?, 'personal', ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        session.tenantId,
        session.userId,
        `${src.title} (Copy)`.slice(0, 160),
        src.campaignType,
        src.subjectType,
        src.subjectId,
        src.subjectLabel,
        src.masterSubject,
        src.masterBody,
        JSON.stringify(src.variants),
        src.primaryLinkUrl,
        src.utmCampaign,
        existing.link_preview_json,
        JSON.stringify(clonedMedia),
        existing.destination_versions_json,
        existing.compliance_json,
        session.userId,
      )
      .run()
    const created = await db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').bind(id).first<Record<string, any>>()
    return ok({ campaign: mapCampaignRow(created!) }, 201)
  }

  const campaignMatch = path.match(/^\/api\/campaigns\/([^/]+)$/)
  if (campaignMatch && ['GET', 'PUT', 'DELETE'].includes(method)) {
    const id = campaignMatch[1]
    const existing = await db
      .prepare('SELECT * FROM marketing_campaigns WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<Record<string, any>>()
    if (!existing) return err('Campaign not found', 404)
    const canRead = existing.owner_user_id === session.userId || existing.visibility === 'brokerage' || isManager(session.role)
    if (!canRead) return err('Campaign not found', 404)

    if (method === 'GET') return ok({ campaign: mapCampaignRow(existing) })
    if (existing.owner_user_id !== session.userId && !isManager(session.role)) return err('Forbidden', 403)

    if (method === 'DELETE') {
      const permanent = url.searchParams.get('permanent') === '1'
      const deleteRuns = url.searchParams.get('deleteRuns') === '1'
      if (!permanent) {
        await db.batch([
          db
            .prepare("UPDATE marketing_campaigns SET status = 'archived', updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
            .bind(id, session.tenantId),
          db
            .prepare("UPDATE campaign_public_media SET is_active = 0, updated_at = datetime('now') WHERE campaign_id = ? AND tenant_id = ?")
            .bind(id, session.tenantId),
        ])
        return ok({ archived: true })
      }

      const refRow = await db
        .prepare('SELECT COUNT(*) AS cnt FROM outreach_runs WHERE campaign_id = ? AND tenant_id = ?')
        .bind(id, session.tenantId)
        .first<{ cnt: number }>()
      const runCount = Number(refRow?.cnt ?? 0)
      if (runCount > 0 && !deleteRuns) {
        return err(
          `This Campaign Pack is used by ${runCount} outreach run${runCount === 1 ? '' : 's'}. Confirm deleting attached runs or archive the pack instead.`,
          409,
        )
      }

      const delStmts: D1PreparedStatement[] = [
        db.prepare('DELETE FROM campaign_public_media WHERE campaign_id = ? AND tenant_id = ?').bind(id, session.tenantId),
      ]
      if (runCount > 0 && deleteRuns) {
        // Cascades outreach_run_items while preserving all confirmed CRM contact_activities & directory_events
        delStmts.push(
          db.prepare('DELETE FROM outreach_runs WHERE campaign_id = ? AND tenant_id = ?').bind(id, session.tenantId),
        )
      }
      delStmts.push(
        db.prepare('DELETE FROM marketing_campaigns WHERE id = ? AND tenant_id = ?').bind(id, session.tenantId),
      )
      await db.batch(delStmts)
      return ok({ deleted: true, deletedRuns: deleteRuns ? runCount : 0 })
    }

    const body = await request.json<Record<string, any>>().catch(() => null)
    if (!body) return err('Invalid JSON body', 400)
    const current = mapCampaignRow(existing)
    const visibility =
      body.visibility !== undefined
        ? body.visibility === 'brokerage' && isManager(session.role)
          ? 'brokerage'
          : 'personal'
        : current.visibility
    const nextCompliance: CampaignCompliance =
      body.compliance && typeof body.compliance === 'object' ? body.compliance : current.compliance
    const nextSubjectFields: CampaignSubjectFields =
      body.subjectFields && typeof body.subjectFields === 'object' ? body.subjectFields : current.subjectFields

    await db
      .prepare(
        `UPDATE marketing_campaigns
         SET title = ?, visibility = ?, campaign_type = ?, subject_type = ?, subject_id = ?, subject_label = ?,
             status = ?, master_subject = ?, master_body = ?, variants_json = ?, primary_link_url = ?,
             utm_campaign = ?, link_preview_json = ?, media_assets_json = ?, destination_versions_json = ?,
             compliance_json = ?, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`,
      )
      .bind(
        typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 160) : current.title,
        visibility,
        VALID_CAMPAIGN_TYPES.has(body.campaignType) ? body.campaignType : current.campaignType,
        VALID_SUBJECT_TYPES.has(body.subjectType) ? body.subjectType : current.subjectType,
        body.subjectId !== undefined ? (body.subjectId ? String(body.subjectId).slice(0, 120) : null) : current.subjectId,
        body.subjectLabel !== undefined
          ? String(body.subjectLabel || '').trim().slice(0, 200)
          : nextSubjectFields.address || current.subjectLabel,
        ['draft', 'ready', 'archived'].includes(body.status) ? body.status : current.status,
        body.masterSubject !== undefined ? String(body.masterSubject || '').trim().slice(0, 200) : current.masterSubject,
        body.masterBody !== undefined ? String(body.masterBody || '').slice(0, 8000) : current.masterBody,
        JSON.stringify(
          Array.isArray(body.variants)
            ? body.variants.filter((v: unknown) => typeof v === 'string').map((v: string) => v.slice(0, 4000)).slice(0, 10)
            : current.variants,
        ),
        body.primaryLinkUrl !== undefined
          ? body.primaryLinkUrl
            ? String(body.primaryLinkUrl).trim().slice(0, 2048)
            : null
          : current.primaryLinkUrl,
        body.utmCampaign !== undefined ? (body.utmCampaign ? normalizeSlug(String(body.utmCampaign)) : null) : current.utmCampaign,
        body.linkPreview !== undefined ? (body.linkPreview ? JSON.stringify(body.linkPreview) : null) : existing.link_preview_json,
        JSON.stringify(Array.isArray(body.mediaAssets) ? body.mediaAssets.slice(0, 20) : current.mediaAssets),
        JSON.stringify(
          body.destinationVersions && typeof body.destinationVersions === 'object'
            ? body.destinationVersions
            : current.destinationVersions,
        ),
        packComplianceWithSubjectFields(nextCompliance, nextSubjectFields),
        id,
        session.tenantId,
      )
      .run()

    const updated = await db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').bind(id).first<Record<string, any>>()
    return ok({ campaign: mapCampaignRow(updated!) })
  }

  // ── 5. Resumable Outreach Runs (/api/outreach/runs/*) ────────────────────
  if (path === '/api/outreach/runs' && method === 'GET') {
    const manager = isManager(session.role)
    const status = url.searchParams.get('status') || ''
    const params: unknown[] = [session.tenantId]
    let sql = `SELECT r.*, c.title AS campaign_title
               FROM outreach_runs r
               LEFT JOIN marketing_campaigns c ON c.id = r.campaign_id
               WHERE r.tenant_id = ?`
    if (manager) {
      // Managers see all brokerage/prospect/crm_list runs + ONLY their own private runs (never others' private runs)
      sql += " AND (r.source_book != 'private' OR r.owner_user_id = ?)"
      params.push(session.userId)
      if (session.impersonatedBy) {
        sql += " AND r.source_book != 'private'"
      }
    } else {
      sql += ' AND r.owner_user_id = ?'
      params.push(session.userId)
      if (session.impersonatedBy || session.isAssistant) {
        sql += " AND r.source_book != 'private'"
      }
    }
    if (status && ['active', 'paused', 'completed', 'cancelled'].includes(status)) {
      sql += ' AND r.status = ?'
      params.push(status)
    }
    sql += ' ORDER BY r.updated_at DESC LIMIT 50'
    const rows = await db.prepare(sql).bind(...params).all<Record<string, any>>()
    return ok({ runs: (rows.results || []).map(mapRunRow) })
  }

  if (path === '/api/outreach/runs' && method === 'POST') {
    const body = await request.json<Record<string, any>>().catch(() => null)
    if (!body) return err('Invalid JSON body', 400)

    const campaignId = String(body.campaignId || '').trim()
    const channel = String(body.channel || '') as RunChannel
    const sourceBook = String(body.sourceBook || 'business') as OutreachRun['sourceBook']
    if (!campaignId) return err('Choose a Campaign Pack first', 400)
    if (!VALID_RUN_CHANNELS.has(channel)) return err('Choose a supported channel (sms, whatsapp, email, call, mail)', 400)
    if (!['business', 'prospect', 'private', 'crm_list'].includes(sourceBook)) return err('Invalid audience source book', 400)

    if (sourceBook === 'private' && (session.impersonatedBy || session.isAssistant)) {
      return err('Sign in directly to launch runs from your personal address book', 403)
    }

    const campaignRow = await db
      .prepare('SELECT * FROM marketing_campaigns WHERE id = ? AND tenant_id = ?')
      .bind(campaignId, session.tenantId)
      .first<Record<string, any>>()
    if (!campaignRow) return err('Campaign Pack not found', 404)
    if (campaignRow.owner_user_id !== session.userId && campaignRow.visibility !== 'brokerage' && !isManager(session.role)) {
      return err('Campaign Pack not found', 404)
    }
    const campaign = mapCampaignRow(campaignRow)

    const prefs = await getUserProtocolPreferences(db, session.userId, session.tenantId)
    const cooldownDays =
      typeof body.cooldownDays === 'number' && Number.isFinite(body.cooldownDays)
        ? Math.max(0, Math.min(90, Math.round(body.cooldownDays)))
        : prefs.defaultCooldownDays
    const dailyPaceCap =
      typeof body.dailyPaceCap === 'number' && Number.isFinite(body.dailyPaceCap)
        ? Math.max(10, Math.min(1000, Math.round(body.dailyPaceCap)))
        : prefs.defaultPaceCap

    type Candidate = {
      cardId: string | null
      contactId: string | null
      revision: number | null
      phone: string | null
      email: string | null
      address: string | null
      blocked: string[]
      archived: boolean
      deleted: boolean
    }
    const candidates: Candidate[] = []
    let sourceRef: string | null = null
    const manager = isManager(session.role)
    const agentScope = session.principalId || session.userId

    if (sourceBook === 'crm_list') {
      const listId = String(body.mailingListId || '').trim()
      if (!listId) return err('Provide a mailingListId for crm_list runs', 400)
      sourceRef = listId
      // Verify list visibility inside tenant
      const listRow = await db
        .prepare('SELECT id, created_by, is_shared FROM crm_mailing_lists WHERE id = ? AND tenant_id = ?')
        .bind(listId, session.tenantId)
        .first<{ id: string; created_by: string; is_shared: number }>()
      if (!listRow) return err('Mailing list not found', 404)
      if (!manager && listRow.created_by !== session.userId && !listRow.is_shared) {
        const shared = await db
          .prepare('SELECT 1 FROM crm_mailing_list_shares WHERE list_id = ? AND user_id = ?')
          .bind(listId, session.userId)
          .first()
        if (!shared) return err('Mailing list not found', 404)
      }

      const memberSql = `SELECT c.id AS contact_id, c.phone, c.email, c.address, c.directory_blocked, c.is_active,
                                d.id AS card_id, d.revision, d.blocked AS card_blocked, d.archived, d.deleted_at
                         FROM crm_mailing_list_members m
                         JOIN contacts c ON c.id = m.contact_id AND c.tenant_id = ?
                         LEFT JOIN directory_cards d ON d.crm_id = c.id AND d.tenant_id = c.tenant_id
                         WHERE m.list_id = ? ${manager ? '' : 'AND c.assigned_to = ?'}
                         ORDER BY c.first_name COLLATE NOCASE, c.last_name COLLATE NOCASE, c.id
                         LIMIT 2000`
      const memberArgs = manager ? [session.tenantId, listId] : [session.tenantId, listId, agentScope]
      const rows = await db.prepare(memberSql).bind(...memberArgs).all<Record<string, any>>()
      for (const r of rows.results || []) {
        candidates.push({
          cardId: r.card_id ?? null,
          contactId: r.contact_id,
          revision: r.revision ?? null,
          phone: r.phone ?? null,
          email: r.email ?? null,
          address: r.address ?? null,
          blocked: [...new Set([...parseBlockedList(r.directory_blocked), ...parseBlockedList(r.card_blocked)])],
          archived: !!r.archived,
          deleted: r.is_active === 0 || !!r.deleted_at,
        })
      }
    } else {
      // Directory books: business | prospect | private
      const scopeSql =
        manager && sourceBook !== 'private'
          ? 'd.tenant_id = ? AND d.book = ?'
          : 'd.tenant_id = ? AND d.book = ? AND d.assigned_to = ?'
      const scopeArgs =
        manager && sourceBook !== 'private'
          ? [session.tenantId, sourceBook]
          : [session.tenantId, sourceBook, sourceBook === 'private' ? session.userId : agentScope]

      if (typeof body.selectionToken === 'string' && body.selectionToken.trim()) {
        const token = body.selectionToken.trim()
        sourceRef = token
        const nowUnix = Math.floor(Date.now() / 1000)
        const rows = await db
          .prepare(
            `SELECT d.id, d.crm_id, d.revision, d.phone, d.email, d.address, d.blocked, d.archived, d.deleted_at
             FROM directory_selection s
             JOIN directory_cards d ON d.id = s.card_id
             WHERE s.token = ? AND s.tenant_id = ? AND s.actor_id = ? AND s.book = ? AND s.expires > ?
               AND ${scopeSql}
             ORDER BY d.name COLLATE NOCASE, d.id
             LIMIT 2000`,
          )
          .bind(token, session.tenantId, session.userId, sourceBook, nowUnix, ...scopeArgs)
          .all<Record<string, any>>()
        if (!rows.results?.length) {
          return err('Selection expired or contains no accessible contacts. Refresh and select contacts again.', 409)
        }
        for (const r of rows.results) {
          candidates.push({
            cardId: r.id,
            contactId: r.crm_id ?? null,
            revision: r.revision ?? null,
            phone: r.phone ?? null,
            email: r.email ?? null,
            address: r.address ?? null,
            blocked: parseBlockedList(r.blocked),
            archived: !!r.archived,
            deleted: !!r.deleted_at,
          })
        }
      } else if (Array.isArray(body.cardIds) && body.cardIds.length > 0) {
        const uniqueIds = [...new Set(body.cardIds.filter((x: unknown) => typeof x === 'string' && x.trim()).map((x: string) => x.trim()))].slice(0, 2000)
        if (!uniqueIds.length) return err('Select at least one contact', 400)
        sourceRef = `cards:${uniqueIds.length}`
        // Chunk IN queries by 40 to respect SQLite/D1 bind limits
        for (let i = 0; i < uniqueIds.length; i += 40) {
          const chunk = uniqueIds.slice(i, i + 40)
          const placeholders = chunk.map(() => '?').join(',')
          const rows = await db
            .prepare(
              `SELECT d.id, d.crm_id, d.revision, d.phone, d.email, d.address, d.blocked, d.archived, d.deleted_at
               FROM directory_cards d
               WHERE ${scopeSql} AND d.id IN (${placeholders})
               ORDER BY d.name COLLATE NOCASE, d.id`,
            )
            .bind(...scopeArgs, ...chunk)
            .all<Record<string, any>>()
          for (const r of rows.results || []) {
            candidates.push({
              cardId: r.id,
              contactId: r.crm_id ?? null,
              revision: r.revision ?? null,
              phone: r.phone ?? null,
              email: r.email ?? null,
              address: r.address ?? null,
              blocked: parseBlockedList(r.blocked),
              archived: !!r.archived,
              deleted: !!r.deleted_at,
            })
          }
        }
      } else {
        return err('Provide selectionToken, cardIds, or mailingListId', 400)
      }
    }

    if (!candidates.length) return err('No accessible contacts matched your selection', 400)

    // Pre-fetch recent sends for cooldown window (same tenant + channel)
    const cooldownCards = new Set<string>()
    const cooldownContacts = new Set<string>()
    if (cooldownDays > 0) {
      const cutoff = `-${cooldownDays} days`
      const recentRows = await db
        .prepare(
          `SELECT DISTINCT i.card_id, i.contact_id
           FROM outreach_run_items i
           JOIN outreach_runs r ON r.id = i.run_id
           WHERE r.tenant_id = ? AND r.channel = ? AND i.state = 'sent'
             AND i.confirmed_at >= datetime('now', ?)`,
        )
        .bind(session.tenantId, channel, cutoff)
        .all<{ card_id: string | null; contact_id: string | null }>()
      for (const r of recentRows.results || []) {
        if (r.card_id) cooldownCards.add(r.card_id)
        if (r.contact_id) cooldownContacts.add(r.contact_id)
      }
    }

    const variantPoolSize = Math.max(1, [campaign.masterBody, ...campaign.variants].filter((v) => v.trim()).length)
    const reasons: Record<string, number> = {
      restricted: 0,
      cooldown: 0,
      missing_destination: 0,
      archived: 0,
      deleted: 0,
    }

    const runId = newId('run')
    let eligibleCount = 0
    let excludedCount = 0
    const itemRows: {
      position: number
      cardId: string | null
      contactId: string | null
      revision: number | null
      variantIndex: number
      state: 'queued' | 'excluded'
      exclusionReason: string | null
    }[] = []

    candidates.forEach((c, idx) => {
      let exclusion: string | null = null
      if (c.deleted) exclusion = 'deleted'
      else if (c.archived) exclusion = 'archived'
      else if (c.blocked.includes(channel)) exclusion = 'restricted'
      else if (!hasUsableDestination(channel, c)) exclusion = 'missing_destination'
      else if ((c.cardId && cooldownCards.has(c.cardId)) || (c.contactId && cooldownContacts.has(c.contactId))) {
        exclusion = 'cooldown'
      }

      if (exclusion) {
        excludedCount++
        reasons[exclusion] = (reasons[exclusion] || 0) + 1
        itemRows.push({
          position: idx + 1,
          cardId: c.cardId,
          contactId: c.contactId,
          revision: c.revision,
          variantIndex: 0,
          state: 'excluded',
          exclusionReason: exclusion,
        })
      } else {
        const variantIndex = eligibleCount % variantPoolSize
        eligibleCount++
        itemRows.push({
          position: idx + 1,
          cardId: c.cardId,
          contactId: c.contactId,
          revision: c.revision,
          variantIndex,
          state: 'queued',
          exclusionReason: null,
        })
      }
    })

    const initialStatus = eligibleCount === 0 ? 'completed' : 'active'
    await db
      .prepare(
        `INSERT INTO outreach_runs
         (id, tenant_id, campaign_id, owner_user_id, source_book, source_ref, channel, execution_mode,
          cooldown_days, daily_pace_cap, status, total_count, eligible_count, excluded_count, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'handoff', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        runId,
        session.tenantId,
        campaignId,
        session.userId,
        sourceBook,
        sourceRef,
        channel,
        cooldownDays,
        dailyPaceCap,
        initialStatus,
        candidates.length,
        eligibleCount,
        excludedCount,
        initialStatus === 'completed' ? new Date().toISOString() : null,
      )
      .run()

    // Batch insert items in chunks of 40
    for (let i = 0; i < itemRows.length; i += 40) {
      const chunk = itemRows.slice(i, i + 40)
      await db.batch(
        chunk.map((item) =>
          db
            .prepare(
              `INSERT INTO outreach_run_items
               (run_id, position, tenant_id, card_id, contact_id, expected_revision, variant_index, state, exclusion_reason)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              runId,
              item.position,
              session.tenantId,
              item.cardId,
              item.contactId,
              item.revision,
              item.variantIndex,
              item.state,
              item.exclusionReason,
            ),
        ),
      )
    }

    const createdRun = await db
      .prepare(
        `SELECT r.*, c.title AS campaign_title
         FROM outreach_runs r LEFT JOIN marketing_campaigns c ON c.id = r.campaign_id
         WHERE r.id = ?`,
      )
      .bind(runId)
      .first<Record<string, any>>()

    return ok(
      {
        run: mapRunRow(createdRun!),
        breakdown: {
          total: candidates.length,
          eligible: eligibleCount,
          excluded: excludedCount,
          reasons,
        },
      },
      201,
    )
  }

  // Run detail / edit / delete
  const runDetailMatch = path.match(/^\/api\/outreach\/runs\/([^/]+)$/)
  if (runDetailMatch && ['GET', 'PUT', 'DELETE'].includes(method)) {
    const runId = runDetailMatch[1]
    const row = await db
      .prepare(
        `SELECT r.*, c.title AS campaign_title
         FROM outreach_runs r LEFT JOIN marketing_campaigns c ON c.id = r.campaign_id
         WHERE r.id = ? AND r.tenant_id = ?`,
      )
      .bind(runId, session.tenantId)
      .first<Record<string, any>>()
    if (!row) return err('Outreach run not found', 404)
    const run = mapRunRow(row)

    if (method === 'GET') {
      if (!canViewRun(run, session)) return err('Outreach run not found', 404)
      const [campaignRow, todaySentCount] = await Promise.all([
        db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').bind(run.campaignId).first<Record<string, any>>(),
        getTodaySentCount(db, session.tenantId, run.ownerUserId, run.channel),
      ])
      return ok({
        run: { ...run, todaySentCount },
        campaign: campaignRow ? mapCampaignRow(campaignRow) : null,
      })
    }

    if (!canOperateRun(run, session)) return err('Forbidden', 403)

    if (method === 'DELETE') {
      // Cascades outreach_run_items while preserving all confirmed CRM contact_activities & directory_events
      await db.prepare('DELETE FROM outreach_runs WHERE id = ? AND tenant_id = ?').bind(runId, session.tenantId).run()
      return ok({ deleted: true })
    }

    // PUT /api/outreach/runs/:id — Edit campaign, channel, cooldown, or daily pace cap mid-run
    const body = await request
      .json<{ campaignId?: string; channel?: RunChannel; cooldownDays?: number; dailyPaceCap?: number }>()
      .catch(() => null)
    if (!body) return err('Invalid JSON body', 400)

    const nextCampaignId = typeof body.campaignId === 'string' && body.campaignId.trim() ? body.campaignId.trim() : run.campaignId
    if (nextCampaignId !== run.campaignId) {
      const cmpCheck = await db
        .prepare('SELECT id, owner_user_id, visibility FROM marketing_campaigns WHERE id = ? AND tenant_id = ?')
        .bind(nextCampaignId, session.tenantId)
        .first<{ id: string; owner_user_id: string; visibility: string }>()
      if (!cmpCheck || (cmpCheck.owner_user_id !== session.userId && cmpCheck.visibility !== 'brokerage' && !isManager(session.role))) {
        return err('Campaign Pack not found', 404)
      }
    }

    const nextChannel: RunChannel = body.channel && VALID_RUN_CHANNELS.has(body.channel) ? body.channel : run.channel
    const nextCooldown =
      typeof body.cooldownDays === 'number' && Number.isFinite(body.cooldownDays)
        ? Math.max(0, Math.min(90, Math.round(body.cooldownDays)))
        : run.cooldownDays
    const nextPaceCap =
      typeof body.dailyPaceCap === 'number' && Number.isFinite(body.dailyPaceCap)
        ? Math.max(10, Math.min(1000, Math.round(body.dailyPaceCap)))
        : run.dailyPaceCap

    let reevaluated = false
    if (nextChannel !== run.channel) {
      reevaluated = true
      const openItems = await db
        .prepare(
          `SELECT i.position, i.card_id, i.contact_id, i.state,
                  d.phone AS d_phone, d.email AS d_email, d.address AS d_address, d.blocked AS d_blocked, d.archived AS d_archived, d.deleted_at AS d_deleted,
                  c.phone AS c_phone, c.email AS c_email, c.address AS c_address, c.directory_blocked AS c_blocked, c.is_active AS c_active
           FROM outreach_run_items i
           LEFT JOIN directory_cards d ON d.id = i.card_id AND d.tenant_id = i.tenant_id
           LEFT JOIN contacts c ON c.id = i.contact_id AND c.tenant_id = i.tenant_id
           WHERE i.run_id = ? AND i.state IN ('queued', 'launched', 'excluded')`,
        )
        .bind(runId)
        .all<Record<string, any>>()

      const itemUpdates: D1PreparedStatement[] = []
      for (const it of openItems.results || []) {
        const phone = it.d_phone ?? it.c_phone ?? null
        const email = it.d_email ?? it.c_email ?? null
        const address = it.d_address ?? it.c_address ?? null
        const blocked = [...new Set([...parseBlockedList(it.d_blocked), ...parseBlockedList(it.c_blocked)])]
        const archived = !!it.d_archived
        const deleted = !!it.d_deleted || it.c_active === 0

        let reason: string | null = null
        if (deleted) reason = 'deleted'
        else if (archived) reason = 'archived'
        else if (blocked.includes(nextChannel)) reason = 'restricted'
        else if (!hasUsableDestination(nextChannel, { phone, email, address })) reason = 'missing_destination'

        if (reason) {
          itemUpdates.push(
            db
              .prepare("UPDATE outreach_run_items SET state = 'excluded', exclusion_reason = ?, launched_at = NULL, updated_at = datetime('now') WHERE run_id = ? AND position = ?")
              .bind(reason, runId, it.position),
          )
        } else {
          itemUpdates.push(
            db
              .prepare("UPDATE outreach_run_items SET state = 'queued', exclusion_reason = NULL, launched_at = NULL, updated_at = datetime('now') WHERE run_id = ? AND position = ?")
              .bind(runId, it.position),
          )
        }
      }
      for (let i = 0; i < itemUpdates.length; i += 40) {
        await db.batch(itemUpdates.slice(i, i + 40))
      }
    }

    const counts = await db
      .prepare(
        `SELECT
           SUM(CASE WHEN state != 'excluded' THEN 1 ELSE 0 END) AS eligible,
           SUM(CASE WHEN state = 'excluded' THEN 1 ELSE 0 END) AS excluded,
           SUM(CASE WHEN state IN ('queued', 'launched') THEN 1 ELSE 0 END) AS remaining
         FROM outreach_run_items WHERE run_id = ?`,
      )
      .bind(runId)
      .first<{ eligible: number; excluded: number; remaining: number }>()

    const nextStatus =
      Number(counts?.remaining ?? 0) > 0 && run.status === 'completed'
        ? 'active'
        : Number(counts?.remaining ?? 0) === 0
          ? 'completed'
          : run.status

    await db
      .prepare(
        `UPDATE outreach_runs
         SET campaign_id = ?, channel = ?, cooldown_days = ?, daily_pace_cap = ?,
             eligible_count = ?, excluded_count = ?, status = ?, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`,
      )
      .bind(
        nextCampaignId,
        nextChannel,
        nextCooldown,
        nextPaceCap,
        Number(counts?.eligible ?? run.eligibleCount),
        Number(counts?.excluded ?? run.excludedCount),
        nextStatus,
        runId,
        session.tenantId,
      )
      .run()

    const refreshed = await db
      .prepare(
        `SELECT r.*, c.title AS campaign_title
         FROM outreach_runs r LEFT JOIN marketing_campaigns c ON c.id = r.campaign_id
         WHERE r.id = ?`,
      )
      .bind(runId)
      .first<Record<string, any>>()
    const updatedRun = mapRunRow(refreshed!)
    const [campaignRow, todaySentCount] = await Promise.all([
      db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').bind(updatedRun.campaignId).first<Record<string, any>>(),
      getTodaySentCount(db, session.tenantId, updatedRun.ownerUserId, updatedRun.channel),
    ])

    return ok({
      run: { ...updatedRun, todaySentCount },
      campaign: campaignRow ? mapCampaignRow(campaignRow) : null,
      reevaluated,
    })
  }

  const runNextMatch = path.match(/^\/api\/outreach\/runs\/([^/]+)\/next$/)
  if (runNextMatch && method === 'GET') {
    const runId = runNextMatch[1]
    const row = await db
      .prepare(
        `SELECT r.*, c.title AS campaign_title
         FROM outreach_runs r LEFT JOIN marketing_campaigns c ON c.id = r.campaign_id
         WHERE r.id = ? AND r.tenant_id = ?`,
      )
      .bind(runId, session.tenantId)
      .first<Record<string, any>>()
    if (!row) return err('Outreach run not found', 404)
    const run = mapRunRow(row)
    if (!canOperateRun(run, session)) return err('Forbidden', 403)

    const campaignRow = await db
      .prepare('SELECT * FROM marketing_campaigns WHERE id = ?')
      .bind(run.campaignId)
      .first<Record<string, any>>()
    if (!campaignRow) return err('Campaign Pack missing', 404)
    const campaign = mapCampaignRow(campaignRow)
    const meta = await getAgentAndTenantMeta(db, session)
    const manager = isManager(session.role)
    const agentScope = session.principalId || session.userId

    // Walk queued/launched items, live-rechecking CRM scope, restrictions, and active state
    for (let guard = 0; guard < 200; guard++) {
      const nextItem = await db
        .prepare(
          `SELECT * FROM outreach_run_items
           WHERE run_id = ? AND state IN ('launched', 'queued')
           ORDER BY CASE WHEN state = 'launched' THEN 0 ELSE 1 END, position ASC
           LIMIT 1`,
        )
        .bind(runId)
        .first<Record<string, any>>()

      if (!nextItem) {
        if (run.status === 'active') {
          await db
            .prepare("UPDATE outreach_runs SET status = 'completed', completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now') WHERE id = ?")
            .bind(runId)
            .run()
          run.status = 'completed'
        }
        const todaySentCount = await getTodaySentCount(db, session.tenantId, run.ownerUserId, run.channel)
        return ok({ run: { ...run, todaySentCount }, item: null, remaining: 0 })
      }

      // Live re-fetch of contact/card state
      let live: {
        name: string
        firstName: string
        lastName: string
        phone: string | null
        email: string | null
        address: string | null
        organization: string | null
        stage: string | null
        book: string
        blocked: string[]
        archived: boolean
        deleted: boolean
        inScope: boolean
      } | null = null

      if (nextItem.card_id) {
        const card = await db
          .prepare(
            `SELECT id, book, assigned_to, name, phone, email, address, organization, stage, blocked, archived, deleted_at
             FROM directory_cards WHERE id = ? AND tenant_id = ?`,
          )
          .bind(nextItem.card_id, session.tenantId)
          .first<Record<string, any>>()
        if (card) {
          const inScope =
            card.book === 'private'
              ? card.assigned_to === session.userId && !session.impersonatedBy && !session.isAssistant
              : manager || card.assigned_to === agentScope
          const parts = String(card.name || '').trim().split(/\s+/)
          live = {
            name: card.name || '',
            firstName: parts[0] || '',
            lastName: parts.slice(1).join(' '),
            phone: card.phone ?? null,
            email: card.email ?? null,
            address: card.address ?? null,
            organization: card.organization ?? null,
            stage: card.stage ?? null,
            book: card.book,
            blocked: parseBlockedList(card.blocked),
            archived: !!card.archived,
            deleted: !!card.deleted_at,
            inScope,
          }
        }
      } else if (nextItem.contact_id) {
        const contact = await db
          .prepare(
            `SELECT id, assigned_to, first_name, last_name, phone, email, address, status, directory_blocked, is_active
             FROM contacts WHERE id = ? AND tenant_id = ?`,
          )
          .bind(nextItem.contact_id, session.tenantId)
          .first<Record<string, any>>()
        if (contact) {
          live = {
            name: [contact.first_name, contact.last_name].filter(Boolean).join(' '),
            firstName: contact.first_name || '',
            lastName: contact.last_name || '',
            phone: contact.phone ?? null,
            email: contact.email ?? null,
            address: contact.address ?? null,
            organization: null,
            stage: contact.status ?? null,
            book: 'crm',
            blocked: parseBlockedList(contact.directory_blocked),
            archived: false,
            deleted: contact.is_active === 0,
            inScope: manager || contact.assigned_to === agentScope,
          }
        }
      }

      let liveExclusion: string | null = null
      if (!live || !live.inScope) liveExclusion = 'scope_changed'
      else if (live.deleted) liveExclusion = 'deleted'
      else if (live.archived) liveExclusion = 'archived'
      else if (live.blocked.includes(run.channel)) liveExclusion = 'restricted'
      else if (!hasUsableDestination(run.channel, live)) liveExclusion = 'missing_destination'

      if (liveExclusion) {
        await db.batch([
          db
            .prepare(
              "UPDATE outreach_run_items SET state = 'excluded', exclusion_reason = ?, updated_at = datetime('now') WHERE run_id = ? AND position = ?",
            )
            .bind(liveExclusion, runId, nextItem.position),
          db
            .prepare(
              "UPDATE outreach_runs SET eligible_count = MAX(0, eligible_count - 1), excluded_count = excluded_count + 1, updated_at = datetime('now') WHERE id = ?",
            )
            .bind(runId),
        ])
        run.eligibleCount = Math.max(0, run.eligibleCount - 1)
        run.excludedCount += 1
        continue
      }

      const template = effectiveMessageForChannel(campaign, run.channel, Number(nextItem.variant_index || 0))
      const sf = campaign.subjectFields || {}
      const ctx = {
        person: {
          id: nextItem.contact_id || nextItem.card_id,
          name: live!.name,
          firstName: live!.firstName,
          lastName: live!.lastName,
          phone: live!.phone,
          email: live!.email,
          address: live!.address,
          organization: live!.organization,
          restricted: live!.blocked,
        },
        listing: {
          id: campaign.subjectId || undefined,
          address: sf.address || campaign.subjectLabel || '',
          price: sf.price || '',
          beds: sf.beds || '',
          baths: sf.baths || '',
          neighborhood: sf.neighborhood || '',
          url: template.linkUrl,
        },
        event: {
          date: sf.eventDate || '',
          time: sf.eventTime || '',
        },
        market: {
          area: sf.reportArea || sf.neighborhood || '',
          period: sf.reportPeriod || '',
        },
        recruiting: {
          role: sf.targetRole || '',
        },
        agent: meta.agent,
        tenant: meta.tenant,
        campaign: {
          title: campaign.title,
          subject: template.subject,
          link: template.linkUrl,
        },
      }
      const renderedSubject = renderPersonalizedMessage(template.subject, ctx)
      const renderedMessage = renderPersonalizedMessage(template.body, ctx)

      const handoffChannel = run.channel === 'mail' ? null : run.channel
      const handoffLinks = handoffChannel
        ? {
            ios: channelHandoffLink(
              { phone: live!.phone, email: live!.email, restricted: live!.blocked },
              handoffChannel,
              { subject: renderedSubject, body: renderedMessage },
              'ios',
            ),
            android: channelHandoffLink(
              { phone: live!.phone, email: live!.email, restricted: live!.blocked },
              handoffChannel,
              { subject: renderedSubject, body: renderedMessage },
              'android',
            ),
            desktop: channelHandoffLink(
              { phone: live!.phone, email: live!.email, restricted: live!.blocked },
              handoffChannel,
              { subject: renderedSubject, body: renderedMessage },
              'desktop',
            ),
          }
        : { ios: '', android: '', desktop: '' }

      const [remRow, todaySentCount] = await Promise.all([
        db
          .prepare("SELECT COUNT(*) AS cnt FROM outreach_run_items WHERE run_id = ? AND state IN ('queued', 'launched')")
          .bind(runId)
          .first<{ cnt: number }>(),
        getTodaySentCount(db, session.tenantId, run.ownerUserId, run.channel),
      ])

      return ok({
        run: { ...run, todaySentCount },
        campaign,
        remaining: Number(remRow?.cnt ?? 0),
        item: {
          position: nextItem.position,
          cardId: nextItem.card_id,
          contactId: nextItem.contact_id,
          variantIndex: Number(nextItem.variant_index || 0),
          state: nextItem.state,
          launchedAt: nextItem.launched_at,
          contact: {
            name: live!.name,
            firstName: live!.firstName,
            phone: live!.phone,
            email: live!.email,
            address: live!.address,
            organization: live!.organization,
            stage: live!.stage,
            book: live!.book,
            restricted: live!.blocked,
          },
          renderedSubject,
          renderedMessage,
          linkUrl: template.linkUrl,
          handoffLinks,
          media: campaign.mediaAssets.map((m) => ({
            id: m.id,
            name: m.name,
            kind: m.kind,
            mime: m.mime,
            bytes: m.bytes,
            downloadUrl: m.url,
            publicShareUrl: m.publicShareUrl ?? null,
          })),
        },
      })
    }

    return err('Unable to advance queue; refresh and retry.', 409)
  }

  const launchMatch = path.match(/^\/api\/outreach\/runs\/([^/]+)\/items\/(\d+)\/launch$/)
  if (launchMatch && method === 'POST') {
    const [, runId, posStr] = launchMatch
    const position = Number(posStr)
    const runRow = await db
      .prepare('SELECT * FROM outreach_runs WHERE id = ? AND tenant_id = ?')
      .bind(runId, session.tenantId)
      .first<Record<string, any>>()
    if (!runRow) return err('Outreach run not found', 404)
    const run = mapRunRow(runRow)
    if (!canOperateRun(run, session)) return err('Forbidden', 403)

    const item = await db
      .prepare('SELECT state, launched_at FROM outreach_run_items WHERE run_id = ? AND position = ?')
      .bind(runId, position)
      .first<{ state: string; launched_at: string | null }>()
    if (!item) return err('Run item not found', 404)
    if (item.state === 'launched') return ok({ state: 'launched', launchedAt: item.launched_at, idempotent: true })
    if (item.state !== 'queued') return err(`Item is already ${item.state}`, 409)

    const nowIso = new Date().toISOString()
    await db.batch([
      db
        .prepare("UPDATE outreach_run_items SET state = 'launched', launched_at = ?, updated_at = datetime('now') WHERE run_id = ? AND position = ? AND state = 'queued'")
        .bind(nowIso, runId, position),
      db
        .prepare("UPDATE outreach_runs SET launched_count = launched_count + 1, updated_at = datetime('now') WHERE id = ?")
        .bind(runId),
    ])
    return ok({ state: 'launched', launchedAt: nowIso })
  }

  const completeMatch = path.match(/^\/api\/outreach\/runs\/([^/]+)\/items\/(\d+)\/complete$/)
  if (completeMatch && method === 'POST') {
    const [, runId, posStr] = completeMatch
    const position = Number(posStr)
    const runRow = await db
      .prepare(
        `SELECT r.*, c.title AS campaign_title
         FROM outreach_runs r LEFT JOIN marketing_campaigns c ON c.id = r.campaign_id
         WHERE r.id = ? AND r.tenant_id = ?`,
      )
      .bind(runId, session.tenantId)
      .first<Record<string, any>>()
    if (!runRow) return err('Outreach run not found', 404)
    const run = mapRunRow(runRow)
    if (!canOperateRun(run, session)) return err('Forbidden', 403)

    const body = await request
      .json<{ outcome?: 'sent' | 'skipped' | 'opted_out'; note?: string; followUpDate?: string; nextAction?: string; skipReason?: string }>()
      .catch(() => null)
    const outcome = body?.outcome
    if (!outcome || !['sent', 'skipped', 'opted_out'].includes(outcome)) {
      return err('Outcome must be sent, skipped, or opted_out', 400)
    }

    const item = await db
      .prepare('SELECT * FROM outreach_run_items WHERE run_id = ? AND position = ?')
      .bind(runId, position)
      .first<Record<string, any>>()
    if (!item) return err('Run item not found', 404)

    // Idempotent completion: double-click or network retry never duplicates CRM activity logs
    if (['sent', 'skipped', 'opted_out'].includes(item.state)) {
      return ok({ state: item.state, crmActivityId: item.crm_activity_id ?? null, idempotent: true })
    }
    if (item.state === 'excluded') return err('Item was excluded', 409)

    let followUpDate: string | null = null
    if (body?.followUpDate) {
      const day = String(body.followUpDate).trim().slice(0, 10)
      const parsed = new Date(day + 'T00:00:00Z')
      if (isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== day) return err('Invalid follow-up date', 400)
      followUpDate = day
    }
    const nextAction = body?.nextAction ? String(body.nextAction).trim().slice(0, 160) : null
    const note = body?.note ? String(body.note).trim().slice(0, 600) : ''
    const nowIso = new Date().toISOString()
    const stmts: D1PreparedStatement[] = []
    let crmActivityId: string | null = null

    if (outcome === 'sent') {
      crmActivityId = `orun_${runId}_${position}`
      stmts.push(
        db
          .prepare(
            `UPDATE outreach_run_items
             SET state = 'sent', confirmed_at = ?, follow_up_date = ?, crm_activity_id = ?, updated_at = datetime('now')
             WHERE run_id = ? AND position = ?`,
          )
          .bind(nowIso, followUpDate, crmActivityId, runId, position),
        db
          .prepare("UPDATE outreach_runs SET sent_count = sent_count + 1, updated_at = datetime('now') WHERE id = ?")
          .bind(runId),
      )

      const channelLabel = run.channel.toUpperCase()
      const detail = `${channelLabel} outreach confirmed · ${run.campaignTitle || 'Campaign'}${note ? ` — ${note}` : ''}`
      if (item.card_id) {
        stmts.push(
          db
            .prepare(
              'INSERT INTO directory_events (tenant_id, card_id, actor_id, action, detail) VALUES (?, ?, ?, ?, ?)',
            )
            .bind(session.tenantId, item.card_id, session.userId, `outreach_${run.channel}`, detail),
        )
        if (followUpDate) {
          stmts.push(
            db
              .prepare(
                "UPDATE directory_cards SET follow_up = ?, next_action = COALESCE(?, next_action), updated_at = datetime('now') WHERE id = ? AND tenant_id = ?",
              )
              .bind(followUpDate, nextAction, item.card_id, session.tenantId),
          )
        }
      }
      if (item.contact_id) {
        const actType = run.channel === 'email' ? 'email' : run.channel === 'call' ? 'call' : 'note'
        stmts.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO contact_activities (id, contact_id, tenant_id, user_id, type, title, body, occurred_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              crmActivityId,
              item.contact_id,
              session.tenantId,
              session.userId,
              actType,
              `${channelLabel} Outreach: ${run.campaignTitle || 'Campaign'}`.slice(0, 140),
              detail,
              nowIso,
            ),
        )
      }
    } else if (outcome === 'skipped') {
      stmts.push(
        db
          .prepare(
            "UPDATE outreach_run_items SET state = 'skipped', skip_reason = ?, updated_at = datetime('now') WHERE run_id = ? AND position = ?",
          )
          .bind(body?.skipReason ? String(body.skipReason).trim().slice(0, 200) : null, runId, position),
        db
          .prepare("UPDATE outreach_runs SET skipped_count = skipped_count + 1, updated_at = datetime('now') WHERE id = ?")
          .bind(runId),
      )
    } else if (outcome === 'opted_out') {
      crmActivityId = `optout_${runId}_${position}`
      stmts.push(
        db
          .prepare(
            "UPDATE outreach_run_items SET state = 'opted_out', confirmed_at = ?, crm_activity_id = ?, updated_at = datetime('now') WHERE run_id = ? AND position = ?",
          )
          .bind(nowIso, crmActivityId, runId, position),
        db
          .prepare("UPDATE outreach_runs SET opted_out_count = opted_out_count + 1, updated_at = datetime('now') WHERE id = ?")
          .bind(runId),
      )

      // Immediately write channel restriction to directory_cards (trigger syncs contacts.directory_blocked) and/or contacts
      if (item.card_id) {
        const cardRow = await db
          .prepare('SELECT blocked FROM directory_cards WHERE id = ? AND tenant_id = ?')
          .bind(item.card_id, session.tenantId)
          .first<{ blocked: string }>()
        const nextBlocked = [...new Set([...parseBlockedList(cardRow?.blocked), run.channel])]
        stmts.push(
          db
            .prepare("UPDATE directory_cards SET blocked = ?, revision = revision + 1, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
            .bind(JSON.stringify(nextBlocked), item.card_id, session.tenantId),
          db
            .prepare('INSERT INTO directory_events (tenant_id, card_id, actor_id, action, detail) VALUES (?, ?, ?, ?, ?)')
            .bind(session.tenantId, item.card_id, session.userId, 'opt_out', `Opted out of ${run.channel} during outreach run`),
        )
      } else if (item.contact_id) {
        const cRow = await db
          .prepare('SELECT directory_blocked FROM contacts WHERE id = ? AND tenant_id = ?')
          .bind(item.contact_id, session.tenantId)
          .first<{ directory_blocked: string }>()
        const nextBlocked = [...new Set([...parseBlockedList(cRow?.directory_blocked), run.channel])]
        stmts.push(
          db
            .prepare("UPDATE contacts SET directory_blocked = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
            .bind(JSON.stringify(nextBlocked), item.contact_id, session.tenantId),
        )
      }
      if (item.contact_id) {
        stmts.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO contact_activities (id, contact_id, tenant_id, user_id, type, title, body, occurred_at)
               VALUES (?, ?, ?, ?, 'note', ?, ?, ?)`,
            )
            .bind(
              crmActivityId,
              item.contact_id,
              session.tenantId,
              session.userId,
              `Channel Opt-Out (${run.channel.toUpperCase()})`,
              `Contact opted out of ${run.channel} during "${run.campaignTitle || 'Outreach Run'}".`,
              nowIso,
            ),
        )
      }
    }

    await db.batch(stmts)

    // Auto-complete run if no remaining queued/launched items exist
    const remaining = await db
      .prepare("SELECT COUNT(*) AS cnt FROM outreach_run_items WHERE run_id = ? AND state IN ('queued', 'launched')")
      .bind(runId)
      .first<{ cnt: number }>()
    const remCount = Number(remaining?.cnt ?? 0)
    if (remCount === 0) {
      await db
        .prepare("UPDATE outreach_runs SET status = 'completed', completed_at = COALESCE(completed_at, datetime('now')), updated_at = datetime('now') WHERE id = ?")
        .bind(runId)
        .run()
    }

    return ok({ state: outcome, crmActivityId, remaining: remCount })
  }

  const runStatusMatch = path.match(/^\/api\/outreach\/runs\/([^/]+)\/status$/)
  if (runStatusMatch && method === 'POST') {
    const runId = runStatusMatch[1]
    const runRow = await db
      .prepare('SELECT * FROM outreach_runs WHERE id = ? AND tenant_id = ?')
      .bind(runId, session.tenantId)
      .first<Record<string, any>>()
    if (!runRow) return err('Outreach run not found', 404)
    const run = mapRunRow(runRow)
    if (!canOperateRun(run, session)) return err('Forbidden', 403)

    const body = await request.json<{ status?: 'active' | 'paused' | 'cancelled' }>().catch(() => null)
    const next = body?.status
    if (!next || !['active', 'paused', 'cancelled'].includes(next)) {
      return err('Status must be active, paused, or cancelled', 400)
    }
    await db
      .prepare(
        "UPDATE outreach_runs SET status = ?, completed_at = CASE WHEN ? = 'cancelled' THEN datetime('now') ELSE completed_at END, updated_at = datetime('now') WHERE id = ?",
      )
      .bind(next, next, runId)
      .run()
    return ok({ status: next })
  }

  return err('Outreach endpoint not found', 404)
}
