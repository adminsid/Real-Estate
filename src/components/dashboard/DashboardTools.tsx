import { useId } from 'react'
import { Link } from 'react-router-dom'
import * as Icons from 'lucide-react'
import { NAV_CATEGORIES } from '@/utils/constants'
import type { AppModule, QuickLink } from '@/types'

interface DashboardToolsProps {
  modules: AppModule[]
  quickLinks: QuickLink[]
  onEditQuickLinks?: () => void
}

const PINNED_MODULE_IDS = ['crm', 'deals', 'operations-projects', 'mls', 'brand-marketing-hub', 'openhouse-list']

function ToolLink({ label, icon, url, external = false, disabled = false }: {
  label: string; icon: string; url: string; external?: boolean; disabled?: boolean
}) {
  const Icon = (Icons as unknown as Record<string, Icons.LucideIcon>)[icon] || Icons.Link
  const content = <>
    <span className="dashboard-tool-icon"><Icon size={18} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1 break-words">{label}</span>
    {disabled ? <Icons.Lock size={14} aria-hidden="true" /> : external && <Icons.ArrowUpRight size={14} aria-hidden="true" />}
  </>

  if (disabled) return <span className="dashboard-tool opacity-50" aria-disabled="true">{content}<span className="sr-only">Coming soon</span></span>
  if (external) return <a href={url} target="_blank" rel="noopener noreferrer" className="dashboard-tool">{content}<span className="sr-only"> (opens in a new tab)</span></a>
  return <Link to={url} className="dashboard-tool">{content}</Link>
}

export function DashboardTools({ modules, quickLinks, onEditQuickLinks }: DashboardToolsProps) {
  const headingId = useId()
  const pinned = PINNED_MODULE_IDS.flatMap(id => modules.filter(module => module.id === id && module.status !== 'coming_soon'))
  const destinations = new Set(quickLinks.map(link => link.url.replace(/\/$/, '')))
  const pinnedModules = pinned.filter(module => !destinations.has((module.externalUrl || module.path).replace(/\/$/, '')))
  const groups = [
    ...NAV_CATEGORIES.map(category => ({
      id: category.id, label: category.label, modules: modules.filter(module => module.category === category.id),
    })),
    { id: 'other', label: 'Other tools', modules: modules.filter(module => !NAV_CATEGORIES.some(category => category.id === module.category)) },
  ].filter(group => group.modules.length > 0)

  const renderModule = (module: AppModule) => <ToolLink key={module.id} label={module.name} icon={module.icon}
    url={module.externalUrl || module.path} external={!!module.externalUrl} disabled={module.status === 'coming_soon'} />

  return (
    <section className="dashboard-panel" aria-labelledby={headingId}>
      <div className="dashboard-section-header">
        <div>
          <h3 id={headingId}>Pinned tools</h3>
          <p>Your shortcuts and everyday Workspace tools.</p>
        </div>
        {onEditQuickLinks && <button onClick={onEditQuickLinks} className="dashboard-text-button">
          <Icons.Pencil size={14} aria-hidden="true" /> Edit shortcuts
        </button>}
      </div>
      <div className="dashboard-tools-grid">
        {quickLinks.map(link => <ToolLink key={link.id} label={link.label} icon={link.icon} url={link.url} external={/^https?:\/\//.test(link.url)} />)}
        {pinnedModules.map(renderModule)}
      </div>
      {quickLinks.length === 0 && pinnedModules.length === 0 && <p className="text-sm text-slate-500">Add shortcuts to keep your most-used tools here.</p>}
      {groups.length > 0 && <details className="dashboard-apps">
        <summary>All apps <span className="text-slate-500 font-normal">{modules.length} tools</span><Icons.ChevronDown size={16} aria-hidden="true" /></summary>
        <div className="space-y-5 pt-5">
          {groups.map(group => <div key={group.id}>
            <h4 className="text-xs font-semibold text-slate-500 mb-2">{group.label}</h4>
            <div className="dashboard-tools-grid">{group.modules.map(renderModule)}</div>
          </div>)}
        </div>
      </details>}
    </section>
  )
}
