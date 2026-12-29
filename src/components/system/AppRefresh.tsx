import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { isPublicListingView } from '@/domain/listingRoutes'
import { createAppUpdater, type AppUpdateState } from '@/lib/app-update'
import { trackRefreshActivity } from '@/lib/refresh-activity'
import { reloadApp } from '@/lib/app-worker'
import './app-refresh.css'
export function AppRefresh() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  const updater = useRef<ReturnType<typeof createAppUpdater> | null>(null)
  const [state, setState] = useState<AppUpdateState>({
    available: false,
    refreshing: false,
    deferred: false,
    error: '',
  })
  const enabled =
    import.meta.env.PROD &&
    isAuthenticated &&
    !isLoading &&
    !isPublicListingView(location.pathname, location.search)
  useEffect(() => {
    if (!enabled) {
      setState({ available: false, refreshing: false, deferred: false, error: '' })
      return
    }
    const activity = trackRefreshActivity()
    const current = createAppUpdater({
      current: __APP_RELEASE_ID__,
      canAutoRefresh: activity.canAutoRefresh,
      canRefresh: activity.canRefresh,
      reload: reloadApp,
      onChange: setState,
    })
    updater.current = current
    current.start()
    return () => {
      current.dispose()
      activity.dispose()
      if (updater.current === current) updater.current = null
    }
  }, [enabled])
  if (!state.available) return null
  return (
    <section className="app-refresh-banner" role="status" aria-label="Workspace update">
      <span>
        {state.error ||
          (state.refreshing
            ? 'Refreshing workspace…'
            : state.deferred
              ? 'Update ready. Save any edits, then refresh.'
              : 'A workspace update is ready.')}
      </span>
      <button
        disabled={state.refreshing}
        onClick={() => {
          void updater.current?.refresh()
        }}
      >
        {state.refreshing ? 'Refreshing…' : 'Refresh now'}
      </button>
    </section>
  )
}
