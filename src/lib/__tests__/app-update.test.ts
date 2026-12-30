import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppUpdater, type AppUpdateState } from '../app-update'
import { appRelease } from '../app-release'
let updater: ReturnType<typeof createAppUpdater>
let visible = true,
  online = true,
  safe = true,
  busy = false
let win: EventTarget, doc: EventTarget, latest: AppUpdateState
let fetchMock: ReturnType<typeof vi.fn>
let reload: ReturnType<typeof vi.fn<(canReload: () => boolean) => Promise<boolean>>>
const release = (id = 'new') => Response.json({ id, builtAt: '2026-10-29T12:00:00Z' })
const settle = () => vi.advanceTimersByTimeAsync(0)
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-29T12:00:00Z'))
  visible = true
  online = true
  safe = true
  busy = false
  win = new EventTarget()
  doc = new EventTarget()
  Object.defineProperty(doc, 'visibilityState', { get: () => (visible ? 'visible' : 'hidden') })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', {
    get onLine() {
      return online
    },
  })
  vi.stubGlobal('BroadcastChannel', undefined)
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) || null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  fetchMock = vi.fn().mockImplementation(async () => release())
  vi.stubGlobal('fetch', fetchMock)
  reload = vi
    .fn<(canReload: () => boolean) => Promise<boolean>>()
    .mockImplementation(async (allowed) => allowed())
  updater = createAppUpdater({
    current: 'current',
    canAutoRefresh: () => safe,
    canRefresh: () => !busy,
    reload,
    onChange: (state) => {
      latest = state
    },
  })
})
afterEach(() => {
  updater.dispose()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe('safe updates across active sessions', () => {
  it('detects a new release and refreshes only after an idle grace period', async () => {
    updater.start()
    await settle()
    expect(latest.available).toBe(true)
    await vi.advanceTimersByTimeAsync(14999)
    expect(reload).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(reload).toHaveBeenCalledOnce()
  })
  it('preserves editing sessions and permits explicit refresh after work is saved', async () => {
    safe = false
    updater.start()
    await settle()
    await vi.advanceTimersByTimeAsync(60000)
    expect(latest.deferred).toBe(true)
    expect(reload).not.toHaveBeenCalled()
    await updater.refresh()
    expect(reload).toHaveBeenCalledOnce()
  })
  it('never interrupts a save or upload, even when refresh is requested', async () => {
    busy = true
    updater.start()
    await settle()
    await vi.advanceTimersByTimeAsync(20000)
    await updater.refresh()
    expect(reload).not.toHaveBeenCalled()
    expect(latest.error).toContain('save or upload')
    busy = false
    await updater.refresh()
    expect(reload).toHaveBeenCalledOnce()
  })
  it('does not update hidden or offline sessions until they return', async () => {
    visible = false
    updater.start()
    await settle()
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetchMock).not.toHaveBeenCalled()
    visible = true
    win.dispatchEvent(new Event('focus'))
    await settle()
    expect(fetchMock).toHaveBeenCalledOnce()
    online = false
    await vi.advanceTimersByTimeAsync(60000)
    expect(reload).not.toHaveBeenCalled()
    online = true
    win.dispatchEvent(new Event('online'))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('ignores unchanged releases, malformed metadata and failed checks', async () => {
    fetchMock.mockResolvedValueOnce(release('current'))
    updater.start()
    await settle()
    expect(latest.available).toBe(false)
    expect(reload).not.toHaveBeenCalled()
    fetchMock.mockResolvedValueOnce(Response.json({ id: 'arbitrary', builtAt: 'bad' }))
    await updater.check()
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    await updater.check()
    expect(latest.available).toBe(false)
  })
  it('does not repeatedly reload a stale browser and cleans up pending timers', async () => {
    updater.start()
    await settle()
    await vi.advanceTimersByTimeAsync(90000)
    expect(reload).toHaveBeenCalledOnce()
    updater.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('rechecks editing and pending writes after asynchronous update preparation', async () => {
    let complete!: () => void
    const prepared = new Promise<void>((resolve) => {
      complete = resolve
    })
    let allowed = true
    reload.mockImplementation(async (canReload) => {
      await prepared
      allowed = canReload()
      return allowed
    })
    updater.start()
    await settle()
    const update = updater.refresh()
    expect(reload).toHaveBeenCalledOnce()
    safe = false
    busy = true
    win.dispatchEvent(new Event('input'))
    complete()
    await update
    expect(allowed).toBe(false)
    expect(latest.refreshing).toBe(false)
    expect(latest.deferred).toBe(true)
  })
  it('validates release IDs and timestamps', () => {
    expect(appRelease(null)).toBeNull()
    expect(appRelease({ id: '<script>', builtAt: '2026-10-29' })).toBeNull()
    expect(appRelease({ id: 'release-1', builtAt: '2026-10-29T12:00:00Z' })).not.toBeNull()
  })
})
