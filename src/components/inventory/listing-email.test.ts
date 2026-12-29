import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyListingEmail, listingEmailContent } from './listing-email'
afterEach(() => vi.unstubAllGlobals())
describe('formatted property email copy', () => {
  it('writes both HTML and readable plain text to the clipboard', async () => {
    const write = vi.fn().mockResolvedValue(undefined),
      writeText = vi.fn()
    class Item {
      constructor(public data: Record<string, Blob>) {}
    }
    vi.stubGlobal('ClipboardItem', Item)
    vi.stubGlobal('navigator', { clipboard: { write, writeText } })
    const content = listingEmailContent(
      { id: '1', address: '35 Verified Street' },
      'https://sharing.test/p/35-verified'
    )
    expect(await copyListingEmail(content)).toBe('rich')
    const item = write.mock.calls[0][0][0] as Item
    expect(await item.data['text/html'].text()).toBe(content.html)
    expect(await item.data['text/plain'].text()).toBe(content.plain)
    expect(writeText).not.toHaveBeenCalled()
  })
  it('falls back to readable property text rather than raw HTML when rich copy is blocked', async () => {
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(_value: unknown) {}
      }
    )
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', {
      clipboard: { write: vi.fn().mockRejectedValue(new Error('blocked')), writeText },
    })
    expect(
      await copyListingEmail({
        html: '<b>Property</b>',
        plain: 'Property\nhttps://sharing.test/p/property',
      })
    ).toBe('plain')
    expect(writeText).toHaveBeenCalledWith('Property\nhttps://sharing.test/p/property')
  })
  it('restores the property card and supplied agent branding without fabricating missing facts', () => {
    const content = listingEmailContent(
      {
        id: '1',
        address: '<script>Address</script>',
        city: 'Queens',
        state: 'NY',
        price: 900000,
        description: 'Bright garden apartment.',
        listingAgentName: 'Original Agent',
      },
      'https://sharing.test/s/short',
      {
        listingAgent: { id: 'o', name: 'Original Agent' },
        presentingAgent: {
          id: 's',
          name: 'Presenting Agent',
          email: 'presenter@brokerage.test',
          avatarUrl: '/photo.jpg',
        },
        company: { companyName: 'Verified Brokerage', companyLogoPublicUrl: '/logo.png' },
      }
    )
    expect(content.html).toContain('Presenting Agent')
    expect(content.html).not.toContain('Original Agent')
    expect(content.html).toContain('https://sharing.test/photo.jpg')
    expect(content.html).toContain('https://sharing.test/logo.png')
    expect(content.html).toContain('&lt;script&gt;Address&lt;/script&gt;')
    expect(content.html).not.toContain('<script>')
    expect(content.html).not.toContain('Exclusive Property')
    expect(content.plain).not.toContain('<div')
  })
})
