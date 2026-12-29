/**
 * Workspace Action Protocol (WAP v1) & Channel Binding Registry
 * Pure domain module shared between React frontend and Cloudflare Worker backend.
 *
 * Enforces ADR 030:
 * - Zero client PII in external AI / creative / advertising protocols (`forbid_client_pii`).
 * - Strict URL scheme and host allowlists.
 * - Single-recipient isolation for device handoff channels (`sms`, `whatsapp`, `email`, `call`).
 */
import { cleanSingleEmail, cleanSinglePhone } from './contact-links'

export type ProtocolScope = 'brokerage' | 'personal'
export type ProtocolCategory = 'channel' | 'ai_assist' | 'creative' | 'advertising' | 'transaction' | 'research'
export type ProtocolMode = 'uri_template' | 'clipboard_open' | 'native_share' | 'server_binding'
export type ChannelKey = 'call' | 'sms' | 'whatsapp' | 'email' | 'social' | 'ads' | 'mail' | 'connect_feed'
export type RunChannel = 'sms' | 'whatsapp' | 'email' | 'call' | 'mail'
export type PiiPolicy = 'forbid_client_pii' | 'recipient_only'
export type ProtocolRoleVisibility = 'all' | 'admin_broker'
export type CampaignType =
  | 'outreach'
  | 'listing_promo'
  | 'open_house'
  | 'market_report'
  | 'social'
  | 'paid_ad'
  | 'direct_mail'
  | 'recruiting'
  | 'other'
export type CampaignSubjectType = 'standalone' | 'listing' | 'open_house' | 'tour' | 'brand_asset' | 'deal'

export interface ProtocolSpec {
  version: 1
  mode: ProtocolMode
  category: ProtocolCategory
  channelKey?: ChannelKey | null
  requiresContext?: string[]
  piiPolicy: PiiPolicy
  urlTemplate?: string | null
  clipboardTemplate?: string | null
  promptTemplate?: string | null
  allowedSchemes: string[]
  allowedHosts: string[]
  iosSmsSeparator?: '&' | '?'
  androidSmsSeparator?: '?' | '&'
}

export interface ActionProtocol {
  id: string
  tenantId: string
  scope: ProtocolScope
  ownerUserId: string | null
  slug: string
  name: string
  description: string
  category: ProtocolCategory
  mode: ProtocolMode
  channelKey: ChannelKey | null
  piiPolicy: PiiPolicy
  spec: ProtocolSpec
  roleVisibility: ProtocolRoleVisibility
  isDefault: boolean
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface ProtocolPreferences {
  preferredLlmSlug: string
  defaultPaceCap: number
  defaultCooldownDays: number
}

export interface LinkPreviewSnapshot {
  url: string
  canonicalUrl: string
  httpStatus: number
  title: string
  description: string
  siteName: string
  imageUrl: string | null
  imageMime: string | null
  imageBytes: number | null
  imageWidth: number | null
  imageHeight: number | null
  videoUrl: string | null
  twitterCard: string | null
  internalDomain: boolean
  internalAuthority: 'verified_public' | 'unpublished' | 'expired' | 'external' | 'unknown'
  fetchedAt: string
  error?: string | null
}

export interface CampaignMediaAsset {
  id: string
  name: string
  kind: 'image' | 'video' | 'pdf' | 'canva_link' | 'other'
  mime: string
  bytes: number | null
  width?: number | null
  height?: number | null
  durationSec?: number | null
  url: string
  r2Key?: string | null
  canvaLink?: string | null
  posterUrl?: string | null
  publicToken?: string | null
  publicShareUrl?: string | null
}

export interface DestinationVersion {
  subject?: string
  preheader?: string
  body?: string
  linkUrl?: string
  attachmentMode?: 'inline' | 'document' | 'hosted_link'
  placement?: 'feed_1_1' | 'portrait_4_5' | 'story_9_16' | 'landscape_16_9'
}

export interface CampaignCompliance {
  brokerageNameIncluded?: boolean
  fairHousingChecked?: boolean
  optOutFooterChecked?: boolean
  authorityVerified?: boolean
  licensedTitleChecked?: boolean
}

export interface CampaignSubjectFields {
  address?: string
  price?: string
  beds?: string
  baths?: string
  neighborhood?: string
  eventDate?: string
  eventTime?: string
  reportArea?: string
  reportPeriod?: string
  targetRole?: string
  ctaLabel?: string
}

export interface CampaignPack {
  id: string
  tenantId: string
  ownerUserId: string
  visibility: 'personal' | 'brokerage'
  title: string
  campaignType: CampaignType
  subjectType: CampaignSubjectType
  subjectId: string | null
  subjectLabel: string
  subjectFields: CampaignSubjectFields
  status: 'draft' | 'ready' | 'archived'
  masterSubject: string
  masterBody: string
  variants: string[]
  primaryLinkUrl: string | null
  utmCampaign: string | null
  linkPreview: LinkPreviewSnapshot | null
  mediaAssets: CampaignMediaAsset[]
  destinationVersions: Record<string, DestinationVersion>
  compliance: CampaignCompliance
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface OutreachRun {
  id: string
  tenantId: string
  campaignId: string
  campaignTitle?: string
  ownerUserId: string
  sourceBook: 'business' | 'prospect' | 'private' | 'crm_list'
  sourceRef: string | null
  channel: RunChannel
  executionMode: 'handoff' | 'transport'
  cooldownDays: number
  dailyPaceCap: number
  status: 'active' | 'paused' | 'completed' | 'cancelled'
  totalCount: number
  eligibleCount: number
  excludedCount: number
  launchedCount: number
  sentCount: number
  skippedCount: number
  optedOutCount: number
  todaySentCount?: number
  startedAt: string
  completedAt: string | null
  updatedAt: string
}

export interface ProtocolContext {
  person?: {
    id?: string
    name?: string | null
    firstName?: string | null
    lastName?: string | null
    phone?: string | null
    email?: string | null
    address?: string | null
    organization?: string | null
    notes?: string | null
    restricted?: readonly string[]
  }
  listing?: {
    id?: string
    address?: string | null
    price?: string | null
    beds?: string | number | null
    baths?: string | number | null
    neighborhood?: string | null
    url?: string | null
  }
  event?: {
    date?: string | null
    time?: string | null
  }
  market?: {
    area?: string | null
    period?: string | null
  }
  recruiting?: {
    role?: string | null
  }
  agent?: {
    name?: string | null
    phone?: string | null
    email?: string | null
    title?: string | null
  }
  tenant?: {
    name?: string | null
  }
  asset?: {
    canvaLink?: string | null
    url?: string | null
    title?: string | null
  }
  campaign?: {
    title?: string | null
    subject?: string | null
    message?: string | null
    link?: string | null
    prompt?: string | null
  }
}

export interface ResolvedProtocolAction {
  ok: boolean
  mode: ProtocolMode
  url: string
  clipboardText: string
  sharePayload: { title?: string; text: string; url?: string } | null
  piiRedacted: boolean
  error?: string
}

export const PROTOCOL_SEED_VERSION = 1

export const VALID_PROTOCOL_CATEGORIES = new Set<ProtocolCategory>([
  'channel',
  'ai_assist',
  'creative',
  'advertising',
  'transaction',
  'research',
])

export const VALID_PROTOCOL_MODES = new Set<ProtocolMode>([
  'uri_template',
  'clipboard_open',
  'native_share',
  'server_binding',
])

export const VALID_RUN_CHANNELS = new Set<RunChannel>(['sms', 'whatsapp', 'email', 'call', 'mail'])

const CLIENT_PII_FORBIDDEN_CATEGORIES = new Set<ProtocolCategory>([
  'ai_assist',
  'creative',
  'advertising',
  'research',
])

const SAFE_EXTERNAL_SCHEMES = new Set(['https'])
const SAFE_CHANNEL_SCHEMES = new Set(['https', 'sms', 'tel', 'mailto', 'shortcuts'])

export interface SeedProtocolInput {
  slug: string
  name: string
  description: string
  category: ProtocolCategory
  mode: ProtocolMode
  channelKey: ChannelKey | null
  piiPolicy: PiiPolicy
  roleVisibility: ProtocolRoleVisibility
  isDefault?: boolean
  spec: ProtocolSpec
}

export const BROKERAGE_SEED_PROTOCOLS: SeedProtocolInput[] = [
  {
    slug: 'channel_sms',
    name: 'SMS / iMessage Handoff',
    description: 'Opens native Messages on iPhone, Mac, or Android pre-filled for one recipient.',
    category: 'channel',
    mode: 'uri_template',
    channelKey: 'sms',
    piiPolicy: 'recipient_only',
    roleVisibility: 'all',
    isDefault: true,
    spec: {
      version: 1,
      mode: 'uri_template',
      category: 'channel',
      channelKey: 'sms',
      requiresContext: ['person.phone'],
      piiPolicy: 'recipient_only',
      urlTemplate: 'sms:{{person.phone_e164}}{{sms_sep}}body={{campaign.message|urlencode}}',
      allowedSchemes: ['sms'],
      allowedHosts: [],
      iosSmsSeparator: '&',
      androidSmsSeparator: '?',
    },
  },
  {
    slug: 'channel_whatsapp',
    name: 'WhatsApp Handoff',
    description: 'Opens official wa.me universal link pre-filled for one recipient.',
    category: 'channel',
    mode: 'uri_template',
    channelKey: 'whatsapp',
    piiPolicy: 'recipient_only',
    roleVisibility: 'all',
    isDefault: true,
    spec: {
      version: 1,
      mode: 'uri_template',
      category: 'channel',
      channelKey: 'whatsapp',
      requiresContext: ['person.phone'],
      piiPolicy: 'recipient_only',
      urlTemplate: 'https://wa.me/{{person.phone_digits}}?text={{campaign.message|urlencode}}',
      allowedSchemes: ['https'],
      allowedHosts: ['wa.me'],
    },
  },
  {
    slug: 'channel_email',
    name: 'Email App Handoff',
    description: 'Opens the default mail app pre-filled with subject and body for one recipient.',
    category: 'channel',
    mode: 'uri_template',
    channelKey: 'email',
    piiPolicy: 'recipient_only',
    roleVisibility: 'all',
    isDefault: true,
    spec: {
      version: 1,
      mode: 'uri_template',
      category: 'channel',
      channelKey: 'email',
      requiresContext: ['person.email'],
      piiPolicy: 'recipient_only',
      urlTemplate: 'mailto:{{person.email_encoded}}?subject={{campaign.subject|urlencode}}&body={{campaign.message|urlencode}}',
      allowedSchemes: ['mailto'],
      allowedHosts: [],
    },
  },
  {
    slug: 'channel_native_share',
    name: 'Mobile Share Sheet (Media + Text)',
    description: 'Uses the device Share Sheet to pass campaign text, link, and flyer together into Messages or WhatsApp.',
    category: 'channel',
    mode: 'native_share',
    channelKey: 'sms',
    piiPolicy: 'recipient_only',
    roleVisibility: 'all',
    spec: {
      version: 1,
      mode: 'native_share',
      category: 'channel',
      channelKey: 'sms',
      piiPolicy: 'recipient_only',
      clipboardTemplate: '{{campaign.message}}',
      allowedSchemes: ['https', 'shortcuts'],
      allowedHosts: [],
    },
  },
  {
    slug: 'llm_chatgpt',
    name: 'Draft in ChatGPT (Free Browser)',
    description: 'Opens chatgpt.com pre-filled with a PII-safe listing/campaign prompt so you can paste back variations.',
    category: 'ai_assist',
    mode: 'uri_template',
    channelKey: null,
    piiPolicy: 'forbid_client_pii',
    roleVisibility: 'all',
    isDefault: true,
    spec: {
      version: 1,
      mode: 'uri_template',
      category: 'ai_assist',
      piiPolicy: 'forbid_client_pii',
      urlTemplate: 'https://chatgpt.com/?q={{campaign.prompt|urlencode}}',
      promptTemplate:
        'Write 3 concise, natural real-estate outreach variations from {{agent.name}} at {{tenant.name}} about {{campaign.title}} {{listing.address}} {{listing.price}}. Keep each under 280 characters, avoid emojis/smart quotes, and keep the literal merge token {{first_name}} intact. Link: {{campaign.link}}',
      allowedSchemes: ['https'],
      allowedHosts: ['chatgpt.com', 'chat.openai.com'],
    },
  },
  {
    slug: 'llm_claude',
    name: 'Draft in Claude (Free Browser)',
    description: 'Opens claude.ai pre-filled with a PII-safe real estate campaign prompt.',
    category: 'ai_assist',
    mode: 'uri_template',
    channelKey: null,
    piiPolicy: 'forbid_client_pii',
    roleVisibility: 'all',
    spec: {
      version: 1,
      mode: 'uri_template',
      category: 'ai_assist',
      piiPolicy: 'forbid_client_pii',
      urlTemplate: 'https://claude.ai/new?q={{campaign.prompt|urlencode}}',
      promptTemplate:
        'Write 3 conversational real-estate message variations from {{agent.name}} at {{tenant.name}} for "{{campaign.title}}" ({{listing.address}} {{listing.price}}). Keep the literal token {{first_name}} so our CRM merges names locally. Link: {{campaign.link}}',
      allowedSchemes: ['https'],
      allowedHosts: ['claude.ai'],
    },
  },
  {
    slug: 'llm_gemini',
    name: 'Draft in Gemini (Copy + Open)',
    description: 'Copies a PII-safe prompt to clipboard and opens gemini.google.com.',
    category: 'ai_assist',
    mode: 'clipboard_open',
    channelKey: null,
    piiPolicy: 'forbid_client_pii',
    roleVisibility: 'all',
    spec: {
      version: 1,
      mode: 'clipboard_open',
      category: 'ai_assist',
      piiPolicy: 'forbid_client_pii',
      urlTemplate: 'https://gemini.google.com/app',
      clipboardTemplate:
        'Write 3 natural real-estate outreach variations from {{agent.name}} at {{tenant.name}} for "{{campaign.title}}" ({{listing.address}} {{listing.price}}). Preserve literal token {{first_name}} and link {{campaign.link}}.',
      allowedSchemes: ['https'],
      allowedHosts: ['gemini.google.com'],
    },
  },
  {
    slug: 'creative_canva',
    name: 'Design Flyer in Canva',
    description: 'Copies bound listing/campaign facts and opens Canva (or attached Brand Hub Canva template).',
    category: 'creative',
    mode: 'clipboard_open',
    channelKey: 'social',
    piiPolicy: 'forbid_client_pii',
    roleVisibility: 'all',
    isDefault: true,
    spec: {
      version: 1,
      mode: 'clipboard_open',
      category: 'creative',
      channelKey: 'social',
      piiPolicy: 'forbid_client_pii',
      urlTemplate: '{{asset.canva_or_default}}',
      clipboardTemplate:
        '{{campaign.title}}\n{{listing.address}} {{listing.price}}\n{{campaign.message}}\n{{agent.name}} · {{tenant.name}} · {{agent.phone}}\n{{campaign.link}}',
      allowedSchemes: ['https'],
      allowedHosts: ['www.canva.com', 'canva.com'],
    },
  },
  {
    slug: 'ads_meta_manager',
    name: 'Prepare Meta Ad (Copy + Open)',
    description: 'Copies primary text, headline, and UTM landing URL, then opens Meta Ads Manager.',
    category: 'advertising',
    mode: 'clipboard_open',
    channelKey: 'ads',
    piiPolicy: 'forbid_client_pii',
    roleVisibility: 'all',
    spec: {
      version: 1,
      mode: 'clipboard_open',
      category: 'advertising',
      channelKey: 'ads',
      piiPolicy: 'forbid_client_pii',
      urlTemplate: 'https://adsmanager.facebook.com/adsmanager/manage/campaigns',
      clipboardTemplate:
        'Headline: {{campaign.subject}}\nPrimary Text:\n{{campaign.message}}\nDestination URL: {{campaign.link}}',
      allowedSchemes: ['https'],
      allowedHosts: ['adsmanager.facebook.com', 'business.facebook.com'],
    },
  },
  {
    slug: 'ads_google_manager',
    name: 'Prepare Google Ad (Copy + Open)',
    description: 'Copies ad headlines, description, and UTM landing URL, then opens Google Ads.',
    category: 'advertising',
    mode: 'clipboard_open',
    channelKey: 'ads',
    piiPolicy: 'forbid_client_pii',
    roleVisibility: 'all',
    spec: {
      version: 1,
      mode: 'clipboard_open',
      category: 'advertising',
      channelKey: 'ads',
      piiPolicy: 'forbid_client_pii',
      urlTemplate: 'https://ads.google.com/',
      clipboardTemplate:
        'Campaign: {{campaign.title}}\nHeadline: {{campaign.subject}}\nDescription: {{campaign.message}}\nFinal URL: {{campaign.link}}',
      allowedSchemes: ['https'],
      allowedHosts: ['ads.google.com'],
    },
  },
]

export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

export function isSafeHostPattern(host: string): boolean {
  const h = host.trim().toLowerCase()
  if (!h || h.length > 253) return false
  if (h.includes('*') || h.includes('/') || h.includes(':') || h.includes('@') || h.includes(' ')) return false
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false
  // Reject bare IPv4 literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)
}

export function hostMatchesAllowlist(hostname: string, allowedHosts: string[]): boolean {
  const clean = hostname.trim().toLowerCase()
  if (!clean) return false
  return allowedHosts.some((allowed) => {
    const a = allowed.trim().toLowerCase()
    return clean === a || clean.endsWith('.' + a)
  })
}

export function validateProtocolSpec(
  spec: Partial<ProtocolSpec>,
  category: ProtocolCategory,
  mode: ProtocolMode,
  piiPolicy: PiiPolicy,
): { ok: true; spec: ProtocolSpec } | { ok: false; error: string } {
  if (!VALID_PROTOCOL_CATEGORIES.has(category)) return { ok: false, error: 'Invalid protocol category.' }
  if (!VALID_PROTOCOL_MODES.has(mode)) return { ok: false, error: 'Invalid protocol mode.' }

  if (CLIENT_PII_FORBIDDEN_CATEGORIES.has(category) && piiPolicy !== 'forbid_client_pii') {
    return {
      ok: false,
      error: `Category "${category}" must enforce forbid_client_pii so client data never leaves Workspace.`,
    }
  }

  const allowedSchemeSet = category === 'channel' || mode === 'native_share' ? SAFE_CHANNEL_SCHEMES : SAFE_EXTERNAL_SCHEMES
  const schemes = Array.isArray(spec.allowedSchemes) && spec.allowedSchemes.length
    ? spec.allowedSchemes.map((s) => String(s).trim().toLowerCase())
    : ['https']
  for (const s of schemes) {
    if (!allowedSchemeSet.has(s)) {
      return { ok: false, error: `Disallowed URL scheme "${s}" for category "${category}".` }
    }
  }

  const hosts = Array.isArray(spec.allowedHosts)
    ? [...new Set(spec.allowedHosts.map((h) => String(h).trim().toLowerCase()).filter(Boolean))]
    : []
  for (const h of hosts) {
    if (!isSafeHostPattern(h)) return { ok: false, error: `Invalid allowed host "${h}".` }
  }

  const urlTemplate = typeof spec.urlTemplate === 'string' ? spec.urlTemplate.trim() : null
  if (urlTemplate) {
    if (urlTemplate.length > 2000 || /[\x00-\x1f\x7f]/.test(urlTemplate)) {
      return { ok: false, error: 'URL template is invalid or oversized.' }
    }
    const lower = urlTemplate.toLowerCase()
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:') || lower.startsWith('file:')) {
      return { ok: false, error: 'Executable URL schemes are prohibited.' }
    }
    if (schemes.includes('https') && !hosts.length && (lower.startsWith('https://') || urlTemplate.includes('{{asset.'))) {
      return { ok: false, error: 'HTTPS protocols must declare at least one allowed host.' }
    }
  } else if (mode === 'uri_template' || mode === 'clipboard_open') {
    return { ok: false, error: `Mode "${mode}" requires a URL template.` }
  }

  const clipboardTemplate = typeof spec.clipboardTemplate === 'string' ? spec.clipboardTemplate.slice(0, 8000) : null
  const promptTemplate = typeof spec.promptTemplate === 'string' ? spec.promptTemplate.slice(0, 8000) : null

  return {
    ok: true,
    spec: {
      version: 1,
      mode,
      category,
      channelKey: spec.channelKey ?? null,
      requiresContext: Array.isArray(spec.requiresContext)
        ? spec.requiresContext.map((x) => String(x).trim()).filter(Boolean).slice(0, 12)
        : [],
      piiPolicy,
      urlTemplate,
      clipboardTemplate,
      promptTemplate,
      allowedSchemes: schemes,
      allowedHosts: hosts,
      iosSmsSeparator: spec.iosSmsSeparator === '?' ? '?' : '&',
      androidSmsSeparator: spec.androidSmsSeparator === '&' ? '&' : '?',
    },
  }
}

export function normalizePhoneForWhatsApp(raw?: string | null): string {
  const cleaned = cleanSinglePhone(raw)
  if (!cleaned) return ''
  const digits = cleaned.replace(/\D/g, '')
  if (digits.length === 10) return '1' + digits // Default US 10-digit local numbers to +1 for wa.me
  if (digits.length >= 11 && digits.length <= 15) return digits
  return ''
}

export function appendUtmParams(
  rawUrl: string,
  params: { source?: string; medium?: string; campaign?: string },
): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return trimmed
    if (params.source) parsed.searchParams.set('utm_source', params.source)
    if (params.medium) parsed.searchParams.set('utm_medium', params.medium)
    if (params.campaign) parsed.searchParams.set('utm_campaign', params.campaign)
    return parsed.toString()
  } catch {
    return trimmed
  }
}

function splitName(person?: ProtocolContext['person']): { first: string; last: string; full: string } {
  const explicitFirst = person?.firstName?.trim() || ''
  const explicitLast = person?.lastName?.trim() || ''
  if (explicitFirst || explicitLast) {
    return {
      first: explicitFirst,
      last: explicitLast,
      full: [explicitFirst, explicitLast].filter(Boolean).join(' '),
    }
  }
  const full = person?.name?.trim() || ''
  if (!full) return { first: '', last: '', full: '' }
  const parts = full.split(/\s+/)
  return { first: parts[0] || '', last: parts.slice(1).join(' '), full }
}

/**
 * Interpolates `{{key}}` and `{{key|urlencode}}` tokens.
 * When `piiPolicy === 'forbid_client_pii'`, personal contact fields are NEVER interpolated
 * and safe template placeholders like `{{first_name}}` are preserved literally.
 */
export function interpolateTemplate(
  template: string,
  context: ProtocolContext,
  piiPolicy: PiiPolicy,
  platform: 'ios' | 'android' | 'desktop' = 'ios',
): { text: string; piiRedacted: boolean } {
  let piiRedacted = false
  const names = splitName(context.person)
  const phoneE164 = cleanSinglePhone(context.person?.phone)
  const phoneDigits = normalizePhoneForWhatsApp(context.person?.phone)
  const emailClean = cleanSingleEmail(context.person?.email)

  const rawCanva = context.asset?.canvaLink?.trim() || ''
  let safeCanva = 'https://www.canva.com/'
  if (rawCanva) {
    try {
      const parsed = new URL(rawCanva)
      if (parsed.protocol === 'https:' && hostMatchesAllowlist(parsed.hostname, ['canva.com'])) {
        safeCanva = parsed.toString()
      }
    } catch {
      // fall back to default Canva URL
    }
  }

  const lookup = (rawKey: string): string => {
    const key = rawKey.trim()

    // Strict client PII barrier for external LLMs, Canva, Ads Manager, etc.
    const isClientPiiKey =
      key.startsWith('person.') ||
      key === 'first_name' ||
      key === 'last_name' ||
      key === 'full_name' ||
      key === 'name' ||
      key === 'phone' ||
      key === 'email' ||
      key === 'address' ||
      key === 'notes'

    if (piiPolicy === 'forbid_client_pii' && isClientPiiKey) {
      piiRedacted = true
      if (key === 'first_name' || key === 'person.first_name') return '{{first_name}}'
      if (key === 'last_name' || key === 'person.last_name') return '{{last_name}}'
      if (key === 'full_name' || key === 'name' || key === 'person.name') return '{{first_name}}'
      return ''
    }

    switch (key) {
      case 'first_name':
      case 'person.first_name':
        return names.first
      case 'last_name':
      case 'person.last_name':
        return names.last
      case 'full_name':
      case 'name':
      case 'person.name':
        return names.full
      case 'person.phone':
      case 'person.phone_e164':
        return phoneE164
      case 'person.phone_digits':
        return phoneDigits
      case 'person.email':
        return emailClean
      case 'person.email_encoded':
        return emailClean ? encodeURIComponent(emailClean).replace('%40', '@') : ''
      case 'person.organization':
        return context.person?.organization?.trim() || ''
      case 'person.address':
        return context.person?.address?.trim() || ''
      case 'listing.address':
        return context.listing?.address?.trim() || ''
      case 'listing.price':
        return context.listing?.price != null ? String(context.listing.price).trim() : ''
      case 'listing.beds':
        return context.listing?.beds != null ? String(context.listing.beds).trim() : ''
      case 'listing.baths':
        return context.listing?.baths != null ? String(context.listing.baths).trim() : ''
      case 'listing.neighborhood':
        return context.listing?.neighborhood?.trim() || ''
      case 'listing.link':
      case 'listing.url':
        return context.listing?.url?.trim() || ''
      case 'event.date':
        return context.event?.date?.trim() || ''
      case 'event.time':
        return context.event?.time?.trim() || ''
      case 'market.area':
        return context.market?.area?.trim() || ''
      case 'market.period':
        return context.market?.period?.trim() || ''
      case 'recruiting.role':
        return context.recruiting?.role?.trim() || ''
      case 'agent.name':
        return context.agent?.name?.trim() || ''
      case 'agent.phone':
        return context.agent?.phone?.trim() || ''
      case 'agent.email':
        return context.agent?.email?.trim() || ''
      case 'agent.title':
        return context.agent?.title?.trim() || ''
      case 'tenant.name':
        return context.tenant?.name?.trim() || 'Prime America Real Estate'
      case 'asset.canvaLink':
      case 'asset.canva_link':
        return rawCanva
      case 'asset.canva_or_default':
        return safeCanva
      case 'asset.url':
        return context.asset?.url?.trim() || ''
      case 'asset.title':
        return context.asset?.title?.trim() || ''
      case 'campaign.title':
        return context.campaign?.title?.trim() || ''
      case 'campaign.subject':
        return context.campaign?.subject?.trim() || context.campaign?.title?.trim() || ''
      case 'campaign.message':
        return context.campaign?.message?.trim() || ''
      case 'campaign.link':
        return context.campaign?.link?.trim() || context.listing?.url?.trim() || ''
      case 'campaign.prompt':
        return context.campaign?.prompt?.trim() || ''
      case 'sms_sep':
        return platform === 'ios' ? '&' : '?'
      default:
        return ''
    }
  }

  const text = template.replace(/\{\{\s*([a-zA-Z0-9_.]+)(?:\|([a-zA-Z0-9_]+))?\s*\}\}/g, (_match, key, filter) => {
    const val = lookup(String(key))
    if (filter === 'urlencode') return encodeURIComponent(val)
    return val
  })

  return { text, piiRedacted }
}

/**
 * Renders a campaign message body for a single recipient (or sample preview contact).
 */
export function renderPersonalizedMessage(template: string, context: ProtocolContext): string {
  return interpolateTemplate(template, context, 'recipient_only').text.replace(/[ \t]+\n/g, '\n').trim()
}

/**
 * Builds a single-recipient channel handoff URL (`sms`, `whatsapp`, `email`, `call`)
 * honoring channel restrictions, active state, and OS-specific `sms:` separators.
 */
export function channelHandoffLink(
  contact: {
    phone?: string | null
    email?: string | null
    restricted?: readonly string[]
    is_archived?: number
    is_active?: number
    deleted_at?: string | null
  },
  channel: 'call' | 'sms' | 'whatsapp' | 'email',
  payload?: { subject?: string; body?: string },
  platform: 'ios' | 'android' | 'desktop' = 'ios',
): string {
  if (contact.is_archived || contact.is_active === 0 || contact.deleted_at) return ''
  const restricted = contact.restricted || []
  if (restricted.includes(channel)) return ''

  const body = payload?.body?.trim() || ''
  const subject = payload?.subject?.trim() || ''

  if (channel === 'email') {
    const email = cleanSingleEmail(contact.email)
    if (!email) return ''
    const base = 'mailto:' + encodeURIComponent(email).replace('%40', '@')
    const params: string[] = []
    if (subject) params.push('subject=' + encodeURIComponent(subject))
    if (body) params.push('body=' + encodeURIComponent(body))
    return params.length ? `${base}?${params.join('&')}` : base
  }

  if (channel === 'whatsapp') {
    const digits = normalizePhoneForWhatsApp(contact.phone)
    if (!digits) return ''
    const base = `https://wa.me/${digits}`
    return body ? `${base}?text=${encodeURIComponent(body)}` : base
  }

  const number = cleanSinglePhone(contact.phone)
  if (!number) return ''
  if (channel === 'call') return `tel:${number}`

  // SMS / iMessage
  if (!body) return `sms:${number}`
  const sep = platform === 'ios' ? '&' : '?'
  return `sms:${number}${sep}body=${encodeURIComponent(body)}`
}

/**
 * Resolves any Action Protocol against live Workspace context with full PII and host validation.
 */
export function resolveProtocolAction(
  protocol: Pick<ActionProtocol, 'category' | 'mode' | 'piiPolicy' | 'channelKey' | 'spec'>,
  context: ProtocolContext,
  platform: 'ios' | 'android' | 'desktop' = 'ios',
): ResolvedProtocolAction {
  const effectivePolicy: PiiPolicy = CLIENT_PII_FORBIDDEN_CATEGORIES.has(protocol.category)
    ? 'forbid_client_pii'
    : protocol.piiPolicy

  let piiRedacted = false
  let workingContext: ProtocolContext = context

  // If protocol defines its own promptTemplate, render it first under the strict PII policy
  if (protocol.spec.promptTemplate && !context.campaign?.prompt) {
    const renderedPrompt = interpolateTemplate(protocol.spec.promptTemplate, context, effectivePolicy, platform)
    piiRedacted = piiRedacted || renderedPrompt.piiRedacted
    workingContext = {
      ...context,
      campaign: {
        ...context.campaign,
        prompt: renderedPrompt.text,
      },
    }
  }

  // Strip any accidental client PII if forbid_client_pii is active and campaign.message/prompt was pre-populated
  if (effectivePolicy === 'forbid_client_pii' && context.person) {
    const rawValues = [
      context.person.phone,
      context.person.email,
      cleanSinglePhone(context.person.phone),
      cleanSingleEmail(context.person.email),
    ].filter((v): v is string => !!v && v.length >= 5)
    if (rawValues.length && workingContext.campaign) {
      const scrub = (s?: string | null) => {
        if (!s) return s || ''
        let out = s
        for (const v of rawValues) {
          if (out.includes(v)) {
            out = out.split(v).join('[redacted]')
            piiRedacted = true
          }
        }
        return out
      }
      workingContext = {
        ...workingContext,
        campaign: {
          ...workingContext.campaign,
          prompt: scrub(workingContext.campaign.prompt),
          message: scrub(workingContext.campaign.message),
        },
      }
    }
  }

  // Direct channel handoff shortcuts enforce single-recipient & restriction checks
  if (protocol.category === 'channel' && protocol.channelKey && ['sms', 'whatsapp', 'email', 'call'].includes(protocol.channelKey)) {
    const ch = protocol.channelKey as 'sms' | 'whatsapp' | 'email' | 'call'
    if (protocol.mode === 'uri_template') {
      const url = channelHandoffLink(
        {
          phone: context.person?.phone,
          email: context.person?.email,
          restricted: context.person?.restricted,
        },
        ch,
        { subject: workingContext.campaign?.subject || '', body: workingContext.campaign?.message || '' },
        platform,
      )
      if (!url) {
        return {
          ok: false,
          mode: protocol.mode,
          url: '',
          clipboardText: '',
          sharePayload: null,
          piiRedacted,
          error: `Contact has no permitted ${ch} destination.`,
        }
      }
      return {
        ok: true,
        mode: protocol.mode,
        url,
        clipboardText: workingContext.campaign?.message || '',
        sharePayload: null,
        piiRedacted,
      }
    }
  }

  let clipboardText = ''
  if (protocol.spec.clipboardTemplate) {
    const clip = interpolateTemplate(protocol.spec.clipboardTemplate, workingContext, effectivePolicy, platform)
    clipboardText = clip.text.replace(/\n{3,}/g, '\n\n').trim()
    piiRedacted = piiRedacted || clip.piiRedacted
  }

  if (protocol.mode === 'native_share') {
    const shareText = clipboardText || workingContext.campaign?.message || ''
    return {
      ok: true,
      mode: 'native_share',
      url: '',
      clipboardText: shareText,
      sharePayload: {
        title: workingContext.campaign?.subject || workingContext.campaign?.title || undefined,
        text: shareText,
        url: workingContext.campaign?.link || undefined,
      },
      piiRedacted,
    }
  }

  if (protocol.mode === 'server_binding') {
    return {
      ok: false,
      mode: 'server_binding',
      url: '',
      clipboardText: '',
      sharePayload: null,
      piiRedacted,
      error: 'Server transport bindings are not enabled yet (Phase 3).',
    }
  }

  if (!protocol.spec.urlTemplate) {
    return {
      ok: false,
      mode: protocol.mode,
      url: '',
      clipboardText,
      sharePayload: null,
      piiRedacted,
      error: 'Protocol is missing a target URL.',
    }
  }

  const renderedUrl = interpolateTemplate(protocol.spec.urlTemplate, workingContext, effectivePolicy, platform)
  piiRedacted = piiRedacted || renderedUrl.piiRedacted
  const url = renderedUrl.text.trim()

  if (!url || /[\x00-\x1f\x7f]/.test(url)) {
    return {
      ok: false,
      mode: protocol.mode,
      url: '',
      clipboardText,
      sharePayload: null,
      piiRedacted,
      error: 'Resolved URL is empty or malformed.',
    }
  }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return {
      ok: false,
      mode: protocol.mode,
      url: '',
      clipboardText,
      sharePayload: null,
      piiRedacted,
      error: 'Resolved URL is invalid.',
    }
  }

  const scheme = parsed.protocol.replace(/:$/, '').toLowerCase()
  if (!protocol.spec.allowedSchemes.includes(scheme)) {
    return {
      ok: false,
      mode: protocol.mode,
      url: '',
      clipboardText,
      sharePayload: null,
      piiRedacted,
      error: `URL scheme "${scheme}" is not permitted by this protocol.`,
    }
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      mode: protocol.mode,
      url: '',
      clipboardText,
      sharePayload: null,
      piiRedacted,
      error: 'Credentials in protocol URLs are not allowed.',
    }
  }
  if (scheme === 'https' && !hostMatchesAllowlist(parsed.hostname, protocol.spec.allowedHosts)) {
    return {
      ok: false,
      mode: protocol.mode,
      url: '',
      clipboardText,
      sharePayload: null,
      piiRedacted,
      error: `Host "${parsed.hostname}" is not in this protocol's allowlist.`,
    }
  }

  return {
    ok: true,
    mode: protocol.mode,
    url: parsed.toString(),
    clipboardText,
    sharePayload: null,
    piiRedacted,
  }
}

export function detectClientPlatform(userAgent = ''): 'ios' | 'android' | 'desktop' {
  const ua = userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (/iPad|iPhone|iPod|Macintosh.*Mobile/i.test(ua)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}
