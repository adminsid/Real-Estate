import '@/components/dashboard/dashboard.css'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Check, Compass, Plus, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { confirmAction, toast } from '@/lib/feedback'
import { useAuth } from '@/context/AuthContext'
import { useAllowedApps } from '@/hooks/useAllowedApps'
import { useDashboardPreferences } from '@/hooks/useDashboardPreferences'
import { useUserOnboarding } from '@/hooks/useUserOnboarding'
import { UnifiedDashboard } from '@/components/dashboard/UnifiedDashboard'
import { DashboardCustomizeDrawer } from '@/components/dashboard/DashboardCustomizeDrawer'
import { GettingStartedCard } from '@/components/dashboard/GettingStartedCard'
import { GuidedWorkflowDrawer } from '@/components/dashboard/GuidedWorkflowDrawer'
import type { QuickLink, UserRole } from '@/types'

interface TenantDashboardSettings {
  quickLinks?: QuickLink[]
}

const DEFAULT_QUICK_LINKS: QuickLink[] = [
  { id: 'primeamericany', label: 'Prime America NY', url: 'https://primeamericany.com', icon: 'Globe' },
]

export function DashboardPage() {
  const { user, branding, can } = useAuth()
  const allowedApps = useAllowedApps()
  const {
    layout,
    pinnedApps,
    isSaving: isSavingPrefs,
    saveLayout,
    resetLayout,
  } = useDashboardPreferences()
  const {
    state: onboarding,
    saving: isSavingOnboarding,
    dismiss: dismissOnboarding,
    completeStep: completeOnboardingStep,
    uncompleteStep: uncompleteOnboardingStep,
  } = useUserOnboarding()

  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false)
  const [isEditingLayout, setIsEditingLayout] = useState(false)
  const [workflowDrawer, setWorkflowDrawer] = useState<{
    open: boolean
    workflowId?: string | null
  }>({ open: false, workflowId: null })
  const [stats, setStats] = useState({
    company: { activeListings: 0, crmContacts: 0, transactions: 0, network: 0, commissionVolume: 0 },
    agent: { activeListings: 0, crmContacts: 0, transactions: 0, network: 0, commissionVolume: 0 },
  })
  const [isLoading, setIsLoading] = useState(true)

  // Tenant default quick links from branding.dashboardSettings
  const companyQuickLinks = useMemo<QuickLink[]>(() => {
    if (!branding.dashboardSettings) return DEFAULT_QUICK_LINKS
    try {
      const parsed = JSON.parse(branding.dashboardSettings) as TenantDashboardSettings
      const raw = Array.isArray(parsed.quickLinks) ? parsed.quickLinks : DEFAULT_QUICK_LINKS
      return raw
        .filter((link) => link.id !== 'company')
        .map((link) => ({
          ...link,
          visibility: (link.visibility as 'all' | UserRole | 'me' | undefined) || 'all',
          ownerUserId: link.ownerUserId || undefined,
        }))
    } catch {
      return DEFAULT_QUICK_LINKS
    }
  }, [branding.dashboardSettings])

  // Personal User Quick Links + Pinned Bookmarks state
  const [userQuickLinks, setUserQuickLinks] = useState<QuickLink[] | null>(null)
  const [pinnedBookmarkLinks, setPinnedBookmarkLinks] = useState<QuickLink[]>([])
  const [isEditingUserQuickLinks, setIsEditingUserQuickLinks] = useState(false)
  const [draftUserQuickLinks, setDraftUserQuickLinks] = useState<QuickLink[]>([])
  const [isSavingUserQuickLinks, setIsSavingUserQuickLinks] = useState(false)

  const fetchUserQuickLinks = useCallback(async () => {
    try {
      const [qlRes, bmRes] = await Promise.all([
        fetch('/api/user/quick-links', { credentials: 'include' }),
        fetch('/api/bookmarks/pinned', { credentials: 'include' }),
      ])
      const qlData = await qlRes.json().catch(() => null)
      if (qlData?.success && Array.isArray(qlData.data?.quickLinks)) {
        setUserQuickLinks(qlData.data.quickLinks)
      }
      const bmData = await bmRes.json().catch(() => null)
      if (bmData?.success && Array.isArray(bmData.data?.bookmarks)) {
        setPinnedBookmarkLinks(
          bmData.data.bookmarks.map((b: any) => ({
            id: `bm_pin_${b.id}`,
            label: b.title,
            url: b.url,
            icon: 'Bookmark',
          })),
        )
      }
    } catch (e) {
      console.error(e)
    }
  }, [])

  useEffect(() => {
    void fetchUserQuickLinks()
  }, [fetchUserQuickLinks])

  useEffect(() => {
    let cancelled = false
    fetch('/api/stats', { credentials: 'include' })
      .then((res) => res.json())
      .then((json) => {
        if (cancelled || !json?.success || !json.data) return
        const data = json.data
        const company = data.company || {
          activeListings: data.activeListings || 0,
          crmContacts: data.crmContacts || 0,
          transactions: data.transactions || 0,
          network: data.network || 0,
        }
        const agent = data.agent || company
        setStats({
          company: {
            activeListings: Number(company.activeListings || 0),
            crmContacts: Number(company.crmContacts || 0),
            transactions: Number(company.transactions || 0),
            network: Number(company.network || 0),
            commissionVolume: 0,
          },
          agent: {
            activeListings: Number(agent.activeListings || 0),
            crmContacts: Number(agent.crmContacts || 0),
            transactions: Number(agent.transactions || 0),
            network: Number(agent.network || 0),
            commissionVolume: 0,
          },
        })
      })
      .catch((e) => {
        console.error(e)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const isQuickLinkVisible = useCallback(
    (link: QuickLink) => {
      if (!user) return false
      const visibility = link.visibility || 'all'
      if (visibility === 'me') return Boolean(link.ownerUserId && link.ownerUserId === user.id)
      return visibility === 'all' || user.role === visibility
    },
    [user],
  )

  const visibleQuickLinks = useMemo(() => {
    const base =
      userQuickLinks !== null && userQuickLinks.length > 0
        ? userQuickLinks
        : companyQuickLinks.filter(isQuickLinkVisible)
    const seenUrls = new Set(base.map((l) => l.url.replace(/\/$/, '').toLowerCase()))
    const merged = [...base]
    for (const bm of pinnedBookmarkLinks) {
      const key = bm.url.replace(/\/$/, '').toLowerCase()
      if (!seenUrls.has(key)) {
        seenUrls.add(key)
        merged.push(bm)
      }
    }
    return merged
  }, [userQuickLinks, companyQuickLinks, isQuickLinkVisible, pinnedBookmarkLinks])

  const openUserQuickLinksEditor = () => {
    const initialLinks =
      userQuickLinks !== null && userQuickLinks.length > 0
        ? userQuickLinks
        : companyQuickLinks.filter(isQuickLinkVisible)
    setDraftUserQuickLinks(JSON.parse(JSON.stringify(initialLinks)))
    setIsEditingUserQuickLinks(true)
  }

  const saveUserQuickLinks = async () => {
    setIsSavingUserQuickLinks(true)
    try {
      const res = await fetch('/api/user/quick-links', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ quickLinks: draftUserQuickLinks }),
      })
      const data = await res.json()
      if (!data.success) throw new Error(data.error || 'Failed to save quick links')
      setUserQuickLinks(draftUserQuickLinks)
      setIsEditingUserQuickLinks(false)
      toast.success('Quick links saved.')
    } catch (e: any) {
      toast.error(e.message || 'Failed to save quick links')
    } finally {
      setIsSavingUserQuickLinks(false)
    }
  }

  const resetUserQuickLinks = async () => {
    if (!(await confirmAction('Reset your quick links back to default company links?'))) return
    setIsSavingUserQuickLinks(true)
    try {
      const res = await fetch('/api/user/quick-links', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ quickLinks: [] }),
      })
      const data = await res.json()
      if (!data.success) throw new Error(data.error || 'Failed to reset quick links')
      setUserQuickLinks(null)
      setIsEditingUserQuickLinks(false)
      toast.success('Quick links reset to defaults.')
    } catch (e: any) {
      toast.error(e.message || 'Failed to reset quick links')
    } finally {
      setIsSavingUserQuickLinks(false)
    }
  }

  const greeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Good morning'
    if (hour < 18) return 'Good afternoon'
    return 'Good evening'
  }

  return (
    <Layout title="Dashboard">
      <div className="workspace-dashboard space-y-6">
        {/* Header: greeting + quick apps access + customize drawer trigger */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 dashboard-heading">
          <div>
            <h2 className="font-bold text-ws-ink-strong">
              {greeting()}
              {user ? `, ${user.name.split(' ')[0]}` : ''}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWorkflowDrawer({ open: true, workflowId: null })}
              className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover transition-colors cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" />
              Start a Workflow
            </button>
            {isEditingLayout ? (
              <button
                type="button"
                onClick={() => setIsEditingLayout(false)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-emerald-600 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Done Editing
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingLayout(true)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:border-ws-border-strong hover:bg-ws-subtle transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-ws-primary" />
                Edit Dashboard
              </button>
            )}
          </div>
        </div>

        {/* Direct On-Canvas Edit Mode Bar */}
        {isEditingLayout && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-ws-md border border-sky-200 bg-sky-50/80 px-4 py-2.5 text-xs">
            <p className="font-medium text-slate-800">
              <strong>Editing layout:</strong> Drag any widget to reorder, switch Half / Full width, or hide cards.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCustomizeOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-white border border-sky-300 px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100/60 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Widgets &amp; Presets
              </button>
              <button
                type="button"
                onClick={() => void resetLayout()}
                className="inline-flex items-center gap-1 rounded-ws-sm px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
          </div>
        )}

        {/* Role-Aware Getting Started Checklist (auto-shown for new accounts until dismissed) */}
        {onboarding && !onboarding.dismissed && !isEditingLayout && (
          <GettingStartedCard
            state={onboarding}
            saving={isSavingOnboarding}
            onDismiss={dismissOnboarding}
            onToggleStep={(stepId, done) =>
              done
                ? completeOnboardingStep(stepId)
                : uncompleteOnboardingStep(stepId)
            }
            onCustomizeDashboard={() => setIsCustomizeOpen(true)}
          />
        )}

        {/* Unified Composable Widget Grid */}
        <UnifiedDashboard
          layout={layout}
          pinnedAppIds={pinnedApps}
          allowedApps={allowedApps}
          visibleQuickLinks={visibleQuickLinks}
          onEditQuickLinks={openUserQuickLinksEditor}
          isEditing={isEditingLayout}
          onUpdateLayout={(next) => void saveLayout(next)}
          onOpenWorkflow={(wfId) =>
            setWorkflowDrawer({ open: true, workflowId: wfId || null })
          }
          baseStats={stats}
          baseStatsLoading={isLoading}
        />

        {/* Real Estate Guided Workflows Drawer */}
        <GuidedWorkflowDrawer
          isOpen={workflowDrawer.open}
          initialWorkflowId={workflowDrawer.workflowId}
          userRole={user?.role}
          userId={user?.id}
          onClose={() => setWorkflowDrawer({ open: false, workflowId: null })}
        />

        {/* Customize Dashboard Slide-over Drawer */}
        <DashboardCustomizeDrawer
          isOpen={isCustomizeOpen}
          onClose={() => setIsCustomizeOpen(false)}
          layout={layout}
          userRole={user?.role}
          can={can}
          isSaving={isSavingPrefs}
          onChange={(next) => void saveLayout(next)}
          onReset={() => void resetLayout()}
        />

        {/* Personal Quick Links Editor Modal */}
        {isEditingUserQuickLinks && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-[60] flex items-center justify-center p-4">
            <div className="bg-ws-surface rounded-ws-lg max-w-xl w-full p-6 shadow-2xl border border-ws-border flex flex-col max-h-[85vh] space-y-4">
              <div className="flex items-center justify-between border-b border-ws-border-subtle pb-4">
                <div>
                  <h3 className="font-bold text-ws-ink-strong text-base">Customize My Quick Links</h3>
                  <p className="text-xs text-ws-ink-muted">Edit or add personal external links for your dashboard</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingUserQuickLinks(false)}
                  className="p-1.5 rounded-ws-sm text-ws-ink-muted hover:text-ws-ink hover:bg-ws-hover cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 overflow-y-auto flex-1 pr-1">
                {draftUserQuickLinks.map((link, idx) => (
                  <div key={link.id || idx} className="p-3.5 rounded-ws-md border border-ws-border bg-ws-subtle space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ws-ink-strong">Link #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftUserQuickLinks(draftUserQuickLinks.filter((_, i) => i !== idx))
                        }}
                        className="text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-semibold text-ws-ink-muted block mb-1">Label</label>
                        <input
                          value={link.label}
                          onChange={(e) => {
                            const updated = [...draftUserQuickLinks]
                            updated[idx] = { ...updated[idx], label: e.target.value }
                            setDraftUserQuickLinks(updated)
                          }}
                          className="w-full text-xs border border-ws-border-input rounded-ws-sm px-3 py-1.5 bg-ws-surface text-ws-ink focus:outline-none focus:ring-2 focus:ring-ws-ring"
                          placeholder="e.g. MLS Portal"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-ws-ink-muted block mb-1">URL</label>
                        <input
                          value={link.url}
                          onChange={(e) => {
                            const updated = [...draftUserQuickLinks]
                            updated[idx] = { ...updated[idx], url: e.target.value }
                            setDraftUserQuickLinks(updated)
                          }}
                          className="w-full text-xs font-mono border border-ws-border-input rounded-ws-sm px-3 py-1.5 bg-ws-surface text-ws-ink focus:outline-none focus:ring-2 focus:ring-ws-ring"
                          placeholder="https://..."
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setDraftUserQuickLinks([
                      ...draftUserQuickLinks,
                      {
                        id: `user_ql_${Date.now()}`,
                        label: 'New Link',
                        url: 'https://',
                        icon: 'Link',
                      },
                    ])
                  }}
                  className="w-full py-2.5 rounded-ws-md border border-dashed border-ws-border-strong hover:border-ws-primary text-ws-primary font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-ws-primary-soft transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Add Personal Quick Link
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-ws-border-subtle">
                <button
                  type="button"
                  onClick={resetUserQuickLinks}
                  disabled={isSavingUserQuickLinks}
                  className="text-xs text-ws-ink-muted hover:text-ws-ink-strong font-semibold underline cursor-pointer"
                >
                  Reset to Company Defaults
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingUserQuickLinks(false)}
                    className="px-4 py-2 border border-ws-border rounded-ws-sm hover:bg-ws-hover text-xs font-semibold text-ws-ink-secondary cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveUserQuickLinks}
                    disabled={isSavingUserQuickLinks}
                    className="px-5 py-2 bg-ws-primary text-ws-primary-foreground hover:bg-ws-primary-hover rounded-ws-sm text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingUserQuickLinks ? 'Saving...' : 'Save Quick Links'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  )
}
