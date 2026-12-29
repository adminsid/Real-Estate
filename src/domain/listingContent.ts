import type { ListingRecord, PublicAgent } from '@/components/inventory/listing-types'
import { getListingPhotoUrls } from './listingMedia'
import { getListingPresentation } from './listingPresentation'
export function listingText(value: unknown): string {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  return /^(?:n\/?a|none|null|undefined|unknown|tbd|test|sample|placeholder|address unavailable|no description provided\.?|listing agent|our team)$/i.test(
    text
  ) || /lorem ipsum/i.test(text)
    ? ''
    : text
}
export function contactEmail(value: unknown) {
  const text = listingText(value)
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) &&
    !/@(?:example\.(?:com|org|net)|[^@]*\.invalid)$/i.test(text)
    ? text
    : ''
}
export function contactPhone(value: unknown) {
  const text = listingText(value)
  return /\d/.test(text) && !/(?:^|\D)555[- .]?01\d{2}(?:\D|$)/.test(text) ? text : ''
}
export function listingPhotos(listing: ListingRecord) {
  return getListingPhotoUrls({
    ...listing,
    media: listing.media?.filter((media) => media.role !== 'floorplan' && (!media.type || /image|photo/i.test(media.type))),
  }).filter(
    (url) =>
      !/(?:images\.unsplash\.com|placehold(?:er)?\.(?:co|com)|via\.placeholder\.com|picsum\.photos)/i.test(
        url
      )
  )
}
export function listingPresentation(listing: ListingRecord) {
  return listing.presentation || getListingPresentation(listing)
}
export function listingAgent(listing: ListingRecord, shared?: PublicAgent | null) {
  return {
    name: listingText(shared ? shared.name : listing.listingAgentName),
    email: contactEmail(shared ? shared.email : listing.listingAgentEmail),
    phone: contactPhone(shared ? shared.phone : listing.listingAgentPhone),
    brokerage: listingText(shared?.companyName || listing.listingAgentBrokerage),
    avatar: listingText(shared?.avatarUrl),
    address: listingText(shared?.companyAddress),
    telephone: contactPhone(shared?.companyTelephone),
    license: listingText(shared?.licenseNumber),
  }
}
export function verifiedCoordinates(lat: unknown, lng: unknown) {
  if (
    lat === null ||
    lat === undefined ||
    lat === '' ||
    lng === null ||
    lng === undefined ||
    lng === ''
  )
    return null
  const a = Number(lat),
    b = Number(lng)
  return Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(a) <= 90 &&
    Math.abs(b) <= 180 &&
    !(a === 0 && b === 0)
    ? { lat: a, lng: b }
    : null
}
export function listingPrice(listing: ListingRecord) {
  if (!listing.price || !Number.isFinite(Number(listing.price))) return ''
  const rent = /rental|lease/i.test(listing.propertyType || listing.type || '')
  return (
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(listing.price) +
    (rent && /rental/i.test(listing.propertyType || listing.type || '') ? ' / month' : '')
  )
}
export function canEditListing(
  listing: ListingRecord,
  user: { id: string; role: string; email?: string } | null | undefined
) {
  return (
    !!user &&
    (['admin', 'broker'].includes(user.role) ||
      listing.createdBy === user.id ||
      listing.assigned_to === user.id ||
      (!!user.email && listing.listingAgentEmail?.toLowerCase() === user.email.toLowerCase()))
  )
}
