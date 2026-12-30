type ListingAddress = {
  address?: string | null
  unitNumber?: string | null
  city?: string | null
  neighborhood?: string | null
  state?: string | null
  zip?: string | null
}

export function getListingPlace(listing: ListingAddress): string {
  const locality = listing.neighborhood?.trim() || listing.city?.trim() || ''
  return [locality, [listing.state?.trim(), listing.zip?.trim()].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

export function getListingStreet(listing: ListingAddress): string {
  let street = (listing.address || '').trim().replace(/,\s*(?:USA|United States)$/i, '')
  const hasLocation = [listing.city, listing.state].some((value) => value && street.toLowerCase().includes(value.toLowerCase()))
  if (hasLocation) street = street.split(',')[0].trim()

  const unit = (listing.unitNumber || '').trim().replace(/^(?:(?:apt\.?|apartment|unit|suite)\s*|#\s*)/i, '').trim()
  if (!unit) return street

  // Match complete unit identifiers, including existing Apt/Unit/# prefixes.
  const unitPattern = unit.replace(/[\s-]/g, '').split('').map((character) => character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]*')
  const existingUnit = new RegExp(`(?:^|[\\s,#])(?:(?:apt\\.?|apartment|unit|suite)\\s*|#\\s*)?${unitPattern}$`, 'i')
  return existingUnit.test(street) ? street : `${street} #${unit}`.trim()
}

export function formatListingStatus(status?: string | null): string {
  const words = (status || '').trim().replace(/[_-]+/g, ' ').toLowerCase()
  return words ? words.replace(/\b\w/g, (character) => character.toUpperCase()) : 'Status unavailable'
}
