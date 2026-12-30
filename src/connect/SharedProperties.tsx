import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { PropertyPreview, type Property } from './Feed'
import { connectApi, errorMessage, type SavedSearch } from './api'

export function SharedProperties({ contact, canWrite }: { contact: string; canWrite: boolean }) {
  const [properties,setProperties]=useState<(Property|null)[]>([])
  const [searches,setSearches]=useState<SavedSearch[]>([])
  const [draft,setDraft]=useState('')
  const [comment,setComment]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const attempt=useState(()=>({key:'',id:crypto.randomUUID()}))[0]
  const load=useCallback(async()=>{const [p,s]=await Promise.all([connectApi<{properties:{property:Property|null}[]}>('/properties?contact='+contact),connectApi<{saved:SavedSearch[]}>('/saved-searches?contact='+contact)]);setProperties(p.properties.map(row=>row.property));setSearches(s.saved)},[contact])
  useEffect(()=>{let active=true;void load().catch(err=>{if(active)setError(errorMessage(err))});return()=>{active=false}},[load])
  async function share(event:FormEvent){
    event.preventDefault();setError('');setNotice('')
    let path=draft.trim()
    if(/^https?:/.test(path)){try{const url=new URL(path);if(!['connect.primeamericany.com','preview-search.primeamericany.com','search.primeamericany.com',window.location.hostname].includes(url.hostname))throw Error();path=url.pathname}catch{setError('Paste a Prime America property link.');return}}
    const match=/^(?:\/listing\/(?:[a-z0-9-]{1,120}\/)?|)([\w-]{1,40})\/([\w-]{1,120})\/?$/.exec(path)
    if(!match){setError('Paste a Prime America property link or source/listing ID.');return}
    const key=path+'\n'+comment;if(attempt.key!==key){attempt.key=key;attempt.id=crypto.randomUUID()}
    setBusy(true)
    try{await connectApi('/properties?contact='+contact,{action:'share',source:match[1],id:match[2],message:comment,command:attempt.id});setNotice('Property shared. It will appear in the client’s feed and Messages.');setDraft('');setComment('');attempt.key='';await load()}catch(err){setError(errorMessage(err))}finally{setBusy(false)}
  }
  return <section className="panel page-stack"><div><h2>Shared searches & properties</h2><p className="muted">Only searches and properties explicitly shared in this relationship appear here.</p></div>{searches.length>0&&<ul>{searches.map(search=><li key={search.id}><a href={'/connect/search?'+search.query}>{search.label}</a></li>)}</ul>}{!searches.length&&!properties.length&&<p className="muted">Nothing has been shared yet.</p>}<div className="feed-matches">{properties.map((property,i)=>property?<PropertyPreview key={property.source+':'+property.id} property={property}/>:<p key={i}>A shared listing is no longer available.</p>)}</div>{canWrite&&<form className="page-stack" onSubmit={event=>void share(event)}><label>Property link<input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Paste a Prime America listing link" maxLength={1500} required/></label><label>Your recommendation<textarea value={comment} onChange={e=>setComment(e.target.value)} maxLength={2000} rows={2} placeholder="Why this property might fit"/></label><button type="submit" className="btn" disabled={busy}>{busy?'Sharing…':'Share with client'}</button></form>}{error&&<p role="alert" className="form-error">{error}</p>}{notice&&<p role="status">{notice}</p>}</section>
}
