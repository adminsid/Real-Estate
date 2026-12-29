import type { Env } from '../index'
import type { AuthSession } from './auth'
import {
  buildDefaultFormTitle,
  buildFormSummary,
  generateProposalSlug,
  normalizeLegacyBfiData,
  normalizeLegacyBillOfSaleData,
  normalizeLegacyProposalData,
  sanitizePublicProposal,
  type BrokerageFormStatus,
  type BrokerageFormType,
  type BrokerageFormVisibility,
  type ProposalFormData,
} from '../../src/domain/brokerage-forms'

const VALID_TYPES = new Set<BrokerageFormType>(['bfi', 'bill_of_sale', 'prequal', 'proposal'])
const VALID_STATUSES = new Set<BrokerageFormStatus>(['draft', 'final', 'published', 'archived'])
const VALID_VISIBILITIES = new Set<BrokerageFormVisibility>(['private', 'brokerage'])

const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
const ok = (data: unknown, status = 200) => json({ success: true, data }, status)
const err = (error: string, status = 400) => json({ success: false, error }, status)

function isManagerRole(role: string): boolean {
  return role === 'admin' || role === 'broker'
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback
  } catch {
    return fallback
  }
}

function normalizeFormData(formType: BrokerageFormType, rawData: unknown): Record<string, unknown> {
  const obj = rawData && typeof rawData === 'object' ? (rawData as Record<string, unknown>) : {}
  if (formType === 'bfi') return normalizeLegacyBfiData(obj) as unknown as Record<string, unknown>
  if (formType === 'bill_of_sale') {
    return normalizeLegacyBillOfSaleData(obj) as unknown as Record<string, unknown>
  }
  if (formType === 'proposal') {
    return normalizeLegacyProposalData(obj) as unknown as Record<string, unknown>
  }
  return obj
}

interface RawFormRow {
  id: string
  tenant_id: string
  form_type: BrokerageFormType
  title: string
  status: BrokerageFormStatus
  slug: string | null
  is_published: number
  linked_form_id: string | null
  linked_deal_id: string | null
  linked_contact_id: string | null
  linked_listing_id: string | null
  visibility: BrokerageFormVisibility
  data_json: string
  summary_json: string | null
  created_by: string
  updated_by: string | null
  created_at: string
  updated_at: string
  response_count?: number
}

function formatFormRow(row: RawFormRow, includeData = true) {
  const data = includeData ? normalizeFormData(row.form_type, safeParseJson(row.data_json, {})) : undefined
  const summary = safeParseJson(row.summary_json, {})
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    form_type: row.form_type,
    title: row.title,
    status: row.status,
    slug: row.slug,
    is_published: Number(row.is_published || 0),
    linked_form_id: row.linked_form_id,
    linked_deal_id: row.linked_deal_id,
    linked_contact_id: row.linked_contact_id,
    linked_listing_id: row.linked_listing_id,
    visibility: row.visibility,
    ...(includeData ? { data } : {}),
    summary,
    created_by: row.created_by,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(typeof row.response_count === 'number' ? { response_count: row.response_count } : {}),
  }
}

function canReadForm(row: RawFormRow, session: AuthSession): boolean {
  if (row.tenant_id !== session.tenantId) return false
  if (isManagerRole(session.role)) return true
  return row.created_by === session.userId || row.visibility === 'brokerage'
}

function canWriteForm(row: RawFormRow, session: AuthSession): boolean {
  if (row.tenant_id !== session.tenantId) return false
  if (isManagerRole(session.role)) return true
  return row.created_by === session.userId
}

function sanitizeSlugInput(slug: string): string {
  return slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 64)
}

async function ensureUniqueSlug(db: D1Database, desired: string, excludeId?: string): Promise<string> {
  const clean = sanitizeSlugInput(desired) || generateProposalSlug('proposal')
  const existing = await db
    .prepare('SELECT id FROM brokerage_forms WHERE slug = ?')
    .bind(clean)
    .first<{ id: string }>()
  if (!existing || existing.id === excludeId) return clean
  return `${clean.slice(0, 56)}-${Math.random().toString(36).slice(2, 6)}`
}

// ── Authenticated Workspace Endpoints (/api/forms/*) ────────────────────────

export async function handleBrokerageForms(
  request: Request,
  env: Env,
  path: string,
  url: URL,
  session: AuthSession,
): Promise<Response> {
  const method = request.method
  const manager = isManagerRole(session.role)

  // GET /api/forms — list vault forms
  if (path === '/api/forms' && method === 'GET') {
    const typeFilter = url.searchParams.get('type') || ''
    const statusFilter = url.searchParams.get('status') || ''
    const query = (url.searchParams.get('q') || '').trim().toLowerCase()

    const where: string[] = ['f.tenant_id = ?']
    const args: unknown[] = [session.tenantId]

    if (!manager) {
      where.push("(f.created_by = ? OR f.visibility = 'brokerage')")
      args.push(session.userId)
    }
    if (typeFilter && VALID_TYPES.has(typeFilter as BrokerageFormType)) {
      where.push('f.form_type = ?')
      args.push(typeFilter)
    }
    if (statusFilter && VALID_STATUSES.has(statusFilter as BrokerageFormStatus)) {
      where.push('f.status = ?')
      args.push(statusFilter)
    }
    if (query) {
      where.push('(LOWER(f.title) LIKE ? OR LOWER(COALESCE(f.summary_json, \'\')) LIKE ? OR LOWER(COALESCE(f.slug, \'\')) LIKE ?)')
      const like = `%${query}%`
      args.push(like, like, like)
    }

    const { results } = await env.DB.prepare(
      `SELECT f.*,
              (SELECT COUNT(*) FROM proposal_responses r WHERE r.form_id = f.id) AS response_count
       FROM brokerage_forms f
       WHERE ${where.join(' AND ')}
       ORDER BY f.updated_at DESC
       LIMIT 200`,
    )
      .bind(...args)
      .all<RawFormRow>()

    const countsRow = await env.DB.prepare(
      `SELECT form_type, COUNT(*) AS cnt
       FROM brokerage_forms
       WHERE tenant_id = ? ${!manager ? "AND (created_by = ? OR visibility = 'brokerage')" : ''}
       GROUP BY form_type`,
    )
      .bind(...(!manager ? [session.tenantId, session.userId] : [session.tenantId]))
      .all<{ form_type: BrokerageFormType; cnt: number }>()

    const counts: Record<BrokerageFormType, number> = {
      bfi: 0,
      bill_of_sale: 0,
      prequal: 0,
      proposal: 0,
    }
    for (const r of countsRow.results || []) {
      if (r.form_type in counts) counts[r.form_type] = Number(r.cnt || 0)
    }

    return ok({
      forms: (results || []).map((row) => formatFormRow(row, false)),
      counts,
    })
  }

  // POST /api/forms — create a new form
  if (path === '/api/forms' && method === 'POST') {
    const body = await request.json<{
      form_type?: BrokerageFormType
      title?: string
      status?: BrokerageFormStatus
      slug?: string
      is_published?: boolean
      linked_form_id?: string | null
      linked_deal_id?: string | null
      linked_contact_id?: string | null
      linked_listing_id?: string | null
      visibility?: BrokerageFormVisibility
      data?: Record<string, unknown>
    }>()

    const formType = body.form_type
    if (!formType || !VALID_TYPES.has(formType)) {
      return err('Invalid form_type. Expected bfi, bill_of_sale, prequal, or proposal.', 400)
    }

    const normalizedData = normalizeFormData(formType, body.data || {})
    const title = (body.title || '').trim() || buildDefaultFormTitle(formType, normalizedData)
    const isPublished = formType === 'proposal' && Boolean(body.is_published) ? 1 : 0
    let status: BrokerageFormStatus =
      body.status && VALID_STATUSES.has(body.status) ? body.status : isPublished ? 'published' : 'draft'
    if (isPublished && status === 'draft') status = 'published'

    const defaultVisibility: BrokerageFormVisibility = formType === 'bfi' ? 'private' : 'brokerage'
    const visibility: BrokerageFormVisibility =
      body.visibility && VALID_VISIBILITIES.has(body.visibility) ? body.visibility : defaultVisibility

    let slug: string | null = null
    if (formType === 'proposal') {
      const prop = normalizedData as unknown as ProposalFormData
      slug = await ensureUniqueSlug(env.DB, body.slug || generateProposalSlug(prop.buildingName || title))
    }

    const id = `frm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
    const summary = buildFormSummary(formType, normalizedData)
    const now = new Date().toISOString()

    await env.DB.prepare(
      `INSERT INTO brokerage_forms (
        id, tenant_id, form_type, title, status, slug, is_published,
        linked_form_id, linked_deal_id, linked_contact_id, linked_listing_id,
        visibility, data_json, summary_json, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        session.tenantId,
        formType,
        title,
        status,
        slug,
        isPublished,
        body.linked_form_id || null,
        body.linked_deal_id || null,
        body.linked_contact_id || null,
        body.linked_listing_id || null,
        visibility,
        JSON.stringify(normalizedData),
        JSON.stringify(summary),
        session.userId,
        session.userId,
        now,
        now,
      )
      .run()

    const created = await env.DB.prepare('SELECT * FROM brokerage_forms WHERE id = ?')
      .bind(id)
      .first<RawFormRow>()

    return ok({ form: created ? formatFormRow(created, true) : null }, 201)
  }

  // POST /api/forms/:id/duplicate
  const dupMatch = path.match(/^\/api\/forms\/([^/]+)\/duplicate$/)
  if (dupMatch && method === 'POST') {
    const sourceId = dupMatch[1]
    const source = await env.DB.prepare('SELECT * FROM brokerage_forms WHERE id = ? AND tenant_id = ?')
      .bind(sourceId, session.tenantId)
      .first<RawFormRow>()
    if (!source || !canReadForm(source, session)) {
      return err('Form not found', 404)
    }

    const newId = `frm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
    const newTitle = `${source.title} (Copy)`
    const newSlug =
      source.form_type === 'proposal'
        ? await ensureUniqueSlug(env.DB, generateProposalSlug(source.title))
        : null
    const now = new Date().toISOString()

    await env.DB.prepare(
      `INSERT INTO brokerage_forms (
        id, tenant_id, form_type, title, status, slug, is_published,
        linked_form_id, linked_deal_id, linked_contact_id, linked_listing_id,
        visibility, data_json, summary_json, created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'draft', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        newId,
        session.tenantId,
        source.form_type,
        newTitle,
        newSlug,
        source.linked_form_id,
        source.linked_deal_id,
        source.linked_contact_id,
        source.linked_listing_id,
        source.visibility,
        source.data_json,
        source.summary_json,
        session.userId,
        session.userId,
        now,
        now,
      )
      .run()

    const created = await env.DB.prepare('SELECT * FROM brokerage_forms WHERE id = ?')
      .bind(newId)
      .first<RawFormRow>()
    return ok({ form: created ? formatFormRow(created, true) : null }, 201)
  }

  // Single form routes: GET / PUT / DELETE /api/forms/:id
  const idMatch = path.match(/^\/api\/forms\/([^/]+)$/)
  if (!idMatch) return err('Forms endpoint not found', 404)
  const formId = idMatch[1]

  const existing = await env.DB.prepare(
    'SELECT * FROM brokerage_forms WHERE id = ? AND tenant_id = ?',
  )
    .bind(formId, session.tenantId)
    .first<RawFormRow>()

  if (!existing) return err('Form not found', 404)

  if (method === 'GET') {
    if (!canReadForm(existing, session)) return err('Access denied', 403)
    const formatted = formatFormRow(existing, true)
    if (existing.form_type === 'proposal') {
      const { results: responses } = await env.DB.prepare(
        'SELECT * FROM proposal_responses WHERE form_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 50',
      )
        .bind(existing.id, session.tenantId)
        .all()
      return ok({ form: { ...formatted, responses: responses || [] } })
    }
    return ok({ form: formatted })
  }

  if (method === 'PUT') {
    if (!canWriteForm(existing, session)) {
      return err('Only the creator or brokerage leadership can edit this form', 403)
    }

    const body = await request.json<{
      title?: string
      status?: BrokerageFormStatus
      slug?: string
      is_published?: boolean
      linked_form_id?: string | null
      linked_deal_id?: string | null
      linked_contact_id?: string | null
      linked_listing_id?: string | null
      visibility?: BrokerageFormVisibility
      data?: Record<string, unknown>
    }>()

    const currentData = safeParseJson<Record<string, unknown>>(existing.data_json, {})
    const normalizedData = body.data
      ? normalizeFormData(existing.form_type, body.data)
      : normalizeFormData(existing.form_type, currentData)

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : existing.title || buildDefaultFormTitle(existing.form_type, normalizedData)

    const isPublished =
      existing.form_type === 'proposal' && typeof body.is_published === 'boolean'
        ? body.is_published
          ? 1
          : 0
        : existing.is_published

    let status: BrokerageFormStatus =
      body.status && VALID_STATUSES.has(body.status) ? body.status : existing.status
    if (existing.form_type === 'proposal') {
      if (isPublished === 1 && status === 'draft') status = 'published'
      if (isPublished === 0 && status === 'published') status = 'draft'
    }

    const visibility: BrokerageFormVisibility =
      body.visibility && VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : existing.visibility

    let slug = existing.slug
    if (existing.form_type === 'proposal') {
      if (typeof body.slug === 'string' && body.slug.trim()) {
        slug = await ensureUniqueSlug(env.DB, body.slug, existing.id)
      } else if (!slug) {
        const prop = normalizedData as unknown as ProposalFormData
        slug = await ensureUniqueSlug(env.DB, generateProposalSlug(prop.buildingName || title), existing.id)
      }
    }

    const summary = buildFormSummary(existing.form_type, normalizedData)
    const now = new Date().toISOString()

    await env.DB.prepare(
      `UPDATE brokerage_forms
       SET title = ?, status = ?, slug = ?, is_published = ?,
           linked_form_id = ?, linked_deal_id = ?, linked_contact_id = ?, linked_listing_id = ?,
           visibility = ?, data_json = ?, summary_json = ?, updated_by = ?, updated_at = ?
       WHERE id = ? AND tenant_id = ?`,
    )
      .bind(
        title,
        status,
        slug,
        isPublished,
        body.linked_form_id !== undefined ? body.linked_form_id : existing.linked_form_id,
        body.linked_deal_id !== undefined ? body.linked_deal_id : existing.linked_deal_id,
        body.linked_contact_id !== undefined ? body.linked_contact_id : existing.linked_contact_id,
        body.linked_listing_id !== undefined ? body.linked_listing_id : existing.linked_listing_id,
        visibility,
        JSON.stringify(normalizedData),
        JSON.stringify(summary),
        session.userId,
        now,
        existing.id,
        session.tenantId,
      )
      .run()

    const updated = await env.DB.prepare('SELECT * FROM brokerage_forms WHERE id = ?')
      .bind(existing.id)
      .first<RawFormRow>()

    if (updated?.form_type === 'proposal') {
      const { results: responses } = await env.DB.prepare(
        'SELECT * FROM proposal_responses WHERE form_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 50',
      )
        .bind(updated.id, session.tenantId)
        .all()
      return ok({ form: { ...formatFormRow(updated, true), responses: responses || [] } })
    }

    return ok({ form: updated ? formatFormRow(updated, true) : null })
  }

  if (method === 'DELETE') {
    if (!canWriteForm(existing, session)) {
      return err('Only the creator or brokerage leadership can delete this form', 403)
    }
    await env.DB.prepare('DELETE FROM brokerage_forms WHERE id = ? AND tenant_id = ?')
      .bind(existing.id, session.tenantId)
      .run()
    return ok({ deleted: true, id: existing.id })
  }

  return err('Method not allowed', 405)
}

// ── Public Published Proposal Endpoints (/api/public/proposals/:slug) ───────

export async function handlePublicProposal(
  request: Request,
  env: Env,
  path: string,
  tenantId: string,
): Promise<Response> {
  const method = request.method

  // GET /api/public/proposals/:slug
  const getMatch = path.match(/^\/api\/public\/proposals\/([^/]+)$/)
  if (getMatch && method === 'GET') {
    const slug = decodeURIComponent(getMatch[1])
    const row = await env.DB.prepare(
      `SELECT * FROM brokerage_forms
       WHERE slug = ? AND tenant_id = ? AND form_type = 'proposal' AND is_published = 1`,
    )
      .bind(slug, tenantId)
      .first<RawFormRow>()

    if (!row) return err('Proposal not found or not currently published', 404)

    const normalized = normalizeLegacyProposalData(safeParseJson(row.data_json, {}))
    const sanitized = sanitizePublicProposal(row.id, row.slug || slug, row.title, normalized, row.updated_at)
    return ok({ proposal: sanitized })
  }

  // POST /api/public/proposals/:slug/respond
  const respondMatch = path.match(/^\/api\/public\/proposals\/([^/]+)\/respond$/)
  if (respondMatch && method === 'POST') {
    const slug = decodeURIComponent(respondMatch[1])
    const row = await env.DB.prepare(
      `SELECT * FROM brokerage_forms
       WHERE slug = ? AND tenant_id = ? AND form_type = 'proposal' AND is_published = 1`,
    )
      .bind(slug, tenantId)
      .first<RawFormRow>()

    if (!row) return err('Proposal not found or not currently published', 404)

    const body = await request.json<{
      selectedTier?: string
      feeStructure?: string
      clientName?: string
      clientEmail?: string
      clientPhone?: string
      message?: string
    }>()

    const selectedTier = (body.selectedTier || '').trim().slice(0, 100)
    const feeStructure = (body.feeStructure || '').trim().slice(0, 120)
    const clientName = (body.clientName || '').trim().slice(0, 160)
    const clientEmail = (body.clientEmail || '').trim().slice(0, 200)
    const clientPhone = (body.clientPhone || '').trim().slice(0, 40)
    const message = (body.message || '').trim().slice(0, 4000)

    if (!selectedTier || !clientName || !clientEmail || !message) {
      return err('Tier, name, email, and message are required', 400)
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
      return err('Please enter a valid email address', 400)
    }

    const responseId = `prsp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
    const now = new Date().toISOString()

    await env.DB.prepare(
      `INSERT INTO proposal_responses (
        id, tenant_id, form_id, slug, selected_tier, fee_structure,
        client_name, client_email, client_phone, message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        responseId,
        tenantId,
        row.id,
        slug,
        selectedTier,
        feeStructure || null,
        clientName,
        clientEmail,
        clientPhone || null,
        message,
        now,
      )
      .run()

    try {
      await env.DB.prepare('INSERT INTO notifications (id, tenant_id, message) VALUES (?, ?, ?)')
        .bind(
          crypto.randomUUID(),
          tenantId,
          `Proposal confirmation received: ${clientName} selected "${selectedTier}" for ${row.title}`,
        )
        .run()
    } catch {
      // Notification failure should never block saving the client's confirmation
    }

    return ok(
      {
        id: responseId,
        message: 'Thank you! Your tier selection has been received by the Prime America team.',
      },
      201,
    )
  }

  return err('Not found', 404)
}
