import type { ListingPresentation } from '@/domain/listingPresentation'
export interface ListingMedia {
  id?: string
  mediaUrl: string
  caption?: string
  type?: string
  role?: 'photo' | 'floorplan' | 'document'
  width?: number | null
  height?: number | null
  orderIndex?: number
}
export interface ListingRecord {
  branding?: ListingBranding
  sharePaths?: ListingSharePaths
  id: string
  address: string
  unitNumber?: string | null
  city?: string
  neighborhood?: string
  state?: string
  zip?: string | null
  price?: number | null
  status?: string
  approval_status?: string | null
  publication_status?: string | null
  isArchived?: boolean
  type?: string
  propertyType?: string
  propertySubtype?: string
  description?: string
  heroMediaUrl?: string | null
  media?: ListingMedia[]
  downloadablePhotoIds?: string[]
  listingAgentName?: string | null
  listingAgentEmail?: string | null
  listingAgentPhone?: string | null
  listingAgentBrokerage?: string | null
  mlsNumber?: string
  bedrooms?: number | null
  bathrooms?: number | null
  sqft?: number | null
  latitude?: number | null
  longitude?: number | null
  onMarketDate?: string | null
  createdAt?: string | null
  updatedAt?: string | null
  createdBy?: string | null
  assigned_to?: string
  editUrl?: string | null
  readOnlyUrl?: string | null
  inviteOnlyToken?: string | null
  propertyDetails?: import('@/domain/listingPresentation').PresentationSection[]
  presentation?: ListingPresentation
  virtualTourUrl?: string | null
  documents?: {
    id: string
    originalFilename?: string
    original_filename?: string
    name?: string
    category?: string
  }[]
}
export interface PublicAgent {
  id: string
  name?: string
  email?: string
  phone?: string
  avatarUrl?: string
  companyName?: string
  companyLogoPublicUrl?: string | null
  companyLogoUrl?: string
  companyAddress?: string
  companyTelephone?: string
  companyFax?: string
  licenseNumber?: string
}
export interface ListingDirectory {
  listings: ListingRecord[]
  total: number
  page: number
  limit: number
}

export interface ListingBranding {
  presentingAgent?: PublicAgent | null
  listingAgent: PublicAgent | null
  company: { companyName: string; companyLogoPublicUrl?: string | null }
}
export interface PublicListingContext extends ListingBranding {
  listing: ListingRecord
  presentingAgent: PublicAgent | null
  mode: 'listing_agent' | 'shared_agent'
  sharedBy: string | null
  shareCode: string
}

export interface ListingSharePaths { listingAgentPath: string; sharedAgentPath: string | null }
