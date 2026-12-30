import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { DashboardTools } from '../DashboardTools'
import { WorkflowHabitEngine } from '../WorkflowHabitEngine'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import * as Icons from 'lucide-react'
import { TodayActions } from '@/components/layout/TodayActions'
import { SkeletonMetricGrid } from '@/components/common/SkeletonLoader'
import type { AppModule, QuickLink } from '@/types'
export type { QuickLink }

interface Stats {
  activeListings: number
  crmContacts: number
  transactions: number
  network: number
  commissionVolume: number
}

interface SalespersonDashboardProps {
  user: { id?: string; name?: string; role: string } | null | undefined
  stats: { company: Stats; agent: Stats }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  upcomingDeals: any[]
  isLoading: boolean
  can: (module: string, action: string) => boolean
  visibleQuickLinks: QuickLink[]
  onEditQuickLinks?: () => void
  allowedAppModules: AppModule[]
}

export function SalespersonDashboard({
  stats,
  upcomingDeals,
  isLoading,
  can,
  visibleQuickLinks = [],
  onEditQuickLinks,
  allowedAppModules,
}: SalespersonDashboardProps) {
  const { formatDate } = useWorkspaceDateTime()
  const agentStats = stats.agent || stats.company
  const s = agentStats

  const statCards = useMemo(
    () =>
      [
        { key: 'activeListings', icon: Icons.Home, label: 'Active Listings', value: s?.activeListings ?? 0, color: '#10B981', href: '/inventory' },
        { key: 'crmContacts', icon: Icons.Users, label: 'CRM Contacts', value: s?.crmContacts ?? 0, color: '#3B82F6', href: '/marketing/crm' },
        { key: 'transactions', icon: Icons.TrendingUp, label: 'Active Deals', value: s?.transactions ?? 0, color: '#8B5CF6', href: '/transactions/pipeline' },
        { key: 'commissionVolume', icon: Icons.DollarSign, label: 'Tracked compensation', value: s?.commissionVolume ?? 0, color: '#059669', href: '/transactions/pipeline' },
      ].filter((c) => {
        const moduleKey = c.key === 'activeListings' ? 'listings' : c.key === 'crmContacts' ? 'crm' : 'transactions'
        return can(moduleKey, 'read')
      }),
    [s, can],
  )

  return (
    <div>
      {/* ── Personal business snapshot ───────────────────────────── */}
      <section className="mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Icons.Target className="h-4 w-4 text-amber-600" />
          <h3 className="text-base font-semibold text-brand-navy">My business snapshot</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {isLoading ? (
            <div className="col-span-full"><SkeletonMetricGrid count={4} /></div>
          ) : (
            statCards.map((card) => {
              const CardIcon = card.icon
              return (
                <Link
                  key={card.key}
                  to={card.href}
                  className="dashboard-metric group"
                >
                  <div className="flex items-center mb-3">
                    <CardIcon className="h-5 w-5 text-gray-600 group-hover:scale-105 transition-transform" style={{ color: card.color }} />
                  </div>
                  <p className="text-2xl font-bold text-gray-900">{card.key === 'commissionVolume' ? `$${card.value.toLocaleString()}` : card.value.toLocaleString()}</p>
                  <p className="text-sm text-slate-600 mt-0.5">{card.label}</p>
                  {card.key === 'commissionVolume' && <p className="dashboard-metric-note mt-1">Your allocated share · all tracked deals</p>}
                </Link>
              )
            })
          )}
        </div>
      </section>

      {/* ── Follow-up priorities ────────────────────────────────── */}
      {can('crm', 'read') && <section className="mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Icons.AlertCircle className="h-4 w-4 text-red-500" />
          <h3 className="text-base font-semibold text-brand-navy">Needs your attention</h3>
        </div>
        <TodayActions />
      </section>}

      {/* ── Upcoming Closings (primary focus) ───────────────────────────── */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Icons.Calendar className="h-5 w-5 text-blue-600" />
            <h3 className="text-base font-bold text-gray-800">Closing in the next 14 days</h3>
          </div>
          <Link to="/transactions/pipeline" className="text-xs font-semibold text-blue-600 hover:underline">
            View All Deals →
          </Link>
        </div>
        {upcomingDeals.length === 0 ? (
          <div className="py-8 text-center text-gray-400 text-sm border border-dashed rounded-xl">
            No deals scheduled to close soon. Keep moving deals forward in your pipeline.
          </div>
        ) : (
          <div className="space-y-3">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {upcomingDeals.map((deal: any) => (
              <div key={deal.id} className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-xs flex-shrink-0 uppercase">
                    {deal.type === 'sale' ? 'SALE' : 'LEASE'}
                  </div>
                  <div className="min-w-0">
                    <Link to={`/transactions/${deal.id}`} className="font-bold text-gray-900 text-sm break-words hover:underline block">
                      {deal.name}
                    </Link>
                    <p className="text-sm text-slate-500">
                      {deal.price ? `$${Number(deal.price).toLocaleString()}` : 'Price TBD'} • Status: <span className="capitalize font-semibold text-gray-700">{deal.status.replaceAll('_', ' ')}</span>
                    </p>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="text-xs font-bold bg-blue-100 text-blue-800 px-2.5 py-1 rounded-full">
                    {deal.target_close_date ? `Close: ${formatDate(deal.target_close_date)}` : 'Target TBD'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <details className="dashboard-apps mb-6">
        <summary>Daily workflow guide <Icons.ChevronDown size={16} aria-hidden="true" /></summary>
        <WorkflowHabitEngine activePipelineVolume={agentStats?.commissionVolume ?? 0} />
      </details>
      <DashboardTools modules={allowedAppModules} quickLinks={visibleQuickLinks} onEditQuickLinks={onEditQuickLinks} />
    </div>
  )
}
