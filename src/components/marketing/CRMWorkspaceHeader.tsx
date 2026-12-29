import { Calendar, Clock, Inbox, Users } from 'lucide-react'
import type { CRMArea } from './crm-types'
const areas = [
  { id: 'today', label: 'Today', icon: Clock },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'inquiries', label: 'Inquiries', icon: Inbox },
  { id: 'showings', label: 'Showings', icon: Calendar },
] as const
export function CRMWorkspaceHeader({
  area,
  onChange,
}: {
  area: CRMArea
  onChange: (area: CRMArea) => void
}) {
  return (
    <nav aria-label="CRM areas" className="crm-nav">
      {areas.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-current={area === item.id ? 'page' : undefined}
          onClick={() => onChange(item.id)}
        >
          <item.icon size={16} />
          {item.label}
        </button>
      ))}
    </nav>
  )
}
