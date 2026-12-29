export function isListingDraft(listing: any): boolean {
  const s = String(listing.status || '')
    .trim()
    .toLowerCase()
  // Market status and broker approval are independent. Legacy records without
  // a market status can still use approval as a draft fallback.
  if (s) return s === 'draft' || s === 'pending_approval' || s === 'pending_review'
  const appStatus = String(listing.approval_status || '').toLowerCase()
  return (
    appStatus === 'draft' ||
    appStatus === 'pending_approval' ||
    appStatus === 'pending_review' ||
    Boolean(listing.isDraft)
  )
}

export function isRentalType(listing: any): boolean {
  const type = String(
    listing.type || listing.propertyType || listing.PropertyType || ''
  ).toLowerCase()
  const subtype = String(
    listing.propertySubtype || listing.PropertySubType || listing.subtype || ''
  ).toLowerCase()
  return (
    type.includes('rental') ||
    type.includes('lease') ||
    subtype.includes('lease') ||
    subtype.includes('rental')
  )
}

export function isListingActive(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').trim().toLowerCase()
  return s === 'active'
}

export function isListingComingSoon(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').trim().toLowerCase()
  return s === 'coming_soon' || s === 'coming soon'
}

export function isListingUnderContract(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').toLowerCase()
  return (
    s === 'under_contract' ||
    s === 'under contract' ||
    s === 'active under contract' ||
    s === 'contingent'
  )
}

export function isListingPending(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').toLowerCase()
  return s === 'pending' || s === 'pending_offer' || s === 'pending offer'
}

export function isListingSold(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').toLowerCase()
  if (s === 'sold') return true
  if (s === 'closed') {
    return !isRentalType(listing)
  }
  return false
}

export function isListingRented(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').toLowerCase()
  if (s === 'rented' || s === 'leased') return true
  if (s === 'closed') {
    return isRentalType(listing)
  }
  return false
}

export function isListingExpired(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').toLowerCase()
  return s === 'expired'
}

export function isListingWithdrawn(listing: any): boolean {
  if (isListingDraft(listing)) return false
  const s = String(listing.status || '').toLowerCase()
  return s === 'withdrawn' || s === 'canceled' || s === 'cancelled' || s === 'hold'
}

export function matchListingStatus(listing: any, filter: string): boolean {
  if (!filter || filter === 'all') return true
  const f = filter.toLowerCase()
  if (f === 'active') return isListingActive(listing)
  if (f === 'coming_soon') return isListingComingSoon(listing)
  if (f === 'draft') return isListingDraft(listing)
  if (f === 'under_contract') return isListingUnderContract(listing)
  if (f === 'pending') return isListingPending(listing)
  if (f === 'sold') return isListingSold(listing)
  if (f === 'rented') return isListingRented(listing)
  if (f === 'expired') return isListingExpired(listing)
  if (f === 'withdrawn') return isListingWithdrawn(listing)

  const s = String(listing.status || '').toLowerCase()
  return s === f
}

export function matchPropertyType(listing: any, filter: string): boolean {
  if (!filter || filter === 'all') return true
  const f = filter.toLowerCase()

  const type = String(
    listing.type || listing.propertyType || listing.PropertyType || ''
  ).toLowerCase()
  const subtype = String(
    listing.propertySubtype || listing.PropertySubType || listing.subtype || ''
  ).toLowerCase()
  const combined = `${type} ${subtype}`.trim()

  const isRental =
    type.includes('rental') ||
    type.includes('lease') ||
    subtype.includes('lease') ||
    subtype.includes('rental')
  const isCondoOrCoop =
    subtype.includes('condo') ||
    subtype.includes('co-op') ||
    subtype.includes('coop') ||
    subtype.includes('stock cooperative') ||
    type.includes('condo') ||
    type.includes('co-op') ||
    type.includes('coop')
  const isMultiFamily =
    type.includes('income') ||
    type.includes('multi-family') ||
    type.includes('multi family') ||
    subtype.includes('multi') ||
    subtype.includes('duplex') ||
    subtype.includes('triplex') ||
    subtype.includes('quadruplex') ||
    subtype.includes('2-4') ||
    subtype.includes('5+') ||
    combined.includes('multi-family') ||
    combined.includes('multi family')
  const isCommercial =
    type.includes('commercial') ||
    subtype.includes('commercial') ||
    combined.includes('business opportunity')
  const isLand =
    type.includes('land') ||
    subtype.includes('land') ||
    combined.includes('lot') ||
    combined.includes('acreage')

  if (f === 'residential' || f === 'single-family') {
    if (isCondoOrCoop || isMultiFamily || isRental || isCommercial || isLand) return false
    return (
      type.includes('residential') ||
      type.includes('single') ||
      subtype.includes('single') ||
      subtype.includes('family') ||
      subtype.includes('house') ||
      subtype.includes('townhouse') ||
      subtype.includes('detached') ||
      type === ''
    )
  }

  if (f === 'condo' || f === 'condo-coop') {
    return isCondoOrCoop
  }

  if (f === 'multi-family') {
    return isMultiFamily
  }

  if (f === 'rental') {
    return isRental
  }

  if (f === 'commercial') {
    return isCommercial
  }

  if (f === 'land') {
    return isLand
  }

  return combined.includes(f)
}
