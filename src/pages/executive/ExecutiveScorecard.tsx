import '../hr/hr.css'
import './executive.css'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileLock2,
  Plus,
  Printer,
  ShieldAlert,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { Layout } from '@/components/layout/Layout'
import { apiFetch } from '@/utils/api'
import {
  EXECUTIVE_KPI_DEFINITIONS,
  EXECUTIVE_PILLARS,
  currentQuarterKey,
  formatKpiValue,
  recentQuarterOptions,
  type ExecutiveAudit,
  type ExecutiveComplaint,
  type ExecutiveDecision,
  type ExecutiveKpiItem,
  type ExecutiveScorecardResponse,
  type ExecutiveSnapshot,
} from '@/domain/executive'
import { HRTabs } from '../hr/HRTabs'
import { HRDialog } from '../hr/HRDialog'

const STATUS_LABEL: Record<ExecutiveKpiItem['status'], string> = {
  on_track: 'On Track',
  at_risk: 'At Risk',
  off_track: 'Off Track',
  pending: 'Awaiting Input',
}

function formatMoney(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount || 0)
}

export function ExecutiveScorecardPage() {
  const { user, can } = useAuth()
  const { formatDate } = useWorkspaceDateTime()
  const [quarterKey, setQuarterKey] = useState(() => currentQuarterKey())
  const [tab, setTab] = useState<'scorecard' | 'audit' | 'complaints' | 'snapshots'>('scorecard')
  const [data, setData] = useState<ExecutiveScorecardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Modals / drawers
  const [selectedKpi, setSelectedKpi] = useState<ExecutiveKpiItem | null>(null)
  const [kpiForm, setKpiForm] = useState({
    actualValue: '',
    targetValue: '',
    statusOverride: '' as '' | 'on_track' | 'at_risk' | 'off_track',
    ownerName: '',
    sourceNote: '',
    commentary: '',
  })

  const [showAddDecision, setShowAddDecision] = useState(false)
  const [decisionForm, setDecisionForm] = useState({
    title: '',
    context: '',
    ownerName: 'CEO',
    dueDate: '',
    priority: 'high' as 'high' | 'normal',
  })
  const [resolvingDecision, setResolvingDecision] = useState<ExecutiveDecision | null>(null)
  const [decisionResolution, setDecisionResolution] = useState('')

  const [showAddComplaint, setShowAddComplaint] = useState(false)
  const [complaintForm, setComplaintForm] = useState({
    clientName: '',
    subject: '',
    ownerName: 'CEO',
    openedAt: new Date().toISOString().slice(0, 10),
    resolvedAt: '',
    resolutionSummary: '',
  })
  const [resolvingComplaint, setResolvingComplaint] = useState<ExecutiveComplaint | null>(null)
  const [complaintResolution, setComplaintResolution] = useState({
    resolvedAt: new Date().toISOString().slice(0, 10),
    resolutionSummary: '',
  })

  const [auditForm, setAuditForm] = useState({
    filesScore: 25,
    filesNotes: '',
    licensingScore: 25,
    licensingNotes: '',
    advertisingScore: 25,
    advertisingNotes: '',
    ledgerScore: 25,
    ledgerNotes: '',
  })

  const [showLockModal, setShowLockModal] = useState(false)
  const [lockForm, setLockForm] = useState({
    executiveSummary: '',
    whatChanged: '',
    prioritiesNextQuarter: '',
    newClientRule: 'CRM contacts entering Active/Past Client during the quarter',
    marketShareGeography: 'OneKey MLS — Queens, Brooklyn & Manhattan residential',
    onTimeClockRule: 'Deal closed on or before agreed Target Close Date',
  })
  const [viewingSnapshot, setViewingSnapshot] = useState<ExecutiveSnapshot | null>(null)

  const canRead = Boolean(user && ['admin', 'broker'].includes(user.role) && can('executive', 'read'))
  const canWrite = Boolean(user && ['admin', 'broker'].includes(user.role) && can('executive', 'write'))

  const loadScorecard = useCallback(async () => {
    if (!canRead) return
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch<ExecutiveScorecardResponse>(
        `/api/executive/scorecard?quarter=${encodeURIComponent(quarterKey)}`
      )
      setData(res)
      setAuditForm({
        filesScore: res.audit.files_score,
        filesNotes: res.audit.files_notes || '',
        licensingScore: res.audit.licensing_score,
        licensingNotes: res.audit.licensing_notes || '',
        advertisingScore: res.audit.advertising_score,
        advertisingNotes: res.audit.advertising_notes || '',
        ledgerScore: res.audit.ledger_score,
        ledgerNotes: res.audit.ledger_notes || '',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load executive scorecard.')
    } finally {
      setLoading(false)
    }
  }, [canRead, quarterKey])

  useEffect(() => {
    void loadScorecard()
  }, [loadScorecard])

  if (!canRead) {
    return (
      <Layout title="Executive Scorecard">
        <div className="p-6">
          <p className="hr-notice" role="alert">
            Executive Scorecard is restricted to CEO &amp; Principal accounts with Executive reporting permissions.
          </p>
        </div>
      </Layout>
    )
  }

  function openKpiDrawer(kpi: ExecutiveKpiItem) {
    setSelectedKpi(kpi)
    setKpiForm({
      actualValue: kpi.manualValue !== null ? String(kpi.manualValue) : '',
      targetValue: String(kpi.target),
      statusOverride: kpi.statusOverride || '',
      ownerName: kpi.ownerName || '',
      sourceNote: kpi.sourceNote || '',
      commentary: kpi.commentary || '',
    })
  }

  async function saveKpi(event: React.FormEvent) {
    event.preventDefault()
    if (!selectedKpi) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/executive/kpis/${selectedKpi.key}`, {
        method: 'PUT',
        body: JSON.stringify({
          quarterKey,
          actualValue: kpiForm.actualValue.trim() === '' ? null : Number(kpiForm.actualValue),
          targetValue: kpiForm.targetValue.trim() === '' ? null : Number(kpiForm.targetValue),
          statusOverride: kpiForm.statusOverride || null,
          ownerName: kpiForm.ownerName || null,
          sourceNote: kpiForm.sourceNote || null,
          commentary: kpiForm.commentary || null,
        }),
      })
      setSelectedKpi(null)
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update KPI.')
    } finally {
      setBusy(false)
    }
  }

  async function createDecision(event: React.FormEvent) {
    event.preventDefault()
    if (!decisionForm.title.trim()) return
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/executive/decisions', {
        method: 'POST',
        body: JSON.stringify({ ...decisionForm, quarterKey }),
      })
      setShowAddDecision(false)
      setDecisionForm({ title: '', context: '', ownerName: 'CEO', dueDate: '', priority: 'high' })
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add decision item.')
    } finally {
      setBusy(false)
    }
  }

  async function saveDecisionResolution(event: React.FormEvent) {
    event.preventDefault()
    if (!resolvingDecision) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/executive/decisions/${resolvingDecision.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'decided', resolutionNote: decisionResolution }),
      })
      setResolvingDecision(null)
      setDecisionResolution('')
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update decision.')
    } finally {
      setBusy(false)
    }
  }

  async function createComplaint(event: React.FormEvent) {
    event.preventDefault()
    if (!complaintForm.clientName.trim() || !complaintForm.subject.trim()) return
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/executive/complaints', {
        method: 'POST',
        body: JSON.stringify({ ...complaintForm, quarterKey }),
      })
      setShowAddComplaint(false)
      setComplaintForm({
        clientName: '',
        subject: '',
        ownerName: 'CEO',
        openedAt: new Date().toISOString().slice(0, 10),
        resolvedAt: '',
        resolutionSummary: '',
      })
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log complaint.')
    } finally {
      setBusy(false)
    }
  }

  async function saveComplaintResolution(event: React.FormEvent) {
    event.preventDefault()
    if (!resolvingComplaint) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/executive/complaints/${resolvingComplaint.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'resolved',
          resolvedAt: complaintResolution.resolvedAt,
          resolutionSummary: complaintResolution.resolutionSummary,
        }),
      })
      setResolvingComplaint(null)
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resolve complaint.')
    } finally {
      setBusy(false)
    }
  }

  async function saveAudit(status: 'draft' | 'signed_off') {
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/executive/audit', {
        method: 'PUT',
        body: JSON.stringify({ quarterKey, ...auditForm, status }),
      })
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save compliance audit.')
    } finally {
      setBusy(false)
    }
  }

  async function lockQuarterlySnapshot(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/executive/snapshots', {
        method: 'POST',
        body: JSON.stringify({
          quarterKey,
          executiveSummary: lockForm.executiveSummary,
          whatChanged: lockForm.whatChanged,
          prioritiesNextQuarter: lockForm.prioritiesNextQuarter,
          kpiDefinitions: {
            newClientRule: lockForm.newClientRule,
            marketShareGeography: lockForm.marketShareGeography,
            onTimeClockRule: lockForm.onTimeClockRule,
          },
        }),
      })
      setShowLockModal(false)
      setLockForm((prev) => ({
        ...prev,
        executiveSummary: '',
        whatChanged: '',
        prioritiesNextQuarter: '',
      }))
      setTab('snapshots')
      await loadScorecard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to lock quarterly snapshot.')
    } finally {
      setBusy(false)
    }
  }

  const openDecisions = (data?.decisions || []).filter(
    (d) => d.status === 'needs_decision' || d.status === 'in_progress'
  )
  const auditTotal =
    Number(auditForm.filesScore || 0) +
    Number(auditForm.licensingScore || 0) +
    Number(auditForm.advertisingScore || 0) +
    Number(auditForm.ledgerScore || 0)

  const frozenPayload = viewingSnapshot
    ? (() => {
        try {
          return JSON.parse(viewingSnapshot.scorecard_json) as {
            quarterKey: string
            summary: ExecutiveScorecardResponse['summary']
            kpis: ExecutiveKpiItem[]
            audit: ExecutiveAudit
            decisions: ExecutiveDecision[]
          }
        } catch {
          return null
        }
      })()
    : null

  const frozenDefs = viewingSnapshot
    ? (() => {
        try {
          return JSON.parse(viewingSnapshot.kpi_definitions_json || '{}') as Record<string, string>
        } catch {
          return {}
        }
      })()
    : {}

  return (
    <Layout title="Executive Scorecard">
      <div className="exec-page hr-page space-y-5">
        {/* Header */}
        <div className="exec-header">
          <div>
            <h2>Executive Scorecard</h2>
            <p>
              CEO &amp; Principal quarterly performance, NY Article 12-A compliance audits, and
              immutable review packs.
            </p>
          </div>
          <div className="exec-header-actions exec-no-print">
            <label className="sr-only" htmlFor="exec-quarter-select">
              Quarter
            </label>
            <select
              id="exec-quarter-select"
              className="exec-select"
              value={quarterKey}
              onChange={(e) => {
                setViewingSnapshot(null)
                setQuarterKey(e.target.value)
              }}
            >
              {recentQuarterOptions(8).map((q) => (
                <option key={q} value={q}>
                  {q} (Live)
                </option>
              ))}
            </select>
            <button type="button" className="hr-text-button" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" />
              Print / PDF Pack
            </button>
            {canWrite && (
              <button
                type="button"
                className="hr-primary-button"
                onClick={() => setShowLockModal(true)}
              >
                <FileLock2 size={15} aria-hidden="true" />
                Lock Quarterly Snapshot
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="hr-notice" role="alert">
            {error}
          </div>
        )}

        {/* Top Summary Tiles */}
        {data && (
          <dl className="exec-summary-grid">
            <div className="exec-stat-card">
              <dt>On Track</dt>
              <dd style={{ color: '#166534' }}>
                {data.summary.onTrack} / {data.summary.total}
              </dd>
              <small>{data.quarterKey} KPIs meeting target</small>
            </div>
            <div className="exec-stat-card">
              <dt>At Risk / Off Track</dt>
              <dd style={{ color: data.summary.offTrack > 0 ? '#b91c1c' : '#92400e' }}>
                {data.summary.atRisk + data.summary.offTrack}
              </dd>
              <small>
                {data.summary.atRisk} at risk · {data.summary.offTrack} off track
              </small>
            </div>
            <div className="exec-stat-card">
              <dt>Awaiting Owner Input</dt>
              <dd>{data.summary.pending}</dd>
              <small>Finance, MLS share, survey, or audit</small>
            </div>
            <div className="exec-stat-card">
              <dt>Deals GCI Cross-Check</dt>
              <dd>{formatMoney(data.liveContext.closedCommission)}</dd>
              <small>
                {data.liveContext.closedDealsCount} closed deals ({formatMoney(data.liveContext.closedVolume)} vol.)
              </small>
            </div>
          </dl>
        )}

        {/* Decisions Needed from Principal */}
        {data && (
          <section className="exec-decisions-banner" aria-label="Decisions needed from Principal">
            <div className="exec-decisions-head">
              <h3>
                <AlertTriangle size={16} aria-hidden="true" />
                Decisions Needed from Principal ({openDecisions.length})
              </h3>
              {canWrite && (
                <button
                  type="button"
                  className="hr-text-button exec-no-print"
                  onClick={() => setShowAddDecision(true)}
                >
                  <Plus size={14} aria-hidden="true" />
                  Add decision item
                </button>
              )}
            </div>
            {openDecisions.length > 0 ? (
              <div className="exec-decision-list">
                {openDecisions.map((d) => (
                  <article key={d.id} className="exec-decision-row">
                    <div>
                      <strong>
                        {d.priority === 'high' ? '● ' : ''}
                        {d.title}
                      </strong>
                      {d.context && <p>{d.context}</p>}
                      <p>
                        Owner: {d.owner_name}
                        {d.due_date ? ` · Due ${formatDate(d.due_date)}` : ''}
                      </p>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        className="hr-primary-button exec-no-print"
                        onClick={() => {
                          setResolvingDecision(d)
                          setDecisionResolution('')
                        }}
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        Record Decision
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="hr-secondary">
                No open decisions waiting for the Principal in {data.quarterKey}.
              </p>
            )}
          </section>
        )}

        <HRTabs
          options={[
            ['scorecard', `KPI Scorecard (${data?.kpis.length ?? 13})`],
            ['audit', `Quarterly Audit (${data?.audit.total_score ?? 0}/100)`],
            ['complaints', `Complaints & SLA (${data?.complaints.length ?? 0})`],
            ['snapshots', `Frozen Reviews (${data?.snapshots.length ?? 0})`],
          ]}
          value={tab}
          onChange={(next) => {
            setViewingSnapshot(null)
            setTab(next)
          }}
          label="Executive sections"
          panelId="exec-panel"
        />

        <div id="exec-panel" role="tabpanel">
          {loading && !data ? (
            <p role="status" className="hr-secondary py-6">
              Loading executive scorecard…
            </p>
          ) : !data ? null : (
            <>
              {/* ── TAB 1: KPI SCORECARD ───────────────────────────────── */}
              {tab === 'scorecard' && (
                <div className="exec-pillars-grid">
                  {EXECUTIVE_PILLARS.map((pillar) => {
                    const items = data.kpis.filter((k) => k.pillar === pillar.id)
                    return (
                      <section key={pillar.id} className="exec-pillar-card">
                        <div className="exec-pillar-head">
                          <h3>{pillar.title}</h3>
                          <p>{pillar.subtitle}</p>
                        </div>
                        <div className="exec-kpi-list">
                          {items.map((kpi) => (
                            <button
                              key={kpi.key}
                              type="button"
                              className="exec-kpi-row"
                              onClick={() => openKpiDrawer(kpi)}
                            >
                              <div className="exec-kpi-meta">
                                <span className="exec-kpi-label">{kpi.label}</span>
                                <span className="exec-kpi-sub">
                                  <span className="exec-source-chip">{kpi.sourceLabel}</span>
                                  <span>{kpi.ownerName}</span>
                                  {kpi.autoDetail && <span>· {kpi.autoDetail}</span>}
                                </span>
                              </div>
                              <div className="exec-kpi-numbers">
                                <span className="exec-kpi-val">
                                  {formatKpiValue(kpi.effectiveValue, kpi.unit)}
                                </span>
                                <span className="exec-kpi-target">
                                  Target {formatKpiValue(kpi.target, kpi.unit)}
                                </span>
                                <span className={`exec-status-pill exec-status-${kpi.status}`}>
                                  {STATUS_LABEL[kpi.status]}
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )
                  })}
                </div>
              )}

              {/* ── TAB 2: QUARTERLY NY 12-A COMPLIANCE AUDIT ──────────── */}
              {tab === 'audit' && (
                <div className="space-y-4">
                  <div className="hr-section-card flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3>
                        <ClipboardCheck size={16} className="inline mr-1.5" aria-hidden="true" />
                        {data.quarterKey} NY Article 12-A Brokerage Audit — {auditTotal}/100
                      </h3>
                      <p className="hr-secondary mt-1">
                        Status:{' '}
                        <strong>
                          {data.audit.status === 'signed_off'
                            ? `Signed off by ${data.audit.signed_by_name} on ${formatDate(data.audit.signed_at)}`
                            : 'Draft (awaiting Broker of Record sign-off)'}
                        </strong>
                      </p>
                    </div>
                    <div className="hr-inline-badges">
                      <Link className="hr-badge hr-danger-badge" to="/hr?exception=dos_drift">
                        Live HR: {data.liveContext.hrDosDrift} DOS drift
                      </Link>
                      <Link className="hr-badge hr-danger-badge" to="/hr?exception=expired">
                        {data.liveContext.hrExpiredLicenses} expired licenses
                      </Link>
                      <Link className="hr-badge hr-pending" to="/hr?exception=missing_sop">
                        {data.liveContext.hrMissingSop} missing SOP v2.0
                      </Link>
                    </div>
                  </div>

                  <div className="exec-audit-grid">
                    <div className="exec-audit-bucket">
                      <header>
                        <h4>1. Transaction &amp; Listing Files (0–25)</h4>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          disabled={!canWrite}
                          className="exec-select exec-score-input"
                          value={auditForm.filesScore}
                          onChange={(e) =>
                            setAuditForm({ ...auditForm, filesScore: Number(e.target.value) })
                          }
                        />
                      </header>
                      <p className="hr-secondary">
                        Agency Disclosure, Lead-Based Paint, PCDS, Exclusive Agreement, Offer + POF,
                        Deal Outlines, rental riders, and 3-year Document Vault retention.
                      </p>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        placeholder="Sampled files, missing docs found, remediation notes…"
                        value={auditForm.filesNotes}
                        onChange={(e) => setAuditForm({ ...auditForm, filesNotes: e.target.value })}
                      />
                    </div>

                    <div className="exec-audit-bucket">
                      <header>
                        <h4>2. Licensing &amp; NY DOS Roster (0–25)</h4>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          disabled={!canWrite}
                          className="exec-select exec-score-input"
                          value={auditForm.licensingScore}
                          onChange={(e) =>
                            setAuditForm({ ...auditForm, licensingScore: Number(e.target.value) })
                          }
                        />
                      </header>
                      <p className="hr-secondary">
                        Active NY DOS licenses, eAccessNY brokerage association, signed W-9, ICA,
                        and SOP Rev 2.0 acknowledgements across active roster.
                      </p>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        placeholder="Roster sync reconciliation notes…"
                        value={auditForm.licensingNotes}
                        onChange={(e) =>
                          setAuditForm({ ...auditForm, licensingNotes: e.target.value })
                        }
                      />
                    </div>

                    <div className="exec-audit-bucket">
                      <header>
                        <h4>3. Advertising &amp; Fair Housing (0–25)</h4>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          disabled={!canWrite}
                          className="exec-select exec-score-input"
                          value={auditForm.advertisingScore}
                          onChange={(e) =>
                            setAuditForm({ ...auditForm, advertisingScore: Number(e.target.value) })
                          }
                        />
                      </header>
                      <p className="hr-secondary">
                        Broker marketing approval, Equal Housing Opportunity compliance, proper
                        brokerage attribution on listings/social/flyers, and open house QR sheets.
                      </p>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        placeholder="Spot-check results on listings, flyers, and social posts…"
                        value={auditForm.advertisingNotes}
                        onChange={(e) =>
                          setAuditForm({ ...auditForm, advertisingNotes: e.target.value })
                        }
                      />
                    </div>

                    <div className="exec-audit-bucket">
                      <header>
                        <h4>4. Commission &amp; Ledger Accuracy (0–25)</h4>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          disabled={!canWrite}
                          className="exec-select exec-score-input"
                          value={auditForm.ledgerScore}
                          onChange={(e) =>
                            setAuditForm({ ...auditForm, ledgerScore: Number(e.target.value) })
                          }
                        />
                      </header>
                      <p className="hr-secondary">
                        Closed deal payouts match approved Financial Revisions, Career Tier splits,
                        agent charges, and 1099 payment-date ledger records.
                      </p>
                      <textarea
                        rows={2}
                        disabled={!canWrite}
                        placeholder="Commission disbursement & ledger reconciliation notes…"
                        value={auditForm.ledgerNotes}
                        onChange={(e) =>
                          setAuditForm({ ...auditForm, ledgerNotes: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  {canWrite && (
                    <div className="hr-toolbar justify-end exec-no-print">
                      <button
                        type="button"
                        className="hr-text-button"
                        disabled={busy}
                        onClick={() => saveAudit('draft')}
                      >
                        Save audit draft
                      </button>
                      <button
                        type="button"
                        className="hr-primary-button"
                        disabled={busy}
                        onClick={() => saveAudit('signed_off')}
                      >
                        <ShieldAlert size={15} aria-hidden="true" />
                        Sign off quarterly audit ({auditTotal}/100)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ── TAB 3: CLIENT COMPLAINTS & 1-BUSINESS-DAY SLA ─────── */}
              {tab === 'complaints' && (
                <div className="space-y-4">
                  <div className="hr-toolbar">
                    <p className="hr-secondary">
                      Tracks client complaints against the <strong>1-business-day resolution SLA</strong>{' '}
                      ({data.liveContext.openComplaintsCount} open ·{' '}
                      {data.liveContext.breachedComplaintsCount} SLA breaches in {data.quarterKey}).
                    </p>
                    {canWrite && (
                      <button
                        type="button"
                        className="hr-primary-button exec-no-print"
                        onClick={() => setShowAddComplaint(true)}
                      >
                        <Plus size={14} aria-hidden="true" />
                        Log complaint
                      </button>
                    )}
                  </div>
                  <div className="hr-list">
                    {data.complaints.map((c) => (
                      <article key={c.id} className="hr-list-row">
                        <div>
                          <strong>
                            {c.client_name} — {c.subject}
                          </strong>
                          <p className="hr-secondary">
                            Opened {formatDate(c.opened_at)} · Owner: {c.owner_name}
                            {c.resolved_at ? ` · Resolved ${formatDate(c.resolved_at)}` : ''}
                          </p>
                          {c.resolution_summary && (
                            <p className="hr-secondary">Resolution: {c.resolution_summary}</p>
                          )}
                        </div>
                        <span
                          className={`hr-badge ${
                            c.status === 'open'
                              ? 'hr-pending'
                              : c.within_sla === 1
                                ? 'hr-enabled'
                                : 'hr-danger-badge'
                          }`}
                        >
                          {c.status === 'open'
                            ? 'Open'
                            : c.within_sla === 1
                              ? 'Within 1-Day SLA'
                              : 'SLA Breached'}
                        </span>
                        {canWrite && c.status === 'open' && (
                          <button
                            type="button"
                            className="hr-primary-button exec-no-print"
                            onClick={() => {
                              setResolvingComplaint(c)
                              setComplaintResolution({
                                resolvedAt: new Date().toISOString().slice(0, 10),
                                resolutionSummary: '',
                              })
                            }}
                          >
                            Resolve
                          </button>
                        )}
                      </article>
                    ))}
                    {!data.complaints.length && (
                      <div className="hr-empty">
                        No client complaints logged for {data.quarterKey}.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── TAB 4: FROZEN QUARTERLY REVIEWS ───────────────────── */}
              {tab === 'snapshots' && (
                <div className="space-y-4">
                  {viewingSnapshot && frozenPayload ? (
                    <div className="exec-snapshot-box space-y-4">
                      <div className="exec-frozen-banner">
                        <span>
                          <strong>
                            Frozen Principal Review Pack — {viewingSnapshot.quarter_key} (v
                            {viewingSnapshot.snapshot_version})
                          </strong>{' '}
                          · Locked by {viewingSnapshot.locked_by_name} on{' '}
                          {formatDate(viewingSnapshot.locked_at)}
                        </span>
                        <button
                          type="button"
                          className="hr-text-button exec-no-print"
                          style={{ color: '#f8fafc' }}
                          onClick={() => setViewingSnapshot(null)}
                        >
                          Back to list
                        </button>
                      </div>

                      {viewingSnapshot.executive_summary && (
                        <div className="hr-section-card">
                          <h3>Executive Summary</h3>
                          <p className="mt-1 text-sm whitespace-pre-wrap">
                            {viewingSnapshot.executive_summary}
                          </p>
                        </div>
                      )}
                      {viewingSnapshot.what_changed && (
                        <div className="hr-section-card">
                          <h3>What Changed This Quarter</h3>
                          <p className="mt-1 text-sm whitespace-pre-wrap">
                            {viewingSnapshot.what_changed}
                          </p>
                        </div>
                      )}
                      {viewingSnapshot.priorities_next_quarter && (
                        <div className="hr-section-card">
                          <h3>Top Priorities Next Quarter</h3>
                          <p className="mt-1 text-sm whitespace-pre-wrap">
                            {viewingSnapshot.priorities_next_quarter}
                          </p>
                        </div>
                      )}

                      {Object.keys(frozenDefs).length > 0 && (
                        <div className="hr-section-card">
                          <h3>Agreed KPI Definitions</h3>
                          <dl className="hr-facts mt-2 mb-0">
                            {frozenDefs.newClientRule && (
                              <div>
                                <dt>New Client Rule</dt>
                                <dd>{frozenDefs.newClientRule}</dd>
                              </div>
                            )}
                            {frozenDefs.marketShareGeography && (
                              <div>
                                <dt>Market Share Geography</dt>
                                <dd>{frozenDefs.marketShareGeography}</dd>
                              </div>
                            )}
                            {frozenDefs.onTimeClockRule && (
                              <div>
                                <dt>On-Time Clock Rule</dt>
                                <dd>{frozenDefs.onTimeClockRule}</dd>
                              </div>
                            )}
                          </dl>
                        </div>
                      )}

                      <div className="exec-pillars-grid">
                        {EXECUTIVE_PILLARS.map((pillar) => {
                          const items = (frozenPayload.kpis || []).filter(
                            (k) => k.pillar === pillar.id
                          )
                          return (
                            <section key={pillar.id} className="exec-pillar-card">
                              <div className="exec-pillar-head">
                                <h3>{pillar.title}</h3>
                              </div>
                              <div className="exec-kpi-list">
                                {items.map((kpi) => (
                                  <div key={kpi.key} className="exec-kpi-row">
                                    <div className="exec-kpi-meta">
                                      <span className="exec-kpi-label">{kpi.label}</span>
                                      <span className="exec-kpi-sub">
                                        {kpi.sourceLabel} · {kpi.ownerName}
                                      </span>
                                    </div>
                                    <div className="exec-kpi-numbers">
                                      <span className="exec-kpi-val">
                                        {formatKpiValue(kpi.effectiveValue, kpi.unit)}
                                      </span>
                                      <span className="exec-kpi-target">
                                        Target {formatKpiValue(kpi.target, kpi.unit)}
                                      </span>
                                      <span className={`exec-status-pill exec-status-${kpi.status}`}>
                                        {STATUS_LABEL[kpi.status]}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </section>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="hr-list">
                      {data.snapshots.map((snap) => (
                        <article key={snap.id} className="hr-list-row">
                          <div>
                            <strong>
                              {snap.quarter_key} — Quarterly Review Pack (v{snap.snapshot_version})
                            </strong>
                            <p className="hr-secondary">
                              Locked by {snap.locked_by_name} on {formatDate(snap.locked_at)}
                            </p>
                            {snap.executive_summary && (
                              <p className="hr-secondary">{snap.executive_summary}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            className="hr-primary-button"
                            onClick={() => setViewingSnapshot(snap)}
                          >
                            Open frozen pack
                          </button>
                        </article>
                      ))}
                      {!data.snapshots.length && (
                        <div className="hr-empty">
                          <h3>No quarterly snapshots locked yet</h3>
                          <p>
                            Click <strong>Lock Quarterly Snapshot</strong> once Finance actuals and
                            the compliance audit are entered so historical Principal reports never
                            shift when Deals or CRM records change later.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* ── KPI Drilldown & Entry Drawer ─────────────────────────────── */}
        {selectedKpi && (
          <HRDialog
            title={selectedKpi.label}
            onClose={() => setSelectedKpi(null)}
            busy={busy}
            drawer
          >
            <p className="hr-secondary mb-4">
              {EXECUTIVE_KPI_DEFINITIONS.find((d) => d.key === selectedKpi.key)?.description}
            </p>
            {selectedKpi.autoDetail && (
              <div className="hr-section-card mb-4">
                <h3>Live Automated Signal ({selectedKpi.sourceLabel})</h3>
                <p className="mt-1 text-sm font-semibold">
                  {formatKpiValue(selectedKpi.autoValue, selectedKpi.unit)} —{' '}
                  {selectedKpi.autoDetail}
                </p>
                <p className="hr-secondary mt-1">
                  Leave "Actual / Override" blank below to use the live Workspace figure, or enter a
                  finance/audit-verified figure to override it for {quarterKey}.
                </p>
              </div>
            )}

            <form className="hr-form" onSubmit={saveKpi}>
              <div className="hr-profile-fields">
                <label>
                  Actual / Override ({selectedKpi.unit})
                  <input
                    type="number"
                    step="0.1"
                    disabled={!canWrite}
                    value={kpiForm.actualValue}
                    onChange={(e) => setKpiForm({ ...kpiForm, actualValue: e.target.value })}
                    placeholder={
                      selectedKpi.autoValue !== null
                        ? `Auto: ${selectedKpi.autoValue}`
                        : 'Enter actual…'
                    }
                  />
                </label>
                <label>
                  Target ({selectedKpi.unit})
                  <input
                    type="number"
                    step="0.1"
                    disabled={!canWrite}
                    value={kpiForm.targetValue}
                    onChange={(e) => setKpiForm({ ...kpiForm, targetValue: e.target.value })}
                  />
                </label>
                <label>
                  Status override (optional)
                  <select
                    disabled={!canWrite}
                    value={kpiForm.statusOverride}
                    onChange={(e) =>
                      setKpiForm({
                        ...kpiForm,
                        statusOverride: e.target.value as '' | 'on_track' | 'at_risk' | 'off_track',
                      })
                    }
                  >
                    <option value="">Auto-calculated</option>
                    <option value="on_track">On Track</option>
                    <option value="at_risk">At Risk</option>
                    <option value="off_track">Off Track</option>
                  </select>
                </label>
                <label>
                  Metric Owner
                  <input
                    disabled={!canWrite}
                    value={kpiForm.ownerName}
                    onChange={(e) => setKpiForm({ ...kpiForm, ownerName: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Source / Evidence Note
                <input
                  disabled={!canWrite}
                  value={kpiForm.sourceNote}
                  onChange={(e) => setKpiForm({ ...kpiForm, sourceNote: e.target.value })}
                  placeholder="e.g. QuickBooks Q4 P&L closed Jan 5 / OneKey MLS Queens report"
                />
              </label>
              <label>
                Quarterly Commentary
                <textarea
                  rows={3}
                  disabled={!canWrite}
                  value={kpiForm.commentary}
                  onChange={(e) => setKpiForm({ ...kpiForm, commentary: e.target.value })}
                  placeholder="What changed this quarter and what actions are underway…"
                />
              </label>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  onClick={() => setSelectedKpi(null)}
                  disabled={busy}
                >
                  Close
                </button>
                {canWrite && (
                  <button className="hr-primary-button" disabled={busy}>
                    {busy ? 'Saving…' : 'Save KPI entry'}
                  </button>
                )}
              </footer>
            </form>
          </HRDialog>
        )}

        {/* Add Decision Dialog */}
        {showAddDecision && (
          <HRDialog
            title="Add Decision Needed from Principal"
            onClose={() => setShowAddDecision(false)}
            busy={busy}
          >
            <form className="hr-form" onSubmit={createDecision}>
              <label>
                Decision needed
                <input
                  required
                  value={decisionForm.title}
                  onChange={(e) => setDecisionForm({ ...decisionForm, title: e.target.value })}
                  placeholder="e.g. Sign off on Agent SOP Rev 2.0 (§14)"
                />
              </label>
              <label>
                Context &amp; options
                <textarea
                  rows={3}
                  value={decisionForm.context}
                  onChange={(e) => setDecisionForm({ ...decisionForm, context: e.target.value })}
                />
              </label>
              <div className="hr-profile-fields">
                <label>
                  Owner
                  <input
                    value={decisionForm.ownerName}
                    onChange={(e) =>
                      setDecisionForm({ ...decisionForm, ownerName: e.target.value })
                    }
                  />
                </label>
                <label>
                  Due date
                  <input
                    type="date"
                    value={decisionForm.dueDate}
                    onChange={(e) => setDecisionForm({ ...decisionForm, dueDate: e.target.value })}
                  />
                </label>
                <label>
                  Priority
                  <select
                    value={decisionForm.priority}
                    onChange={(e) =>
                      setDecisionForm({
                        ...decisionForm,
                        priority: e.target.value as 'high' | 'normal',
                      })
                    }
                  >
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                  </select>
                </label>
              </div>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  onClick={() => setShowAddDecision(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button className="hr-primary-button" disabled={busy}>
                  Add decision
                </button>
              </footer>
            </form>
          </HRDialog>
        )}

        {/* Resolve Decision Dialog */}
        {resolvingDecision && (
          <HRDialog
            title={`Record Decision — ${resolvingDecision.title}`}
            onClose={() => setResolvingDecision(null)}
            busy={busy}
          >
            <form className="hr-form" onSubmit={saveDecisionResolution}>
              <label>
                Principal decision &amp; follow-up note
                <textarea
                  required
                  rows={3}
                  value={decisionResolution}
                  onChange={(e) => setDecisionResolution(e.target.value)}
                  placeholder="Approved effective Jan 1; notify all agents in weekly bulletin…"
                />
              </label>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  onClick={() => setResolvingDecision(null)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button className="hr-primary-button" disabled={busy}>
                  Mark Decided
                </button>
              </footer>
            </form>
          </HRDialog>
        )}

        {/* Log Complaint Dialog */}
        {showAddComplaint && (
          <HRDialog
            title="Log Client Complaint (1-Business-Day SLA)"
            onClose={() => setShowAddComplaint(false)}
            busy={busy}
          >
            <form className="hr-form" onSubmit={createComplaint}>
              <div className="hr-profile-fields">
                <label>
                  Client name
                  <input
                    required
                    value={complaintForm.clientName}
                    onChange={(e) =>
                      setComplaintForm({ ...complaintForm, clientName: e.target.value })
                    }
                  />
                </label>
                <label>
                  Owner
                  <input
                    value={complaintForm.ownerName}
                    onChange={(e) =>
                      setComplaintForm({ ...complaintForm, ownerName: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                Issue summary
                <input
                  required
                  value={complaintForm.subject}
                  onChange={(e) => setComplaintForm({ ...complaintForm, subject: e.target.value })}
                />
              </label>
              <div className="hr-profile-fields">
                <label>
                  Opened date
                  <input
                    type="date"
                    required
                    value={complaintForm.openedAt}
                    onChange={(e) =>
                      setComplaintForm({ ...complaintForm, openedAt: e.target.value })
                    }
                  />
                </label>
                <label>
                  Resolved date (if already closed)
                  <input
                    type="date"
                    value={complaintForm.resolvedAt}
                    onChange={(e) =>
                      setComplaintForm({ ...complaintForm, resolvedAt: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                Resolution summary (optional)
                <textarea
                  rows={2}
                  value={complaintForm.resolutionSummary}
                  onChange={(e) =>
                    setComplaintForm({ ...complaintForm, resolutionSummary: e.target.value })
                  }
                />
              </label>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  onClick={() => setShowAddComplaint(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button className="hr-primary-button" disabled={busy}>
                  Log complaint
                </button>
              </footer>
            </form>
          </HRDialog>
        )}

        {/* Resolve Complaint Dialog */}
        {resolvingComplaint && (
          <HRDialog
            title={`Resolve Complaint — ${resolvingComplaint.client_name}`}
            onClose={() => setResolvingComplaint(null)}
            busy={busy}
          >
            <form className="hr-form" onSubmit={saveComplaintResolution}>
              <label>
                Resolved date
                <input
                  type="date"
                  required
                  value={complaintResolution.resolvedAt}
                  onChange={(e) =>
                    setComplaintResolution({ ...complaintResolution, resolvedAt: e.target.value })
                  }
                />
              </label>
              <label>
                Resolution summary
                <textarea
                  required
                  rows={3}
                  value={complaintResolution.resolutionSummary}
                  onChange={(e) =>
                    setComplaintResolution({
                      ...complaintResolution,
                      resolutionSummary: e.target.value,
                    })
                  }
                />
              </label>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  onClick={() => setResolvingComplaint(null)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button className="hr-primary-button" disabled={busy}>
                  Mark Resolved
                </button>
              </footer>
            </form>
          </HRDialog>
        )}

        {/* Lock Quarterly Snapshot Modal */}
        {showLockModal && (
          <HRDialog
            title={`Lock Quarterly Review Pack (${quarterKey})`}
            onClose={() => setShowLockModal(false)}
            busy={busy}
            drawer
          >
            <p className="hr-secondary mb-4">
              Freezes all 13 KPIs, compliance audit scores, complaint SLA metrics, and decisions as
              an immutable historical record for Principal review.
            </p>
            <form className="hr-form" onSubmit={lockQuarterlySnapshot}>
              <label>
                Executive summary
                <textarea
                  required
                  rows={3}
                  value={lockForm.executiveSummary}
                  onChange={(e) => setLockForm({ ...lockForm, executiveSummary: e.target.value })}
                  placeholder="Headline performance, profitability, and operational state…"
                />
              </label>
              <label>
                What changed this quarter
                <textarea
                  rows={3}
                  value={lockForm.whatChanged}
                  onChange={(e) => setLockForm({ ...lockForm, whatChanged: e.target.value })}
                  placeholder="Major wins, systems shipped, bottlenecks encountered…"
                />
              </label>
              <label>
                Top 3–5 priorities for next quarter
                <textarea
                  rows={3}
                  value={lockForm.prioritiesNextQuarter}
                  onChange={(e) =>
                    setLockForm({ ...lockForm, prioritiesNextQuarter: e.target.value })
                  }
                />
              </label>
              <details open>
                <summary>Agreed KPI definitions (preserved on snapshot)</summary>
                <div className="space-y-2">
                  <label>
                    What counts as a New Client
                    <input
                      value={lockForm.newClientRule}
                      onChange={(e) => setLockForm({ ...lockForm, newClientRule: e.target.value })}
                    />
                  </label>
                  <label>
                    Market Share MLS Geography
                    <input
                      value={lockForm.marketShareGeography}
                      onChange={(e) =>
                        setLockForm({ ...lockForm, marketShareGeography: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    On-Time Transaction Clock
                    <input
                      value={lockForm.onTimeClockRule}
                      onChange={(e) =>
                        setLockForm({ ...lockForm, onTimeClockRule: e.target.value })
                      }
                    />
                  </label>
                </div>
              </details>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  onClick={() => setShowLockModal(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button className="hr-primary-button" disabled={busy}>
                  <FileLock2 size={15} aria-hidden="true" />
                  {busy ? 'Locking…' : `Lock ${quarterKey} Snapshot`}
                </button>
              </footer>
            </form>
          </HRDialog>
        )}
      </div>
    </Layout>
  )
}
