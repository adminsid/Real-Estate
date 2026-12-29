import { useEffect, useRef, useState } from 'react'
import { contactName, MAX_LEGAL_NAME_LENGTH } from '@/domain/contact-name'
import { useTransactionDetail } from './TransactionContext'
export interface DealContact {id:string;first_name:string;last_name:string;legal_name?:string|null;email?:string;phone?:string;address?:string}
export const contactRoles=['buyer','seller','co_buyer','co_seller','tenant','landlord','attorney','other']
export function DealContactPicker({onClose,onSelect,initialName='',initialRole='buyer',existing,immediate=true}:{onClose:()=>void;onSelect?:(c:DealContact)=>void;initialName?:string;initialRole?:string;existing?:DealContact;immediate?:boolean}){
 const {id,data,fetchTransaction}=useTransactionDetail()
 const panel=useRef<HTMLElement>(null)
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;panel.current?.querySelector<HTMLElement>('input,button')?.focus();return()=>previous?.focus()},[])
 const [query,setQuery]=useState(initialName),[results,setResults]=useState<DealContact[]>([]),[selected,setSelected]=useState<DealContact|undefined>(existing)
 const [role,setRole]=useState(initialRole),[primary,setPrimary]=useState(existing ? !!data.parties.find((p:any)=>p.contact_id===existing.id)?.is_primary : !['co_buyer','co_seller','other','attorney'].includes(initialRole))
 const [create,setCreate]=useState(false),[first,setFirst]=useState(initialName.split(' ')[0]||''),[last,setLast]=useState(initialName.split(' ').slice(1).join(' ')),[email,setEmail]=useState(''),[phone,setPhone]=useState('')
 const [legalName, setLegalName] = useState('')
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[requestId]=useState(()=>crypto.randomUUID())
 useEffect(()=>{
  if(create)return
  const controller=new AbortController();setLoading(true);setError('')
  const timer=setTimeout(async()=>{try{const res=await fetch(`/api/contacts?limit=20&q=${encodeURIComponent(query)}`,{signal:controller.signal});const json=await res.json();if(!res.ok)throw Error(json.error||'Could not search CRM');if(!controller.signal.aborted)setResults(json.data.contacts)}catch(e){if(!controller.signal.aborted)setError(String(e instanceof Error?e.message:e))}finally{if(!controller.signal.aborted)setLoading(false)}},250)
  return()=>{clearTimeout(timer);controller.abort()}
 },[query,create])
 const submit=async()=>{
  if(busy)return
  if(!create&&!selected)return
  if(!create&&!immediate){onSelect?.(selected!);onClose();return}
  setBusy(true);setError('')
  try{
   const res=await fetch(`/api/transactions/${id}/parties`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role,is_primary:primary,...(create?{new_contact:{firstName:first,lastName:last,legalName,email,phone},creation_request_id:requestId}:{contact_id:selected!.id})})})
   const json=await res.json()
   if(!res.ok){if(json.duplicates){setResults(json.duplicates);setCreate(false)}throw Error(json.error||'Could not link contact')}
   const contact: DealContact = create
     ? json.data.contact ?? { id: json.data.contactId, first_name: first, last_name: last, email, phone }
     : selected!
   await fetchTransaction();onSelect?.(contact);onClose()
  }catch(e){setError(e instanceof Error?e.message:'Could not link contact')}finally{setBusy(false)}
 }
 return <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"><section ref={panel} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'&&!busy)onClose();if(e.key==='Tab'){const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)')).filter(n=>n.offsetParent!==null);const first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}} role="dialog" aria-modal="true" aria-label="Link CRM contact" className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
  <div className="flex justify-between"><h2 className="font-bold text-lg">{existing?'Manage deal contact':'Link CRM contact'}</h2><button disabled={busy} onClick={onClose} aria-label="Close contact picker">✕</button></div>
  {!existing&&<div className="flex gap-3 text-sm"><button disabled={busy} onClick={()=>setCreate(false)} className={!create?'font-bold text-blue-700':''}>Find existing</button><button disabled={busy} onClick={()=>{if(!first&&!last){setFirst(query.trim().split(/\s+/)[0]||'');setLast(query.trim().split(/\s+/).slice(1).join(' '))}setCreate(true);setError('')}} className={create?'font-bold text-blue-700':''}>Create new contact</button></div>}
  {create?<div className="grid grid-cols-2 gap-3">{[['First name',first,setFirst],['Last name',last,setLast],['Email',email,setEmail],['Phone',phone,setPhone]].map(([label,value,set])=><label key={String(label)} className="text-xs">{String(label)}<input value={String(value)} onChange={e=>(set as (v:string)=>void)(e.target.value)} className="block border rounded p-2 w-full mt-1"/></label>)}<label className="col-span-2 text-xs">Legal name (optional)<input value={legalName} onChange={e=>setLegalName(e.target.value)} maxLength={MAX_LEGAL_NAME_LENGTH} className="block border rounded p-2 w-full mt-1"/></label><p className="col-span-2 text-xs text-gray-500">Checks for existing contacts before creating. Participation does not change representation or CRM lifecycle.</p></div>:existing?<p>{contactName(existing)}</p>:<>
   <label className="block text-sm">Search CRM<input autoFocus placeholder="Name, email, or phone" value={query} onChange={e=>{setQuery(e.target.value);setSelected(undefined)}} className="block border rounded-lg p-2 w-full mt-1"/></label>
   {loading&&<p role="status" className="text-sm">Searching…</p>}
   <div className="max-h-52 overflow-auto space-y-2">{results.map(c=>{const linked=data.parties?.some((p:any)=>p.contact_id===c.id);return <button key={c.id} type="button" onClick={()=>setSelected(c)} className={`block w-full text-left rounded-lg border p-3 text-sm ${selected?.id===c.id?'border-blue-600 bg-blue-50':''}`}><strong>{contactName(c)}</strong>{linked&&<span className="ml-2 text-xs text-blue-700">Already linked</span>}{c.legal_name && c.legal_name !== contactName(c) && <p className="text-xs text-gray-600">Legal name · {c.legal_name}</p>}<p className="text-xs text-gray-500">{[c.email,c.phone].filter(Boolean).join(' · ')}</p></button>})}</div>
   {!loading&&!results.length&&<p className="text-sm text-gray-500">No matching contacts. Try another search or create a new contact.</p>}
  </>}
  {immediate&&<div className="flex items-center gap-4"><label className="text-xs">Deal role<select value={role} onChange={e=>setRole(e.target.value)} className="block border rounded p-2 mt-1">{contactRoles.map(r=><option key={r} value={r}>{r.replace(/_/g,' ')}</option>)}</select></label><label className="text-sm"><input type="checkbox" checked={primary} onChange={e=>setPrimary(e.target.checked)}/> Primary for this role</label></div>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  <div className="flex justify-end gap-3"><button disabled={busy} onClick={onClose}>Cancel</button><button disabled={busy||(!create&&!selected)||(create&&(!first.trim()||!last.trim()))} onClick={()=>void submit()} className="rounded-lg bg-blue-600 text-white px-4 py-2 disabled:opacity-50">{busy?'Saving…':create?'Create & link':immediate?'Save link':'Use contact'}</button></div>
 </section></div>
}
