import { useEffect, useRef, useState } from 'react'
import { Bookmark, Search, X } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { connectApi, errorMessage, type SavedSearch } from './api'
import { ListingActions, type ConnectProperty } from './ListingActions'

export function SavedSearches({ saved, onRemove }: { saved: SavedSearch[]; onRemove: (id: string) => Promise<void> }) {
  const [error, setError] = useState('')
  const [visibility,setVisibility]=useState<Record<string,boolean>>({})
  async function remove(id: string) {
    setError('')
    try { await onRemove(id) } catch (err) { setError(errorMessage(err)) }
  }
  return <section className="panel saved-panel" aria-labelledby="saved-heading">
    <div className="section-heading"><div className="soft-icon"><Bookmark size={18} /></div><h2 id="saved-heading">Saved searches</h2></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {saved.length === 0 ? <p className="muted">Save your filters to pick up the same search on any device.</p> :
      <ul className="saved-list">{saved.map(item => <li key={item.id}>
        <a href={'/connect/search?saved=' + encodeURIComponent(item.id)}>{item.label}</a>
        <button type="button" className="subtle-link" onClick={() => {
          const shared=visibility[item.id]??Boolean(item.sharedAt)
          void connectApi('/saved-searches',{action:shared?'unshare':'share',id:item.id}).then(()=>setVisibility(previous=>({...previous,[item.id]:!shared}))).catch(err=>setError(errorMessage(err)))
        }}>{(visibility[item.id]??Boolean(item.sharedAt))?'Shared with agent · Make private':'Private · Share with agent'}</button>
        <button type="button" className="icon-button" aria-label={'Remove ' + item.label} onClick={() => void remove(item.id)}><X size={16} /></button>
      </li>)}</ul>}
  </section>
}

export function PropertySearch({ origin, agent, saved, reloadSaved }: {
  origin: string | null; agent: string | null; saved: SavedSearch[]; reloadSaved: () => Promise<void>
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(760)
  const [property, setProperty] = useState<ConnectProperty | null>(null)
  const location = useLocation()
  const selected = new URLSearchParams(location.search).get('saved')
  const query = new URLSearchParams(saved.find(item => item.id === selected)?.query)
  query.set('connect', '1')
  if (agent) query.set('connectSave', '1')

  useEffect(() => {
    if (!origin) return
    const searchOrigin = origin
    async function message(event: MessageEvent) {
      if (event.origin !== searchOrigin || event.source !== frame.current?.contentWindow) return
      const data = event.data
      if (data?.type === 'property-search:activity') document.dispatchEvent(new Event('connect-user-activity'))
      if (data?.type === 'property-search:ready') {
        frame.current?.contentWindow?.postMessage({ type: 'property-search:connect', agent }, searchOrigin)
      }
      if (data?.type === 'property-search:resize' && Number.isFinite(data.height)) {
        setHeight(Math.min(12_000, Math.max(650, data.height)))
      }
      if (data?.type === 'property-search:listing-ready') frame.current?.scrollIntoView({ block: 'start' })
      if (agent && data?.type === 'property-search:listing-actions') {
        const path = data.property?.path
        const address = data.property?.address
        const listing = typeof path === 'string' ? /^\/listing\/(?:[a-z0-9-]{1,120}\/)?([\w-]{1,40})\/([\w-]{1,120})$/.exec(path) : null
        if (listing && typeof address === 'string' && address.trim() && address.length < 250) {
          setProperty({ source: listing[1], id: listing[2], address, url: searchOrigin + path })
        }
      }
      if (!agent || data?.type !== 'property-search:connect-save' || typeof data.id !== 'string' ||
        typeof data.query !== 'string' || typeof data.label !== 'string') return
      const child = frame.current?.contentWindow
      let didSave = false
      try {
        await connectApi('/saved-searches', { action: 'save', query: data.query, label: data.label })
        didSave = true
        await reloadSaved()
      } catch { /* The embedded save dialog shows a retry when the write fails. */ }
      child?.postMessage({ type: 'property-search:connect-save-result', id: data.id, saved: didSave }, searchOrigin)
    }
    window.addEventListener('message', message)
    return () => window.removeEventListener('message', message)
  }, [origin, agent, reloadSaved])

  function handshake() {
    if (origin) frame.current?.contentWindow?.postMessage({ type: 'property-search:connect', agent }, origin)
  }

  return <div className="page-stack">
    <div className="page-heading"><h1>Search properties</h1></div>
    {agent && saved.length > 0 && <nav className="search-chips" aria-label="Saved searches">
      <Link to="/connect/search" aria-current={selected ? undefined : 'page'}>New search</Link>
      {saved.map(item => <Link key={item.id} to={'/connect/search?saved=' + encodeURIComponent(item.id)}
        aria-current={selected === item.id ? 'page' : undefined}>{item.label}</Link>)}
    </nav>}
    {origin ? <iframe ref={frame} key={selected || 'new'} src={origin + '/embed?' + query.toString()} height={height}
      className="search-frame" title="Prime America property search" onLoad={handshake} referrerPolicy="no-referrer" /> :
      <section className="panel quiet-state"><div className="soft-icon"><Search size={21} /></div><h2>Search is being prepared</h2>
        <p>Your agent is available in Messages.</p></section>}
    {agent && property && <ListingActions key={property.source + ':' + property.id} agent={agent} property={property}
      onClose={() => { setProperty(null); frame.current?.focus({ preventScroll: true }) }} />}
  </div>
}
