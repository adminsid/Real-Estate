/**
 * RE CRM Worker (re-crm)
 *
 * This worker is a private service — it is ONLY accessible via a Service Binding
 * from the re-workspace gateway. It is never publicly exposed.
 *
 * Auth context is injected by the gateway via trusted headers:
 *   X-User-Id      — verified user ID
 *   X-Tenant-Id    — verified tenant ID
 *   X-User-Role    — verified user role
 *
 * All queries are automatically scoped to tenant_id.
 */

import type { D1Database } from '@cloudflare/workers-types'
import { directory } from './directory'
import { crmOrganization, contactTagFilter, contactSearchFilter, parseTagNames, storedTagNames, sameTagSet, archivedTagAddition, activeTagGuard } from './tags'
import { listingInquiryLinks } from './listing-inquiry-links'
import { contactViewFilter, contactActionFilter, contactDate, HAS_DEAL } from './contact-views'
import { normalizeLifecycleStage, normalizeQualificationStatus } from './domain'
import { creationId, dealDuplicateFilter, dealDuplicates, duplicateResponse, validCreationRequestId } from '../../worker/lib/duplicate-records'
import { MAX_LEGAL_NAME_LENGTH, parseLegalName } from '../../src/domain/contact-name'

export interface Env {
  DB: D1Database
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function json<T>(data: T, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function ok<T>(data: T): Response { return json({ success: true, data }, 200) }
function err(message: string, status = 400): Response { return json({ success: false, error: message }, status) }

function newId(): string { return crypto.randomUUID() }

function normalizeEmail(value: unknown): string | null {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return email || null
}

function normalizePhone(value: unknown): string | null {
  const phone = typeof value === 'string' ? value.replace(/\D/g, '') : ''
  return phone || null
}

// ── Auth context from gateway headers ────────────────────────────────────────

interface Ctx {
  userId: string
  tenantId: string
  role: string
  // Assistant delegation context
  isAssistant: boolean
  principalId: string | null
  assignmentId: string | null
  canAccessTransactions: boolean
  canAccessContacts: boolean
}

function getCtx(request: Request): Ctx | null {
  const userId   = request.headers.get('X-User-Id')
  const tenantId = request.headers.get('X-Tenant-Id')
  const role     = request.headers.get('X-User-Role')
  if (!userId || !tenantId || !role) return null

  const isAssistant = role === 'assistant'
  const principalId = isAssistant ? request.headers.get('X-Internal-Principal-Id') : null
  const assignmentId = isAssistant ? request.headers.get('X-Internal-Assignment-Id') : null
  const canAccessTransactions = isAssistant ? request.headers.get('X-Internal-Can-Transactions') === '1' : true
  const canAccessContacts = isAssistant ? request.headers.get('X-Internal-Can-Contacts') === '1' : true

  if (isAssistant) {
    if (!principalId || !assignmentId) return null
  }

  return { userId, tenantId, role, isAssistant, principalId, assignmentId, canAccessTransactions, canAccessContacts }
}

// ── Contact row type ──────────────────────────────────────────────────────────

interface ContactRow {
  id: string; tenant_id: string; assigned_to: string | null
  first_name: string; last_name: string; email: string | null; phone: string | null
  legal_name: string | null
  directory_blocked?: string
  type: string; status: string; source: string | null; notes: string | null
  tags: string | null; address: string | null; is_active: number
  source_listing_id?: string | null; is_archived?: number; lifecycle_stage?: string | null
  qualification_status?: string | null
  timeline?: string | null; budget_min?: number | null; budget_max?: number | null
  financing_readiness?: string | null; move_date?: string | null; seller_motivation?: string | null
  representation_status?: string | null; urgency?: string | null; preferred_contact_method?: string | null
  language?: string | null; lead_stage?: string | null
  next_action?: string | null
  next_follow_up_date?: string | null
  created_at: string; updated_at: string
}

interface UserRow {
  id: string
  name: string
  email: string
  role: string
  is_active: number
}

interface MailingListRow {
  id: string
  tenant_id: string
  name: string
  description: string | null
  channel: string
  is_active: number
  created_by: string
  created_at: string
  updated_at: string
}

function formatContact(row: ContactRow) {
  return {
    ...row,
    tags: storedTagNames(row.tags),
    restricted: storedTagNames(row.directory_blocked || null),
  }
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const s = (/^\s*[=+@-]/.test(String(value)) ? "'" : '') + String(value)
  if (s.includes('\r') || s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

function toCsv(rows: Array<Record<string, unknown>>, headers: string[]): string {
  const head = headers.join(',')
  const body = rows.map((r) => headers.map((h) => csvCell(r[h])).join(',')).join('\n')
  return `${head}\n${body}`
}

type SourcedContactInput = {
  sourceType: 'listing_inquiry' | 'open_house_attendance'
  sourceId: string
  listingId: string | null
  listingAddress?: string | null
  openHouseEventId?: string | null
  assignedTo: string
  firstName: string
  lastName: string
  email?: string | null
  phone?: string | null
  address?: string | null
  notes?: string | null
  consentStatus: 'property_contact_only' | 'property_and_marketing'
  consentCapturedAt: string
  occurredAt?: string
  metadata?: Record<string, unknown>
}

async function upsertSourcedContact(env: Env, tenantId: string, input: SourcedContactInput) {
  const priorSource = await env.DB.prepare(
    'SELECT contact_id FROM contact_source_links WHERE tenant_id = ? AND source_type = ? AND source_id = ?'
  ).bind(tenantId, input.sourceType, input.sourceId).first<{ contact_id: string }>()
  if (priorSource?.contact_id) return { contactId: priorSource.contact_id, created: false, sourceCreated: false }

  const email = normalizeEmail(input.email)
  const phone = normalizePhone(input.phone)
  let existing: { id: string; assigned_to?: string | null } | null = null
  if (email) {
    existing = await env.DB.prepare(
      'SELECT id, assigned_to FROM contacts WHERE tenant_id = ? AND is_active = 1 AND lower(trim(email)) = ? LIMIT 1'
    ).bind(tenantId, email).first<{ id: string }>()
  }
  if (!existing && phone) {
    existing = await env.DB.prepare(
      `SELECT id, assigned_to FROM contacts WHERE tenant_id = ? AND is_active = 1 AND normalized_phone = ? LIMIT 1`
    ).bind(tenantId, phone).first<{ id: string }>()
  }

  if (existing?.assigned_to && existing.assigned_to !== input.assignedTo) return { conflict: true as const, contactId: existing.id }
  const contactId = existing?.id || `con_${newId().replace(/-/g, '').slice(0, 12)}`
  const statements: D1PreparedStatement[] = []
  if (existing) {
    statements.push(env.DB.prepare(
      `UPDATE contacts SET
         assigned_to = COALESCE(assigned_to, ?),
         email = COALESCE(email, ?), phone = COALESCE(phone, ?), address = COALESCE(address, ?),
         source = COALESCE(source, ?), source_listing_id = COALESCE(source_listing_id, ?),
         lifecycle_stage = CASE WHEN lifecycle_stage = 'lead' THEN 'inquiry' ELSE lifecycle_stage END,
         is_archived = 0, updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    ).bind(
      input.assignedTo, email, input.phone || null, input.address || null,
      input.sourceType, input.listingId, contactId, tenantId
    ))
  } else {
    statements.push(env.DB.prepare(
      `INSERT INTO contacts
       (id, tenant_id, assigned_to, first_name, last_name, email, phone, type, status, source, notes, address,
        source_listing_id, lifecycle_stage, qualification_status, is_archived)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'buyer', 'prospect', ?, ?, ?, ?, 'inquiry', 'unqualified', 0)`
    ).bind(
      contactId, tenantId, input.assignedTo, input.firstName.trim(), input.lastName.trim(),
      email, input.phone || null, input.sourceType, input.notes || null, input.address || null, input.listingId
    ))
  }

  const sourceLinkId = `src_${newId().replace(/-/g, '').slice(0, 12)}`
  statements.push(env.DB.prepare(
    `INSERT INTO contact_source_links
     (id, tenant_id, contact_id, source_type, source_id, listing_id, open_house_event_id,
      consent_status, consent_captured_at, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
  ).bind(
    sourceLinkId, tenantId, contactId, input.sourceType, input.sourceId, input.listingId,
    input.openHouseEventId || null, input.consentStatus, input.consentCapturedAt,
    input.metadata ? JSON.stringify(input.metadata) : null
  ))

  if (input.listingId && input.listingAddress?.trim()) {
    statements.push(env.DB.prepare(`INSERT INTO listing_inquiries(id,tenant_id,contact_id,listing_id,listing_address)
      VALUES(?,?,?,?,?) ON CONFLICT(tenant_id,contact_id,listing_id) DO UPDATE SET
        listing_address=COALESCE(NULLIF(listing_inquiries.listing_address,''),excluded.listing_address)`)
      .bind(`inq_${tenantId}_${contactId}_${input.listingId}`,tenantId,contactId,input.listingId,input.listingAddress.trim()))
  }

  const activityId = `act_${tenantId}_${input.sourceType}_${input.sourceId}`
  statements.push(env.DB.prepare(
    `INSERT OR IGNORE INTO contact_activities
     (id, contact_id, tenant_id, user_id, type, title, body, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    activityId, contactId, tenantId, input.assignedTo,
    input.sourceType === 'open_house_attendance' ? 'open_house' : 'inquiry',
    input.sourceType === 'open_house_attendance' ? 'Open House Attendance' : input.listingAddress ? `Listing Inquiry — ${input.listingAddress}` : 'Listing Inquiry',
    input.notes || null,
    input.occurredAt || input.consentCapturedAt
  ))

  try {
    await env.DB.batch(statements)
  } catch (error) {
    // A concurrent copy of this command may have won the unique source key.
    const prior = await env.DB.prepare('SELECT contact_id FROM contact_source_links WHERE tenant_id = ? AND source_type = ? AND source_id = ?')
      .bind(tenantId, input.sourceType, input.sourceId).first<{ contact_id: string }>()
    if (prior) return { contactId: prior.contact_id, created: false, sourceCreated: false }
    throw error
  }
  return { contactId, created: !existing, sourceCreated: true }
}

// ════════════════════════════════════════════════════════════════════════════
// MAIN HANDLER
// ════════════════════════════════════════════════════════════════════════════

function assignmentWrites(db: Env['DB'], ctx: Ctx, contact: {id:string;assigned_to:string|null}, oldRole: string|undefined, next:{id:string;role:string}) {
  const from = ['broker','admin'].includes(oldRole || ''), to = ['broker','admin'].includes(next.role)
  const detail = JSON.stringify({
    previous_assignee: contact.assigned_to, previous_assignee_role: oldRole || null,
    new_assignee: next.id, new_assignee_role: next.role, reassigned_by:ctx.userId, reassigned_by_role:ctx.role,
    direction: from && to ? 'admin_broker_to_admin_broker' : from ? 'from_admin_broker' : to ? 'to_admin_broker' : 'agent_to_agent'
  })
  return [
    db.prepare(`INSERT INTO directory_events (card_id, tenant_id, actor_id, action, detail)
      VALUES ((SELECT id FROM contacts WHERE id=? AND tenant_id=? AND assigned_to IS ? AND is_active=1),?,?,'Reassigned',?)`)
      .bind(contact.id,ctx.tenantId,contact.assigned_to,ctx.tenantId,ctx.userId,detail),
    db.prepare("UPDATE contacts SET assigned_to=?, updated_at=datetime('now') WHERE id=? AND tenant_id=?")
      .bind(next.id,contact.id,ctx.tenantId)
  ]
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const ctx = getCtx(request)
    if (!ctx) {
      return err('Missing auth context — this worker must be called via Service Binding', 401)
    }

    const url  = new URL(request.url)
    const path = url.pathname
    const method = request.method

    // Assistant scope check
    if (ctx.isAssistant && !ctx.canAccessContacts) {
      return err('Forbidden: assistant has no contacts scope', 403)
    }

    if (path === '/api/contacts/directory' || path.startsWith('/api/contacts/directory/')) {
      return directory(request, env.DB, ctx)
    }
    const organization = await crmOrganization(request, env.DB, ctx)
    if (organization) return organization

    // For assistant, use principalId for data ownership
    const effectiveUserId = ctx.isAssistant ? ctx.principalId : ctx.userId

    if (path === '/api/contacts/upsert-inquiry' && method === 'POST') {
      const body = await request.json<Omit<SourcedContactInput, 'sourceType'>>()
      if (!body.sourceId || !body.listingId || !body.assignedTo || !body.firstName || !body.lastName || !body.consentCapturedAt) {
        return err('Inquiry source, listing, agent, name, and consent timestamp are required', 400)
      }
      if (ctx.role !== 'system' || ctx.userId !== body.assignedTo) return err('Forbidden inquiry assignment', 403)
      const assignee = await env.DB.prepare('SELECT id FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(body.assignedTo, ctx.tenantId).first()
      if (!assignee) return err('Inquiry assignment requires an active tenant member', 403)
      const result = await upsertSourcedContact(env, ctx.tenantId, { ...body, sourceType: 'listing_inquiry' })
      if ('conflict' in result) return Response.json({success:false,error:'Contact ownership needs broker review',contactId:result.contactId},{status:409})
      return ok(result)
    }

    if (path === '/api/contacts/upsert-open-house-attendance' && method === 'POST') {
      const body = await request.json<Omit<SourcedContactInput, 'sourceType'>>()
      if (!body.sourceId || !body.openHouseEventId || !body.assignedTo || !body.firstName || !body.lastName || !body.consentCapturedAt) {
        return err('Attendance source, event, agent, name, and consent timestamp are required', 400)
      }
      if (ctx.role !== 'system' || ctx.userId !== body.assignedTo) return err('Forbidden attendance assignment', 403)
      const assignee = await env.DB.prepare('SELECT id FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(body.assignedTo, ctx.tenantId).first()
      if (!assignee) return err('Attendance assignment requires an active tenant member', 403)
      const result = await upsertSourcedContact(env, ctx.tenantId, { ...body, listingId: body.listingId || null, sourceType: 'open_house_attendance' })
      if ('conflict' in result) return err('Contact ownership needs broker review', 409)
      return ok(result)
    }

    // ── List contacts ─────────────────────────────────────────────────────
    // GET /api/contacts
    if (path === '/api/contacts' && method === 'GET') {
      const page   = Math.max(1, parseInt(url.searchParams.get('page')  ?? '1'))
      const limit  = Math.min(100, parseInt(url.searchParams.get('limit') ?? '50'))
      const offset = (page - 1) * limit
      const search = url.searchParams.get('q') ?? ''
      const type   = url.searchParams.get('type') ?? ''
      const status = url.searchParams.get('status') ?? ''
      const leadStage = url.searchParams.get('lead_stage') ?? ''
      const assignedTo = url.searchParams.get('assigned_to') ?? ''
      const lifecycle = url.searchParams.get('lifecycle_stage') ?? ''
      const listingId = url.searchParams.get('listing_id') ?? ''
      const isArchived = url.searchParams.get('is_archived') === '1' ? 1 : 0
      const budgetBracket = url.searchParams.get('budget_bracket') ?? ''

      const tagFilter = contactTagFilter(Object.fromEntries(url.searchParams))
      if (!tagFilter) return err('Invalid tag filter', 400)

      // Composable field-completeness & restriction filters
      const fieldClauses: string[] = []
      const triParam = (name: string): '' | 'yes' | 'no' | null => {
        const v = url.searchParams.get(name) ?? ''
        return v === '' || v === 'yes' || v === 'no' ? v : null
      }
      const hasPhone = triParam('has_phone')
      const hasEmail = triParam('has_email')
      const hasFullName = triParam('has_full_name')
      const hasAddress = triParam('has_address')
      const hasSource = triParam('has_source')
      const restricted = url.searchParams.get('restricted') ?? ''
      if (
        hasPhone === null ||
        hasEmail === null ||
        hasFullName === null ||
        hasAddress === null ||
        hasSource === null ||
        !['', 'any', 'none', 'call', 'sms', 'email', 'mail'].includes(restricted)
      ) {
        return err('Invalid contact field filter', 400)
      }
      if (hasPhone === 'yes') fieldClauses.push("trim(coalesce(phone,''))>''")
      else if (hasPhone === 'no') fieldClauses.push("trim(coalesce(phone,''))=''")
      if (hasEmail === 'yes') fieldClauses.push("trim(coalesce(email,''))>''")
      else if (hasEmail === 'no') fieldClauses.push("trim(coalesce(email,''))=''")
      if (hasFullName === 'yes')
        fieldClauses.push("trim(coalesce(first_name,''))>'' AND trim(coalesce(last_name,''))>''")
      else if (hasFullName === 'no')
        fieldClauses.push("(trim(coalesce(first_name,''))='' OR trim(coalesce(last_name,''))='')")
      if (hasAddress === 'yes') fieldClauses.push("trim(coalesce(address,''))>''")
      else if (hasAddress === 'no') fieldClauses.push("trim(coalesce(address,''))=''")
      if (hasSource === 'yes') fieldClauses.push("trim(coalesce(source,''))>''")
      else if (hasSource === 'no') fieldClauses.push("trim(coalesce(source,''))=''")
      if (restricted === 'any') fieldClauses.push("trim(coalesce(directory_blocked,'[]')) NOT IN ('','[]')")
      else if (restricted === 'none') fieldClauses.push("trim(coalesce(directory_blocked,'[]')) IN ('','[]')")
      else if (restricted) fieldClauses.push(`coalesce(directory_blocked,'[]') LIKE '%"${restricted}"%'`)
      const fieldFilterSql = fieldClauses.length ? ` AND ${fieldClauses.join(' AND ')}` : ''

      const compact = url.searchParams.get('compact') === '1'
      const columns = compact
        ? `id, tenant_id, assigned_to, first_name, last_name, email, phone, directory_blocked, type, status, source, lifecycle_stage, qualification_status, is_archived, next_follow_up_date, next_action, created_at, updated_at, NULL AS notes, ${url.searchParams.get('include_tags') === '1' ? 'tags' : 'NULL AS tags'}, NULL AS address`
        : 'contacts.*'
      const lastContact = compact ? '' : ", (SELECT MAX(a.occurred_at) FROM contact_activities a WHERE a.contact_id = contacts.id AND a.tenant_id = contacts.tenant_id AND a.type IN ('call','email','sms','meeting')) AS last_contacted_at"
      let query = `SELECT ${columns}, ${HAS_DEAL} AS has_linked_deal ${lastContact}
        FROM contacts WHERE tenant_id = ? AND is_active = 1`
      const params: (string | number)[] = [ctx.tenantId]

      // Filter by archive status
      query += ' AND (is_archived = ? OR (is_archived IS NULL AND ? = 0))'
      params.push(isArchived, isArchived)
      query += ` AND (${tagFilter.sql})`
      params.push(...tagFilter.args)
      query += fieldFilterSql

      query += ` AND (${contactViewFilter(lifecycle)})`
      const actionFilter = contactActionFilter(url.searchParams.get('action') || (lifecycle === 'today' ? 'due' : ''), contactDate(url.searchParams.get('client_date')))
      query += ` AND (${actionFilter.sql})`
      params.push(...actionFilter.args)

      if (listingId) {
        query += ' AND source_listing_id = ?'
        params.push(listingId)
      }

      if (budgetBracket) {
        if (budgetBracket === 'under_500k') {
          query += ' AND budget_max <= 500000'
        } else if (budgetBracket === '500k_1m') {
          query += ' AND budget_max > 500000 AND budget_max <= 1000000'
        } else if (budgetBracket === '1m_2m') {
          query += ' AND budget_max > 1000000 AND budget_max <= 2000000'
        } else if (budgetBracket === '2m_plus') {
          query += ' AND budget_max > 2000000'
        }
      }

      if (search) { const filter = contactSearchFilter(search); query += ` AND ${filter.sql}`; params.push(...filter.args) }
      if (type)   { query += ' AND type = ?'; params.push(type) }
      if (status) { query += ' AND status = ?'; params.push(status) }
      if (leadStage) {
        if (leadStage === 'overdue') {
          query += " AND (next_follow_up_date IS NOT NULL AND date(next_follow_up_date) < date('now'))"
        } else if (leadStage === 'needs_follow_up') {
          query += " AND (next_follow_up_date IS NOT NULL AND date(next_follow_up_date) = date('now'))"
        } else {
          query += ' AND lead_stage = ?'
          params.push(leadStage)
        }
      }
      // Assistant: filter to principal's contacts only
      if (ctx.isAssistant) {
        query += ' AND assigned_to = ?'
        params.push(ctx.principalId!)
      } else if (!['admin','broker'].includes(ctx.role) || assignedTo) {
        if (assignedTo === 'unassigned' && ['admin', 'broker'].includes(ctx.role)) {
          query += " AND (assigned_to IS NULL OR assigned_to = '')"
        } else if (assignedTo === 'admin_assigned' && ['admin', 'broker'].includes(ctx.role)) {
          query += ` AND assigned_to IN (SELECT id FROM users WHERE tenant_id = ? AND role IN ('admin', 'broker') AND is_active = 1)`
          params.push(ctx.tenantId)
        } else {
          query += ' AND assigned_to = ?'
          params.push(['admin','broker'].includes(ctx.role) ? assignedTo || ctx.userId : ctx.userId)
        }
      }

      query += lifecycle === 'today' || ['due','overdue','today'].includes(url.searchParams.get('action') || '')
        ? ' ORDER BY next_follow_up_date ASC, id LIMIT ? OFFSET ?' : ' ORDER BY updated_at DESC, id LIMIT ? OFFSET ?'
      params.push(limit, offset)


      // Count total (without pagination)
      let countQuery = 'SELECT COUNT(*) as cnt FROM contacts WHERE tenant_id = ? AND is_active = 1'
      const countParams: (string | number)[] = [ctx.tenantId]
      countQuery += ' AND (is_archived = ? OR (is_archived IS NULL AND ? = 0))'
      countParams.push(isArchived, isArchived)
      countQuery += ` AND (${tagFilter.sql})`
      countParams.push(...tagFilter.args)
      countQuery += fieldFilterSql

      countQuery += ` AND (${contactViewFilter(lifecycle)}) AND (${actionFilter.sql})`
      countParams.push(...actionFilter.args)

      if (listingId) {
        countQuery += ' AND source_listing_id = ?'
        countParams.push(listingId)
      }

      if (budgetBracket) {
        if (budgetBracket === 'under_500k') {
          countQuery += ' AND budget_max <= 500000'
        } else if (budgetBracket === '500k_1m') {
          countQuery += ' AND budget_max > 500000 AND budget_max <= 1000000'
        } else if (budgetBracket === '1m_2m') {
          countQuery += ' AND budget_max > 1000000 AND budget_max <= 2000000'
        } else if (budgetBracket === '2m_plus') {
          countQuery += ' AND budget_max > 2000000'
        }
      }

      if (search) { const filter = contactSearchFilter(search); countQuery += ` AND ${filter.sql}`; countParams.push(...filter.args) }
      if (type)   { countQuery += ' AND type = ?'; countParams.push(type) }
      if (status) { countQuery += ' AND status = ?'; countParams.push(status) }
      if (leadStage) {
        if (leadStage === 'overdue') {
          countQuery += " AND (next_follow_up_date IS NOT NULL AND date(next_follow_up_date) < date('now'))"
        } else if (leadStage === 'needs_follow_up') {
          countQuery += " AND (next_follow_up_date IS NOT NULL AND date(next_follow_up_date) = date('now'))"
        } else {
          countQuery += ' AND lead_stage = ?'
          countParams.push(leadStage)
        }
      }
      if (ctx.isAssistant) {
        countQuery += ' AND assigned_to = ?'
        countParams.push(ctx.principalId!)
      } else if (!['admin','broker'].includes(ctx.role) || assignedTo) {
        if (assignedTo === 'unassigned' && ['admin', 'broker'].includes(ctx.role)) {
          countQuery += " AND (assigned_to IS NULL OR assigned_to = '')"
        } else if (assignedTo === 'admin_assigned' && ['admin', 'broker'].includes(ctx.role)) {
          countQuery += ` AND assigned_to IN (SELECT id FROM users WHERE tenant_id = ? AND role IN ('admin', 'broker') AND is_active = 1)`
          countParams.push(ctx.tenantId)
        } else {
          countQuery += ' AND assigned_to = ?'
          countParams.push(['admin','broker'].includes(ctx.role) ? assignedTo || ctx.userId : ctx.userId)
        }
      }
      const [rows, total] = await Promise.all([
        env.DB.prepare(query).bind(...params).all<ContactRow>(),
        env.DB.prepare(countQuery).bind(...countParams).first<{ cnt: number }>(),
      ])

      const formattedContacts = rows.results.map(formatContact)
      const ownerIds = Array.from(new Set(formattedContacts.map((contact) => contact.assigned_to).filter(Boolean))) as string[]
      const ownersRequest = ownerIds.length ? env.DB
        .prepare(`SELECT id, name, role FROM users WHERE tenant_id = ? AND id IN (${ownerIds.map(() => '?').join(',')})`)
        .bind(ctx.tenantId, ...ownerIds).all<{ id: string; name: string; role: string }>() : Promise.resolve({ results: [] })
      type DealLink = { contact_id: string; id: string; name: string; status: string; party_role: string }
      const ids = formattedContacts.map(contact => contact.id)
      const effectiveUser = ctx.isAssistant ? ctx.principalId! : ctx.userId
      const linksRequest = ids.length && ctx.canAccessTransactions && (!compact || lifecycle === 'deal_contacts')
        ? env.DB.prepare(`SELECT p.contact_id, t.id, t.name, t.status, p.role AS party_role
          FROM transaction_parties p JOIN transactions t ON t.id = p.transaction_id AND t.tenant_id = p.tenant_id
          WHERE p.tenant_id = ? AND t.is_active = 1 AND p.contact_id IN (${ids.map(() => '?').join(',')})
          AND (? = 1 OR t.assigned_to = ? OR (? = 0 AND EXISTS (SELECT 1 FROM transaction_team team WHERE team.transaction_id = t.id AND team.user_id = ?)))
          ORDER BY t.created_at DESC, t.id`).bind(ctx.tenantId, ...ids, ['admin','broker'].includes(ctx.role) ? 1 : 0, effectiveUser, ctx.isAssistant ? 1 : 0, effectiveUser).all<DealLink>()
        : Promise.resolve({ results: [] })
      const [owners, links, inquiryLinks] = await Promise.all([ownersRequest, linksRequest, listingInquiryLinks(env.DB,ctx.tenantId,ids)])
      const ownerById = new Map(owners.results.map(owner => [owner.id, { name: owner.name, role: owner.role }]))
      const linksByContact = new Map<string, DealLink[]>()
      for (const link of links.results) {
        const existing = linksByContact.get(link.contact_id) || []
        existing.push(link)
        linksByContact.set(link.contact_id, existing)
      }

      return ok({
        contacts: formattedContacts.map((contact) => ({
          ...contact,
          linked_deals: linksByContact.get(contact.id) || [],
          listing_inquiries: inquiryLinks.get(contact.id) || [],
          assigned_to_name: contact.assigned_to ? ownerById.get(contact.assigned_to)?.name || null : null,
          assigned_to_role: contact.assigned_to ? ownerById.get(contact.assigned_to)?.role || null : null,
        })),
        total: total?.cnt ?? 0,
        page,
        limit,
      })
    }

    // ── Create contact / lead ───────────────────────────────────────────────
    // POST /api/contacts
    if (path === '/api/contacts' && method === 'POST') {
      const body = await request.json<{
        firstName: string; lastName: string; legalName?: string | null; email?: string; phone?: string
        type?: string; status?: string; source?: string; notes?: string
        tags?: string[]; address?: string; assignedTo?: string
        timeline?: string; budgetMin?: number; budgetMax?: number
        financingReadiness?: string; moveDate?: string; sellerMotivation?: string
        representationStatus?: string; urgency?: string; preferredContactMethod?: string
        language?: string; nextFollowUpDate?: string; nextAction?: string; leadStage?: string
        sourceListingId?: string; lifecycleStage?: string; qualificationStatus?: string; isArchived?: number
      }>()

      if (!body.firstName || !body.lastName) return err('First name and last name are required')
      const legalName = parseLegalName(body.legalName)
      if (legalName === undefined) return err(`Legal name must be text up to ${MAX_LEGAL_NAME_LENGTH} characters`)
      const tags = body.tags === undefined ? [] : parseTagNames(body.tags)
      if (!tags) return err('Tags must be an array of up to 30 names, each up to 60 characters')

      // Assistant: force assigned_to to principal_id
      const effectiveUserId = ctx.isAssistant ? ctx.principalId! : ctx.userId
      const assignedTo = ctx.isAssistant ? ctx.principalId! : (body.assignedTo ?? ctx.userId)
      if(!ctx.isAssistant && assignedTo!==ctx.userId){
        if(!['admin','broker'].includes(ctx.role))return err('Only management can create a contact for another agent',403)
        if(typeof assignedTo!=='string' || !await env.DB.prepare("SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson')").bind(assignedTo,ctx.tenantId).first())return err('Choose an active responsible agent',400)
      }

      const leadStage = body.leadStage ?? 'new'
      const lifecycleStage = normalizeLifecycleStage(body.lifecycleStage ?? (body.sourceListingId ? 'inquiry' : 'lead'))
      const qualificationStatus = normalizeQualificationStatus(body.qualificationStatus ?? body.leadStage ?? 'unqualified')
      if (!lifecycleStage) return err('Unknown lifecycle stage', 400)
      if (!qualificationStatus) return err('Unknown qualification status', 400)
      if (await archivedTagAddition(env.DB, ctx.tenantId, tags)) return err('An archived tag cannot be added. Restore it first.', 400)
      const createdByAssistant = ctx.isAssistant ? 1 : 0

      const activeTags = activeTagGuard(ctx.tenantId,tags)
      const id = `con_${newId().replace(/-/g, '').slice(0, 12)}`
      const created = await env.DB
        .prepare(`INSERT INTO contacts
          (id, tenant_id, assigned_to, first_name, last_name, legal_name, email, phone, type, status, source, notes, tags, address,
           timeline, budget_min, budget_max, financing_readiness, move_date, seller_motivation, representation_status,
           urgency, preferred_contact_method, language, next_follow_up_date, next_action, lead_stage,
           source_listing_id, lifecycle_stage, qualification_status, is_archived,
           created_by_assistant, assistant_assignment_id, directory_created_by)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (${activeTags.sql})`)
        .bind(
          id, ctx.tenantId, assignedTo,
          body.firstName.trim(), body.lastName.trim(), legalName,
          body.email ?? null, body.phone ?? null,
          body.type ?? 'buyer', body.status ?? 'prospect',
          body.source ?? null, body.notes ?? null,
          tags.length ? JSON.stringify(tags) : null,
          body.address ?? null,
          body.timeline ?? null, body.budgetMin ?? null, body.budgetMax ?? null,
          body.financingReadiness ?? null, body.moveDate ?? null, body.sellerMotivation ?? null,
          body.representationStatus ?? null, body.urgency ?? null, body.preferredContactMethod ?? null,
          body.language ?? null, body.nextFollowUpDate ?? null, body.nextAction ?? null, leadStage,
          body.sourceListingId ?? null, lifecycleStage, qualificationStatus, body.isArchived ?? 0,
          createdByAssistant, ctx.isAssistant ? ctx.assignmentId : null, ctx.userId, ...activeTags.args
        )
        .run()
      if (!created.meta.changes) return err('Tag changed in another session. Refresh and try again.',409)

      // Audit log for delegated creation
      if (ctx.isAssistant) {
        const auditId = `aud_${newId().replace(/-/g, '').slice(0, 12)}`
        await env.DB.prepare(`
          INSERT INTO contact_audit_log (id, contact_id, tenant_id, user_id, acted_as_assistant_for, assistant_assignment_id, action, field_changes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'create', ?, datetime('now'))
        `).bind(newId(), id, ctx.tenantId, ctx.userId, ctx.principalId!, ctx.assignmentId!, JSON.stringify({ created: { new: { firstName: body.firstName, lastName: body.lastName, legalName, email: body.email } } })).run()
      }

      if (body.notes) {
        const activityId = `act_${newId().replace(/-/g, '').slice(0, 12)}`
        await env.DB.prepare(`
          INSERT INTO contact_activities (id, contact_id, tenant_id, user_id, type, title, body, occurred_at)
          VALUES (?, ?, ?, ?, 'note', 'Initial Note', ?, datetime('now'))
        `).bind(activityId, id, ctx.tenantId, ctx.isAssistant ? ctx.principalId! : ctx.userId, body.notes).run()
      }

      const contact = await env.DB
        .prepare('SELECT * FROM contacts WHERE id = ?')
        .bind(id)
        .first<ContactRow>()

      return json({ success: true, data: { contact: formatContact(contact!) } }, 201)
    }

    // ── Stats ─────────────────────────────────────────────────────────────
    // GET /api/contacts/stats
    if (path === '/api/contacts/stats' && method === 'GET') {
      const assignedTo = url.searchParams.get('assigned_to') ?? ''
      const today = contactDate(url.searchParams.get('client_date'))
      // For assistant, use principalId as the effective user for data ownership
      const effectiveUserId = ctx.isAssistant ? ctx.principalId! : ctx.userId
      let base = 'FROM contacts WHERE tenant_id = ? AND is_active = 1'
      const params: (string | number)[] = [ctx.tenantId]
      if (assignedTo) {
        if (!['admin', 'broker'].includes(ctx.role) && assignedTo !== effectiveUserId) {
          return err('Forbidden assigned_to filter', 403)
        }
        if (assignedTo === 'unassigned') base += " AND (assigned_to IS NULL OR assigned_to = '')"
        else if (assignedTo === 'admin_assigned') { base += " AND assigned_to IN (SELECT id FROM users WHERE tenant_id = ? AND role IN ('admin','broker') AND is_active = 1)"; params.push(ctx.tenantId) }
        else { base += ' AND assigned_to = ?'; params.push(assignedTo) }
      } else if (!['admin','broker'].includes(ctx.role)) {
        base += ' AND assigned_to = ?'
        params.push(effectiveUserId)
      }

      const tagFilter = contactTagFilter(Object.fromEntries(url.searchParams))
      if (!tagFilter) return err('Invalid tag filter', 400)

      // Composable field-completeness & restriction filters
      const fieldClauses: string[] = []
      const triParam = (name: string): '' | 'yes' | 'no' | null => {
        const v = url.searchParams.get(name) ?? ''
        return v === '' || v === 'yes' || v === 'no' ? v : null
      }
      const hasPhone = triParam('has_phone')
      const hasEmail = triParam('has_email')
      const hasFullName = triParam('has_full_name')
      const hasAddress = triParam('has_address')
      const hasSource = triParam('has_source')
      const restricted = url.searchParams.get('restricted') ?? ''
      if (
        hasPhone === null ||
        hasEmail === null ||
        hasFullName === null ||
        hasAddress === null ||
        hasSource === null ||
        !['', 'any', 'none', 'call', 'sms', 'email', 'mail'].includes(restricted)
      ) {
        return err('Invalid contact field filter', 400)
      }
      if (hasPhone === 'yes') fieldClauses.push("trim(coalesce(phone,''))>''")
      else if (hasPhone === 'no') fieldClauses.push("trim(coalesce(phone,''))=''")
      if (hasEmail === 'yes') fieldClauses.push("trim(coalesce(email,''))>''")
      else if (hasEmail === 'no') fieldClauses.push("trim(coalesce(email,''))=''")
      if (hasFullName === 'yes')
        fieldClauses.push("trim(coalesce(first_name,''))>'' AND trim(coalesce(last_name,''))>''")
      else if (hasFullName === 'no')
        fieldClauses.push("(trim(coalesce(first_name,''))='' OR trim(coalesce(last_name,''))='')")
      if (hasAddress === 'yes') fieldClauses.push("trim(coalesce(address,''))>''")
      else if (hasAddress === 'no') fieldClauses.push("trim(coalesce(address,''))=''")
      if (hasSource === 'yes') fieldClauses.push("trim(coalesce(source,''))>''")
      else if (hasSource === 'no') fieldClauses.push("trim(coalesce(source,''))=''")
      if (restricted === 'any') fieldClauses.push("trim(coalesce(directory_blocked,'[]')) NOT IN ('','[]')")
      else if (restricted === 'none') fieldClauses.push("trim(coalesce(directory_blocked,'[]')) IN ('','[]')")
      else if (restricted) fieldClauses.push(`coalesce(directory_blocked,'[]') LIKE '%"${restricted}"%'`)
      const fieldFilterSql = fieldClauses.length ? ` AND ${fieldClauses.join(' AND ')}` : ''
      base += ` AND (${tagFilter.sql})`
      params.push(...tagFilter.args)
      base += fieldFilterSql
      const search = url.searchParams.get('q') || ''
      if (search) { const filter = contactSearchFilter(search); base += ` AND ${filter.sql}`; params.push(...filter.args) }
      const type = url.searchParams.get('type')
      if (type) { base += ' AND type = ?'; params.push(type) }
      const budgets: Record<string,string> = {under_500k:'budget_max <= 500000','500k_1m':'budget_max > 500000 AND budget_max <= 1000000','1m_2m':'budget_max > 1000000 AND budget_max <= 2000000','2m_plus':'budget_max > 2000000'}
      const budget = url.searchParams.get('budget_bracket') || ''
      if (budgets[budget]) base += ` AND (${budgets[budget]})`
      params.push(url.searchParams.get('is_archived') === '1' ? 1 : 0)

      const counts = await env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(status = 'active') AS active, SUM(status = 'prospect') AS prospects, SUM(status = 'closed') AS closed,
        SUM(date(next_follow_up_date) < date(?)) AS overdue,
        SUM(date(next_follow_up_date) = date(?)) AS needsFollowUp,
        SUM(qualification_status = 'qualified') AS qualified,
        SUM(qualification_status = 'unqualified') AS newLeads,
        SUM(CASE WHEN ${contactViewFilter('leads')} THEN 1 ELSE 0 END) AS leads,
        SUM(CASE WHEN ${contactViewFilter('active_clients')} THEN 1 ELSE 0 END) AS activeClients,
        SUM(CASE WHEN ${contactViewFilter('sphere')} THEN 1 ELSE 0 END) AS sphere,
        SUM(CASE WHEN ${contactViewFilter('inquiries')} THEN 1 ELSE 0 END) AS inquiries,
        SUM(CASE WHEN ${contactViewFilter('deal_contacts')} THEN 1 ELSE 0 END) AS dealContacts
        ${base} AND COALESCE(is_archived,0) = ?`).bind(today, today, ...params).first<Record<string, number | null>>()
      const names = ['total','active','prospects','closed','overdue','needsFollowUp','qualified','newLeads','leads','activeClients','sphere','inquiries','dealContacts']
      return ok(Object.fromEntries(names.map(name => [name, counts?.[name] ?? 0])))
    }

    // ── Agenda / Today's Action Items ─────────────────────────────────────
    // GET /api/contacts/agenda
    if (path === '/api/contacts/agenda' && method === 'GET') {
      const clientDate = url.searchParams.get('client_date')
      const effectiveUserId = ctx.isAssistant ? ctx.principalId! : ctx.userId
      let query = clientDate
        ? "SELECT * FROM contacts WHERE tenant_id = ? AND is_active = 1 AND (is_archived = 0 OR is_archived IS NULL) AND next_follow_up_date IS NOT NULL AND date(next_follow_up_date) <= date(?)"
        : "SELECT * FROM contacts WHERE tenant_id = ? AND is_active = 1 AND (is_archived = 0 OR is_archived IS NULL) AND next_follow_up_date IS NOT NULL AND date(next_follow_up_date) <= date('now')"
      const params: (string | number)[] = [ctx.tenantId]
      if (clientDate) params.push(clientDate)
      if (!['admin', 'broker'].includes(ctx.role)) {
        query += ' AND assigned_to = ?'
        params.push(effectiveUserId)
      }
      query += ' ORDER BY next_follow_up_date ASC LIMIT 6'
      const rows = await env.DB.prepare(query).bind(...params).all<ContactRow>()
      return ok(rows.results.map(formatContact))
    }

    // ── Batch Archive Inquiries / Contacts ────────────────────────────────
    // POST /api/contacts/batch-archive
    const scoped = !['broker','admin'].includes(ctx.role)
    const assignmentFilter = scoped ? ' AND assigned_to=?' : ''
    const assignmentArgs = scoped ? [effectiveUserId!] : []
    if (path === '/api/contacts/batch-archive' && method === 'POST') {
      const body = await request.json<{ contactIds: string[]; isArchived?: boolean }>()
      const contactIds = body.contactIds || []
      if (contactIds.length === 0) return err('contactIds array required', 400)
      const isArchivedVal = body.isArchived === false ? 0 : 1
      const placeholders = contactIds.map(() => '?').join(',')
      const result = await env.DB
        .prepare(`UPDATE contacts SET is_archived = ?, updated_at = datetime('now') WHERE tenant_id = ? AND id IN (${placeholders})${assignmentFilter}`)
        .bind(isArchivedVal, ctx.tenantId, ...contactIds,...assignmentArgs)
        .run()
      return ok({ modified: result.meta.changes, is_archived: isArchivedVal })
    }

    // ── Batch Promote Inquiries to Active Leads ───────────────────────────
    // POST /api/contacts/batch-promote
    if (path === '/api/contacts/batch-promote' && method === 'POST') {
      const body = await request.json<{ contactIds: string[]; targetStage?: string }>()
      const contactIds = body.contactIds || []
      if (contactIds.length === 0) return err('contactIds array required', 400)
      const targetStage = normalizeLifecycleStage(body.targetStage || 'lead')
      if (!targetStage) return err('Unknown lifecycle stage', 400)
      const placeholders = contactIds.map(() => '?').join(',')
      const result = await env.DB
        .prepare(`UPDATE contacts SET lifecycle_stage = ?, is_archived = 0, updated_at = datetime('now') WHERE tenant_id = ? AND id IN (${placeholders})${assignmentFilter}`)
        .bind(targetStage, ctx.tenantId, ...contactIds,...assignmentArgs)
        .run()
      return ok({ modified: result.meta.changes, target_stage: targetStage })
    }

    // ── Promote Listing Inquiry to Active Lead ────────────────────────────
    // POST /api/contacts/promote-inquiry
    if (path === '/api/contacts/promote-inquiry' && method === 'POST') {
      const body = await request.json<{ contactId: string; targetStage?: string }>()
      if (!body.contactId) return err('contactId required', 400)
      const targetStage = normalizeLifecycleStage(body.targetStage || 'lead')
      if (!targetStage) return err('Unknown lifecycle stage', 400)
      await env.DB
        .prepare(`UPDATE contacts SET lifecycle_stage = ?, is_archived = 0, updated_at = datetime('now') WHERE tenant_id = ? AND id = ?${assignmentFilter}`)
        .bind(targetStage, ctx.tenantId, body.contactId,...assignmentArgs)
        .run()
      return ok({ success: true, contactId: body.contactId, lifecycle_stage: targetStage })
    }

    // GET /api/contacts/tools/users
    if (path === '/api/contacts/tools/users' && method === 'GET') {
      if (!['admin', 'broker'].includes(ctx.role)) {
        return err('Only brokers/admins can view assignment targets', 403)
      }

      const users = await env.DB
        .prepare(`SELECT u.id, u.name, u.email, u.role, u.avatar_url, u.is_active, COUNT(c.id) AS contact_count
          FROM users u
          LEFT JOIN contacts c ON c.assigned_to = u.id AND c.tenant_id = u.tenant_id AND c.is_active = 1
          WHERE u.tenant_id = ? AND u.is_active = 1 AND u.role IN ('admin', 'broker', 'agent', 'salesperson')
          GROUP BY u.id, u.name, u.email, u.role, u.avatar_url, u.is_active
          ORDER BY u.name ASC`)
        .bind(ctx.tenantId)
        .all<UserRow & { contact_count: number; avatar_url?: string }>()

      return ok((users.results || []).map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, avatarUrl: u.avatar_url, contactCount: Number(u.contact_count || 0) })))
    }

    // POST /api/contacts/bulk/assign
    if (path === '/api/contacts/bulk/assign' && method === 'POST') {
      if (!['admin', 'broker'].includes(ctx.role)) {
        return err('Only brokers/admins can assign contacts', 403)
      }

      const body = await request.json<{ contactIds?: string[]; assignedTo?: string }>()
      const contactIds = Array.isArray(body.contactIds) ? body.contactIds.filter(Boolean) : []
      if (contactIds.length === 0) return err('No contacts selected', 400)
      if (!body.assignedTo) return err('assignedTo is required', 400)

      const assignee = await env.DB
        .prepare("SELECT id, role FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1 AND role IN ('broker','admin','agent','salesperson')")
        .bind(body.assignedTo, ctx.tenantId)
        .first<{ id: string; role:string }>()
      if (!assignee) return err('Target user not found', 404)

      if (contactIds.length > 40) return err('Assign up to 40 contacts at a time',400)
      const previous = await env.DB.prepare(`SELECT id, assigned_to FROM contacts WHERE id IN (${contactIds.map(() => '?').join(',')}) AND tenant_id = ? AND is_active=1`)
        .bind(...contactIds, ctx.tenantId).all<{id:string;assigned_to:string|null}>()
      if (previous.results.length !== contactIds.length) return err('Selection changed. Refresh the list.',409)
      const writes = []
      for (const contact of previous.results) {
        const old = contact.assigned_to ? await env.DB.prepare('SELECT role FROM users WHERE id = ? AND tenant_id = ?')
          .bind(contact.assigned_to,ctx.tenantId).first<{role:string}>() : null
        writes.push(...assignmentWrites(env.DB,ctx,contact,old?.role,assignee))
      }
      await env.DB.batch(writes)
      return ok({ updated: contactIds.length })
    }

    // POST /api/contacts/bulk/export
    if (path === '/api/contacts/bulk/export' && method === 'POST') {
      if (!['broker','admin'].includes(ctx.role)) return err('Management access required',403)
      const body = await request.json<{ channel?:'email'|'mail';contactIds?: string[]; q?: string; type?: string; status?: string; lifecycle_stage?: string; action?: string; client_date?: string; assigned_to?: string; budget_bracket?: string; is_archived?: string; tags?: string; tag_mode?: string }>()

      const tagFilter = contactTagFilter(body)
      if (!tagFilter) return err('Invalid tag filter', 400)
      const contactIds = Array.isArray(body.contactIds) ? body.contactIds.filter(Boolean) : []
      let query = 'SELECT * FROM contacts WHERE tenant_id = ? AND is_active = 1'
      const params: (string | number)[] = [ctx.tenantId]

      if (body.contactIds !== undefined && !contactIds.length) return err('No contacts selected',400)
      if (body.channel) {
        if (!['email','mail'].includes(body.channel)) return err('Invalid channel',400)
        query += " AND COALESCE(is_archived,0)=0 AND NOT EXISTS (SELECT 1 FROM json_each(directory_blocked) WHERE value=?)"
        query += body.channel === 'email' ? " AND email>''" : " AND address>''"
        params.push(body.channel)
      }

      if (contactIds.length > 0) {
        query += ' AND id IN (SELECT value FROM json_each(?))'
        params.push(JSON.stringify(contactIds))
      } else {
        query += ` AND (${tagFilter.sql})`
        params.push(...tagFilter.args)
        query += ` AND (${contactViewFilter(body.lifecycle_stage || '')}) AND COALESCE(is_archived,0) = ?`
        params.push(body.is_archived === '1' ? 1 : 0)
        const action = contactActionFilter(body.action || (body.lifecycle_stage === 'today' ? 'due' : ''), contactDate(body.client_date || null))
        query += ` AND (${action.sql})`
        params.push(...action.args)
        if (['admin','broker'].includes(ctx.role) && body.assigned_to) {
          if (body.assigned_to === 'unassigned') query += " AND (assigned_to IS NULL OR assigned_to = '')"
          else if (body.assigned_to === 'admin_assigned') { query += " AND assigned_to IN (SELECT id FROM users WHERE tenant_id = ? AND role IN ('admin','broker') AND is_active = 1)"; params.push(ctx.tenantId) }
          else { query += ' AND assigned_to = ?'; params.push(body.assigned_to) }
        }
        const budgets: Record<string,string> = { under_500k: 'budget_max <= 500000', '500k_1m': 'budget_max > 500000 AND budget_max <= 1000000', '1m_2m': 'budget_max > 1000000 AND budget_max <= 2000000', '2m_plus': 'budget_max > 2000000' }
        if (body.budget_bracket && budgets[body.budget_bracket]) query += ` AND (${budgets[body.budget_bracket]})`
        if (body.q) {
          const filter = contactSearchFilter(body.q)
          query += ` AND ${filter.sql}`
          params.push(...filter.args)
        }
        if (body.type) {
          query += ' AND type = ?'
          params.push(body.type)
        }
        if (body.status) {
          query += ' AND status = ?'
          params.push(body.status)
        }
      }

      query += ' ORDER BY updated_at DESC LIMIT 2001'

      const rows = await env.DB.prepare(query).bind(...params).all<ContactRow>()
      if (rows.results.length > 2000) return err('Narrow your export to 2,000 records or fewer',400)
      const contacts = (rows.results || []).map((r) => formatContact(r))

      await env.DB.prepare('INSERT INTO directory_exports(tenant_id,actor_id,purpose,record_ids) VALUES(?,?,?,?)')
        .bind(ctx.tenantId, ctx.userId, 'CRM CSV', JSON.stringify(contacts.map(c => c.id))).run()
      const csv = toCsv(
        contacts.map((c) => ({
          id: c.id,
          first_name: c.first_name,
          last_name: c.last_name,
          email: c.email || '',
          phone: c.phone || '',
          type: c.type,
          status: c.status,
          source: c.source || '',
          assigned_to: c.assigned_to || '',
          address: c.address || '',
          restricted: c.restricted.join('|'),
          tags: Array.isArray(c.tags) ? c.tags.join('|') : '',
          notes: c.notes || '',
          created_at: c.created_at,
          updated_at: c.updated_at,
        })),
        ['id', 'first_name', 'last_name', 'email', 'phone', 'type', 'status', 'source', 'assigned_to', 'address', 'tags', 'restricted', 'notes', 'created_at', 'updated_at']
      )

      return ok({
        filename: `contacts-export-${new Date().toISOString().slice(0, 10)}.csv`,
        csv,
        count: contacts.length,
      })
    }

    // POST /api/contacts/bulk/delete
    if (path === '/api/contacts/bulk/delete' && method === 'POST') {
      const body = await request.json<{ contactIds?: string[] }>()
      const contactIds = Array.isArray(body.contactIds) ? body.contactIds.filter(Boolean) : []
      if (contactIds.length === 0) return err('No contacts selected', 400)

      let allowedIds = contactIds
      if (!['admin', 'broker'].includes(ctx.role)) {
        const checks = await env.DB
          .prepare(`SELECT id FROM contacts WHERE tenant_id = ? AND is_active = 1 AND assigned_to = ? AND id IN (${contactIds.map(() => '?').join(',')})`)
          .bind(ctx.tenantId, ctx.userId, ...contactIds)
          .all<{ id: string }>()
        allowedIds = (checks.results || []).map((r) => r.id)
      }

      if (allowedIds.length === 0) return err('No eligible contacts found for delete', 403)

      const stmt = env.DB.prepare('UPDATE contacts SET is_active = 0, updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ? AND is_active = 1')
      await env.DB.batch(allowedIds.map((id) => stmt.bind(id, ctx.tenantId)))

      return ok({ deleted: allowedIds.length })
    }

    // GET /api/contacts/lists
    if (path === '/api/contacts/lists' && method === 'GET') {
      const isAdminOrBroker = ['admin', 'broker'].includes(ctx.role)
      const createdByFilter = url.searchParams.get('created_by') ?? ''
      let where = 'l.tenant_id = ? AND l.is_active = 1'
      const params: (string | number)[] = [ctx.tenantId]
      if (!isAdminOrBroker) {
        where += ' AND (l.created_by = ? OR l.is_shared = 1 OR EXISTS (SELECT 1 FROM mailing_list_shares mls WHERE mls.list_id = l.id AND mls.user_id = ?))'
        params.push(ctx.userId, ctx.userId)
      } else if (createdByFilter === 'me') {
        where += ' AND l.created_by = ?'
        params.push(ctx.userId)
      } else if (createdByFilter && createdByFilter !== 'all') {
        where += ' AND l.created_by = ?'
        params.push(createdByFilter)
      }

      const lists = await env.DB
        .prepare(`
          SELECT l.*, u.name as created_by_name, COUNT(DISTINCT m.id) as member_count
          FROM mailing_lists l
          LEFT JOIN mailing_list_members m ON m.list_id = l.id AND m.tenant_id = l.tenant_id
          JOIN users u ON u.id = l.created_by
          WHERE ${where}
          GROUP BY l.id
          ORDER BY l.updated_at DESC
        `)
        .bind(...params)
        .all<any>()

      return ok(lists.results || [])
    }

    // POST /api/contacts/lists
    if (path === '/api/contacts/lists' && method === 'POST') {
      const body = await request.json<{ name?: string; description?: string; channel?: string; isShared?: boolean }>()
      if (!body.name || !body.name.trim()) return err('List name is required', 400)

      const id = `ml_${newId().replace(/-/g, '').slice(0, 12)}`
      await env.DB
        .prepare(`
          INSERT INTO mailing_lists (id, tenant_id, name, description, channel, created_by, is_shared)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(id, ctx.tenantId, body.name.trim(), body.description ?? null, body.channel ?? 'email', ctx.userId, body.isShared ? 1 : 0)
        .run()

      return ok({ id })
    }

    const listResource = path.match(/^\/api\/contacts\/lists\/([^/]+)/)
    if (listResource && scoped) {
      const shared = method === 'GET' && !path.endsWith('/shares')
      const visible = await env.DB.prepare(`SELECT l.id FROM mailing_lists l WHERE l.id=? AND l.tenant_id=? AND l.is_active=1
        AND (l.created_by=? ${shared ? 'OR l.is_shared=1 OR EXISTS(SELECT 1 FROM mailing_list_shares s WHERE s.list_id=l.id AND s.tenant_id=l.tenant_id AND s.user_id=?)' : ''})`)
        .bind(listResource[1],ctx.tenantId,ctx.userId,...(shared?[ctx.userId]:[])).first()
      if (!visible) return err('List unavailable',404)
    }
    const listMatch = path.match(/^\/api\/contacts\/lists\/([^/]+)$/)
    if (listMatch && method === 'PUT') {
      const listId = listMatch[1]
      const body = await request.json<{ name?: string; description?: string; channel?: string; is_shared?: number; is_active?: number }>()

      await env.DB
        .prepare(`
          UPDATE mailing_lists
          SET name = COALESCE(?, name),
              description = COALESCE(?, description),
              channel = COALESCE(?, channel),
              is_shared = COALESCE(?, is_shared),
              is_active = COALESCE(?, is_active),
              updated_at = datetime('now')
          WHERE id = ? AND tenant_id = ?
        `)
        .bind(body.name ?? null, body.description ?? null, body.channel ?? null, body.is_shared ?? null, body.is_active ?? null, listId, ctx.tenantId)
        .run()

      return ok({ updated: true })
    }

    if (listMatch && method === 'DELETE') {
      const listId = listMatch[1]
      await env.DB.prepare('UPDATE mailing_lists SET is_active = 0, updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(listId, ctx.tenantId).run()
      return ok({ deleted: true })
    }

    const listMembersMatch = path.match(/^\/api\/contacts\/lists\/([^/]+)\/members$/)
    if (listMembersMatch && method === 'GET') {
      const listId = listMembersMatch[1]
      const rows = await env.DB
        .prepare(`
          SELECT c.*, mlm.created_at as added_at
          FROM mailing_list_members mlm
          JOIN contacts c ON c.id = mlm.contact_id AND c.tenant_id = mlm.tenant_id
          WHERE mlm.tenant_id = ? AND mlm.list_id = ? AND c.is_active = 1 ${scoped?'AND c.assigned_to=?':''}
          ORDER BY mlm.created_at DESC
        `)
        .bind(ctx.tenantId, listId,...assignmentArgs)
        .all<any>()

      return ok((rows.results || []).map((r: any) => ({ ...formatContact(r), added_at: r.added_at })))
    }

    if (listMembersMatch && method === 'POST') {
      const listId = listMembersMatch[1]
      const body = await request.json<{ contactIds?: string[] }>()
      const contactIds = Array.isArray(body.contactIds) ? body.contactIds.filter(Boolean) : []
      if (contactIds.length === 0) return err('No contacts selected', 400)

      const stmt = env.DB.prepare(`
        INSERT OR IGNORE INTO mailing_list_members (id, tenant_id, list_id, contact_id, added_by)
        SELECT ?, ?, ?, id, ? FROM contacts WHERE id=? AND tenant_id=? AND is_active=1${assignmentFilter}
      `)

      const changes = await env.DB.batch(
        contactIds.map((contactId) => stmt.bind(`mlm_${newId().replace(/-/g, '').slice(0, 12)}`, ctx.tenantId, listId, ctx.userId, contactId, ctx.tenantId,...assignmentArgs))
      )

      await env.DB.prepare('UPDATE mailing_lists SET updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(listId, ctx.tenantId).run()
      return ok({ added: changes.reduce((total,r)=>total+r.meta.changes,0) })
    }

    const removeMemberMatch = path.match(/^\/api\/contacts\/lists\/([^/]+)\/members\/([^/]+)$/)
    if (removeMemberMatch && method === 'DELETE') {
      const listId = removeMemberMatch[1]
      const contactId = removeMemberMatch[2]
      await env.DB
        .prepare(`DELETE FROM mailing_list_members WHERE tenant_id = ? AND list_id = ? AND contact_id = ? AND EXISTS (SELECT 1 FROM contacts WHERE id=? AND tenant_id=?${assignmentFilter})`)
        .bind(ctx.tenantId, listId, contactId,contactId,ctx.tenantId,...assignmentArgs)
        .run()

      await env.DB.prepare('UPDATE mailing_lists SET updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(listId, ctx.tenantId).run()
      return ok({ removed: true })
    }

    // ── List Shares ──────────────────────────────────────────────────────────
    const listSharesMatch = path.match(/^\/api\/contacts\/lists\/([^/]+)\/shares$/)
    if (listSharesMatch && method === 'GET') {
      const listId = listSharesMatch[1]
      const rows = await env.DB
        .prepare(`
          SELECT u.id, u.name, u.email
          FROM mailing_list_shares mls
          JOIN users u ON u.id = mls.user_id
          WHERE mls.tenant_id = ? AND mls.list_id = ?
          ORDER BY u.name ASC
        `)
        .bind(ctx.tenantId, listId)
        .all<{ id: string; name: string; email: string }>()
      return ok(rows.results || [])
    }

    if (listSharesMatch && method === 'PUT') {
      const listId = listSharesMatch[1]
      const body = await request.json<{ userIds: string[] }>()
      if (!Array.isArray(body.userIds)) return err('userIds must be an array', 400)

      const validUsers = await env.DB
        .prepare(`SELECT id FROM users WHERE tenant_id = ? AND is_active = 1 AND id IN (${body.userIds.map(() => '?').join(',')})`)
        .bind(ctx.tenantId, ...body.userIds)
        .all<{ id: string }>()
      const validIds = new Set((validUsers.results || []).map((u) => u.id))

      await env.DB.prepare('DELETE FROM mailing_list_shares WHERE tenant_id = ? AND list_id = ?').bind(ctx.tenantId, listId).run()

      if (validIds.size > 0) {
        const stmt = env.DB.prepare(`
          INSERT INTO mailing_list_shares (id, tenant_id, list_id, user_id)
          VALUES (?, ?, ?, ?)
        `)
        await env.DB.batch(
          Array.from(validIds).map((uid) => stmt.bind(`mls_${newId().replace(/-/g, '').slice(0, 12)}`, ctx.tenantId, listId, uid))
        )
      }

      await env.DB.prepare('UPDATE mailing_lists SET updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(listId, ctx.tenantId).run()
      return ok({ sharedWith: Array.from(validIds) })
    }

    // POST /api/contacts/bulk/add-to-list
    if (path === '/api/contacts/bulk/add-to-list' && method === 'POST') {
      const body = await request.json<{ contactIds?: string[]; listId?: string }>()
      const contactIds = Array.isArray(body.contactIds) ? body.contactIds.filter(Boolean) : []
      if (!body.listId) return err('listId is required', 400)
      if (contactIds.length === 0) return err('No contacts selected', 400)

      const list = await env.DB
        .prepare(`SELECT id FROM mailing_lists WHERE id = ? AND tenant_id = ? AND is_active = 1 ${scoped?'AND created_by=?':''}`)
        .bind(body.listId, ctx.tenantId,...(scoped?[ctx.userId]:[]))
        .first<{ id: string }>()
      if (!list) return err('Mailing list not found', 404)

      const checks = await env.DB
        .prepare(`SELECT id FROM contacts WHERE tenant_id = ? AND is_active = 1${assignmentFilter} AND id IN (${contactIds.map(() => '?').join(',')})`)
        .bind(ctx.tenantId, ...assignmentArgs, ...contactIds)
        .all<{ id: string }>()
      const allowedIds = checks.results.map(r=>r.id)
      if (allowedIds.length === 0) return err('No eligible contacts found for this operation', 403)

      const stmt = env.DB.prepare(`
        INSERT OR IGNORE INTO mailing_list_members (id, tenant_id, list_id, contact_id, added_by)
        VALUES (?, ?, ?, ?, ?)
      `)
      await env.DB.batch(
        allowedIds.map((contactId) => stmt.bind(`mlm_${newId().replace(/-/g, '').slice(0, 12)}`, ctx.tenantId, body.listId, contactId, ctx.userId))
      )
      await env.DB.prepare('UPDATE mailing_lists SET updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?').bind(body.listId, ctx.tenantId).run()

      return ok({ added: allowedIds.length })
    }

    // GET /api/contacts/:id/lists
    const contactListsMatch = path.match(/^\/api\/contacts\/([^/]+)\/lists$/)
    if (contactListsMatch && method === 'GET') {
      const contactId = contactListsMatch[1]
      const rows = await env.DB
        .prepare(`
          SELECT l.*
          FROM mailing_lists l
          JOIN mailing_list_members m ON m.list_id = l.id AND m.tenant_id = l.tenant_id
          WHERE l.tenant_id = ? AND l.is_active = 1 AND m.contact_id = ?
            AND EXISTS(SELECT 1 FROM contacts WHERE id=m.contact_id AND tenant_id=l.tenant_id${assignmentFilter})
            ${scoped?'AND (l.created_by=? OR l.is_shared=1 OR EXISTS (SELECT 1 FROM mailing_list_shares s WHERE s.list_id=l.id AND s.tenant_id=l.tenant_id AND s.user_id=?))':''}
          ORDER BY l.name ASC
        `)
        .bind(ctx.tenantId, contactId,...assignmentArgs,...(scoped?[ctx.userId,ctx.userId]:[]))
        .all<MailingListRow>()
      return ok(rows.results || [])
    }

    // ── Get single contact ────────────────────────────────────────────────
    // GET /api/contacts/:id
    const contactMatch = path.match(/^\/api\/contacts\/([^/]+)$/)
    if (contactMatch && method === 'GET') {
      const effectiveUserId = ctx.isAssistant ? ctx.principalId! : ctx.userId
      const contact = await env.DB
        .prepare(`SELECT contacts.*, ${HAS_DEAL} AS has_linked_deal, (SELECT MAX(a.occurred_at) FROM contact_activities a WHERE a.contact_id = contacts.id AND a.tenant_id = contacts.tenant_id AND a.type IN ('call','email','sms','meeting')) AS last_contacted_at
          FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1`)
        .bind(contactMatch[1], ctx.tenantId)
        .first<ContactRow>()
      if (!contact) return err('Contact not found', 404)

      // Agents can only view their own unless broker/admin
      if (!['admin','broker'].includes(ctx.role) && contact.assigned_to !== effectiveUserId) {
        return err('Contact not found', 404)
      }

      const section = url.searchParams.get('section') || 'full'
      const activityLimit = section === 'overview' ? 5 : 20
      const [activities, transactions, owner, consentEvidence, inquiryLinks] = await Promise.all([
        ['full','overview','activity'].includes(section)
          ? env.DB.prepare('SELECT * FROM contact_activities WHERE contact_id = ? AND tenant_id = ? ORDER BY occurred_at DESC LIMIT ?')
            .bind(contactMatch[1], ctx.tenantId, activityLimit).all() : { results: [] },
        ['full','related'].includes(section) && ctx.canAccessTransactions ? env.DB.prepare(`
          SELECT t.id, t.name, t.status, t.type, t.price, t.target_close_date, t.created_at,
                 tp.id AS party_id, tp.role AS party_role, tp.is_primary
          FROM transactions t JOIN transaction_parties tp ON tp.transaction_id = t.id AND tp.tenant_id = t.tenant_id
          WHERE tp.contact_id = ? AND t.tenant_id = ? AND t.is_active = 1
          AND (? = 1 OR t.assigned_to = ? OR (? = 0 AND EXISTS (SELECT 1 FROM transaction_team team WHERE team.transaction_id = t.id AND team.user_id = ?)))
          ORDER BY t.created_at DESC`).bind(contactMatch[1], ctx.tenantId, ['admin','broker'].includes(ctx.role) ? 1 : 0, effectiveUserId, ctx.isAssistant ? 1 : 0, effectiveUserId).all() : { results: [] },
        contact.assigned_to ? env.DB.prepare('SELECT id, name, role FROM users WHERE id = ? AND tenant_id = ?')
          .bind(contact.assigned_to, ctx.tenantId).first<{ id: string; name: string; role: string }>() : null,
        ['full','permissions'].includes(section) ? env.DB.prepare(`SELECT id, source_type, consent_status, consent_captured_at
          FROM contact_source_links WHERE tenant_id = ? AND contact_id = ? ORDER BY created_at DESC LIMIT 10`)
          .bind(ctx.tenantId, contact.id).all() : { results: [] },
        ['full','overview','related'].includes(section) ? listingInquiryLinks(env.DB,ctx.tenantId,[contact.id]) : Promise.resolve(new Map()),
      ])
      return ok({
        contact: { ...formatContact(contact), listing_inquiries: inquiryLinks.get(contact.id) || [], assigned_to_name: owner?.name || null, assigned_to_role: owner?.role || null },
        activities: activities.results, transactions: transactions.results, consentEvidence: consentEvidence.results,
      })
    }

    // ── Assign/Reassign Single Contact ───────────────────────────────────────
    // PUT /api/contacts/:id/assign
    const assignMatch = path.match(/^\/api\/contacts\/([^/]+)\/assign$/)
    if (assignMatch && method === 'PUT') {
      if (!['admin', 'broker'].includes(ctx.role)) {
        return err('Only brokers/admins can assign contacts', 403)
      }

      const contactId = assignMatch[1]
      const body = await request.json<{ assignedTo?: string }>()
      if (!body.assignedTo) return err('assignedTo is required', 400)

      const existing = await env.DB
        .prepare('SELECT id, assigned_to FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(contactId, ctx.tenantId)
        .first<{ id: string; assigned_to: string | null }>()
      if (!existing) return err('Contact not found', 404)

      const assignee = await env.DB
        .prepare('SELECT id, role FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(body.assignedTo, ctx.tenantId)
        .first<{ id: string; role: string }>()
      if (!assignee) return err('Target user not found or inactive', 404)

      const prevRole = existing.assigned_to
        ? await env.DB.prepare('SELECT role FROM users WHERE id = ? AND tenant_id = ?')
            .bind(existing.assigned_to, ctx.tenantId)
            .first<{ role: string }>()
        : null

      if (!['broker','admin','agent','salesperson'].includes(assignee.role)) return err('Choose an active agent',400)
      await env.DB.batch(assignmentWrites(env.DB,ctx,existing,prevRole?.role,assignee))

      return ok({ updated: true, contactId, assignedTo: body.assignedTo })
    }

    // Completing a follow-up and setting the next step must succeed together.
    const followUpMatch = path.match(/^\/api\/contacts\/([^/]+)\/follow-up$/)
    if (followUpMatch && method === 'POST') {
      const effectiveUser = ctx.isAssistant ? ctx.principalId! : ctx.userId
      const contact = await env.DB.prepare('SELECT * FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(followUpMatch[1], ctx.tenantId).first<ContactRow>()
      if (!contact || (!['admin','broker'].includes(ctx.role) && contact.assigned_to !== effectiveUser)) return err('Contact not found', 404)
      const body = await request.json<{ complete?: boolean; nextFollowUpDate?: string | null; nextAction?: string | null; expectedDate?: string | null; expectedAction?: string | null }>()
      if (typeof body.complete !== 'boolean') return err('Choose complete or reschedule')
      if ((body.expectedDate !== undefined && body.expectedDate !== (contact.next_follow_up_date || null)) || (body.expectedAction !== undefined && body.expectedAction !== (contact.next_action || null))) return err('This follow-up changed. Close this dialog and refresh the contact before trying again.', 409)
      const date = body.nextFollowUpDate
      const action = typeof body.nextAction === 'string' ? body.nextAction.trim().slice(0, 1000) : null
      if (date != null && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)) return err('Enter a valid follow-up date')
      if ((date && !action) || (action && !date) || (!body.complete && !date)) return err('Enter a next action and follow-up date')
      const writes = [env.DB.prepare("UPDATE contacts SET next_follow_up_date = ?, next_action = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ? AND is_active = 1 AND assigned_to IS ? AND next_follow_up_date IS ? AND next_action IS ?")
        .bind(date || null, action || null, contact.id, ctx.tenantId, contact.assigned_to, contact.next_follow_up_date ?? null, contact.next_action ?? null)]
      if (body.complete) writes.push(env.DB.prepare(`INSERT INTO contact_activities(id, contact_id, tenant_id, user_id, type, title, body, occurred_at)
        SELECT ?,?,?,?,'note',?,?,? WHERE changes() = 1`).bind(newId(), contact.id, ctx.tenantId, ctx.userId,
          `Completed follow-up: ${contact.next_action || 'Follow-up'}`, action ? `Next action: ${action} (${date})` : 'Follow-up completed.', new Date().toISOString()))
      const result = await env.DB.batch(writes)
      if (!result[0].meta.changes) return err('This contact or follow-up changed. Refresh before trying again.', 409)
      return ok({ updated: true })
    }

    // ── Activity CRUD (Edit / Delete individual activity) ─────────────────
    const activitySingleMatch = path.match(/^\/api\/contacts\/([^/]+)\/activities\/([^/]+)$/)
    if (activitySingleMatch && method === 'PUT') {
      const contactId = activitySingleMatch[1]
      const activityId = activitySingleMatch[2]
      const body = await request.json<{ title?: string; body?: string; type?: string }>()
      await env.DB
        .prepare(`UPDATE contact_activities SET
          title = COALESCE(?, title),
          body = COALESCE(?, body),
          type = COALESCE(?, type)
          WHERE id = ? AND contact_id = ? AND tenant_id = ?`)
        .bind(body.title ?? null, body.body ?? null, body.type ?? null, activityId, contactId, ctx.tenantId)
        .run()
      return ok({ updated: true })
    }

    if (activitySingleMatch && method === 'DELETE') {
      const contactId = activitySingleMatch[1]
      const activityId = activitySingleMatch[2]
      await env.DB
        .prepare('DELETE FROM contact_activities WHERE id = ? AND contact_id = ? AND tenant_id = ?')
        .bind(activityId, contactId, ctx.tenantId)
        .run()
      return ok({ deleted: true })
    }

    // ── Update contact ────────────────────────────────────────────────────
    // PUT /api/contacts/:id
    if (contactMatch && method === 'PUT') {
      const existing = await env.DB
        .prepare('SELECT * FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(contactMatch[1], ctx.tenantId)
        .first<ContactRow>()
      if (!existing) return err('Contact not found', 404)
      // Assistant: enforce principal ownership
      const effectiveUserId = ctx.isAssistant ? ctx.principalId! : ctx.userId
      if (!['admin','broker'].includes(ctx.role) && existing.assigned_to !== effectiveUserId) {
        return err('Contact not found', 404)
      }

      const body = await request.json<Record<string, any>>()
      const legalName = parseLegalName(body.legalName)
      if (legalName === undefined) return err(`Legal name must be text up to ${MAX_LEGAL_NAME_LENGTH} characters`)

      // Helper to distinguish undefined (keep old) vs null/empty (clear value)
      const getVal = (key: string, existingVal: any) => {
        if (body[key] !== undefined) {
          if (body[key] === '' || body[key] === null) return null
          return body[key]
        }
        return existingVal
      }

      // Build field changes for audit
      const fieldChanges: Record<string, { old: any; new: any }> = {}
      const fields = [
        'firstName', 'lastName', 'email', 'phone', 'type', 'status', 'source', 'notes', 'tags', 'address',
        'assignedTo', 'timeline', 'budgetMin', 'budgetMax', 'financingReadiness', 'moveDate',
        'sellerMotivation', 'representationStatus', 'urgency', 'preferredContactMethod', 'language',
        'nextFollowUpDate', 'nextAction', 'leadStage', 'sourceListingId', 'lifecycleStage', 'qualificationStatus', 'isArchived'
      ]
      for (const f of fields) {
        const bodyKey = f.replace(/([A-Z])/g, '_$1').toLowerCase() as keyof ContactRow
        if (body[f] !== undefined && body[f] !== existing[bodyKey]) {
          fieldChanges[f] = { old: existing[bodyKey], new: body[f] }
        }
      }
      if (body.legalName !== undefined && legalName !== existing.legal_name) {
        fieldChanges.legalName = { old: existing.legal_name, new: legalName }
      }

      // Assistant: force assigned_to to principal_id (ignore body value)
      const assignedToValue = ctx.isAssistant ? ctx.principalId! : (body.assignedTo !== undefined ? (body.assignedTo || null) : existing.assigned_to)
      if (assignedToValue !== existing.assigned_to) {
        if (!['admin','broker'].includes(ctx.role)) return err('Only management can reassign contacts',403)
        if (assignedToValue && !await env.DB.prepare("SELECT id FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','agent','salesperson')").bind(assignedToValue,ctx.tenantId).first()) return err('Choose an active agent',400)
      }
      const updatedByAssistant = ctx.isAssistant ? 1 : 0
      const tags = body.tags === undefined ? undefined : parseTagNames(body.tags)
      if (tags === null) return err('Tags must be an array of up to 30 names, each up to 60 characters')
      const expectedTags = body.expectedTags === undefined ? undefined : parseTagNames(body.expectedTags)
      if (expectedTags === null) return err('Invalid expected tags', 400)
      if (tags !== undefined && expectedTags && !sameTagSet(expectedTags, storedTagNames(existing.tags))) return err('Tags changed in another session. Refresh this contact and try again.', 409)
      if (tags && await archivedTagAddition(env.DB, ctx.tenantId, tags, storedTagNames(existing.tags))) return err('An archived tag cannot be added. Restore it first.', 400)
      const activeTags = activeTagGuard(ctx.tenantId,tags || [], storedTagNames(existing.tags))
      const tagsValue = tags === undefined ? existing.tags : JSON.stringify(tags)
      const isArchivedValue = body.isArchived !== undefined ? (body.isArchived ? 1 : 0) : (existing.is_archived ?? 0)
      const nextLifecycleStage = normalizeLifecycleStage(getVal('lifecycleStage', existing.lifecycle_stage))
      const nextQualificationStatus = normalizeQualificationStatus(
        getVal('qualificationStatus', existing.qualification_status ?? existing.lead_stage),
      )
      if (!nextLifecycleStage) return err('Unknown lifecycle stage', 400)
      if (!nextQualificationStatus) return err('Unknown qualification status', 400)

      const writeContact = env.DB
        .prepare(`UPDATE contacts SET
          first_name               = ?,
          last_name                = ?,
          legal_name               = CASE WHEN ? THEN ? ELSE legal_name END,
          email                    = ?,
          phone                    = ?,
          type                     = ?,
          status                   = ?,
          source                   = ?,
          notes                    = ?,
          tags                     = CASE WHEN ? THEN ? ELSE tags END,
          address                  = ?,
          assigned_to              = ?,
          timeline                 = ?,
          budget_min               = ?,
          budget_max               = ?,
          financing_readiness      = ?,
          move_date                = ?,
          seller_motivation        = ?,
          representation_status    = ?,
          urgency                  = ?,
          preferred_contact_method = ?,
          language                 = ?,
          next_follow_up_date      = ?,
          next_action              = ?,
          lead_stage               = ?,
          source_listing_id        = ?,
          lifecycle_stage          = ?,
          qualification_status     = ?,
          is_archived              = ?,
          updated_by_assistant     = ?,
          assistant_assignment_id  = ?,
          updated_at               = datetime('now')
          WHERE id = ? AND tenant_id = ? AND (? = 0 OR tags IS ?) AND (${activeTags.sql}) AND (?=1 OR assigned_to=?) AND assigned_to IS ?`)
        .bind(
          getVal('firstName', existing.first_name),
          getVal('lastName', existing.last_name),
          body.legalName !== undefined ? 1 : 0, legalName,
          getVal('email', existing.email),
          getVal('phone', existing.phone),
          getVal('type', existing.type),
          getVal('status', existing.status),
          getVal('source', existing.source),
          getVal('notes', existing.notes),
          body.tags !== undefined ? 1 : 0, tagsValue,
          getVal('address', existing.address),
          assignedToValue,
          getVal('timeline', existing.timeline),
          getVal('budgetMin', existing.budget_min),
          getVal('budgetMax', existing.budget_max),
          getVal('financingReadiness', existing.financing_readiness),
          getVal('moveDate', existing.move_date),
          getVal('sellerMotivation', existing.seller_motivation),
          getVal('representationStatus', existing.representation_status),
          getVal('urgency', existing.urgency),
          getVal('preferredContactMethod', existing.preferred_contact_method),
          getVal('language', existing.language),
          getVal('nextFollowUpDate', existing.next_follow_up_date),
          getVal('nextAction', existing.next_action),
          getVal('leadStage', existing.lead_stage),
          getVal('sourceListingId', existing.source_listing_id),
          nextLifecycleStage,
          nextQualificationStatus,
          isArchivedValue,
          updatedByAssistant, ctx.isAssistant ? ctx.assignmentId : null,
          contactMatch[1], ctx.tenantId, tags !== undefined ? 1 : 0, existing.tags, ...activeTags.args, ['admin','broker'].includes(ctx.role)?1:0, effectiveUserId,existing.assigned_to,
        )
      const contactUpdate = assignedToValue === existing.assigned_to ? await writeContact.run() :
        (await env.DB.batch([writeContact,env.DB.prepare(`INSERT INTO directory_events(tenant_id,card_id,actor_id,action,detail)
          SELECT ?,?,?, 'Reassigned', ? WHERE changes() > 0`)
          .bind(ctx.tenantId,contactMatch[1],ctx.userId,(existing.assigned_to||'Unassigned')+' → '+(assignedToValue||'Unassigned'))]))[0]
      if (!contactUpdate.meta.changes) return err('Contact changed in another session. Refresh and try again.', 409)

      // Audit log for delegated update
      if (ctx.isAssistant && Object.keys(fieldChanges).length > 0) {
        const auditId = newId()
        await env.DB.prepare(`
          INSERT INTO contact_audit_log (id, contact_id, tenant_id, user_id, acted_as_assistant_for, assistant_assignment_id, action, field_changes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'update', ?, datetime('now'))
        `).bind(auditId, contactMatch[1], ctx.tenantId, ctx.userId, ctx.principalId!, ctx.assignmentId!, JSON.stringify(fieldChanges)).run()
      }

      if (body.notes !== undefined && body.notes !== existing.notes && body.notes) {
        const activityId = `act_${newId().replace(/-/g, '').slice(0, 12)}`
        await env.DB.prepare(`
          INSERT INTO contact_activities (id, contact_id, tenant_id, user_id, type, title, body, occurred_at)
          VALUES (?, ?, ?, ?, 'note', 'Note Updated', ?, datetime('now'))
        `).bind(activityId, contactMatch[1], ctx.tenantId, ctx.isAssistant ? ctx.principalId! : ctx.userId, body.notes).run()
      }

      const updated = await env.DB
        .prepare('SELECT * FROM contacts WHERE id = ?')
        .bind(contactMatch[1])
        .first<ContactRow>()

      return ok({ contact: formatContact(updated!) })
    }

    // ── Merge Contacts ──────────────────────────────────────────────────
    // POST /api/contacts/merge
    if (path === '/api/contacts/merge' && method === 'POST') {
      const body = await request.json<{ targetId?: string; sourceId?: string }>()
      if (!body.targetId || !body.sourceId) return err('targetId and sourceId are required', 400)
      if (body.targetId === body.sourceId) return err('Cannot merge contact into itself', 400)

      const target = await env.DB
        .prepare('SELECT * FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(body.targetId, ctx.tenantId)
        .first<ContactRow>()
      const source = await env.DB
        .prepare('SELECT * FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(body.sourceId, ctx.tenantId)
        .first<ContactRow>()

      if (!target || !source) return err('One or both contacts not found', 404)

      const actId = `act_${newId().replace(/-/g, '').slice(0, 12)}`
      await env.DB.batch([
        env.DB.prepare('UPDATE contact_activities SET contact_id = ? WHERE contact_id = ? AND tenant_id = ?')
          .bind(target.id, source.id, ctx.tenantId),
        env.DB.prepare('UPDATE OR IGNORE mailing_list_members SET contact_id = ? WHERE contact_id = ? AND tenant_id = ?')
          .bind(target.id, source.id, ctx.tenantId),
        env.DB.prepare("UPDATE contacts SET legal_name = (SELECT legal_name FROM contacts WHERE id = ? AND tenant_id = ?), updated_at = datetime('now') WHERE id = ? AND tenant_id = ? AND legal_name IS NULL")
          .bind(source.id, ctx.tenantId, target.id, ctx.tenantId),
        env.DB.prepare("UPDATE contacts SET is_active = 0, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
          .bind(source.id, ctx.tenantId),
        env.DB.prepare('INSERT INTO contact_activities (id, contact_id, tenant_id, user_id, type, title, body, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(actId, target.id, ctx.tenantId, ctx.userId, 'note', 'Merged Contact Record', `Merged data from duplicate contact ${source.first_name} ${source.last_name} (${source.email || source.phone || 'No direct info'}).`, new Date().toISOString()),
      ])

      return ok({ merged: true, targetId: target.id })
    }

    // ── Convert Lead to Deal ──────────────────────────────────────────────
    // POST /api/contacts/:id/convert-to-deal
    const convertMatch = path.match(/^\/api\/contacts\/([^/]+)\/convert-to-deal$/)
    if (convertMatch && method === 'POST') {
      const contactId = convertMatch[1]
      const contact = await env.DB
        .prepare('SELECT * FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(contactId, ctx.tenantId)
        .first<ContactRow>()

      if (!contact) return err('Contact not found', 404)

      const body = await request.json<{ dealName?: string; price?: number; type?: string; creation_request_id?: string; allow_duplicate?: boolean }>()
      if (!validCreationRequestId(body.creation_request_id)) return err('Invalid creation request ID',400)
      const dealId = await creationId('deal',ctx.tenantId,ctx.userId,body.creation_request_id)
      const dealName = body.dealName || `${contact.first_name} ${contact.last_name} — Deal`
      const price = body.price || contact.budget_max || 500000
      const dealType = body.type === 'lease' ? 'lease' : 'sale'
      const replay = await env.DB.prepare('SELECT id FROM transactions WHERE id=? AND tenant_id=? AND assigned_to=?').bind(dealId,ctx.tenantId,ctx.userId).first()
      if (replay) return ok({dealId,dealName,reused:true})
      const filter = dealDuplicateFilter(ctx.tenantId,ctx.userId,ctx.role,{name:dealName,type:dealType})
      if (body.allow_duplicate !== true) {
        const matches = await dealDuplicates(env.DB,filter)
        if (matches.length) return duplicateResponse(matches,'deal')
      }
      const writes = [env.DB.prepare(`INSERT INTO transactions(id,tenant_id,assigned_to,name,type,status,price,created_at,updated_at)
        SELECT ?,?,?,?,?,'lead',?,datetime('now'),datetime('now')
        WHERE ?=1 OR NOT EXISTS(SELECT 1 FROM transactions t WHERE ${filter.sql}) ON CONFLICT(id) DO NOTHING`)
        .bind(dealId,ctx.tenantId,ctx.userId,dealName,dealType,price,body.allow_duplicate===true?1:0,...filter.params),
        env.DB.prepare(`INSERT OR IGNORE INTO transaction_parties(id,tenant_id,transaction_id,contact_id,role)
          SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM transactions WHERE id=? AND tenant_id=?)`)
          .bind(`${dealId}:party`,ctx.tenantId,dealId,contactId,contact.type==='seller'?'seller':'buyer',dealId,ctx.tenantId),
        env.DB.prepare(`UPDATE contacts SET lead_stage='converted',qualification_status='qualified',status='active',updated_at=datetime('now')
          WHERE id=? AND tenant_id=? AND EXISTS(SELECT 1 FROM transactions WHERE id=? AND tenant_id=?)`)
          .bind(contactId,ctx.tenantId,dealId,ctx.tenantId),
        env.DB.prepare(`INSERT OR IGNORE INTO contact_activities(id,contact_id,tenant_id,user_id,type,title,body,occurred_at)
          SELECT ?,?,?,?,'note','Converted to Active Deal',?,? WHERE EXISTS(SELECT 1 FROM transactions WHERE id=? AND tenant_id=?)`)
          .bind(`${dealId}:converted`,contactId,ctx.tenantId,ctx.userId,`Lead converted into transaction deal "${dealName}".`,new Date().toISOString(),dealId,ctx.tenantId),
      ]
      const result = await env.DB.batch(writes)
      if (result[0].meta.changes===0) {
        const replay = await env.DB.prepare('SELECT id FROM transactions WHERE id=? AND tenant_id=? AND assigned_to=?').bind(dealId,ctx.tenantId,ctx.userId).first()
        if (replay) return ok({dealId,dealName,reused:true})
        return duplicateResponse(await dealDuplicates(env.DB,filter),'deal')
      }
      return ok({dealId,dealName})
    }

    // ── Delete contact (soft) ─────────────────────────────────────────────
    // DELETE /api/contacts/:id
    if (contactMatch && method === 'DELETE') {
      if (ctx.isAssistant) {
        return err('Forbidden: assistants cannot delete contacts', 403)
      }
      const existing = await env.DB
        .prepare('SELECT id, assigned_to FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')
        .bind(contactMatch[1], ctx.tenantId)
        .first<{ id: string; assigned_to: string | null }>()
      if (!existing) return err('Contact not found', 404)
      if (!['admin','broker'].includes(ctx.role) && existing.assigned_to !== ctx.userId) {
        return err('Contact not found', 404)
      }

      await env.DB
        .prepare('UPDATE contacts SET is_active = 0, updated_at = datetime(\'now\') WHERE id = ? AND tenant_id = ?')
        .bind(contactMatch[1], ctx.tenantId)
        .run()

      return ok({ message: 'Contact deleted' })
    }

    // ── Activities ────────────────────────────────────────────────────────
    // POST /api/contacts/:id/activities
    const actMatch = path.match(/^\/api\/contacts\/([^/]+)\/activities$/)
    if (actMatch && method === 'POST') {
      const contactId = actMatch[1]
      const contact = await env.DB
        .prepare(`SELECT id FROM contacts WHERE id = ? AND tenant_id = ? AND is_active=1${assignmentFilter}`)
        .bind(contactId, ctx.tenantId,...assignmentArgs)
        .first()
      if (!contact) return err('Contact not found', 404)

      const body = await request.json<{ type?: string; title: string; body?: string; occurredAt?: string }>()
      if (!body.title) return err('Title is required')

      const id = `act_${newId().replace(/-/g, '').slice(0, 12)}`
      await env.DB
        .prepare('INSERT INTO contact_activities (id, contact_id, tenant_id, user_id, type, title, body, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, contactId, ctx.tenantId, ctx.userId, body.type ?? 'note', body.title, body.body ?? null, body.occurredAt ?? new Date().toISOString())
        .run()

      return json({ success: true, data: { id, type: body.type ?? 'note', title: body.title } }, 201)
    }

    return err('CRM endpoint not found', 404)
  },
}
