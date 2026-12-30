import { describe, expect, it, vi } from 'vitest'
import {
  companyInitials,
  companyLogoUrl,
  companySlug,
  extractBusinessDomain,
  formatMapsUrl,
  safeExternalUrl,
} from '../../../src/domain/network-companies'
import {
  buildCompanySummaries,
  enrichCompanyFromOpenWeb,
  isSafePublicHostname,
  mergeEnrichmentWithManualFields,
  parseWebsiteMetadata,
} from '../network-companies'

describe('network company domain helpers', () => {
  it('slugifies company names and ignores free webmail domains', () => {
    expect(companySlug('Fidelity National Title & Escrow, LLC')).toBe('fidelity-national-title-and-escrow-llc')
    expect(extractBusinessDomain('https://www.chase.com/mortgage', 'a@gmail.com')).toBe('chase.com')
    expect(extractBusinessDomain(null, 'jane@fidelitytitle.com')).toBe('fidelitytitle.com')
    expect(extractBusinessDomain(null, 'jane@gmail.com')).toBeNull()
    expect(companyLogoUrl('chase.com', null)).toContain('domain=chase.com')
    expect(companyInitials('Prime America Real Estate')).toBe('PA')
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(safeExternalUrl('fidelity.com')).toBe('https://fidelity.com/')
    expect(formatMapsUrl('123 Main St, Queens, NY')).toContain('123%20Main%20St')
  })

  it('rejects private/localhost/IP hostnames in SSRF guard', () => {
    expect(isSafePublicHostname('chase.com')).toBe(true)
    expect(isSafePublicHostname('localhost')).toBe(false)
    expect(isSafePublicHostname('127.0.0.1')).toBe(false)
    expect(isSafePublicHostname('169.254.169.254')).toBe(false)
    expect(isSafePublicHostname('internal.local')).toBe(false)
    expect(isSafePublicHostname('[::1]')).toBe(false)
  })
})

describe('network company aggregation and hybrid enrichment', () => {
  it('groups connections into company profiles and merges stored overrides', () => {
    const summaries = buildCompanySummaries(
      [
        {
          id: 'c1',
          name: 'Alex Attorney',
          company: 'Queens Title & Law',
          email: 'alex@queenstitle.com',
          type: 'attorney',
          experience_rating: 5,
          total_referrals: 4,
          successful_referrals: 3,
          is_private: 0,
        },
        {
          id: 'c2',
          name: 'Sam Counsel',
          company: 'Queens Title & Law ',
          email: 'sam@gmail.com',
          type: 'title',
          experience_rating: 4,
          total_referrals: 2,
          successful_referrals: 2,
          is_private: 0,
        },
      ],
      [
        {
          id: 'co1',
          tenant_id: 't1',
          slug: 'queens-title-and-law',
          name: 'Queens Title & Law LLP',
          normalized_name: 'queens title & law llp',
          description: 'Curated NY real estate title & closing firm.',
          is_preferred: 1,
          manual_fields_json: JSON.stringify(['description']),
        },
      ],
    )

    expect(summaries).toHaveLength(1)
    expect(summaries[0]).toMatchObject({
      slug: 'queens-title-and-law',
      name: 'Queens Title & Law LLP',
      domain: 'queenstitle.com',
      people_count: 2,
      avg_rating: 4.5,
      total_referrals: 6,
      successful_referrals: 5,
      is_preferred: true,
      description: 'Curated NY real estate title & closing firm.',
    })
  })

  it('extracts metadata from website HTML and falls back to Wikipedia summary', async () => {
    const meta = parseWebsiteMetadata(
      '<html><head><title>Acme Lending</title><meta property="og:description" content="Trusted New York residential mortgage &amp; home lending specialists."></head></html>',
    )
    expect(meta.description).toBe('Trusted New York residential mortgage & home lending specialists.')

    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('en.wikipedia.org')) {
        return new Response(
          JSON.stringify({
            type: 'standard',
            description: 'American real estate brokerage company',
            extract: 'Compass, Inc. is an American real estate technology and brokerage company headquartered in New York City.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('', { status: 403, headers: { 'Content-Type': 'text/plain' } })
    }) as unknown as typeof fetch

    const result = await enrichCompanyFromOpenWeb({ name: 'Compass', domain: 'compass.com' }, fakeFetch)
    expect(result.source).toBe('wikipedia')
    expect(result.description).toContain('real estate technology and brokerage company')
    expect(result.logo_url).toContain('domain=compass.com')
  })

  it('preserves manually curated fields during web enrichment merge', () => {
    const merged = mergeEnrichmentWithManualFields(
      {
        description: 'Our preferred Queens closing attorney firm.',
        website: 'https://custom-firm.example.com',
        manual_fields_json: JSON.stringify(['description']),
      },
      {
        website: 'https://scraped.example.com',
        domain: 'scraped.example.com',
        description: 'Generic scraped tagline from homepage.',
        logo_url: 'https://www.google.com/s2/favicons?domain=scraped.example.com&sz=128',
        source: 'website',
      },
    )

    expect(merged.description).toBe('Our preferred Queens closing attorney firm.')
    expect(merged.website).toBe('https://scraped.example.com')
    expect(merged.enrichment_status).toBe('enriched')
  })
})
