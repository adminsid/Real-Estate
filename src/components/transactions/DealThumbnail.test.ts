import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DealThumbnail } from './DealThumbnail'

describe('DealThumbnail', () => {
  it('renders a resized listing photo when a linked photo URL is present', () => {
    const html = renderToStaticMarkup(
      createElement(DealThumbnail, {
        photoUrl: 'https://inventory.primeamericarealestate.com/api/media/listing-1/photo.jpg',
        alt: '123 Main St',
        dealType: 'sale',
      }),
    )

    expect(html).toContain('<img')
    expect(html).toContain('w=320')
    expect(html).toContain('alt="123 Main St"')
  })

  it('renders a subtle icon fallback when no listing photo is linked', () => {
    const saleHtml = renderToStaticMarkup(
      createElement(DealThumbnail, {
        photoUrl: null,
        alt: 'Unlinked Sale',
        dealType: 'sale',
      }),
    )
    const leaseHtml = renderToStaticMarkup(
      createElement(DealThumbnail, {
        photoUrl: null,
        alt: 'Unlinked Lease',
        dealType: 'lease',
      }),
    )

    expect(saleHtml).not.toContain('<img')
    expect(saleHtml).toContain('<svg')
    expect(leaseHtml).not.toContain('<img')
    expect(leaseHtml).toContain('<svg')
  })
})
