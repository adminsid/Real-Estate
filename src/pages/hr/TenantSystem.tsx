import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useHRResource } from './hr-resource'
import { useSearchParams } from 'react-router-dom'
import { Activity, TrendingUp } from 'lucide-react'
import clsx from 'clsx'
import { Pagination } from '@/components/common/Pagination'
import { SkeletonTable, SkeletonBlock, SkeletonCard } from '@/components/common/SkeletonLoader'
interface AuditEntry {
  id: string
  impersonator_name: string
  impersonator_email: string
  target_name: string
  target_email: string
  target_role: string
  started_at: string
  ended_at: string | null
  reason: string | null
}
export function AuditTab() {
  const { formatDateTime } = useWorkspaceDateTime()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('audit_page')) || 1)
  const PAGE_SIZE = 20
  const resource = useHRResource<{ entries: AuditEntry[]; total: number }>(
    `/api/hr/impersonate/audit?page=${page}&limit=${PAGE_SIZE}`
  )
  const entries = resource.data?.entries || []
  const loading = resource.loading
  const total = resource.data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const setPage = (value: number) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('audit_page', String(value))
        return next
      },
      { replace: true }
    )

  if (resource.error)
    return (
      <div className="hr-notice" role="alert">
        {resource.error}
        <button className="hr-text-button" onClick={resource.refresh}>
          Retry
        </button>
      </div>
    )
  return loading ? (
    <div className="py-6">
      <SkeletonTable rows={5} cols={4} />
    </div>
  ) : entries.length === 0 ? (
    <div className="text-center py-12 text-gray-400">
      <Activity className="h-8 w-8 mx-auto mb-2 opacity-30" />
      <p className="text-sm">No impersonation events yet</p>
    </div>
  ) : (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50">
            <th className="text-left font-medium text-gray-500 px-4 py-3">Impersonator</th>
            <th className="text-left font-medium text-gray-500 px-4 py-3">Viewed As</th>
            <th className="text-left font-medium text-gray-500 px-4 py-3">Started</th>
            <th className="text-left font-medium text-gray-500 px-4 py-3">Ended</th>
            <th className="text-left font-medium text-gray-500 px-4 py-3">Reason</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id} className="border-b border-gray-50">
              <td className="px-4 py-3">
                <div className="font-medium">{e.impersonator_name}</div>
                <div className="text-gray-500 text-xs">{e.impersonator_email}</div>
              </td>
              <td className="px-4 py-3">
                <div className="font-medium">{e.target_name}</div>
                <div>
                  <span className="capitalize">{e.target_role}</span>
                </div>
              </td>
              <td className="px-4 py-3 text-gray-500 text-xs">
                {formatDateTime(e.started_at)}
              </td>
              <td className="px-4 py-3 text-gray-500 text-xs">
                {e.ended_at ? (
                  formatDateTime(e.ended_at)
                ) : (
                  <span className="text-amber-600 font-medium">Active</span>
                )}
              </td>
              <td className="px-4 py-3 text-gray-500 text-xs">{e.reason ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {entries.length > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={total}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      )}
    </div>
  )
}

export function SystemTab() {
  const resource = useHRResource<any>('/api/admin/system')
  const systemData = resource.data
  const loading = resource.loading
  if (resource.error)
    return (
      <div className="hr-notice" role="alert">
        {resource.error}
        <button className="hr-text-button" onClick={resource.refresh}>
          Retry
        </button>
      </div>
    )

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-gray-150 shadow-sm space-y-4">
        <SkeletonBlock width="w-48" height="h-6" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      </div>
    )
  }

  if (!systemData) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-gray-150 shadow-sm text-center text-gray-500">
        Failed to load system status.
      </div>
    )
  }

  const { services, plan } = systemData

  return (
    <div className="space-y-6">
      {/* Services Health */}
      <div className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm">
        <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-1.5">
          <Activity className="h-4 w-4 text-gray-500" />
          Cloudflare Services Health
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500 font-medium">D1 SQLite Database</p>
              <p className="font-semibold text-gray-900 mt-0.5">re-workspace-db</p>
            </div>
            <span
              className={clsx(
                'px-2.5 py-0.5 rounded-full text-xs font-bold capitalize',
                services.db === 'ok' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
              )}
            >
              {services.db === 'ok' ? 'Online' : 'Degraded'}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500 font-medium">KV Token Cache</p>
              <p className="font-semibold text-gray-900 mt-0.5">EMAIL_TOKENS_KV</p>
            </div>
            <span
              className={clsx(
                'px-2.5 py-0.5 rounded-full text-xs font-bold capitalize',
                services.kv === 'ok' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
              )}
            >
              {services.kv === 'ok' ? 'Connected' : 'Degraded'}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 flex items-center justify-between">
            <div>
              <p className="text-xs text-gray-500 font-medium">R2 Storage Bucket</p>
              <p className="font-semibold text-gray-900 mt-0.5">re-workspace-assets</p>
            </div>
            <span
              className={clsx(
                'px-2.5 py-0.5 rounded-full text-xs font-bold capitalize',
                services.r2 === 'ok' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
              )}
            >
              {services.r2 === 'ok' ? 'Connected' : 'Degraded'}
            </span>
          </div>
        </div>
      </div>

      {/* Subscription Tier Usage */}
      <div className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4 text-gray-500" />
            Subscription Plan Limits & Usage
          </h3>
          <span className="bg-blue-100 text-blue-700 font-bold px-3 py-1 rounded-full text-[10px] uppercase tracking-wider">
            {plan.name} plan
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Team Members */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-bold text-gray-500">
              <span>Team Users</span>
              <span>
                {plan.users.current} /{' '}
                {plan.users.limit === 999999 ? 'Unlimited' : plan.users.limit}
              </span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, (plan.users.current / plan.users.limit) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Transactions */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-bold text-gray-500">
              <span>Active Transactions</span>
              <span>
                {plan.transactions.current} /{' '}
                {plan.transactions.limit === 999999 ? 'Unlimited' : plan.transactions.limit}
              </span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2">
              <div
                className="bg-emerald-600 h-2 rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, (plan.transactions.current / plan.transactions.limit) * 100)}%`,
                }}
              />
            </div>
          </div>

          {/* Contacts */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-bold text-gray-500">
              <span>CRM Contacts</span>
              <span>
                {plan.contacts.current} /{' '}
                {plan.contacts.limit === 999999 ? 'Unlimited' : plan.contacts.limit}
              </span>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2">
              <div
                className="bg-amber-600 h-2 rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, (plan.contacts.current / plan.contacts.limit) * 100)}%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
