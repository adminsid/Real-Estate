import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CalendarDays, MessageCircle, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { connectApi, errorMessage, firstName, initials } from './api'

export interface ConnectProperty {
  source: string
  id: string
  address: string
  url: string
}

interface ListingNote {
  note: string
  revision: string | null
}

export function ListingActions({ property, agent, onClose }: {
  property: ConnectProperty
  agent: string
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const endpoint = '/listing-notes/' + property.source + '/' + property.id
  const [saved, setSaved] = useState<ListingNote | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    dialog.current?.showModal()
    void connectApi<ListingNote>(endpoint, undefined, controller.signal).then(value => {
      if (controller.signal.aborted) return
      setSaved(value)
      setDraft(value.note)
      setLoading(false)
    }).catch(err => {
      if (controller.signal.aborted) return
      setError(errorMessage(err))
      setLoading(false)
    })
    return () => controller.abort()
  }, [endpoint])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!saved || busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const value = await connectApi<ListingNote>(endpoint, { note: draft, revision: saved.revision })
      setSaved(value)
      setDraft(value.note)
      setStatus(value.note ? 'Note saved.' : 'Note removed.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const messageState = (request: string) => ({
    listingDraft: 'Hi ' + firstName(agent) + ', ' + request + ' ' + property.address + '.\n' + property.url,
  })

  return <dialog ref={dialog} className="connect-listing-dialog" aria-labelledby="connect-listing-actions-title" onClose={onClose}>
    <header className="connect-listing-dialog-heading">
      <div><h2 id="connect-listing-actions-title">Connect actions</h2><p>{property.address}</p></div>
      <button type="button" className="icon-button" aria-label="Close Connect actions" onClick={() => dialog.current?.close()}><X size={20} /></button>
    </header>
    <div className="connect-listing-dialog-body">
      <form className="connect-listing-note" onSubmit={event => void save(event)}>
        <label htmlFor="connect-private-note">My notes</label>
        <p id="connect-note-help" className="muted">Private to your Connect account.</p>
        {loading && <p role="status">Loading your note…</p>}
        {saved && <>
          <textarea id="connect-private-note" aria-describedby="connect-note-help" value={draft}
            onChange={event => { setDraft(event.target.value); setStatus('') }} maxLength={2000} rows={4}
            placeholder="What stood out? What would you check on a visit?" />
          <div className="connect-note-footer">
            <button className="btn" type="submit" disabled={busy || draft.trim() === saved.note}>{busy ? 'Saving…' : 'Save note'}</button>
            <span role="status">{status}</span>
          </div>
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
      <section className="connect-listing-agent" aria-label="Your agent">
        <div className="agent-identity"><span className="avatar">{initials(agent)}</span><div><strong>{agent}</strong><p>Your Prime America agent</p></div></div>
        <div className="connect-listing-links">
          <Link className="btn secondary" to="/connect/messages" state={messageState('I have a question about')}><MessageCircle size={16} /> Ask about this property</Link>
          <Link className="btn secondary" to="/connect/messages" state={messageState('I’d like to plan a viewing for')}><CalendarDays size={16} /> Plan a viewing</Link>
        </div>
      </section>
    </div>
  </dialog>
}
