import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import * as Icons from 'lucide-react'
import { ArrowRight, BookOpen, Compass, ExternalLink, LayoutGrid, Lock, Pin, Search, X } from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { openQuickGuide } from '@/components/layout/QuickGuideDrawer'
import { CATEGORY_WORKFLOWS, getAppGuide } from '@/domain/app-guides'
import { useAllowedApps } from '@/hooks/useAllowedApps'
import { useDashboardPreferences } from '@/hooks/useDashboardPreferences'
import { WORKSPACE_CATEGORIES, WORKSPACE_CATEGORY_MAP } from '@/utils/constants/navigation'
import type { AppModule } from '@/types'

function renderIcon(iconName: string, color?: string, size = 'h-5 w-5') {
  const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[iconName] || Icons.LayoutGrid
  return <Icon className={size} style={{ color: color || 'var(--ws-primary)' }} aria-hidden="true" />
}

export function CategoryHubPage({ forcedCategoryId }: { forcedCategoryId?: string }) {
  const { categoryId: paramId } = useParams<{ categoryId?: string }>()
  const categoryId = forcedCategoryId || paramId || ''
  const category = WORKSPACE_CATEGORY_MAP[categoryId]
  const apps = useAllowedApps()
  const { pinnedApps, togglePinnedApp } = useDashboardPreferences()
  const [search, setSearch] = useState('')

  const pinnedSet = useMemo(() => new Set(pinnedApps), [pinnedApps])

  const categoryApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    return apps.filter((a) => {
      if (a.category !== categoryId) return false
      if (!q) return true
      return a.name.toLowerCase().includes(q) || (a.description || '').toLowerCase().includes(q)
    })
  }, [apps, categoryId, search])

  const availableCategories = useMemo(() => {
    const present = new Set(apps.map((a) => a.category))
    return WORKSPACE_CATEGORIES.filter((c) => present.has(c.id))
  }, [apps])

  const allowedIdSet = useMemo(() => new Set(apps.map((a) => a.id)), [apps])
  const workflow = category ? CATEGORY_WORKFLOWS[category.id] : undefined
  const visibleWorkflowSteps = useMemo(
    () => (workflow ? workflow.steps.filter((s) => allowedIdSet.has(s.appId)) : []),
    [workflow, allowedIdSet],
  )

  if (!category) {
    return <Navigate to="/apps" replace />
  }

  const renderCard = (app: AppModule) => {
    const isPinned = pinnedSet.has(app.id)
    const isComingSoon = app.status === 'coming_soon'
    const href = app.externalUrl || app.path

    const inner = (
      <div className="flex flex-col justify-between h-full gap-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div
              className="h-11 w-11 rounded-ws-md flex items-center justify-center flex-shrink-0 border border-ws-border-subtle"
              style={{ backgroundColor: `${app.color || category.color}16` }}
            >
              {renderIcon(app.icon, app.color || category.color)}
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
                  title={isPinned ? 'Unpin from Dashboard' : 'Pin to Dashboard'}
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
          <p className="mt-1 text-xs text-ws-ink-muted leading-relaxed">
            {app.description}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-ws-border-subtle pt-3 text-xs">
          {getAppGuide(app.id) ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                openQuickGuide(app.id)
              }}
              className="inline-flex items-center gap-1 rounded-ws-sm px-2 py-1 text-[11px] font-semibold text-ws-ink-secondary hover:bg-ws-subtle hover:text-ws-link transition-colors cursor-pointer"
              title={`Open ${app.name} quick guide`}
            >
              <BookOpen className="h-3 w-3" /> Quick guide
            </button>
          ) : (
            <span className="text-[11px] font-medium text-ws-ink-subtle">{category.label}</span>
          )}
          {!isComingSoon && (
            <span className="inline-flex items-center gap-1 font-semibold text-ws-link group-hover:underline">
              {app.externalUrl ? 'Launch' : 'Open'}
              {app.externalUrl ? <ExternalLink className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
            </span>
          )}
        </div>
      </div>
    )

    const cls = clsx(
      'group block rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs transition-all',
      isComingSoon ? 'opacity-60 cursor-not-allowed' : 'hover:border-ws-primary/50 hover:shadow-md cursor-pointer',
    )

    if (isComingSoon) return <div key={app.id} className={cls} aria-disabled="true">{inner}</div>
    if (app.externalUrl) {
      return (
        <a key={app.id} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
          {inner}
        </a>
      )
    }
    return (
      <Link key={app.id} to={href} className={cls}>
        {inner}
      </Link>
    )
  }

  return (
    <Layout title={category.label}>
      <div className="space-y-6">
        {/* Standardized Category Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ws-border pb-5">
          <div className="flex items-center gap-3.5">
            <div
              className="h-11 w-11 rounded-ws-md border border-ws-border flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${category.color}18` }}
            >
              {renderIcon(category.icon, category.color, 'h-5 w-5')}
            </div>
            <div>
              <h2 className="text-xl font-bold text-ws-ink-strong">{category.label}</h2>
              <p className="text-sm text-ws-ink-muted mt-0.5">{category.description}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-ws-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${category.label}…`}
                className="rounded-ws-sm border border-ws-border bg-ws-surface pl-8 pr-7 py-2 text-xs text-ws-ink-strong focus:outline-none focus:border-ws-primary"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ws-ink-muted hover:text-ws-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Link
              to="/apps"
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-ws-primary" /> All Apps
            </Link>
          </div>
        </div>

        {/* Category Switcher Pills for consistent cross-category navigation */}
        <div className="flex flex-wrap gap-1.5">
          {availableCategories.map((c) => (
            <Link
              key={c.id}
              to={c.path}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors',
                c.id === category.id
                  ? 'bg-brand-navy text-white border-brand-navy'
                  : 'bg-ws-surface text-ws-ink-secondary border-ws-border hover:bg-ws-hover',
              )}
            >
              {c.label}
            </Link>
          ))}
        </div>

        {/* Category Workflow Strip — How tools in this category connect */}
        {workflow && visibleWorkflowSteps.length > 0 && (
          <section
            aria-label={workflow.headline}
            className="rounded-ws-lg border border-ws-border bg-ws-surface p-4 shadow-2xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div
                  className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-ws-sm"
                  style={{ backgroundColor: `${category.color}18` }}
                >
                  <Compass className="h-4 w-4" style={{ color: category.color }} />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-ws-ink-strong">{workflow.headline}</h3>
                  <p className="mt-0.5 text-xs text-ws-ink-muted">{workflow.summary}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openQuickGuide(visibleWorkflowSteps[0].appId)}
                className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2.5 py-1.5 text-[11.5px] font-semibold text-ws-link hover:bg-ws-hover transition-colors cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5" /> Open workflow guide
              </button>
            </div>

            <div className="mt-3.5 flex flex-wrap items-stretch gap-2">
              {visibleWorkflowSteps.map((step, idx) => (
                <div key={step.appId} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openQuickGuide(step.appId)}
                    className="flex items-center gap-2 rounded-ws-md border border-ws-border bg-ws-subtle px-3 py-2 text-left hover:border-ws-primary/50 hover:bg-ws-surface transition-colors cursor-pointer"
                  >
                    <span
                      className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{ backgroundColor: category.color }}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <p className="text-xs font-bold text-ws-ink-strong leading-tight">{step.label}</p>
                      <p className="text-[11px] text-ws-ink-muted leading-tight mt-0.5">{step.note}</p>
                    </div>
                  </button>
                  {idx < visibleWorkflowSteps.length - 1 && (
                    <ArrowRight className="h-3.5 w-3.5 text-ws-ink-muted flex-shrink-0 hidden sm:block" />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Standardized App Grid */}
        {categoryApps.length === 0 ? (
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-10 text-center">
            <p className="text-sm font-semibold text-ws-ink-strong">No tools matched your filter in {category.label}.</p>
            <p className="text-xs text-ws-ink-muted mt-1">Clear the filter or browse All Apps.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categoryApps.map(renderCard)}
          </div>
        )}
      </div>
    </Layout>
  )
}
