export interface InquiryContact {
  id: string
  first_name: string
  last_name: string
  email?: string | null
  phone?: string | null
}
export interface InquiryListing {
  id: string
  name?: string
  address?: string
}
export interface Inquiry extends InquiryContact {
  contact_id: string
  listing_id: string
  listing_address: string
  attendee_role: string
  next_showing?: string
  showing_count: number
  created_at?: string
  lifecycle_stage?: string
  qualification_status?: string
}
export interface Showing {
  id: string
  inquiry_id: string
  contact_id: string
  listing_id: string
  listing_address: string
  first_name: string
  last_name: string
  shown_at: string
  status: string
  feedback?: string
}
