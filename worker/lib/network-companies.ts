import {
  companyLogoUrl,
  companySlug,
  extractBusinessDomain,
  normalizeCompanyName,
  safeExternalUrl,
} from '../../src/domain/network-companies'

export interface StoredNetworkCompany {
  id: string
  tenant_id: string
  slug: string
  name: string
  normalized_name: string
  domain?: string | null
  website?: string | null
  description?: string | null
  industry?: string | null
  phone?: string | null
  address?: string | null
  headquarters?: string | null
  logo_url?: string | null
  notes?: string | null
  is_preferred?: number | boolean
  enrichment_source?: string | null
  enrichment_status?: string | null
  enriched_at?: string | null
  manual_fields_json?: string | null
  created_by?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export interface NetworkConnectionRow {
  id: string
  name: string
  title?: string | null
  company?: string | null
  email?: string | null
  phone?: string | null
  telephone?: string | null
  website?: string | null
  address?: string | null
  type?: string | null
  picture_url?: string | null
  experience_rating?: number | null
  total_referrals?: number | null
  successful_referrals?: number | null
  is_private?: number | boolean
  created_by?: string | null
  owner_name?: string | null
  in_my_network?: number | boolean
}

export interface NetworkCompanySummary {
  slug: string
  name: string
  domain: string | null
  website: string | null
  logo_url: string | null
  description: string | null
  industry: string | null
  phone: string | null
  address: string | null
  headquarters: string | null
  notes: string | null
  is_preferred: boolean
  enrichment_source: string | null
  enrichment_status: string | null
  enriched_at: string | null
  manual_fields: string[]
  people_count: number
  shared_people_count: number
  avg_rating: number
  total_referrals: number
  successful_referrals: number
  types: string[]
}

const BUSINESS_SUMMARY_HINTS =
  /\b(company|corporation|inc\.?|llc|llp|bank|lending|mortgage|real estate|brokerage|title|insurance|law firm|attorney|inspection|contractor|financial|credit union|services|group|agency|firm|advisory|management)\b/i

export function parseManualFields(raw?: string | null): string[] {
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function isSafePublicHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!host || !host.includes('.')) return false
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return false
  }
  // Reject IPv4 or IPv6 literals to prevent private-network SSRF
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.startsWith('[')) {
    return false
  }
  return /^[a-z0-9.-]+$/.test(host)
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code)
      return Number.isFinite(n) && n >= 32 && n <= 126 ? String.fromCharCode(n) : ' '
    })
    .replace(/\s+/g, ' ')
    .trim()
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const patterns = [
    new RegExp(`<meta[^>]+${attrName}=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${escaped}["']`, 'i'),
  ]
  for (const regex of patterns) {
    const match = html.match(regex)
    if (match?.[1]) {
      const cleaned = decodeHtmlEntities(match[1])
      if (cleaned.length >= 12) return cleaned.slice(0, 420)
    }
  }
  return null
}

export function parseWebsiteMetadata(html: string): { title: string | null; description: string | null } {
  const ogDesc = extractMetaContent(html, 'property', 'og:description')
  const metaDesc = extractMetaContent(html, 'name', 'description')
  const twitterDesc = extractMetaContent(html, 'name', 'twitter:description')
  const ogTitle = extractMetaContent(html, 'property', 'og:site_name') || extractMetaContent(html, 'property', 'og:title')
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  const title = ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]).slice(0, 160) : null)
  return {
    title,
    description: ogDesc || metaDesc || twitterDesc || null,
  }
}

export interface CompanyEnrichmentResult {
  website: string | null
  domain: string | null
  description: string | null
  logo_url: string | null
  source: string
}

async function readBoundedText(response: Response, maxBytes = 65_536): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return (await response.text()).slice(0, maxBytes)
  const chunks: Uint8Array[] = []
  let received = 0
  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read()
      if (done || !value) break
      chunks.push(value)
      received += value.byteLength
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const merged = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

export async function enrichCompanyFromOpenWeb(
  input: { name: string; domain?: string | null; website?: string | null },
  fetchImpl: typeof fetch = fetch,
): Promise<CompanyEnrichmentResult> {
  const sources: string[] = []
  const resolvedDomain = extractBusinessDomain(input.website, null) || (input.domain ? input.domain.toLowerCase().trim() : null)
  let website = safeExternalUrl(input.website) || (resolvedDomain ? `https://${resolvedDomain}` : null)
  let description: string | null = null
  const logo_url = companyLogoUrl(resolvedDomain, null)

  // 1. Open website metadata (if a safe public domain is available)
  if (resolvedDomain && isSafePublicHostname(resolvedDomain)) {
    const targetUrl = website || `https://${resolvedDomain}`
    try {
      const res = await fetchImpl(targetUrl, {
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'User-Agent': 'PrimeAmericaWorkspace/1.0 (+https://workspace.primeamericany.com)',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
      })
      const finalHost = (() => {
        try {
          return new URL(res.url || targetUrl).hostname
        } catch {
          return resolvedDomain
        }
      })()
      const contentType = res.headers.get('content-type') || ''
      if (res.ok && isSafePublicHostname(finalHost) && contentType.toLowerCase().includes('text/html')) {
        const html = await readBoundedText(res)
        const meta = parseWebsiteMetadata(html)
        if (meta.description) {
          description = meta.description
          sources.push('website')
        }
        if (res.url && safeExternalUrl(res.url)) {
          website = safeExternalUrl(res.url)
        }
      }
    } catch {
      // Non-fatal: many sites block bots or timeout.
    }
  }

  // 2. Wikipedia public REST summary (great for major banks, lenders, title insurers, brokerages)
  if (!description && input.name.trim().length >= 3) {
    try {
      const wikiRes = await fetchImpl(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(input.name.trim())}`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'PrimeAmericaWorkspace/1.0 (+https://workspace.primeamericany.com)',
          },
          signal: AbortSignal.timeout(4000),
        },
      )
      if (wikiRes.ok) {
        const wiki: any = await wikiRes.json()
        const extract = typeof wiki?.extract === 'string' ? wiki.extract.trim() : ''
        const desc = typeof wiki?.description === 'string' ? wiki.description.trim() : ''
        if (wiki?.type !== 'disambiguation' && extract && BUSINESS_SUMMARY_HINTS.test(`${desc} ${extract}`)) {
          description = extract.slice(0, 480)
          sources.push('wikipedia')
        }
      }
    } catch {
      // Non-fatal.
    }
  }

  return {
    website,
    domain: resolvedDomain,
    description,
    logo_url,
    source: sources.length > 0 ? sources.join('+') : 'directory',
  }
}

export function mergeEnrichmentWithManualFields(
  existing: Partial<StoredNetworkCompany>,
  enriched: CompanyEnrichmentResult,
): {
  website: string | null
  domain: string | null
  description: string | null
  logo_url: string | null
  enrichment_source: string
  enrichment_status: string
} {
  const manual = new Set(parseManualFields(existing.manual_fields_json))
  const pick = (field: string, currentVal: string | null | undefined, nextVal: string | null) => {
    if (manual.has(field) && currentVal) return currentVal
    return nextVal || currentVal || null
  }
  const hasEnrichedContent = Boolean(enriched.description || enriched.logo_url || enriched.website)
  return {
    website: pick('website', existing.website, enriched.website),
    domain: pick('domain', existing.domain, enriched.domain),
    description: pick('description', existing.description, enriched.description),
    logo_url: pick('logo_url', existing.logo_url, enriched.logo_url),
    enrichment_source: enriched.source,
    enrichment_status: hasEnrichedContent ? 'enriched' : 'no_public_data',
  }
}

export function buildCompanySummaries(
  connections: NetworkConnectionRow[],
  storedCompanies: StoredNetworkCompany[],
): NetworkCompanySummary[] {
  const storedBySlug = new Map<string, StoredNetworkCompany>()
  for (const company of storedCompanies) {
    storedBySlug.set(company.slug, company)
  }

  const grouped = new Map<string, NetworkConnectionRow[]>()
  for (const conn of connections) {
    const slug = companySlug(conn.company)
    if (!slug) continue
    const list = grouped.get(slug) || []
    list.push(conn)
    grouped.set(slug, list)
  }

  const allSlugs = new Set<string>([...grouped.keys()])
  // Include stored companies only if at least one visible connection belongs to them
  // OR they were explicitly created/curated (manual_fields_json non-empty or is_preferred).
  for (const stored of storedCompanies) {
    if (grouped.has(stored.slug) || stored.is_preferred || parseManualFields(stored.manual_fields_json).length > 0) {
      allSlugs.add(stored.slug)
    }
  }

  const summaries: NetworkCompanySummary[] = []
  for (const slug of allSlugs) {
    const people = grouped.get(slug) || []
    const stored = storedBySlug.get(slug)
    const displayName = stored?.name || people.find((p) => p.company?.trim())?.company?.trim() || slug

    let inferredDomain: string | null = stored?.domain || null
    let inferredWebsite: string | null = safeExternalUrl(stored?.website)
    let inferredAddress: string | null = stored?.address || null
    let inferredPhone: string | null = stored?.phone || null

    const typeCounts = new Map<string, number>()
    const ratings: number[] = []
    let totalReferrals = 0
    let successfulReferrals = 0
    let sharedPeopleCount = 0

    for (const p of people) {
      if (!inferredDomain) {
        inferredDomain = extractBusinessDomain(p.website, p.email)
      }
      if (!inferredWebsite) {
        inferredWebsite = safeExternalUrl(p.website)
      }
      if (!inferredAddress && p.address?.trim()) {
        inferredAddress = p.address.trim()
      }
      if (!inferredPhone && (p.telephone?.trim() || p.phone?.trim())) {
        inferredPhone = (p.telephone || p.phone || '').trim()
      }
      if (p.type) {
        typeCounts.set(p.type, (typeCounts.get(p.type) || 0) + 1)
      }
      const rating = Number(p.experience_rating || 0)
      if (rating > 0) ratings.push(rating)
      totalReferrals += Number(p.total_referrals || 0)
      successfulReferrals += Number(p.successful_referrals || 0)
      if (!p.is_private) sharedPeopleCount += 1
    }

    const sortedTypes = Array.from(typeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([type]) => type)

    const avgRating =
      ratings.length > 0
        ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
        : 0

    const finalDomain = inferredDomain || extractBusinessDomain(inferredWebsite, null)
    const finalWebsite = inferredWebsite || (finalDomain ? `https://${finalDomain}` : null)

    summaries.push({
      slug,
      name: displayName,
      domain: finalDomain,
      website: finalWebsite,
      logo_url: companyLogoUrl(finalDomain, stored?.logo_url),
      description: stored?.description || null,
      industry: stored?.industry || sortedTypes[0] || null,
      phone: inferredPhone,
      address: inferredAddress,
      headquarters: stored?.headquarters || null,
      notes: stored?.notes || null,
      is_preferred: Boolean(stored?.is_preferred),
      enrichment_source: stored?.enrichment_source || null,
      enrichment_status: stored?.enrichment_status || null,
      enriched_at: stored?.enriched_at || null,
      manual_fields: parseManualFields(stored?.manual_fields_json),
      people_count: people.length,
      shared_people_count: sharedPeopleCount,
      avg_rating: avgRating,
      total_referrals: totalReferrals,
      successful_referrals: successfulReferrals,
      types: sortedTypes,
    })
  }

  return summaries.sort((a, b) => {
    if (a.is_preferred !== b.is_preferred) return a.is_preferred ? -1 : 1
    if (b.people_count !== a.people_count) return b.people_count - a.people_count
    return a.name.localeCompare(b.name)
  })
}
