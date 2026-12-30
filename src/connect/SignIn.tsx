import { portalBase } from './portal-path'
import { durationLabel } from '../domain/connect-client-access'
import { useState, type FormEvent } from 'react'
import { ArrowRight, ChevronLeft, LockKeyhole, Mail } from 'lucide-react'
import { connectApi, errorMessage } from './api'
import { ConnectBrand } from './brand'

const town = new URL('./artwork/small-town.svg', import.meta.url).href

export function SignIn({ onSignedIn, sessionLifetime }: { onSignedIn: () => Promise<void>; sessionLifetime: number }) {
  const [mode, setMode] = useState<'client' | 'agent'>(portalBase() === '/connect/agent' || new URLSearchParams(location.search).get('signin') === 'agent' ? 'agent' : 'client')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [remember, setRemember] = useState(true)
  const [sent, setSent] = useState(false)
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function sendCode(event?: FormEvent) {
    event?.preventDefault()
    setPending(true)
    setError('')
    try {
      await connectApi('/auth/code', { email })
      setCode('')
      setSent(true)
      setStatus('If this address has an active invitation, a code is on its way.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPending(false)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      await connectApi('/auth/verify', { code, remember })
      await onSignedIn()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPending(false)
    }
  }

  function switchMode(value: 'client' | 'agent') {
    if (value === 'client' && portalBase() === '/connect/agent') { window.location.assign('/connect/'); return }
    setMode(value)
    setStatus('')
    setError('')
  }

  return <main className="signin-layout">
    <div className="signin-image">
      <div className="signin-story">
        <ConnectBrand inverse />
        <img className="signin-art" src={town} width="999" height="479" alt="" loading="lazy" decoding="async" />
        <div>
          <p className="signin-kicker">Prime America Real Estate</p>
          <h1>Your next home starts here.</h1>
          <p>Find properties, save your searches, and stay in touch with your Prime America agent.</p>
        </div>
      </div>
    </div>
    <section className="signin-main" aria-label="Connect sign-in">
      <div className="signin-form">
        <div className="signin-mobile-brand"><ConnectBrand /></div>
        <div className="segmented" aria-label="Sign-in type">
          <button type="button" aria-pressed={mode === 'client'} onClick={() => switchMode('client')} disabled={pending}>Client access</button>
          <button type="button" aria-pressed={mode === 'agent'} onClick={() => switchMode('agent')} disabled={pending}>Agent access</button>
        </div>
        {mode === 'agent' ? <>
          <h2>Agent sign-in</h2>
          <p>Open Connect with your Prime America Workspace account.</p>
          <a className="btn primary full" href="/connect/agent/start">Continue with Workspace <ArrowRight size={17} /></a>
        </> : sent ? <>
          <h2>Enter your code</h2>
          <p role="status">{status}</p>
          <form onSubmit={verify}>
            <label htmlFor="connect-code">Six-digit code</label>
            <input key="code" id="connect-code" name="code" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required value={code} autoFocus
              onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
            <label className="signin-remember" htmlFor="connect-remember">
              <input id="connect-remember" type="checkbox" disabled={pending} checked={remember}
                onChange={event => setRemember(event.target.checked)} />
              <span>Keep me signed in on this device</span>
            </label>
            <p className="signin-remember-help">Stay signed in for up to {durationLabel(sessionLifetime)}. Uncheck this on a shared device.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn primary full" disabled={pending}>Sign in <ArrowRight size={17} /></button>
          </form>
          <div className="form-shortcuts">
            <button type="button" className="text-button" onClick={() => { setSent(false); setError('') }} disabled={pending}><ChevronLeft size={15} /> Change email</button>
            <button type="button" className="text-button" onClick={() => void sendCode()} disabled={pending}>Send a new code</button>
          </div>
        </> : <>
          <h2>Welcome to Connect</h2>
          <p>Use the email address your agent invited.</p>
          <p className="signin-returning">Enter a code once, then return on this device without another email.</p>
          <form onSubmit={sendCode}>
            <label htmlFor="connect-email">Email address</label>
            <input key="email" id="connect-email" type="email" name="email" autoComplete="email" placeholder="you@example.com"
              maxLength={254} required value={email} onChange={event => setEmail(event.target.value)} />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn primary full" disabled={pending}><Mail size={18} /> {pending ? 'Requesting code…' : 'Email me a code'}</button>
          </form>
        </>}
        <p className="signin-footnote"><LockKeyhole size={15} /> Private access by invitation</p>
      </div>
    </section>
  </main>
}
