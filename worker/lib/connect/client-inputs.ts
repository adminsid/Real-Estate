import type { ConnectIdentity,StaffIdentity } from './auth'
import { fail,json,readBody,type ConnectEnv,type ConnectConfig } from './config'

const fields=['first_name','last_name','phone','address'] as const
type Profile={first_name:string;last_name:string;phone:string|null;address:string|null;email:string|null}
export async function clientInputs(request:Request,env:ConnectEnv,config:ConnectConfig,actor:ConnectIdentity,contact:string){
 if(request.method==='GET'){
  const [profile,inputs]=await Promise.all([
   env.DB.prepare('SELECT first_name,last_name,email,phone,address FROM contacts WHERE tenant_id=? AND id=?').bind(actor.tenant_id,contact).first<Profile>(),
   env.DB.prepare('SELECT id,kind,payload,status,created_at,reviewed_at FROM connect_client_inputs WHERE tenant_id=? AND contact_id=? ORDER BY created_at DESC,id LIMIT 40').bind(actor.tenant_id,contact).all(),
  ])
  if(!profile)fail(404,'This contact is unavailable.')
  const revision=await profileRevision(profile)
  return json({profile,revision,inputs:inputs.results})
 }
 if(request.method!=='POST')fail(405,'Method unavailable.')
 const body=await readBody(request,actor.kind==='agent'?config.workspace:config.origin)
 if(actor.kind==='agent'){
  if(!actor.canWrite)fail(403,'This supervision session is read-only.')
  if(body.action!=='review'||typeof body.id!=='string')fail(400,'Choose an input to review.')
  await env.DB.prepare("UPDATE connect_client_inputs SET status='reviewed',reviewed_at=?,reviewed_by=? WHERE tenant_id=? AND contact_id=? AND id=? AND status='submitted'").bind(Math.floor(Date.now()/1000),actor.user_id,actor.tenant_id,contact,body.id).run()
  return json({})
 }
 if(typeof body.command!=='string'||!/^[a-f0-9-]{36}$/.test(body.command))fail(400,'Reopen this form and try again.')
 const prior=await env.DB.prepare('SELECT kind,payload FROM connect_client_inputs WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,body.command).first<{kind:string;payload:string}>()
 const now=Math.floor(Date.now()/1000)
 if(body.action==='profile'){
  const profile=await env.DB.prepare('SELECT first_name,last_name,email,phone,address FROM contacts WHERE tenant_id=? AND id=?').bind(actor.tenant_id,contact).first<Profile>()
  if(!profile)fail(404,'This contact is unavailable.')
  const values=Object.fromEntries(fields.map(key=>[key,typeof body[key]==='string'?String(body[key]).trim():''])) as Record<typeof fields[number],string>
  if(!values.first_name||!values.last_name||values.first_name.length>100||values.last_name.length>100||values.phone.length>50||values.address.length>500)fail(400,'Enter your name and valid contact details.')
  const payload=JSON.stringify(values)
  if(prior){if(prior.kind!=='profile'||prior.payload!==payload)fail(409,'This update changed. Please try again.');return json({})}
  if(body.revision!==await profileRevision(profile))fail(409,'Your contact details changed in Workspace. Reload before saving.')
  const old=fields.map(key=>profile[key])
  const update=env.DB.prepare('UPDATE contacts SET first_name=?,last_name=?,phone=?,address=?,updated_at=datetime(\'now\') WHERE tenant_id=? AND id=? AND first_name IS ? AND last_name IS ? AND phone IS ? AND address IS ?')
   .bind(values.first_name,values.last_name,values.phone||null,values.address||null,actor.tenant_id,contact,...old)
  const record=env.DB.prepare("INSERT INTO connect_client_inputs(id,tenant_id,contact_id,kind,payload,created_at,status) SELECT ?,?,?,'profile',?,?,'synced' WHERE changes()>0")
   .bind(body.command,actor.tenant_id,contact,payload,now)
  const result=await env.DB.batch([update,record])
  if(!(result[0] as {meta:{changes:number}}).meta.changes)fail(409,'Your contact changed elsewhere. Reload before saving.')
  return json({})
 }
 if(body.action==='offer'){
  const price=typeof body.price==='number'?body.price:Number(String(body.price||'').replace(/[$,]/g,''))
  const property=typeof body.property==='string'?body.property.trim():''
  const financing=typeof body.financing==='string'?body.financing.trim():''
  const notes=typeof body.notes==='string'?body.notes.trim():''
  if(!property||property.length>1500||!Number.isFinite(price)||price<=0||price>1e12||!['cash','financing','undecided'].includes(financing)||notes.length>4000)fail(400,'Enter the property, proposed price, and financing choice.')
  const payload=JSON.stringify({property,price,financing,notes,clientName:actor.name,source:'connect',intent:'agent_review'})
  if(prior){if(prior.kind!=='offer'||prior.payload!==payload)fail(409,'This submission changed. Please try again.');return json({})}
  await env.DB.prepare("INSERT INTO connect_client_inputs(id,tenant_id,contact_id,kind,payload,created_at) VALUES(?,?,?,'offer',?,?)").bind(body.command,actor.tenant_id,contact,payload,now).run()
  return json({id:body.command})
 }
 return fail(400,'Choose a client input.')
}

async function profileRevision(profile:Profile){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(profile))))).map(n=>n.toString(16).padStart(2,'0')).join('')}

export async function workspaceInputQueue(env:ConnectEnv,staff:StaffIdentity,includeReviewed=false){
 const {results}=await env.DB.prepare(`SELECT i.id,i.contact_id,i.kind,i.payload,i.created_at,trim(c.first_name||' '||c.last_name) AS name
  FROM connect_client_inputs i JOIN contacts c ON c.tenant_id=i.tenant_id AND c.id=i.contact_id
  WHERE i.tenant_id=? AND (i.status='submitted' OR (?=1 AND i.status='reviewed' AND i.kind='offer')) AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND (c.assigned_to=? OR ?=1)
  ORDER BY i.created_at DESC LIMIT 40`).bind(staff.tenant_id,Number(includeReviewed),staff.user_id,Number(!staff.broker_id&&['admin','broker'].includes(staff.role))).all()
 return json({inputs:results})
}
