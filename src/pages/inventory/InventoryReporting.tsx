import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  Download,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { SkeletonTable } from '@/components/common/SkeletonLoader'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { confirmAction, toast } from '@/lib/feedback'

type Showing = {
  id: string
  inquiry_id?: string | null
  status?: string
  listing_id: string
  listing_address: string | null
  agent_id: string
  agent_name: string
  buyer_name: string
  shown_at: string
  feedback: string | null
  created_at: string
}

type UserTarget = {
  id: string
  name: string
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const s = String(value)
  if (s.includes('"') || s.includes(',') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`
  return s
}

export function InventoryReportingPage() {
  const { formatDateTime, formatDate, formatTime } = useWorkspaceDateTime()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [showings, setShowings] = useState<Showing[]>([])
  const [listings, setListings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [users, setUsers] = useState<UserTarget[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [search, setSearch] = useState('')

  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [agentId, setAgentId] = useState('')
  const [listingFilter, setListingFilter] = useState('')

  const [editingShowing, setEditingShowing] = useState<Showing | null>(null)
  const [editBuyerName, setEditBuyerName] = useState('')
  const [editShownAt, setEditShownAt] = useState('')
  const [editFeedback, setEditFeedback] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const handleStartEdit = (s: Showing) => {
    setEditingShowing(s)
    setEditBuyerName(s.buyer_name)
    const d = new Date(s.shown_at)
    const tzOffset = d.getTimezoneOffset() * 60000
    const localISOTime = new Date(d.getTime() - tzOffset).toISOString().slice(0, 16)
    setEditShownAt(localISOTime)
    setEditFeedback(s.feedback || '')
  }

  const handleSaveEdit = async () => {
    if (!editingShowing) return
    setSavingEdit(true)
    try {
      await apiFetch(`/api/showings/${editingShowing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          buyerName: editBuyerName.trim(),
          shownAt: new Date(editShownAt).toISOString(),
          feedback: editFeedback.trim() || undefined,
        }),
      })
      toast.success('Showing log updated.')
      setEditingShowing(null)
      await loadShowings()
    } catch (e: any) {
      toast.error(e?.message || 'Unable to update showing log.')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteShowing = async (id: string) => {
    if (!(await confirmAction('Delete this showing log permanently?'))) return
    try {
      await apiFetch(`/api/showings/${id}`, { method: 'DELETE' })
      toast.success('Showing log deleted.')
      await loadShowings()
    } catch (e: any) {
      toast.error(e?.message || 'Unable to delete showing log.')
    }
  }

  const listingOptions = useMemo(() => {
    const options = listings.map((l) => ({
      id: l.id,
      address: l.name || l.address || `Listing ${l.id.slice(0, 8)}`,
    }))
    const seen = new Set(options.map((o) => o.id))
    showings.forEach((s) => {
      if (!seen.has(s.listing_id)) {
        seen.add(s.listing_id)
        options.push({
          id: s.listing_id,
          address: s.listing_address || `Listing ${s.listing_id.slice(0, 8)}`,
        })
      }
    })
    return options
  }, [listings, showings])

  const getListingAddress = (listingId: string, fallbackAddress: string | null) => {
    const listing = listings.find((l) => l.id === listingId)
    return listing?.name || listing?.address || fallbackAddress || `Listing ${listingId.slice(0, 8)}`
  }

  const filteredShowings = useMemo(() => {
    const q = search.trim().toLowerCase()
    return showings.filter((s) => {
      if (listingFilter && s.listing_id !== listingFilter && s.listing_address !== listingFilter) {
        return false
      }
      if (!q) return true
      const addr = getListingAddress(s.listing_id, s.listing_address).toLowerCase()
      return (
        s.buyer_name.toLowerCase().includes(q) ||
        s.agent_name.toLowerCase().includes(q) ||
        addr.includes(q) ||
        (s.feedback || '').toLowerCase().includes(q)
      )
    })
  }, [showings, listingFilter, search, listings])

  const kpis = useMemo(() => {
    const uniqueListings = new Set(filteredShowings.map((s) => s.listing_id)).size
    const uniqueAgents = new Set(filteredShowings.map((s) => s.agent_id || s.agent_name)).size
    const withFeedback = filteredShowings.filter((s) => Boolean(s.feedback?.trim())).length
    return { total: filteredShowings.length, uniqueListings, uniqueAgents, withFeedback }
  }, [filteredShowings])

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = []
    if (dateFrom) chips.push({ key: 'from', label: `From: ${dateFrom}`, clear: () => setDateFrom('') })
    if (dateTo) chips.push({ key: 'to', label: `To: ${dateTo}`, clear: () => setDateTo('') })
    if (agentId) {
      const found = users.find((u) => u.id === agentId)
      chips.push({ key: 'agent', label: `Agent: ${found ? found.name : agentId}`, clear: () => setAgentId('') })
    }
    if (listingFilter) {
      const found = listingOptions.find((l) => l.id === listingFilter)
      chips.push({ key: 'listing', label: `Property: ${found ? found.address : listingFilter}`, clear: () => setListingFilter('') })
    }
    return chips
  }, [dateFrom, dateTo, agentId, listingFilter, users, listingOptions])

  const loadShowings = async (overrides?: { from?: string; to?: string; agent?: string }) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      const fromVal = overrides?.from ?? dateFrom
      const toVal = overrides?.to ?? dateTo
      const agentVal = overrides?.agent ?? agentId
      if (fromVal) params.set('dateFrom', new Date(fromVal).toISOString())
      if (toVal) params.set('dateTo', new Date(toVal).toISOString())
      if (agentVal) params.set('agentId', agentVal)
      const qs = params.toString()
      const data = await apiFetch(`/api/showings${qs ? `?${qs}` : ''}`)
      setShowings(Array.isArray(data) ? data : [])
    } catch (e: any) {
      console.error(e)
      toast.error('Failed to load showing logs.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadShowings()
    async function loadListings() {
      try {
        const res = await fetch('/api/listings')
        const json = await res.json()
        const list = json.listings || json.data || json || []
        setListings(Array.isArray(list) ? list : [])
      } catch (e) {
        console.error(e)
      }
    }
    loadListings()
  }, [])

  useEffect(() => {
    if (['admin', 'broker'].includes(user?.role || '')) {
      apiFetch('/api/contacts/tools/users')
        .then((d) => setUsers(Array.isArray(d) ? d : []))
        .catch(() => {})
    }
  }, [user])

  const exportCsv = () => {
    const headers = ['Date', 'Buyer Name', 'Listing', 'Agent', 'Feedback']
    const rows = filteredShowings.map((s) => ({
      Date: formatDateTime(s.shown_at),
      'Buyer Name': s.buyer_name,
      Listing: getListingAddress(s.listing_id, s.listing_address),
      Agent: s.agent_name,
      Feedback: s.feedback || '',
    }))
    const csv = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => csvCell(r[h as keyof typeof r])).join(',')),
    ].join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `showings-report-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${filteredShowings.length} showing records to CSV.`)
  }

  return (
    <Layout title="Showing Reports">
      <div className="space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">Showing Reports</h2>
              <p className="text-sm text-ws-ink-muted">
                Track property showings, buyer feedback, and agent tour activity across listings.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/listings')}
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Listings
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredShowings.length === 0}
              className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        </header>

        {/* KPI Snapshot Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Total Showings
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">{kpis.total}</p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Matching current filters</p>
          </div>
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Properties Shown
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {kpis.uniqueListings}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Distinct active listings</p>
          </div>
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Agents Showing
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {kpis.uniqueAgents}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Participating team members</p>
          </div>
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Feedback Logged
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {kpis.withFeedback}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">
              {kpis.total > 0 ? `${Math.round((kpis.withFeedback / kpis.total) * 100)}% completion` : 'No logs yet'}
            </p>
          </div>
        </div>

        {/* Main Card */}
        <section className="rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-ws-border-subtle">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ws-ink-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search buyer, property, agent, or feedback…"
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface pl-9 pr-8 py-2 text-xs text-ws-ink-strong placeholder:text-ws-ink-muted focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ws-ink-muted hover:text-ws-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-ws-sm border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                showFilters || activeFilterChips.length > 0
                  ? 'border-ws-primary/40 bg-ws-primary-soft text-ws-primary'
                  : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters{activeFilterChips.length > 0 ? ` · ${activeFilterChips.length}` : ''}
            </button>
          </div>

          {showFilters && (
            <div className="border-b border-ws-border-subtle bg-ws-subtle/60 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                  Date From
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink-strong"
                  />
                </label>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                  Date To
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink-strong"
                  />
                </label>
                {users.length > 0 && (
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                    Agent
                    <select
                      value={agentId}
                      onChange={(e) => setAgentId(e.target.value)}
                      className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink-strong"
                    >
                      <option value="">All Agents</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                  Property
                  <select
                    value={listingFilter}
                    onChange={(e) => setListingFilter(e.target.value)}
                    className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink-strong"
                  >
                    <option value="">All Listings</option>
                    {listingOptions.map((lo) => (
                      <option key={lo.id} value={lo.id}>
                        {lo.address || lo.id}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadShowings()}
                  className="rounded-ws-sm bg-ws-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
                >
                  Apply Date &amp; Agent Filters
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('')
                    setDateTo('')
                    setAgentId('')
                    setListingFilter('')
                    loadShowings({ from: '', to: '', agent: '' })
                  }}
                  className="text-xs font-semibold text-ws-link hover:underline cursor-pointer"
                >
                  Reset all
                </button>
              </div>
            </div>
          )}

          {activeFilterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-ws-border-subtle px-4 py-2.5 bg-ws-subtle/30">
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex items-center gap-1 rounded-full border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-medium text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                >
                  {chip.label}
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="p-4">
              <SkeletonTable rows={8} cols={5} />
            </div>
          ) : filteredShowings.length === 0 ? (
            <div className="p-12 text-center">
              <Clock className="h-10 w-10 text-ws-ink-muted opacity-35 mx-auto mb-3" />
              <p className="text-sm font-semibold text-ws-ink-strong">No showings match these filters</p>
              <p className="text-xs text-ws-ink-muted mt-1">
                Showing logs appear here once agents log tours from listing pages.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-ws-subtle text-ws-ink-muted border-b border-ws-border text-left">
                      <th className="px-4 py-3 font-semibold">Date &amp; Time</th>
                      <th className="px-4 py-3 font-semibold">Buyer</th>
                      <th className="px-4 py-3 font-semibold">Property</th>
                      <th className="px-4 py-3 font-semibold">Agent</th>
                      <th className="px-4 py-3 font-semibold">Feedback</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ws-border-subtle">
                    {filteredShowings.map((s) => (
                      <tr key={s.id} className="hover:bg-ws-subtle/60 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap text-ws-ink-strong font-medium">
                          {formatDate(s.shown_at)}{' '}
                          <span className="text-ws-ink-muted font-normal">{formatTime(s.shown_at)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-ws-ink-strong">{s.buyer_name}</span>
                          {s.status && (
                            <span className="block text-[11px] text-ws-ink-muted capitalize">
                              {s.status.replace(/_/g, ' ')}
                            </span>
                          )}
                        </td>
                        <td
                          className="px-4 py-3 text-ws-ink-secondary max-w-[240px] truncate"
                          title={getListingAddress(s.listing_id, s.listing_address)}
                        >
                          <button
                            type="button"
                            onClick={() => navigate(`/inventory/listings/${s.listing_id}`)}
                            className="hover:text-ws-link hover:underline text-left truncate max-w-full cursor-pointer"
                          >
                            {getListingAddress(s.listing_id, s.listing_address)}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-ws-ink-secondary">{s.agent_name}</td>
                        <td className="px-4 py-3 text-ws-ink-muted max-w-[240px] truncate">
                          {s.feedback || '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {s.inquiry_id && (
                              <button
                                type="button"
                                className="rounded-ws-xs px-2 py-1 text-xs font-semibold text-ws-link hover:bg-ws-hover cursor-pointer"
                                onClick={() => navigate(`/inventory/listings/${s.listing_id}`)}
                              >
                                Manage visits
                              </button>
                            )}
                            {!s.inquiry_id &&
                              (user?.role === 'admin' ||
                                user?.role === 'broker' ||
                                s.agent_id === user?.id) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(s)}
                                    className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-link cursor-pointer"
                                    title="Edit showing"
                                    aria-label={`Edit showing for ${s.buyer_name}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteShowing(s.id)}
                                    className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                    title="Delete showing"
                                    aria-label={`Delete showing for ${s.buyer_name}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 border-t border-ws-border-subtle text-[11px] font-medium text-ws-ink-muted">
                {filteredShowings.length} showing{filteredShowings.length !== 1 ? 's' : ''} shown
              </div>
            </>
          )}
        </section>
      </div>

      {editingShowing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setEditingShowing(null)}
        >
          <div
            className="w-full max-w-md rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ws-ink-strong">Edit Showing Log</h3>
              <button
                type="button"
                onClick={() => setEditingShowing(null)}
                className="rounded-ws-xs p-1 text-ws-ink-muted hover:bg-ws-hover cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-ws-ink-secondary">
                Buyer Name
                <input
                  type="text"
                  value={editBuyerName}
                  onChange={(e) => setEditBuyerName(e.target.value)}
                  className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
                  placeholder="Enter buyer's name"
                />
              </label>
              <label className="block text-xs font-semibold text-ws-ink-secondary">
                Shown At
                <input
                  type="datetime-local"
                  value={editShownAt}
                  onChange={(e) => setEditShownAt(e.target.value)}
                  className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
                />
              </label>
              <label className="block text-xs font-semibold text-ws-ink-secondary">
                Feedback
                <textarea
                  value={editFeedback}
                  onChange={(e) => setEditFeedback(e.target.value)}
                  placeholder="Buyer's feedback..."
                  rows={3}
                  className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
                />
              </label>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingShowing(null)}
                  className="flex-1 rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingEdit || !editBuyerName.trim() || !editShownAt}
                  onClick={handleSaveEdit}
                  className="flex-1 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
