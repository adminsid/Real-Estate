import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as Icons from 'lucide-react'
import { Bookmark, ExternalLink, LayoutGrid, Lock, Pin, RotateCcw, Search, X } from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { useAllowedApps } from '@/hooks/useAllowedApps'
import { useDashboardPreferences } from '@/hooks/useDashboardPreferences'
import { getWorkspaceCategoryLabel, WORKSPACE_CATEGORIES } from '@/utils/constants'
import type { AppModule } from '@/types'

const CATEGORY_ORDER: string[] = WORKSPACE_CATEGORIES.map((c) => c.id)

function getCategoryLabel(categoryId: string): string {
  return getWorkspaceCategoryLabel(categoryId)
}

function renderAppIcon(iconName: string, color?: string) {
  const Icon =
    (Icons as unknown as Record<string, Icons.LucideIcon>)[iconName] || Icons.LayoutGrid
  return <Icon className="h-5 w-5" style={{ color: color || 'var(--ws-primary)' }} aria-hidden="true" />
}

export function AppsHubPage() {
  const apps = useAllowedApps()
  const [searchParams, setSearchParams] = useSearchParams()
  const { pinnedApps, togglePinnedApp, resetPinnedApps, isSaving } = useDashboardPreferences()
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>(() => searchParams.get('category') || 'all')

  useEffect(() => {
    const paramCat = searchParams.get('category')
    if (paramCat) setCategoryFilter(paramCat)
  }, [searchParams])

  const selectCategory = (id: string) => {
    setCategoryFilter(id)
    if (id === 'all') {
      searchParams.delete('category')
      setSearchParams(searchParams, { replace: true })
    } else {
      setSearchParams({ category: id }, { replace: true })
    }
  }

  const pinnedSet = useMemo(() => new Set(pinnedApps), [pinnedApps])

  const pinnedList = useMemo(
    () =>
      pinnedApps
        .map((id) => apps.find((app) => app.id === id))
        .filter((app): app is AppModule => Boolean(app)),
    [pinnedApps, apps],
  )

  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const app of apps) {
      counts.set(app.category, (counts.get(app.category) || 0) + 1)
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => {
        const ia = CATEGORY_ORDER.indexOf(a)
        const ib = CATEGORY_ORDER.indexOf(b)
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      })
      .map(([id, count]) => ({
        id,
        label: getCategoryLabel(id),
        count,
      }))
  }, [apps])

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    return apps.filter((app) => {
      if (categoryFilter === 'pinned' && !pinnedSet.has(app.id)) return false
      if (categoryFilter === 'external' && !app.externalUrl) return false
      if (!['all', 'pinned', 'external'].includes(categoryFilter) && app.category !== categoryFilter) {
        return false
      }
      if (!q) return true
      return (
        app.name.toLowerCase().includes(q) ||
        (app.description || '').toLowerCase().includes(q) ||
        getCategoryLabel(app.category).toLowerCase().includes(q)
      )
    })
  }, [apps, categoryFilter, pinnedSet, search])

  const externalCount = useMemo(() => apps.filter((a) => Boolean(a.externalUrl)).length, [apps])

  const renderCard = (app: AppModule) => {
    const isPinned = pinnedSet.has(app.id)
    const isComingSoon = app.status === 'coming_soon'
    const href = app.externalUrl || app.path

    const cardBody = (
      <div className="flex flex-col justify-between h-full gap-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div
              className="h-11 w-11 rounded-ws-md flex items-center justify-center flex-shrink-0 border border-ws-border-subtle"
              style={{ backgroundColor: `${app.color || '#0F2040'}14` }}
            >
              {renderAppIcon(app.icon, app.color)}
            </div>
            <div className="flex items-center gap-1.5">
              {app.externalUrl && !isComingSoon && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-semibold text-ws-ink-subtle">
                  External <ExternalLink className="h-2.5 w-2.5" />
                </span>
              )}
              {isComingSoon && (
                <span className="inline-flex items-center gap-1 rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-semibold text-ws-ink-muted">
                  <Lock className="h-2.5 w-2.5" /> Soon
                </span>
              )}
              {!isComingSoon && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    void togglePinnedApp(app.id)
                  }}
                  title={isPinned ? 'Unpin from Dashboard & Launcher' : 'Pin to Dashboard & Launcher'}
                  aria-label={isPinned ? `Unpin ${app.name}` : `Pin ${app.name}`}
                  aria-pressed={isPinned}
                  className={clsx(
                    'rounded-ws-sm p-1.5 transition-colors cursor-pointer',
                    isPinned
                      ? 'bg-ws-warning-soft text-ws-warning hover:opacity-80'
                      : 'text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink',
                  )}
                >
                  <Pin className={clsx('h-3.5 w-3.5', isPinned && 'fill-current')} />
                </button>
              )}
            </div>
          </div>

          <h3 className="mt-3.5 text-sm font-bold text-ws-ink-strong group-hover:text-ws-link">
            {app.name}
          </h3>
          <p className="mt-1 text-xs text-ws-ink-muted leading-relaxed line-clamp-2">
            {app.description}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-ws-border-subtle pt-3 text-xs">
          <span className="text-[11px] font-medium text-ws-ink-subtle">
            {getCategoryLabel(app.category)}
          </span>
          {!isComingSoon && (
            <span className="font-semibold text-ws-link group-hover:underline">
              {app.externalUrl ? 'Launch ↗' : 'Open →'}
            </span>
          )}
        </div>
      </div>
    )

    const cardClass = clsx(
      'group block rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs transition-all',
      isComingSoon
        ? 'opacity-60 cursor-not-allowed'
        : 'hover:border-ws-primary/50 hover:shadow-md cursor-pointer',
    )

    if (isComingSoon) {
      return (
        <div key={app.id} className={cardClass} aria-disabled="true">
          {cardBody}
        </div>
      )
    }

    if (app.externalUrl) {
      return (
        <a key={app.id} href={href} target="_blank" rel="noopener noreferrer" className={cardClass}>
          {cardBody}
        </a>
      )
    }

    return (
      <Link key={app.id} to={href} className={cardClass}>
        {cardBody}
      </Link>
    )
  }

  return (
    <Layout title="Apps">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ws-border pb-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-ws-md bg-ws-primary-soft border border-ws-border flex items-center justify-center">
              <LayoutGrid className="h-5 w-5 text-ws-primary" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-ws-ink-strong">Apps Hub</h2>
              <p className="text-sm text-ws-ink-muted">
                Browse every Workspace module and partner portal. Pin your daily tools to sync them across devices.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-ws-ink-muted">
            {isSaving && <span className="font-medium text-ws-ink-subtle">Syncing…</span>}
            <Link
              to="/resources/bookmarks"
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover"
            >
              <Bookmark className="h-3.5 w-3.5 text-ws-primary" /> Bookmarks Library
            </Link>
            <button
              type="button"
              onClick={() => void resetPinnedApps()}
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset pinned
            </button>
          </div>
        </div>

        {/* Pinned Quick Launch Strip (when browsing All without search) */}
        {!search && categoryFilter === 'all' && pinnedList.length > 0 && (
          <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-ws-ink-strong flex items-center gap-1.5">
                  <Pin className="h-3.5 w-3.5 text-ws-warning fill-current" />
                  Pinned to Dashboard & Launcher ({pinnedList.length})
                </h3>
                <p className="text-xs text-ws-ink-muted">
                  These apps appear first on your Dashboard and in the top-bar launcher.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {pinnedList.map((app) => {
                const tileContent = (
                  <>
                    <div
                      className="h-9 w-9 rounded-ws-sm flex items-center justify-center flex-shrink-0"
                      style={{ backgroundColor: `${app.color || '#0F2040'}14` }}
                    >
                      {renderAppIcon(app.icon, app.color)}
                    </div>
                    <span className="text-xs font-semibold text-ws-ink truncate flex-1">{app.name}</span>
                  </>
                )
                const tileClass =
                  'flex items-center gap-2.5 rounded-ws-md border border-ws-border bg-ws-subtle/70 px-3 py-2.5 hover:border-ws-primary/40 hover:bg-ws-surface transition-all min-w-0'

                return app.externalUrl ? (
                  <a key={app.id} href={app.externalUrl} target="_blank" rel="noopener noreferrer" className={tileClass}>
                    {tileContent}
                  </a>
                ) : (
                  <Link key={app.id} to={app.path} className={tileClass}>
                    {tileContent}
                  </Link>
                )
              })}
            </div>
          </section>
        )}

        {/* Search & Category Filter Pills */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-ws-md border border-ws-border-input bg-ws-surface px-3.5 py-2.5 max-w-md shadow-2xs focus-within:ring-2 focus-within:ring-ws-ring">
            <Search className="h-4 w-4 text-ws-ink-muted flex-shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search apps, tools, or portals…"
              className="flex-1 bg-transparent text-sm text-ws-ink placeholder:text-ws-ink-muted focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="text-ws-ink-muted hover:text-ws-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
            {[
              { id: 'all', label: 'All Apps', count: apps.length },
              { id: 'pinned', label: 'Pinned', count: pinnedList.length },
              ...categories,
              ...(externalCount > 0 ? [{ id: 'external', label: 'External Portals', count: externalCount }] : []),
            ].map((pill) => {
              const active = categoryFilter === pill.id
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => selectCategory(pill.id)}
                  className={clsx(
                    'flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    active
                      ? 'border-ws-primary bg-ws-primary text-ws-primary-foreground'
                      : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover',
                  )}
                >
                  <span>{pill.label}</span>
                  <span className={clsx('text-[10px] tabular-nums', active ? 'opacity-80' : 'text-ws-ink-muted')}>
                    {pill.count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* App Directory Grid */}
        {filteredApps.length === 0 ? (
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface py-16 text-center shadow-2xs">
            <LayoutGrid className="h-10 w-10 text-ws-ink-muted opacity-40 mx-auto mb-3" />
            <p className="text-sm font-semibold text-ws-ink-strong">No matching apps</p>
            <p className="text-xs text-ws-ink-muted mt-1">Try a different search or category filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredApps.map(renderCard)}
          </div>
        )}
      </div>
    </Layout>
  )
}
