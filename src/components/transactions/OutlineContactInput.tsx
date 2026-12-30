import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { contactName, outlineContactName } from '@/domain/contact-name'
import { DealContactPicker, type DealContact } from './DealContactPicker'
export function OutlineContactInput({party,role,onChange,onSelect}:{party:{name:string;contactId?:string;email?:string;phone?:string;address?:string};role:string;onChange:(name:string)=>void;onSelect:(c:DealContact)=>void}){
 const [picker,setPicker]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const [matches,setMatches]=useState<DealContact[]>([]),[open,setOpen]=useState(false),[active,setActive]=useState(-1)
 useEffect(()=>{
  const controller=new AbortController();setMatches([]);setActive(-1)
  if(!open||party.name.trim().length<2)return()=>controller.abort()
  const timer=setTimeout(async()=>{try{const res=await fetch(`/api/contacts?limit=8&q=${encodeURIComponent(party.name)}`,{signal:controller.signal});const json=await res.json();if(res.ok&&!controller.signal.aborted)setMatches(json.data.contacts)}catch{/* Explicit picker offers retry and creation. */}},250)
  return()=>{clearTimeout(timer);controller.abort()}
 },[party.name,open])
 const useContact=(c:DealContact)=>{onSelect(c);setOpen(false)}
 const refresh=async()=>{
  setBusy(true);setError('')
  try{const res=await fetch(`/api/contacts/${party.contactId}?section=overview`);const json=await res.json();if(!res.ok)throw Error(json.error||'Contact unavailable');const c:DealContact=json.data.contact
   const changes=[['Name',party.name,outlineContactName(c)],['Email',party.email,c.email],['Phone',party.phone,c.phone],['Address',party.address,c.address]].filter(([,a,b])=>(a||'')!==(b||''))
   if(!changes.length){setError('Outline details already match CRM.');return}
   if(confirm('Update this outline from CRM?\n\n'+changes.map(([label,a,b])=>`${label}: ${a||'(empty)'} → ${b||'(empty)'}`).join('\n')+'\n\nCRM will not be changed. Save the outline to apply.'))onSelect(c)
  }catch(e){setError(e instanceof Error?e.message:'Could not load CRM details')}finally{setBusy(false)}
 }
 return <div>
  <input aria-label={`${role.replace(/_/g,' ')} name`} value={party.name||''} onFocus={()=>setOpen(true)} onChange={e=>{onChange(e.target.value);setOpen(true)}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setOpen(false)}if(e.key==='ArrowDown'){e.preventDefault();setActive(i=>matches.length?(i+1)%matches.length:-1)}if(e.key==='Enter'&&open){e.preventDefault();if(matches[active])useContact(matches[active])}}} placeholder="Full name" className="border p-2 text-xs rounded-lg bg-white w-full"/>
  {open&&matches.length>0&&<div aria-label="CRM contact suggestions" className="border rounded-lg mt-1 max-h-40 overflow-auto">{matches.map((c,index)=><button key={c.id} type="button" onClick={()=>useContact(c)} className={`block text-left w-full p-2 text-xs hover:bg-blue-50 ${active===index?'bg-blue-50':''}`}><strong>{contactName(c)}</strong><span className="float-right text-blue-700">Use</span>{c.legal_name && c.legal_name !== contactName(c) && <p>Legal name · {c.legal_name}</p>}<p>{[c.email,c.phone].filter(Boolean).join(' · ')}</p></button>)}</div>}
  <div className="flex flex-wrap gap-2 mt-2 text-xs">
   {party.contactId?<><span className="text-green-700">Linked to CRM</span><Link to={`/marketing/crm/${party.contactId}`} target="_blank" rel="noopener noreferrer" className="text-blue-700">View contact ↗</Link><button type="button" disabled={busy} onClick={()=>void refresh()} className="text-blue-700">Update outline from CRM</button></>:<span className="text-gray-500">Not linked to CRM</span>}
   <button type="button" onClick={()=>setPicker(true)} className="text-blue-700 font-semibold">{party.contactId?'Change contact':'Link to CRM / Create contact'}</button>
  </div>
  {error&&<p role="status" className="text-xs text-gray-600 mt-1">{error}</p>}
  {picker&&<DealContactPicker initialName={party.name} initialRole={role} immediate={false} onSelect={onSelect} onClose={()=>setPicker(false)}/>}
 </div>
}
