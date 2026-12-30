import { isPublicListingView } from '@/domain/listingRoutes'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import {
  createNotificationFeed,
  emptyNotifications,
  type NotificationSnapshot,
} from '@/lib/notification-feed'

type NotificationFeed = ReturnType<typeof createNotificationFeed>
interface NotificationContextValue extends NotificationSnapshot {
  refresh: () => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  dismiss: (id: string) => Promise<void>
}
const NotificationContext = createContext<NotificationContextValue | null>(null)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation()
  const { user, principal, isAuthenticated, isLoading } = useAuth()
  const [state, setState] = useState<{ identity: string; snapshot: NotificationSnapshot }>(() => ({
    identity: '',
    snapshot: emptyNotifications(),
  }))
  const feed = useRef<NotificationFeed | null>(null)
  const publicPage =
    isPublicListingView(pathname, search) ||
    ['/login', '/signup', '/verify-email', '/reset-password', '/accept-invite'].some((path) =>
      pathname.startsWith(path)
    )
  const enabled = isAuthenticated && !isLoading && !publicPage
  const identity = `${user?.tenantId}:${user?.id}:${user?.role}:${principal?.id || ''}`

  useEffect(() => {
    setState({ identity, snapshot: emptyNotifications() })
    if (!enabled) return
    const current = createNotificationFeed((snapshot) => setState({ identity, snapshot }), {
      scope: `notifications:${user?.tenantId}:${user?.id}`,
    })
    feed.current = current
    current.start()
    return () => {
      current.dispose()
      if (feed.current === current) feed.current = null
    }
  }, [enabled, identity])

  const snapshot =
    enabled && state.identity === identity
      ? state.snapshot
      : { ...emptyNotifications(), loading: false }
  return (
    <NotificationContext.Provider
      value={{
        ...snapshot,
        refresh: () => feed.current?.refresh() || Promise.resolve(),
        markRead: (id) => feed.current?.markRead(id) || Promise.resolve(),
        markAllRead: () => feed.current?.markAllRead() || Promise.resolve(),
        dismiss: (id) => feed.current?.dismiss(id) || Promise.resolve(),
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const context = useContext(NotificationContext)
  if (!context) throw new Error('Notifications require NotificationProvider')
  return context
}
