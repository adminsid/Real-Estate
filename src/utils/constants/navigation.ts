import type { AppModule } from '@/types'

export interface WorkspaceCategoryMeta {
  id: 'clients' | 'operations' | 'inventory' | 'marketing' | 'learning' | 'hr'
  label: string
  description: string
  icon: string
  path: string
  color: string
}

/**
 * Single canonical category registry shared across Sidebar, Standardized Category Hub pages
 * (/workspace/:categoryId), Apps Hub (/apps), Apps Menu, Dashboard, and Settings → Navigation.
 */
export const WORKSPACE_CATEGORIES: WorkspaceCategoryMeta[] = [
  {
    id: 'clients',
    label: 'Clients & Network',
    description: 'Manage your brokerage & personal Address Book, canonical CRM contacts, and professional Network.',
    icon: 'Users',
    path: '/workspace/clients',
    color: '#2563EB',
  },
  {
    id: 'operations',
    label: 'Deals & Operations',
    description: 'Coordinate signed-agreement projects, deal pipelines, CMAs, and TransactionDesk forms.',
    icon: 'BriefcaseBusiness',
    path: '/workspace/operations',
    color: '#0EA5E9',
  },
  {
    id: 'inventory',
    label: 'Listings & Keys',
    description: 'Browse brokerage listings, check out property keys in Key Center, and manage property media.',
    icon: 'Building2',
    path: '/workspace/inventory',
    color: '#10B981',
  },
  {
    id: 'marketing',
    label: 'Marketing',
    description: 'Launch Campaign Studio & Outreach runs, open houses, Brand Hub collateral, and DIRECTOR.EXE.',
    icon: 'Megaphone',
    path: '/workspace/marketing',
    color: '#EC4899',
  },
  {
    id: 'learning',
    label: 'Resources',
    description: 'Access Bookmarks & Portals, NY Article 12-A License Law, continuing education, and Knowledge Base.',
    icon: 'GraduationCap',
    path: '/workspace/learning',
    color: '#6366F1',
  },
  {
    id: 'hr',
    label: 'Brokerage',
    description: 'Office roster, NY DOS licensing administration, tenant management, and brokerage controls.',
    icon: 'ShieldCheck',
    path: '/workspace/hr',
    color: '#0EA5E9',
  },
]

export const WORKSPACE_CATEGORY_MAP: Record<string, WorkspaceCategoryMeta> = Object.fromEntries(
  WORKSPACE_CATEGORIES.map((c) => [c.id, c]),
)

export function getWorkspaceCategoryLabel(categoryId: string): string {
  return WORKSPACE_CATEGORY_MAP[categoryId]?.label || categoryId.charAt(0).toUpperCase() + categoryId.slice(1)
}

/**
 * Single canonical Workspace Apps & Modules registry.
 * NAV_CATEGORIES and DEFAULT_NAV_ITEMS are automatically derived from this list so
 * Sidebar, Category Pages, Apps Hub, Apps Menu, and Settings → Navigation stay 100% consistent.
 */
export const APP_MODULES: AppModule[] = [
  // — Clients & Network —————————————————————————————————
  {
    id: 'contacts-directory',
    name: 'Address Book',
    description: 'Private & brokerage contacts address book, imports, bulk editing, labels, and outreach launch',
    icon: 'BookUser',
    path: '/contacts',
    status: 'active',
    category: 'clients',
    color: '#0284C7',
  },
  {
    id: 'crm',
    name: 'CRM',
    description: 'Customer Relationship Management — track inquiries, leads, clients, and follow-ups',
    icon: 'Users',
    path: '/marketing/crm',
    status: 'active',
    category: 'clients',
    color: '#2563EB',
  },
  {
    id: 'network',
    name: 'Network',
    description: 'Brokerage & personal professional directory, company portals, and client introductions',
    icon: 'Network',
    path: '/network',
    status: 'active',
    category: 'clients',
    color: '#D97706',
  },

  // — Deals & Operations ————————————————————————————————
  {
    id: 'operations-projects',
    name: 'Projects',
    description: 'Track active listing projects, assign tasks, review approvals, and share progress updates',
    icon: 'BriefcaseBusiness',
    path: '/operations',
    status: 'active',
    category: 'operations',
    color: '#0EA5E9',
  },
  {
    id: 'deals',
    name: 'Deals',
    description: 'Track and manage transaction pipelines, inspect deals, and apply checklists',
    icon: 'ArrowLeftRight',
    path: '/transactions/pipeline',
    status: 'active',
    category: 'operations',
    color: '#3B82F6',
  },
  {
    id: 'cma',
    name: 'CMA',
    description: 'Comparative Market Analysis — generate professional property valuations',
    icon: 'BarChart3',
    path: '/transactions/cma',
    status: 'active',
    category: 'operations',
    color: '#3B82F6',
  },
  {
    id: 'brokerage-forms',
    name: 'Forms & Proposals',
    description: 'NY BFI financial statements, Buyer Pre-Qualifications, Bills of Sale, and Property Management Proposals',
    icon: 'FileText',
    path: '/forms',
    status: 'active',
    category: 'operations',
    color: '#2563EB',
  },
  {
    id: 'transaction-desk',
    name: 'TransactionDesk',
    description: 'Digital forms, e-signatures, and transaction management',
    icon: 'FileSignature',
    path: '/transactions/desk',
    externalUrl: 'https://pr.transactiondesk.com/',
    status: 'active',
    category: 'operations',
    color: '#3B82F6',
  },

  // — Listings & Keys ———————————————————————————————————
  {
    id: 'mls',
    name: 'Listings',
    description: 'Browse and manage real estate listings, media kits, and property shares',
    icon: 'Building2',
    path: '/listings',
    status: 'active',
    category: 'inventory',
    color: '#10B981',
  },
  {
    id: 'key-center',
    name: 'Key Center',
    description: 'Mobile-first property key checkout, return tracking, and office key cabinet log',
    icon: 'KeyRound',
    path: '/inventory/keys',
    externalUrl: 'https://keys.primeamericany.com/',
    status: 'active',
    category: 'inventory',
    color: '#10B981',
  },
  {
    id: 'inventory-admin',
    name: 'Inventory Admin',
    description: 'Central listing draft, media upload, and broker approval backend',
    icon: 'Building2',
    path: '/inventory/admin',
    externalUrl: 'https://inventory.primeamericarealestate.com',
    status: 'active',
    category: 'inventory',
    color: '#10B981',
  },
  {
    id: 'onekey-portal',
    name: 'OneKey MLS',
    description: 'OneKey MLS portal to feed and search regional MLS listings',
    icon: 'ExternalLink',
    path: '/inventory/onekey',
    externalUrl: 'https://onekey.clareity.net/layouts',
    status: 'active',
    category: 'inventory',
    color: '#10B981',
  },

  // — Marketing —————————————————————————————————————————
  {
    id: 'campaigns',
    name: 'Campaign Studio & Outreach',
    description: 'Reusable Campaign Packs, multi-channel link/media previews, Rapid-Send Runner, and external action protocols',
    icon: 'Send',
    path: '/marketing/campaigns',
    status: 'active',
    category: 'marketing',
    color: '#EC4899',
  },
  {
    id: 'openhouse-list',
    name: 'Open Houses',
    description: 'Manage open house events and visitor sign-ins',
    icon: 'Home',
    path: '/marketing/openhouses',
    status: 'active',
    category: 'marketing',
    color: '#EC4899',
  },
  {
    id: 'openhouse-admin',
    name: 'Open House Admin',
    description: 'Central open house event administration and manager portal',
    icon: 'ExternalLink',
    path: '/marketing/openhouse-admin',
    externalUrl: 'https://openhouse.primeamericarealestate.com',
    status: 'active',
    category: 'marketing',
    color: '#EC4899',
  },
  {
    id: 'brand-marketing-hub',
    name: 'Brand & Marketing Hub',
    description: 'Logos, marketing collateral, Canva templates, and company brand assets',
    icon: 'Sparkles',
    path: '/marketing/brand-marketing-hub',
    externalUrl: '/api/sso/redirect?app=brand-hub&return_to=%2Fdashboard',
    status: 'active',
    category: 'marketing',
    color: '#EC4899',
  },
  {
    id: 'director',
    name: 'DIRECTOR.EXE',
    description: 'Autonomous real estate marketing operating system',
    icon: 'Terminal',
    path: '/marketing/director',
    status: 'active',
    category: 'marketing',
    color: '#EC4899',
  },

  // — Resources & Compliance ————————————————————————————
  {
    id: 'bookmarks',
    name: 'Bookmarks & Portals',
    description: 'Searchable library of industry portals, marketing sites, NY gov links, and personal bookmarks',
    icon: 'Bookmark',
    path: '/resources/bookmarks',
    status: 'active',
    category: 'learning',
    color: '#6366F1',
  },
  {
    id: 'license-law',
    name: 'License Law (NY 12-A)',
    description: 'NY Real Estate Article 12-A — eAccess NY compliance resources',
    icon: 'Scale',
    path: '/learning/license-law',
    status: 'active',
    category: 'learning',
    color: '#6366F1',
  },
  {
    id: 'academy',
    name: 'NYCE Academy',
    description: 'Real estate education, mentorship, licensing prep, and continuing education at NYCEAcademy.com',
    icon: 'GraduationCap',
    path: '/learning/academy',
    externalUrl: 'https://nyceacademy.com/',
    status: 'active',
    category: 'learning',
    color: '#6366F1',
  },
  {
    id: 'prime-america-kb',
    name: 'Prime America KB',
    description: 'Company Brain knowledge base — SOPs, brokerage workflows, compliance references, and role-scoped guides',
    icon: 'BookOpen',
    path: '/resources/kb',
    status: 'active',
    category: 'learning',
    color: '#6366F1',
  },
  {
    id: 'broker-course',
    name: 'Broker License',
    description: 'Broker license education and exam preparation resources',
    icon: 'Award',
    path: '/learning/broker',
    externalUrl: 'https://nyceacademy.com/',
    status: 'coming_soon',
    category: 'learning',
    color: '#6366F1',
  },

  // — Brokerage & HR ————————————————————————————————————
  {
    id: 'executive-scorecard',
    name: 'Executive Scorecard',
    description: 'CEO & Principal KPI scorecard, quarterly NY 12-A compliance audits, and locked review packs',
    icon: 'Gauge',
    path: '/executive',
    status: 'active',
    category: 'hr',
    color: '#0EA5E9',
  },
  {
    id: 'hr-roster',
    name: 'Team & HR',
    description: 'NY Department of State licensing registry & broker roster',
    icon: 'Building2',
    path: '/hr',
    status: 'active',
    category: 'hr',
    color: '#0EA5E9',
  },
  {
    id: 'tenant-management',
    name: 'Tenant Management',
    description: 'Manage brokerage tenants, hostnames, and super-admin controls',
    icon: 'ShieldCheck',
    path: '/user-management',
    status: 'active',
    category: 'hr',
    color: '#0EA5E9',
  },
  {
    id: 'director-admin',
    name: 'DIRECTOR Admin',
    description: 'Configure DIRECTOR.EXE models, quotas, and tenant prompts',
    icon: 'Settings',
    path: '/admin/director',
    status: 'active',
    category: 'hr',
    color: '#0EA5E9',
  },
]

export interface NavCategory {
  id: string
  label: string
  description?: string
  icon: string
  path: string
  color: string
  children?: NavItem[]
}

export interface NavItem {
  id: string
  label: string
  path: string
  status?: AppModule['status']
  externalUrl?: string
}

/** Auto-derived from WORKSPACE_CATEGORIES + APP_MODULES for 100% consistency. */
export const NAV_CATEGORIES: NavCategory[] = WORKSPACE_CATEGORIES.map((cat) => ({
  id: cat.id,
  label: cat.label,
  description: cat.description,
  icon: cat.icon,
  path: cat.path,
  color: cat.color,
  children: APP_MODULES.filter((m) => m.category === cat.id).map((m) => ({
    id: m.id,
    label: m.name,
    path: m.path,
    status: m.status,
    externalUrl: m.externalUrl,
  })),
}))

const ADMIN_BROKER_ONLY_IDS = new Set([
  'inventory-admin',
  'openhouse-admin',
  'director-admin',
])

export function isSubitemVisible(
  childId: string,
  categoryId: string,
  user: any,
  can: (module: string, action: string) => boolean,
): boolean {
  if (!user) return false
  if (user.role === 'admin') return true
  if (childId === 'bookmarks' || childId === 'key-center') return true
  if (childId === 'prime-america-kb') {
    return ['admin', 'broker', 'salesperson', 'assistant'].includes(user.role)
  }
  if (childId === 'tenant-management') return false
  if (childId === 'executive-scorecard') {
    return ['admin', 'broker'].includes(user.role) && can('executive', 'read')
  }

  if (childId === 'contacts-directory') {
    return Boolean(user.directoryEnabled) && can('crm', 'read')
  }
  if (childId === 'crm') {
    return can('crm', 'read')
  }
  if (childId === 'network') {
    return can('network', 'read')
  }

  if (['deals', 'cma', 'transaction-desk'].includes(childId)) return can('transactions', 'read')

  if (categoryId === 'operations' || childId === 'operations-projects' || childId === 'brokerage-forms') {
    return ['admin', 'broker', 'salesperson', 'assistant'].includes(user.role)
  }

  // Hide satellite/broker admin tools from salesperson and assistant
  if (ADMIN_BROKER_ONLY_IDS.has(childId)) {
    return ['admin', 'broker'].includes(user.role)
  }

  // Team & HR supports full brokerage HR plus delegated scopes (team leaders, branch managers, recruiters, compliance)
  if (childId === 'hr-roster') {
    return (
      ['admin', 'broker'].includes(user.role) ||
      can('hr', 'read') ||
      can('hr.recruiting', 'read') ||
      can('hr.compliance', 'read') ||
      Boolean(user.hrDelegated)
    )
  }

  // Other Brokerage/HR subitems remain broker and admin only
  if (categoryId === 'hr') {
    return ['admin', 'broker'].includes(user.role) || can('hr', 'read')
  }

  let catModule = categoryId
  if (categoryId === 'inventory') {
    catModule = 'listings'
  } else if (categoryId === 'transactions') {
    catModule = 'transactions'
  } else if (categoryId === 'clients') {
    catModule = 'crm'
  }

  return can(catModule, 'read')
}

export function isCategoryVisible(
  cat: { id: string; children?: { id: string }[] },
  user: any,
  can: (module: string, action: string) => boolean,
): boolean {
  if (!user) return false
  if (user.role === 'admin') return true

  if (cat.id === 'learning' || cat.id === 'inventory') {
    // Learning always has Bookmarks; Inventory always has Key Center for all authenticated agents
    return true
  }

  if (cat.id === 'clients') {
    return can('crm', 'read') || can('network', 'read')
  }

  if (cat.id === 'operations') {
    return (
      ['admin', 'broker', 'salesperson', 'assistant'].includes(user.role) ||
      !!cat.children?.some((child) => isSubitemVisible(child.id, cat.id, user, can))
    )
  }

  if (cat.id === 'hr') {
    return (
      ['admin', 'broker'].includes(user.role) ||
      can('hr', 'read') ||
      can('hr.recruiting', 'read') ||
      can('hr.compliance', 'read') ||
      Boolean(user.hrDelegated)
    )
  }

  const catModule = cat.id
  if (!can(catModule, 'read')) {
    return false
  }

  if (cat.children && cat.children.length > 0) {
    return cat.children.some((child) => isSubitemVisible(child.id, cat.id, user, can))
  }

  return true
}

export function deduplicateAppModules<
  T extends { id?: string; name?: string; path?: string; externalUrl?: string },
>(modules: T[]): T[] {
  const normalizeUrl = (url?: string) =>
    (url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '')
  const seenKeys = new Set<string>()
  return modules.filter((m) => {
    const idKey = (m.id || '').toLowerCase()
    const urlKey = m.externalUrl ? `ext:${normalizeUrl(m.externalUrl)}` : ''
    const pathKey = !m.externalUrl && m.path ? `path:${m.path.toLowerCase().replace(/\/+$/, '')}` : ''

    if (idKey && seenKeys.has(`id:${idKey}`)) return false
    if (urlKey && seenKeys.has(urlKey)) return false
    if (pathKey && seenKeys.has(pathKey)) return false

    if (idKey) seenKeys.add(`id:${idKey}`)
    if (urlKey) seenKeys.add(urlKey)
    if (pathKey) seenKeys.add(pathKey)
    return true
  })
}

export interface NavOverrideItem {
  id: string
  label: string
  path: string
  icon: string
  parentSection: string
  sortOrder: number
  active: boolean
  roleVisibility: 'all' | 'admin' | 'broker' | 'admin_broker' | 'salesperson' | 'assistant'
  externalUrl?: string
}

export const PROTECTED_NAV_IDS = new Set([
  'dashboard',
  'apps-hub',
  'settings',
  ...APP_MODULES.map((m) => m.id),
])

function defaultRoleVisibilityForApp(id: string, category: string): NavOverrideItem['roleVisibility'] {
  if (id === 'tenant-management') return 'admin'
  if (ADMIN_BROKER_ONLY_IDS.has(id) || category === 'hr') return 'admin_broker'
  return 'all'
}

/** Auto-derived from APP_MODULES + core items so Settings → Navigation matches Workspace & Apps Hub. */
export const DEFAULT_NAV_ITEMS: NavOverrideItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: 'LayoutDashboard',
    parentSection: 'core',
    sortOrder: 1,
    active: true,
    roleVisibility: 'all',
  },
  ...APP_MODULES.map((m, idx) => ({
    id: m.id,
    label: m.name,
    path: m.path,
    icon: m.icon,
    parentSection: m.category,
    sortOrder: 10 + idx,
    active: true,
    roleVisibility: defaultRoleVisibilityForApp(m.id, m.category),
    ...(m.externalUrl ? { externalUrl: m.externalUrl } : {}),
  })),
  {
    id: 'apps-hub',
    label: 'Apps Hub',
    path: '/apps',
    icon: 'LayoutGrid',
    parentSection: 'core',
    sortOrder: 90,
    active: true,
    roleVisibility: 'all',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: 'Settings',
    parentSection: 'settings',
    sortOrder: 99,
    active: true,
    roleVisibility: 'all',
  },
]

/**
 * Merges saved tenant navOverrides with DEFAULT_NAV_ITEMS so newly added Workspace apps
 * (like Campaign Studio and Key Center) appear automatically alongside existing customizations.
 */
export function resolveNavOverrides(dashboardSettings?: string | null): NavOverrideItem[] {
  let saved: NavOverrideItem[] = []
  try {
    const ds = dashboardSettings ? JSON.parse(dashboardSettings) : {}
    if (Array.isArray(ds.navOverrides)) saved = ds.navOverrides
  } catch {
    saved = []
  }
  if (!saved.length) return DEFAULT_NAV_ITEMS

  const byId = new Map<string, NavOverrideItem>()
  for (const def of DEFAULT_NAV_ITEMS) {
    byId.set(def.id, def)
  }
  const legacyAcademyUrl = 'https://primeamerica.theceshop.com/real-estate/'
  for (const item of saved) {
    if (!item || !item.id) continue
    const base = byId.get(item.id)
    if (base) {
      const isLegacyAcademy =
        (item.id === 'academy' || item.id === 'broker-course') &&
        (!item.externalUrl || item.externalUrl.replace(/\/+$/, '') === legacyAcademyUrl.replace(/\/+$/, ''))
      const isLegacyKb =
        item.id === 'prime-america-kb' &&
        (Boolean(item.externalUrl) || item.path === '/learning/kb')
      // Preserve admin label/sortOrder/active/roleVisibility while keeping canonical path/section valid
      const mergedItem: NavOverrideItem = {
        ...base,
        ...item,
        label:
          item.id === 'academy' && (!item.label || item.label === 'Academy')
            ? base.label
            : item.label || base.label,
        path: isLegacyKb ? base.path : item.path || base.path,
        roleVisibility:
          isLegacyKb && item.roleVisibility === 'admin_broker'
            ? base.roleVisibility
            : item.roleVisibility || base.roleVisibility,
        externalUrl: isLegacyKb
          ? undefined
          : isLegacyAcademy
            ? base.externalUrl
            : item.externalUrl ?? base.externalUrl,
        parentSection:
          item.parentSection === 'transactions'
            ? 'operations'
            : item.parentSection === 'marketing' && item.id === 'crm'
              ? 'clients'
              : item.parentSection || base.parentSection,
      }
      if (isLegacyKb) delete mergedItem.externalUrl
      byId.set(item.id, mergedItem)
    } else {
      byId.set(item.id, item)
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder)
}
