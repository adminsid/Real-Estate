import { useCallback, useEffect, useMemo, useState } from 'react'
import * as Icons from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '@/context/AuthContext'
import { dealCommission } from '@/lib/commissionMetrics'
import { isOpenDashboardDeal, isUpcomingClosing } from './upcoming-closings'
import {
  DASHBOARD_WIDGET_CATALOG,
  isWidgetAllowedForUser,
  type DashboardKpiId,
  type DashboardLayoutPreferences,
  type DashboardWidgetId,
} from '@/domain/dashboard-preferences'
import {
  ActiveListingsWidget,
  CrmFollowupsWidget,
  KpiStripWidget,
  NeedsAttentionWidget,
  NetworkActivityWidget,
  OperationsProjectsWidget,
  PinnedAppsWidget,
  PipelineStagesWidget,
  UpcomingClosingsWidget,
  WorkflowGuideWidget,
  type AttentionRow,
  type DashboardKpiValue,
  type DashboardTx,
} from './DashboardWidgets'
import type { AppModule, QuickLink } from '@/types'

interface UnifiedDashboardProps {
  layout: DashboardLayoutPreferences
  pinnedAppIds: string[]
  allowedApps: AppModule[]
  visibleQuickLinks: QuickLink[]
  onEditQuickLinks?: () => void
  baseStats: {
    company: { activeListings: number; crmContacts: number; transactions: number; network: number; commissionVolume: number }
    agent: { activeListings: number; crmContacts: number; transactions: number; network: number; commissionVolume: number }
  }
  baseStatsLoading: boolean
}

export function UnifiedDashboard({
  layout,
  pinnedAppIds,
  allowedApps,
  visibleQuickLinks,
  onEditQuickLinks,
  baseStats,
  baseStatsLoading,
}: UnifiedDashboardProps) {
  const { user, can, isActingAsAssistant, principal } = useAuth()
  const isManager = Boolean(user && ['admin', 'broker'].includes(user.role))

  const visibleWidgets = useMemo(() => {
    const allowedSet = new Set(
      DASHBOARD_WIDGET_CATALOG.filter((m) => isWidgetAllowedForUser(m, user?.role, can)).map((m) => m.id),
    )
    return layout.widgets.filter((w) => w.visible && allowedSet.has(w.id))
  }, [layout.widgets, user?.role, can])

  const needsWidget = useCallback(
    (id: DashboardWidgetId) => visibleWidgets.some((w) => w.id === id),
    [visibleWidgets],
  )

  const [txs, setTxs] = useState<DashboardTx[]>([])
  const [txLoading, setTxLoading] = useState(true)
  const [txError, setTxError] = useState(false)

  const [listings, setListings] = useState<any[]>([])
  const [listingsLoading, setListingsLoading] = useState(false)

  const [projects, setProjects] = useState<any[]>([])
  const [projectsLoading, setProjectsLoading] = useState(false)
  const [navCounts, setNavCounts] = useState<{ inquiries: number; approvals: number }>({ inquiries: 0, approvals: 0 })

  const [referrals, setReferrals] = useState<any[]>([])
  const [networkLoading, setNetworkLoading] = useState(false)

  const [activeUsersCount, setActiveUsersCount] = useState<number>(0)
  const [overdueFollowups, setOverdueFollowups] = useState<number>(0)

  const loadTransactions = useCallback(async () => {
    if (!user || (!isManager && !can('transactions', 'read'))) {
      setTxLoading(false)
      return
    }
    setTxLoading(true)
    setTxError(false)
    try {
      const qs = isActingAsAssistant && principal?.id ? `?assigned_to=${encodeURIComponent(principal.id)}` : ''
      const res = await fetch(`/api/transactions${qs}`, { credentials: 'include' })
      if (!res.ok) throw new Error('HTTP error')
      const json = await res.json()
      if (json.success && Array.isArray(json.data)) {
        setTxs(json.data as DashboardTx[])
      } else {
        setTxError(true)
      }
    } catch {
      setTxError(true)
    } finally {
      setTxLoading(false)
    }
  }, [user, isManager, can, isActingAsAssistant, principal?.id])

  useEffect(() => {
    void loadTransactions()
  }, [loadTransactions])

  // Load Listings when Active Listings widget or active_listings KPI is shown
  useEffect(() => {
    const needed = needsWidget('active_listings')
    if (!needed || (!isManager && !can('listings', 'read'))) return
    let cancelled = false
    setListingsLoading(true)
    fetch('/api/listings?directory=1&view=brokerage&status=active&limit=10', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json) return
        const data = json.listings || json.data || (Array.isArray(json) ? json : [])
        setListings(Array.isArray(data) ? data : [])
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setListingsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [needsWidget, isManager, can])

  // Load Operations projects & nav counts
  useEffect(() => {
    const needOps = needsWidget('operations_projects') || needsWidget('needs_attention')
    if (!needOps) return
    let cancelled = false
    fetch('/api/navigation/counts', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json) return
        const d = json.data || json
        setNavCounts({
          inquiries: Number(d.inquiries || 0),
          approvals: Number(d.approvals || 0),
        })
      })
      .catch(() => {})

    if (needsWidget('operations_projects')) {
      setProjectsLoading(true)
      fetch('/api/operations/projects', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (cancelled || !json) return
          const rows = Array.isArray(json.data?.projects)
            ? json.data.projects
            : Array.isArray(json.data)
              ? json.data
              : Array.isArray(json.projects)
                ? json.projects
                : []
          setProjects(rows)
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setProjectsLoading(false)
        })
    }
    return () => {
      cancelled = true
    }
  }, [needsWidget])

  // Load Network referrals when Network widget is shown
  useEffect(() => {
    if (!needsWidget('network_activity') || (!isManager && !can('network', 'read'))) return
    let cancelled = false
    setNetworkLoading(true)
    fetch('/api/network/referrals', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json) return
        setReferrals(Array.isArray(json.data) ? json.data : [])
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setNetworkLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [needsWidget, isManager, can])

  // Load HR active user count (admin/broker) & CRM overdue count (needs_attention)
  useEffect(() => {
    if (isManager && layout.kpis.includes('active_users')) {
      fetch('/api/hr/users?limit=1', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (json?.success) setActiveUsersCount(Number(json.data?.total || 0))
        })
        .catch(() => {})
    }
    if (needsWidget('needs_attention') && (isManager || can('crm', 'read'))) {
      const qs = isActingAsAssistant && principal?.id ? `?assigned_to=${encodeURIComponent(principal.id)}` : ''
      fetch(`/api/contacts/stats${qs}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (json?.success) setOverdueFollowups(Number(json.data?.overdue || 0))
        })
        .catch(() => {})
    }
  }, [isManager, layout.kpis, needsWidget, can, isActingAsAssistant, principal?.id])

  // Scoped deals (managers see brokerage; agents see own/shared; assistant sees principal)
  const scopedTxs = useMemo(() => {
    if (isManager) return txs
    if (isActingAsAssistant && principal?.id) return txs
    return txs
  }, [txs, isManager, isActingAsAssistant, principal?.id])

  const openDeals = useMemo(() => scopedTxs.filter(isOpenDashboardDeal), [scopedTxs])
  const underContractDeals = useMemo(() => scopedTxs.filter((t) => t.status === 'under_contract'), [scopedTxs])
  const closingSoonDeals = useMemo(
    () =>
      scopedTxs
        .filter(isUpcomingClosing)
        .sort((a, b) => (a.target_close_date || '').localeCompare(b.target_close_date || '')),
    [scopedTxs],
  )

  const projectedCommission = useMemo(() => {
    if (isManager) {
      return Math.round(openDeals.reduce((sum, t) => sum + dealCommission(t), 0))
    }
    return Math.round(openDeals.reduce((sum, t) => sum + Number(t.my_compensation ?? 0), 0))
  }, [openDeals, isManager])

  const roleStats = isManager ? baseStats.company : baseStats.agent || baseStats.company

  const kpiCards = useMemo<DashboardKpiValue[]>(() => {
    const scopeLabel = isManager ? 'Brokerage' : 'My workspace'
    const map: Record<DashboardKpiId, DashboardKpiValue> = {
      active_deals: {
        id: 'active_deals',
        label: 'Active deals',
        value: String(openDeals.length),
        note: `${scopeLabel} · open pipeline`,
        href: '/transactions/pipeline',
        icon: Icons.Activity,
      },
      under_contract: {
        id: 'under_contract',
        label: 'Under contract',
        value: String(underContractDeals.length),
        note: `${scopeLabel} · executed contracts`,
        href: '/transactions/pipeline?status=under_contract',
        icon: Icons.FileCheck2,
      },
      closing_soon: {
        id: 'closing_soon',
        label: 'Closing in 14 days',
        value: String(closingSoonDeals.length),
        note: 'Today through next 14 days',
        href: '/transactions/pipeline?dashboard=closing',
        icon: Icons.CalendarDays,
      },
      projected_commission: {
        id: 'projected_commission',
        label: isManager ? 'Projected commission' : 'Projected compensation',
        value: `$${projectedCommission.toLocaleString()}`,
        note: isManager ? 'Open deals, before splits' : 'Your open pipeline share',
        href: '/transactions/pipeline',
        icon: Icons.DollarSign,
      },
      active_listings: {
        id: 'active_listings',
        label: 'Active listings',
        value: String(roleStats.activeListings),
        note: `${scopeLabel} · live inventory`,
        href: '/listings',
        icon: Icons.Home,
      },
      crm_contacts: {
        id: 'crm_contacts',
        label: 'CRM contacts',
        value: String(roleStats.crmContacts),
        note: `${scopeLabel} · active clients & leads`,
        href: '/marketing/crm',
        icon: Icons.Users,
      },
      network_contacts: {
        id: 'network_contacts',
        label: 'Network partners',
        value: String(roleStats.network),
        note: 'Attorneys, lenders & vendors',
        href: '/network',
        icon: Icons.Network,
      },
      active_users: {
        id: 'active_users',
        label: 'Workspace members',
        value: String(activeUsersCount),
        note: 'Active brokerage accounts',
        href: '/hr',
        icon: Icons.Building2,
      },
    }

    return layout.kpis.map((id) => map[id]).filter(Boolean)
  }, [
    layout.kpis,
    isManager,
    openDeals.length,
    underContractDeals.length,
    closingSoonDeals.length,
    projectedCommission,
    roleStats,
    activeUsersCount,
  ])

  const attentionRows = useMemo<AttentionRow[]>(() => {
    const rows: AttentionRow[] = []

    if (overdueFollowups > 0) {
      rows.push({
        id: 'crm-overdue',
        title: `${overdueFollowups} overdue CRM follow-up${overdueFollowups === 1 ? '' : 's'}`,
        detail: 'Contacts waiting on a scheduled call, email, or next step.',
        href: '/marketing/crm?lead_stage=overdue',
        actionLabel: 'Review follow-ups',
        severity: 'danger',
        badge: String(overdueFollowups),
      })
    }

    if (navCounts.inquiries > 0) {
      rows.push({
        id: 'crm-inquiries',
        title: `${navCounts.inquiries} new listing inquir${navCounts.inquiries === 1 ? 'y' : 'ies'}`,
        detail: 'Unqualified property inquiries waiting for response.',
        href: '/marketing/crm?tab=inquiries&qualification=unqualified',
        actionLabel: 'Triage inquiries',
        severity: 'warning',
        badge: String(navCounts.inquiries),
      })
    }

    if (navCounts.approvals > 0) {
      rows.push({
        id: 'ops-approvals',
        title: `${navCounts.approvals} Operations approval${navCounts.approvals === 1 ? '' : 's'} pending`,
        detail: 'Project deliverables waiting on your sign-off.',
        href: '/operations?view=review',
        actionLabel: 'Open approvals',
        severity: 'warning',
        badge: String(navCounts.approvals),
      })
    }

    const missingMilestoneDeals = underContractDeals.filter(
      (d) => !d.escrow_date || !d.inspection_deadline || !d.appraisal_date,
    )
    for (const deal of missingMilestoneDeals.slice(0, 3)) {
      const missing = [
        !deal.escrow_date && 'escrow date',
        !deal.inspection_deadline && 'inspection deadline',
        !deal.appraisal_date && 'appraisal date',
      ].filter(Boolean)
      rows.push({
        id: `deal-ms-${deal.id}`,
        title: deal.name,
        detail: `Under contract · add ${missing.join(', ')}.`,
        href: `/transactions/${deal.id}`,
        actionLabel: 'Review milestones',
        severity: 'warning',
      })
    }

    const lockedOpen = openDeals.filter((d) => d.is_locked === 1)
    for (const deal of lockedOpen.slice(0, 2)) {
      rows.push({
        id: `deal-lock-${deal.id}`,
        title: deal.name,
        detail: 'Locked open deal requiring broker compliance review.',
        href: `/transactions/${deal.id}`,
        actionLabel: 'Review deal',
        severity: 'info',
      })
    }

    return rows
  }, [overdueFollowups, navCounts, underContractDeals, openDeals])

  // Empty state for unassigned assistant
  if (user?.role === 'assistant' && (!isActingAsAssistant || !principal)) {
    return (
      <div className="rounded-ws-lg border border-ws-border bg-ws-surface py-16 px-6 text-center shadow-2xs">
        <div className="w-14 h-14 rounded-full bg-ws-muted flex items-center justify-center mx-auto mb-4">
          <Icons.UserX className="h-7 w-7 text-ws-ink-muted" />
        </div>
        <h3 className="text-lg font-bold text-ws-ink-strong mb-2">No active assistant assignment</h3>
        <p className="text-sm text-ws-ink-muted max-w-md mx-auto">
          Your account is not currently linked to a salesperson. Contact a workspace administrator to request access.
        </p>
      </div>
    )
  }

  const renderWidget = (id: DashboardWidgetId) => {
    switch (id) {
      case 'kpi_strip':
        return <KpiStripWidget kpis={kpiCards} loading={txLoading && baseStatsLoading} />
      case 'needs_attention':
        return (
          <NeedsAttentionWidget
            items={attentionRows}
            loading={txLoading}
            error={txError}
            onRetry={() => void loadTransactions()}
          />
        )
      case 'upcoming_closings':
        return <UpcomingClosingsWidget deals={closingSoonDeals} loading={txLoading} />
      case 'pipeline_stages':
        return <PipelineStagesWidget deals={openDeals} loading={txLoading} />
      case 'crm_followups':
        return <CrmFollowupsWidget />
      case 'active_listings':
        return <ActiveListingsWidget listings={listings} loading={listingsLoading} />
      case 'operations_projects':
        return (
          <OperationsProjectsWidget
            projects={projects}
            pendingApprovals={navCounts.approvals}
            loading={projectsLoading}
          />
        )
      case 'network_activity':
        return (
          <NetworkActivityWidget
            referrals={referrals}
            networkCount={roleStats.network}
            loading={networkLoading}
          />
        )
      case 'pinned_apps':
        return (
          <PinnedAppsWidget
            apps={allowedApps}
            pinnedAppIds={pinnedAppIds}
            quickLinks={visibleQuickLinks}
            onEditQuickLinks={onEditQuickLinks}
          />
        )
      case 'workflow_guide':
        return <WorkflowGuideWidget activePipelineVolume={projectedCommission} />
      default:
        return null
    }
  }

  if (visibleWidgets.length === 0) {
    return (
      <div className="rounded-ws-lg border border-ws-border bg-ws-surface py-16 px-6 text-center shadow-2xs">
        <Icons.LayoutDashboard className="h-10 w-10 text-ws-ink-muted opacity-40 mx-auto mb-3" />
        <h3 className="text-base font-bold text-ws-ink-strong">All widgets are hidden</h3>
        <p className="text-sm text-ws-ink-muted mt-1">
          Click <strong>Customize Dashboard</strong> above to turn widgets back on or reset to your role default.
        </p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
      {visibleWidgets.map((widget) => (
        <div
          key={widget.id}
          className={clsx('min-w-0', widget.span === 'full' ? 'lg:col-span-2' : 'lg:col-span-1')}
        >
          {renderWidget(widget.id)}
        </div>
      ))}
    </div>
  )
}
