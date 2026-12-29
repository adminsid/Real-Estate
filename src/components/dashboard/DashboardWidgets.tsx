import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as Icons from 'lucide-react'
import clsx from 'clsx'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { TodayActions } from '@/components/layout/TodayActions'
import { WorkflowHabitEngine } from './WorkflowHabitEngine'
import { DealThumbnail } from '@/components/transactions/DealThumbnail'
import { getListingPhotoUrls } from '@/domain/listingMedia'
import { isListingActive, isListingComingSoon } from '@/domain/listingFilters'
import { formatListingStatus } from '@/domain/listingDisplay'
import { KANBAN_STAGES } from '@/constants/pipeline'
import { formatCompactVolume } from '@/domain/deal-board-preferences'
import { getDaysUntilDate } from '@/utils/date'
import {
  dateOnly,
  formatRelativeAge,
  HEALTH_LABELS,
  STATUS_LABELS,
  TASK_STATUSES,
  type MyWorkItem,
  type PulseResponse,
  type TaskStatus,
} from '@/domain/operations'
import { getWorkflowsForRole } from '@/domain/real-estate-workflows'
import type { DashboardKpiId } from '@/domain/dashboard-preferences'
import type { AppModule, QuickLink } from '@/types'

export interface DashboardTx {
  id: string
  name: string
  type?: string
  status?: string
  price?: number | null
  commission_amount?: number | null
  commission_rate?: number | null
  my_compensation?: number | null
  target_close_date?: string | null
  escrow_date?: string | null
  inspection_deadline?: string | null
  appraisal_date?: string | null
  is_locked?: number | null
  assigned_to?: string | null
  inventory_listing_id?: string | null
}

export interface DashboardKpiValue {
  id: DashboardKpiId
  label: string
  value: string
  note: string
  href: string
  icon: Icons.LucideIcon
}

export interface AttentionRow {
  id: string
  title: string
  detail: string
  href: string
  actionLabel: string
  severity: 'danger' | 'warning' | 'info'
  badge?: string
}

export function KpiStripWidget({
  kpis,
  loading,
}: {
  kpis: DashboardKpiValue[]
  loading: boolean
}) {
  return (
    <section aria-label="KPI Snapshot">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {loading
          ? Array.from({ length: Math.max(1, kpis.length) }).map((_, i) => (
              <div
                key={i}
                className="rounded-ws-md border border-ws-border bg-ws-surface p-4 space-y-3 animate-pulse"
              >
                <div className="h-3.5 w-24 rounded bg-ws-muted" />
                <div className="h-7 w-16 rounded bg-ws-muted" />
                <div className="h-3 w-32 rounded bg-ws-muted" />
              </div>
            ))
          : kpis.map((kpi) => {
              const Icon = kpi.icon
              return (
                <Link
                  key={kpi.id}
                  to={kpi.href}
                  className="dashboard-metric group transition-all hover:shadow-sm"
                >
                  <div className="dashboard-metric-label">
                    <Icon size={15} aria-hidden="true" className="text-ws-ink-subtle group-hover:text-ws-primary" />
                    <span className="truncate">{kpi.label}</span>
                  </div>
                  <p className="dashboard-metric-value">{kpi.value}</p>
                  <p className="dashboard-metric-note truncate">{kpi.note}</p>
                </Link>
              )
            })}
      </div>
    </section>
  )
}

export function NeedsAttentionWidget({
  items,
  loading,
  error,
  onRetry,
}: {
  items: AttentionRow[]
  loading: boolean
  error: boolean
  onRetry: () => void
}) {
  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>
            Needs attention
            {!loading && items.length > 0 && <span className="dashboard-count">{items.length}</span>}
          </h3>
          <p>Milestones, overdue follow-ups, inquiries, and review items.</p>
        </div>
        {error && (
          <button type="button" onClick={onRetry} className="dashboard-text-button cursor-pointer">
            <Icons.RefreshCw size={14} /> Retry
          </button>
        )}
      </div>

      {loading ? (
        <p className="dashboard-empty" role="status">Checking your workspace…</p>
      ) : items.length === 0 ? (
        <div className="dashboard-empty">
          <strong>You&apos;re caught up</strong>
          No urgent milestones, overdue follow-ups, or pending reviews right now.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {items.slice(0, 6).map((item) => (
            <Link
              key={item.id}
              to={item.href}
              className="flex items-start gap-3 py-3 first:pt-0 last:pb-0 group"
            >
              <span
                className={clsx(
                  'mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-ws-sm',
                  item.severity === 'danger'
                    ? 'bg-ws-danger-soft text-ws-danger'
                    : item.severity === 'warning'
                      ? 'bg-ws-warning-soft text-ws-warning'
                      : 'bg-ws-primary-soft text-ws-primary',
                )}
              >
                <Icons.AlertCircle size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ws-ink-strong group-hover:text-ws-link truncate">
                    {item.title}
                  </p>
                  {item.badge && (
                    <span className="rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-bold text-ws-ink-subtle flex-shrink-0">
                      {item.badge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-ws-ink-muted mt-0.5 line-clamp-2">{item.detail}</p>
                <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-ws-link group-hover:underline">
                  {item.actionLabel} <Icons.ArrowRight size={12} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

export function UpcomingClosingsWidget({
  deals,
  loading,
}: {
  deals: DashboardTx[]
  loading: boolean
}) {
  const { formatDate } = useWorkspaceDateTime()
  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>Upcoming closings</h3>
          <p>Deals scheduled to close within the next 14 days.</p>
        </div>
        <Link to="/transactions/pipeline?dashboard=closing" className="dashboard-text-button">
          Pipeline <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <p className="dashboard-empty" role="status">Loading closing dates…</p>
      ) : deals.length === 0 ? (
        <div className="dashboard-empty">
          <strong>No closings in the next 14 days</strong>
          Deals with imminent target close dates will show up here automatically.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {deals.slice(0, 5).map((deal) => {
            const days = getDaysUntilDate(deal.target_close_date || null)
            return (
              <Link
                key={deal.id}
                to={`/transactions/${deal.id}`}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 group"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ws-ink-strong group-hover:text-ws-link truncate">
                    {deal.name}
                  </p>
                  <p className="text-xs text-ws-ink-muted mt-0.5">
                    {deal.price ? `$${Number(deal.price).toLocaleString()}` : 'Price TBD'} ·{' '}
                    <span className="capitalize">{(deal.status || 'active').replace(/_/g, ' ')}</span>
                  </p>
                </div>
                <div className="text-right flex-shrink-0">
                  <span
                    className={clsx(
                      'inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                      days !== null && days <= 3
                        ? 'bg-ws-warning-soft text-ws-warning'
                        : 'bg-ws-primary-soft text-ws-primary',
                    )}
                  >
                    {days === 0 ? 'Today' : days !== null && days > 0 ? `In ${days}d` : formatDate(deal.target_close_date)}
                  </span>
                  {deal.target_close_date && (
                    <p className="text-[10px] text-ws-ink-muted mt-0.5">{formatDate(deal.target_close_date)}</p>
                  )}
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function PipelineStagesWidget({
  deals,
  loading,
}: {
  deals: DashboardTx[]
  loading: boolean
}) {
  const activeStages = KANBAN_STAGES.filter((s) => s.value !== 'closed')
  const stageStats = activeStages.map((stage) => {
    const items = deals.filter((d) => d.status === stage.value || (stage.value === 'offer_received' && d.status === 'active'))
    const volume = items.reduce((sum, d) => sum + (Number(d.price) || 0), 0)
    return { ...stage, count: items.length, volume }
  })
  const totalOpen = stageStats.reduce((sum, s) => sum + s.count, 0)

  return (
    <section className="dashboard-panel !mb-0">
      <div className="dashboard-section-header">
        <div>
          <h3>Deal pipeline breakdown</h3>
          <p>Click any stage to jump straight to those deals.</p>
        </div>
        <Link to="/transactions/pipeline" className="dashboard-text-button">
          Open Deals <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <div className="h-20 rounded-ws-md bg-ws-subtle animate-pulse" />
      ) : (
        <>
          {/* Proportional Stage Bar */}
          {totalOpen > 0 && (
            <div className="mb-4 flex h-2.5 w-full overflow-hidden rounded-full bg-ws-muted gap-0.5">
              {stageStats
                .filter((s) => s.count > 0)
                .map((s) => (
                  <Link
                    key={s.value}
                    to={`/transactions/pipeline?status=${s.value}`}
                    title={`${s.label}: ${s.count} (${formatCompactVolume(s.volume)})`}
                    style={{ width: `${(s.count / totalOpen) * 100}%` }}
                    className={clsx('h-full transition-opacity hover:opacity-80', s.dotClass)}
                  />
                ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {stageStats.map((stage) => (
              <Link
                key={stage.value}
                to={`/transactions/pipeline?status=${stage.value}`}
                className="rounded-ws-sm border border-ws-border bg-ws-subtle/60 p-3 hover:border-ws-primary/40 hover:bg-ws-surface transition-all"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ws-ink-subtle">
                  <span className={clsx('h-2 w-2 rounded-full flex-shrink-0', stage.dotClass)} />
                  <span className="truncate">{stage.shortLabel || stage.label}</span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-ws-ink-strong tabular-nums">{stage.count}</p>
                <p className="text-[11px] text-ws-ink-muted tabular-nums">
                  {stage.volume > 0 ? formatCompactVolume(stage.volume) : '—'}
                </p>
              </Link>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

export function CrmFollowupsWidget() {
  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>CRM follow-ups due today</h3>
          <p>Prioritized client outreach from your CRM.</p>
        </div>
        <Link to="/marketing/crm" className="dashboard-text-button">
          Open CRM <Icons.ArrowUpRight size={14} />
        </Link>
      </div>
      <TodayActions />
    </section>
  )
}

export function ActiveListingsWidget({
  listings,
  loading,
}: {
  listings: any[]
  loading: boolean
}) {
  const featured = listings
    .filter((l) => {
      if (l.isArchived) return false
      const normalized = { ...l, status: l.status || l.listingStatus }
      return isListingActive(normalized) || isListingComingSoon(normalized)
    })
    .slice(0, 5)

  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>Active listings snapshot</h3>
          <p>Recent active and coming-soon properties.</p>
        </div>
        <Link to="/listings" className="dashboard-text-button">
          All listings <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <p className="dashboard-empty" role="status">Loading listings…</p>
      ) : featured.length === 0 ? (
        <div className="dashboard-empty">
          <strong>No active listings yet</strong>
          Published listings from Inventory will appear here with property photos.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {featured.map((listing) => {
            const photo = getListingPhotoUrls(listing)[0] || null
            const title = listing.address || listing.name || listing.title || 'Untitled Listing'
            const price = listing.price ?? listing.listPrice
            return (
              <Link
                key={listing.id}
                to={`/inventory/listings/${listing.id}`}
                className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0 group"
              >
                <DealThumbnail
                  photoUrl={photo}
                  alt={title}
                  dealType={listing.propertyType}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ws-ink-strong group-hover:text-ws-link truncate">
                    {title}
                  </p>
                  <p className="text-xs text-ws-ink-muted truncate">
                    {price ? `$${Number(price).toLocaleString()}` : 'Price TBD'}
                    {listing.city ? ` · ${listing.city}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-ws-success-soft px-2 py-0.5 text-[10px] font-semibold text-ws-success flex-shrink-0">
                  {formatListingStatus(listing.status || listing.listingStatus || 'active')}
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function OperationsProjectsWidget({
  projects,
  pendingApprovals,
  loading,
}: {
  projects: any[]
  pendingApprovals: number
  loading: boolean
}) {
  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>
            Projects &amp; approvals
            {pendingApprovals > 0 && <span className="dashboard-count">{pendingApprovals}</span>}
          </h3>
          <p>Active projects and items waiting for review.</p>
        </div>
        <Link to="/operations" className="dashboard-text-button">
          Projects <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <p className="dashboard-empty" role="status">Loading projects…</p>
      ) : projects.length === 0 ? (
        <div className="dashboard-empty">
          <strong>No active projects</strong>
          Track listing launches, team tasks, and approvals in Projects.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {projects.slice(0, 5).map((project) => (
            <Link
              key={project.id}
              to={`/operations/projects/${encodeURIComponent(project.id)}`}
              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 group"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ws-ink-strong group-hover:text-ws-link truncate">
                  {project.title || project.name || 'Untitled Project'}
                </p>
                <p className="text-xs text-ws-ink-muted truncate">
                  {project.status ? String(project.status).replace(/_/g, ' ') : 'In progress'}
                  {project.ownerName ? ` · ${project.ownerName}` : ''}
                </p>
              </div>
              <Icons.ChevronRight size={15} className="text-ws-ink-muted group-hover:text-ws-link flex-shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

export function NetworkActivityWidget({
  referrals,
  networkCount,
  loading,
}: {
  referrals: any[]
  networkCount: number
  loading: boolean
}) {
  const { formatDate } = useWorkspaceDateTime()
  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>Network &amp; introductions</h3>
          <p>{networkCount} trusted professionals &amp; partner companies.</p>
        </div>
        <Link to="/network" className="dashboard-text-button">
          Open Network <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <p className="dashboard-empty" role="status">Loading network activity…</p>
      ) : referrals.length === 0 ? (
        <div className="dashboard-empty">
          <strong>Ready for client introductions</strong>
          Browse vetted attorneys, lenders, inspectors, and company portals in Network.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {referrals.slice(0, 4).map((ref) => (
            <Link
              key={ref.id}
              to={ref.recipient_connection_id ? `/network/${ref.recipient_connection_id}` : '/network'}
              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 group"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ws-ink-strong group-hover:text-ws-link truncate">
                  {ref.client_name || 'Client Introduction'} → {ref.recipient_name || 'Partner'}
                </p>
                <p className="text-xs text-ws-ink-muted mt-0.5">
                  {formatDate(ref.created_at)} · {ref.referral_type === 'sell' ? 'Seller' : 'Buyer'}
                </p>
              </div>
              <span className="rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-bold uppercase text-ws-ink-subtle flex-shrink-0">
                {ref.status || 'sent'}
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

export function PinnedAppsWidget({
  apps,
  pinnedAppIds,
  quickLinks,
  onEditQuickLinks,
}: {
  apps: AppModule[]
  pinnedAppIds: string[]
  quickLinks: QuickLink[]
  onEditQuickLinks?: () => void
}) {
  const pinnedModules = pinnedAppIds
    .map((id) => apps.find((a) => a.id === id && a.status !== 'coming_soon'))
    .filter((a): a is AppModule => Boolean(a))

  const quickLinkDestinations = new Set(quickLinks.map((l) => l.url.replace(/\/$/, '')))
  const dedupedPinned = pinnedModules.filter(
    (m) => !quickLinkDestinations.has((m.externalUrl || m.path).replace(/\/$/, '')),
  )

  return (
    <section className="dashboard-panel !mb-0">
      <div className="dashboard-section-header">
        <div>
          <h3>Pinned apps &amp; shortcuts</h3>
          <p>Your daily tools synced from the Apps Hub.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/resources/bookmarks" className="dashboard-text-button">
            <Icons.Bookmark size={14} aria-hidden="true" /> Bookmarks
          </Link>
          {onEditQuickLinks && (
            <button type="button" onClick={onEditQuickLinks} className="dashboard-text-button cursor-pointer">
              <Icons.Pencil size={14} aria-hidden="true" /> Edit links
            </button>
          )}
          <Link to="/apps" className="dashboard-text-button">
            All apps ({apps.length}) <Icons.ArrowRight size={14} />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {quickLinks.map((link) => {
          const Icon =
            (Icons as unknown as Record<string, Icons.LucideIcon>)[link.icon] || Icons.Globe
          const external = /^https?:\/\//.test(link.url)
          const body = (
            <>
              <div className="h-9 w-9 rounded-ws-sm bg-ws-primary-soft flex items-center justify-center flex-shrink-0 text-ws-primary">
                <Icon size={17} aria-hidden="true" />
              </div>
              <span className="text-xs font-semibold text-ws-ink truncate flex-1">{link.label}</span>
              {external && <Icons.ArrowUpRight size={13} className="text-ws-ink-muted flex-shrink-0" />}
            </>
          )
          const cls =
            'flex items-center gap-2.5 rounded-ws-md border border-ws-border bg-ws-subtle/70 px-3 py-2.5 hover:border-ws-primary/40 hover:bg-ws-surface transition-all min-w-0'
          return external ? (
            <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" className={cls}>
              {body}
            </a>
          ) : (
            <Link key={link.id} to={link.url} className={cls}>
              {body}
            </Link>
          )
        })}

        {dedupedPinned.map((app) => {
          const Icon =
            (Icons as unknown as Record<string, Icons.LucideIcon>)[app.icon] || Icons.LayoutGrid
          const body = (
            <>
              <div
                className="h-9 w-9 rounded-ws-sm flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: `${app.color || '#0F2040'}14` }}
              >
                <Icon size={17} style={{ color: app.color || 'var(--ws-primary)' }} aria-hidden="true" />
              </div>
              <span className="text-xs font-semibold text-ws-ink truncate flex-1">{app.name}</span>
              {app.externalUrl && <Icons.ArrowUpRight size={13} className="text-ws-ink-muted flex-shrink-0" />}
            </>
          )
          const cls =
            'flex items-center gap-2.5 rounded-ws-md border border-ws-border bg-ws-subtle/70 px-3 py-2.5 hover:border-ws-primary/40 hover:bg-ws-surface transition-all min-w-0'
          return app.externalUrl ? (
            <a key={app.id} href={app.externalUrl} target="_blank" rel="noopener noreferrer" className={cls}>
              {body}
            </a>
          ) : (
            <Link key={app.id} to={app.path} className={cls}>
              {body}
            </Link>
          )
        })}
      </div>

      {quickLinks.length === 0 && dedupedPinned.length === 0 && (
        <p className="text-xs text-ws-ink-muted">
          No pinned apps yet. Visit the{' '}
          <Link to="/apps" className="font-semibold text-ws-link hover:underline">
            Apps Hub
          </Link>{' '}
          to pin your favorite tools.
        </p>
      )}
    </section>
  )
}

export function WorkflowGuideWidget({ activePipelineVolume }: { activePipelineVolume: number }) {
  return (
    <section className="dashboard-panel !mb-0">
      <WorkflowHabitEngine activePipelineVolume={activePipelineVolume} />
    </section>
  )
}

export function MyProjectTasksWidget({
  items,
  loading,
  busyTaskId,
  onStatusChange,
}: {
  items: MyWorkItem[]
  loading: boolean
  busyTaskId?: string
  onStatusChange: (item: MyWorkItem, status: TaskStatus) => void
}) {
  const { formatDate } = useWorkspaceDateTime()
  const urgentCount = items.filter((i) => i.bucket === 'returned' || i.bucket === 'overdue').length

  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>
            My Tasks
            {urgentCount > 0 && <span className="dashboard-count">{urgentCount}</span>}
          </h3>
          <p>Open project tasks assigned to you, ordered by urgency.</p>
        </div>
        <Link to="/operations?view=mine" className="dashboard-text-button">
          All tasks <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading ? (
        <p className="dashboard-empty" role="status">Loading your tasks…</p>
      ) : items.length === 0 ? (
        <div className="dashboard-empty">
          <strong>No open tasks assigned to you</strong>
          Tasks assigned to you inside Projects will show up here with 1-click updates.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {items.slice(0, 6).map((item) => (
            <div
              key={`${item.projectId}:${item.task.id}`}
              className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {item.bucket === 'returned' && (
                    <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                      Returned
                    </span>
                  )}
                  {item.bucket === 'overdue' && (
                    <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                      Overdue
                    </span>
                  )}
                  {item.bucket === 'today' && (
                    <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                      Today
                    </span>
                  )}
                  <Link
                    to={`/operations/projects/${encodeURIComponent(item.projectId)}?task=${encodeURIComponent(item.task.id)}`}
                    className="truncate text-sm font-semibold text-ws-ink-strong hover:text-ws-link"
                  >
                    {item.task.title}
                  </Link>
                </div>
                <p className="mt-0.5 truncate text-xs text-ws-ink-muted">
                  {item.propertyAddress || item.projectName}
                  {item.task.dueDate ? ` · Due ${formatDate(dateOnly(item.task.dueDate))}` : ''}
                </p>
              </div>
              <select
                aria-label={`Status for ${item.task.title}`}
                value={item.task.status}
                disabled={busyTaskId === item.task.id}
                onChange={(e) => onStatusChange(item, e.target.value as TaskStatus)}
                className="rounded-ws-sm border border-ws-border bg-ws-surface px-2 py-1 text-[11px] font-semibold text-ws-ink-secondary focus:border-ws-primary focus:outline-none cursor-pointer"
              >
                {TASK_STATUSES.filter(
                  (s) => s !== 'approved' || item.task.status === 'approved',
                ).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function TeamPulseWidget({
  pulse,
  loading,
}: {
  pulse: PulseResponse | null
  loading: boolean
}) {
  const updates = pulse?.updates || []
  const staleCount = pulse?.staleProjects.length || 0

  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>
            Latest project updates
            {staleCount > 0 && (
              <span className="dashboard-count" title="Active projects without a recent update">
                {staleCount} need update
              </span>
            )}
          </h3>
          <p>Recent status check-ins across active listing projects.</p>
        </div>
        <Link to="/operations" className="dashboard-text-button">
          Projects <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {loading && !pulse ? (
        <p className="dashboard-empty" role="status">Loading updates…</p>
      ) : updates.length === 0 ? (
        <div className="dashboard-empty">
          <strong>No updates posted yet</strong>
          Click <b>Update</b> on any project to share a quick 10-second status check-in.
        </div>
      ) : (
        <div className="divide-y divide-ws-border-subtle">
          {updates.slice(0, 4).map((u) => (
            <Link
              key={u.id}
              to={`/operations/projects/${encodeURIComponent(u.projectId)}`}
              className="block py-2.5 first:pt-0 last:pb-0 group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-semibold text-ws-ink-strong group-hover:text-ws-link">
                  {u.propertyAddress || u.projectName}
                </span>
                <span
                  className={clsx(
                    'flex-shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold',
                    u.health === 'behind'
                      ? 'bg-rose-50 text-rose-700'
                      : u.health === 'needs_attention'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700',
                  )}
                >
                  {HEALTH_LABELS[u.health]}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-ws-ink-secondary">{u.summary}</p>
              <p className="mt-1 text-[11px] text-ws-ink-muted">
                {u.authorName} · {formatRelativeAge(u.createdAt)} · {u.metrics.doneTasks}/{u.metrics.totalTasks} tasks done
              </p>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}

export function GuidedWorkflowsWidget({
  userRole,
  onSelectWorkflow,
}: {
  userRole?: string
  onSelectWorkflow: (workflowId?: string) => void
}) {
  const workflows = getWorkflowsForRole(userRole)

  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>Real estate workflows</h3>
          <p>Step-by-step launchers for common brokerage procedures.</p>
        </div>
        <button
          type="button"
          onClick={() => onSelectWorkflow()}
          className="dashboard-text-button cursor-pointer"
        >
          View all <Icons.ArrowUpRight size={14} />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {workflows.slice(0, 6).map((wf) => (
          <button
            key={wf.id}
            type="button"
            onClick={() => onSelectWorkflow(wf.id)}
            className="group flex flex-col justify-between gap-2 rounded-ws-md border border-ws-border bg-ws-subtle/60 p-3 text-left hover:border-ws-primary/50 hover:bg-ws-surface transition-all cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: wf.accentColor }}
                >
                  {wf.badge}
                </span>
                <span className="text-[11px] text-ws-ink-muted">{wf.steps.length} steps</span>
              </div>
              <p className="mt-1.5 text-xs font-bold text-ws-ink-strong group-hover:text-ws-link">
                {wf.title}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[11px] text-ws-ink-muted">{wf.subtitle}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ws-link">
              Start workflow <Icons.ArrowRight size={12} />
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function DailyPortalsWidget({
  bookmarks,
  quickLinks,
  loading,
}: {
  bookmarks: Array<{ id: string; title: string; url: string; domain?: string; collection?: string }>
  quickLinks: QuickLink[]
  loading: boolean
}) {
  const [search, setSearch] = useState('')

  const combined = [
    ...bookmarks.map((b) => ({
      id: `bm:${b.id}`,
      title: b.title,
      url: b.url,
      subtitle: b.domain || b.collection || 'Bookmark',
    })),
    ...quickLinks
      .filter(
        (ql) =>
          !bookmarks.some(
            (b) => b.url.replace(/\/$/, '').toLowerCase() === ql.url.replace(/\/$/, '').toLowerCase(),
          ),
      )
      .map((ql) => ({
        id: `ql:${ql.id}`,
        title: ql.label,
        url: ql.url,
        subtitle: 'Quick link',
      })),
  ]

  const filtered = combined.filter((item) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
  })

  return (
    <section className="dashboard-panel !mb-0 h-full flex flex-col">
      <div className="dashboard-section-header">
        <div>
          <h3>Bookmarks &amp; daily portals</h3>
          <p>Fast launch for MLS, NY gov sites, and personal saved links.</p>
        </div>
        <Link to="/resources/bookmarks" className="dashboard-text-button">
          Library <Icons.ArrowUpRight size={14} />
        </Link>
      </div>

      {combined.length > 4 && (
        <div className="relative mb-3">
          <Icons.Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ws-ink-muted"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter portals…"
            className="w-full rounded-ws-sm border border-ws-border bg-ws-subtle py-1.5 pl-8 pr-3 text-xs text-ws-ink-strong focus:border-ws-primary focus:bg-ws-surface focus:outline-none"
          />
        </div>
      )}

      {loading && combined.length === 0 ? (
        <p className="dashboard-empty" role="status">Loading portals…</p>
      ) : filtered.length === 0 ? (
        <div className="dashboard-empty">
          <strong>No portals found</strong>
          Star links in{' '}
          <Link to="/resources/bookmarks" className="font-semibold text-ws-link hover:underline">
            Bookmarks &amp; Portals
          </Link>{' '}
          to keep them one click away.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {filtered.slice(0, 8).map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center justify-between gap-2 rounded-ws-sm border border-ws-border bg-ws-subtle/60 px-3 py-2 hover:border-ws-primary/40 hover:bg-ws-surface transition-colors min-w-0"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ws-ink-strong group-hover:text-ws-link">
                  {item.title}
                </p>
                <p className="truncate text-[10.5px] text-ws-ink-muted">{item.subtitle}</p>
              </div>
              <Icons.ExternalLink size={12} className="flex-shrink-0 text-ws-ink-muted group-hover:text-ws-link" />
            </a>
          ))}
        </div>
      )}
    </section>
  )
}
