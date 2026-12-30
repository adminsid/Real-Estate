import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { HRSyncResults, rosterDate } from './HRSyncResults'
import type { RosterSyncResult } from '@/domain/hr-roster-sync'

const result: RosterSyncResult = {
  businessName: 'Example Brokerage', licenseNumber: '10999999999', licenseHolderName: null,
  licenseType: null, licenseExpirationDate: null, syncedAt: '2026-11-15T14:00:00Z', totalAgents: 2,
  workspaceUsers: 2, matchedUsers: 1, updatedUsers: 1, unchangedUsers: 0,
  updatedUsersList: [{ id: 'u1', name: 'Jane Agent', email: 'jane@example.com', licenseNumber: '10401234567',
    previousExpirationDate: '2026-06-30', expirationDate: '2028-06-30', previousState: 'NY' }],
  unchangedUsersList: [],
  reviewUsersList: [{ id: 'u2', name: 'Bob Agent', email: 'bob@example.com', licenseNumber: null, reason: 'missing_license' }],
  registryOnlyList: [{ name: 'State-only Agent', licenseNumber: '10409999999', expirationDate: '2028-12-31' }],
}

describe('roster sync comparisons', () => {
  it('renders expiration dates as calendar dates without shifting a day', () => {
    expect(rosterDate('2028-06-30')).toBe('Jun 30, 2028')
    expect(rosterDate(null)).toBe('Not on file')
  })
  it('explains applied changes and review actions without claiming unmatched people were added or removed', () => {
    const html = renderToStaticMarkup(createElement(HRSyncResults, { result, onOpenPerson: vi.fn() }))
    expect(html).toContain('06/30/2026')
    expect(html).toContain('06/30/2028')
    expect(html).toContain('Add this person’s NY license number')
    expect(html).toContain('NY DOS records without a Workspace match (1)')
    expect(html).toContain('No profiles were created.')
    expect(html).toContain('No team members were added or removed.')
    expect(html).not.toContain('Auto-Provisioned')
  })
  it('makes a successful no-op explicit', () => {
    const html = renderToStaticMarkup(createElement(HRSyncResults, {
      result: { ...result, updatedUsers: 0, updatedUsersList: [] }, onOpenPerson: vi.fn(),
    }))
    expect(html).toContain('No Workspace license details changed.')
  })
})
