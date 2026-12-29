import { searchReturnTarget } from './search-return'
import { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Link, NavLink, Navigate } from './navigation'
import { portalBase, portalPath } from './portal-path'
import { ArrowRight, Bookmark, Building2, DoorOpen, FileText, Home, LogOut, MessageCircle, Search, UsersRound } from 'lucide-react'
import { ConnectBrand } from './brand'
import { SignIn } from './SignIn'
import { People, PersonDetail } from './People'
import { Conversation } from './Conversation'
import { SavedSearches } from './PropertySearch'
import { HomeFeed, SavedPage } from './Feed'
import { Documents } from './Documents'
import { AgentOverview } from './AgentOverview'
import { ClientDetails } from './ClientDetails'
import { connectApi, errorMessage, firstName, initials, type ConnectSession, type SavedSearch } from './api'
import './connect.css'

const houseSearching = new URL('./artwork/house-searching.svg', import.meta.url).href
const teamCollaboration = new URL('./artwork/team-collaboration.svg', import.meta.url).href

const clientGoal: Record<string, string> = {
  buyer: 'Buying a home', seller: 'Selling a home', renter: 'Renting a home', tenant: 'Renting a home',
  landlord: 'Leasing a property', investor: 'Investing in property', both: 'Buying and selling',
}

function NativeSearchRedirect() {
  useEffect(() => { window.location.replace(window.location.href) }, [])
  return <p role="status">Opening property search…</p>
}

function HomePage({ session, saved, remove, unread }: {
  session: ConnectSession & { user: NonNullable<ConnectSession['user']> }
  saved: SavedSearch[]
  remove: (id: string) => Promise<void>
  unread: number
}) {
  const { user } = session
  const client = user.kind === 'client' ? user : null
  const next = !client ? '/connect/clients' : unread ? '/connect/messages' :
    saved[0] ? '/connect/search?saved=' + encodeURIComponent(saved[0].id) : '/connect/search'
  const action = !client ? 'Open client portfolio' : unread ? 'Read messages' : saved[0] ? 'Resume your search' : 'Explore properties'
  return <div className="page-stack">
    <section className="welcome-card">
      <div>
        <p className="welcome-context">{client ? clientGoal[client.goal] || 'Your real estate journey' : 'Agent portal'}</p>
        <h1>Welcome, {firstName(user.name)}.</h1>
        <p>{client ? unread ? 'You have a reply from your agent.' : 'Pick up your search or check in with your agent.' : 'Open your client portfolio and continue conversations.'}</p>
        <Link className="btn welcome-action" to={next}>
          {action} <ArrowRight size={17} />
        </Link>
      </div>
      <img className="welcome-art" src={client ? houseSearching : teamCollaboration} alt="" width="288" height="172" decoding="async" />
    </section>
    {!client && <AgentOverview />}
    {client ? <div className="home-grid">
      <section className="panel agent-card">
        <div className="section-heading"><div className="soft-icon"><Building2 size={18} /></div><h2>Your agent</h2></div>
        <div className="agent-identity"><span className="avatar large">{initials(client.agent)}</span><div>
          <strong>{client.agent}</strong><p>{client.title || 'Prime America Real Estate'}</p>
        </div></div>
        <Link to="/connect/messages" className="btn secondary"><MessageCircle size={17} /> Message {firstName(client.agent)}
          {unread > 0 && <span className="unread">{unread}</span>}
        </Link>
      </section>
      <SavedSearches saved={saved} onRemove={remove} />
    </div> : <div className="home-grid">
      <Link className="panel home-link" to="/connect/messages">
        <div className="soft-icon"><MessageCircle size={19} /></div><div><h2>Messages</h2><p>Open your client conversations.</p></div><ArrowRight size={18} />
      </Link>
      <a href={session.workspace + '/marketing/crm'} className="panel home-link">
        <div className="soft-icon"><DoorOpen size={19} /></div><div><h2>Workspace</h2><p>Manage contacts and invitations.</p></div><ArrowRight size={18} />
      </a>
    </div>}
  </div>
}

function Portal({ session, reset }: {
  session: ConnectSession & { user: NonNullable<ConnectSession['user']> }
  reset: () => Promise<void>
}) {
  const { user } = session
  const navigate = useNavigate()
  const location = useLocation()
  const [saved, setSaved] = useState<SavedSearch[]>([])
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')
  const client = user.kind === 'client' ? user : null
  const [unread, setUnread] = useState(client?.unread || 0)
  const markMessagesRead = useCallback(() => setUnread(0), [])

  useEffect(() => {
    if (!client) return
    let active = false
    const markActive = () => { active = true }
    const interval = window.setInterval(() => {
      if (!active || document.hidden) return
      active = false
      void connectApi('/activity', {}).catch(() => { void reset().catch(() => undefined) })
    }, 60000)
    document.addEventListener('pointerdown', markActive, { passive: true })
    document.addEventListener('keydown', markActive)
    document.addEventListener('connect-user-activity', markActive)
    document.addEventListener('scroll', markActive, { passive: true, capture: true })
    return () => {
      clearInterval(interval)
      document.removeEventListener('pointerdown', markActive)
      document.removeEventListener('keydown', markActive)
      document.removeEventListener('connect-user-activity', markActive)
      document.removeEventListener('scroll', markActive, true)
    }
  }, [client, reset])

  const reloadSaved = useCallback(async () => {
    if (!client) return
    const value = await connectApi<{ saved: SavedSearch[] }>('/saved-searches')
    setSaved(value.saved)
  }, [client])
  useEffect(() => { void reloadSaved().catch(err => setError(errorMessage(err))) }, [reloadSaved])

  useEffect(() => {
    const headings: Record<string, string> = { search: 'Search', clients: 'Customers & clients', messages: 'Messages' }
    const area = location.pathname.slice(portalBase().length).split('/')[1] || ''
    document.title = (headings[area] ? headings[area] + ' · ' : '') + 'Connect · Prime America Real Estate'
    window.scrollTo(0, 0)
  }, [location.pathname])

  async function remove(id: string) {
    await connectApi('/saved-searches', { action: 'remove', id })
    await reloadSaved()
  }

  async function signOut() {
    setSigningOut(true)
    setError('')
    try {
      await connectApi('/auth/logout', {})
      if (user.kind === 'agent' && user.broker) {
        window.location.assign(session.workspace)
        return
      }
      navigate(portalPath(user.kind === 'agent' ? '/connect/?signin=agent' : '/connect/'), { replace: true })
      await reset()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSigningOut(false)
    }
  }

  return <div className="portal-shell">
    <a href="#connect-main" className="skip-link">Skip to content</a>
    <aside className="portal-rail">
      <Link to="/connect/" aria-label="Connect home" className="rail-brand"><ConnectBrand /></Link>
      <nav aria-label="Connect navigation" className="portal-nav">
        <NavLink to="/connect/" end><Home size={19} /> Home</NavLink>
        <a href={session.search || 'https://search.primeamericany.com'}><Search size={19} /> Search</a>
        {client && <NavLink to="/connect/saved"><Bookmark size={19} /> Saved</NavLink>}
        {client && <NavLink to="/connect/my-details"><UsersRound size={19} /> My details</NavLink>}
        {user.kind === 'agent' && <NavLink to="/connect/clients"><UsersRound size={19} /> Clients</NavLink>}
        <NavLink to="/connect/messages"><MessageCircle size={19} /> Messages</NavLink>
        <NavLink to="/connect/documents"><FileText size={19} /> Documents</NavLink>
      </nav>
      <div className="rail-account">
        <span className="avatar">{initials(user.name)}</span>
        <div><strong>{user.name}</strong><small>{user.kind === 'client' ? 'Client access' : 'Agent access · Workspace'}</small></div>
        <button type="button" className="icon-button" onClick={() => void signOut()} disabled={signingOut} aria-label="Sign out"><LogOut size={18} /></button>
      </div>
    </aside>
    <main className="portal-main" id="connect-main">
      {user.kind === 'agent' && user.broker && <div className="supervision" role="status">
        <div><strong>Viewing as {user.name}</strong><span>Signed in as {user.broker}</span></div>
        <button type="button" className="btn secondary" onClick={() => void signOut()} disabled={signingOut}>Exit view</button>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Routes>
        <Route path="/" element={client ? <HomeFeed name={firstName(client.name)} agent={client.agent} unread={unread} /> : <HomePage session={session} saved={saved} remove={remove} unread={unread} />} />
        <Route path="/home" element={<Navigate to="/connect/" replace />} />
        <Route path="/search" element={<NativeSearchRedirect />} />
        {client && <Route path="/saved" element={<SavedPage saved={saved} remove={remove} />} />}
        {client && <Route path="/my-details" element={<ClientDetails />} />}
        <Route path="/documents" element={<Documents />} />
        <Route path="/messages" element={client ? <div className="page-stack">
          <div className="page-heading"><h1>Messages</h1></div>
          <Conversation contact={client.id} name={client.agent} role="client" canWrite
            initialDraft={typeof location.state?.listingDraft === 'string' ? location.state.listingDraft.slice(0, 4000) : ''}
            onRead={markMessagesRead} />
        </div> : <People key="inbox" inbox />} />
        {user.kind === 'agent' && <>
          <Route path="/clients" element={<People key="clients" />} />
          <Route path="/clients/:id" element={<PersonDetail agent={user} />} />
        </>}
        <Route path="*" element={<Navigate to="/connect/" replace />} />
      </Routes>
    </main>
  </div>
}

function Connect() {
  const [session, setSession] = useState<ConnectSession | null>(null)
  const [signedInHere, setSignedInHere] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setError('')
    try { setSession(await connectApi<ConnectSession>('/session')) }
    catch (err) {
      setError(errorMessage(err))
      throw err
    }
  }, [])
  const completeSignIn = useCallback(async () => {
    setSignedInHere(true)
    await load()
  }, [load])
  useEffect(() => { void load().catch(() => undefined) }, [load])

  if (error && !session) return <main className="system-page"><ConnectBrand /><h1>Connect is temporarily unavailable</h1>
    <p role="alert">{error}</p><button className="btn primary" onClick={() => void load().catch(() => undefined)}>Try again</button></main>
  if (!session) return <main className="system-page"><ConnectBrand /><p role="status">Opening Connect…</p></main>
  if (!session.user) return <SignIn onSignedIn={completeSignIn} sessionLifetime={session.clientAccess.sessionLifetime} />
  const returnSearch = searchReturnTarget(window.location.search, session.search, signedInHere, session.user.kind)
  if (returnSearch) {
    window.location.replace(returnSearch)
    return <p role="status">Returning to Search…</p>
  }
  const returnTo = new URLSearchParams(window.location.search).get('returnTo')
  if (signedInHere && session.user.kind === 'client' && returnTo && /^\/(?:connect\/search(?:\?|$)|listing\/)/.test(returnTo)) {
    window.location.replace(returnTo)
    return <p role="status">Returning to your search…</p>
  }
  return <Portal key={session.user.kind + ':' + session.user.name} session={{ ...session, user: session.user }} reset={load} />
}

createRoot(document.getElementById('connect')!).render(<BrowserRouter><Routes>
  <Route path={portalBase() + '/*'} element={<Connect />} />
</Routes></BrowserRouter>)
