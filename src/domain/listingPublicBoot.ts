/** The HTML and API use the same public context endpoint and URL identity. */
export function listingContextURL(pathname: string, search: string) {
  const short = pathname.match(/^\/(p|s)\/([^/]+)\/?$/)
  const legacy = pathname.match(/^\/(?:public|inventory)\/listings\/([^/]+)/)
  if (!short && !legacy) return null
  const query = new URLSearchParams(search)
  const relevant = new URLSearchParams()
  for (const key of ['inviteToken', 'sharedBy']) {
    const value = query.get(key)
    if (value) relevant.set(key, value)
  }
  const endpoint = short
    ? `/api/public/listing-links/${short[1]}/${short[2]}`
    : `/api/public/listing-context/${legacy![1]}`
  return endpoint + (relevant.size ? `?${relevant}` : '')
}
export function listingBootHTML(endpoint: string, route: string, data: unknown, now = Date.now()) {
  // Escape '<' to prevent property copy from terminating a script element.
  const json = JSON.stringify({ endpoint, route, createdAt: now, data })
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  return `<script id="listing-public-data" type="application/json">${json}</script>`
}
