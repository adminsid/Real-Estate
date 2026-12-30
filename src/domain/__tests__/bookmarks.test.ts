import { describe, expect, it } from 'vitest'
import {
  inferBookmarkMetadata,
  normalizeBookmarkUrl,
  parseBulkUrlInput,
  parseChromeBookmarksHtml,
} from '../bookmarks'

describe('bookmarks domain utilities', () => {
  it('normalizes URLs, strips tracking params, upgrades bare domains, and rejects unsafe schemes', () => {
    const suno = normalizeBookmarkUrl(
      'https://suno.com/?gad_source=1&gclid=CjwKCAiAtNK8BhBBEiwA8wVt98ACl',
    )
    expect(suno).toMatchObject({
      domain: 'suno.com',
      canonicalUrl: 'suno.com',
    })

    const nextdoor = normalizeBookmarkUrl(
      'https://nextdoor.com/for_sale_and_free/1d8cc84e/?utm_source=share&extras=123&share_action_id=999',
    )
    expect(nextdoor?.canonicalUrl).toBe('nextdoor.com/for_sale_and_free/1d8cc84e')

    const bare = normalizeBookmarkUrl('streeteasy.com/')
    expect(bare).toMatchObject({
      url: 'https://streeteasy.com/',
      canonicalUrl: 'streeteasy.com',
      domain: 'streeteasy.com',
    })

    expect(normalizeBookmarkUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeBookmarkUrl('not a url')).toBeNull()
  })

  it('infers collections, resource types, intent tags, and deep-link flags', () => {
    const acris = inferBookmarkMetadata('https://a836-acris.nyc.gov/CP/')
    expect(acris).toMatchObject({
      collection: 'gov-property-research',
      resourceType: 'gov',
      isDeepLink: false,
    })
    expect(acris?.tags).toContain('ny')

    const pdf = inferBookmarkMetadata(
      'https://dos.ny.gov/system/files/documents/2021/03/real-estate-advertising-checklist.pdf',
    )
    expect(pdf?.resourceType).toBe('pdf')
    expect(pdf?.tags).toContain('pdf')

    const listingDetail = inferBookmarkMetadata(
      'https://www.zillow.com/homedetails/311-Saint-Nicholas-Ave-APT-3H-Ridgewood-NY-11385/117615817_zpid/?altId=17924003',
    )
    expect(listingDetail?.collection).toBe('marketing-syndication')
    expect(listingDetail?.isDeepLink).toBe(true)

    const bazarynka = inferBookmarkMetadata('http://bazarynka.com/')
    expect(bazarynka?.collection).toBe('hyperlocal-classifieds')
    expect(bazarynka?.isDeepLink).toBe(false)
  })

  it('parses Chrome bookmarks HTML with folder hints and deduplicates canonical URLs', () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>NYC Research</H3>
        <DL><p>
          <DT><A HREF="https://zola.planning.nyc.gov/about">ZoLa Map</A>
          <DT><A HREF="https://www.zola.planning.nyc.gov/about?utm_source=chrome">ZoLa Duplicate</A>
        </DL><p>
        <DT><H3>Rentals</H3>
        <DL><p>
          <DT><A HREF="https://streeteasy.com/">StreetEasy</A>
        </DL><p>
      </DL><p>`
    const parsed = parseChromeBookmarksHtml(html)
    expect(parsed).toHaveLength(2)
    expect(parsed[0]).toMatchObject({ title: 'ZoLa Map', collection: 'gov-property-research' })
    expect(parsed[1]).toMatchObject({ title: 'StreetEasy', collection: 'rentals-portals' })
  })

  it('parses both CSV and messy pasted raw URL lists cleanly', () => {
    const csv = [
      'url,title,collection,tags,description',
      'https://www.crexi.com/,Crexi Exchange,commercial-land-luxury,"cre,commercial",Commercial marketplace',
      'https://qns.com/,QNS News,hyperlocal-classifieds,"queens,press",Local Queens coverage',
    ].join('\n')
    const csvParsed = parseBulkUrlInput(csv)
    expect(csvParsed).toHaveLength(2)
    expect(csvParsed[0]).toMatchObject({
      title: 'Crexi Exchange',
      collection: 'commercial-land-luxury',
      description: 'Commercial marketplace',
    })
    expect(csvParsed[0].tags).toContain('cre')

    const raw = `
      http://listingsproject.com/
      https://www.listingsproject.com/?utm_source=email
      http://streeteasy.com/
      https://www.realtor.com/realestateandhomes-detail/311-Saint-Nicholas-Ave_M123
    `
    const rawParsed = parseBulkUrlInput(raw)
    expect(rawParsed).toHaveLength(3)
    expect(rawParsed.filter((r) => r.isDeepLink)).toHaveLength(1)
  })
})
