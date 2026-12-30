import { sessionChannel } from './session-channel'
export interface WorkspaceNotification {
  id: string
  message: string
  created_at: string
  is_read: boolean
  type: string | null
  action_url: string | null
  priority: 'urgent' | 'today' | null
}

export interface NotificationSnapshot {
  notifications: WorkspaceNotification[]
  loading: boolean
  refreshing: boolean
  error: string
  actionError: string
  updatedAt: number | null
  pending: string[]
}

export const emptyNotifications = (): NotificationSnapshot => ({
  notifications: [],
  loading: true,
  refreshing: false,
  error: '',
  actionError: '',
  updatedAt: null,
  pending: [],
})

export function notificationPath(value: unknown): string | null {
  return typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\r\n]/.test(value)
    ? value
    : null
}

export function notificationDate(value: string): Date | null {
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z')
  return Number.isNaN(date.getTime()) ? null : date
}

export function notificationAge(value: string, now = Date.now(), formatDate?: (date: Date, timeZone: string) => string): string {
  const date = notificationDate(value)
  if (!date) return 'Date unavailable'
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d ago`
  if (formatDate) return formatDate(date, 'America/New_York')
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  })
}

function decodeNotifications(value: unknown): WorkspaceNotification[] {
  if (!Array.isArray(value)) throw new Error('Invalid notification response')
  return value.map((row) => {
    if (
      !row ||
      typeof row.id !== 'string' ||
      typeof row.message !== 'string' ||
      typeof row.created_at !== 'string'
    )
      throw new Error('Invalid notification')
    return {
      id: row.id,
      message: row.message,
      created_at: row.created_at,
      is_read: row.is_read === 1 || row.is_read === true,
      type: typeof row.type === 'string' ? row.type : null,
      action_url: notificationPath(row.action_url),
      priority: row.priority === 'urgent' || row.priority === 'today' ? row.priority : null,
    }
  })
}

class NotificationRequestError extends Error {
  constructor(readonly status: number) {
    super('Notification request failed')
  }
}

/** One feed per signed-in identity. It uses the supported REST endpoint, with no SSE reconnect loop. */
export function createNotificationFeed(
  onChange: (snapshot: NotificationSnapshot) => void,
  options: { scope?: string } = {}
) {
  let snapshot = emptyNotifications()
  let disposed = false,
    started = false,
    authStopped = false,
    failures = 0,
    revision = 0
  let etag: string | null = null,
    responseEtag: string | null = null
  const unchanged = Symbol('unchanged')
  const channel = sessionChannel(options.scope, () => {
    if (!started || disposed) return
    revision++
    etag = null
    if (inFlight) sessionRefresh = true
    else wake()
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  let inFlight: Promise<void> | null = null
  let sessionRefresh = false
  const pending = new Set<string>()
  const requests = new Map<AbortController, ReturnType<typeof setTimeout>>()
  const active = () => document.visibilityState !== 'hidden' && navigator.onLine !== false
  const publish = (patch: Partial<NotificationSnapshot>) => {
    if (disposed) return
    snapshot = { ...snapshot, ...patch, pending: [...pending] }
    onChange(snapshot)
  }
  async function request(path: string, method = 'GET') {
    const requestedEtag = method === 'GET' ? etag : null
    const controller = new AbortController()
    requests.set(
      controller,
      setTimeout(() => controller.abort(), 15000)
    )
    try {
      const response = await fetch(path, {
        method,
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
        headers: requestedEtag ? { 'If-None-Match': requestedEtag } : undefined,
      })
      if (response.status === 304 && requestedEtag) {
        responseEtag = response.headers.get('ETag') || requestedEtag
        return unchanged
      }
      if (!response.ok) throw new NotificationRequestError(response.status)
      const body = await response.json()
      if (!body?.success) throw new NotificationRequestError(0)
      if (method === 'GET') responseEtag = response.headers.get('ETag')
      return body.data
    } finally {
      clearTimeout(requests.get(controller))
      requests.delete(controller)
    }
  }
  function schedule() {
    clearTimeout(timer)
    if (!disposed && !authStopped && active())
      timer = setTimeout(
        () => {
          void load()
        },
        failures ? Math.min(30000 * 2 ** Math.min(failures, 4), 300000) : 10000
      )
  }
  function load(): Promise<void> {
    if (disposed || authStopped) return Promise.resolve()
    if (!active()) {
      if (navigator.onLine === false)
        publish({
          loading: false,
          refreshing: false,
          error: 'You’re offline. Notifications will refresh when you reconnect.',
        })
      return Promise.resolve()
    }
    if (inFlight) return inFlight
    clearTimeout(timer)
    const currentRevision = revision
    publish({ refreshing: true })
    inFlight = (async () => {
      try {
        const result = await request('/api/notifications')
        const data = result === unchanged ? undefined : decodeNotifications(result)
        failures = 0
        if (currentRevision === revision) {
          etag = responseEtag
          publish({ ...(data ? { notifications: data } : {}), error: '', updatedAt: Date.now() })
        }
      } catch (error) {
        if (disposed) return
        failures++
        authStopped = error instanceof NotificationRequestError && [401, 403].includes(error.status)
        publish({
          error: authStopped
            ? 'Sign in again to refresh your notifications.'
            : 'Notifications could not be refreshed. Please retry.',
        })
      } finally {
        inFlight = null
        publish({ loading: false, refreshing: false })
        if (sessionRefresh && active() && !authStopped) {
          sessionRefresh = false
          void load()
        } else {
          sessionRefresh = false
          schedule()
        }
      }
    })()
    return inFlight
  }
  function wake() {
    clearTimeout(timer)
    if (active()) void load()
    else if (navigator.onLine === false)
      publish({
        loading: false,
        error: 'You’re offline. Notifications will refresh when you reconnect.',
      })
  }
  async function mutate(
    id: string,
    path: string,
    method: string,
    apply: (items: WorkspaceNotification[]) => WorkspaceNotification[]
  ) {
    if (disposed || pending.has(id) || pending.has('*')) return
    pending.add(id)
    revision++
    publish({ actionError: '' })
    try {
      await request(path, method)
      revision++
      etag = null
      publish({ notifications: apply(snapshot.notifications) })
      channel.publish()
    } catch {
      publish({ actionError: 'That update could not be saved. Please try again.' })
    } finally {
      pending.delete(id)
      publish({})
    }
  }
  return {
    start() {
      if (started || disposed) return
      started = true
      window.addEventListener('focus', wake)
      window.addEventListener('online', wake)
      window.addEventListener('offline', wake)
      document.addEventListener('visibilitychange', wake)
      void load()
    },
    refresh() {
      authStopped = false
      return load()
    },
    markRead(id: string) {
      if (!snapshot.notifications.some((item) => item.id === id && !item.is_read))
        return Promise.resolve()
      return mutate(id, `/api/notifications/${encodeURIComponent(id)}/read`, 'POST', (items) =>
        items.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      )
    },
    markAllRead() {
      return mutate('*', '/api/notifications/read-all', 'POST', (items) =>
        items.map((item) => ({ ...item, is_read: true }))
      )
    },
    dismiss(id: string) {
      return mutate(id, `/api/notifications/${encodeURIComponent(id)}`, 'DELETE', (items) =>
        items.filter((item) => item.id !== id)
      )
    },
    dispose() {
      disposed = true
      clearTimeout(timer)
      channel.close()
      for (const [controller, timeout] of requests) {
        clearTimeout(timeout)
        controller.abort()
      }
      requests.clear()
      window.removeEventListener('focus', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', wake)
      document.removeEventListener('visibilitychange', wake)
    },
  }
}
