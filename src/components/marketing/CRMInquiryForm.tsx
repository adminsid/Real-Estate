import { useEffect, useState } from 'react'
import { apiFetch } from '@/utils/api'
import { CRMDialog } from './CRMDialog'
import { useCRMResource, useCRMSearch } from './useCRMResource'
import { newYorkInstant, wallTime } from './crm-showing-time'
import type { InquiryContact, InquiryListing, Showing } from './crm-inquiries-types'

export function CRMInquiryForm({
  kind,
  listing,
  contact,
  attendeeRole = 'buyer',
  onClose,
  onSaved,
}: {
  kind: 'inquiry' | 'scheduled' | 'completed'
  listing?: InquiryListing
  contact?: InquiryContact
  attendeeRole?: string
  onClose: () => void
  onSaved: () => void
}) {
  const [search, setSearch] = useState(''),
    [isNew, setIsNew] = useState(false)
  const debounced = useCRMSearch(search)
  const contacts = useCRMResource<{ contacts: InquiryContact[] }>(
    !contact && !isNew ? `/api/contacts?limit=15&q=${encodeURIComponent(debounced)}` : null
  )
  const [options, setOptions] = useState<InquiryListing[]>([]),
    [listingError, setListingError] = useState('')
  useEffect(() => {
    if (listing) return
    const controller = new AbortController()
    void fetch('/api/listings', { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load properties.')
        const data = await response.json()
        const rows = data.listings || data.data || data
        if (!Array.isArray(rows)) throw new Error('Unable to load properties.')
        if (!controller.signal.aborted) setOptions(rows)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setListingError(error.message)
      })
    return () => controller.abort()
  }, [listing?.id])
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [requestId] = useState(() => crypto.randomUUID())
  return (
    <CRMDialog
      title={
        kind === 'inquiry'
          ? 'Add inquiry'
          : kind === 'completed'
            ? 'Record completed showing'
            : 'Schedule showing'
      }
      busy={busy}
      onClose={onClose}
    >
      <form
        className="crm-form crm-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          const f = new FormData(event.currentTarget)
          try {
            const shownAt =
              kind === 'inquiry' ? undefined : newYorkInstant(String(f.get('shownAt')))
            await apiFetch('/api/listing-inquiries', {
              method: 'POST',
              body: JSON.stringify({
                requestId,
                contactId: contact?.id || (isNew ? '' : f.get('contactId')),
                listingId: listing?.id || f.get('listingId'),
                firstName: f.get('firstName'),
                lastName: f.get('lastName'),
                email: f.get('email'),
                phone: f.get('phone'),
                attendeeRole: f.get('attendeeRole'),
                shownAt,
                status: kind === 'inquiry' ? undefined : kind,
                feedback: f.get('feedback'),
              }),
            })
            contacts.refresh()
            onSaved()
          } catch (error) {
            setError(error instanceof Error ? error.message : 'Unable to save.')
          } finally {
            setBusy(false)
          }
        }}
      >
        {contact ? (
          <p className="text-sm font-medium">
            {contact.first_name} {contact.last_name}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="crm-muted">Person</span>
              <button
                type="button"
                className="text-xs text-blue-700"
                onClick={() => setIsNew((value) => !value)}
              >
                {isNew ? 'Choose existing contact' : 'New contact'}
              </button>
            </div>
            {isNew ? (
              <div className="crm-form-grid">
                {[
                  ['firstName', 'First name'],
                  ['lastName', 'Last name'],
                  ['email', 'Email'],
                  ['phone', 'Phone'],
                ].map(([name, title]) => (
                  <label key={name}>
                    {title}
                    <input
                      name={name}
                      type={name === 'email' ? 'email' : name === 'phone' ? 'tel' : 'text'}
                      required={name === 'firstName'}
                      className="crm-field"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <>
                <input
                  className="crm-field"
                  aria-label="Find contact"
                  placeholder="Search name, email or phone"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <select aria-label="Contact" name="contactId" required className="crm-field">
                  <option value="">Choose contact</option>
                  {contacts.data?.contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.first_name} {c.last_name}
                      {c.email ? ` · ${c.email}` : ''}
                    </option>
                  ))}
                </select>
                {contacts.error && (
                  <p role="alert" className="crm-error">
                    {contacts.error}
                  </p>
                )}
              </>
            )}
          </>
        )}
        {listing ? (
          <p className="text-sm text-gray-500">{listing.name || listing.address || listing.id}</p>
        ) : (
          <label>
            Property
            <select name="listingId" required className="crm-field">
              <option value="">Choose listing</option>
              {options.map((l) => (
                <option value={l.id} key={l.id}>
                  {l.name || l.address || l.id}
                </option>
              ))}
            </select>
            {listingError && (
              <span role="alert" className="crm-error">
                {listingError}
              </span>
            )}
          </label>
        )}
        {kind !== 'inquiry' && (
          <label>
            Date & time · New York
            <input required name="shownAt" type="datetime-local" className="crm-field" />
          </label>
        )}
        <details className="crm-collapse">
          <summary>More details</summary>
          <label>
            Role
            <select name="attendeeRole" className="crm-field" defaultValue={attendeeRole}>
              <option value="buyer">Buyer</option>
              <option value="renter">Renter</option>
              <option value="outside_agent">Outside agent</option>
            </select>
          </label>
          {kind !== 'inquiry' && (
            <label className="mt-3">
              Notes
              <textarea className="crm-field" name="feedback" rows={3} />
            </label>
          )}
        </details>
        {error && (
          <p role="alert" className="crm-error">
            {error}
          </p>
        )}
        <div className="crm-form-actions">
          <button type="button" className="crm-button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button disabled={busy} className="crm-button crm-primary">
            {busy
              ? 'Saving…'
              : kind === 'inquiry'
                ? 'Save inquiry'
                : kind === 'scheduled'
                  ? 'Schedule showing'
                  : 'Save showing'}
          </button>
        </div>
      </form>
    </CRMDialog>
  )
}

export function CRMShowingForm({
  showing,
  onClose,
  onSaved,
}: {
  showing: Showing
  onClose: () => void
  onSaved: () => void
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <CRMDialog title="Update showing" busy={busy} onClose={onClose}>
      <form
        className="crm-form crm-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          const f = new FormData(event.currentTarget)
          try {
            await apiFetch(`/api/inquiry-showings/${encodeURIComponent(showing.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({
                status: f.get('status'),
                shownAt: newYorkInstant(String(f.get('shownAt'))),
                feedback: f.get('feedback'),
              }),
            })
            onSaved()
          } catch (error) {
            setError(error instanceof Error ? error.message : 'Unable to update showing.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <p className="text-sm">
          {showing.first_name} {showing.last_name}
          <span className="block text-xs text-gray-500 mt-1">{showing.listing_address}</span>
        </p>
        <label>
          Status
          <select name="status" defaultValue={showing.status} className="crm-field">
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="canceled">Canceled</option>
            <option value="no_show">No-show</option>
          </select>
        </label>
        <label>
          Date & time · New York
          <input
            required
            type="datetime-local"
            name="shownAt"
            defaultValue={wallTime(showing.shown_at)}
            className="crm-field"
          />
        </label>
        <label>
          Feedback
          <textarea
            name="feedback"
            rows={3}
            defaultValue={showing.feedback || ''}
            className="crm-field"
          />
        </label>
        {error && (
          <p role="alert" className="crm-error">
            {error}
          </p>
        )}
        <div className="crm-form-actions">
          <button type="button" className="crm-button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button disabled={busy} className="crm-button crm-primary">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </CRMDialog>
  )
}
