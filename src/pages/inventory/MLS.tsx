import { ListingImage } from '@/components/inventory/ListingImage'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Home,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { Pagination } from '@/components/common/Pagination'
import { SkeletonTable } from '@/components/common/SkeletonLoader'
import { ListingDraftModal } from '@/components/inventory/ListingDraftModal'
import { ListingDialog } from '@/components/inventory/ListingDialog'
import { ListingStatusBadge } from '@/components/inventory/ListingContent'
import {
  prefetchListingResource,
  useListingResource,
  useListingSearch,
} from '@/components/inventory/listing-resource'
import {
  listingPrice,
  listingPhotos,
  canEditListing,
  listingPresentation,
} from '@/domain/listingContent'
import { getListingStreet, getListingPlace } from '@/domain/listingDisplay'
import { useAuth } from '@/context/AuthContext'
import { LISTING_STATUSES, PROPERTY_TYPES } from '@/utils/constants'
import type { ListingRecord, ListingDirectory } from '@/components/inventory/listing-types'
import '@/components/inventory/listings.css'

export * from '@/domain/listingFilters'
export { ListingStatusBadge } from '@/components/inventory/ListingContent'

function formatCompactMoney(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0'
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(2)}B`
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`
  if (amount >= 1_000) return `$${Math.round(amount / 1_000).toLocaleString()}K`
  return `$${Math.round(amount).toLocaleString()}`
}

function getSpecFacts(listing: ListingRecord): string[] {
  const facts = listingPresentation(listing)
    .primaryFacts.filter((fact) => !['price', 'rent'].includes(fact.id))
    .slice(0, 3)
    .map((fact) => `${fact.value} ${fact.label.toLowerCase()}`)
  if (facts.length > 0) return facts
  const fallback: string[] = []
  if (listing.bedrooms != null) fallback.push(`${listing.bedrooms} bd`)
  if (listing.bathrooms != null) fallback.push(`${listing.bathrooms} ba`)
  if (listing.sqft != null) fallback.push(`${Number(listing.sqft).toLocaleString()} sqft`)
  return fallback
}

export function MLSPage() {
  const { user, can } = useAuth(),
    location = useLocation(),
    [params, setParams] = useSearchParams()
  const manager = !!user && ['admin', 'broker'].includes(user.role)
  const view =
    params.get('view') ||
    (params.get('scope') === 'my'
      ? 'my'
      : params.get('status') === 'draft'
        ? 'drafts'
        : manager
          ? 'brokerage'
          : 'my')

  const [filters, setFilters] = useState(false),
    [draft, setDraft] = useState(false),
    [menu, setMenu] = useState<ListingRecord | null>(null),
    [copiedId, setCopiedId] = useState<string | null>(null)

  const canCreate = can('listings', 'write')

  useEffect(() => {
    if (!user || params.get('action') !== 'add-listing') return
    if (canCreate) setDraft(true)
    const next = new URLSearchParams(params)
    next.delete('action')
    setParams(next, { replace: true })
  }, [user, canCreate, params, setParams])

  const [mode, setMode] = useState<'table' | 'cards'>(() => {
    try {
      return localStorage.getItem('listing-view') === 'cards' ? 'cards' : 'table'
    } catch {
      return 'table'
    }
  })

  const switchMode = (next: 'table' | 'cards') => {
    setMode(next)
    try {
      localStorage.setItem('listing-view', next)
    } catch {}
  }

  const search = useListingSearch(params.get('q') || '')
  const query = new URLSearchParams(params)
  query.delete('action')
  query.set('directory', '1')
  query.set('view', view)
  query.set('limit', '20')
  query.set('q', search)
  if (query.get('status') === 'draft') query.delete('status')
  if (!query.has('status') && ['my', 'brokerage'].includes(view)) query.set('status', 'active')
  const rawPage = Number(params.get('page') || 1),
    page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  query.set('page', String(page))

  const resource = useListingResource<ListingDirectory>(`/api/listings?${query}`)
  const team = useListingResource<{ users: { id: string; name: string }[] }>(
    filters && manager ? '/api/contacts/tools/users' : null,
  )
  const people = Array.isArray(team.data)
    ? (team.data as { id: string; name: string }[])
    : team.data?.users || []

  const set = (key: string, value: string) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        value ? next.set(key, value) : next.delete(key)
        if (key !== 'page') next.delete('page')
        if (key === 'view') {
          next.delete('scope')
          next.delete('status')
        }
        return next
      },
      { replace: true },
    )

  const from = location.pathname + location.search,
    scrollKey = `listing-scroll:${from}`

  useEffect(() => {
    if (!resource.data) return
    let top = 0
    try {
      top = Number(sessionStorage.getItem(scrollKey) || 0)
    } catch {}
    const frame = requestAnimationFrame(() => window.scrollTo(0, top))
    return () => cancelAnimationFrame(frame)
  }, [scrollKey, resource.data])

  const remember = () => {
    try {
      sessionStorage.setItem(scrollKey, String(window.scrollY))
    } catch {}
  }

  const listings = resource.data?.listings || []
  const count = resource.data?.total || 0
  const filterKeys = ['status', 'type', 'agent', 'min', 'max', 'sort']
  const activeFilters = filterKeys.filter((key) => params.get(key))

  const viewTabs = useMemo(() => {
    const tabs: Array<{ id: string; label: string }> = manager
      ? [
          { id: 'brokerage', label: 'Brokerage' },
          { id: 'my', label: 'My Listings' },
          { id: 'drafts', label: 'Drafts' },
          { id: 'review', label: 'Needs Review' },
          { id: 'archived', label: 'Archived' },
        ]
      : [
          { id: 'my', label: 'My Listings' },
          { id: 'brokerage', label: 'Brokerage' },
          { id: 'drafts', label: 'Drafts' },
          { id: 'archived', label: 'Archived' },
        ]
    return tabs
  }, [manager])

  const summary = useMemo(() => {
    const priced = listings.map((l) => Number(l.price || 0)).filter((p) => Number.isFinite(p) && p > 0)
    const totalVolume = priced.reduce((sum, p) => sum + p, 0)
    const avgPrice = priced.length > 0 ? totalVolume / priced.length : 0
    const activeOnPage = listings.filter(
      (l) => String(l.status || '').trim().toLowerCase() === 'active',
    ).length
    const comingSoonOnPage = listings.filter((l) => {
      const s = String(l.status || '').trim().toLowerCase()
      return s === 'coming_soon' || s === 'coming soon'
    }).length
    const photographed = listings.filter((l) => listingPhotos(l).length > 0).length
    return { totalVolume, avgPrice, activeOnPage, comingSoonOnPage, photographed }
  }, [listings])

  const copyShareLink = (listing: ListingRecord) => {
    const sharePath =
      listing.sharePaths?.listingAgentPath ||
      listing.sharePaths?.sharedAgentPath ||
      `/inventory/listings/${listing.id}`
    const fullUrl = /^https?:\/\//.test(sharePath)
      ? sharePath
      : `${window.location.origin}${sharePath}`
    void navigator.clipboard?.writeText(fullUrl).then(() => {
      setCopiedId(listing.id)
      window.setTimeout(() => setCopiedId((curr) => (curr === listing.id ? null : curr)), 1600)
    })
  }

  const formatChipLabel = (key: string, val: string) => {
    if (key === 'status') {
      if (val === 'all') return 'Status: All'
      const found = LISTING_STATUSES.find((s) => s.value === val)
      return `Status: ${found ? found.label : val.replace(/_/g, ' ')}`
    }
    if (key === 'type') {
      const found = PROPERTY_TYPES.find((t) => t.value === val)
      return `Type: ${found ? found.label : val}`
    }
    if (key === 'agent') {
      const found = people.find((p) => p.id === val)
      return `Agent: ${found ? found.name : val}`
    }
    if (key === 'min') return `Min: $${Number(val).toLocaleString()}`
    if (key === 'max') return `Max: $${Number(val).toLocaleString()}`
    if (key === 'sort') {
      const sortLabels: Record<string, string> = {
        newest: 'Recently updated',
        oldest: 'Oldest updated',
        price_asc: 'Price low–high',
        price_desc: 'Price high–low',
      }
      return `Sort: ${sortLabels[val] || val}`
    }
    return `${key}: ${val}`
  }

  const currentViewLabel = viewTabs.find((t) => t.id === view)?.label || 'Listings'

  return (
    <Layout title="Listings">
      <div className="listings-page space-y-5">
        {/* Page Header */}
        <header className="listing-page-heading !mb-0 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2>Listings</h2>
              <p>Manage brokerage and personal properties, track drafts, and share presentations.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {manager && (
              <a
                href="https://inventory.primeamericarealestate.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover transition-colors"
              >
                Inventory Admin <ExternalLink className="h-3.5 w-3.5 text-ws-ink-muted" />
              </a>
            )}
            {canCreate && (
              <button
                type="button"
                className="listing-primary cursor-pointer"
                onClick={() => setDraft(true)}
              >
                <Plus className="h-4 w-4" /> New Listing
              </button>
            )}
          </div>
        </header>

        {/* KPI Snapshot Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              {currentViewLabel}
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {resource.data ? count.toLocaleString() : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Total matching properties</p>
          </div>
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              On This Page
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {resource.data
                ? summary.comingSoonOnPage > 0 && summary.activeOnPage === 0
                  ? `${summary.comingSoonOnPage} coming soon`
                  : summary.comingSoonOnPage > 0
                    ? `${summary.activeOnPage} active · ${summary.comingSoonOnPage} soon`
                    : `${summary.activeOnPage} active`
                : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">
              {resource.data
                ? `${summary.photographed} of ${listings.length} with photos`
                : 'Loading media status…'}
            </p>
          </div>
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Visible Volume
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {resource.data ? formatCompactMoney(summary.totalVolume) : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Combined asking price shown</p>
          </div>
          <div className="rounded-ws-md border border-ws-border bg-ws-surface px-4 py-3.5 shadow-2xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
              Average Price
            </p>
            <p className="mt-1 text-2xl font-bold text-ws-ink-strong tabular-nums">
              {resource.data && summary.avgPrice > 0 ? formatCompactMoney(summary.avgPrice) : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ws-ink-muted">Across priced properties shown</p>
          </div>
        </div>

        {/* Segmented View Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Listing views"
            className="inline-flex flex-wrap rounded-ws-md border border-ws-border bg-ws-subtle p-1"
          >
            {viewTabs.map((tab) => {
              const selected = view === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => set('view', tab.id)}
                  className={clsx(
                    'rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                    selected
                      ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                      : 'text-ws-ink-muted hover:text-ws-ink',
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-ws-ink-muted tabular-nums">
              {resource.data
                ? `${count.toLocaleString()} ${count === 1 ? 'listing' : 'listings'}`
                : 'Loading…'}
              {resource.refreshing ? ' · Updating…' : ''}
            </span>
          </div>
        </div>

        {/* Main Directory Card */}
        <section className="listing-directory">
          <div className="listing-toolbar">
            <div className="listing-search-wrap">
              <Search className="h-4 w-4 text-ws-ink-muted flex-shrink-0" />
              <label className="sr-only" htmlFor="listings-search-input">
                Search listings
              </label>
              <input
                id="listings-search-input"
                type="search"
                value={params.get('q') || ''}
                onChange={(event) => set('q', event.target.value)}
                placeholder="Search address, neighborhood, city, or listing ID…"
              />
              {params.get('q') && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => set('q', '')}
                  className="text-ws-ink-muted hover:text-ws-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-ws-sm border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                  filters || activeFilters.length > 0
                    ? 'border-ws-primary/40 bg-ws-primary-soft text-ws-primary'
                    : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover',
                )}
                aria-expanded={filters}
                onClick={() => setFilters(!filters)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filters{activeFilters.length ? ` · ${activeFilters.length}` : ''}
              </button>

              <div
                className="listing-mode inline-flex rounded-ws-sm border border-ws-border bg-ws-subtle p-0.5"
                role="group"
                aria-label="Display layout"
              >
                <button
                  type="button"
                  aria-label="Table view"
                  aria-pressed={mode === 'table'}
                  onClick={() => switchMode('table')}
                  className={clsx(
                    'inline-flex items-center gap-1 rounded-ws-xs px-2.5 py-1.5 text-xs font-semibold cursor-pointer',
                    mode === 'table'
                      ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                      : 'text-ws-ink-muted hover:text-ws-ink',
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Table</span>
                </button>
                <button
                  type="button"
                  aria-label="Card view"
                  aria-pressed={mode === 'cards'}
                  onClick={() => switchMode('cards')}
                  className={clsx(
                    'inline-flex items-center gap-1 rounded-ws-xs px-2.5 py-1.5 text-xs font-semibold cursor-pointer',
                    mode === 'cards'
                      ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                      : 'text-ws-ink-muted hover:text-ws-ink',
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Cards</span>
                </button>
              </div>
            </div>
          </div>

          {filters && (
            <div className="listing-filters border-t border-ws-border-subtle bg-ws-subtle/50 pt-4">
              <label>
                Market status
                <select
                  value={
                    params.get('status') || (['my', 'brokerage'].includes(view) ? 'active' : 'all')
                  }
                  onChange={(event) => set('status', event.target.value)}
                >
                  <option value="all">All statuses</option>
                  {LISTING_STATUSES.filter((status) => status.value !== 'draft').map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Property type
                <select
                  value={params.get('type') || ''}
                  onChange={(event) => set('type', event.target.value)}
                >
                  <option value="">All types</option>
                  {PROPERTY_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
              {manager && (
                <label>
                  Agent
                  <select
                    value={params.get('agent') || ''}
                    onChange={(event) => set('agent', event.target.value)}
                  >
                    <option value="">All agents</option>
                    {people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Minimum price
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={params.get('min') || ''}
                  onChange={(event) => set('min', event.target.value)}
                />
              </label>
              <label>
                Maximum price
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={params.get('max') || ''}
                  onChange={(event) => set('max', event.target.value)}
                />
              </label>
              <label>
                Sort
                <select
                  value={params.get('sort') || 'newest'}
                  onChange={(event) => set('sort', event.target.value)}
                >
                  <option value="newest">Recently updated</option>
                  <option value="oldest">Oldest updated</option>
                  <option value="price_asc">Price: low to high</option>
                  <option value="price_desc">Price: high to low</option>
                </select>
              </label>
            </div>
          )}

          {activeFilters.length > 0 && (
            <div className="listing-chips">
              {activeFilters.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => set(key, '')}
                  aria-label={`Remove ${key} filter`}
                  className="inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{formatChipLabel(key, params.get(key) || '')}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
              <button
                type="button"
                className="cursor-pointer !bg-transparent font-semibold text-ws-link hover:underline"
                onClick={() =>
                  setParams(
                    (previous) => {
                      const next = new URLSearchParams(previous)
                      filterKeys.forEach((key) => next.delete(key))
                      next.delete('page')
                      return next
                    },
                    { replace: true },
                  )
                }
              >
                Clear filters
              </button>
            </div>
          )}

          {resource.error && (
            <div role="alert" className="listing-notice mx-4">
              {resource.error}
              <button type="button" className="listing-text-button" onClick={resource.refresh}>
                Retry
              </button>
            </div>
          )}

          {resource.loading ? (
            <div className="p-4">
              <SkeletonTable rows={6} cols={5} />
            </div>
          ) : (
            <>
              {/* Table View */}
              <div className={`listing-table-wrap ${mode === 'cards' ? 'listing-hidden' : ''}`}>
                <table className="listing-table">
                  <thead>
                    <tr>
                      <th>Property</th>
                      <th>Details</th>
                      <th>Price / Rent</th>
                      <th>Status</th>
                      <th>Agent</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listings.map((listing) => {
                      const photo = listingPhotos(listing)[0]
                      const specs = getSpecFacts(listing)
                      const propType = listing.propertyType || listing.type || ''
                      return (
                        <tr key={listing.id}>
                          <td>
                            <Link
                              to={`/inventory/listings/${listing.id}`}
                              onPointerEnter={() =>
                                prefetchListingResource(
                                  `/api/listings/${encodeURIComponent(listing.id)}`,
                                )
                              }
                              onFocus={() =>
                                prefetchListingResource(
                                  `/api/listings/${encodeURIComponent(listing.id)}`,
                                )
                              }
                              state={{ from }}
                              onClick={remember}
                              className="listing-table-property"
                            >
                              {photo ? (
                                <ListingImage src={photo} width={320} alt="" loading="lazy" />
                              ) : (
                                <div className="listing-thumb-fallback" aria-hidden="true">
                                  <Home className="h-4 w-4" />
                                </div>
                              )}
                              <span>
                                <strong>{getListingStreet(listing) || 'Unnamed listing'}</strong>
                                <small>{getListingPlace(listing)}</small>
                              </span>
                            </Link>
                          </td>
                          <td>
                            <div className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-ws-ink-strong">
                                {propType || 'Property'}
                              </span>
                              {specs.length > 0 && (
                                <span className="block truncate text-[11px] text-ws-ink-muted mt-0.5">
                                  {specs.join(' · ')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="font-semibold text-ws-ink-strong tabular-nums">
                            {listingPrice(listing) || '—'}
                          </td>
                          <td>
                            <ListingStatusBadge status={listing.status} />
                          </td>
                          <td>
                            <span title={listing.listingAgentName || ''}>
                              {listing.listingAgentName || 'Unassigned'}
                            </span>
                          </td>
                          <td>
                            <div className="listing-row-actions">
                              <button
                                type="button"
                                onClick={() => copyShareLink(listing)}
                                title="Copy listing link"
                                aria-label={`Copy share link for ${getListingStreet(listing)}`}
                                className="listing-icon cursor-pointer"
                              >
                                {copiedId === listing.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <Link
                                to={`/inventory/listings/${listing.id}`}
                                onPointerEnter={() =>
                                  prefetchListingResource(
                                    `/api/listings/${encodeURIComponent(listing.id)}`,
                                  )
                                }
                                onFocus={() =>
                                  prefetchListingResource(
                                    `/api/listings/${encodeURIComponent(listing.id)}`,
                                  )
                                }
                                state={{ from }}
                                onClick={remember}
                                className="rounded-ws-xs px-2 py-1 text-xs font-semibold text-ws-link hover:bg-ws-hover"
                              >
                                Open<span className="sr-only"> {getListingStreet(listing)}</span>
                              </Link>
                              <button
                                type="button"
                                className="listing-icon cursor-pointer"
                                aria-label={`More actions for ${getListingStreet(listing)}`}
                                onClick={() => setMenu(listing)}
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Property Card Grid (and responsive mobile list) */}
              <div
                className={`listing-cards ${mode === 'table' ? 'listing-cards-responsive' : ''}`}
              >
                {listings.map((listing) => {
                  const photo = listingPhotos(listing)[0]
                  const specs = getSpecFacts(listing)
                  const propType = listing.propertyType || listing.type || ''
                  return (
                    <article
                      key={listing.id}
                      className="listing-property-card"
                    >
                      <Link
                        to={`/inventory/listings/${listing.id}`}
                        onPointerEnter={() =>
                          prefetchListingResource(`/api/listings/${encodeURIComponent(listing.id)}`)
                        }
                        onFocus={() =>
                          prefetchListingResource(`/api/listings/${encodeURIComponent(listing.id)}`)
                        }
                        state={{ from }}
                        onClick={remember}
                        className="listing-card-media"
                      >
                        {photo ? (
                          <ListingImage
                            width={640}
                            className="listing-card-photo"
                            src={photo}
                            alt={getListingStreet(listing)}
                            loading="lazy"
                          />
                        ) : (
                          <div className="listing-card-photo-empty" aria-hidden="true">
                            <Home className="h-8 w-8 opacity-35" />
                            <span>No photo yet</span>
                          </div>
                        )}
                        <div className="listing-card-badges">
                          <ListingStatusBadge status={listing.status} />
                          {propType && (
                            <span className="listing-card-type-pill">{propType}</span>
                          )}
                        </div>
                      </Link>

                      <div className="listing-card-body">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-base font-bold text-ws-ink-strong tabular-nums">
                            {listingPrice(listing) || 'Price TBD'}
                          </p>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => copyShareLink(listing)}
                              title="Copy listing link"
                              aria-label={`Copy share link for ${getListingStreet(listing)}`}
                              className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                            >
                              {copiedId === listing.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                              aria-label={`More actions for ${getListingStreet(listing)}`}
                              onClick={() => setMenu(listing)}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        <Link
                          className="listing-card-title mt-1 block truncate hover:text-ws-link hover:underline"
                          to={`/inventory/listings/${listing.id}`}
                          onPointerEnter={() =>
                            prefetchListingResource(`/api/listings/${encodeURIComponent(listing.id)}`)
                          }
                          onFocus={() =>
                            prefetchListingResource(`/api/listings/${encodeURIComponent(listing.id)}`)
                          }
                          state={{ from }}
                          onClick={remember}
                        >
                          {getListingStreet(listing) || 'Unnamed listing'}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-ws-ink-muted">
                          {getListingPlace(listing)}
                        </p>

                        {specs.length > 0 && (
                          <p className="mt-2 text-xs font-medium text-ws-ink-secondary">
                            {specs.join(' · ')}
                          </p>
                        )}

                        <div className="mt-3 flex items-center justify-between border-t border-ws-border-subtle pt-2.5 text-[11px] text-ws-ink-muted">
                          <span className="truncate">
                            {listing.listingAgentName || 'Unassigned'}
                          </span>
                          <Link
                            to={`/inventory/listings/${listing.id}`}
                            state={{ from }}
                            onClick={remember}
                            className="font-semibold text-ws-link hover:underline flex-shrink-0"
                          >
                            Open →
                          </Link>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>

              {!listings.length && !resource.error && (
                <div className="listing-empty">
                  <Building2 className="mx-auto mb-3 h-10 w-10 text-ws-ink-muted opacity-35" />
                  <h3>No listings match this view</h3>
                  <p>Try switching tabs, clearing search terms, or adjusting your filters.</p>
                </div>
              )}

              <Pagination
                page={page}
                totalPages={Math.max(1, Math.ceil(count / 20))}
                totalItems={count}
                pageSize={20}
                onPageChange={(value) => set('page', String(value))}
              />
            </>
          )}
        </section>

        {draft && (
          <ListingDraftModal
            isOpen
            onClose={() => setDraft(false)}
            onSuccess={() => {
              setDraft(false)
              resource.refresh()
            }}
          />
        )}

        {menu && (
          <ListingDialog
            title={getListingStreet(menu) || 'Listing actions'}
            onClose={() => setMenu(null)}
          >
            <div className="listing-action-list">
              <Link to={`/inventory/listings/${menu.id}`} state={{ from }} onClick={remember}>
                Open details
              </Link>
              <Link
                to={`/inventory/listings/${menu.id}?tab=sharing`}
                state={{ from }}
                onClick={remember}
              >
                Sharing and public preview
              </Link>
              <button
                type="button"
                onClick={() => {
                  copyShareLink(menu)
                  setMenu(null)
                }}
              >
                Copy share link
              </button>
              {can('listings', 'write') && canEditListing(menu, user) && menu.editUrl && (
                <a href={menu.editUrl} target="_blank" rel="noreferrer">
                  Edit in Inventory Admin ↗
                </a>
              )}
            </div>
          </ListingDialog>
        )}
      </div>
    </Layout>
  )
}

export const ListingsPage = MLSPage
