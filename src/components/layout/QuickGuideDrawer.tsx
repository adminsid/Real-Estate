import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  Lightbulb,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import {
  APP_GUIDES,
  APP_GUIDE_MAP,
  CATEGORY_WORKFLOWS,
  findGuideForPath,
  type AppGuide,
} from '@/domain/app-guides'
import { useAllowedApps } from '@/hooks/useAllowedApps'
import {
  WORKSPACE_CATEGORIES,
  getWorkspaceCategoryLabel,
} from '@/utils/constants/navigation'

const OPEN_EVENT = 're-workspace:open-guide'

export function openQuickGuide(appId?: string) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<{ appId?: string }>(OPEN_EVENT, { detail: { appId } }),
  )
}

export function QuickGuideDrawer() {
  const location = useLocation()
  const allowedApps = useAllowedApps()
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState<'guide' | 'browse'>('guide')
  const [activeAppId, setActiveAppId] = useState<string>('dashboard')
  const [search, setSearch] = useState('')

  const allowedIds = useMemo(() => {
    const ids = new Set<string>(['dashboard', 'apps-hub', 'settings'])
    for (const app of allowedApps) ids.add(app.id)
    return ids
  }, [allowedApps])

  const visibleGuides = useMemo(
    () => APP_GUIDES.filter((g) => allowedIds.has(g.appId)),
    [allowedIds],
  )

  useEffect(() => {
    function onOpen(event: Event) {
      const detail = (event as CustomEvent<{ appId?: string }>).detail
      if (detail?.appId && APP_GUIDE_MAP[detail.appId]) {
        setActiveAppId(detail.appId)
      } else {
        const matched = findGuideForPath(location.pathname)
        setActiveAppId(matched.appId)
      }
      setMode('guide')
      setIsOpen(true)
    }
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [location.pathname])

  useEffect(() => {
    if (!isOpen) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen])

  if (!isOpen) return null

  const activeGuide: AppGuide =
    APP_GUIDE_MAP[activeAppId] || findGuideForPath(location.pathname)

  const categoryWorkflow =
    activeGuide.category !== 'core'
      ? CATEGORY_WORKFLOWS[activeGuide.category]
      : null

  const filteredBrowse = visibleGuides.filter((g) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      g.title.toLowerCase().includes(q) ||
      g.summary.toLowerCase().includes(q) ||
      g.steps.some((s) => s.toLowerCase().includes(q))
    )
  })

  const relatedGuides = activeGuide.relatedAppIds
    .map((id) => APP_GUIDE_MAP[id])
    .filter((g): g is AppGuide => Boolean(g && allowedIds.has(g.appId)))

  return (
    <aside
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-ws-border bg-ws-surface shadow-2xl"
      role="dialog"
      aria-label="Workspace Quick Guide"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-ws-border bg-ws-subtle px-5 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-ws-sm bg-sky-50 text-ws-primary border border-sky-100">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-ws-primary">
              Quick Guide
            </p>
            <h2 className="truncate text-sm font-bold text-ws-ink-strong">
              {mode === 'guide' ? activeGuide.title : 'All Workspace Guides'}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Close Quick Guide"
          className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink-strong cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-2 border-b border-ws-border-subtle px-5 py-2.5 bg-ws-surface">
        <button
          type="button"
          onClick={() => setMode('guide')}
          className={clsx(
            'rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            mode === 'guide'
              ? 'bg-ws-ink-strong text-white'
              : 'text-ws-ink-secondary hover:bg-ws-subtle',
          )}
        >
          Current Guide
        </button>
        <button
          type="button"
          onClick={() => setMode('browse')}
          className={clsx(
            'rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            mode === 'browse'
              ? 'bg-ws-ink-strong text-white'
              : 'text-ws-ink-secondary hover:bg-ws-subtle',
          )}
        >
          Browse All ({visibleGuides.length})
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {mode === 'guide' ? (
          <>
            {/* Summary + When to use */}
            <div className="rounded-ws-md border border-ws-border bg-ws-subtle p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-full bg-ws-surface border border-ws-border px-2.5 py-0.5 text-[11px] font-semibold text-ws-ink-secondary">
                  {activeGuide.category === 'core'
                    ? 'Workspace Essentials'
                    : getWorkspaceCategoryLabel(activeGuide.category)}
                </span>
                {activeGuide.externalUrl ? (
                  <a
                    href={activeGuide.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-ws-link hover:underline"
                  >
                    Launch <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <Link
                    to={activeGuide.path}
                    onClick={() => setIsOpen(false)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-ws-link hover:underline"
                  >
                    Open {activeGuide.title} <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
              <p className="text-sm font-medium text-ws-ink-strong leading-relaxed">
                {activeGuide.summary}
              </p>
              <p className="text-xs text-ws-ink-muted leading-relaxed">
                <strong className="text-ws-ink-secondary">When to use:</strong>{' '}
                {activeGuide.whenToUse}
              </p>
            </div>

            {/* Category Workflow Mini-Map */}
            {categoryWorkflow && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ws-ink-muted">
                  <Compass className="h-3.5 w-3.5 text-ws-primary" />
                  Where this fits in{' '}
                  {getWorkspaceCategoryLabel(categoryWorkflow.categoryId)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {categoryWorkflow.steps
                    .filter((step) => allowedIds.has(step.appId))
                    .map((step, idx, arr) => {
                      const isCurrent = step.appId === activeGuide.appId
                      return (
                        <div key={step.appId} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveAppId(step.appId)}
                            className={clsx(
                              'rounded-full px-2.5 py-1 text-[11.5px] font-semibold border transition-colors cursor-pointer',
                              isCurrent
                                ? 'bg-sky-50 border-ws-primary text-ws-link'
                                : 'bg-ws-surface border-ws-border text-ws-ink-secondary hover:bg-ws-subtle',
                            )}
                          >
                            {idx + 1}. {step.label}
                          </button>
                          {idx < arr.length - 1 && (
                            <ArrowRight className="h-3 w-3 text-ws-ink-muted" />
                          )}
                        </div>
                      )
                    })}
                </div>
              </div>
            )}

            {/* Numbered Everyday Steps */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
                How to use {activeGuide.title}
              </h3>
              <ol className="space-y-2.5">
                {activeGuide.steps.map((step, index) => (
                  <li
                    key={index}
                    className="flex items-start gap-3 rounded-ws-md border border-ws-border-subtle bg-ws-surface p-3"
                  >
                    <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-ws-primary text-[11px] font-bold text-white">
                      {index + 1}
                    </span>
                    <span className="text-xs leading-relaxed text-ws-ink">
                      {step}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Practical Tips */}
            {activeGuide.tips.length > 0 && (
              <div className="rounded-ws-md border border-amber-200 bg-amber-50/60 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <Lightbulb className="h-3.5 w-3.5 text-amber-600" />
                  Quick tips
                </div>
                <ul className="space-y-1.5">
                  {activeGuide.tips.map((tip, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-xs leading-relaxed text-amber-950/90"
                    >
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-600" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Related Apps */}
            {relatedGuides.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
                  Related tools &amp; next steps
                </h3>
                <div className="grid grid-cols-1 gap-2">
                  {relatedGuides.map((rel) => (
                    <button
                      key={rel.appId}
                      type="button"
                      onClick={() => setActiveAppId(rel.appId)}
                      className="flex items-center justify-between gap-2 rounded-ws-md border border-ws-border bg-ws-surface px-3 py-2.5 text-left hover:border-ws-border-input hover:bg-ws-subtle transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ws-ink-strong">
                          {rel.title}
                        </p>
                        <p className="truncate text-[11px] text-ws-ink-muted">
                          {rel.summary}
                        </p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 flex-shrink-0 text-ws-ink-muted" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          /* Browse All Guides */
          <div className="space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ws-ink-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search any tool or workflow…"
                autoFocus
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface py-2 pl-8 pr-3 text-xs text-ws-ink-strong focus:border-ws-primary focus:outline-none"
              />
            </div>

            {(
              [
                { id: 'core', label: 'Workspace Essentials' },
                ...WORKSPACE_CATEGORIES.map((c) => ({
                  id: c.id,
                  label: c.label,
                })),
              ] as const
            ).map((group) => {
              const items = filteredBrowse.filter((g) => g.category === group.id)
              if (!items.length) return null
              return (
                <div key={group.id} className="space-y-1.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-ws-ink-muted">
                    {group.label}
                  </h3>
                  <div className="space-y-1.5">
                    {items.map((g) => (
                      <button
                        key={g.appId}
                        type="button"
                        onClick={() => {
                          setActiveAppId(g.appId)
                          setMode('guide')
                        }}
                        className={clsx(
                          'flex w-full items-center justify-between gap-2 rounded-ws-md border px-3 py-2.5 text-left transition-colors cursor-pointer',
                          g.appId === activeGuide.appId
                            ? 'border-ws-primary bg-sky-50/70'
                            : 'border-ws-border bg-ws-surface hover:bg-ws-subtle',
                        )}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ws-ink-strong">
                            {g.title}
                          </p>
                          <p className="truncate text-[11px] text-ws-ink-muted">
                            {g.summary}
                          </p>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 flex-shrink-0 text-ws-ink-muted" />
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}

            {!filteredBrowse.length && (
              <p className="py-8 text-center text-xs text-ws-ink-muted">
                No guides matched &ldquo;{search}&rdquo;.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ws-border bg-ws-subtle px-5 py-3 text-xs">
        <Link
          to="/resources/kb"
          onClick={() => setIsOpen(false)}
          className="inline-flex items-center gap-1.5 font-semibold text-ws-link hover:underline"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Brokerage SOPs (KB)
        </Link>
        <Link
          to="/settings?tab=preferences"
          onClick={() => setIsOpen(false)}
          className="inline-flex items-center gap-1 text-ws-ink-secondary hover:text-ws-ink-strong"
        >
          <RotateCcw className="h-3 w-3" />
          Restart Getting Started
        </Link>
      </div>
    </aside>
  )
}
