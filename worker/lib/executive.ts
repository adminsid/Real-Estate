import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'
import { newId } from './crypto'
import {
  EXECUTIVE_KPI_DEFINITIONS,
  businessDaysBetween,
  computeKpiStatus,
  parseQuarterKey,
  type ExecutiveAudit,
  type ExecutiveComplaint,
  type ExecutiveDecision,
  type ExecutiveKpiItem,
  type ExecutiveLiveContext,
  type ExecutiveScorecardResponse,
  type ExecutiveSnapshot,
} from '../../src/domain/executive'
import { CURRENT_SOP_REVISION } from '../../src/domain/hr-org'

const respond = (data: unknown, status = 200) =>
  Response.json(status < 400 ? { success: true, data } : { success: false, error: data }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })

function isoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null
}

function emptyAudit(quarterKey: string): ExecutiveAudit {
  return {
    quarter_key: quarterKey,
    files_score: 0,
    files_notes: null,
    licensing_score: 0,
    licensing_notes: null,
    advertising_score: 0,
    advertising_notes: null,
    ledger_score: 0,
    ledger_notes: null,
    total_score: 0,
    status: 'draft',
    signed_by_name: null,
    signed_at: null,
    updated_at: null,
  }
}

async function computeScorecard(
  db: D1Database,
  tenantId: string,
  rawQuarter?: string | null
): Promise<ExecutiveScorecardResponse> {
  const q = parseQuarterKey(rawQuarter)
  const yearStart = `${q.year}-01-01`
  const yearEnd = `${q.year}-12-31T23:59:59Z`
  const qEndTs = `${q.end}T23:59:59Z`

  const [
    kpiRows,
    decisionsRes,
    complaintsRes,
    auditRow,
    snapshotsRes,
    dealsAgg,
    clientsAgg,
    hrAgg,
    networkAgg,
    campaignsAgg,
  ] = await Promise.all([
    db
      .prepare('SELECT * FROM executive_kpi_entries WHERE tenant_id = ? AND quarter_key = ?')
      .bind(tenantId, q.quarterKey)
      .all<{
        kpi_key: string
        actual_value: number | null
        target_value: number | null
        status_override: 'on_track' | 'at_risk' | 'off_track' | null
        owner_name: string | null
        source_note: string | null
        commentary: string | null
        updated_at: string | null
      }>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT * FROM executive_decisions
         WHERE tenant_id = ? AND quarter_key = ?
         ORDER BY
           CASE status WHEN 'needs_decision' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'decided' THEN 2 ELSE 3 END,
           CASE priority WHEN 'high' THEN 0 ELSE 1 END,
           COALESCE(due_date, '9999-12-31') ASC,
           created_at DESC`
      )
      .bind(tenantId, q.quarterKey)
      .all<ExecutiveDecision>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT * FROM executive_complaints
         WHERE tenant_id = ? AND quarter_key = ?
         ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, opened_at DESC`
      )
      .bind(tenantId, q.quarterKey)
      .all<ExecutiveComplaint>()
      .catch(() => ({ results: [] })),
    db
      .prepare('SELECT * FROM executive_audits WHERE tenant_id = ? AND quarter_key = ?')
      .bind(tenantId, q.quarterKey)
      .first<ExecutiveAudit>()
      .catch(() => null),
    db
      .prepare(
        `SELECT * FROM executive_quarterly_snapshots
         WHERE tenant_id = ?
         ORDER BY quarter_key DESC, snapshot_version DESC
         LIMIT 20`
      )
      .bind(tenantId)
      .all<ExecutiveSnapshot>()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT
          COUNT(*) AS closed_count,
          COALESCE(SUM(COALESCE(price, 0)), 0) AS closed_volume,
          COALESCE(SUM(COALESCE(commission_amount, 0)), 0) AS closed_commission,
          SUM(CASE WHEN target_close_date IS NOT NULL AND TRIM(target_close_date) != '' THEN 1 ELSE 0 END) AS measured_on_time,
          SUM(CASE WHEN target_close_date IS NOT NULL AND TRIM(target_close_date) != ''
            AND COALESCE(actual_close_date, closing_date) <= target_close_date THEN 1 ELSE 0 END) AS on_time_count
         FROM transactions
         WHERE tenant_id = ? AND COALESCE(is_active, 1) = 1 AND status = 'closed'
           AND COALESCE(actual_close_date, closing_date) >= ?
           AND COALESCE(actual_close_date, closing_date) <= ?`
      )
      .bind(tenantId, q.start, qEndTs)
      .first<Record<string, number | null>>()
      .catch(() => null),
    db
      .prepare(
        `SELECT COUNT(*) AS new_clients
         FROM contacts
         WHERE tenant_id = ? AND COALESCE(is_active, 1) = 1 AND COALESCE(is_archived, 0) = 0
           AND created_at >= ? AND created_at <= ?
           AND (COALESCE(lifecycle_stage, '') IN ('active_client', 'past_client') OR COALESCE(status, '') IN ('client', 'active_client', 'closed'))`
      )
      .bind(tenantId, q.start, qEndTs)
      .first<{ new_clients: number | null }>()
      .catch(() => null),
    db
      .prepare(
        `SELECT
          SUM(CASE WHEN u.is_active = 1 AND u.role IN ('salesperson', 'broker') THEN 1 ELSE 0 END) AS training_eligible,
          SUM(CASE WHEN u.is_active = 1 AND u.role IN ('salesperson', 'broker') AND COALESCE(p.training_year_completed, 0) >= ? THEN 1 ELSE 0 END) AS training_completed,
          SUM(CASE WHEN u.role IN ('admin', 'broker', 'salesperson', 'assistant') AND u.is_active = 1 THEN 1 ELSE 0 END) AS active_team,
          SUM(CASE WHEN u.role IN ('admin', 'broker', 'salesperson', 'assistant') AND (u.is_active = 1 OR COALESCE(p.offboarding_status, '') IN ('in_progress', 'complete')) THEN 1 ELSE 0 END) AS retention_base,
          SUM(CASE WHEN u.is_active = 1 AND p.dos_status IN ('missing_from_dos', 'license_mismatch') THEN 1 ELSE 0 END) AS dos_drift,
          SUM(CASE WHEN u.is_active = 1 AND (p.dos_status = 'expired' OR (u.license_expiration_date IS NOT NULL AND u.license_expiration_date < date('now'))) THEN 1 ELSE 0 END) AS expired_licenses,
          SUM(CASE WHEN u.is_active = 1 AND u.role IN ('salesperson', 'broker', 'assistant') AND COALESCE(p.sop_revision_ack, '') != ? THEN 1 ELSE 0 END) AS missing_sop
         FROM users u
         LEFT JOIN hr_member_profiles p ON p.user_id = u.id AND p.tenant_id = u.tenant_id
         WHERE u.tenant_id = ?`
      )
      .bind(q.year, CURRENT_SOP_REVISION, tenantId)
      .first<Record<string, number | null>>()
      .catch(() => null),
    db
      .prepare(
        `SELECT COUNT(*) AS partnerships
         FROM network_connections
         WHERE tenant_id = ? AND connected_at >= ? AND connected_at <= ?`
      )
      .bind(tenantId, yearStart, yearEnd)
      .first<{ partnerships: number | null }>()
      .catch(() => null),
    db
      .prepare(
        `SELECT COUNT(*) AS campaigns
         FROM marketing_campaigns
         WHERE tenant_id = ? AND status != 'draft' AND created_at >= ? AND created_at <= ?`
      )
      .bind(tenantId, q.start, qEndTs)
      .first<{ campaigns: number | null }>()
      .catch(() => null),
  ])

  const entriesByKey = new Map((kpiRows.results || []).map((row) => [row.kpi_key, row]))
  const complaints = complaintsRes.results || []
  const resolvedComplaints = complaints.filter((c) => c.status === 'resolved')
  const openComplaints = complaints.filter((c) => c.status === 'open')
  const withinSlaCount = resolvedComplaints.filter((c) => c.within_sla === 1).length
  const breachedComplaintsCount = resolvedComplaints.filter((c) => c.within_sla === 0).length

  const closedDealsCount = Number(dealsAgg?.closed_count || 0)
  const measuredOnTimeCount = Number(dealsAgg?.measured_on_time || 0)
  const onTimeCount = Number(dealsAgg?.on_time_count || 0)
  const trainingEligible = Number(hrAgg?.training_eligible || 0)
  const trainingCompleted = Number(hrAgg?.training_completed || 0)
  const activeTeam = Number(hrAgg?.active_team || 0)
  const retentionBase = Number(hrAgg?.retention_base || 0)

  const autoValues: Record<string, { value: number | null; detail: string | null }> = {
    new_clients_quarterly: {
      value: clientsAgg ? Number(clientsAgg.new_clients || 0) : null,
      detail: clientsAgg ? `${Number(clientsAgg.new_clients || 0)} CRM clients in ${q.quarterKey}` : null,
    },
    on_time_transactions: {
      value:
        measuredOnTimeCount > 0 ? Math.round((onTimeCount / measuredOnTimeCount) * 1000) / 10 : null,
      detail:
        measuredOnTimeCount > 0
          ? `${onTimeCount}/${measuredOnTimeCount} closed deals on/before target date (${closedDealsCount} closed total)`
          : `${closedDealsCount} closed deals in ${q.quarterKey} (add target close dates to score)`,
    },
    complaint_resolution_sla: {
      value:
        complaints.length === 0
          ? 100
          : resolvedComplaints.length > 0
            ? Math.round((withinSlaCount / resolvedComplaints.length) * 1000) / 10
            : 0,
      detail:
        complaints.length === 0
          ? '0 complaints logged this quarter'
          : `${withinSlaCount}/${resolvedComplaints.length} resolved ≤1 business day (${openComplaints.length} open)`,
    },
    key_employee_retention: {
      value: retentionBase > 0 ? Math.round((activeTeam / retentionBase) * 1000) / 10 : null,
      detail: retentionBase > 0 ? `${activeTeam}/${retentionBase} active team retained` : null,
    },
    agent_training_completion: {
      value:
        trainingEligible > 0 ? Math.round((trainingCompleted / trainingEligible) * 1000) / 10 : null,
      detail:
        trainingEligible > 0
          ? `${trainingCompleted}/${trainingEligible} licensed agents logged training in ${q.year}`
          : null,
    },
    strategic_partnerships: {
      value: networkAgg ? Number(networkAgg.partnerships || 0) : null,
      detail: networkAgg ? `${Number(networkAgg.partnerships || 0)} Network connections added in ${q.year}` : null,
    },
    marketing_campaigns_quarterly: {
      value: campaignsAgg ? Number(campaignsAgg.campaigns || 0) : null,
      detail: campaignsAgg ? `${Number(campaignsAgg.campaigns || 0)} launched campaigns in ${q.quarterKey}` : null,
    },
    quarterly_compliance_audit: {
      value: auditRow ? Number(auditRow.total_score) : null,
      detail: auditRow
        ? `${auditRow.total_score}/100 (${auditRow.status === 'signed_off' ? 'Signed off' : 'Draft'})`
        : 'Not scored yet for this quarter',
    },
  }

  const kpis: ExecutiveKpiItem[] = EXECUTIVE_KPI_DEFINITIONS.map((def) => {
    const entry = entriesByKey.get(def.key)
    const auto = autoValues[def.key] || { value: null, detail: null }
    const target = entry?.target_value ?? def.target
    const manualValue = entry?.actual_value ?? null
    const effectiveValue = manualValue !== null ? manualValue : auto.value
    const status = computeKpiStatus(effectiveValue, target, entry?.status_override)

    return {
      key: def.key,
      pillar: def.pillar,
      label: def.label,
      target,
      unit: def.unit,
      cadence: def.cadence,
      sourceKind: def.sourceKind,
      sourceLabel: def.sourceLabel,
      autoValue: auto.value,
      manualValue,
      effectiveValue,
      autoDetail: auto.detail,
      status,
      statusOverride: entry?.status_override || null,
      ownerName: entry?.owner_name || def.defaultOwner,
      sourceNote: entry?.source_note || null,
      commentary: entry?.commentary || null,
      updatedAt: entry?.updated_at || null,
    }
  })

  const summary = {
    onTrack: kpis.filter((k) => k.status === 'on_track').length,
    atRisk: kpis.filter((k) => k.status === 'at_risk').length,
    offTrack: kpis.filter((k) => k.status === 'off_track').length,
    pending: kpis.filter((k) => k.status === 'pending').length,
    total: kpis.length,
  }

  const liveContext: ExecutiveLiveContext = {
    closedDealsCount,
    closedVolume: Number(dealsAgg?.closed_volume || 0),
    closedCommission: Number(dealsAgg?.closed_commission || 0),
    onTimeCount,
    measuredOnTimeCount,
    hrDosDrift: Number(hrAgg?.dos_drift || 0),
    hrExpiredLicenses: Number(hrAgg?.expired_licenses || 0),
    hrMissingSop: Number(hrAgg?.missing_sop || 0),
    openComplaintsCount: openComplaints.length,
    breachedComplaintsCount,
  }

  return {
    quarterKey: q.quarterKey,
    quarterRange: { start: q.start, end: q.end, year: q.year, quarter: q.quarter },
    kpis,
    summary,
    decisions: decisionsRes.results || [],
    complaints,
    audit: auditRow || emptyAudit(q.quarterKey),
    snapshots: snapshotsRes.results || [],
    liveContext,
  }
}

export async function handleExecutive(
  request: Request,
  db: D1Database,
  session: AuthSession,
  canWrite: boolean
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method

  // GET /api/executive/scorecard?quarter=2026-Q4
  if (path === '/api/executive/scorecard' && method === 'GET') {
    const data = await computeScorecard(db, session.tenantId, url.searchParams.get('quarter'))
    return respond(data)
  }

  // PUT /api/executive/kpis/:kpiKey
  const kpiMatch = path.match(/^\/api\/executive\/kpis\/([^/]+)$/)
  if (kpiMatch && method === 'PUT') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const kpiKey = kpiMatch[1]
    if (!EXECUTIVE_KPI_DEFINITIONS.some((d) => d.key === kpiKey)) {
      return respond('Unknown KPI key', 404)
    }
    const body = await request.json<{
      quarterKey?: string
      actualValue?: number | null
      targetValue?: number | null
      statusOverride?: 'on_track' | 'at_risk' | 'off_track' | null
      ownerName?: string | null
      sourceNote?: string | null
      commentary?: string | null
    }>()
    const q = parseQuarterKey(body.quarterKey)
    const actualValue =
      body.actualValue === null || body.actualValue === undefined
        ? null
        : Number(body.actualValue)
    if (actualValue !== null && !Number.isFinite(actualValue)) {
      return respond('Actual value must be a valid number', 400)
    }
    const targetValue =
      body.targetValue === null || body.targetValue === undefined
        ? null
        : Number(body.targetValue)
    if (targetValue !== null && !Number.isFinite(targetValue)) {
      return respond('Target value must be a valid number', 400)
    }
    const statusOverride =
      body.statusOverride && ['on_track', 'at_risk', 'off_track'].includes(body.statusOverride)
        ? body.statusOverride
        : null

    const id = `ekpi_${newId().replace(/-/g, '').slice(0, 12)}`
    await db
      .prepare(
        `INSERT INTO executive_kpi_entries (
          id, tenant_id, quarter_key, kpi_key, actual_value, target_value, status_override,
          owner_name, source_note, commentary, updated_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(tenant_id, quarter_key, kpi_key) DO UPDATE SET
          actual_value = excluded.actual_value,
          target_value = excluded.target_value,
          status_override = excluded.status_override,
          owner_name = excluded.owner_name,
          source_note = excluded.source_note,
          commentary = excluded.commentary,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')`
      )
      .bind(
        id,
        session.tenantId,
        q.quarterKey,
        kpiKey,
        actualValue,
        targetValue,
        statusOverride,
        body.ownerName?.trim() || null,
        body.sourceNote?.trim() || null,
        body.commentary?.trim() || null,
        session.userId
      )
      .run()
    return respond({ updated: true, quarterKey: q.quarterKey, kpiKey })
  }

  // POST /api/executive/decisions
  if (path === '/api/executive/decisions' && method === 'POST') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const body = await request.json<{
      quarterKey?: string
      title?: string
      context?: string | null
      ownerName?: string
      dueDate?: string | null
      priority?: 'high' | 'normal'
    }>()
    const title = body.title?.trim()
    if (!title) return respond('Decision title is required', 400)
    const q = parseQuarterKey(body.quarterKey)
    const id = `edec_${newId().replace(/-/g, '').slice(0, 12)}`
    await db
      .prepare(
        `INSERT INTO executive_decisions (
          id, tenant_id, quarter_key, title, context, owner_name, due_date, priority, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'needs_decision', ?)`
      )
      .bind(
        id,
        session.tenantId,
        q.quarterKey,
        title,
        body.context?.trim() || null,
        body.ownerName?.trim() || 'CEO',
        isoDate(body.dueDate),
        body.priority === 'high' ? 'high' : 'normal',
        session.userId
      )
      .run()
    const decision = await db
      .prepare('SELECT * FROM executive_decisions WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveDecision>()
    return respond({ decision }, 201)
  }

  // PATCH / DELETE /api/executive/decisions/:id
  const decMatch = path.match(/^\/api\/executive\/decisions\/([^/]+)$/)
  if (decMatch && method === 'PATCH') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const id = decMatch[1]
    const existing = await db
      .prepare('SELECT * FROM executive_decisions WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveDecision>()
    if (!existing) return respond('Decision item not found', 404)
    const body = await request.json<{
      status?: 'needs_decision' | 'in_progress' | 'decided' | 'deferred'
      resolutionNote?: string | null
      priority?: 'high' | 'normal'
      dueDate?: string | null
      ownerName?: string
    }>()
    const nextStatus =
      body.status && ['needs_decision', 'in_progress', 'decided', 'deferred'].includes(body.status)
        ? body.status
        : existing.status
    const becameDecided = nextStatus === 'decided' && existing.status !== 'decided'
    await db
      .prepare(
        `UPDATE executive_decisions SET
          status = ?,
          resolution_note = ?,
          priority = ?,
          due_date = ?,
          owner_name = ?,
          decided_by = CASE WHEN ? = 1 THEN ? ELSE decided_by END,
          decided_at = CASE WHEN ? = 1 THEN datetime('now') ELSE decided_at END,
          updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        nextStatus,
        body.resolutionNote === undefined ? existing.resolution_note : body.resolutionNote?.trim() || null,
        body.priority === 'high' || body.priority === 'normal' ? body.priority : existing.priority,
        body.dueDate === undefined ? existing.due_date : isoDate(body.dueDate),
        body.ownerName?.trim() || existing.owner_name,
        becameDecided ? 1 : 0,
        session.userId,
        becameDecided ? 1 : 0,
        id,
        session.tenantId
      )
      .run()
    const decision = await db
      .prepare('SELECT * FROM executive_decisions WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveDecision>()
    return respond({ decision })
  }

  if (decMatch && method === 'DELETE') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    await db
      .prepare('DELETE FROM executive_decisions WHERE id = ? AND tenant_id = ?')
      .bind(decMatch[1], session.tenantId)
      .run()
    return respond({ deleted: true })
  }

  // POST /api/executive/complaints
  if (path === '/api/executive/complaints' && method === 'POST') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const body = await request.json<{
      quarterKey?: string
      clientName?: string
      subject?: string
      ownerName?: string
      openedAt?: string
      resolvedAt?: string | null
      resolutionSummary?: string | null
    }>()
    const clientName = body.clientName?.trim()
    const subject = body.subject?.trim()
    if (!clientName || !subject) return respond('Client name and subject are required', 400)
    const q = parseQuarterKey(body.quarterKey)
    const openedAt = isoDate(body.openedAt) || new Date().toISOString().slice(0, 10)
    const resolvedAt = body.resolvedAt ? isoDate(body.resolvedAt) : null
    const withinSla = resolvedAt ? (businessDaysBetween(openedAt, resolvedAt) <= 1 ? 1 : 0) : null
    const status = resolvedAt ? 'resolved' : 'open'
    const id = `ecmp_${newId().replace(/-/g, '').slice(0, 12)}`

    await db
      .prepare(
        `INSERT INTO executive_complaints (
          id, tenant_id, quarter_key, client_name, subject, owner_name, opened_at,
          resolved_at, within_sla, status, resolution_summary, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        q.quarterKey,
        clientName,
        subject,
        body.ownerName?.trim() || 'CEO',
        openedAt,
        resolvedAt,
        withinSla,
        status,
        body.resolutionSummary?.trim() || null,
        session.userId
      )
      .run()
    const complaint = await db
      .prepare('SELECT * FROM executive_complaints WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveComplaint>()
    return respond({ complaint }, 201)
  }

  // PATCH /api/executive/complaints/:id
  const cmpMatch = path.match(/^\/api\/executive\/complaints\/([^/]+)$/)
  if (cmpMatch && method === 'PATCH') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const id = cmpMatch[1]
    const existing = await db
      .prepare('SELECT * FROM executive_complaints WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveComplaint>()
    if (!existing) return respond('Complaint not found', 404)
    const body = await request.json<{
      resolvedAt?: string | null
      status?: 'open' | 'resolved'
      resolutionSummary?: string | null
    }>()
    const nextStatus = body.status === 'resolved' || body.resolvedAt ? 'resolved' : 'open'
    const resolvedAt =
      nextStatus === 'resolved'
        ? isoDate(body.resolvedAt) || existing.resolved_at || new Date().toISOString().slice(0, 10)
        : null
    const withinSla = resolvedAt
      ? businessDaysBetween(existing.opened_at, resolvedAt) <= 1
        ? 1
        : 0
      : null

    await db
      .prepare(
        `UPDATE executive_complaints SET
          resolved_at = ?, within_sla = ?, status = ?, resolution_summary = ?, updated_at = datetime('now')
         WHERE id = ? AND tenant_id = ?`
      )
      .bind(
        resolvedAt,
        withinSla,
        nextStatus,
        body.resolutionSummary === undefined
          ? existing.resolution_summary
          : body.resolutionSummary?.trim() || null,
        id,
        session.tenantId
      )
      .run()
    const complaint = await db
      .prepare('SELECT * FROM executive_complaints WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveComplaint>()
    return respond({ complaint })
  }

  // PUT /api/executive/audit
  if (path === '/api/executive/audit' && method === 'PUT') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const body = await request.json<{
      quarterKey?: string
      filesScore?: number
      filesNotes?: string | null
      licensingScore?: number
      licensingNotes?: string | null
      advertisingScore?: number
      advertisingNotes?: string | null
      ledgerScore?: number
      ledgerNotes?: string | null
      status?: 'draft' | 'signed_off'
    }>()
    const clamp25 = (n: unknown) => Math.max(0, Math.min(25, Math.round(Number(n) || 0)))
    const q = parseQuarterKey(body.quarterKey)
    const filesScore = clamp25(body.filesScore)
    const licensingScore = clamp25(body.licensingScore)
    const advertisingScore = clamp25(body.advertisingScore)
    const ledgerScore = clamp25(body.ledgerScore)
    const totalScore = filesScore + licensingScore + advertisingScore + ledgerScore
    const status = body.status === 'signed_off' ? 'signed_off' : 'draft'

    const actor = await db
      .prepare('SELECT name FROM users WHERE id = ? AND tenant_id = ?')
      .bind(session.userId, session.tenantId)
      .first<{ name: string }>()
    const id = `eaud_${newId().replace(/-/g, '').slice(0, 12)}`
    const signedAt = status === 'signed_off' ? new Date().toISOString() : null

    await db
      .prepare(
        `INSERT INTO executive_audits (
          id, tenant_id, quarter_key, files_score, files_notes, licensing_score, licensing_notes,
          advertising_score, advertising_notes, ledger_score, ledger_notes, total_score, status,
          signed_by, signed_by_name, signed_at, updated_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(tenant_id, quarter_key) DO UPDATE SET
          files_score = excluded.files_score,
          files_notes = excluded.files_notes,
          licensing_score = excluded.licensing_score,
          licensing_notes = excluded.licensing_notes,
          advertising_score = excluded.advertising_score,
          advertising_notes = excluded.advertising_notes,
          ledger_score = excluded.ledger_score,
          ledger_notes = excluded.ledger_notes,
          total_score = excluded.total_score,
          status = excluded.status,
          signed_by = CASE WHEN excluded.status = 'signed_off' THEN excluded.signed_by ELSE executive_audits.signed_by END,
          signed_by_name = CASE WHEN excluded.status = 'signed_off' THEN excluded.signed_by_name ELSE executive_audits.signed_by_name END,
          signed_at = CASE WHEN excluded.status = 'signed_off' THEN excluded.signed_at ELSE executive_audits.signed_at END,
          updated_by = excluded.updated_by,
          updated_at = datetime('now')`
      )
      .bind(
        id,
        session.tenantId,
        q.quarterKey,
        filesScore,
        body.filesNotes?.trim() || null,
        licensingScore,
        body.licensingNotes?.trim() || null,
        advertisingScore,
        body.advertisingNotes?.trim() || null,
        ledgerScore,
        body.ledgerNotes?.trim() || null,
        totalScore,
        status,
        status === 'signed_off' ? session.userId : null,
        status === 'signed_off' ? actor?.name || 'Broker of Record' : null,
        signedAt,
        session.userId
      )
      .run()

    const audit = await db
      .prepare('SELECT * FROM executive_audits WHERE tenant_id = ? AND quarter_key = ?')
      .bind(session.tenantId, q.quarterKey)
      .first<ExecutiveAudit>()
    return respond({ audit })
  }

  // POST /api/executive/snapshots — Freeze an immutable quarterly review pack
  if (path === '/api/executive/snapshots' && method === 'POST') {
    if (!canWrite) return respond('Executive write permission is required', 403)
    const body = await request.json<{
      quarterKey?: string
      executiveSummary?: string
      whatChanged?: string
      prioritiesNextQuarter?: string
      kpiDefinitions?: {
        newClientRule?: string
        marketShareGeography?: string
        onTimeClockRule?: string
      }
    }>()
    const q = parseQuarterKey(body.quarterKey)
    const live = await computeScorecard(db, session.tenantId, q.quarterKey)
    const actor = await db
      .prepare('SELECT name FROM users WHERE id = ? AND tenant_id = ?')
      .bind(session.userId, session.tenantId)
      .first<{ name: string }>()
    const latestVer = await db
      .prepare(
        'SELECT MAX(snapshot_version) AS v FROM executive_quarterly_snapshots WHERE tenant_id = ? AND quarter_key = ?'
      )
      .bind(session.tenantId, q.quarterKey)
      .first<{ v: number | null }>()
    const nextVersion = Number(latestVer?.v || 0) + 1
    const id = `esnp_${newId().replace(/-/g, '').slice(0, 12)}`
    const frozenPayload = {
      quarterKey: live.quarterKey,
      quarterRange: live.quarterRange,
      summary: live.summary,
      kpis: live.kpis,
      decisions: live.decisions,
      complaints: live.complaints,
      audit: live.audit,
      liveContext: live.liveContext,
    }

    await db
      .prepare(
        `INSERT INTO executive_quarterly_snapshots (
          id, tenant_id, quarter_key, snapshot_version, executive_summary, what_changed,
          priorities_next_quarter, kpi_definitions_json, scorecard_json, locked_by, locked_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        session.tenantId,
        q.quarterKey,
        nextVersion,
        body.executiveSummary?.trim() || '',
        body.whatChanged?.trim() || '',
        body.prioritiesNextQuarter?.trim() || '',
        JSON.stringify(body.kpiDefinitions || {}),
        JSON.stringify(frozenPayload),
        session.userId,
        actor?.name || 'CEO'
      )
      .run()

    const snapshot = await db
      .prepare('SELECT * FROM executive_quarterly_snapshots WHERE id = ? AND tenant_id = ?')
      .bind(id, session.tenantId)
      .first<ExecutiveSnapshot>()
    return respond({ snapshot }, 201)
  }

  return null
}
