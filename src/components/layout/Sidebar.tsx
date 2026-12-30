import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowLeftRight,
  BriefcaseBusiness,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  GraduationCap,
  LayoutDashboard,
  LayoutGrid,
  Megaphone,
  Settings,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { WORKSPACE_CATEGORIES } from '@/utils/constants'
import { useAuth } from '@/context/AuthContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useAllowedApps } from '@/hooks/useAllowedApps'
import type { NavCategory, NavItem } from '@/utils/constants/navigation'
import { sidebarItemActive } from '@/utils/sidebarNavigation'
import { apiFetch } from '@/utils/api'
import { SidebarPopover } from './SidebarPopover'

interface SidebarProps { collapsed?: boolean; onClose?: () => void }
interface Counts { inquiries: number; approvals: number }
interface Badge { count: number; label: string; path: string }
const icons: Record<string, LucideIcon> = {
  Users,
  BriefcaseBusiness,
  ArrowLeftRight,
  Building2,
  Megaphone,
  GraduationCap,
  ShieldCheck,
}
const rowClass = 'flex min-h-10 w-full items-center gap-3 rounded-xl border-l-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-gold'
const selectedClass = 'border-brand-gold bg-white/15 text-white'
const idleClass = 'border-transparent text-white/70 hover:bg-white/5 hover:text-white'

export function Sidebar({ collapsed = false, onClose }: SidebarProps) {
  const location = useLocation()
  const { user, branding } = useAuth()
  const { expandedCategories, toggleCategory, expandCategory, toggleSidebarCollapsed } = useWorkspace()
  const allowedApps = useAllowedApps()
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width:1024px)').matches)
  const compact = collapsed && desktop
  const current = location.pathname + location.search
  const [counts, setCounts] = useState<Counts>({ inquiries: 0, approvals: 0 })

  // Build Sidebar categories directly from the canonical WORKSPACE_CATEGORIES + useAllowedApps()
  // so Sidebar, Category Pages, Apps Hub, Apps Menu, and Settings → Navigation stay 100% identical.
  const categories: NavCategory[] = useMemo(() => {
    return WORKSPACE_CATEGORIES.map((cat) => {
      const children: NavItem[] = allowedApps
        .filter((app) => app.category === cat.id && app.status !== 'coming_soon')
        .map((app) => ({
          id: app.id,
          label: app.name,
          path: app.path,
          status: app.status,
          externalUrl: app.externalUrl,
        }))
      return {
        id: cat.id,
        label: cat.label,
        description: cat.description,
        icon: cat.icon,
        path: cat.path,
        color: cat.color,
        children,
      }
    }).filter((cat) => (cat.children?.length ?? 0) > 0)
  }, [allowedApps])

  useEffect(() => {
    const media = window.matchMedia('(min-width:1024px)')
    const update = () => setDesktop(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const active = categories.find(
      (cat) =>
        location.pathname === cat.path ||
        (cat.children || []).some((item) => !item.externalUrl && sidebarItemActive(location.pathname, item)),
    )
    if (active) expandCategory(active.id)
    if (window.innerWidth < 1024) onClose?.()
  }, [location.pathname, location.search, categories, expandCategory, onClose])

  useEffect(() => {
    if (!user?.id) return
    const controller = new AbortController()
    async function refresh() {
      try {
        const next = await apiFetch<Counts>('/api/navigation/counts', { signal: controller.signal })
        if (!controller.signal.aborted) setCounts(next)
      } catch {
        if (!controller.signal.aborted) setCounts({ inquiries: 0, approvals: 0 })
      }
    }
    void refresh()
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const timer = window.setInterval(refreshVisible, 60000)
    window.addEventListener('focus', refreshVisible)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshVisible)
    }
  }, [user?.id, user?.tenantId, user?.role, location.pathname, location.search])

  const crmBadge: Badge = { count: counts.inquiries, label: 'New inquiries', path: '/marketing/crm?tab=inquiries&qualification=unqualified' }
  const opsBadge: Badge = { count: counts.approvals, label: 'Awaiting your review', path: '/operations?view=review' }

  return (
    <aside
      className="flex h-full flex-col overflow-hidden bg-brand-navy text-white"
      aria-label="Workspace sidebar"
      onClick={(event) => {
        if (window.innerWidth < 1024 && event.target instanceof Element && event.target.closest('a')) onClose?.()
      }}
    >
      <div className={clsx('flex items-center border-b border-white/10 py-4', compact ? 'flex-col gap-2 px-2' : 'justify-between px-5')}>
        <Link to="/" aria-label={`${branding.companyName} dashboard`} className="flex min-w-0 items-center gap-3">
          <img src={branding.logoUrl || '/prime-america-seal.png'} alt="" className="h-9 w-9 shrink-0 rounded-xl bg-brand-gold object-cover" />
          {!compact && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight">{branding.companyName}</p>
              <p className="text-xs text-white/60">Workspace</p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden rounded-lg p-1.5 text-white/70 hover:bg-white/10 focus-visible:outline focus-visible:outline-brand-gold lg:block"
        >
          {compact ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close navigation" className="rounded-lg p-2 hover:bg-white/10 lg:hidden">
            <X size={18} />
          </button>
        )}
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <SidebarLink item={{ id: 'dashboard', label: 'Dashboard', path: '/' }} Icon={LayoutDashboard} current={current} compact={compact} />
        {categories.map((category) => (
          <SidebarSection
            key={category.id}
            category={category}
            current={current}
            compact={compact}
            expanded={expandedCategories.has(category.id)}
            onToggle={() => toggleCategory(category.id)}
            badge={category.id === 'operations' ? opsBadge : category.id === 'clients' ? crmBadge : undefined}
            childBadges={category.id === 'clients' ? { crm: crmBadge } : undefined}
          />
        ))}
        {user && <SidebarLink item={{ id: 'apps-hub', label: 'Apps', path: '/apps' }} Icon={LayoutGrid} current={current} compact={compact} />}
      </nav>

      <nav aria-label="Help and settings" className="space-y-1 border-t border-white/10 p-3">
        <SidebarSection
          category={{
            id: 'help',
            label: 'Help',
            icon: '',
            path: '/settings?tab=pilot',
            color: '',
            children: [{ id: 'feedback', label: 'Send feedback', path: '/settings?tab=pilot' }],
          }}
          Icon={CircleHelp}
          current={current}
          compact={compact}
          expanded={false}
          onToggle={() => undefined}
          alwaysPopover
        />
        <SidebarLink item={{ id: 'settings', label: 'Settings', path: '/settings' }} Icon={Settings} current={current} compact={compact} />
      </nav>
    </aside>
  )
}

function ActionBadge({ badge, compact = false }: { badge?: Badge; compact?: boolean }) {
  if (!badge || badge.count < 1) return null
  return (
    <Link
      to={badge.path}
      aria-label={`${badge.count} ${badge.label.toLowerCase()}`}
      title={`${badge.count} ${badge.label.toLowerCase()}`}
      className={clsx(
        'absolute rounded-full bg-brand-gold px-1.5 py-0.5 text-[10px] font-bold text-gray-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white',
        compact ? 'right-0 top-0' : 'right-2 top-2.5',
      )}
    >
      {badge.count > 99 ? '99+' : badge.count}
    </Link>
  )
}

function SidebarLink({
  item,
  Icon,
  current,
  compact,
  badge,
}: {
  item: NavItem
  Icon?: LucideIcon
  current: string
  compact: boolean
  badge?: Badge
}) {
  const active = !item.externalUrl && sidebarItemActive(current, item)
  const content = (
    <>
      {Icon && <Icon size={17} className="shrink-0" aria-hidden="true" />}
      <span className={clsx(compact ? 'sr-only' : 'truncate')}>{item.label}</span>
      {item.externalUrl && <span className="ml-auto text-[10px] opacity-75">↗</span>}
      {item.status === 'under_construction' && <span className="ml-auto text-[10px] text-amber-300">WIP</span>}
      {item.status === 'coming_soon' && <span className="ml-auto text-[10px] text-white/60">Soon</span>}
    </>
  )
  return (
    <div className="relative">
      {item.externalUrl ? (
        <a href={item.externalUrl} target="_blank" rel="noopener noreferrer" title={item.label} className={clsx(rowClass, idleClass)}>
          {content}
        </a>
      ) : (
        <Link
          to={item.path}
          title={item.label}
          aria-current={active ? 'page' : undefined}
          className={clsx(rowClass, active ? selectedClass : idleClass, compact && 'justify-center gap-0 px-2', badge && badge.count > 0 && !compact && 'pr-12')}
        >
          {content}
        </Link>
      )}
      <ActionBadge badge={badge} compact={compact} />
    </div>
  )
}

function SidebarSection({
  category,
  Icon = icons[category.icon] || Building2,
  current,
  compact,
  expanded,
  onToggle,
  badge,
  childBadges,
  alwaysPopover = false,
}: {
  category: NavCategory
  Icon?: LucideIcon
  current: string
  compact: boolean
  expanded: boolean
  onToggle: () => void
  badge?: Badge
  childBadges?: Record<string, Badge>
  alwaysPopover?: boolean
}) {
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const popup = compact || alwaysPopover
  const currentPath = current.split('?')[0]
  const categoryPageActive = currentPath === category.path
  const childActive = category.children?.some((item) => !item.externalUrl && sidebarItemActive(current, item))
  const active = categoryPageActive || childActive
  const panelId = `sidebar-section-${category.id}`

  useEffect(() => {
    setOpen(false)
  }, [current, compact])

  const children = (
    <ul className="space-y-1">
      {popup && !alwaysPopover && (
        <li>
          <Link to={category.path} className={clsx(rowClass, categoryPageActive ? selectedClass : idleClass)}>
            <span className="truncate font-semibold">All {category.label}</span>
          </Link>
        </li>
      )}
      {category.children?.map((item) => (
        <li key={item.id}>
          <SidebarLink item={item} current={current} compact={false} badge={childBadges?.[item.id]} />
        </li>
      ))}
    </ul>
  )

  if (popup) {
    return (
      <div>
        <div className="relative">
          <button
            ref={anchor}
            type="button"
            aria-label={category.label}
            title={category.label}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((value) => !value)}
            className={clsx(rowClass, active ? selectedClass : idleClass, compact && 'justify-center gap-0 px-2')}
          >
            <Icon size={17} className="shrink-0" style={{ color: active ? category.color || undefined : undefined }} aria-hidden="true" />
            <span className={clsx(compact ? 'sr-only' : 'min-w-0 flex-1 truncate text-left')}>{category.label}</span>
            {!compact && <ChevronRight size={14} />}
          </button>
          <ActionBadge badge={badge} compact={compact} />
        </div>
        {open && (
          <SidebarPopover id={panelId} label={category.label} anchor={anchor} onClose={close}>
            {children}
          </SidebarPopover>
        )}
      </div>
    )
  }

  // Expanded desktop sidebar: Category label navigates directly to its standardized Category Hub page,
  // while the chevron toggles the inline child apps list.
  return (
    <div>
      <div className={clsx('relative flex items-center rounded-xl border-l-2 transition-colors', active ? selectedClass : idleClass)}>
        <Link
          to={category.path}
          title={`Open ${category.label} hub`}
          aria-current={categoryPageActive ? 'page' : undefined}
          className={clsx(
            'flex min-h-10 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-gold',
            badge && badge.count > 0 && 'pr-8',
          )}
        >
          <Icon size={17} className="shrink-0" style={{ color: active ? category.color || undefined : undefined }} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-left">{category.label}</span>
        </Link>
        {badge && badge.count > 0 && (
          <Link
            to={badge.path}
            aria-label={`${badge.count} ${badge.label.toLowerCase()}`}
            title={`${badge.count} ${badge.label.toLowerCase()}`}
            className="mr-1 rounded-full bg-brand-gold px-1.5 py-0.5 text-[10px] font-bold text-gray-950"
          >
            {badge.count > 99 ? '99+' : badge.count}
          </Link>
        )}
        <button
          type="button"
          aria-label={`Toggle ${category.label} apps`}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className="mr-1.5 rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-brand-gold"
        >
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
      </div>
      <div id={panelId} hidden={!expanded} className="ml-4 mt-1 border-l border-white/15 pl-2">
        {children}
      </div>
    </div>
  )
}
