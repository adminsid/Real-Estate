import type { D1Database } from '@cloudflare/workers-types'
import { isServiceRequest } from './service-auth'
export interface AgentIdentity {
  id:string;name:string;email:string;phone:string|null;license_number:string|null;professional_license_id:string|null
}
export interface AgentHints {
  listAgentUserId?:unknown;listAgentFullName?:unknown;listAgentEmail?:unknown;listAgentStateLicense?:unknown
}
const text=(value:unknown)=>typeof value==='string'?value.trim():''
const nameKey=(value:unknown)=>text(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const licenseKey=(value:unknown)=>text(value).toUpperCase().replace(/[^A-Z0-9]/g,'')
const columns='id,name,email,phone,license_number,professional_license_id'
const eligible="tenant_id=? AND is_active=1 AND role IN ('salesperson','broker','admin')"
export async function resolveListingAgent(db:D1Database,tenantId:string,hints:AgentHints,legacyCreator='') {
  const email=text(hints.listAgentEmail).toLowerCase(),name=text(hints.listAgentFullName),license=licenseKey(hints.listAgentStateLicense)
  const explicitId=text(hints.listAgentUserId)
  let query:string,value:string
  if(email){query='lower(trim(email))=?';value=email}
  else if(license){query="upper(replace(replace(trim(license_number),' ',''),'-',''))=?";value=license}
  else if(explicitId){query='id=?';value=explicitId}
  else if(!name && legacyCreator){query='id=?';value=legacyCreator}
  else return {agent:null,conflict:false}
  const rows=await db.prepare(`SELECT ${columns} FROM users WHERE ${eligible} AND ${query} LIMIT 2`).bind(tenantId,value).all<AgentIdentity>()
  if(rows.results.length!==1)return {agent:null,conflict:rows.results.length>1}
  const agent=rows.results[0]
  // Never attach an unrelated portrait/credential to a snapshot with different identity facts.
  if((name && nameKey(name)!==nameKey(agent.name)) || (license && license!==licenseKey(agent.license_number)))
    return {agent:null,conflict:true}
  return {agent,conflict:false}
}
export async function listingAgentService(request:Request,env:{DB:D1Database;INTERNAL_API_SECRET:string}) {
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
  if(!await isServiceRequest(request,env.INTERNAL_API_SECRET))return reply({error:'Unauthorized'},401)
  if(request.method!=='POST')return reply({error:'Method not allowed'},405)
  const body=await request.json().catch(()=>null) as Record<string,unknown>|null
  if(!body || !/^[\w-]{1,120}$/.test(text(body.tenantId)))return reply({error:'Tenant required'},400)
  const tenantId=text(body.tenantId)
  if(typeof body.q==='string') {
    const q=body.q.trim()
    if(q.length<2 || q.length>120)return reply({agents:[]})
    const rows=await env.DB.prepare(`SELECT ${columns} FROM users WHERE ${eligible} AND name LIKE ? ESCAPE '\\' ORDER BY name,id LIMIT 10`)
      .bind(tenantId,'%'+q.replace(/[\\%_]/g,'\\$&')+'%').all<AgentIdentity>()
    return reply({agents:rows.results})
  }
  const hints=body.hints
  if(!hints || typeof hints!=='object' || Array.isArray(hints))return reply({error:'Agent details required'},400)
  const input=hints as AgentHints
  if([input.listAgentUserId,input.listAgentFullName,input.listAgentEmail,input.listAgentStateLicense].some(value=>value!==undefined&&(typeof value!=='string'||value.length>300)))return reply({error:'Invalid agent details'},400)
  return reply(await resolveListingAgent(env.DB,tenantId,input))
}
