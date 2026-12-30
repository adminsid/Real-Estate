import { useState, useRef, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ExternalLink, LayoutGrid, Pin, Search, X } from 'lucide-react'
import * as Icons from 'lucide-react'
import clsx from 'clsx'
import { useAllowedApps } from '@/hooks/useAllowedApps'
import { useDashboardPreferences } from '@/hooks/useDashboardPreferences'
import type { AppModule } from '@/types'

export function AppsMenu() {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)
  const apps = useAllowedApps()
  const { pinnedApps } = useDashboardPreferences()

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false)
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen || !window.matchMedia('(max-width: 639px)').matches) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [isOpen])

  const activeApps = useMemo(() => apps.filter((a) => a.status !== 'coming_soon'), [apps])
  const pinnedSet = useMemo(() => new Set(pinnedApps), [pinnedApps])

  const { pinnedList, otherList } = useMemo(() => {
    const q = search.trim().toLowerCase()
    const matching = q
      ? activeApps.filter(
          (app) =>
            app.name.toLowerCase().includes(q) ||
            (app.description || '').toLowerCase().includes(q) ||
            app.category.toLowerCase().includes(q),
        )
      : activeApps

    const pinned = pinnedApps
      .map((id) => matching.find((app) => app.id === id))
      .filter((app): app is AppModule => Boolean(app))
    const others = matching.filter((app) => !pinnedSet.has(app.id))
    return { pinnedList: pinned, otherList: others }
  }, [activeApps, pinnedApps, pinnedSet, search])

  const renderTile = (app: AppModule) => {
    const Icon =
      (Icons as unknown as Record<string, Icons.LucideIcon>)[app.icon] || Icons.LayoutGrid

    const inner = (
      <>
        <div
          className="h-10 w-10 rounded-ws-md flex items-center justify-center mb-1.5 shadow-2xs transition-transform group-hover:scale-105"
          style={{ backgroundColor: `${app.color || '#0F2040'}15` }}
        >
          <Icon className="h-5 w-5" style={{ color: app.color || 'var(--ws-primary)' }} />
        </div>
        <span className="text-[11px] font-semibold text-ws-ink line-clamp-1 group-hover:text-ws-link">
          {app.name}
        </span>
        {app.externalUrl ? (
          <span className="flex items-center gap-0.5 text-[9px] font-semibold text-ws-ink-muted mt-0.5">
            External <ExternalLink className="h-2.5 w-2.5" />
          </span>
        ) : (
          <span className="text-[9px] text-ws-ink-muted capitalize mt-0.5">{app.category}</span>
        )}
      </>
    )

    const cls =
      'flex flex-col items-center justify-center p-2.5 rounded-ws-md hover:bg-ws-subtle border border-transparent hover:border-ws-border transition-all text-center group cursor-pointer'

    if (app.externalUrl) {
      return (
        <a
          key={app.id}
          href={app.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setIsOpen(false)}
          className={cls}
        >
          {inner}
        </a>
      )
    }

    return (
      <Link key={app.id} to={app.path} onClick={() => setIsOpen(false)} className={cls}>
        {inner}
      </Link>
    )
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Apps Menu"
        aria-expanded={isOpen}
        title="Apps"
        className={clsx(
          'p-2 rounded-ws-md transition-all flex items-center justify-center cursor-pointer',
          isOpen
            ? 'bg-ws-primary text-ws-primary-foreground shadow-sm'
            : 'text-ws-ink-muted hover:text-ws-primary hover:bg-ws-muted',
        )}
      >
        <LayoutGrid className="h-5 w-5" />
      </button>

      {isOpen && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-[70] bg-slate-950/35 backdrop-blur-[1px] sm:hidden"
            onClick={() => setIsOpen(false)}
            aria-label="Close apps menu"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Workspace apps"
            className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[80] flex max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-3xl border border-ws-border bg-ws-surface shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:mt-2 sm:w-96 sm:max-w-[calc(100vw-2rem)] sm:rounded-ws-lg"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-ws-subtle border-b border-ws-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-ws-sm bg-ws-primary-soft flex items-center justify-center text-ws-primary">
                  <LayoutGrid className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-strong">
                    Workspace Apps
                  </h3>
                  <p className="text-[10px] text-ws-ink-muted">Pinned & available tools</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-ws-sm hover:bg-ws-hover text-ws-ink-muted hover:text-ws-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Search */}
            <div className="p-3 border-b border-ws-border-subtle">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ws-ink-muted" />
                <input
                  type="text"
                  placeholder="Jump to app…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoFocus
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-ws-subtle border border-ws-border-input rounded-ws-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                />
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 space-y-4 sm:max-h-[380px]">
              {pinnedList.length > 0 && (
                <div>
                  <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-ws-ink-muted flex items-center gap-1">
                    <Pin className="h-2.5 w-2.5 text-ws-warning fill-current" /> Pinned
                  </p>
                  <div className="grid grid-cols-3 gap-2">{pinnedList.map(renderTile)}</div>
                </div>
              )}

              {otherList.length > 0 && (
                <div>
                  {pinnedList.length > 0 && (
                    <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-ws-ink-muted">
                      More Apps
                    </p>
                  )}
                  <div className="grid grid-cols-3 gap-2">{otherList.map(renderTile)}</div>
                </div>
              )}

              {pinnedList.length === 0 && otherList.length === 0 && (
                <div className="p-6 text-center text-xs text-ws-ink-muted">No matching apps found.</div>
              )}
            </div>

            {/* Footer Link to Apps Hub */}
            <div className="border-t border-ws-border bg-ws-subtle px-4 py-2.5 flex items-center justify-between">
              <span className="text-[11px] text-ws-ink-muted">{activeApps.length} apps available</span>
              <Link
                to="/apps"
                onClick={() => setIsOpen(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ws-link hover:underline"
              >
                Browse all apps <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
