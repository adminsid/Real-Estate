import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { DashboardTools } from '../DashboardTools'
import { dealCommission } from '@/lib/commissionMetrics'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import * as Icons from 'lucide-react'
import { SkeletonMetricGrid } from '@/components/common/SkeletonLoader'
import type { AppModule, QuickLink } from '@/types'
import { isOpenDashboardDeal, isUpcomingClosing } from '../upcoming-closings'

interface BrokerTx {
  id: string
  name: string
  type?: string
  status?: string
  price?: number | null
  commission_amount?: number | null
  commission_rate?: number | null
  target_close_date?: string | null
  escrow_date?: string | null
  inspection_deadline?: string | null
  appraisal_date?: string | null
  is_locked?: number | null
  assigned_to?: string | null
}

interface BrokerDashboardProps {
  stats?: { company?: { commissionVolume?: number } }
  can: (module: string, action: string) => boolean
  user: { id?: string; role: string } | null | undefined
  allowedAppModules: AppModule[]
  visibleQuickLinks?: QuickLink[]
  onEditQuickLinks?: () => void
}

export function BrokerDashboard({
  allowedAppModules,
  visibleQuickLinks = [],
  onEditQuickLinks,
}: BrokerDashboardProps) {
  const { formatDate } = useWorkspaceDateTime()
  const [txs, setTxs] = useState<BrokerTx[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const res = await fetch('/api/transactions', { credentials: 'include' })
      if (!res.ok) throw new Error('HTTP error')
      const json = await res.json()
      if (json.success && Array.isArray(json.data)) {
        setTxs(json.data as BrokerTx[])
      } else {
        setLoadError(true)
      }
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // ── Derived collections (single source: txs) ─────────────────────────────
  const commission = dealCommission
  const closingSoon = useMemo(() => txs.filter(isUpcomingClosing), [txs])

  const underContractMissingMilestones = useMemo(
    () =>
      txs.filter(
        (t) =>
          t.status === 'under_contract' &&
          (!t.escrow_date || !t.inspection_deadline || !t.appraisal_date),
      ),
    [txs],
  )

  const lockedDeals = useMemo(
    () => txs.filter((t) => t.is_locked === 1 && t.status !== 'closed' && t.status !== 'fallen_through'),
    [txs],
  )

  // Deduplication: one row per deal id with applicable reason badges
  const doNowItems = useMemo(() => {
    const byId = new Map<string, { deal: BrokerTx; reasons: string[] }>()
    const track = (id: string, deal: BrokerTx, reason: string) => {
      const existing = byId.get(id)
      if (existing) {
        if (!existing.reasons.includes(reason)) existing.reasons.push(reason)
      } else {
        byId.set(id, { deal, reasons: [reason] })
      }
    }
    closingSoon.forEach((d) => track(d.id, d, 'Closing within 14 days'))
    underContractMissingMilestones.forEach((d) =>
      track(d.id, d, 'Missing milestones'),
    )
    lockedDeals.forEach((d) => track(d.id, d, 'Locked deal'))
    return Array.from(byId.values()).sort((a, b) => {
      if (b.reasons.length !== a.reasons.length) return b.reasons.length - a.reasons.length
      const da = Date.parse(a.deal.target_close_date || '')
      const db = Date.parse(b.deal.target_close_date || '')
      if (Number.isNaN(da)) return Number.isNaN(db) ? 0 : 1
      if (Number.isNaN(db)) return -1
      return da - db
    })
  }, [closingSoon, underContractMissingMilestones, lockedDeals])

  // ── Brokerage snapshot ──────────────────────────────────────────────────
  const activeCount = useMemo(() => txs.filter(isOpenDashboardDeal).length, [txs])
  const underContractCount = useMemo(() => txs.filter((t) => t.status === 'under_contract').length, [txs])
  const closingSoonCount = closingSoon.length
  const projectedCommission = useMemo(() => {
    const relevant = txs.filter(isOpenDashboardDeal)
    return Math.round(relevant.reduce((acc: number, t: BrokerTx) => acc + commission(t), 0))
  }, [txs])
  const statCards = [
    { key: 'active', icon: Icons.Activity, label: 'Active deals', value: String(activeCount), note: 'Brokerage · open pipeline', href: '/transactions/pipeline' },
    { key: 'under_contract', icon: Icons.Clock, label: 'Under contract', value: String(underContractCount), note: 'Brokerage · current contracts', href: '/transactions/pipeline?status=under_contract' },
    { key: 'closing', icon: Icons.CalendarDays, label: 'Closing in 14 days', value: String(closingSoonCount), note: 'Today through the next 14 days', href: '/transactions/pipeline?dashboard=closing' },
    { key: 'commission', icon: Icons.DollarSign, label: 'Projected commission', value: `$${projectedCommission.toLocaleString()}`, note: 'Brokerage · open deals, before splits', href: '/transactions/pipeline' },
  ]

  return (
    <div>
      <div className="dashboard-section-header">
        <div><h3>Business snapshot</h3><p>Brokerage overview · current pipeline</p></div>
        <Link to="/transactions/pipeline" className="dashboard-text-button">Open pipeline <Icons.ArrowUpRight size={16} aria-hidden="true" /></Link>
      </div>
      {loadError ? (
        <div role="alert" className="dashboard-panel flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold text-sm">Pipeline data is unavailable</p><p className="text-sm text-slate-500 mt-1">Your tools are still available below. Retry to refresh your snapshot.</p></div>
          <button onClick={load} className="dashboard-text-button"><Icons.RefreshCw size={16} aria-hidden="true" /> Retry</button>
        </div>
      ) : (
        <>
          <div className="dashboard-metrics">
            {loading ? <div className="col-span-full"><SkeletonMetricGrid count={4} /></div> : statCards.map(card => (
              <Link key={card.key} to={card.href} className="dashboard-metric">
                <div className="dashboard-metric-label"><card.icon size={16} aria-hidden="true" />{card.label}</div>
                <p className="dashboard-metric-value">{card.value}</p>
                <p className="dashboard-metric-note">{card.note}</p>
              </Link>
            ))}
          </div>
          <div className="dashboard-work-grid">
            <section className="dashboard-panel" aria-labelledby="broker-attention-heading">
              <div className="dashboard-section-header">
                <div><h3 id="broker-attention-heading">Needs your attention{!loading && doNowItems.length > 0 && <span className="dashboard-count">{doNowItems.length}</span>}</h3><p>Resolve missing details and review upcoming closings.</p></div>
              </div>
              {loading ? <p className="dashboard-empty" role="status">Checking your pipeline…</p> : doNowItems.length === 0 ? (
                <div className="dashboard-empty"><strong>You're up to date</strong>No deals currently need a milestone or closing review.</div>
              ) : (
                <div>{doNowItems.slice(0, 5).map(({ deal, reasons }) => {
                  const missing = [!deal.escrow_date && 'escrow date', !deal.inspection_deadline && 'inspection deadline', !deal.appraisal_date && 'appraisal date'].filter(Boolean)
                  const needsMilestones = deal.status === 'under_contract' && missing.length > 0
                  return <article key={deal.id} className="dashboard-attention-row">
                    <span className="dashboard-attention-icon"><Icons.ClipboardList size={17} aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <h4>{deal.name}</h4>
                      <p>{needsMilestones ? `Add ${missing.join(', ')}.` : reasons.join(' · ')}</p>
                      {deal.target_close_date && <p>Target closing: {formatDate(deal.target_close_date)}</p>}
                      {deal.is_locked === 1 && <p>Locked deal · review required</p>}
                      <Link to={`/transactions/${deal.id}`} className="dashboard-row-action">{needsMilestones ? 'Review milestones' : 'Review deal'} <Icons.ArrowRight size={14} aria-hidden="true" /></Link>
                    </div>
                  </article>
                })}</div>
              )}
              {doNowItems.length > 5 && <Link to="/transactions/pipeline" className="dashboard-row-action">View all {doNowItems.length} deals needing review <Icons.ArrowRight size={14} aria-hidden="true" /></Link>}
            </section>
            <section className="dashboard-panel" aria-labelledby="broker-closing-heading">
              <div className="dashboard-section-header"><div><h3 id="broker-closing-heading">Next 14 days</h3><p>Upcoming brokerage closings</p></div></div>
              {loading ? <p className="dashboard-empty" role="status">Loading closing dates…</p> : closingSoon.length === 0 ? (
                <div className="dashboard-empty"><strong>No closings scheduled</strong>Deals with a target closing in the next 14 days will appear here.</div>
              ) : closingSoon.slice().sort((a, b) => (a.target_close_date || '').localeCompare(b.target_close_date || '')).slice(0, 5).map(deal => (
                <article key={deal.id} className="dashboard-attention-row">
                  <div className="min-w-0"><p className="!mt-0 !text-brand-navy font-semibold">{formatDate(deal.target_close_date)}</p><h4 className="mt-1">{deal.name}</h4><Link to={`/transactions/${deal.id}`} className="dashboard-row-action">Review closing <Icons.ArrowRight size={14} aria-hidden="true" /></Link></div>
                </article>
              ))}
              <Link to="/transactions/pipeline?dashboard=closing" className="dashboard-row-action mt-3">View closing pipeline <Icons.ArrowRight size={14} aria-hidden="true" /></Link>
            </section>
          </div>
        </>
      )}
      <DashboardTools modules={allowedAppModules} quickLinks={visibleQuickLinks} onEditQuickLinks={onEditQuickLinks} />
    </div>
  )
}
