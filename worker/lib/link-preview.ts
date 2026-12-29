/**
 * SSRF-hardened Link Preview & Open Graph Preflight Inspector (ADR 030)
 *
 * Inspects shared URLs (og:title, og:description, og:image, MIME, bytes, dimensions)
 * and checks publication authority for Prime America domains before agents share links.
 */
import type { D1Database } from '@cloudflare/workers-types'
import type { LinkPreviewSnapshot } from '../../src/domain/outreach-protocols'

const MAX_HTML_BYTES = 256 * 1024
const FETCH_TIMEOUT_MS = 5000
const MAX_REDIRECTS = 3

const INTERNAL_DOMAINS = [
  'forsale.tours',
  'forrent.tours',
  'openhouse.primeamericarealestate.com',
  'primeamericany.com',
  'connect.primeamericany.com',
  'workspace.primeamericany.com',
  'app.primeamericarealestate.com',
  'primeamericarealestate.com',
]

function isPrivateIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return false
  const parts = m.slice(1).map((n) => Number(n))
  if (parts.some((n) => n < 0 || n > 255)) return true
  const [a, b] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a >= 224) return true // Multicast / reserved
  return false
}

/**
 * Strict SSRF guard: HTTPS only, standard port 443 only, no credentials, no private/local hosts or IP literals.
 */
export function isSafePublicPreviewUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1f\x7f]/.test(trimmed)) {
    return { ok: false, error: 'Enter a valid HTTPS URL.' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'Malformed URL.' }
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Link previews require HTTPS URLs.' }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs containing credentials are not permitted.' }
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'Only standard HTTPS port 443 is permitted.' }
  }

  const host = parsed.hostname.toLowerCase()
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return { ok: false, error: 'Local or internal hostnames cannot be inspected.' }
  }

  // Block all IPv6 literals and IPv4 literals (private or bare numeric) to avoid DNS/IP tricks
  if (host.startsWith('[') || host.includes(':')) {
    return { ok: false, error: 'IPv6 literal URLs are not permitted.' }
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host) || isPrivateIpv4(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return { ok: false, error: 'Direct IP addresses are not permitted.' }
  }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
    return { ok: false, error: 'Hostname must be a valid public domain.' }
  }

  return { ok: true, url: parsed }
}

export function isPrimeAmericaHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  return INTERNAL_DOMAINS.some((d) => h === d || h.endsWith('.' + d))
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n)
      return code >= 32 && code <= 126 ? String.fromCharCode(code) : ''
    })
    .trim()
}

function parseMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>()
  const metaRe = /<meta\b[^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = metaRe.exec(html)) !== null) {
    const tag = match[0]
    const attrRe = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g
    let key = ''
    let content = ''
    let attr: RegExpExecArray | null
    while ((attr = attrRe.exec(tag)) !== null) {
      const name = attr[1].toLowerCase()
      const val = attr[2] ?? attr[3] ?? attr[4] ?? ''
      if (name === 'property' || name === 'name') key = val.toLowerCase()
      if (name === 'content') content = val
    }
    if (key && content && !map.has(key)) {
      map.set(key, decodeHtmlEntities(content))
    }
  }
  return map
}

export function parseHtmlOpenGraph(html: string, baseUrl: string) {
  const headSlice = html.slice(0, MAX_HTML_BYTES)
  const meta = parseMetaTags(headSlice)

  const titleMatch = headSlice.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const htmlTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ')) : ''

  let canonicalUrl = baseUrl
  const canonMatch = headSlice.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i)
  if (canonMatch) {
    const hrefMatch = canonMatch[0].match(/href=["']([^"']+)["']/i)
    if (hrefMatch?.[1]) {
      try {
        const resolved = new URL(decodeHtmlEntities(hrefMatch[1]), baseUrl).toString()
        if (isSafePublicPreviewUrl(resolved).ok) canonicalUrl = resolved
      } catch {
        // ignore invalid canonical
      }
    }
  }

  const rawImage = meta.get('og:image:secure_url') || meta.get('og:image') || meta.get('twitter:image') || null
  let imageUrl: string | null = null
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, baseUrl).toString()
      if (isSafePublicPreviewUrl(resolved).ok) imageUrl = resolved
    } catch {
      imageUrl = null
    }
  }

  const rawVideo = meta.get('og:video:secure_url') || meta.get('og:video') || null
  let videoUrl: string | null = null
  if (rawVideo) {
    try {
      const resolved = new URL(rawVideo, baseUrl).toString()
      if (isSafePublicPreviewUrl(resolved).ok) videoUrl = resolved
    } catch {
      videoUrl = null
    }
  }

  const parseDim = (v?: string) => {
    if (!v) return null
    const n = Number(v)
    return Number.isFinite(n) && n > 0 && n <= 20000 ? Math.round(n) : null
  }

  const robots = (meta.get('robots') || '').toLowerCase()

  return {
    canonicalUrl,
    title: (meta.get('og:title') || meta.get('twitter:title') || htmlTitle || '').slice(0, 300),
    description: (meta.get('og:description') || meta.get('twitter:description') || meta.get('description') || '').slice(0, 500),
    siteName: (meta.get('og:site_name') || '').slice(0, 120),
    imageUrl,
    imageMime: meta.get('og:image:type') || null,
    imageWidth: parseDim(meta.get('og:image:width')),
    imageHeight: parseDim(meta.get('og:image:height')),
    videoUrl,
    twitterCard: meta.get('twitter:card') || null,
    robots,
  }
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return (await response.text()).slice(0, maxBytes)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const remain = maxBytes - total
      chunks.push(value.byteLength > remain ? value.subarray(0, remain) : value)
      total += value.byteLength
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // ignore
    }
  }
  const merged = new Uint8Array(Math.min(total, maxBytes))
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged)
}

async function safeFetchWithRedirects(
  startUrl: string,
  method: 'GET' | 'HEAD',
  fetchImpl: typeof fetch,
): Promise<{ response: Response; finalUrl: string }> {
  let current = startUrl
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = isSafePublicPreviewUrl(current)
    if (!check.ok) throw new Error(check.error)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
    let res: Response
    try {
      res = await fetchImpl(check.url.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'PrimeAmericaLinkInspector/1.0 (+https://workspace.primeamericany.com)',
          Accept: method === 'GET' ? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' : '*/*',
        },
      })
    } finally {
      clearTimeout(timer)
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      if (!loc) return { response: res, finalUrl: current }
      current = new URL(loc, check.url).toString()
      continue
    }
    return { response: res, finalUrl: check.url.toString() }
  }
  throw new Error('Too many redirects while inspecting link.')
}

export async function inspectLinkPreview(
  db: D1Database,
  tenantId: string,
  rawUrl: string,
  opts?: { forceRefresh?: boolean; fetchImpl?: typeof fetch },
): Promise<{ ok: true; preview: LinkPreviewSnapshot; cached: boolean } | { ok: false; error: string }> {
  const safe = isSafePublicPreviewUrl(rawUrl)
  if (!safe.ok) return { ok: false, error: safe.error }

  const normalized = safe.url.toString()
  const urlHash = await sha256Hex(`${tenantId}:${normalized}`)

  if (!opts?.forceRefresh) {
    const hit = await db
      .prepare("SELECT preview_json FROM link_preview_cache WHERE url_hash = ? AND expires_at > datetime('now')")
      .bind(urlHash)
      .first<{ preview_json: string }>()
    if (hit) {
      try {
        return { ok: true, preview: JSON.parse(hit.preview_json) as LinkPreviewSnapshot, cached: true }
      } catch {
        // cache corrupted, refetch
      }
    }
  }

  const fetchImpl = opts?.fetchImpl ?? fetch
  const internalDomain = isPrimeAmericaHost(safe.url.hostname)
  const fetchedAt = new Date().toISOString()

  let preview: LinkPreviewSnapshot
  try {
    const { response, finalUrl } = await safeFetchWithRedirects(normalized, 'GET', fetchImpl)
    const contentType = (response.headers.get('content-type') || '').toLowerCase()
    const finalHost = new URL(finalUrl).hostname
    const isFinalInternal = internalDomain || isPrimeAmericaHost(finalHost)

    let parsed = {
      canonicalUrl: finalUrl,
      title: '',
      description: '',
      siteName: finalHost,
      imageUrl: null as string | null,
      imageMime: null as string | null,
      imageWidth: null as number | null,
      imageHeight: null as number | null,
      videoUrl: null as string | null,
      twitterCard: null as string | null,
      robots: '',
    }

    if (response.ok && (contentType.includes('text/html') || contentType.includes('application/xhtml') || !contentType)) {
      const html = await readBoundedText(response, MAX_HTML_BYTES)
      parsed = parseHtmlOpenGraph(html, finalUrl)
    }

    let imageBytes: number | null = null
    let imageMime = parsed.imageMime
    if (parsed.imageUrl) {
      try {
        const imgHead = await safeFetchWithRedirects(parsed.imageUrl, 'HEAD', fetchImpl)
        if (imgHead.response.ok) {
          const cl = imgHead.response.headers.get('content-length')
          const ct = imgHead.response.headers.get('content-type')
          if (cl && /^\d+$/.test(cl)) imageBytes = Number(cl)
          if (ct) imageMime = ct.split(';')[0].trim().toLowerCase()
        }
      } catch {
        // Non-fatal: some CDNs reject HEAD
      }
    }

    let internalAuthority: LinkPreviewSnapshot['internalAuthority'] = 'external'
    if (isFinalInternal) {
      if (response.status === 410) {
        internalAuthority = 'expired'
      } else if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 404 ||
        new URL(finalUrl).pathname.startsWith('/login')
      ) {
        internalAuthority = 'unpublished'
      } else if (response.ok) {
        internalAuthority = 'verified_public'
      } else {
        internalAuthority = 'unknown'
      }
    }

    preview = {
      url: normalized,
      canonicalUrl: parsed.canonicalUrl || finalUrl,
      httpStatus: response.status,
      title: parsed.title || finalHost,
      description: parsed.description,
      siteName: parsed.siteName || finalHost,
      imageUrl: parsed.imageUrl,
      imageMime,
      imageBytes,
      imageWidth: parsed.imageWidth,
      imageHeight: parsed.imageHeight,
      videoUrl: parsed.videoUrl,
      twitterCard: parsed.twitterCard,
      internalDomain: isFinalInternal,
      internalAuthority,
      fetchedAt,
      error: response.ok ? null : `HTTP ${response.status}`,
    }
  } catch (e) {
    preview = {
      url: normalized,
      canonicalUrl: normalized,
      httpStatus: 0,
      title: safe.url.hostname,
      description: '',
      siteName: safe.url.hostname,
      imageUrl: null,
      imageMime: null,
      imageBytes: null,
      imageWidth: null,
      imageHeight: null,
      videoUrl: null,
      twitterCard: null,
      internalDomain,
      internalAuthority: internalDomain ? 'unknown' : 'external',
      fetchedAt,
      error: e instanceof Error ? e.message : 'Unable to reach URL',
    }
  }

  await db.batch([
    db.prepare("DELETE FROM link_preview_cache WHERE expires_at <= datetime('now')"),
    db
      .prepare(
        `INSERT INTO link_preview_cache (url_hash, tenant_id, canonical_url, preview_json, fetched_at, expires_at)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now', '+15 minutes'))
         ON CONFLICT(url_hash) DO UPDATE SET
           canonical_url = excluded.canonical_url,
           preview_json = excluded.preview_json,
           fetched_at = excluded.fetched_at,
           expires_at = excluded.expires_at`,
      )
      .bind(urlHash, tenantId, preview.canonicalUrl, JSON.stringify(preview)),
  ])

  return { ok: true, preview, cached: false }
}
