import { CRMContactLinks, type OnLaunch } from './CRMContactLinks'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { workspaceDateTime } from '@/utils/workspace-date-time'
import { CRMPropertyInquiries } from './CRMPropertyInquiries'
import { Check, MoreHorizontal } from 'lucide-react'
import { getDaysUntilDate } from '@/utils/date'
import type { Contact, ContactView } from './crm-types'
import { label } from './crm-types'

export function followUpDate(contact: Contact, formatDate = workspaceDateTime().formatDate) {
  const days = getDaysUntilDate(contact.next_follow_up_date)
  if (days === 0) return 'Today'
  if (days !== null && days < 0) return `${Math.abs(days)}d overdue`
  return contact.next_follow_up_date ? formatDate(contact.next_follow_up_date.slice(0, 10)) : '—'
}
export function CRMContactsList({
  contacts,
  today = false,
  showTags = false,
  view,
  management,
  selected,
  onSelect,
  onSelectAll,
  onOpen,
  onMore,
  onComplete,
  onLaunch,
}: {
  contacts: Contact[]
  today?: boolean
  showTags?: boolean
  view: ContactView
  management: boolean
  selected: Set<string>
  onSelect: (id: string, checked: boolean) => void
  onSelectAll: (checked: boolean) => void
  onOpen: (contact: Contact) => void
  onMore: (contact: Contact) => void
  onComplete: (contact: Contact) => void
  onLaunch?: OnLaunch
}) {
  const { formatDate } = useWorkspaceDateTime()
  const actions = (contact: Contact, mobile = false) => (
    <div>
      {!mobile && <CRMContactLinks contact={contact} compact onLaunch={onLaunch} />}
      {today && (
        <button
          type="button"
          className="crm-icon text-emerald-700"
          onClick={() => onComplete(contact)}
          title="Complete follow-up"
          aria-label={`Complete follow-up for ${contact.first_name}`}
        >
          <Check size={17} />
        </button>
      )}
      <button
        type="button"
        className="crm-icon"
        aria-label={`Actions for ${contact.first_name} ${contact.last_name}`}
        onClick={() => onMore(contact)}
      >
        <MoreHorizontal size={18} />
      </button>
    </div>
  )
  const stage = (contact: Contact) =>
    view === 'deal_contacts' ? (
      <span className="crm-clip" title={contact.linked_deals?.[0]?.name}>
        {contact.linked_deals?.[0]?.name || label(contact.type)}
      </span>
    ) : (
      <span className="crm-badge">{label(contact.qualification_status)}</span>
    )
  return (
    <>
      <div className="crm-table-shell">
        <table
          className={showTags ? 'crm-table crm-table-with-tags' : 'crm-table'}
          aria-label={today ? 'Follow-ups' : 'Contacts'}
        >
          <colgroup>
            <col style={{ width: 42 }} />
            <col />
            {!today && <col style={{ width: view === 'deal_contacts' ? 180 : 126 }} />}
            <col style={{ width: today ? '34%' : 176 }} />
            {showTags && <col style={{ width: 140 }} />}
            {management && <col className="crm-owner-column" style={{ width: 126 }} />}
            <col style={{ width: today ? 204 : 168 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <input
                  aria-label="Select all contacts on this page"
                  type="checkbox"
                  checked={
                    contacts.length > 0 && contacts.every((contact) => selected.has(contact.id))
                  }
                  onChange={(event) => onSelectAll(event.target.checked)}
                />
              </th>
              <th>Contact</th>
              {!today && <th>{view === 'deal_contacts' ? 'Deal' : 'Stage'}</th>}
              <th>{today ? 'Follow-up' : 'Next follow-up'}</th>
              {showTags && <th>Tags</th>}
              {management && <th className="crm-owner-column">Assigned agent</th>}
              <th className="crm-row-actions">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {contacts.map((contact) => (
              <tr key={contact.id}>
                <td>
                  <input
                    aria-label={`Select ${contact.first_name} ${contact.last_name}`}
                    type="checkbox"
                    checked={selected.has(contact.id)}
                    onChange={(event) => onSelect(contact.id, event.target.checked)}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="crm-name crm-clip text-left"
                    onClick={() => onOpen(contact)}
                  >
                    {contact.first_name} {contact.last_name}
                  </button>
                  <span className="crm-muted crm-clip">
                    {today ? label(contact.type) : contact.email || contact.phone || '—'}
                  </span>
                  <CRMPropertyInquiries contact={contact} compact />
                </td>
                {!today && <td>{stage(contact)}</td>}
                <td>
                  <button
                    type="button"
                    className="block w-full min-w-0 text-left"
                    onClick={() => onOpen(contact)}
                    title={contact.next_action || undefined}
                  >
                    <span className="crm-clip">{contact.next_action || '—'}</span>
                    <span
                      className={`crm-muted ${(getDaysUntilDate(contact.next_follow_up_date) ?? 0) < 0 ? 'crm-overdue' : ''}`}
                    >
                      {followUpDate(contact, formatDate)}
                    </span>
                  </button>
                </td>
                {showTags && (
                  <td>
                    <span className="crm-clip text-xs" title={contact.tags.join(', ')}>
                      {contact.tags.slice(0, 2).join(', ') || '—'}
                      {contact.tags.length > 2 ? ` +${contact.tags.length - 2}` : ''}
                    </span>
                  </td>
                )}
                {management && (
                  <td className="crm-owner-column">
                    <span className="crm-clip">{contact.assigned_to_name || '—'}</span>
                  </td>
                )}
                <td className="crm-row-actions">{actions(contact)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="crm-cards">
        {contacts.map((contact) => (
          <article key={contact.id}>
            <div className="crm-card-top">
              <input
                className="mt-1"
                aria-label={`Select ${contact.first_name} ${contact.last_name}`}
                type="checkbox"
                checked={selected.has(contact.id)}
                onChange={(event) => onSelect(contact.id, event.target.checked)}
              />
              <div className="crm-card-body">
                <button
                  type="button"
                  className="crm-name crm-clip text-left"
                  onClick={() => onOpen(contact)}
                >
                  {contact.first_name} {contact.last_name}
                </button>
                <span className="crm-muted crm-clip">
                  {view === 'deal_contacts'
                    ? contact.linked_deals?.[0]?.name
                    : contact.email || contact.phone || label(contact.type)}
                </span>
                <CRMPropertyInquiries contact={contact} compact />
              </div>
              <div className="flex">{actions(contact, true)}</div>
            </div>
            <CRMContactLinks contact={contact} onLaunch={onLaunch} />
            {showTags && contact.tags.length > 0 && (
              <p className="crm-caption crm-clip mt-2" title={contact.tags.join(', ')}>
                {contact.tags.join(', ')}
              </p>
            )}
            <button
              type="button"
              onClick={() => onOpen(contact)}
              className="crm-card-followup w-full text-left"
            >
              <span className="crm-clip text-xs text-gray-500">{contact.next_action || '—'}</span>
              <span className="shrink-0 text-xs text-gray-500">
                {followUpDate(contact, formatDate)}
              </span>
            </button>
          </article>
        ))}
      </div>
    </>
  )
}
