import { useEffect, useState } from 'react'
import { Link } from './navigation'
import { connectApi, errorMessage, type Person } from './api'

interface Overview { metrics: { connected: number; invited: number; awaitingReply: number }; attention: Person[] }
export function AgentOverview() {
  const [value,setValue]=useState<Overview|null>(null)
  const [error,setError]=useState('')
  useEffect(()=>{const controller=new AbortController();let busy=false;async function load(){if(busy||document.hidden)return;busy=true;try{const next=await connectApi<Overview>('/overview',undefined,controller.signal);if(!controller.signal.aborted){setValue(next);setError('')}}catch(err){if(!controller.signal.aborted)setError(errorMessage(err))}finally{busy=false}}void load();const timer=setInterval(()=>void load(),30000);return()=>{controller.abort();clearInterval(timer)}},[])
  return <section className="page-stack"><div className="agent-kpis">{[['Connected clients',value?.metrics.connected,'/connect/clients'],['Client sent last message',value?.metrics.awaitingReply,'/connect/clients?needs=reply'],['Invitations waiting',value?.metrics.invited,'/connect/clients']].map(([label,count,href])=><Link className="panel" key={String(label)} to={String(href)}><span>{label}</span><strong>{count ?? '—'}</strong></Link>)}</div>{error&&<p role="alert">{error}</p>}<div className="panel"><h2>Follow up with your clients</h2><p className="muted">These clients sent the latest message in their conversation.</p>{value?.attention.length?<ul className="agent-attention">{value.attention.map(person=><li key={person.id}><Link to={'/connect/clients/'+person.id}>{person.name}<span>Open conversation →</span></Link></li>)}</ul>:<p className="muted">No conversations currently waiting on a professional reply.</p>}</div></section>
}
