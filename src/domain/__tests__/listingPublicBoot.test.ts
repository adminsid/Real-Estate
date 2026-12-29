import { describe, expect, it } from 'vitest'
import { listingBootHTML, listingContextURL } from '../listingPublicBoot'
describe('public listing initial data', () => {
  it('uses the same endpoint for HTML and client across original, shared and legacy invitation views', () => {
    expect(listingContextURL('/p/123-main', '')).toBe('/api/public/listing-links/p/123-main')
    expect(listingContextURL('/s/short-code', '?sharedBy=ignored&inviteToken=token')).toBe(
      '/api/public/listing-links/s/short-code?inviteToken=token&sharedBy=ignored'
    )
    expect(listingContextURL('/public/listings/listing-id/address', '?sharedBy=agent')).toBe(
      '/api/public/listing-context/listing-id?sharedBy=agent'
    )
    expect(listingContextURL('/inventory/mls', '')).toBeNull()
  })
  it('cannot terminate the JSON element with property copy', () => {
    const data = { listing: { description: '</script><img src=x onerror=alert(1)>' } }
    const html = listingBootHTML('/api/public/listing-links/p/test', '/p/test', data, 100)
    expect(html.match(/<script/g)?.length).toBe(1)
    expect(html.match(/<\/script>/g)?.length).toBe(1)
    expect(html).not.toContain('<img')
    const json = html.slice(html.indexOf('>') + 1, html.lastIndexOf('</script>'))
    expect(JSON.parse(json).data).toEqual(data)
  })
})
