export const LISTING_DRAFT_PROPERTY_TYPES: readonly string[] = [
  'Residential', 'Residential Condo', 'Residential Co-op', 'Residential Multi 2-4',
  'Rental', 'Land', 'Commercial Sale', 'Commercial Lease', 'Commercial Multi 5+', 'Business Opportunity',
]
export const NEW_LISTING_PATH = '/listings?action=add-listing'
interface DraftInput {
  address: string
  propertyType: string
  name?: string
  subtype?: string
  city?: string
  state?: string
  zip?: string
  price?: string
}
/** Shared by the Listings modal and Operations' inline listing creation. */
export function listingDraftPayload(input: DraftInput) {
  const fullAddress = input.address.trim(), name = (input.name?.trim() || fullAddress).slice(0, 120)
  if (!fullAddress) throw new Error('Enter the property address. Public-record lookup is optional.')
  if (fullAddress.length > 240) throw new Error('Property address must be 240 characters or fewer.')
  if (name.length < 5) throw new Error('Enter a listing name or address with at least 5 characters.')
  if (!LISTING_DRAFT_PROPERTY_TYPES.includes(input.propertyType)) throw new Error('Choose a valid property type.')
  const priceText = input.price?.trim()
  const price = priceText ? Number(priceText) : undefined
  if (price !== undefined && (!Number.isFinite(price) || price <= 0)) throw new Error('Asking price must be a number greater than zero, or leave it blank.')
  return {
    name, propertyType: input.propertyType,
    data: {
      propertyType: input.propertyType, fullAddress,
      ...(input.subtype?.trim() ? { propertySubtype: input.subtype.trim() } : {}),
      ...(input.city?.trim() ? { city: input.city.trim() } : {}),
      ...(input.state?.trim() ? { stateOrProvince: input.state.trim() } : {}),
      ...(input.zip?.trim() ? { postalCode: input.zip.trim() } : {}),
      ...(price !== undefined ? { listPrice: price } : {}),
    },
  }
}
const fieldLabels: Record<string,string> = { listPrice:'Asking price', propertyType:'Property type', fullAddress:'Address', name:'Listing name', latitude:'Latitude', longitude:'Longitude' }
export function listingCreateError(value: unknown, fallback='Unable to create the listing.') {
  if (!value || typeof value !== 'object') return fallback
  const body = value as { error?: unknown; issues?: unknown }
  if (Array.isArray(body.issues) && body.issues.length) {
    const messages = body.issues.flatMap((item: unknown) => {
      if (!item || typeof item !== 'object') return []
      const issue=item as {path?:unknown;message?:unknown}
      if (typeof issue.message !== 'string') return []
      const key=String(issue.path || '').replace(/^data\./,'')
      return [(fieldLabels[key] || key || 'Listing details')+': '+issue.message]
    })
    if(messages.length) return messages.join('; ')
  }
  return typeof body.error === 'string' ? body.error : fallback
}
