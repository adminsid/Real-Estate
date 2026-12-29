import { buildListingShareURL } from '@/components/inventory/listing-share-url'
import { describe, expect, it } from 'vitest'
import {
  listingAgent,
  listingPhotos,
  listingText,
  verifiedCoordinates,
  listingPresentation,
} from '../listingContent'
describe('public listing content', () => {
  it('uses invitation tokens only for invitation audiences', () => {
    const listing = {
      id: 'listing-1',
      address: '35 Verified Street',
      publication_status: 'public',
      inviteOnlyToken: 'stored-private-token',
    }
    const publicLink = new URL(buildListingShareURL(listing, 'https://workspace.test', 'agent-1'))
    expect(publicLink.searchParams.has('inviteToken')).toBe(false)
    expect(publicLink.searchParams.get('sharedBy')).toBe('agent-1')
    const invited = new URL(
      buildListingShareURL(
        { ...listing, publication_status: 'invite_only' },
        'https://workspace.test',
        'agent-1'
      )
    )
    expect(invited.searchParams.get('inviteToken')).toBe('stored-private-token')
  })
  it('omits placeholder contact details and copy instead of replacing them with samples', () => {
    expect(listingText('Lorem ipsum dolor sit amet')).toBe('')
    expect(
      listingAgent({
        id: '1',
        address: '',
        listingAgentName: 'Listing Agent',
        listingAgentPhone: '(212) 555-0100',
        listingAgentEmail: 'agent@example.com',
      })
    ).toMatchObject({ name: '', phone: '', email: '', brokerage: '' })
  })
  it('keeps supplied facts and rejects stock placeholders and non-image media', () => {
    const listing = {
      id: '1',
      address: '35 Verified Street',
      heroMediaUrl: 'https://images.unsplash.com/stock',
      media: [
        { mediaUrl: 'https://inventory.test/photo.jpg', type: 'image/jpeg' },
        { mediaUrl: 'https://inventory.test/plan.pdf', type: 'application/pdf' },
      ],
    }
    expect(listingPhotos(listing)).toEqual(['https://inventory.test/photo.jpg'])
    expect(listingText(listing.address)).toBe('35 Verified Street')
  })
  it('requires real coordinates and never derives a marker from an address', () => {
    for (const pair of [
      [null, null],
      ['', ''],
      [0, 0],
      [91, -73],
      ['bad', 15],
    ])
      expect(verifiedCoordinates(...(pair as [unknown, unknown]))).toBeNull()
    expect(verifiedCoordinates(40.7, -73.8)).toEqual({ lat: 40.7, lng: -73.8 })
  })
  it('does not present a marketing area as zoning', () => {
    const facts = listingPresentation({
      id: '1',
      address: '',
      propertyType: 'Land',
      mlsAreaMajor: 'North Shore',
    } as any).primaryFacts
    expect(facts.some((fact) => fact.id === 'zoning')).toBe(false)
  })
})
