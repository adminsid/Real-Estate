import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useEffect, useState } from 'react'
import { GraduationCap, ExternalLink, CheckCircle2, Calendar, AlertTriangle, Info } from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { APP_MODULES, NY_LAW_RESOURCES, isSubitemVisible, deduplicateAppModules } from '@/utils/constants'
import { AppTile } from '@/components/apps/AppTile'
import { useAuth } from '@/context/AuthContext'
import { toast } from '@/lib/feedback'
import type { AppModule } from '@/types'

interface CustomModuleInfo {
  category: string
  visibility?: 'all' | 'admin' | 'broker' | 'admin_broker'
  adminOnly?: boolean
}

export function LearningPage() {
  const { formatDate } = useWorkspaceDateTime()
  const { branding, user, can, refreshUser } = useAuth()
  const [expiryInput, setExpiryInput] = useState(user?.license_expiration_date || '')
  const [isUpdating, setIsUpdating] = useState(false)
  const expiryStorageKey = user ? `license_expiration_date:${user.id}` : null

  const customModules = branding.dashboardSettings
    ? JSON.parse(branding.dashboardSettings).customModules || []
    : []
  const visibleCustomModules = (customModules as CustomModuleInfo[]).filter((m) => {
    if (m.category !== 'learning' || !user) return false
    const visibility = m.visibility || (m.adminOnly ? 'admin' : 'all')
    if (visibility === 'all') return true
    if (visibility === 'admin') return user.role === 'admin'
    if (visibility === 'broker') return user.role === 'broker'
    if (visibility === 'admin_broker') return user.role === 'admin' || user.role === 'broker'
    return false
  })

  const rawModules = [
    ...APP_MODULES.filter((m) => m.category === 'learning'),
    ...(visibleCustomModules as unknown as AppModule[]),
  ]
  const modules = deduplicateAppModules(rawModules).filter((m) =>
    isSubitemVisible(m.id, m.category, user, can),
  )

  useEffect(() => {
    if (!expiryStorageKey) return
    const fromProfile = user?.license_expiration_date || ''
    if (fromProfile) {
      setExpiryInput(fromProfile)
      localStorage.setItem(expiryStorageKey, fromProfile)
      return
    }
    const cached = localStorage.getItem(expiryStorageKey)
    if (cached) setExpiryInput(cached)
  }, [expiryStorageKey, user?.license_expiration_date])

  function parseDateOnly(iso: string) {
    const [y, m, d] = iso.split('-').map(Number)
    if (!y || !m || !d) return null
    return new Date(y, m - 1, d)
  }

  const effectiveExpiry = user?.license_expiration_date || expiryInput || null
  const expirationDate = effectiveExpiry ? parseDateOnly(effectiveExpiry) : null
  const daysRemaining = expirationDate
    ? Math.ceil((expirationDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null
  const isExpiringSoon = daysRemaining !== null && daysRemaining <= 90 && daysRemaining > 0
  const isExpired = daysRemaining !== null && daysRemaining <= 0

  const handleUpdateLicenseExpiry = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsUpdating(true)
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_expiration_date: expiryInput || null }),
      })
      if (res.ok) {
        if (expiryStorageKey) {
          if (expiryInput) localStorage.setItem(expiryStorageKey, expiryInput)
          else localStorage.removeItem(expiryStorageKey)
        }
        await refreshUser()
        toast.success('License expiration date saved.')
      } else {
        toast.error('Unable to update license expiration date.')
      }
    } catch (e) {
      console.error(e)
      toast.error('Unable to update license expiration date.')
    } finally {
      setIsUpdating(false)
    }
  }

  return (
    <Layout title="Learning & Education">
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">Learning Hub</h2>
              <p className="text-sm text-ws-ink-muted">
                Continuing education, NY license law references, and renewal tracking.
              </p>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Learning Content */}
          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {modules.map((mod) => (
                <AppTile key={mod.id} module={mod} size="lg" />
              ))}
            </div>

            {/* CE Requirements Summary */}
            <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-bold text-ws-ink-strong flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-ws-primary" />
                  NY CE Requirements — Salesperson Renewal
                </h3>
                <a
                  href="https://nyceacademy.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ws-link hover:underline"
                >
                  NYCE Academy <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {[
                  { label: 'Total CE Hours', value: '22.5 hrs', detail: 'Every 2-year renewal cycle' },
                  { label: 'Fair Housing', value: '3 hrs', detail: 'Mandatory NYS component' },
                  { label: 'Law of Agency', value: '1 hr', detail: '2 hrs for first renewal' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-ws-md border border-ws-border bg-ws-subtle/60 p-3.5"
                  >
                    <p className="text-xl font-bold text-ws-ink-strong tabular-nums">{item.value}</p>
                    <p className="font-semibold text-ws-ink-secondary mt-0.5">{item.label}</p>
                    <p className="text-[11px] text-ws-ink-muted mt-1">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* License Law Resources */}
            <div>
              <h3 className="text-sm font-bold text-ws-ink-strong mb-3">
                NY Real Estate Law Resources
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {NY_LAW_RESOURCES.map((res) => (
                  <a
                    key={res.title}
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group rounded-ws-md border border-ws-border bg-ws-surface p-4 shadow-2xs hover:border-ws-primary/40 hover:shadow-sm transition-all"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-block rounded-full bg-ws-primary-soft text-ws-primary px-2 py-0.5 text-[10px] font-semibold mb-2">
                          {res.category}
                        </span>
                        <p className="text-sm font-semibold text-ws-ink-strong leading-snug group-hover:text-ws-link">
                          {res.title}
                        </p>
                        <p className="text-xs text-ws-ink-muted mt-1 leading-relaxed">
                          {res.description}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 text-ws-ink-muted group-hover:text-ws-link flex-shrink-0 mt-0.5 transition-colors" />
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar: License Expiration Tracker */}
          <div className="lg:col-span-1 space-y-5">
            <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
              <h3 className="text-sm font-bold text-ws-ink-strong mb-3 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-ws-primary" />
                License Expiration Tracker
              </h3>

              {expirationDate ? (
                <div className="space-y-4">
                  <div className="rounded-ws-md border border-ws-border bg-ws-subtle/70 p-4 text-center">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                      Expiration Date
                    </p>
                    <p className="text-lg font-bold text-ws-ink-strong mt-1">
                      {formatDate(expirationDate)}
                    </p>
                    {daysRemaining !== null && (
                      <p
                        className={clsx(
                          'text-xs font-semibold mt-2 inline-block px-2.5 py-0.5 rounded-full',
                          isExpired
                            ? 'bg-red-100 text-red-800'
                            : isExpiringSoon
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800',
                        )}
                      >
                        {isExpired
                          ? 'Expired'
                          : isExpiringSoon
                            ? `${daysRemaining} days left`
                            : `${daysRemaining} days remaining`}
                      </p>
                    )}
                  </div>

                  {isExpiringSoon && (
                    <div className="rounded-ws-md bg-amber-50 p-3 border border-amber-200 text-xs text-amber-800 flex gap-2">
                      <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Renewal Approaching</p>
                        <p className="mt-0.5">
                          Complete your 22.5 CE hours before filing renewal via eAccessNY.
                        </p>
                      </div>
                    </div>
                  )}

                  {isExpired && (
                    <div className="rounded-ws-md bg-red-50 p-3 border border-red-200 text-xs text-red-800 flex gap-2">
                      <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">License Expired</p>
                        <p className="mt-0.5">
                          Complete CE requirements and file renewal via eAccessNY before practicing.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-ws-border-subtle pt-4">
                    <h4 className="font-bold text-[11px] text-ws-ink-muted uppercase tracking-wide mb-2">
                      NY Renewal Steps
                    </h4>
                    <ol className="space-y-2 text-xs text-ws-ink-secondary">
                      <li className="flex gap-2">
                        <span className="h-4 w-4 rounded-full bg-ws-primary-soft text-ws-primary flex items-center justify-center font-bold text-[10px] flex-shrink-0">
                          1
                        </span>
                        <span>Complete 22.5 hours of approved continuing education.</span>
                      </li>
                      <li className="flex gap-2">
                        <span className="h-4 w-4 rounded-full bg-ws-primary-soft text-ws-primary flex items-center justify-center font-bold text-[10px] flex-shrink-0">
                          2
                        </span>
                        <span>
                          Sign in to NYS{' '}
                          <a
                            href="https://my.ny.gov/"
                            target="_blank"
                            rel="noreferrer"
                            className="text-ws-link hover:underline font-medium"
                          >
                            eAccessNY Portal
                          </a>
                          .
                        </span>
                      </li>
                      <li className="flex gap-2">
                        <span className="h-4 w-4 rounded-full bg-ws-primary-soft text-ws-primary flex items-center justify-center font-bold text-[10px] flex-shrink-0">
                          3
                        </span>
                        <span>Select License Renewal, submit CE attestation, and pay fee.</span>
                      </li>
                    </ol>
                  </div>
                </div>
              ) : (
                <div className="rounded-ws-md border border-ws-border bg-ws-subtle/70 p-4 text-center text-xs text-ws-ink-muted">
                  <Info className="h-5 w-5 mx-auto mb-1.5 opacity-50" />
                  No license expiration date saved yet. Set yours below to track renewal timing.
                </div>
              )}

              <form
                onSubmit={handleUpdateLicenseExpiry}
                className="mt-4 pt-4 border-t border-ws-border-subtle space-y-3"
              >
                <label className="block text-[11px] uppercase font-bold tracking-wide text-ws-ink-muted">
                  Expiration Date
                  <input
                    type="date"
                    value={expiryInput}
                    onChange={(e) => setExpiryInput(e.target.value)}
                    className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong"
                  />
                </label>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="w-full rounded-ws-sm bg-ws-primary hover:bg-ws-primary-hover text-white font-semibold py-2 text-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isUpdating ? 'Saving…' : 'Save Expiration Date'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
