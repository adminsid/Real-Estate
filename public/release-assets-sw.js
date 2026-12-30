/* Keep only immutable app bundles, so an editing tab can still open its old lazy-loaded tools. */
const previousAssets = 'workspace-previous-assets-v1'
const assetPath = /^\/assets\/[^/]+-[\w-]{6,}\.(?:js|css|woff2?)$/
const maxAssets = 250
const retentionMs = 7 * 24 * 60 * 60 * 1000
const precaches = async () => (await caches.keys()).filter((name) => name.startsWith('workbox-precache'))

async function retainPreviousAssets() {
  const archive = await caches.open(previousAssets)
  for (const request of await archive.keys()) {
    const response = await archive.match(request)
    const savedAt = Number(response?.headers.get('X-Workspace-Retained-At') || 0)
    if (Date.now() - savedAt > retentionMs) await archive.delete(request)
  }
  for (const name of await precaches()) {
    const current = await caches.open(name)
    for (const request of await current.keys()) {
      const url = new URL(request.url)
      if (url.origin !== self.location.origin || !assetPath.test(url.pathname)) continue
      if (await archive.match(request, { ignoreSearch: true })) continue
      const response = await current.match(request)
      if (!response?.ok) continue
      const headers = new Headers(response.headers)
      headers.delete('Content-Encoding')
      headers.delete('Content-Length')
      headers.delete('Vary')
      headers.set('X-Workspace-Retained-At', String(Date.now()))
      await archive.put(request, new Response(response.body, { status: response.status, headers }))
    }
  }
  const entries = await archive.keys()
  for (const request of entries.slice(0, Math.max(0, entries.length - maxAssets))) await archive.delete(request)
}
self.addEventListener('install', (event) => {
  event.waitUntil(retainPreviousAssets().catch(() => {}))
})
// This script is imported before Workbox registers its router. Keep one responder per request.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !assetPath.test(url.pathname)) return
  event.stopImmediatePropagation()
  event.respondWith((async () => {
    const archive = await caches.open(previousAssets)
    const previous = await archive.match(event.request, { ignoreSearch: true })
    if (previous) return previous
    for (const name of await precaches()) {
      const current = await caches.open(name)
      const cached = await current.match(event.request, { ignoreSearch: true })
      if (cached) return cached
    }
    return fetch(event.request)
  })())
})
