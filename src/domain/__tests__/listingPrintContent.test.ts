import { describe, it, expect } from 'vitest'
import { listingEmailHTML } from '@/components/inventory/listing-print'
describe('listing output content', () => {
  it('escapes property copy and includes only supplied content', () => {
    const html = listingEmailHTML(
      { id: '1', address: '<script>address</script>', description: '<img src=x onerror=alert(1)>' },
      'https://workspace.test/public/listings/1'
    )
    expect(html).toContain('&lt;script&gt;address&lt;/script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('555-0100')
    expect(html).not.toContain('unsplash')
  })
})

import { listingFlyerHTML } from '@/components/inventory/listing-print'
it('restores the branded flyer using supplied identity and official HUD artwork', () => {
  const html = listingFlyerHTML(
    {
      id: '1',
      address: '35 Verified Street',
      description: 'Bright garden apartment.',
      listingAgentName: 'Original Agent',
    },
    {
      listingAgent: { id: 'a', name: 'Original Agent', avatarUrl: '/portrait.jpg' },
      company: { companyName: 'Verified Brokerage', companyLogoPublicUrl: '/company.png' },
    },
    'https://workspace.test'
  )
  expect(html).toContain('class="logo" src="https://workspace.test/company.png"')
  expect(html).toContain('class="agent-photo" src="https://workspace.test/portrait.jpg"')
  expect(html).toContain('https://workspace.test/images/equal-housing-opportunity.gif')
  expect(html).not.toContain('Exclusive Representation')
  expect(html).not.toContain('Contact for Price')
  expect(html).not.toContain('No description available')
  expect(html).toContain('class="one-page"')
})
it('escapes untrusted flyer copy and supports the full second-page description', () => {
  const description = '<script>bad()</script>' + ' Verified property details.'.repeat(40)
  const html = listingFlyerHTML(
    { id: '1', address: '35 Main', description },
    null,
    'https://workspace.test'
  )
  expect(html).toContain('class="two-page"')
  expect(html).toContain('&lt;script&gt;bad()&lt;/script&gt;')
  expect(html).not.toContain('<script>')
  expect(html).toContain('detail-page')
})
