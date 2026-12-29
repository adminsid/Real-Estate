export interface Contact {
  id: string
  first_name: string
  last_name: string
  legal_name?: string | null
  email: string | null
  phone: string | null
  restricted?: string[]
  type: string
  status: string
  source: string | null
  notes: string | null
  tags: string[]
  address: string | null
  assigned_to: string | null
  assigned_to_name?: string | null
  assigned_to_role?: string | null
  timeline?: string | null
  budget_min?: number | null
  budget_max?: number | null
  financing_readiness?: string | null
  move_date?: string | null
  seller_motivation?: string | null
  representation_status?: string | null
  urgency?: string | null
  preferred_contact_method?: string | null
  language?: string | null
  next_follow_up_date?: string | null
  next_action?: string | null
  qualification_status?: string | null
  lifecycle_stage?: string | null
  listing_inquiries?: { listing_id: string; listing_address: string | null }[]
  source_listing_id?: string | null
  is_archived?: number
  is_active?: number
  has_linked_deal?: number
  last_contacted_at?: string | null
  linked_deals?: DealLink[]
  created_at: string
  updated_at: string
}
export interface DealLink {
  id: string
  name: string
  status: string
  party_role: string
  party_id?: string
  type?: string
  price?: number
}
export interface Activity {
  id: string
  type: string
  title: string
  body: string | null
  occurred_at: string
}
export interface ContactDetail {
  contact: Contact
  activities: Activity[]
  transactions: DealLink[]
  consentEvidence: {
    id: string
    source_type: string
    consent_status: string
    consent_captured_at: string | null
  }[]
}
export type ContactView = 'leads' | 'deal_contacts' | 'active_clients' | 'sphere' | 'all'
export type CRMArea = 'today' | 'contacts' | 'inquiries' | 'showings'
export const CONTACT_VIEWS: { id: ContactView; label: string }[] = [
  { id: 'leads', label: 'Leads' },
  { id: 'deal_contacts', label: 'Deal Contacts' },
  { id: 'active_clients', label: 'Active Clients' },
  { id: 'sphere', label: 'Past Clients & Sphere' },
  { id: 'all', label: 'All Contacts' },
]
export const QUALIFICATION = [
  'unqualified',
  'attempted_contact',
  'engaged',
  'qualified',
  'disqualified',
]
const labels: Record<string, string> = {
  both: 'Buyer / seller',
  sms: 'Text message',
  represented_by_other: 'Represented elsewhere',
}
export const label = (value: string | null | undefined) =>
  value
    ? labels[value] || value.replace(/_/g, ' ').replace(/^\w/, (char) => char.toUpperCase())
    : '—'
