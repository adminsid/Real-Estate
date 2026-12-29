import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useState, useEffect, useMemo } from 'react'
import { Layout } from '@/components/layout/Layout'
import {
  Home,
  Calendar,
  Clock,
  User,
  ExternalLink,
  ShieldAlert,
  Lock,
  X,
  Search,
  Copy,
  Check,
  Radio,
} from 'lucide-react'
import { Pagination } from '@/components/common/Pagination'
import { SkeletonCard } from '@/components/common/SkeletonLoader'
import { useAuth } from '@/context/AuthContext'
import { toast } from '@/lib/feedback'
import clsx from 'clsx'

interface OpenHouseEvent {
  id: string
  title: string
  property_address: string
  agent_name: string
  agent_email: string
  agent_phone?: string
  description?: string
  start_time: string
  end_time: string
  timezone: string
  listing_url?: string
  photo_key?: string
  status: string
  public_token: string
  /** Dedicated RSVP token — distinct from the sign-in portal token (public_token). */
  rsvp_token?: string
}

type TimeTab = 'upcoming' | 'live' | 'past' | 'all'

export function OpenHousesPage() {
  const { formatDateTime } = useWorkspaceDateTime()
  const { user } = useAuth()
  const [events, setEvents] = useState<OpenHouseEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showRestrictedModal, setShowRestrictedModal] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [timeFilter, setTimeFilter] = useState<TimeTab>('upcoming')
  const isBrokerOrAdmin = user && ['admin', 'broker'].includes(user.role)
  const PAGE_SIZE = 9

  useEffect(() => {
    const fetchOpenHouses = async () => {
      try {
        const res = await fetch('/api/openhouses', { credentials: 'include' })
        const json = await res.json()
        if (json.success && Array.isArray(json.data)) {
          setEvents(json.data)
        }
      } catch (e) {
        console.error('Failed to load open houses', e)
        toast.error('Unable to load open houses.')
      } finally {
        setIsLoading(false)
      }
    }
    fetchOpenHouses()
  }, [])

  const isEventPast = (e: OpenHouseEvent) => {
    try {
      return new Date(e.end_time) < new Date()
    } catch {
      return false
    }
  }

  const stats = useMemo(() => {
    const live = events.filter((e) => e.status === 'happening_now').length
    const upcoming = events.filter((e) => !isEventPast(e)).length
    const past = events.filter((e) => isEventPast(e)).length
    return { live, upcoming, past, total: events.length }
  }, [events])

  const timeFiltered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return events.filter((e) => {
      const past = isEventPast(e)
      if (timeFilter === 'upcoming' && past) return false
      if (timeFilter === 'live' && e.status !== 'happening_now') return false
      if (timeFilter === 'past' && !past) return false

      if (!q) return true
      return (
        e.title.toLowerCase().includes(q) ||
        e.property_address.toLowerCase().includes(q) ||
        e.agent_name.toLowerCase().includes(q)
      )
    })
  }, [events, search, timeFilter])

  useEffect(() => {
    setPage(1)
  }, [search, timeFilter])

  const totalPages = Math.max(1, Math.ceil(timeFiltered.length / PAGE_SIZE))
  const pagedEvents = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE
    return timeFiltered.slice(start, start + PAGE_SIZE)
  }, [timeFiltered, page])

  const copyLink = (key: string, url: string, label: string) => {
    void navigator.clipboard?.writeText(url).then(() => {
      setCopiedKey(key)
      toast.success(`${label} copied to clipboard.`)
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600)
    })
  }

  const handleCreateOpenHouseClick = () => {
    if (isBrokerOrAdmin) {
      window.open(
        '/api/sso/redirect?app=openhouse&return_to=/admin',
        '_blank',
        'noopener,noreferrer',
      )
    } else {
      setShowRestrictedModal(true)
    }
  }

  return (
    <Layout title="Open Houses">
      <div className="space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <Home className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">Open Houses</h2>
              <p className="text-sm text-ws-ink-muted">
                Live visitor sign-in sessions, RSVP portals, and scheduled brokerage open houses.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCreateOpenHouseClick}
              className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover transition-colors cursor-pointer"
            >
              {isBrokerOrAdmin ? (
                <>
                  Open House Admin <ExternalLink className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Schedule Open House
                </>
              )}
            </button>
          </div>
        </header>

        {/* KPI Snapshot Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setTimeFilter('live')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Live Now
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{stats.live}</p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-ws-ink-muted">
              <Radio className="h-3 w-3 text-emerald-600" /> Active sign-in portals
            </p>
          </button>
          <button
            type="button"
            onClick={() => setTimeFilter('upcoming')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Upcoming
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {stats.upcoming}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Scheduled &amp; live sessions</p>
          </button>
          <button
            type="button"
            onClick={() => setTimeFilter('past')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Completed
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">{stats.past}</p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Past open house logs</p>
          </button>
          <button
            type="button"
            onClick={() => setTimeFilter('all')}
            className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 text-left shadow-2xs hover:border-ws-primary/40 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Total Events
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">{stats.total}</p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">All brokerage events</p>
          </button>
        </div>

        {/* Segmented Filter Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Open house time filters"
            className="inline-flex flex-wrap rounded-ws-md border border-ws-border bg-ws-subtle p-1"
          >
            {(
              [
                { id: 'upcoming', label: 'Upcoming', count: stats.upcoming },
                { id: 'live', label: 'Happening Now', count: stats.live },
                { id: 'past', label: 'Past', count: stats.past },
                { id: 'all', label: 'All Events', count: stats.total },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={timeFilter === t.id}
                onClick={() => setTimeFilter(t.id)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  timeFilter === t.id
                    ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                    : 'text-ws-ink-muted hover:text-ws-ink',
                )}
              >
                {t.label}
                <span className="rounded-full bg-ws-muted px-1.5 py-0.5 text-[10px] font-bold text-ws-ink-secondary tabular-nums">
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ws-ink-muted" />
            <input
              type="search"
              placeholder="Search address, title, or agent…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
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

        {/* Event Cards */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[...Array(3)].map((_, i) => (
              <SkeletonCard key={i} lines={3} />
            ))}
          </div>
        ) : timeFiltered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xs">
            <Home className="h-10 w-10 text-ws-ink-muted opacity-35 mb-3" />
            <p className="text-ws-ink-strong font-bold text-sm">No open houses match this view</p>
            <p className="text-xs text-ws-ink-muted mt-1 max-w-sm text-center">
              Switch tabs, clear your search, or open the Open House Admin portal to schedule a new event.
            </p>
            <button
              type="button"
              onClick={handleCreateOpenHouseClick}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-ws-sm bg-ws-primary hover:bg-ws-primary-hover text-white font-semibold text-xs transition-colors cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {isBrokerOrAdmin ? 'Open House Admin' : 'Request Open House'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {pagedEvents.map((event) => {
              const photoUrl = event.photo_key
                ? `https://openhouse.primeamericarealestate.com/api/photo/${encodeURIComponent(event.photo_key)}`
                : null
              const signInUrl = `https://openhouse.primeamericarealestate.com/e/${event.public_token}`
              const rsvpUrl = event.rsvp_token
                ? `https://openhouse.primeamericarealestate.com/rsvp/${event.rsvp_token}`
                : null

              return (
                <article
                  key={event.id}
                  className="rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xs overflow-hidden flex flex-col hover:border-ws-border-input hover:shadow-md transition-all"
                >
                  <div className="relative h-44 w-full bg-ws-subtle overflow-hidden">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={event.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex flex-col items-center justify-center gap-1.5 text-ws-ink-muted">
                        <Home className="h-8 w-8 opacity-30" />
                        <span className="text-[11px] font-medium">No cover photo</span>
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5">
                      {event.status === 'happening_now' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-xs">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                          Live Now
                        </span>
                      ) : event.status === 'ended' || isEventPast(event) ? (
                        <span className="inline-flex items-center rounded-full bg-ws-surface/95 border border-ws-border px-2.5 py-0.5 text-[11px] font-semibold text-ws-ink-muted">
                          Ended
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-ws-surface/95 border border-ws-border px-2.5 py-0.5 text-[11px] font-semibold text-ws-primary">
                          Scheduled
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-bold text-ws-ink-strong leading-snug text-sm">
                        {event.title}
                      </h3>
                      <p className="text-xs text-ws-ink-muted mt-0.5 truncate">
                        {event.property_address}
                      </p>

                      <div className="mt-3.5 space-y-1.5 text-xs text-ws-ink-secondary">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-3.5 w-3.5 text-ws-ink-muted flex-shrink-0" />
                          <span>
                            {formatDateTime(event.start_time, event.timezone || 'America/New_York')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Clock className="h-3.5 w-3.5 text-ws-ink-muted flex-shrink-0" />
                          <span>
                            Ends {formatDateTime(event.end_time, event.timezone || 'America/New_York')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <User className="h-3.5 w-3.5 text-ws-ink-muted flex-shrink-0" />
                          <span className="truncate">{event.agent_name}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 pt-3 border-t border-ws-border-subtle">
                      <a
                        href={signInUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-ws-sm bg-ws-primary hover:bg-ws-primary-hover text-white text-xs font-semibold transition-colors"
                      >
                        Sign-In Portal
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => copyLink(`signin:${event.id}`, signInUrl, 'Sign-in link')}
                        title="Copy sign-in portal link"
                        aria-label={`Copy sign-in link for ${event.title}`}
                        className="rounded-ws-sm border border-ws-border bg-ws-surface p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                      >
                        {copiedKey === `signin:${event.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {rsvpUrl ? (
                        <>
                          <a
                            href={rsvpUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-ws-sm border border-ws-border bg-ws-subtle hover:bg-ws-hover text-ws-ink-strong text-xs font-semibold transition-colors"
                            title="Open RSVP page"
                          >
                            RSVP
                          </a>
                          <button
                            type="button"
                            onClick={() => copyLink(`rsvp:${event.id}`, rsvpUrl, 'RSVP link')}
                            title="Copy RSVP link"
                            aria-label={`Copy RSVP link for ${event.title}`}
                            className="rounded-ws-sm border border-ws-border bg-ws-surface p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                          >
                            {copiedKey === `rsvp:${event.id}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </>
                      ) : (
                        <span
                          className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-ws-sm border border-ws-border-subtle bg-ws-subtle/60 text-ws-ink-muted text-xs font-medium cursor-not-allowed"
                          title="RSVP link unavailable"
                        >
                          RSVP
                        </span>
                      )}

                      {event.listing_url && (
                        <a
                          href={event.listing_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center p-1.5 rounded-ws-sm border border-ws-border bg-ws-surface text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink transition-colors"
                          title="View Listing Details"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!isLoading && timeFiltered.length > 0 && (
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={timeFiltered.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            className="border border-ws-border bg-ws-surface rounded-ws-md px-4 py-3 flex items-center justify-between text-xs text-ws-ink-muted"
          />
        )}
      </div>

      {/* Direct Access Restricted Modal (Salesperson) */}
      {showRestrictedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setShowRestrictedModal(false)}
        >
          <div
            className="rounded-ws-lg border border-ws-border bg-ws-surface max-w-md w-full p-6 shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowRestrictedModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-ws-sm hover:bg-ws-hover text-ws-ink-muted hover:text-ws-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-ws-md bg-amber-50 border border-amber-200 flex items-center justify-center flex-shrink-0 text-amber-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ws-ink-strong leading-snug">
                  Broker &amp; Admin Portal
                </h3>
                <p className="text-xs font-semibold text-amber-700">Direct Access Restricted</p>
              </div>
            </div>

            <p className="text-xs text-ws-ink-secondary leading-relaxed mb-4">
              Open house event administration and public QR sign-in portals are provisioned centrally through the{' '}
              <strong>Prime America Broker &amp; Admin Portal</strong>.
            </p>

            <div className="bg-ws-subtle rounded-ws-md p-3.5 border border-ws-border text-xs text-ws-ink-secondary space-y-2 mb-5">
              <div className="flex items-start gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-ws-primary mt-1.5 flex-shrink-0" />
                <span>
                  To schedule an open house for your listing, contact your{' '}
                  <strong>Managing Broker</strong> or office administrator.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 mt-1.5 flex-shrink-0" />
                <span>
                  Once scheduled, your live sign-in portal and RSVP links automatically appear here.
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowRestrictedModal(false)}
              className="w-full py-2 px-4 bg-ws-primary hover:bg-ws-primary-hover text-white text-xs font-semibold rounded-ws-sm transition-colors cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      )}
    </Layout>
  )
}
