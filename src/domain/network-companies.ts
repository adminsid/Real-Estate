const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'comcast.net',
  'verizon.net',
  'optimum.net',
  'optonline.net',
  'att.net',
  'sbcglobal.net',
  'mail.com',
  'zoho.com',
])

export function normalizeCompanyName(name?: string | null): string {
  if (typeof name !== 'string') return ''
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function companySlug(name?: string | null): string {
  const normalized = normalizeCompanyName(name)
  if (!normalized) return ''
  return normalized
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96)
}

export function safeExternalUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null
    return parsed.href
  } catch {
    return null
  }
}

export function extractDomainFromWebsite(website?: string | null): string | null {
  const url = safeExternalUrl(website)
  if (!url) return null
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    return host && host.includes('.') ? host : null
  } catch {
    return null
  }
}

export function extractDomainFromEmail(email?: string | null): string | null {
  if (typeof email !== 'string') return null
  const trimmed = email.trim().toLowerCase()
  const at = trimmed.lastIndexOf('@')
  if (at <= 0 || at === trimmed.length - 1) return null
  const domain = trimmed.slice(at + 1).replace(/^www\./, '')
  if (!domain.includes('.') || FREE_EMAIL_DOMAINS.has(domain)) return null
  return domain
}

export function extractBusinessDomain(website?: string | null, email?: string | null): string | null {
  return extractDomainFromWebsite(website) || extractDomainFromEmail(email)
}

export function companyLogoUrl(domain?: string | null, explicitLogoUrl?: string | null): string | null {
  const explicit = safeExternalUrl(explicitLogoUrl)
  if (explicit) return explicit
  if (typeof domain === 'string' && domain.trim() && domain.includes('.')) {
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain.trim().toLowerCase())}&sz=128`
  }
  return null
}

export function companyInitials(name?: string | null): string {
  const words = String(name || '')
    .trim()
    .split(/[\s&-]+/)
    .filter(Boolean)
  if (words.length === 0) return 'CO'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

export function formatMapsUrl(address?: string | null): string | null {
  if (typeof address !== 'string' || !address.trim()) return null
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`
}
