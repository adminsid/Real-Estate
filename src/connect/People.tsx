import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { Link } from './navigation'
import { ArrowLeft, ArrowRight, ExternalLink, Search, UsersRound } from 'lucide-react'
import { connectApi, errorMessage, initials, personStatus, type Agent, type Person } from './api'
import { Conversation } from './Conversation'
import { SharedProperties } from './SharedProperties'

export function People({ inbox = false }: { inbox?: boolean }) {
  const needs = new URLSearchParams(useLocation().search).get('needs') === 'reply' ? 'reply' : ''
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [list, setList] = useState<{ people: Person[]; more: boolean } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setList(null)
    setError('')
    const params = new URLSearchParams({ q: query, offset: String(page * 40), ...(inbox ? { inbox: '1' } : {}) })
    if (needs) params.set('needs',needs)
    void connectApi<{ people: Person[]; more: boolean }>('/contacts?' + params, undefined, controller.signal)
      .then(next => { if (!controller.signal.aborted) setList(next) })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
    return () => controller.abort()
  }, [query, page, inbox, needs])

  function search(event: FormEvent) {
    event.preventDefault()
    setPage(0)
    setQuery(draft.trim())
  }

  return <div className="page-stack">
    <div className="page-heading"><h1>{inbox ? 'Messages' : 'Customers & clients'}</h1></div>
    <section className="panel people-panel" aria-label={inbox ? 'Client conversations' : 'Customer portfolio'}>
      <form className="people-search" onSubmit={search}>
        <label className="sr-only" htmlFor="people-query">Find by name or email</label>
        <input id="people-query" type="search" value={draft} onChange={event => setDraft(event.target.value)}
          placeholder="Find by name or email" maxLength={100} />
        <button className="btn secondary" type="submit"><Search size={16} /> Find</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!list && !error && <p className="muted" role="status">Loading people…</p>}
      {list?.people.length === 0 && <div className="quiet-state">
        <div className="soft-icon"><UsersRound size={20} /></div>
        <h2>{query ? 'No matching people' : inbox ? 'No client conversations yet' : 'No people assigned'}</h2>
        <p>{query ? 'Try a different name or email.' : 'Manage your contacts and invitations in Workspace.'}</p>
      </div>}
      {Boolean(list?.people.length) && <ul className="people-list">
        {list?.people.map(person => <li key={person.id}>
          <Link to={'/connect/clients/' + encodeURIComponent(person.id)}>
            <span className="avatar">{initials(person.name)}</span>
            <span className="person-row-text"><strong>{person.name}</strong><small>{person.email || 'Email needed in Workspace'}</small></span>
            {person.unread > 0 && <span className="unread" aria-label={person.unread + ' unread messages'}>{person.unread}</span>}
            <span className="status-pill" data-status={person.status}>{personStatus[person.status]}</span>
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </li>)}
      </ul>}
      {(page > 0 || list?.more) && <div className="page-actions">
        <button className="btn secondary" type="button" disabled={!page} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page + 1}</span>
        <button className="btn secondary" type="button" disabled={!list?.more} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>}
    </section>
  </div>
}

export function PersonDetail({ agent }: { agent: Agent }) {
  const { id = '' } = useParams()
  const [person, setPerson] = useState<(Person & { workspaceUrl: string }) | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setPerson(null)
    setError('')
    void connectApi<Person & { workspaceUrl: string }>('/contacts/' + encodeURIComponent(id), undefined, controller.signal)
      .then(next => { if (!controller.signal.aborted) setPerson(next) })
      .catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)) })
    return () => controller.abort()
  }, [id])

  return <div className="page-stack">
    <Link className="subtle-link" to="/connect/clients"><ArrowLeft size={16} /> Customers & clients</Link>
    {error && <section className="panel quiet-state"><h1>Customer unavailable</h1><p role="alert">{error}</p></section>}
    {!person && !error && <p role="status">Loading customer…</p>}
    {person && <>
      <section className="panel person-profile">
        <div className="profile-heading"><span className="avatar large">{initials(person.name)}</span>
          <div><h1>{person.name}</h1><span className="status-pill" data-status={person.status}>{personStatus[person.status]}</span></div>
          <a className="btn secondary" href={person.workspaceUrl}>Open in Workspace <ExternalLink size={15} /></a>
        </div>
        <dl className="person-facts">
          <div><dt>Email</dt><dd>{person.email || '—'}</dd></div>
          <div><dt>Phone</dt><dd>{person.phone || '—'}</dd></div>
          <div><dt>Assigned agent</dt><dd>{person.agentName || 'Unassigned'}</dd></div>
          <div><dt>Relationship</dt><dd className="capitalize">{(person.lifecycle || 'lead').replace(/_/g, ' ')}</dd></div>
        </dl>
      </section>
      {person.status === 'active' && <SharedProperties contact={person.id} canWrite={agent.canWrite} />}
      {person.status === 'active' ?
        <Conversation key={person.id} contact={person.id} name={person.name} role="agent" canWrite={agent.canWrite} /> :
        <section className="panel quiet-state"><h2>Client access</h2><p>Manage this person’s invitation from their Workspace contact.</p>
          <a href={person.workspaceUrl} className="btn primary">Go to Workspace <ArrowRight size={16} /></a></section>}
    </>}
  </div>
}
