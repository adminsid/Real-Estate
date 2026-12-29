import { portalPath } from './portal-path'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bookmark, ArrowUpRight, MessageCircle, RefreshCw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConnectApiError, connectApi, errorMessage, type SavedSearch } from './api'
import { SavedSearches } from './PropertySearch'
import { FeedComposer,FeedControls } from './FeedControls'

export interface Property {
  source: string; id: string; address: string; url: string; price: number | null; status: string; photo: string | null; brokerage: string; mls: string; updatedAt?: string | null
}
interface Card { id: string; kind: string; title: string; detail: string; at: number; href: string; property?: Property; properties?: Property[] }
interface FeedPage { revision: string; cards: Card[]; next: string | null; checkedAt: number; searchUnavailable: boolean; goal: string }
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })
export function PropertyPreview({ property }: { property: Property }) {
  return <a className="feed-property" href={property.url}>
    {property.photo && <img src={portalPath(property.photo)} alt="" loading="lazy" />}
    <span className="feed-property-body"><strong>{property.price === null ? 'Price available from listing' : currency.format(property.price)}</strong>
      <span>{property.address}</span><small>{property.status}</small>
      <small>Listed by {property.brokerage || 'the listing brokerage'}{property.mls ? ' · MLS # ' + property.mls : ''}</small>
      {property.source === 'onekey2' && <small>OneKey MLS · Distributed by MLS GRID</small>}
      {property.updatedAt && Number.isFinite(Date.parse(property.updatedAt)) && <small>Source updated {date.format(new Date(property.updatedAt))}</small>}
    </span>
  </a>
}

export function ListingNotice() {
  return <footer className="connect-listing-notice"><div><img src="/onekey.png" alt="OneKey MLS" loading="lazy"/><img src="/mls-grid.png" alt="MLS GRID" loading="lazy"/></div><p>Listings courtesy of OneKey MLS as distributed by MLS GRID. Search provided by Prime America Real Estate.</p><p>All data is obtained from various sources and may not have been verified by broker or MLS GRID. Supplied Open House Information is subject to change without notice. All information should be independently reviewed and verified for accuracy. Properties may or may not be listed by the office/agent presenting the information.</p><p>Some IDX listings have been excluded. Listing information is for personal, noncommercial use. Confirm current details and availability with your agent. Source update dates appear with each property.</p><a href="/copyright">Copyright & DMCA notice</a> · <a href="/guide">Fair housing & your rights</a></footer>
}

export function HomeFeed({ name, agent, unread }: { name: string; agent: string; unread: number }) {
  const [page, setPage] = useState<FeedPage | null>(null)
  const [pending, setPending] = useState<FeedPage | null>(null)
  const [kind, setKind] = useState('all')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [reloadKey,setReloadKey]=useState(0)
  const current = useRef<FeedPage | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const commit = useCallback((value: FeedPage) => { current.current = value; setPage(value); setPending(null); setError('') }, [])
  useEffect(() => {
    const controller = new AbortController()
    let busy = false, failures = 0, timer: ReturnType<typeof setTimeout>
    current.current = null; setPage(null); setPending(null)
    async function refresh() {
      if (busy || document.hidden || controller.signal.aborted) return
      busy = true
      try {
        const value = await connectApi<FeedPage>('/feed?kind=' + kind, undefined, controller.signal)
        if (controller.signal.aborted) return
        failures = 0
        if (!current.current) commit(value)
        else if (value.revision !== current.current.revision) setPending(value)
        else setPage(p => p && ({ ...p, checkedAt: value.checkedAt, searchUnavailable: value.searchUnavailable }))
        setError('')
      } catch (err) {
        if (!controller.signal.aborted) {
          if (err instanceof ConnectApiError && [401,403].includes(err.status)) { current.current=null;setPage(null);setPending(null);window.location.replace('/connect/');return }
          setError(errorMessage(err)); failures++
        }
      }
      finally { busy = false; clearTimeout(timer); if (!controller.signal.aborted) timer = setTimeout(() => void refresh(), Math.min(300000, 30000 * 2 ** Math.min(failures, 3))) }
    }
    const visible = () => { if (!document.hidden) void refresh() }
    void refresh(); document.addEventListener('visibilitychange', visible)
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visible) }
  }, [kind, commit,reloadKey])
  async function more() {
    if (!page?.next || loading) return
    setLoading(true)
    try {
      const next = await connectApi<FeedPage>('/feed?kind=' + kind + '&after=' + encodeURIComponent(page.next) + '&revision=' + page.revision)
      const value = { ...next, cards: [...new Map([...page.cards, ...next.cards].map(card => [card.id, card])).values()] }
      commit(value)
    } catch (err) { setError(errorMessage(err)) } finally { setLoading(false) }
  }
  const discovery = !['seller', 'landlord'].includes(page?.goal || '')
  const cards = page?.cards.filter(card => !hidden.has(card.id) && (discovery || kind === 'properties' || card.kind !== 'properties' || Boolean(card.property)))
  return <div className="page-stack home-feed">
    <section className="feed-welcome"><div><p className="welcome-context">Your connection to what’s next</p><h1>Hello, {name}.</h1><p>Your search, your agent, and your next steps in one place.</p></div><a className="btn" href="/connect/search"><Search size={17} /> Explore properties</a></section>
    <section className="feed-attention panel"><MessageCircle size={22} /><div><strong>{unread ? 'A reply is waiting for you' : 'Your agent is here for you'}</strong><p>{unread ? 'Open Messages to read your agent’s update.' : 'Talk through your next step with ' + agent + '.'}</p></div><Link className="btn secondary" to="/connect/messages">{unread ? 'Read messages' : 'Message ' + agent.split(' ')[0]}</Link></section>
    <FeedComposer onPosted={()=>setReloadKey(value=>value+1)}/>
    <div className="feed-toolbar"><nav className="feed-tabs" aria-label="Feed filter">{[['all', 'For you'], ['properties', 'Properties'], ['journey', 'Your journey']].map(([value, label]) => <button type="button" key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>)}</nav><span className="muted">{page ? 'Checked ' + new Date(page.checkedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : 'Checking updates…'}</span></div>
    {pending && <button className="btn feed-new" type="button" onClick={() => { commit(pending); setHidden(new Set()) }}><RefreshCw size={16} /> New updates — show latest</button>}
    {error && <p className="form-error" role="alert">{error} Your last loaded updates remain below. <button type="button" className="subtle-link" onClick={() => setKind(value => value === 'all' ? 'journey' : 'all')}>Check another view</button></p>}
    {page?.searchUnavailable && <p className="muted" role="status">Property updates could not be checked. Your conversations are still available.</p>}
    {!page && !error && <p role="status">Gathering your updates…</p>}
    {page && !cards?.length && <section className="panel feed-empty"><Bookmark size={30} /><h2>{kind === 'journey' ? 'Your next chapter starts here' : 'Make this space yours'}</h2><p>{kind === 'journey' ? 'Agent updates will appear here. Message your agent to agree on your next step.' : 'Save a search or share a property with your agent. Relevant updates will appear here.'}</p><a className="btn" href="/connect/search">Start a search</a></section>}
    <div className="feed-cards">{cards?.map(card => <article className="panel feed-card" key={card.id}><div className="feed-card-heading"><span className="feed-kind">{card.kind === 'properties' ? 'Your properties' : 'Your connection'}</span><time dateTime={new Date(card.at * 1000).toISOString()}>{date.format(new Date(card.at * 1000))}</time></div><h2>{card.title}</h2><p>{card.detail}</p>
      {card.property && <PropertyPreview property={card.property} />}{card.properties && <div className="feed-matches">{card.properties.map(property => <PropertyPreview key={property.source + ':' + property.id} property={property} />)}</div>}
      <div className="feed-card-footer"><a href={card.href}>{card.kind === 'properties' ? 'Open property search' : card.id.startsWith('input:')?'Open my details':'Open conversation'} <ArrowUpRight size={15} /></a></div>
      <FeedControls card={card.id} onHide={()=>setHidden(previous=>new Set(previous).add(card.id))}/>
    </article>)}</div>
    {page?.next && <button type="button" className="btn secondary" disabled={loading} onClick={() => void more()}>{loading ? 'Loading…' : 'Load more updates'}</button>}
    {cards?.some(card=>card.property||card.properties?.length) && <ListingNotice />}
  </div>
}

export function SavedPage({ saved, remove }: { saved: SavedSearch[]; remove: (id: string) => Promise<void> }) {
  const [properties, setProperties] = useState<{ source: string; listing_id: string; saved: number; shared_at: number | null; property: Property | null }[]>([])
  const [error, setError] = useState('')
  const [more,setMore]=useState(false)
  const [offset,setOffset]=useState(0)
  const load = useCallback(async () => { const value = await connectApi<{ properties: typeof properties;more:boolean }>('/properties?offset='+offset); setProperties(value.properties);setMore(value.more) }, [offset])
  useEffect(() => { void load().catch(err => setError(errorMessage(err))) }, [load])
  async function unsave(property: { source: string; listing_id: string }) {
    try { await connectApi('/properties', { action: 'unsave', source: property.source, id: property.listing_id, command: crypto.randomUUID() }); await load() } catch (err) { setError(errorMessage(err)) }
  }
  return <div className="page-stack"><div className="page-heading"><h1>Saved & shared</h1><p>Your searches and the properties you are considering.</p></div><SavedSearches saved={saved} onRemove={remove} /><section className="panel"><h2>Your properties</h2>{error && <p role="alert">{error}</p>}{!properties.length && <p className="muted">Save a property from Search to keep it here. Share it when you want your agent’s input.</p>}<div className="feed-matches">{properties.map(row => <div key={row.source + ':' + row.listing_id}>{row.property ? <PropertyPreview property={row.property} /> : <p>This listing is no longer available.</p>}<p className="muted">{row.shared_at ? 'Shared with your agent' : 'Private account save'}</p>{Boolean(row.saved) && <button className="subtle-link" type="button" onClick={() => void unsave(row)}>Remove save</button>}</div>)}</div>{(offset>0||more)&&<div className="page-actions"><button className="btn secondary" disabled={!offset} onClick={()=>setOffset(value=>Math.max(0,value-24))}>Previous</button><button className="btn secondary" disabled={!more} onClick={()=>setOffset(value=>value+24)}>Next</button></div>}</section></div>
}
