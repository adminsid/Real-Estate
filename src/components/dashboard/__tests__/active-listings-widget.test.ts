import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { ActiveListingsWidget } from '../DashboardWidgets'

describe('ActiveListingsWidget', () => {
  it('shows only non-archived active and coming-soon listings and excludes pending/draft/needs_review', () => {
    const listings = [
      { id: 'p1', address: '10 Pending Ln', city: 'Queens', price: 650000, status: 'pending' },
      { id: 'p2', address: '20 Pending Ave', city: 'Queens', price: 700000, status: 'Pending' },
      { id: 'r1', address: '30 Review Rd', city: 'Brooklyn', price: 800000, status: 'needs_review' },
      { id: 'd1', address: '40 Draft St', city: 'Bronx', price: 500000, status: 'draft' },
      { id: 'u1', address: '50 Contract Ct', city: 'Nassau', price: 900000, status: 'Active Under Contract' },
      { id: 'a0', address: '60 Archived Active Pl', city: 'Queens', price: 750000, status: 'active', isArchived: true },
      { id: 'a1', address: '100 Main St', city: 'Flushing', price: 899000, status: 'active' },
      { id: 'a2', address: '200 Park Ave', city: 'Bayside', price: 1250000, status: 'coming_soon' },
    ]

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ActiveListingsWidget, { listings, loading: false }),
      ),
    )

    expect(html).toContain('100 Main St')
    expect(html).toContain('200 Park Ave')
    expect(html).toContain('Active')
    expect(html).toContain('Coming Soon')
    expect(html).not.toContain('10 Pending Ln')
    expect(html).not.toContain('20 Pending Ave')
    expect(html).not.toContain('30 Review Rd')
    expect(html).not.toContain('40 Draft St')
    expect(html).not.toContain('50 Contract Ct')
    expect(html).not.toContain('60 Archived Active Pl')
  })

  it('shows empty state when only pending listings exist', () => {
    const listings = [
      { id: 'p1', address: '10 Pending Ln', city: 'Queens', price: 650000, status: 'pending' },
      { id: 'p2', address: '20 Pending Ave', city: 'Queens', price: 700000, status: 'Pending' },
    ]

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ActiveListingsWidget, { listings, loading: false }),
      ),
    )

    expect(html).toContain('No active listings yet')
    expect(html).not.toContain('10 Pending Ln')
  })
})
