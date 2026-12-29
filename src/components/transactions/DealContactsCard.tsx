import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTransactionDetail } from './TransactionContext'
import { DealContactPicker, type DealContact } from './DealContactPicker'
export function DealContactsCard(){
 const {id,data,fetchTransaction}=useTransactionDetail()
 const [picker,setPicker]=useState(false),[editing,setEditing]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const editable=data.contact_permissions?.manage===true
 const unlink=async(p:any)=>{
  if(!confirm(`Unlink ${p.first_name} from this deal? Their CRM record and saved outline text will remain.`))return
  setBusy(true);setError('')
  try{const res=await fetch(`/api/transactions/${id}/parties/${p.id}`,{method:'DELETE'});const json=await res.json();if(!res.ok)throw Error(json.error||'Could not unlink');await fetchTransaction()}catch(e){setError(e instanceof Error?e.message:'Could not unlink')}finally{setBusy(false)}
 }
 return <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
  <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-sm">Deal Contacts <span className="text-gray-500">({data.parties.length})</span></h2><button disabled={!editable||busy} onClick={()=>{setEditing(null);setPicker(true)}} className="text-sm font-semibold text-blue-700 disabled:opacity-40">Link contact</button></div>
  {!data.parties.length&&<p className="text-sm text-gray-500">Link a CRM contact to connect the people in this deal.</p>}
  {data.parties.map((p:any)=><div key={p.id} className="border rounded-lg p-3 text-sm"><div className="flex justify-between gap-2"><strong>{p.first_name} {p.last_name==='-'?'':p.last_name}</strong><span className="text-xs capitalize">{p.role.replace(/_/g,' ')}{p.is_primary?' · Primary':''}</span></div>{p.legal_name && <p className="text-xs text-gray-600 break-words">Legal name · {p.legal_name}</p>}<p className="text-xs text-gray-500 break-words">{[p.email,p.phone].filter(Boolean).join(' · ')}</p><div className="flex flex-wrap gap-3 mt-2 text-xs">
    {p.can_view_crm?<Link className="text-blue-700 font-semibold" to={`/marketing/crm/${p.contact_id}`}>View in CRM →</Link>:<span className="text-gray-400">CRM access restricted</span>}
    {editable&&<><button disabled={busy||!p.can_view_crm} onClick={()=>{setEditing(p);setPicker(true)}}>Change role / primary</button><button disabled={busy} className="text-red-700" onClick={()=>void unlink(p)}>Unlink from deal</button></>}
   </div></div>)}
  {!editable&&<p className="text-xs text-gray-500">Contact management requires deal editing and CRM access. Locked deals require a broker or admin.</p>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {picker&&<DealContactPicker existing={editing?{...editing,id:editing.contact_id} as DealContact:undefined} initialRole={editing?.role||'buyer'} onClose={()=>setPicker(false)}/>}
 </section>
}
