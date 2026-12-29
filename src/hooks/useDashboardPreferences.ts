import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import {
  defaultDashboardLayoutForRole,
  defaultPinnedAppsForRole,
  normalizeDashboardLayout,
  normalizePinnedApps,
  type DashboardLayoutPreferences,
} from '@/domain/dashboard-preferences'

const SYNC_EVENT = 'ws:dashboard-prefs-updated'

interface CachedPrefs {
  dashboardLayout: DashboardLayoutPreferences | null
  pinnedApps: string[] | null
}

function cacheKey(userId?: string | null): string {
  return `ws_dashboard_prefs_v1:${userId || 'anon'}`
}

function readCache(userId?: string | null): CachedPrefs | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(cacheKey(userId))
    if (!raw) return null
    return JSON.parse(raw) as CachedPrefs
  } catch {
    return null
  }
}

function writeCache(userId: string | null | undefined, value: CachedPrefs) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(cacheKey(userId), JSON.stringify(value))
  } catch {
    // Ignore storage quota errors
  }
}

export function useDashboardPreferences() {
  const { user } = useAuth()
  const userId = user?.id
  const role = user?.role

  const [layout, setLayout] = useState<DashboardLayoutPreferences>(() => {
    const cached = readCache(userId)
    return normalizeDashboardLayout(cached?.dashboardLayout, role)
  })
  const [pinnedApps, setPinnedApps] = useState<string[]>(() => {
    const cached = readCache(userId)
    return normalizePinnedApps(cached?.pinnedApps, role)
  })
  const [isSynced, setIsSynced] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const syncFromServer = useCallback(async () => {
    if (!userId) return
    try {
      const res = await fetch('/api/user/dashboard-preferences', { credentials: 'include' })
      if (!res.ok) return
      const json = await res.json()
      if (!json.success) return
      const nextLayout = normalizeDashboardLayout(json.data?.dashboardLayout, role)
      const nextPinned = normalizePinnedApps(json.data?.pinnedApps, role)
      setLayout(nextLayout)
      setPinnedApps(nextPinned)
      writeCache(userId, {
        dashboardLayout: json.data?.dashboardLayout ? nextLayout : null,
        pinnedApps: Array.isArray(json.data?.pinnedApps) ? nextPinned : null,
      })
      setIsSynced(true)
    } catch {
      // Keep local cache / defaults on transient offline error
    }
  }, [userId, role])

  useEffect(() => {
    const cached = readCache(userId)
    setLayout(normalizeDashboardLayout(cached?.dashboardLayout, role))
    setPinnedApps(normalizePinnedApps(cached?.pinnedApps, role))
    void syncFromServer()
  }, [userId, role, syncFromServer])

  // Stay in sync across components in the same tab (Apps Hub <-> AppsMenu <-> Dashboard)
  useEffect(() => {
    const handleSync = (event: Event) => {
      const detail = (event as CustomEvent<CachedPrefs>).detail
      if (!detail) return
      if (detail.dashboardLayout) setLayout(normalizeDashboardLayout(detail.dashboardLayout, role))
      if (detail.pinnedApps) setPinnedApps(normalizePinnedApps(detail.pinnedApps, role))
    }
    window.addEventListener(SYNC_EVENT, handleSync)
    return () => window.removeEventListener(SYNC_EVENT, handleSync)
  }, [role])

  const persist = useCallback(
    async (patch: { dashboardLayout?: DashboardLayoutPreferences | null; pinnedApps?: string[] | null }) => {
      if (!userId) return
      setIsSaving(true)
      const currentCache = readCache(userId) || { dashboardLayout: null, pinnedApps: null }
      const nextCache: CachedPrefs = {
        dashboardLayout: 'dashboardLayout' in patch ? (patch.dashboardLayout ?? null) : currentCache.dashboardLayout,
        pinnedApps: 'pinnedApps' in patch ? (patch.pinnedApps ?? null) : currentCache.pinnedApps,
      }
      writeCache(userId, nextCache)
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: nextCache }))

      try {
        await fetch('/api/user/dashboard-preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(patch),
        })
      } catch (e) {
        console.error('Failed to sync dashboard preferences', e)
      } finally {
        setIsSaving(false)
      }
    },
    [userId],
  )

  const saveLayout = useCallback(
    async (next: DashboardLayoutPreferences) => {
      const normalized = normalizeDashboardLayout(next, role)
      setLayout(normalized)
      await persist({ dashboardLayout: normalized })
    },
    [role, persist],
  )

  const resetLayout = useCallback(async () => {
    const defaults = defaultDashboardLayoutForRole(role)
    setLayout(defaults)
    await persist({ dashboardLayout: null })
  }, [role, persist])

  const togglePinnedApp = useCallback(
    async (appId: string) => {
      const exists = pinnedApps.includes(appId)
      const next = exists ? pinnedApps.filter((id) => id !== appId) : [...pinnedApps, appId]
      setPinnedApps(next)
      await persist({ pinnedApps: next })
    },
    [pinnedApps, persist],
  )

  const resetPinnedApps = useCallback(async () => {
    const defaults = defaultPinnedAppsForRole(role)
    setPinnedApps(defaults)
    await persist({ pinnedApps: null })
  }, [role, persist])

  return {
    layout,
    pinnedApps,
    isSynced,
    isSaving,
    saveLayout,
    resetLayout,
    togglePinnedApp,
    resetPinnedApps,
  }
}
