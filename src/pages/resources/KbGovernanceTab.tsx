import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileWarning,
  Link2Off,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import clsx from 'clsx'
import type { KbAccessLogEntry, KbDocumentSummaryItem } from '@/domain/kb'

interface HealthPayload {
  kpis: {
    totalDocs: number
    liveDocs: number
    draftDocs: number
    archivedDocs: number
    staleDocs: number
    missingSummary: number
    missingOwner: number
    openQuestions: number
    brokenLinksCount: number
  }
  freshnessBySpace: Array<{
    space: string
    label: string
    color: string
    count: number
    avgScore: number
    staleCount: number
  }>
  overdueQueue: KbDocumentSummaryItem[]
  brokenLinks: Array<{ fromSlug: string; fromTitle: string; target: string }>
  recentRuns: Array<{
    id: string
    total_docs: number
    stale_docs: number
    overdue_docs: number
    open_questions: number
    broken_links: number
    triggered_by: string
    created_at: string
  }>
  recentAuditLogs: KbAccessLogEntry[]
}

interface KbGovernanceTabProps {
  onOpenDoc: (slug: string) => void
  onChanged?: () => void
}

export function KbGovernanceTab({ onOpenDoc, onChanged }: KbGovernanceTabProps) {
  const [health, setHealth] = useState<HealthPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [sweeping, setSweeping] = useState(false)
  const [verifyingSlug, setVerifyingSlug] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const loadHealth = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/kb/governance/health', { credentials: 'include' })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to load KB health')
      setHealth(json.data)
    } catch (e: any) {
      setError(e?.message || 'Unable to load governance metrics')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadHealth()
  }, [loadHealth])

  async function runSweep() {
    setSweeping(true)
    setNotice('')
    try {
      const res = await fetch('/api/kb/governance/sweep', { method: 'POST', credentials: 'include' })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Sweep failed')
      setNotice('Freshness sweep completed and logged.')
      await loadHealth()
    } catch (e: any) {
      setError(e?.message || 'Sweep failed')
    } finally {
      setSweeping(false)
    }
  }

  async function markVerified(slug: string) {
    setVerifyingSlug(slug)
    try {
      const encoded = slug.split('/').map(encodeURIComponent).join('/')
      const res = await fetch(`/api/kb/docs/${encoded}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      })
      if (res.ok) {
        await loadHealth()
        onChanged?.()
      }
    } finally {
      setVerifyingSlug(null)
    }
  }

  async function exportAll() {
    setExporting(true)
    try {
      const res = await fetch('/api/kb/export', { credentials: 'include' })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Export failed')
      const blob = new Blob([JSON.stringify(json.data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `company-brain-kb-export-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      setNotice(`Exported ${json.data.count} portable Markdown documents.`)
    } catch (e: any) {
      setError(e?.message || 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-ws-ink-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading governance health…
      </div>
    )
  }

  if (!health) {
    return (
      <div className="rounded-ws-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error || 'Governance metrics unavailable.'}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ws-ink-strong">KB Governance &amp; Freshness Controls</h3>
          <p className="text-xs text-ws-ink-muted">
            Replaces legacy Cabinet AI freshness sweeps with real-time review tracking, Tier 3 access auditing, and portable Markdown backup.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportAll}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink hover:bg-ws-hover"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            Export Markdown Bundle
          </button>
          <button
            type="button"
            onClick={runSweep}
            disabled={sweeping}
            className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover"
          >
            {sweeping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Run Freshness Sweep
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-ws-sm border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-ws-sm border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <p className="text-xs font-medium text-ws-ink-muted">Indexed Docs</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-ws-ink-strong">{health.kpis.totalDocs}</p>
          <p className="mt-0.5 text-[11px] text-ws-ink-muted">
            {health.kpis.liveDocs} live · {health.kpis.draftDocs} draft · {health.kpis.archivedDocs} archived
          </p>
        </div>
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <p className="text-xs font-medium text-ws-ink-muted">Stale / Overdue Review</p>
          <p className={clsx('mt-1 text-2xl font-bold tabular-nums', health.kpis.staleDocs > 0 ? 'text-amber-600' : 'text-emerald-600')}>
            {health.kpis.staleDocs}
          </p>
          <p className="mt-0.5 text-[11px] text-ws-ink-muted">
            {health.kpis.missingOwner} unassigned owner · {health.kpis.missingSummary} no summary
          </p>
        </div>
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <p className="text-xs font-medium text-ws-ink-muted">Open Questions</p>
          <p className={clsx('mt-1 text-2xl font-bold tabular-nums', health.kpis.openQuestions > 0 ? 'text-rose-600' : 'text-emerald-600')}>
            {health.kpis.openQuestions}
          </p>
          <p className="mt-0.5 text-[11px] text-ws-ink-muted">Coverage gaps awaiting docs</p>
        </div>
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <p className="text-xs font-medium text-ws-ink-muted">Broken Wiki-Links</p>
          <p className={clsx('mt-1 text-2xl font-bold tabular-nums', health.kpis.brokenLinksCount > 0 ? 'text-amber-600' : 'text-emerald-600')}>
            {health.kpis.brokenLinksCount}
          </p>
          <p className="mt-0.5 text-[11px] text-ws-ink-muted">Unresolved [[target]] links</p>
        </div>
      </div>

      {/* Freshness by Space + Overdue Queue */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <h4 className="text-sm font-bold text-ws-ink-strong">Freshness by Space</h4>
          <p className="mb-3 text-xs text-ws-ink-muted">Average score per space (100 = fresh, &lt;40 or overdue = needs review)</p>
          <div className="space-y-2.5">
            {health.freshnessBySpace.map((s) => (
              <div key={s.space} className="grid grid-cols-[120px_1fr_42px] items-center gap-2.5 text-xs">
                <div className="truncate font-medium text-ws-ink" title={`${s.label} (${s.count})`}>
                  {s.label} <span className="text-ws-ink-muted">({s.count})</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-ws-muted">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-all',
                      s.avgScore >= 75 ? 'bg-emerald-500' : s.avgScore >= 45 ? 'bg-amber-500' : 'bg-rose-500',
                    )}
                    style={{ width: `${Math.max(4, s.avgScore)}%` }}
                  />
                </div>
                <span className="text-right font-mono font-semibold tabular-nums text-ws-ink-subtle">
                  {s.avgScore}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h4 className="flex items-center gap-1.5 text-sm font-bold text-ws-ink-strong">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Overdue &amp; Stale Review Queue
              </h4>
              <p className="text-xs text-ws-ink-muted">Click Mark Reviewed after verifying accuracy</p>
            </div>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200">
              {health.overdueQueue.length} shown
            </span>
          </div>

          {health.overdueQueue.length === 0 ? (
            <div className="flex items-center gap-2 rounded-ws-sm bg-emerald-50 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4" /> All active documents are current.
            </div>
          ) : (
            <div className="max-h-72 divide-y divide-ws-border-subtle overflow-y-auto">
              {health.overdueQueue.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenDoc(doc.slug)}
                      className="truncate text-left text-xs font-semibold text-ws-ink-strong hover:text-ws-link hover:underline block max-w-full"
                    >
                      {doc.title}
                    </button>
                    <p className="text-[11px] text-ws-ink-muted">
                      {doc.space} · Owner: {doc.ownerName} · Review by: {doc.reviewBy || 'unset'} · Score {doc.freshnessScore}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={verifyingSlug === doc.slug}
                    onClick={() => markVerified(doc.slug)}
                    className="flex-shrink-0 rounded-ws-xs border border-ws-border bg-ws-surface px-2 py-1 text-[11px] font-semibold text-ws-ink hover:bg-ws-hover"
                  >
                    {verifyingSlug === doc.slug ? 'Saving…' : 'Mark Reviewed'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Broken Links & Tier 3 Audit Log */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ws-ink-strong">
            <Link2Off className="h-4 w-4 text-ws-ink-muted" />
            Broken [[Wiki-Links]]
          </h4>
          {health.brokenLinks.length === 0 ? (
            <p className="text-xs text-ws-ink-muted">No broken internal links detected.</p>
          ) : (
            <div className="max-h-64 divide-y divide-ws-border-subtle overflow-y-auto text-xs">
              {health.brokenLinks.map((b, idx) => (
                <div key={`${b.fromSlug}-${b.target}-${idx}`} className="flex items-center justify-between gap-2 py-2">
                  <button
                    type="button"
                    onClick={() => onOpenDoc(b.fromSlug)}
                    className="truncate text-left font-medium text-ws-link hover:underline"
                  >
                    {b.fromTitle}
                  </button>
                  <code className="flex-shrink-0 rounded bg-ws-subtle px-1.5 py-0.5 text-[11px] text-amber-700">
                    [[{b.target}]]
                  </code>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ws-ink-strong">
            <ShieldAlert className="h-4 w-4 text-indigo-600" />
            Tier 3 &amp; Stewardship Audit Trail
          </h4>
          <p className="mb-2 text-xs text-ws-ink-muted">
            Logs every Tier 3 view/download and every edit, archive, verification, or sync event.
          </p>
          {health.recentAuditLogs.length === 0 ? (
            <p className="text-xs text-ws-ink-muted">No audit events recorded yet.</p>
          ) : (
            <div className="max-h-64 divide-y divide-ws-border-subtle overflow-y-auto text-xs">
              {health.recentAuditLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <span className="font-semibold text-ws-ink-strong">{log.userName || log.userRole}</span>{' '}
                    <span className="rounded bg-ws-subtle px-1.5 py-0.5 font-mono text-[10px] uppercase text-ws-ink-subtle">
                      {log.action}
                    </span>{' '}
                    {log.slug !== '*' ? (
                      <button
                        type="button"
                        onClick={() => onOpenDoc(log.slug)}
                        className="text-ws-link hover:underline inline-flex items-center gap-0.5"
                      >
                        {log.slug}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </button>
                    ) : (
                      <span className="text-ws-ink-muted">{log.detail || 'all docs'}</span>
                    )}
                  </div>
                  <span className="flex-shrink-0 font-mono text-[10px] text-ws-ink-muted">
                    T{log.accessTier} · {String(log.createdAt).slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {health.recentRuns.length > 0 && (
        <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4">
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ws-ink-strong">
            <FileWarning className="h-4 w-4 text-ws-ink-muted" />
            Recent Automated &amp; Manual Sweeps
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-ws-border text-[10px] uppercase text-ws-ink-muted">
                <tr>
                  <th className="py-1.5 pr-3">Timestamp</th>
                  <th className="py-1.5 pr-3">Trigger</th>
                  <th className="py-1.5 pr-3">Docs</th>
                  <th className="py-1.5 pr-3">Stale</th>
                  <th className="py-1.5 pr-3">Open Questions</th>
                  <th className="py-1.5">Broken Links</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ws-border-subtle">
                {health.recentRuns.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5 pr-3 font-mono text-ws-ink-muted">
                      {String(r.created_at).slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-1.5 pr-3">{r.triggered_by}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{r.total_docs}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{r.stale_docs}</td>
                    <td className="py-1.5 pr-3 tabular-nums">{r.open_questions}</td>
                    <td className="py-1.5 tabular-nums">{r.broken_links}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
