import { Link } from 'react-router-dom'
import type { Contact } from './crm-types'

export function CRMPropertyInquiries({ contact, compact = false }: { contact: Contact; compact?: boolean }) {
  const inquiries = contact.listing_inquiries || []
  if (!inquiries.length) return null
  if (compact) return <span className="crm-muted crm-clip" title={inquiries.map(item => item.listing_address || item.listing_id).join('; ')}>
    Property inquiry: {inquiries[0].listing_address || inquiries[0].listing_id}{inquiries.length > 1 ? ' + more' : ''}
  </span>
  return <section className="crm-detail-section" aria-label="Property inquiries">
    <h3>Property inquiries</h3>
    <ul className="space-y-2">
      {inquiries.map(item => <li key={item.listing_id}>
        <Link className="text-sm text-blue-700 break-words" to={`/inventory/listings/${encodeURIComponent(item.listing_id)}`}>
          {item.listing_address || `Listing ${item.listing_id}`}
        </Link>
      </li>)}
    </ul>
    {inquiries.length >= 10 && <Link className="text-xs text-blue-700" to={`/marketing/crm/${encodeURIComponent(contact.id)}?tab=related`}>View all property inquiries</Link>}
  </section>
}
