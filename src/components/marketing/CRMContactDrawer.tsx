import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { CRMContactTags } from '@/components/marketing/CRMContactTags'
import { Link } from 'react-router-dom'
import { Calendar } from 'lucide-react'
import { deviceLink } from '@/domain/contact-links'
import { CRMContactLinks, type OnLaunch } from './CRMContactLinks'
import { CRMPropertyInquiries } from './CRMPropertyInquiries'
import { CRMDialog } from './CRMDialog'
import { useCRMResource } from './useCRMResource'
import { followUpDate } from './CRMContactsList'
import { label, type Contact, type ContactDetail } from './crm-types'

export function ContactFacts({ contact, onLaunch }: { contact: Contact; onLaunch?: OnLaunch }) {
  const email = deviceLink(contact, 'email')
  const call = deviceLink(contact, 'call')
  const phone = call || deviceLink(contact, 'sms')
  return (
    <dl className="crm-info">
      {contact.legal_name && (
        <>
          <dt>Legal name</dt>
          <dd>{contact.legal_name}</dd>
        </>
      )}
      <dt>Email</dt>
      <dd>
        {email ? (
          <a href={email} onClick={() => onLaunch?.({ id: contact.id, channel: 'email' })}>
            {contact.email}
          </a>
        ) : (
          '—'
        )}
      </dd>
      <dt>{phone && !call ? 'Text only' : 'Phone'}</dt>
      <dd>
        {phone ? (
          <a
            href={phone}
            onClick={() => onLaunch?.({ id: contact.id, channel: call ? 'call' : 'sms' })}
          >
            {contact.phone}
          </a>
        ) : (
          '—'
        )}
      </dd>
      {!!contact.restricted?.length && (
        <>
          <dt>Restricted</dt>
          <dd>{contact.restricted.join(', ')}</dd>
        </>
      )}
      <dt>Role</dt>
      <dd>{label(contact.type)}</dd>
      <dt>Assigned agent</dt>
      <dd>{contact.assigned_to_name || '—'}</dd>
    </dl>
  )
}
export function CRMContactDrawer({
  contact: initial,
  onClose,
  onEdit,
  onLog,
  onLaunch,
  onSchedule,
  onComplete,
}: {
  contact: Contact
  onClose: () => void
  onEdit: (contact: Contact) => void
  onLog: (contact: Contact) => void
  onLaunch?: OnLaunch
  onSchedule: (contact: Contact) => void
  onComplete: (contact: Contact) => void
}) {
  const { formatDate } = useWorkspaceDateTime()
  const resource = useCRMResource<ContactDetail>(`/api/contacts/${initial.id}?section=overview`)
  const c = { ...initial, ...resource.data?.contact }
  return (
    <CRMDialog title={`${c.first_name} ${c.last_name}`} drawer onClose={onClose}>
      {resource.loading && (
        <div className="crm-progress" role="status" aria-label="Loading contact details" />
      )}
      {resource.error && (
        <p className="crm-error" role="alert">
          {resource.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <CRMContactLinks contact={c} onLaunch={onLaunch} />
        <button type="button" className="crm-button" onClick={() => onLog(c)}>
          Log contact
        </button>
      </div>
      <ContactFacts contact={c} onLaunch={onLaunch} />
      <CRMPropertyInquiries contact={c} />
      {resource.data && <CRMContactTags contact={c} />}
      <section className="crm-detail-section">
        <div className="flex items-center justify-between">
          <h3>Next follow-up</h3>
          <button
            type="button"
            className="crm-icon"
            aria-label="Schedule follow-up"
            onClick={() => onSchedule(c)}
          >
            <Calendar size={16} />
          </button>
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">{c.next_action || '—'}</p>
        <div className="mt-3 flex items-center justify-between">
          <span className="crm-muted">{followUpDate(c, formatDate)}</span>
          {c.next_follow_up_date && (
            <button type="button" className="crm-button" onClick={() => onComplete(c)}>
              Complete
            </button>
          )}
        </div>
      </section>
      <section className="crm-detail-section">
        <h3>Recent activity</h3>
        {resource.data?.activities.length === 0 && <p className="crm-muted">No activity yet.</p>}
        {resource.data?.activities.slice(0, 3).map((activity) => (
          <div className="crm-activity" key={activity.id}>
            <p>{activity.title}</p>
            <time>{formatDate(activity.occurred_at)}</time>
          </div>
        ))}
      </section>
      <details className="crm-collapse">
        <summary>Contact details</summary>
        <dl className="crm-info">
          <dt>Relationship</dt>
          <dd>{label(c.lifecycle_stage)}</dd>
          <dt>Qualification</dt>
          <dd>{label(c.qualification_status)}</dd>
          <dt>Representation</dt>
          <dd>{label(c.representation_status)}</dd>
          <dt>Source</dt>
          <dd>{c.source === 'deal_outline' ? 'Deal' : label(c.source)}</dd>
        </dl>
        <button
          type="button"
          className="crm-button mt-4"
          onClick={() => onEdit(c)}
          disabled={resource.loading}
        >
          Edit contact
        </button>
      </details>
      <div className="crm-detail-section">
        <Link className="crm-button crm-primary w-full" to={`/marketing/crm/${c.id}`}>
          Open full profile
        </Link>
      </div>
    </CRMDialog>
  )
}
