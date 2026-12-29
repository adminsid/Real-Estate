import { DashboardTools } from '../DashboardTools'
import { isOpenDashboardDeal, isUpcomingClosing } from '../upcoming-closings'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import * as Icons from 'lucide-react'
import { SkeletonMetricGrid } from '@/components/common/SkeletonLoader'
import { useAuth } from '@/context/AuthContext'
import type { AppModule, QuickLink } from '@/types'

interface AssistantDashboardProps {
  allowedAppModules: AppModule[]
  can: (module: string, action: string) => boolean
  visibleQuickLinks: QuickLink[]
  onEditQuickLinks?: () => void
}

export function AssistantDashboard({
  allowedAppModules,
  visibleQuickLinks = [],
  onEditQuickLinks,
}: AssistantDashboardProps) {
  const { isActingAsAssistant, principal } = useAuth()
  const [txStats, setTxStats] = useState({
    active: 0,
    closingSoon: 0,
    missingMilestones: 0,
    overdue: 0,
  })
  const [contactStats, setContactStats] = useState({
    total: 0,
    overdue: 0,
    needsFollowUp: 0,
  })
  const [isLoadingStats, setIsLoadingStats] = useState(true)

  // Fetch transaction stats for the linked salesperson
  useEffect(() => {
    async function loadTxStats() {
      if (!principal?.id) {
        setIsLoadingStats(false)
        return
      }
      try {
        const res = await fetch(`/api/transactions?assigned_to=${principal.id}`, { credentials: 'include' })
        const json = await res.json()
        if (json.success && Array.isArray(json.data)) {
          const txs = json.data

          let active = 0
          let closingSoon = 0
          let missingMilestones = 0

          txs.forEach((t: any) => {
            if (isOpenDashboardDeal(t)) active++
            if (isUpcomingClosing(t)) closingSoon++
            if (t.status === 'under_contract' && (!t.escrow_date || !t.inspection_deadline || !t.appraisal_date)) {
              missingMilestones++
            }
          })

          setTxStats({ active, closingSoon, missingMilestones, overdue: 0 })
        }
      } catch (e) {
        console.error('Failed to load assistant tx stats', e)
      }
    }
    loadTxStats()
  }, [principal?.id])

  // Fetch contact stats for the linked salesperson
  useEffect(() => {
    async function loadContactStats() {
      if (!principal?.id) {
        setIsLoadingStats(false)
        return
      }
      try {
        const res = await fetch(`/api/contacts/stats?assigned_to=${principal.id}`, { credentials: 'include' })
        const json = await res.json()
        if (json.success && json.data) {
          setContactStats({
            total: json.data.total || 0,
            overdue: json.data.overdue || 0,
            needsFollowUp: json.data.needsFollowUp || 0,
          })
        }
      } catch (e) {
        console.error('Failed to load assistant contact stats', e)
      } finally {
        setIsLoadingStats(false)
      }
    }
    loadContactStats()
  }, [principal?.id])

  const workloadItems = useMemo(() => [
    { key: 'activeTransactions', label: 'Active Deals', value: txStats.active, color: '#3B82F6', href: '/transactions/pipeline', icon: Icons.LayoutDashboard },
    { key: 'delegatedContacts', label: 'Delegated Contacts', value: contactStats.total, color: '#3B82F6', href: '/marketing/crm', icon: Icons.Users },
    { key: 'dueToday', label: 'Due Today', value: contactStats.overdue + contactStats.needsFollowUp, color: '#F59E0B', href: '/marketing/crm?lead_stage=overdue', icon: Icons.Clock },
    { key: 'needsAttention', label: 'Needs Attention', value: txStats.missingMilestones + txStats.closingSoon, color: '#EF4444', href: '/transactions/pipeline', icon: Icons.AlertTriangle },
  ], [txStats, contactStats])

  const needsAttentionItems = useMemo(() => {
    const items: Array<{ label: string; count: number; href: string; color: string; icon: any }> = []
    if (txStats.missingMilestones > 0) {
      items.push({ label: 'Missing Stage-Gate Milestones', count: txStats.missingMilestones, href: '/transactions/pipeline', color: '#EF4444', icon: Icons.AlertTriangle })
    }
    if (txStats.closingSoon > 0) {
      items.push({ label: 'Closing Within 14 Days', count: txStats.closingSoon, href: '/transactions/pipeline', color: '#F59E0B', icon: Icons.Calendar })
    }
    if (contactStats.overdue > 0) {
      items.push({ label: 'Overdue Follow-ups', count: contactStats.overdue, href: '/marketing/crm?lead_stage=overdue', color: '#EF4444', icon: Icons.Clock })
    }
    if (contactStats.needsFollowUp > 0) {
      items.push({ label: 'Follow-ups Due Today', count: contactStats.needsFollowUp, href: '/marketing/crm?lead_stage=needs_follow_up', color: '#F59E0B', icon: Icons.Clock })
    }
    return items
  }, [txStats, contactStats])

  // Empty state when no active assignment
  if (!isActingAsAssistant || !principal) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-6">
          <Icons.UserX className="h-8 w-8 text-gray-400" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">No active assistant assignment</h2>
        <p className="text-gray-500 max-w-md mx-auto mb-6">
          Your account is not currently linked to a salesperson. Contact a workspace administrator to request access.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-navy hover:bg-brand-navy-light text-white text-sm font-semibold shadow-sm transition-colors"
        >
          <Icons.Home className="h-4 w-4" />
          Go to Dashboard
        </Link>
      </div>
    )
  }

  return (
    <div>
      {/* ── Working-for banner is shown globally via ImpersonationBanner ── */}

      {/* ── My Workload ─────────────────────────────────────────────────────── */}
      <section className="mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Icons.Target className="h-4 w-4 text-amber-600" />
          <h3 className="text-base font-semibold text-brand-navy">My Workload</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {isLoadingStats ? (
            <div className="col-span-full"><SkeletonMetricGrid count={4} /></div>
          ) : (
            workloadItems.map((item) => (
              <Link
                key={item.key}
                to={item.href}
                className="dashboard-metric group"
              >
                <div className="flex items-center mb-3">
                  <item.icon className="h-5 w-5 text-gray-600 group-hover:scale-105 transition-transform" style={{ color: item.color }} />
                </div>
                <p className="text-2xl font-bold text-gray-900">{item.value.toString()}</p>
                <p className="text-xs text-gray-600 mt-0.5">{item.label}</p>
              </Link>
            ))
          )}
        </div>
      </section>

      {/* ── Needs Attention ─────────────────────────────────────────────────── */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Icons.AlertTriangle className="h-4 w-4 text-red-500" />
            <h3 className="text-base font-semibold text-brand-navy">Needs Attention</h3>
          </div>
          <Link to="/transactions/pipeline" className="text-xs font-semibold text-blue-600 hover:underline">
            View All →
          </Link>
        </div>
        {needsAttentionItems.length === 0 ? (
          <div className="py-8 text-center text-gray-400 text-sm border border-dashed rounded-xl">
            Nothing needs attention right now. Great job!
          </div>
        ) : (
          <div className="space-y-3">
            {needsAttentionItems.map((item) => (
              <Link key={item.label} to={item.href} className="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50/50 hover:bg-gray-100/60 transition-colors">
                <div className="flex items-center gap-2">
                  <item.icon className="h-4 w-4" style={{ color: item.color }} />
                  <span className="text-sm font-medium text-gray-900">{item.label}</span>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: item.color + '18', color: item.color }}>
                  {item.count}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <DashboardTools modules={allowedAppModules} quickLinks={visibleQuickLinks} onEditQuickLinks={onEditQuickLinks} />
    </div>
  )
}
