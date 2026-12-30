export type DashboardWidgetId =
  | 'kpi_strip'
  | 'needs_attention'
  | 'my_project_tasks'
  | 'team_pulse'
  | 'upcoming_closings'
  | 'pipeline_stages'
  | 'crm_followups'
  | 'active_listings'
  | 'operations_projects'
  | 'guided_workflows'
  | 'daily_portals'
  | 'network_activity'
  | 'pinned_apps'
  | 'workflow_guide'

export type DashboardKpiId =
  | 'active_deals'
  | 'under_contract'
  | 'closing_soon'
  | 'active_listings'
  | 'crm_contacts'
  | 'projected_commission'
  | 'active_users'
  | 'network_contacts'

export type WidgetSpan = 'half' | 'full'

export interface DashboardWidgetConfig {
  id: DashboardWidgetId
  visible: boolean
  span: WidgetSpan
}

export interface DashboardLayoutPreferences {
  widgets: DashboardWidgetConfig[]
  kpis: DashboardKpiId[]
}

export interface DashboardWidgetMeta {
  id: DashboardWidgetId
  title: string
  description: string
  defaultSpan: WidgetSpan
  allowHalf: boolean
  requiredModule?: 'transactions' | 'listings' | 'crm' | 'operations' | 'network'
}

export interface DashboardKpiMeta {
  id: DashboardKpiId
  label: string
  description: string
  requiredModule?: 'transactions' | 'listings' | 'crm' | 'network'
  roles?: string[]
}

export const DASHBOARD_WIDGET_CATALOG: DashboardWidgetMeta[] = [
  {
    id: 'kpi_strip',
    title: 'KPI Snapshot',
    description: 'Four customizable headline metrics for your pipeline and workspace.',
    defaultSpan: 'full',
    allowHalf: false,
  },
  {
    id: 'needs_attention',
    title: 'Needs Attention',
    description: 'Action queue for missing milestones, overdue follow-ups, locked deals, and pending approvals.',
    defaultSpan: 'half',
    allowHalf: true,
  },
  {
    id: 'my_project_tasks',
    title: 'My Tasks',
    description: 'Your open Project tasks grouped by urgency with 1-click inline status updates.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'operations',
  },
  {
    id: 'team_pulse',
    title: 'Latest Project Updates',
    description: 'Live status check-ins (On track, Needs attention, Behind) across active projects.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'operations',
  },
  {
    id: 'upcoming_closings',
    title: 'Upcoming Closings (14 Days)',
    description: 'Chronological list of deals closing within the next two weeks.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'transactions',
  },
  {
    id: 'pipeline_stages',
    title: 'Deal Pipeline Breakdown',
    description: 'Interactive stage distribution across your active deal pipeline.',
    defaultSpan: 'full',
    allowHalf: true,
    requiredModule: 'transactions',
  },
  {
    id: 'crm_followups',
    title: 'CRM Follow-ups Due Today',
    description: 'Direct daily call and email follow-up queue from CRM.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'crm',
  },
  {
    id: 'active_listings',
    title: 'Active Listings Snapshot',
    description: 'Latest active, coming soon, and review-needed listings with property photos.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'listings',
  },
  {
    id: 'operations_projects',
    title: 'Projects & Approvals',
    description: 'Active listing projects and items waiting on broker review.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'operations',
  },
  {
    id: 'guided_workflows',
    title: 'Real Estate Workflows',
    description: 'Step-by-step launchers for listing launches, buyer intake, open houses, and closings.',
    defaultSpan: 'full',
    allowHalf: true,
  },
  {
    id: 'daily_portals',
    title: 'Bookmarks & Daily Portals',
    description: 'Fast searchable launcher for OneKey MLS, TransactionDesk, ACRIS, and personal bookmarks.',
    defaultSpan: 'half',
    allowHalf: true,
  },
  {
    id: 'network_activity',
    title: 'Network & Introductions',
    description: 'Recent client introductions and fast access to your partner directory.',
    defaultSpan: 'half',
    allowHalf: true,
    requiredModule: 'network',
  },
  {
    id: 'pinned_apps',
    title: 'Pinned Apps & Shortcuts',
    description: 'Quick-launch tiles synced with your pinned tools from the Apps Hub.',
    defaultSpan: 'full',
    allowHalf: true,
  },
  {
    id: 'workflow_guide',
    title: 'Daily Workflow Guide',
    description: 'Interactive habit tracker and $175K GCI workflow checklist.',
    defaultSpan: 'full',
    allowHalf: false,
  },
]

export const DASHBOARD_KPI_CATALOG: DashboardKpiMeta[] = [
  { id: 'active_deals', label: 'Active Deals', description: 'Open pipeline deals', requiredModule: 'transactions' },
  { id: 'under_contract', label: 'Under Contract', description: 'Executed contracts in progress', requiredModule: 'transactions' },
  { id: 'closing_soon', label: 'Closing in 14 Days', description: 'Deals with imminent target closings', requiredModule: 'transactions' },
  { id: 'projected_commission', label: 'Projected Commission', description: 'Estimated GCI or personal compensation', requiredModule: 'transactions' },
  { id: 'active_listings', label: 'Active Listings', description: 'Live inventory listings', requiredModule: 'listings' },
  { id: 'crm_contacts', label: 'CRM Contacts', description: 'Tracked client & lead relationships', requiredModule: 'crm' },
  { id: 'network_contacts', label: 'Network Partners', description: 'Trusted attorneys, lenders & vendors', requiredModule: 'network' },
  { id: 'active_users', label: 'Workspace Members', description: 'Active brokerage team seats', roles: ['admin', 'broker'] },
]

const VALID_WIDGET_IDS = new Set<DashboardWidgetId>(DASHBOARD_WIDGET_CATALOG.map((w) => w.id))
const VALID_KPI_IDS = new Set<DashboardKpiId>(DASHBOARD_KPI_CATALOG.map((k) => k.id))

export function defaultPinnedAppsForRole(role?: string | null): string[] {
  const base = ['crm', 'deals', 'mls', 'operations-projects', 'brand-marketing-hub', 'openhouse-list']
  if (role === 'admin' || role === 'broker') {
    return [...base, 'hr-roster']
  }
  return base
}

export function defaultDashboardLayoutForRole(role?: string | null): DashboardLayoutPreferences {
  const mk = (visibleIds: DashboardWidgetId[], spans: Partial<Record<DashboardWidgetId, WidgetSpan>> = {}): DashboardWidgetConfig[] => {
    const visibleSet = new Set(visibleIds)
    const orderedIds: DashboardWidgetId[] = [
      ...visibleIds,
      ...DASHBOARD_WIDGET_CATALOG.map((w) => w.id).filter((id) => !visibleSet.has(id)),
    ]
    return orderedIds.map((id) => {
      const meta = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === id)!
      const requestedSpan = spans[id] || meta.defaultSpan
      return {
        id,
        visible: visibleSet.has(id),
        span: meta.allowHalf ? requestedSpan : 'full',
      }
    })
  }

  switch (role) {
    case 'broker':
      return {
        kpis: ['active_deals', 'under_contract', 'closing_soon', 'projected_commission'],
        widgets: mk([
          'kpi_strip',
          'needs_attention',
          'upcoming_closings',
          'pipeline_stages',
          'active_listings',
          'operations_projects',
          'pinned_apps',
        ]),
      }
    case 'admin':
      return {
        kpis: ['active_users', 'active_deals', 'active_listings', 'crm_contacts'],
        widgets: mk([
          'kpi_strip',
          'needs_attention',
          'operations_projects',
          'pipeline_stages',
          'upcoming_closings',
          'network_activity',
          'pinned_apps',
        ]),
      }
    case 'assistant':
      return {
        kpis: ['active_deals', 'crm_contacts', 'closing_soon', 'active_listings'],
        widgets: mk(
          ['kpi_strip', 'needs_attention', 'crm_followups', 'upcoming_closings', 'pinned_apps'],
          { upcoming_closings: 'full' },
        ),
      }
    case 'salesperson':
    default:
      return {
        kpis: ['active_listings', 'crm_contacts', 'active_deals', 'projected_commission'],
        widgets: mk([
          'kpi_strip',
          'crm_followups',
          'upcoming_closings',
          'pipeline_stages',
          'active_listings',
          'network_activity',
          'pinned_apps',
        ]),
      }
  }
}

export function normalizeDashboardLayout(raw: unknown, role?: string | null): DashboardLayoutPreferences {
  const defaults = defaultDashboardLayoutForRole(role)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults
  const obj = raw as Record<string, unknown>

  const seen = new Set<DashboardWidgetId>()
  const widgets: DashboardWidgetConfig[] = []
  if (Array.isArray(obj.widgets)) {
    for (const item of obj.widgets) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const id = rec.id as DashboardWidgetId
      if (!VALID_WIDGET_IDS.has(id) || seen.has(id)) continue
      seen.add(id)
      const meta = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === id)!
      const span: WidgetSpan = meta.allowHalf && rec.span === 'half' ? 'half' : rec.span === 'full' ? 'full' : meta.defaultSpan
      widgets.push({
        id,
        visible: typeof rec.visible === 'boolean' ? rec.visible : true,
        span: meta.allowHalf ? span : 'full',
      })
    }
  }

  for (const fallback of defaults.widgets) {
    if (!seen.has(fallback.id)) {
      widgets.push({ ...fallback })
    }
  }

  const kpis: DashboardKpiId[] = Array.isArray(obj.kpis)
    ? Array.from(
        new Set(
          obj.kpis.filter((k): k is DashboardKpiId => typeof k === 'string' && VALID_KPI_IDS.has(k as DashboardKpiId)),
        ),
      ).slice(0, 4)
    : []

  return {
    widgets,
    kpis: kpis.length > 0 ? kpis : defaults.kpis,
  }
}

export function normalizePinnedApps(raw: unknown, role?: string | null): string[] {
  if (!Array.isArray(raw)) return defaultPinnedAppsForRole(role)
  return Array.from(
    new Set(
      raw
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim()),
    ),
  ).slice(0, 24)
}

export function isWidgetAllowedForUser(
  meta: DashboardWidgetMeta,
  userRole: string | undefined,
  can: (module: string, action: string) => boolean,
): boolean {
  if (!meta.requiredModule) return true
  if (userRole === 'admin') return true
  if (meta.requiredModule === 'operations') {
    return ['admin', 'broker', 'salesperson', 'assistant'].includes(userRole || '')
  }
  return can(meta.requiredModule, 'read')
}

export function isKpiAllowedForUser(
  meta: DashboardKpiMeta,
  userRole: string | undefined,
  can: (module: string, action: string) => boolean,
): boolean {
  if (meta.roles && !meta.roles.includes(userRole || '')) return false
  if (!meta.requiredModule) return true
  if (userRole === 'admin') return true
  return can(meta.requiredModule, 'read')
}

export function reorderWidgets(
  widgets: DashboardWidgetConfig[],
  id: DashboardWidgetId,
  direction: 'up' | 'down',
): DashboardWidgetConfig[] {
  const index = widgets.findIndex((w) => w.id === id)
  if (index === -1) return widgets
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= widgets.length) return widgets
  const next = [...widgets]
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved)
  return next
}

export function moveWidgetToTarget(
  widgets: DashboardWidgetConfig[],
  sourceId: DashboardWidgetId,
  targetId: DashboardWidgetId,
): DashboardWidgetConfig[] {
  if (sourceId === targetId) return widgets
  const fromIndex = widgets.findIndex((w) => w.id === sourceId)
  const toIndex = widgets.findIndex((w) => w.id === targetId)
  if (fromIndex === -1 || toIndex === -1) return widgets
  const next = [...widgets]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

export interface DashboardPreset {
  id: 'daily_agent' | 'listing_marketing' | 'broker_oversight' | 'minimal'
  name: string
  description: string
  roles?: string[]
  build: () => DashboardLayoutPreferences
}

function buildPresetLayout(
  kpis: DashboardKpiId[],
  visibleIds: DashboardWidgetId[],
  spans: Partial<Record<DashboardWidgetId, WidgetSpan>> = {},
): DashboardLayoutPreferences {
  const visibleSet = new Set(visibleIds)
  const orderedIds: DashboardWidgetId[] = [
    ...visibleIds,
    ...DASHBOARD_WIDGET_CATALOG.map((w) => w.id).filter((id) => !visibleSet.has(id)),
  ]
  return {
    kpis,
    widgets: orderedIds.map((id) => {
      const meta = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === id)!
      const requestedSpan = spans[id] || meta.defaultSpan
      return {
        id,
        visible: visibleSet.has(id),
        span: meta.allowHalf ? requestedSpan : 'full',
      }
    }),
  }
}

export const DASHBOARD_PRESETS: DashboardPreset[] = [
  {
    id: 'daily_agent',
    name: 'Daily Agent',
    description: 'Tasks, CRM follow-ups, closings, and active listings',
    build: () =>
      buildPresetLayout(
        ['active_listings', 'crm_contacts', 'active_deals', 'projected_commission'],
        [
          'kpi_strip',
          'my_project_tasks',
          'crm_followups',
          'upcoming_closings',
          'active_listings',
          'daily_portals',
          'pinned_apps',
        ],
      ),
  },
  {
    id: 'listing_marketing',
    name: 'Listing & Marketing',
    description: 'Active inventory, projects, workflows, and daily portals',
    build: () =>
      buildPresetLayout(
        ['active_listings', 'active_deals', 'crm_contacts', 'network_contacts'],
        [
          'kpi_strip',
          'guided_workflows',
          'active_listings',
          'operations_projects',
          'daily_portals',
          'network_activity',
          'pinned_apps',
        ],
      ),
  },
  {
    id: 'broker_oversight',
    name: 'Broker Oversight',
    description: 'Attention queue, team pulse, approvals, and full pipeline',
    roles: ['admin', 'broker'],
    build: () =>
      buildPresetLayout(
        ['active_deals', 'under_contract', 'closing_soon', 'projected_commission'],
        [
          'kpi_strip',
          'needs_attention',
          'team_pulse',
          'operations_projects',
          'upcoming_closings',
          'pipeline_stages',
          'active_listings',
        ],
      ),
  },
  {
    id: 'minimal',
    name: 'Clean & Minimal',
    description: 'Just headline KPIs, urgent tasks, and quick tools',
    build: () =>
      buildPresetLayout(
        ['active_deals', 'closing_soon', 'active_listings', 'crm_contacts'],
        ['kpi_strip', 'needs_attention', 'my_project_tasks', 'pinned_apps'],
      ),
  },
]
