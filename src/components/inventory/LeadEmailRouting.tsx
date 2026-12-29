import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/utils/api'

type Mode = 'brokerage' | 'listing_agent' | 'custom'
interface Settings {
  mode: Mode
  recipients: string[]
  brokerageEmail: string | null
  listingAgentEmail: string | null
  effectiveRecipients: string[]
  crmAssignment: { kind: 'agent' | 'brokerage_fallback' | 'pending'; name: string | null }
}

export function LeadEmailRouting({ listingId, onShare }: { listingId: string; onShare?: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [mode, setMode] = useState<Mode>('brokerage')
  const [recipients, setRecipients] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const endpoint = `/api/listings/${encodeURIComponent(listingId)}/lead-email-routing`
  const apply = useCallback((data: Settings) => {
    setSettings(data)
    setMode(data.mode)
    setRecipients(data.recipients.join(', '))
  }, [])
  useEffect(() => {
    let active = true
    setSettings(null)
    setError('')
    setMessage('')
    apiFetch<Settings>(endpoint).then(data => { if (active) apply(data) })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Could not load inquiry delivery settings.') })
    return () => { active = false }
  }, [endpoint, attempt, apply])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const saved = await apiFetch<Settings>(endpoint, { method: 'PUT', body: JSON.stringify({ mode, recipients: recipients.split(/[,;\n]+/).map(value => value.trim()).filter(Boolean) }) })
      apply(saved)
      setMessage('Email alert recipients saved. Applies to new inquiries; CRM ownership is unchanged.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save email alert recipients.')
    } finally { setSaving(false) }
  }
  const dirty = settings && (mode !== settings.mode || (mode === 'custom' && recipients !== settings.recipients.join(', ')))
  return <section className="listing-section no-print" aria-label="Inquiry delivery">
    <h2>Where inquiries go</h2>
    {error && <p role="alert" className="listing-notice">{error}</p>}
    {!settings ? <>
      <p className="listing-secondary">{error ? 'Settings could not be loaded.' : 'Loading inquiry delivery…'}</p>
      {error && <button className="listing-text-button" onClick={() => setAttempt(value => value + 1)}>Retry loading settings</button>}
    </> : <>
      <h3>CRM contact owner</h3>
      <p className="listing-secondary">{settings.crmAssignment.kind === 'agent'
        ? `Listing-agent link: ${settings.crmAssignment.name || 'the linked listing agent'} receives the contact in CRM.`
        : settings.crmAssignment.kind === 'brokerage_fallback'
          ? `Listing-agent link: ${settings.crmAssignment.name || 'an active broker'} receives the contact in CRM for brokerage follow-up. The displayed listing agent has no linked active Workspace profile.`
          : 'Inquiries are saved for brokerage review until an active broker is available.'}</p>
      <p className="listing-secondary">To receive new contacts in your own CRM, share your “My branded link”. Email recipients below are separate from the CRM owner.</p>
      {onShare && <button className="listing-text-button" onClick={onShare}>Choose a sharing link</button>}
      <h3>Email alerts</h3>
      <p className="listing-secondary">Saved email recipients: <strong>{settings.effectiveRecipients.join(', ') || 'No email destination configured'}</strong></p>
      {settings.mode === 'listing_agent' && !settings.listingAgentEmail && <p className="listing-secondary">The listing agent is unavailable, so alerts use the brokerage email.</p>}
      <form onSubmit={save} className="listing-form">
        <label>Send email alerts to
          <select disabled={saving} value={mode} onChange={event => { setMode(event.target.value as Mode); setMessage('') }}>
            <option value="brokerage">Brokerage{settings.brokerageEmail ? ` — ${settings.brokerageEmail}` : ''}</option>
            <option value="listing_agent" disabled={!settings.listingAgentEmail}>{settings.listingAgentEmail ? `Listing agent — ${settings.listingAgentEmail}` : 'Listing agent — no linked Workspace email'}</option>
            <option value="custom">Custom email addresses</option>
          </select>
        </label>
        {mode === 'custom' && <label>Recipient email addresses
          <textarea required disabled={saving} value={recipients} onChange={event => { setRecipients(event.target.value); setMessage('') }} rows={2} placeholder="agent@example.com, team@example.com" />
          <small className="listing-secondary">Up to 10 addresses, separated by commas or new lines.</small>
        </label>}
        {dirty && <p role="status" className="listing-secondary">Unsaved changes. The saved recipients above remain active until you save.</p>}
        <div><button disabled={saving || !dirty} className="listing-primary">{saving ? 'Saving…' : 'Save email recipients'}</button></div>
        {message && <p role="status" className="listing-secondary">{message}</p>}
      </form>
    </>}
  </section>
}
