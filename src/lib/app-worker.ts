let registration: Promise<ServiceWorkerRegistration | undefined> | undefined
export function registerAppWorker() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(undefined)
  if (!registration)
    registration = navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        registration = undefined
        return undefined
      })
  return registration
}
async function waitFor(worker: ServiceWorker, states: ServiceWorkerState[]) {
  if (worker.state === 'redundant') throw new Error('Service worker update failed')
  if (states.includes(worker.state)) return
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('Service worker update timed out')), 20000)
    const changed = () => {
      if (worker.state === 'redundant') finish(new Error('Service worker update failed'))
      else if (states.includes(worker.state)) finish()
    }
    function finish(error?: Error) {
      clearTimeout(timeout)
      worker.removeEventListener('statechange', changed)
      if (error) reject(error)
      else resolve()
    }
    worker.addEventListener('statechange', changed)
  })
}
export async function reloadApp(canReload: () => boolean = () => true): Promise<boolean> {
  if ('serviceWorker' in navigator) {
    const current = await registerAppWorker()
    if (current) {
      await current.update()
      const next = current.installing || current.waiting
      if (next) {
        await waitFor(next, ['installed', 'activated'])
        if (next.state === 'installed') next.postMessage({ type: 'SKIP_WAITING' })
        await waitFor(next, ['activated'])
      }
    }
  }
  if (!canReload()) return false
  window.location.reload()
  return true
}
