export type BookmarkScope = 'personal' | 'brokerage'

export type BookmarkResourceType =
  | 'portal'
  | 'listing_site'
  | 'classifieds'
  | 'press'
  | 'gov'
  | 'forms'
  | 'pdf'
  | 'ai'
  | 'tool'
  | 'other'

export type BookmarkRoleVisibility = 'all' | 'admin_broker'

export interface BookmarkCollectionMeta {
  id: string
  label: string
  shortLabel: string
  description: string
  color: string
}

export const BOOKMARK_COLLECTIONS: BookmarkCollectionMeta[] = [
  {
    id: 'mls-search',
    label: 'MLS & Property Search',
    shortLabel: 'MLS & Search',
    description: 'Regional MLS portals, matrix tools, and property lookup databases',
    color: '#10B981',
  },
  {
    id: 'marketing-syndication',
    label: 'Listing Portals & Syndication',
    shortLabel: 'Syndication',
    description: 'Consumer listing sites, syndication feeds, and real estate marketing networks',
    color: '#EC4899',
  },
  {
    id: 'hyperlocal-classifieds',
    label: 'Hyperlocal Press & Classifieds',
    shortLabel: 'Local & Classifieds',
    description: 'NYC neighborhood blogs, community papers, ethnic portals, and classifieds',
    color: '#F59E0B',
  },
  {
    id: 'rentals-portals',
    label: 'Rentals & Apartments',
    shortLabel: 'Rentals',
    description: 'NYC and national apartment, sublet, and seasonal rental marketplaces',
    color: '#0EA5E9',
  },
  {
    id: 'commercial-land-luxury',
    label: 'Commercial, Land & Luxury',
    shortLabel: 'Commercial & Land',
    description: 'Commercial investment exchanges, land marketplaces, international and specialty homes',
    color: '#8B5CF6',
  },
  {
    id: 'transactions-forms',
    label: 'Transactions, Forms & Title',
    shortLabel: 'Forms & Title',
    description: 'TransactionDesk, workflows, NYSAR/LIBOR forms, title companies, and 1031 resources',
    color: '#2563EB',
  },
  {
    id: 'gov-property-research',
    label: 'NYC / NY Gov & Research',
    shortLabel: 'Gov & Research',
    description: 'ACRIS, ZoLa, NY DOS, HCR/SONYMA, IRS, VA loans, and property data analytics',
    color: '#0D9488',
  },
  {
    id: 'legal-compliance-ce',
    label: 'Legal, Compliance & CE',
    shortLabel: 'Legal & CE',
    description: 'Legal briefings, risk reduction, advertising compliance, and continuing education',
    color: '#6366F1',
  },
  {
    id: 'ai-media-tools',
    label: 'Marketing, AI & Media Tools',
    shortLabel: 'AI & Media',
    description: 'Design studios, AI assistants, video/deck builders, social scheduling, and tours',
    color: '#DB2777',
  },
  {
    id: 'prime-america-comms',
    label: 'Prime America & Daily Comms',
    shortLabel: 'Prime America',
    description: 'Internal brokerage portals, docs, email, and daily communication channels',
    color: '#0F2040',
  },
  {
    id: 'general',
    label: 'General Bookmarks',
    shortLabel: 'General',
    description: 'Custom links and uncategorized bookmarks',
    color: '#64748B',
  },
]

export const BOOKMARK_RESOURCE_TYPES: Array<{ id: BookmarkResourceType; label: string }> = [
  { id: 'portal', label: 'Portal' },
  { id: 'listing_site', label: 'Listing Site' },
  { id: 'classifieds', label: 'Classifieds' },
  { id: 'press', label: 'Local Press' },
  { id: 'gov', label: 'Government' },
  { id: 'forms', label: 'Forms & Title' },
  { id: 'pdf', label: 'PDF / Guide' },
  { id: 'ai', label: 'AI Tool' },
  { id: 'tool', label: 'Marketing Tool' },
  { id: 'other', label: 'Other' },
]

export const VALID_BOOKMARK_TYPES = new Set<BookmarkResourceType>(
  BOOKMARK_RESOURCE_TYPES.map((t) => t.id),
)

export interface WorkspaceBookmark {
  id: string
  scope: BookmarkScope
  ownerUserId: string | null
  url: string
  canonicalUrl: string
  domain: string
  title: string
  description: string
  collection: string
  resourceType: BookmarkResourceType
  tags: string[]
  roleVisibility: BookmarkRoleVisibility
  clickCount: number
  lastClickedAt: string | null
  starred: boolean
  pinnedToDashboard: boolean
  createdAt: string
  updatedAt: string
}

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
  'gad_source',
  'aff',
  'keep_tld',
  'extras',
  'init_source',
  'share_action_id',
  'sfvrsn',
  'altid',
  'ref',
])

export interface NormalizedBookmarkUrl {
  url: string
  canonicalUrl: string
  domain: string
}

export function normalizeBookmarkUrl(raw: string): NormalizedBookmarkUrl | null {
  const trimmed = raw.trim().replace(/^<|>$/g, '')
  if (!trimmed) return null
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9.-]+\.[a-z]{2,}(\/|$|\?|#)/i.test(trimmed)
      ? `https://${trimmed}`
      : ''
  if (!withScheme) return null

  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null
  if (!parsed.hostname || !parsed.hostname.includes('.')) return null

  const domain = parsed.hostname.toLowerCase().replace(/^www\./, '')

  // Build canonical URL: lowercase host, strip www, strip tracking query params, strip trailing slash
  const canonicalParams = new URLSearchParams()
  const entries = Array.from(parsed.searchParams.entries()).sort(([a], [b]) => a.localeCompare(b))
  for (const [k, v] of entries) {
    const lk = k.toLowerCase()
    if (lk.startsWith('utm_') || TRACKING_PARAMS.has(lk)) continue
    canonicalParams.append(k, v)
  }

  let path = parsed.pathname.replace(/\/+$/, '')
  if (path === '/') path = ''

  // Keep hash only if it's an SPA route (#/ or #!/)
  const keepHash = parsed.hash && /^#[/!]/.test(parsed.hash) ? parsed.hash.replace(/\/+$/, '') : ''
  const qs = canonicalParams.toString()
  const canonicalUrl = `${domain}${path}${qs ? `?${qs}` : ''}${keepHash}`.toLowerCase()

  // Clean stored URL (upgrade http -> https only? Keep original protocol if http works, strip pure noise)
  const cleanUrl = parsed.toString()
  return { url: cleanUrl, canonicalUrl, domain }
}

export function normalizeTags(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,\n]+/)
      : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const clean = item
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-')
      .slice(0, 40)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= 20) break
  }
  return out
}

export function normalizeCollectionSlug(raw: unknown): string {
  if (typeof raw !== 'string') return 'general'
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'general'
}

export function getCollectionLabel(id: string): string {
  const found = BOOKMARK_COLLECTIONS.find((c) => c.id === id)
  if (found) return found.label
  return id
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function faviconUrlForDomain(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
}

function titleFromDomain(domain: string, url: string): string {
  const base = domain.split('.')[0] || domain
  if (/\.pdf(\?|$)/i.test(url)) {
    try {
      const seg = new URL(url).pathname.split('/').pop() || base
      return decodeURIComponent(seg)
        .replace(/\.pdf$/i, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .slice(0, 120)
    } catch {
      // fall through
    }
  }
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

interface DomainRule {
  match: RegExp
  collection: string
  resourceType: BookmarkResourceType
  tags: string[]
}

const DOMAIN_RULES: DomainRule[] = [
  {
    match: /(onekey|nystatemls|clareity|showcasemls)/i,
    collection: 'mls-search',
    resourceType: 'portal',
    tags: ['mls', 'ny'],
  },
  {
    match: /(transactiondesk|lwolf|madisontitle|titlevest|valuepenguin)/i,
    collection: 'transactions-forms',
    resourceType: 'forms',
    tags: ['transactions', 'title'],
  },
  {
    match: /(\.gov$|nyc\.gov|ny\.gov|irs\.gov|va\.gov|fastpeoplesearch|airdna|mashvisor|propwire|homepricetrends)/i,
    collection: 'gov-property-research',
    resourceType: 'gov',
    tags: ['research', 'public-records'],
  },
  {
    match: /(nysar|lirealtor|nar\.realtor|theceshop|keepmecertified|academy\.zillow|nyceacademy|brick-by-brick)/i,
    collection: 'legal-compliance-ce',
    resourceType: 'portal',
    tags: ['ny', 'compliance', 'education'],
  },
  {
    match: /(streeteasy|renthop|hotpads|apartments\.com|apartmentlist|apartmentguide|apartmentbuildings|zumper|rent\.com|rentberry|outeast)/i,
    collection: 'rentals-portals',
    resourceType: 'listing_site',
    tags: ['rentals', 'apartments'],
  },
  {
    match: /(crexi|brevitas|commercialcafe|propertyshark|yardi|land\.com|landhub|landsearch|acres\.com|jamesedition|juwai|internationalpropertynetwork|beachhouse|lakehouse|mountainhomes|golfhomes|barrierfreehome|mhauthority|mhbo|ushud|homepath)/i,
    collection: 'commercial-land-luxury',
    resourceType: 'listing_site',
    tags: ['specialty', 'syndication'],
  },
  {
    match: /(listingsproject|craigslist|facebook\.com\/marketplace|nextdoor|bazarynka|sulekha|eventbrite|patch\.com|bushwickdaily|qns\.com|qgazette|brownstoner|6sqft|brickunderground|oodle|classifiedads|rusrek|locanto|heykorean|eknazar|thaclassifieds|worldjournal|pincusco)/i,
    collection: 'hyperlocal-classifieds',
    resourceType: 'classifieds',
    tags: ['local', 'marketing', 'classifieds'],
  },
  {
    match: /(zillow|realtor\.com|homes\.com|redfin|trulia|listhub|listglobally|properstar|point2homes|fizber|forsalebyowner|houzeo|homesandland|homefinder|comehome|adwerx|backatyou|breakthroughbroker|corefact|homespotter|hommati|housejet|localhomes|newhomesource|openhauz|propertysimple|realmessenger|realmo|residential\.com|searchallproperties|waijule|propertyauction|finditpr|ag3nt\.homes|century21|realtyexecutives)/i,
    collection: 'marketing-syndication',
    resourceType: 'listing_site',
    tags: ['syndication', 'listings'],
  },
  {
    match: /(openai|chatgpt|deepseek|midjourney|runwayml|suno|gamma\.app|canva|onlysocial|placester|show\.tours|kdp\.amazon)/i,
    collection: 'ai-media-tools',
    resourceType: 'ai',
    tags: ['ai', 'marketing'],
  },
  {
    match: /(primeamerica|sakinxa|notion\.so|mail\.google|whatsapp)/i,
    collection: 'prime-america-comms',
    resourceType: 'portal',
    tags: ['internal', 'comms'],
  },
]

function mapFolderHintToCollection(hint?: string): string | null {
  if (!hint) return null
  const lower = hint.toLowerCase()
  if (/mls|matrix/.test(lower)) return 'mls-search'
  if (/syndicat|listing portal|zillow/.test(lower)) return 'marketing-syndication'
  if (/local|press|classified|community|queens|brooklyn|nyc news/.test(lower)) return 'hyperlocal-classifieds'
  if (/rent|apartment/.test(lower)) return 'rentals-portals'
  if (/commercial|land|luxury|international/.test(lower)) return 'commercial-land-luxury'
  if (/transaction|form|title|closing|1031/.test(lower)) return 'transactions-forms'
  if (/gov|acris|zola|research|tax|data/.test(lower)) return 'gov-property-research'
  if (/legal|law|compliance|ce|educat|academy|course/.test(lower)) return 'legal-compliance-ce'
  if (/ai|media|design|canva|video|social/.test(lower)) return 'ai-media-tools'
  if (/prime america|internal|email|comm|office/.test(lower)) return 'prime-america-comms'
  return null
}

export interface InferredBookmarkDraft {
  url: string
  canonicalUrl: string
  domain: string
  title: string
  description: string
  collection: string
  resourceType: BookmarkResourceType
  tags: string[]
  isDeepLink: boolean
}

export function inferBookmarkMetadata(
  rawUrl: string,
  providedTitle?: string,
  folderHint?: string,
  providedDescription?: string,
  providedTags?: string[],
): InferredBookmarkDraft | null {
  const norm = normalizeBookmarkUrl(rawUrl)
  if (!norm) return null

  const rule = DOMAIN_RULES.find((r) => r.match.test(norm.url) || r.match.test(norm.domain))
  const isPdf = /\.pdf(\?|$)/i.test(norm.url)
  const folderCollection = mapFolderHintToCollection(folderHint)
  const collection = folderCollection || rule?.collection || 'general'
  const resourceType: BookmarkResourceType = isPdf
    ? 'pdf'
    : rule?.resourceType || 'portal'

  const baseTags = new Set<string>(rule?.tags || [])
  if (isPdf) baseTags.add('pdf')
  if (/\.gov$/i.test(norm.domain)) baseTags.add('gov')
  if (/(nyc\.gov|ny\.gov|nydos|nysar|lirealtor|qns\.com|qgazette|bushwick|brownstoner|6sqft|brickunderground|streeteasy|nystatemls|onekey)/i.test(norm.url)) {
    baseTags.add('ny')
  }
  for (const t of providedTags || []) baseTags.add(t)

  const parsedPath = (() => {
    try {
      return new URL(norm.url).pathname
    } catch {
      return ''
    }
  })()
  const isDeepLink =
    /\/(homedetails|realestateandhomes-detail|property|listing|post\/listings|for_sale_and_free|ogloszenia\/drukuj|view\/d\/|condos\/|e\/|design\/|watch)/i.test(
      parsedPath,
    ) || /show\.tours\/[^/]+/i.test(norm.url)

  return {
    url: norm.url,
    canonicalUrl: norm.canonicalUrl,
    domain: norm.domain,
    title: (providedTitle || '').trim().slice(0, 180) || titleFromDomain(norm.domain, norm.url),
    description: (providedDescription || '').trim().slice(0, 400),
    collection,
    resourceType,
    tags: normalizeTags(Array.from(baseTags)),
    isDeepLink,
  }
}

export function parseChromeBookmarksHtml(html: string): InferredBookmarkDraft[] {
  const results: InferredBookmarkDraft[] = []
  const seen = new Set<string>()
  const folderStack: string[] = []

  // Tokenize <H3>...</H3>, <A HREF="...">...</A>, and </DL> in document order
  const tokenRe = /<h3[^>]*>([\s\S]*?)<\/h3>|<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|<\/dl>/gi
  let match: RegExpExecArray | null
  while ((match = tokenRe.exec(html)) !== null) {
    if (match[0].toLowerCase() === '</dl>') {
      folderStack.pop()
      continue
    }
    if (match[1] !== undefined) {
      const folderName = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, '').trim())
      folderStack.push(folderName)
      continue
    }
    if (match[2]) {
      const href = decodeHtmlEntities(match[2])
      const title = decodeHtmlEntities((match[3] || '').replace(/<[^>]+>/g, '').trim())
      const folderHint = folderStack[folderStack.length - 1]
      const draft = inferBookmarkMetadata(href, title, folderHint)
      if (!draft || seen.has(draft.canonicalUrl)) continue
      seen.add(draft.canonicalUrl)
      results.push(draft)
    }
  }
  return results
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

export function parseBulkUrlInput(rawText: string): InferredBookmarkDraft[] {
  const trimmed = rawText.trim()
  if (!trimmed) return []

  // 1. Detect Chrome / Netscape bookmarks HTML export
  if (/<dl\b/i.test(trimmed) && /<a\s+[^>]*href=/i.test(trimmed)) {
    return parseChromeBookmarksHtml(trimmed)
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const seen = new Set<string>()
  const results: InferredBookmarkDraft[] = []

  // 2. Detect CSV header (url,title,collection,tags,description)
  const firstCells = parseCsvLine(lines[0]).map((c) => c.toLowerCase())
  const urlCol = firstCells.findIndex((c) => c === 'url' || c === 'link' || c === 'website')
  if (urlCol !== -1 && lines.length > 1) {
    const titleCol = firstCells.findIndex((c) => c === 'title' || c === 'name')
    const colCol = firstCells.findIndex((c) => c === 'collection' || c === 'category' || c === 'folder')
    const tagsCol = firstCells.findIndex((c) => c === 'tags' || c === 'labels')
    const descCol = firstCells.findIndex((c) => c === 'description' || c === 'notes')

    for (let i = 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i])
      const rawUrl = cells[urlCol] || ''
      const draft = inferBookmarkMetadata(
        rawUrl,
        titleCol >= 0 ? cells[titleCol] : undefined,
        colCol >= 0 ? cells[colCol] : undefined,
        descCol >= 0 ? cells[descCol] : undefined,
        tagsCol >= 0 ? normalizeTags(cells[tagsCol]) : undefined,
      )
      if (!draft || seen.has(draft.canonicalUrl)) continue
      if (colCol >= 0 && cells[colCol]) {
        const explicitSlug = normalizeCollectionSlug(cells[colCol])
        if (BOOKMARK_COLLECTIONS.some((c) => c.id === explicitSlug)) {
          draft.collection = explicitSlug
        }
      }
      seen.add(draft.canonicalUrl)
      results.push(draft)
    }
    return results
  }

  // 3. Raw pasted list of URLs (extracts every http(s)://... or bare domain per line)
  const urlRegex = /https?:\/\/[^\s"'<>]+/gi
  for (const line of lines) {
    const matches = line.match(urlRegex)
    if (matches && matches.length > 0) {
      for (const m of matches) {
        const cleaned = m.replace(/[),.;]+$/, '')
        const draft = inferBookmarkMetadata(cleaned)
        if (!draft || seen.has(draft.canonicalUrl)) continue
        seen.add(draft.canonicalUrl)
        results.push(draft)
      }
    } else if (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(line)) {
      const draft = inferBookmarkMetadata(line)
      if (!draft || seen.has(draft.canonicalUrl)) continue
      seen.add(draft.canonicalUrl)
      results.push(draft)
    }
  }

  return results
}
