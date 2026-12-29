/** One read-only connection per audience/scope; all values are refetched through existing APIs. */
export function createListingLive(publicView: boolean, changed: () => void, source = '') {
  let socket: WebSocket | undefined, disposed = false, retry = 1000
  let reconnect: ReturnType<typeof setTimeout> | undefined
  let batch: ReturnType<typeof setTimeout> | undefined
  const active = () => !disposed && document.visibilityState !== 'hidden' && navigator.onLine !== false
  const invalidate = () => {
    if (!active() || batch) return
    batch = setTimeout(() => { batch = undefined; if (active()) changed() }, 100)
  }
  function connect() {
    if (!active() || socket) return
    const url = new URL(publicView ? '/api/public/listings/live' : '/api/listings/live', window.location.href)
    if (publicView) url.searchParams.set('source',source)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    try { socket = new WebSocket(url) } catch { schedule(); return }
    const current = socket
    current.onopen = () => { retry = 1000; invalidate() }
    current.onmessage = event => { if (event.data === 'changed') invalidate() }
    current.onerror = () => current.close()
    current.onclose = () => { if (socket === current) { socket = undefined; schedule() } }
  }
  function schedule() {
    clearTimeout(reconnect)
    if (active()) { reconnect = setTimeout(connect, retry); retry = Math.min(retry * 2, 30000) }
  }
  function wake() {
    if (!active()) { socket?.close(); socket = undefined; clearTimeout(reconnect); return }
    connect()
    invalidate()
  }
  for (const event of ['focus','online','offline']) window.addEventListener(event,wake)
  document.addEventListener('visibilitychange',wake)
  // Reconcile missed deliveries, authorization changes and time-based listing expiration.
  const timer = setInterval(() => { if (active()) { if (socket?.readyState === 1) socket.send('ping'); connect(); invalidate() } }, 30000)
  connect()
  return () => {
    disposed = true
    clearTimeout(reconnect); clearTimeout(batch); clearInterval(timer)
    socket?.close()
    for (const event of ['focus','online','offline']) window.removeEventListener(event,wake)
    document.removeEventListener('visibilitychange',wake)
  }
}
const channels = new Map<string,{ callbacks: Set<() => void>; stop: () => void }>()
export function subscribeListingLive(scope: string, publicView: boolean, changed: () => void, source = '') {
  const key = `${publicView}:${scope}:${publicView ? source : ''}`
  let channel = channels.get(key)
  if (!channel) {
    const callbacks = new Set<() => void>()
    channel = { callbacks, stop: createListingLive(publicView,() => { for (const callback of callbacks) callback() },source) }
    channels.set(key,channel)
  }
  channel.callbacks.add(changed)
  return () => {
    channel.callbacks.delete(changed)
    if (!channel.callbacks.size) { channel.stop(); channels.delete(key) }
  }
}
