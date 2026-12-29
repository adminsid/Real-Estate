import { appRelease, type AppRelease } from './app-release'
import { sessionChannel } from './session-channel'
export interface AppUpdateState {
  available: boolean
  refreshing: boolean
  deferred: boolean
  error: string
}
interface Options {
  current: string
  canAutoRefresh: () => boolean
  canRefresh: () => boolean
  reload: (canReload: () => boolean) => Promise<boolean>
  onChange: (state: AppUpdateState) => void
}
/** Every device checks the release. Tab hints contain no business or session data. */
export function createAppUpdater(options: Options) {
  let state: AppUpdateState = { available: false, refreshing: false, deferred: false, error: '' }
  let release: AppRelease | null = null,
    disposed = false,
    checking = false,
    lastCheck = 0
  let idleSince = Date.now(),
    controller: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const active = () => document.visibilityState !== 'hidden' && navigator.onLine !== false
  const publish = (patch: Partial<AppUpdateState>) => {
    if (!disposed) {
      state = { ...state, ...patch }
      options.onChange(state)
    }
  }
  const channel = sessionChannel('app-release', () => {
    if (active()) void check()
  })
  function activity() {
    idleSince = Date.now()
  }
  async function refresh(manual = false) {
    if (!release || state.refreshing || !active()) return
    if (!options.canRefresh()) {
      publish({
        deferred: true,
        ...(manual
          ? { error: 'A save or upload is in progress. Please refresh when it finishes.' }
          : {}),
      })
      return
    }
    if (!manual && (Date.now() - idleSince < 15000 || !options.canAutoRefresh())) {
      publish({ deferred: true })
      return
    }
    // Avoid repeated reload attempts if a browser or an old worker keeps serving stale HTML.
    const targetRelease = release.id
    const activityAtStart = idleSince
    const key = `workspace-release-reload:${targetRelease}`
    try {
      const previous = Number(sessionStorage.getItem(key))
      if (!manual && previous && Date.now() - previous < 120000) {
        publish({ deferred: true })
        return
      }
    } catch {
      /* Session storage is optional. */
    }
    publish({ refreshing: true, error: '' })
    try {
      await options.reload(() => {
        if (
          disposed ||
          !active() ||
          release?.id !== targetRelease ||
          !options.canRefresh() ||
          idleSince !== activityAtStart ||
          (!manual && !options.canAutoRefresh())
        )
          return false
        try {
          sessionStorage.setItem(key, String(Date.now()))
        } catch {
          /* Storage is optional. */
        }
        return true
      })
      publish({ refreshing: false, deferred: true })
    } catch {
      publish({ refreshing: false, error: 'The update could not be loaded. Please retry.' })
    }
  }
  async function check() {
    if (disposed || checking || !active()) return
    checking = true
    lastCheck = Date.now()
    controller = new AbortController()
    const timeout = setTimeout(() => controller?.abort(), 10000)
    try {
      const response = await fetch('/api/app-release', {
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      })
      const next = response.ok ? appRelease(await response.json()) : null
      if (!next || disposed) return
      lastCheck = Date.now()
      if (next.id === options.current) {
        release = null
        publish({ available: false, deferred: false, error: '' })
        return
      }
      const newlyAvailable = release?.id !== next.id
      release = next
      publish({ available: true, deferred: !options.canAutoRefresh() })
      if (newlyAvailable) {
        channel.publish()
        idleSince = Date.now()
      }
    } catch {
      /* Offline or a transient deployment error must not reload a session. */
    } finally {
      clearTimeout(timeout)
      checking = false
      controller = null
    }
  }
  function schedule() {
    clearTimeout(timer)
    if (disposed) return
    timer = setTimeout(async () => {
      if (active()) {
        if (Date.now() - lastCheck >= 30000) await check()
        if (release) await refresh()
      }
      schedule()
    }, 5000)
  }
  function wake() {
    activity()
    if (active()) void check()
  }
  return {
    start() {
      for (const event of ['pointerdown', 'keydown', 'input'])
        window.addEventListener(event, activity, { passive: true })
      for (const event of ['focus', 'online', 'pageshow']) window.addEventListener(event, wake)
      document.addEventListener('visibilitychange', wake)
      void check()
      schedule()
    },
    refresh: () => refresh(true),
    check,
    dispose() {
      disposed = true
      clearTimeout(timer)
      controller?.abort()
      channel.close()
      for (const event of ['pointerdown', 'keydown', 'input'])
        window.removeEventListener(event, activity)
      for (const event of ['focus', 'online', 'pageshow']) window.removeEventListener(event, wake)
      document.removeEventListener('visibilitychange', wake)
    },
  }
}
