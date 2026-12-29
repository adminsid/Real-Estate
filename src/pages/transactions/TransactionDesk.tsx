import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  ShieldAlert,
  DollarSign,
  FileCheck,
  Calendar,
  Activity,
  Users,
  CheckCircle2,
  XCircle,
  Award,
  ExternalLink,
  Search,
  ArrowLeft,
  X,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { apiFetch } from '@/utils/api'
import { useAuth } from '@/context/AuthContext'
import { SkeletonTable } from '@/components/common/SkeletonLoader'
import { toast } from '@/lib/feedback'
import clsx from 'clsx'

type GCIStats = {
  totalClosed: number
  totalPending: number
  byAgent: Array<{
    agentName: string
    closed: number
    pending: number
  }>
  transactions: Array<{
    id: string
    name: string
    status: string
    commission: number
    agentName: string
    closeDate: string | null
  }>
}

type EscrowItem = {
  id: string
  name: string
  earnestMoneyAmount: number
  earnestMoneyStatus: 'pending' | 'deposited' | 'returned' | 'released'
  earnestMoneyNotes: string | null
}

type ComplianceItem = {
  id: string
  transactionId: string
  transactionName: string
  title: string
  documentKey: string
  approvalStatus: 'pending' | 'approved' | 'rejected'
  updatedAt: string
}

type LicenseItem = {
  name: string
  email: string
  licenseNumber: string
  licenseExpiration: string
  daysRemaining: number
}

type DeskData = {
  gci: GCIStats
  escrow: EscrowItem[]
  compliance: ComplianceItem[]
  licenses: LicenseItem[]
}

export function TransactionDeskPage() {
  const { formatDateTime, formatDate } = useWorkspaceDateTime()
  const { user } = useAuth()
  const [data, setData] = useState<DeskData | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'compliance' | 'gci' | 'escrow' | 'licenses'>('compliance')
  const [search, setSearch] = useState('')
  const [rejectingItem, setRejectingItem] = useState<ComplianceItem | null>(null)
  const [rejectNotes, setRejectNotes] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const fetchDeskData = async () => {
    try {
      const res = await apiFetch<DeskData>('/api/broker/desk')
      setData(res)
    } catch (e) {
      console.error(e)
      toast.error('Failed to load Transaction Desk data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDeskData()
  }, [])

  const handleApprove = async (item: ComplianceItem) => {
    setBusyId(item.id)
    try {
      await apiFetch(`/api/transactions/${item.transactionId}/tasks/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ approval_status: 'approved' }),
      })
      toast.success(`Approved "${item.title}" for ${item.transactionName}.`)
      await fetchDeskData()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Approval failed')
    } finally {
      setBusyId(null)
    }
  }

  const handleRejectSubmit = async () => {
    if (!rejectingItem || !rejectNotes.trim()) return
    setBusyId(rejectingItem.id)
    try {
      await apiFetch(`/api/transactions/${rejectingItem.transactionId}/tasks/${rejectingItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          approval_status: 'rejected',
          approval_notes: rejectNotes.trim(),
        }),
      })
      toast.info(`Returned "${rejectingItem.title}" with rejection notes.`)
      setRejectingItem(null)
      setRejectNotes('')
      await fetchDeskData()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Rejection failed')
    } finally {
      setBusyId(null)
    }
  }

  const q = search.trim().toLowerCase()
  const filteredCompliance = useMemo(
    () =>
      (data?.compliance || []).filter(
        (item) =>
          !q ||
          item.transactionName.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.documentKey.toLowerCase().includes(q),
      ),
    [data?.compliance, q],
  )
  const filteredAgents = useMemo(
    () =>
      (data?.gci.byAgent || []).filter((agent) => !q || agent.agentName.toLowerCase().includes(q)),
    [data?.gci.byAgent, q],
  )
  const filteredTransactions = useMemo(
    () =>
      (data?.gci.transactions || []).filter(
        (tx) =>
          !q ||
          tx.name.toLowerCase().includes(q) ||
          tx.agentName.toLowerCase().includes(q) ||
          tx.status.toLowerCase().includes(q),
      ),
    [data?.gci.transactions, q],
  )
  const filteredEscrow = useMemo(
    () =>
      (data?.escrow || []).filter(
        (item) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.earnestMoneyStatus.toLowerCase().includes(q) ||
          (item.earnestMoneyNotes || '').toLowerCase().includes(q),
      ),
    [data?.escrow, q],
  )
  const filteredLicenses = useMemo(
    () =>
      (data?.licenses || []).filter(
        (item) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          item.email.toLowerCase().includes(q) ||
          item.licenseNumber.toLowerCase().includes(q),
      ),
    [data?.licenses, q],
  )

  const expiringLicensesCount = useMemo(
    () => (data?.licenses || []).filter((l) => l.daysRemaining <= 90).length,
    [data?.licenses],
  )

  if (!user || (user.role !== 'broker' && user.role !== 'admin')) {
    return (
      <Layout title="Transaction Compliance Desk">
        <div className="flex items-center justify-center h-64 rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
          <p className="text-sm text-ws-ink-muted">
            Only brokers and admins have access to the Transaction Desk.
          </p>
        </div>
      </Layout>
    )
  }

  return (
    <Layout title="Transaction Compliance Desk">
      <div className="space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <FileCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">
                Transaction Desk &amp; Compliance
              </h2>
              <p className="text-sm text-ws-ink-muted">
                Review compliance documents, track GCI &amp; escrow ledgers, and monitor agent licenses.
              </p>
            </div>
          </div>
          <Link
            to="/transactions/pipeline"
            className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Deals Pipeline
          </Link>
        </header>

        {/* KPI Snapshot Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setTab('gci')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Closed GCI
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              ${data?.gci.totalClosed.toLocaleString() ?? '0'}
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <Award className="h-3 w-3" /> Finalized commission
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab('gci')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Pending Pipeline GCI
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              ${data?.gci.totalPending.toLocaleString() ?? '0'}
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-ws-link">
              <Activity className="h-3 w-3" /> Active &amp; under contract
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab('compliance')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Compliance Queue
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {data?.compliance.length ?? 0}
            </p>
            <p
              className={clsx(
                'mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium',
                (data?.compliance.length || 0) > 0 ? 'text-amber-700' : 'text-ws-ink-muted',
              )}
            >
              <ShieldAlert className="h-3 w-3" />
              {(data?.compliance.length || 0) > 0 ? 'Awaiting broker review' : 'Queue is clear'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTab('licenses')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Expiring Licenses
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {expiringLicensesCount}
            </p>
            <p
              className={clsx(
                'mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium',
                expiringLicensesCount > 0 ? 'text-red-600' : 'text-ws-ink-muted',
              )}
            >
              <Calendar className="h-3 w-3" /> Within 90 days
            </p>
          </button>
        </div>

        {/* Segmented Tabs + Quick Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Transaction desk sections"
            className="inline-flex flex-wrap rounded-ws-md border border-ws-border bg-ws-subtle p-1"
          >
            {[
              { id: 'compliance' as const, label: 'Compliance Queue', icon: FileCheck, badge: data?.compliance.length || 0, tone: 'amber' },
              { id: 'gci' as const, label: 'Commissions & GCI', icon: DollarSign, badge: 0, tone: 'neutral' },
              { id: 'escrow' as const, label: 'Escrow Ledger', icon: ShieldAlert, badge: data?.escrow.length || 0, tone: 'neutral' },
              { id: 'licenses' as const, label: 'Agent Licenses', icon: Calendar, badge: expiringLicensesCount, tone: 'red' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  tab === item.id
                    ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                    : 'text-ws-ink-muted hover:text-ws-ink',
                )}
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
                {item.badge > 0 && (
                  <span
                    className={clsx(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                      item.tone === 'amber'
                        ? 'bg-amber-100 text-amber-800'
                        : item.tone === 'red'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-ws-muted text-ws-ink-secondary',
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ws-ink-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter current tab…"
              className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface pl-8 pr-7 py-1.5 text-xs text-ws-ink-strong placeholder:text-ws-ink-muted focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ws-ink-muted hover:text-ws-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Main Content Surface */}
        {loading ? (
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
            <SkeletonTable rows={5} cols={5} />
          </div>
        ) : (
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface overflow-hidden shadow-2xs">
            {tab === 'compliance' && (
              <div>
                {filteredCompliance.length === 0 ? (
                  <div className="p-12 text-center text-ws-ink-muted">
                    <FileCheck className="h-8 w-8 mx-auto mb-2 opacity-35" />
                    <p className="text-sm font-semibold text-ws-ink-strong">
                      {q ? 'No matching compliance items' : 'Compliance queue is clear'}
                    </p>
                    <p className="text-xs mt-1">
                      {q ? 'Try clearing your search filter.' : 'No documents currently pending broker approval.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-ws-subtle text-ws-ink-muted border-b border-ws-border text-left">
                          <th className="font-semibold px-5 py-3">Deal / Transaction</th>
                          <th className="font-semibold px-5 py-3">Requirement / Task</th>
                          <th className="font-semibold px-5 py-3">Attachment</th>
                          <th className="font-semibold px-5 py-3">Submitted</th>
                          <th className="text-right font-semibold px-5 py-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ws-border-subtle">
                        {filteredCompliance.map((item) => (
                          <tr key={item.id} className="hover:bg-ws-subtle/60 transition-colors">
                            <td className="px-5 py-3.5 font-semibold text-ws-ink-strong">
                              <Link
                                to={`/transactions/${item.transactionId}`}
                                className="hover:text-ws-link hover:underline inline-flex items-center gap-1"
                              >
                                {item.transactionName}
                                <ExternalLink className="h-3 w-3 text-ws-ink-muted" />
                              </Link>
                            </td>
                            <td className="px-5 py-3.5 text-ws-ink-secondary">{item.title}</td>
                            <td className="px-5 py-3.5 font-mono text-[11px] text-ws-link">
                              <a
                                href={`/api/transactions/${item.transactionId}/documents/${item.documentKey}`}
                                target="_blank"
                                rel="noreferrer"
                                className="hover:underline inline-flex items-center gap-1"
                              >
                                {item.documentKey.slice(-22)}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </td>
                            <td className="px-5 py-3.5 text-ws-ink-muted">
                              {formatDateTime(item.updatedAt)}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="flex gap-2 justify-end">
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => handleApprove(item)}
                                  className="inline-flex items-center gap-1 rounded-ws-xs border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => setRejectingItem(item)}
                                  className="inline-flex items-center gap-1 rounded-ws-xs border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" /> Reject
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'gci' && (
              <div className="p-6 space-y-8">
                <div>
                  <h3 className="text-sm font-bold text-ws-ink-strong mb-3 flex items-center gap-2">
                    <Users className="h-4 w-4 text-ws-ink-muted" />
                    Gross Commission Income by Agent
                  </h3>
                  <div className="overflow-x-auto rounded-ws-md border border-ws-border">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-ws-subtle text-ws-ink-muted border-b border-ws-border text-left">
                          <th className="px-4 py-2.5 font-semibold">Agent</th>
                          <th className="px-4 py-2.5 font-semibold">Closed GCI</th>
                          <th className="px-4 py-2.5 font-semibold">Pending GCI</th>
                          <th className="px-4 py-2.5 font-semibold">Total Represented</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ws-border-subtle">
                        {filteredAgents.map((agent, i) => (
                          <tr key={i} className="hover:bg-ws-subtle/60">
                            <td className="px-4 py-3 font-semibold text-ws-ink-strong">{agent.agentName}</td>
                            <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums">
                              ${agent.closed.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 font-medium text-ws-link tabular-nums">
                              ${agent.pending.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 font-bold text-ws-ink-strong tabular-nums">
                              ${(agent.closed + agent.pending).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-ws-ink-strong mb-3 flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-ws-ink-muted" />
                    Consolidated Commission Ledger
                  </h3>
                  <div className="overflow-x-auto rounded-ws-md border border-ws-border">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-ws-subtle text-ws-ink-muted border-b border-ws-border text-left">
                          <th className="px-4 py-2.5 font-semibold">Transaction</th>
                          <th className="px-4 py-2.5 font-semibold">Agent</th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                          <th className="px-4 py-2.5 font-semibold">Commission</th>
                          <th className="px-4 py-2.5 font-semibold">Close Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ws-border-subtle">
                        {filteredTransactions.map((tx, i) => (
                          <tr key={i} className="hover:bg-ws-subtle/60">
                            <td className="px-4 py-3 font-semibold text-ws-ink-strong">
                              <Link
                                to={`/transactions/${tx.id}`}
                                className="hover:text-ws-link hover:underline inline-flex items-center gap-1"
                              >
                                {tx.name}
                                <ExternalLink className="h-3 w-3 text-ws-ink-muted" />
                              </Link>
                            </td>
                            <td className="px-4 py-3 text-ws-ink-secondary">{tx.agentName}</td>
                            <td className="px-4 py-3">
                              <span
                                className={clsx(
                                  'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase',
                                  tx.status === 'closed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : tx.status === 'under_contract'
                                      ? 'bg-blue-100 text-blue-800'
                                      : tx.status === 'fallen_through'
                                        ? 'bg-red-100 text-red-800'
                                        : 'bg-ws-muted text-ws-ink-secondary',
                                )}
                              >
                                {tx.status.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-ws-ink-strong tabular-nums">
                              ${tx.commission.toLocaleString()}
                            </td>
                            <td className="px-4 py-3 text-ws-ink-muted">
                              {tx.closeDate ? formatDate(tx.closeDate) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {tab === 'escrow' && (
              <div>
                {filteredEscrow.length === 0 ? (
                  <div className="p-12 text-center text-ws-ink-muted">
                    <ShieldAlert className="h-8 w-8 mx-auto mb-2 opacity-35" />
                    <p className="text-sm font-semibold text-ws-ink-strong">No matching escrow records</p>
                    <p className="text-xs mt-1">Transactions holding earnest money escrow will appear here.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-ws-subtle text-ws-ink-muted border-b border-ws-border text-left">
                          <th className="px-5 py-3 font-semibold">Transaction</th>
                          <th className="px-5 py-3 font-semibold">Earnest Money Held</th>
                          <th className="px-5 py-3 font-semibold">Escrow Status</th>
                          <th className="px-5 py-3 font-semibold">Ledger Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ws-border-subtle">
                        {filteredEscrow.map((item) => (
                          <tr key={item.id} className="hover:bg-ws-subtle/60">
                            <td className="px-5 py-3.5 font-semibold text-ws-ink-strong">
                              <Link
                                to={`/transactions/${item.id}`}
                                className="hover:text-ws-link hover:underline inline-flex items-center gap-1"
                              >
                                {item.name}
                                <ExternalLink className="h-3 w-3 text-ws-ink-muted" />
                              </Link>
                            </td>
                            <td className="px-5 py-3.5 font-bold text-ws-ink-strong tabular-nums">
                              ${item.earnestMoneyAmount.toLocaleString()}
                            </td>
                            <td className="px-5 py-3.5">
                              <span
                                className={clsx(
                                  'rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                                  item.earnestMoneyStatus === 'deposited'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : item.earnestMoneyStatus === 'released'
                                      ? 'bg-blue-100 text-blue-800'
                                      : item.earnestMoneyStatus === 'returned'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-ws-muted text-ws-ink-secondary',
                                )}
                              >
                                {item.earnestMoneyStatus}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-ws-ink-muted italic">
                              {item.earnestMoneyNotes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'licenses' && (
              <div>
                {filteredLicenses.length === 0 ? (
                  <div className="p-12 text-center text-ws-ink-muted">
                    <Calendar className="h-8 w-8 mx-auto mb-2 opacity-35" />
                    <p className="text-sm font-semibold text-ws-ink-strong">No license records found</p>
                    <p className="text-xs mt-1">Team members with registered license expiration dates will appear here.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-ws-subtle text-ws-ink-muted border-b border-ws-border text-left">
                          <th className="px-5 py-3 font-semibold">Agent</th>
                          <th className="px-5 py-3 font-semibold">Email</th>
                          <th className="px-5 py-3 font-semibold">License #</th>
                          <th className="px-5 py-3 font-semibold">Expiration</th>
                          <th className="px-5 py-3 font-semibold">Remaining</th>
                          <th className="px-5 py-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ws-border-subtle">
                        {filteredLicenses.map((item, i) => (
                          <tr key={i} className="hover:bg-ws-subtle/60">
                            <td className="px-5 py-3.5 font-semibold text-ws-ink-strong">{item.name}</td>
                            <td className="px-5 py-3.5 text-ws-ink-secondary">{item.email}</td>
                            <td className="px-5 py-3.5 font-mono text-[11px]">{item.licenseNumber}</td>
                            <td className="px-5 py-3.5 text-ws-ink-muted">
                              {formatDate(item.licenseExpiration)}
                            </td>
                            <td className="px-5 py-3.5 font-semibold text-ws-ink-strong tabular-nums">
                              {item.daysRemaining} days
                            </td>
                            <td className="px-5 py-3.5">
                              <span
                                className={clsx(
                                  'rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase',
                                  item.daysRemaining <= 30
                                    ? 'bg-red-100 text-red-800'
                                    : item.daysRemaining <= 90
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800',
                                )}
                              >
                                {item.daysRemaining <= 30 ? 'Critical' : item.daysRemaining <= 90 ? 'Warning' : 'Active'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reject Modal */}
      {rejectingItem && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          onClick={() => {
            setRejectingItem(null)
            setRejectNotes('')
          }}
        >
          <div
            className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 max-w-md w-full shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-ws-ink-strong">Reject Compliance Document</h3>
            <p className="text-ws-ink-muted text-xs leading-relaxed">
              Specify what needs to be fixed for <strong>{rejectingItem.title}</strong> on{' '}
              <strong>{rejectingItem.transactionName}</strong>.
            </p>
            <textarea
              className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface p-3 text-xs text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
              rows={4}
              placeholder="e.g. Missing signature on page 4, scan quality is too blurry..."
              value={rejectNotes}
              onChange={(e) => setRejectNotes(e.target.value)}
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setRejectingItem(null)
                  setRejectNotes('')
                }}
                className="rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRejectSubmit}
                disabled={!rejectNotes.trim() || busyId === rejectingItem.id}
                className="rounded-ws-sm bg-red-600 hover:bg-red-700 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                Submit Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
