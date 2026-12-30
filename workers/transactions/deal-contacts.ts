import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { MAX_LEGAL_NAME_LENGTH, parseLegalName } from '../../src/domain/contact-name'
export const partyRoles = ['buyer','seller','tenant','landlord','co_buyer','co_seller','attorney','other']
interface Context {tenantId:string;userId:string;effectiveUserId:string;role:string;isAssistant:boolean;canReadContacts:boolean;canWriteContacts:boolean}
const reply=(data:unknown,status=200)=>Response.json(status<400?{success:true,data}:{success:false,...data as object},{status})
export async function dealContactRoutes(request:Request,db:D1Database,ctx:Context):Promise<Response|null>{
 const match=new URL(request.url).pathname.match(/^\/api\/transactions\/([^/]+)\/parties(?:\/([^/]+))?$/)
 if(!match || !['POST','DELETE'].includes(request.method))return null
 const [,deal,partyId]=match
 const manager=['admin','broker'].includes(ctx.role)
 const tx=await db.prepare('SELECT id,assigned_to,is_locked,parties_involved FROM transactions WHERE id=? AND tenant_id=? AND is_active=1').bind(deal,ctx.tenantId).first<any>()
 if(!tx)return reply({error:'Deal not found'},404)
 const team=!ctx.isAssistant && await db.prepare('SELECT 1 FROM transaction_team WHERE transaction_id=? AND tenant_id=? AND user_id=?').bind(deal,ctx.tenantId,ctx.userId).first()
 if(!manager && tx.assigned_to!==ctx.effectiveUserId && !team)return reply({error:'No permission to manage this deal'},403)
 if(tx.is_locked && !manager)return reply({error:'This deal is locked'},403)
 if(!ctx.canReadContacts)return reply({error:'CRM access is required'},403)
 let linkedContactId = ''
 let createdContact = false
 const writes:D1PreparedStatement[]=[]
 let outline:Record<string,any>={}
 try{const parsed=JSON.parse(tx.parties_involved || '{}');if(parsed && typeof parsed==='object' && !Array.isArray(parsed))outline=parsed}catch{/* legacy notes */}
 const clearReference=(contactId:string)=>{
   for(const side of ['buyer','seller'])if(outline[side+'ContactId']===contactId)delete outline[side+'ContactId']
   for(const key of ['additionalBuyers','additionalSellers'])if(Array.isArray(outline[key]))outline[key]=outline[key].map((p:any)=>p.contactId===contactId?{...p,contactId:undefined}:p)
 }
 if(request.method==='DELETE'){
   if(!partyId)return reply({error:'Party required'},400)
   const party=await db.prepare('SELECT contact_id FROM transaction_parties WHERE id=? AND transaction_id=? AND tenant_id=?').bind(partyId,deal,ctx.tenantId).first<{contact_id:string}>()
   if(!party)return reply({error:'Link not found'},404)
   clearReference(party.contact_id)
   writes.push(db.prepare('DELETE FROM transaction_parties WHERE id=? AND transaction_id=? AND tenant_id=?').bind(partyId,deal,ctx.tenantId))
 }else{
   const body=await request.json().catch(()=>null) as any
   if(!body || !partyRoles.includes(body.role))return reply({error:'Choose a valid deal role'},400)
   const primary=body.is_primary===true || body.is_primary===1
   let contactId=typeof body.contact_id==='string'?body.contact_id:''
   if(body.new_contact){
     if(!ctx.canWriteContacts)return reply({error:'CRM write access is required to create a contact'},403)
     const c=body.new_contact
     if(typeof c.firstName!=='string'||!c.firstName.trim()||typeof c.lastName!=='string'||!c.lastName.trim()||[c.firstName,c.lastName,c.email,c.phone].some(v=>v!==undefined&&(typeof v!=='string'||v.length>200)))return reply({error:'First and last name are required; fields must be under 200 characters'},400)
     const legalName = parseLegalName(c.legalName)
     if (legalName === undefined) return reply({error:`Legal name must be text up to ${MAX_LEGAL_NAME_LENGTH} characters`},400)
     createdContact = true
     if(!/^[\w-]{10,80}$/.test(body.creation_request_id||''))return reply({error:'Creation request ID required'},400)
     contactId='deal-contact:'+ctx.tenantId+':'+body.creation_request_id
     const duplicate=await db.prepare(`SELECT id,first_name,last_name,legal_name,email,phone FROM contacts WHERE tenant_id=? AND is_active=1 AND (?=1 OR assigned_to=?) AND id<>? AND ((?<>'' AND lower(trim(email))=?) OR (lower(trim(first_name))=? AND lower(trim(last_name))=?)) LIMIT 5`)
       .bind(ctx.tenantId,manager?1:0,ctx.effectiveUserId,contactId,(c.email||'').trim().toLowerCase(),(c.email||'').trim().toLowerCase(),c.firstName.trim().toLowerCase(),c.lastName.trim().toLowerCase()).all()
     if(duplicate.results.length)return reply({error:'Possible existing contacts found. Select the correct contact instead of creating a duplicate.',duplicates:duplicate.results},409)
     writes.push(db.prepare(`INSERT OR IGNORE INTO contacts(id,tenant_id,assigned_to,first_name,last_name,legal_name,email,phone,type,status,source,lifecycle_stage) VALUES(?,?,?,?,?,?,?,?,?,'prospect','deal_outline','lead')`)
       .bind(contactId,ctx.tenantId,ctx.effectiveUserId,c.firstName.trim(),c.lastName.trim(),legalName,c.email?.trim()||null,c.phone?.trim()||null,['buyer','seller','tenant','landlord'].includes(body.role)?body.role:'other'))
   }else{
     const c=await db.prepare('SELECT id FROM contacts WHERE id=? AND tenant_id=? AND is_active=1 AND (?=1 OR assigned_to=?)').bind(contactId,ctx.tenantId,manager?1:0,ctx.effectiveUserId).first()
     if(!c)return reply({error:'Contact unavailable or outside your CRM access'},404)
   }
   linkedContactId=contactId
   clearReference(contactId)
   if(primary)writes.push(db.prepare('UPDATE transaction_parties SET is_primary=0 WHERE transaction_id=? AND tenant_id=? AND role=?').bind(deal,ctx.tenantId,body.role))
   writes.push(db.prepare('DELETE FROM transaction_parties WHERE transaction_id=? AND tenant_id=? AND contact_id=?').bind(deal,ctx.tenantId,contactId))
   writes.push(db.prepare('INSERT INTO transaction_parties(id,transaction_id,tenant_id,contact_id,role,is_primary) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),deal,ctx.tenantId,contactId,body.role,primary?1:0))
 }
 // Keep the historical outline values; only stale identity references are removed.
 if(tx.parties_involved?.trim().startsWith('{'))writes.push(db.prepare('UPDATE transactions SET parties_involved=?,updated_at=datetime(\'now\') WHERE id=? AND tenant_id=?').bind(JSON.stringify(outline),deal,ctx.tenantId))
 await db.batch(writes)
 const contact = createdContact
   ? await db.prepare('SELECT id,first_name,last_name,legal_name,email,phone,address FROM contacts WHERE id=? AND tenant_id=?')
     .bind(linkedContactId, ctx.tenantId).first()
   : undefined
 return reply({contactId:linkedContactId,contact,message:request.method==='DELETE'?'Unlinked from deal. CRM contact retained.':'Contact linked to deal'})
}
