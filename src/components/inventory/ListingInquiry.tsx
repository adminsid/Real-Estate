import { useRef, useState } from 'react'
import { ListingDialog } from './ListingDialog'
import { listingRequest } from './listing-resource'
import { listingPresentation } from '@/domain/listingContent'
import type { ListingRecord } from './listing-types'
export function ListingInquiry({
  listing,
  sharedBy,
  shareCode,
  onClose,
}: {
  listing: ListingRecord
  sharedBy?: string | null
  shareCode?: string | null
  onClose: () => void
}) {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    notes: '',
    marketingConsent: false,
  })
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [sent, setSent] = useState(false)
  const id = useRef(crypto.randomUUID())
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await listingRequest('/api/public/lead', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          listingId: listing.id,
          sharedBy: sharedBy || undefined,
          shareCode: shareCode || undefined,
          inquiryId: id.current,
        }),
      })
      setSent(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send inquiry.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <ListingDialog
      title={sent ? 'Inquiry received' : listingPresentation(listing).inquiryTitle}
      onClose={onClose}
      busy={busy}
    >
      {sent ? (
        <div className="listing-success">
          <p>Your inquiry has been received. The responsible agent will follow up with you.</p>
          <p className="listing-secondary">
            A showing is confirmed only after the agent agrees on a time.
          </p>
          <button className="listing-primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="listing-form" onSubmit={submit}>
          {error && (
            <p role="alert" className="listing-notice">
              {error}
            </p>
          )}
          <div className="listing-form-row">
            <label>
              First name
              <input
                required
                autoComplete="given-name"
                maxLength={100}
                value={form.first_name}
                onChange={(event) => setForm({ ...form, first_name: event.target.value })}
              />
            </label>
            <label>
              Last name
              <input
                required
                autoComplete="family-name"
                maxLength={100}
                value={form.last_name}
                onChange={(event) => setForm({ ...form, last_name: event.target.value })}
              />
            </label>
          </div>
          <label>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              maxLength={254}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </label>
          <label>
            Phone <small>Optional</small>
            <input
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </label>
          <label>
            Message <small>Optional</small>
            <textarea
              rows={3}
              maxLength={4000}
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
            />
          </label>
          <p className="listing-secondary">
            Your contact details will be used to respond to this property inquiry.
          </p>
          <label className="listing-check">
            <input
              type="checkbox"
              checked={form.marketingConsent}
              onChange={(event) => setForm({ ...form, marketingConsent: event.target.checked })}
            />
            I would also like to receive marketing emails. Optional.
          </label>
          <footer>
            <button className="listing-text-button" type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="listing-primary" disabled={busy}>
              {busy ? 'Sending…' : 'Send inquiry'}
            </button>
          </footer>
        </form>
      )}
    </ListingDialog>
  )
}
