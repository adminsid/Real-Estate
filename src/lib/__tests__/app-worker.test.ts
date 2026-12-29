import { afterEach, expect, it, vi } from 'vitest'
afterEach(() => vi.unstubAllGlobals())
it('does not reload when editing starts while a worker update is being prepared', async () => {
  vi.resetModules()
  let finish!: () => void
  const updating = new Promise<void>((resolve) => {
    finish = resolve
  })
  const reload = vi.fn()
  vi.stubGlobal('window', { location: { reload } })
  vi.stubGlobal('navigator', {
    serviceWorker: {
      register: async () => ({ update: () => updating, waiting: null, installing: null }),
    },
  })
  const { reloadApp } = await import('../app-worker')
  let allowed = true
  const refresh = reloadApp(() => allowed)
  await Promise.resolve()
  allowed = false
  finish()
  expect(await refresh).toBe(false)
  expect(reload).not.toHaveBeenCalled()
})
it('waits for the new worker to activate before checking safety and navigating', async () => {
  vi.resetModules()
  const worker = Object.assign(new EventTarget(), { state: 'installed', postMessage: vi.fn() })
  const reload = vi.fn()
  const allowed = vi.fn(() => true)
  vi.stubGlobal('window', { location: { reload } })
  vi.stubGlobal('navigator', {
    serviceWorker: {
      register: async () => ({ update: async () => {}, waiting: null, installing: worker }),
    },
  })
  const { reloadApp } = await import('../app-worker')
  const refresh = reloadApp(allowed)
  await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalled())
  expect(allowed).not.toHaveBeenCalled()
  expect(reload).not.toHaveBeenCalled()
  worker.state = 'activated'
  worker.dispatchEvent(new Event('statechange'))
  expect(await refresh).toBe(true)
  expect(allowed).toHaveBeenCalledOnce()
  expect(reload).toHaveBeenCalledOnce()
})
