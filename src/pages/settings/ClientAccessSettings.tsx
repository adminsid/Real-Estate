import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/utils/api'
import {
  CLIENT_ACCESS_PROFILES, CODE_LIFETIMES, DEFAULT_CLIENT_ACCESS, INACTIVITY_LIMITS,
  SESSION_LIFETIMES, SESSION_LIMITS, durationLabel, type ClientAccessPolicy,
} from '@/domain/connect-client-access'
import './client-access.css'

interface PolicyResponse { policy: ClientAccessPolicy; version: number; canEdit: boolean }
interface ClientSession {
  id: string; contactId: string; name: string; email: string; device: string
  createdAt: number; lastSeenAt: number; expiresAt: number; remembered: number
}
interface SessionsResponse { sessions: ClientSession[]; more: boolean; canEdit: boolean }
type Profile = 'recommended' | 'maximum' | 'custom'
const profileFor = (policy: ClientAccessPolicy): Profile => {
  for (const profile of ['recommended', 'maximum'] as const) {
    if (Object.entries(CLIENT_ACCESS_PROFILES[profile]).every(([key, value]) => policy[key as keyof ClientAccessPolicy] === value)) return profile
  }
  return 'custom'
}

function PolicySummary({ policy }: { policy: ClientAccessPolicy }) {
  return <dl className="client-access-summary">
    <dt>Code expires</dt><dd>{durationLabel(policy.codeLifetime)}</dd>
    <dt>Inactivity</dt><dd>{durationLabel(policy.inactivity)}</dd>
    <dt>Sign in again</dt><dd>{durationLabel(policy.sessionLifetime)}</dd>
    <dt>Sessions per client</dt><dd>{policy.sessionLimit || 'Unlimited'}</dd>
    <dt>On resend</dt><dd>{policy.expireOnResend ? 'Expire old codes' : 'Keep old codes'}</dd>
  </dl>
}

export function ClientAccessSettings() {
  const formatDateTime = (date: Date) => date.toLocaleString()
  const [tab, setTab] = useState<'settings' | 'sessions'>('settings')
  const [saved, setSaved] = useState<PolicyResponse | null>(null)
  const [draft, setDraft] = useState<ClientAccessPolicy>({ ...DEFAULT_CLIENT_ACCESS })
  const [profile, setProfile] = useState<Profile>('custom')
  const [sessions, setSessions] = useState<SessionsResponse | null>(null)
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadPolicy = useCallback(async (signal?: AbortSignal) => {
    const response = await apiFetch<PolicyResponse>('/api/connect/client-access', { signal })
    if (signal?.aborted) return
    setError(''); setSaved(response); setDraft(response.policy); setProfile(profileFor(response.policy))
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void loadPolicy(controller.signal).catch(err => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load client access.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [loadPolicy])

  useEffect(() => {
    if (tab !== 'sessions') return
    const controller = new AbortController()
    setSessions(null); setError('')
    const timer = setTimeout(() => {
      void apiFetch<SessionsResponse>('/api/connect/client-sessions?' + new URLSearchParams({ q: query, offset: String(offset) }), { signal: controller.signal })
        .then(result => { if (!controller.signal.aborted) setSessions(result) })
        .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load client sessions.') })
    }, query ? 250 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [tab, query, offset, refresh])

  function change<K extends keyof ClientAccessPolicy>(key: K, value: ClientAccessPolicy[K]) {
    setDraft(current => ({ ...current, [key]: value })); setProfile('custom'); setMessage('')
  }
  async function save() {
    if (!saved) return
    setPending('save'); setError(''); setMessage('')
    try {
      const response = await apiFetch<PolicyResponse>('/api/connect/client-access', {
        method: 'POST', body: JSON.stringify({ ...draft, version: saved.version }),
      })
      setSaved(response); setDraft(response.policy); setProfile(profileFor(response.policy))
      setMessage('Client access settings saved.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save client access.') }
    finally { setPending('') }
  }
  async function endSession(session: ClientSession, all: boolean) {
    setPending(session.id); setError(''); setMessage('')
    try {
      await apiFetch('/api/connect/client-sessions', { method: 'POST', body: JSON.stringify({
        action: all ? 'end_client' : 'end_session', id: all ? session.contactId : session.id,
      }) })
      setMessage(all ? `All sessions ended for ${session.name}.` : `Session ended for ${session.name}.`)
      setRefresh(value => value + 1)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not end the session.') }
    finally { setPending('') }
  }
  const dirty = saved && Object.entries(draft).some(([key, value]) => saved.policy[key as keyof ClientAccessPolicy] !== value)
  return <section className="client-access-settings">
    <header><h2>Client access</h2><p>Manage how clients sign in and how long their access lasts.</p></header>
    <nav className="client-access-tabs" aria-label="Client access sections">
      <button type="button" aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => { setTab('settings'); setError(''); setMessage('') }}>Settings</button>
      <button type="button" aria-current={tab === 'sessions' ? 'page' : undefined} onClick={() => { setTab('sessions'); setError(''); setMessage('') }}>Sessions manager</button>
    </nav>
    {error && <p className="client-access-error" role="alert">{error} <button type="button" onClick={() => { void loadPolicy().catch(() => undefined); setRefresh(value => value + 1) }}>Reload</button></p>}
    {message && <p role="status" className="client-access-message">{message}</p>}
    {loading ? <p role="status">Loading client access…</p> : tab === 'settings' ? <>
      <fieldset disabled={!saved?.canEdit || Boolean(pending)}>
        <legend>Security profile</legend>
        <p>Choose a starting point, then adjust the settings below. Changes apply after you save.</p>
        <div className="client-access-profiles">
          {([
            ['recommended', 'Recommended', 'Everyday collaboration.', CLIENT_ACCESS_PROFILES.recommended],
            ['maximum', 'Maximum Security', 'More frequent sign-ins.', CLIENT_ACCESS_PROFILES.maximum],
            ['custom', 'Custom', 'Your own settings.', draft],
          ] as const).map(([id, name, description, policy]) => <label key={id} className={profile === id ? 'selected' : ''}>
            <div className="client-access-profile-title"><input type="radio" name="client-security-profile" value={id} checked={profile === id} onChange={() => {
              setProfile(id); if (id !== 'custom') setDraft({ ...policy }); setMessage('')
            }} /><span><strong>{name}</strong><small>{description}</small></span></div>
            <PolicySummary policy={policy} />
          </label>)}
        </div>
      </fieldset>
      <fieldset disabled={!saved?.canEdit || Boolean(pending)}>
        <legend>Login codes</legend><p>Manage code expiration and replacement codes.</p>
        <div className="client-access-panel">
          <label className="client-access-field"><span>Code lifetime<small>Time to use a delivered code.</small></span>
            <select value={draft.codeLifetime} onChange={event => change('codeLifetime', Number(event.target.value))}>
              {CODE_LIFETIMES.map(value => <option key={value} value={value}>{durationLabel(value)}{value === 43200 ? ' (Legacy)' : ''}</option>)}
            </select>
          </label>
          <label className="client-access-field"><span>Expire earlier codes on resend<small>After the replacement email is sent successfully.</small></span>
            <input type="checkbox" checked={draft.expireOnResend} onChange={event => change('expireOnResend', event.target.checked)} />
          </label>
        </div>
      </fieldset>
      <fieldset disabled={!saved?.canEdit || Boolean(pending)}>
        <legend>Client sessions</legend><p>Set how long clients stay signed in and how many sessions they can use.</p>
        <div className="client-access-panel">
          <label className="client-access-field"><span>Sign out after inactivity<small>Resets when clients use the portal.</small></span>
            <select value={draft.inactivity} onChange={event => change('inactivity', Number(event.target.value))}>
              {INACTIVITY_LIMITS.map(value => <option key={value} value={value}>{durationLabel(value)}</option>)}
            </select>
          </label>
          <label className="client-access-field"><span>Require sign-in again after<small>Time since sign-in, even with regular use.</small></span>
            <select value={draft.sessionLifetime} onChange={event => change('sessionLifetime', Number(event.target.value))}>
              {SESSION_LIFETIMES.map(value => <option key={value} value={value}>{durationLabel(value)}</option>)}
            </select>
          </label>
          <label className="client-access-field"><span>Session limit per client<small>At the limit, a new sign-in ends the oldest session.</small></span>
            <select value={draft.sessionLimit} onChange={event => change('sessionLimit', Number(event.target.value))}>
              {SESSION_LIMITS.map(value => <option key={value} value={value}>{value || 'Unlimited'}</option>)}
            </select>
          </label>
        </div>
      </fieldset>
      <p className="client-access-note">Codes are used once per sign-in. Remembered devices return without another email until their session ends. New sign-ins use the saved duration; shorter timeouts also apply to current sessions.</p>
      <div className="client-access-actions"><button type="button" className="client-access-primary" disabled={!saved?.canEdit || !dirty || Boolean(pending)} onClick={() => void save()}>{pending === 'save' ? 'Saving…' : 'Save settings'}</button>
        <button type="button" disabled={!dirty || Boolean(pending)} onClick={() => { if (saved) { setDraft(saved.policy); setProfile(profileFor(saved.policy)); setMessage('') } }}>Discard changes</button></div>
    </> : <>
      <div className="client-access-session-tools"><label>Search client sessions<input type="search" value={query} placeholder="Client name or email" onChange={event => { setQuery(event.target.value); setOffset(0) }} /></label><button type="button" disabled={Boolean(pending)} onClick={() => setRefresh(value => value + 1)}>Refresh</button></div>
      <p className="client-access-note">End a saved session to require a new email code on that device. Ending sessions keeps the client's invitation and records.</p>
      {!sessions ? !error && <p role="status">Loading client sessions…</p> : sessions.sessions.length === 0 ? <p className="client-access-panel">No active client sessions found.</p> : <div className="client-access-session-list">{sessions.sessions.map(session => <article className="client-access-panel" key={session.id}>
        <div><h3>{session.name}</h3><p>{session.email}</p><p>{session.device} · {session.remembered ? 'Remembered device' : 'Temporary session'}</p></div>
        <dl><dt>Signed in</dt><dd>{formatDateTime(new Date(session.createdAt * 1000))}</dd><dt>Last used</dt><dd>{formatDateTime(new Date(session.lastSeenAt * 1000))}</dd><dt>Sign-in expires</dt><dd>{formatDateTime(new Date(session.expiresAt * 1000))}</dd></dl>
        {sessions.canEdit && <div className="client-access-actions"><button type="button" disabled={Boolean(pending)} onClick={() => void endSession(session, false)}>End this session</button><button type="button" disabled={Boolean(pending)} onClick={() => void endSession(session, true)}>End all sessions for {session.name}</button></div>}
      </article>)}</div>}
      {(offset > 0 || sessions?.more) && <div className="client-access-actions"><button type="button" disabled={offset === 0 || !sessions || Boolean(pending)} onClick={() => setOffset(value => Math.max(0, value - 50))}>Previous page</button><button type="button" disabled={!sessions?.more || Boolean(pending)} onClick={() => setOffset(value => value + 50)}>Next page</button></div>}
    </>}
  </section>
}
