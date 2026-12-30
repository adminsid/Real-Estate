import { useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { formatListingStatus } from '@/domain/listingDisplay'
import { canEditListing } from '@/domain/listingContent'
import { listingRequest } from './listing-resource'
import type { ListingRecord } from './listing-types'

type ReviewAction = 'submit' | 'approve' | 'reject'
const labels: Record<string, string> = { draft: 'Not submitted', pending_review: 'Awaiting broker review', approved: 'Approved', changes_required: 'Changes requested' }

export function ListingReview({ listing, onChanged }: { listing: ListingRecord; onChanged: () => void }) {
  const { user, can } = useAuth()
  const [action, setAction] = useState<'approve' | 'reject' | null>(null)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const manager = !!user && ['admin', 'broker'].includes(user.role)
  const editable = can('listings', 'write') && canEditListing(listing, user)
  const status = listing.approval_status || 'draft'
  const canSubmit = can('listings', 'write') && (manager || listing.createdBy === user?.id) && ['draft', 'changes_required'].includes(status)
  const canReview = manager && can('listings', 'write') && status === 'pending_review'

  async function perform(next: ReviewAction) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await listingRequest(`/api/listings/${encodeURIComponent(listing.id)}/${next}`, { method: 'POST', body: JSON.stringify({ notes: next === 'reject' ? notes.trim() : '' }) })
      setAction(null)
      setNotes('')
      setMessage(next === 'submit' ? 'Sent for broker review.' : next === 'approve' ? 'Broker approval saved. Visitor access is shown below.' : 'Change request saved.')
      onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update broker review.')
    } finally { setBusy(false) }
  }
  return <details className="listing-section" open={status === 'pending_review' || status === 'changes_required' || !!message || !!error || !!action}>
    <summary>Broker review and visitor access · {labels[status] || formatListingStatus(status)}</summary>
    <div className="listing-form">
      <p className="listing-secondary">These settings control who can view the listing. They do not choose the CRM owner or email recipients.</p>
      <dl className="listing-record-facts">
        <div><dt>Broker review</dt><dd>{labels[status] || formatListingStatus(status)}</dd></div>
        <div><dt>Visitor access</dt><dd>{listing.publication_status === 'invite_only' ? 'Invitation only' : formatListingStatus(listing.publication_status)}</dd></div>
      </dl>
      {listing.publication_status === 'public' && status !== 'approved' && <p className="listing-secondary">Public sharing is unavailable until broker approval is saved.</p>}
      {error && <p role="alert" className="listing-notice">{error}</p>}
      {message && <p role="status" className="listing-secondary">{message}</p>}
      <div className="listing-toolbar">
        {canSubmit && <button disabled={busy} className="listing-primary" onClick={() => { void perform('submit') }}>Send for broker review</button>}
        {canReview && <>
          <button disabled={busy} className="listing-primary" onClick={() => { setAction('approve'); setError('') }}>Approve listing</button>
          <button disabled={busy} className="listing-text-button" onClick={() => { setAction('reject'); setError('') }}>Request changes</button>
        </>}
      </div>
      {action && canReview && <form className="listing-form listing-notice" onSubmit={event => { event.preventDefault(); void perform(action) }}>
        {action === 'approve' ? <p>Approve this listing? Public access also requires a Public audience in Inventory.</p> : <label>Changes needed<textarea required value={notes} maxLength={4000} onChange={event => setNotes(event.target.value)} /></label>}
        <div className="listing-toolbar">
          <button disabled={busy || (action === 'reject' && !notes.trim())} className="listing-primary">{busy ? 'Saving…' : action === 'approve' ? 'Confirm approval' : 'Send change request'}</button>
          <button type="button" disabled={busy} className="listing-text-button" onClick={() => setAction(null)}>Cancel</button>
        </div>
      </form>}
      {editable && listing.editUrl && <>
        <p className="listing-secondary">Change Public, Invitation only, or Private access in the Inventory editor. Public listings also require broker approval.</p>
        <a className="listing-text-button" href={listing.editUrl} target="_blank" rel="noreferrer">Open Inventory editor ↗</a>
      </>}
    </div>
  </details>
}
