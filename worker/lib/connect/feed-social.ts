import type { ConnectIdentity } from './auth'
import { fail,json,readBody,type ConnectEnv,type ConnectConfig } from './config'

export const feedActor=(actor:ConnectIdentity)=>actor.kind==='client'?'client:'+actor.access_id:'staff:'+actor.user_id
const uuid=/^[a-f0-9-]{36}$/
const writable=(actor:ConnectIdentity)=>{if(actor.kind==='agent'&&!actor.canWrite)fail(403,'This supervision session is read-only.')}
type Source={visibility:'private'|'relationship';canSetVisibility:boolean;reference:string}
export async function feedSource(env:ConnectEnv,actor:ConnectIdentity,contact:string,id:string):Promise<Source>{
 if(typeof id!=='string'||id.length>220)fail(400,'Invalid update.')
 const [kind,...rest]=id.split(':'),key=rest.join(':')
 let visibility:'private'|'relationship'='relationship',canSetVisibility=false
 if(kind==='event'){
  const row=await env.DB.prepare('SELECT reference FROM connect_feed_events WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,key).first<{reference:string}>()
  if(!row)fail(404,'This update is unavailable.')
  return feedSource(env,actor,contact,row.reference)
 }else if(kind==='search'){
  const row=await env.DB.prepare('SELECT shared_at FROM connect_saved_searches WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,key).first<{shared_at:number|null}>()
  if(!row)fail(404,'This update is unavailable.')
  visibility=row.shared_at?'relationship':'private';canSetVisibility=actor.kind==='client'
 }else if(kind==='property'){
  const [source,listing]=rest
  const row=await env.DB.prepare('SELECT shared_at FROM connect_properties WHERE tenant_id=? AND contact_id=? AND source=? AND listing_id=? AND (saved=1 OR shared_at IS NOT NULL)').bind(actor.tenant_id,contact,source,listing).first<{shared_at:number|null}>()
  if(!row)fail(404,'This update is unavailable.')
  visibility=row.shared_at?'relationship':'private';canSetVisibility=actor.kind==='client'
 }else if(kind==='message'){
  if(!await env.DB.prepare('SELECT 1 FROM connect_messages WHERE tenant_id=? AND contact_id=? AND seq=?').bind(actor.tenant_id,contact,key).first())fail(404,'This update is unavailable.')
 }else if(kind==='input'){
  if(!await env.DB.prepare('SELECT 1 FROM connect_client_inputs WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,key).first())fail(404,'This update is unavailable.')
 }else if(kind==='post'){
  const row=await env.DB.prepare('SELECT visibility,actor_key FROM connect_feed_posts WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,key).first<{visibility:'private'|'relationship';actor_key:string}>()
  if(!row)fail(404,'This update is unavailable.')
  visibility=row.visibility;canSetVisibility=row.actor_key===feedActor(actor)
  if(visibility==='private'&&!canSetVisibility)fail(404,'This update is unavailable.')
  return {visibility,canSetVisibility,reference:id}
 }else fail(404,'This update is unavailable.')
 if(visibility==='private'&&actor.kind!=='client')fail(404,'This update is unavailable.')
 return {visibility,canSetVisibility,reference:id}
}

export async function cardSocial(env:ConnectEnv,actor:ConnectIdentity,contact:string,id:string){
 const source=await feedSource(env,actor,contact,id),who=feedActor(actor)
 const [likes,comments,pref]=await Promise.all([
  env.DB.prepare('SELECT COUNT(*) AS count,MAX(actor_key=?) AS liked FROM connect_feed_likes WHERE tenant_id=? AND contact_id=? AND card_id=?').bind(who,actor.tenant_id,contact,id).first<{count:number;liked:number}>(),
  env.DB.prepare('SELECT id,author_name AS name,body,created_at AS at FROM connect_feed_comments WHERE tenant_id=? AND contact_id=? AND card_id=? ORDER BY created_at DESC,id DESC LIMIT 50').bind(actor.tenant_id,contact,id).all(),
  env.DB.prepare('SELECT hidden FROM connect_feed_preferences WHERE tenant_id=? AND contact_id=? AND card_id=? AND actor_key=?').bind(actor.tenant_id,contact,id,who).first<{hidden:number}>(),
 ])
 return {...source,likeCount:likes?.count||0,liked:Boolean(likes?.liked),comments:comments.results.reverse(),hidden:Boolean(pref?.hidden),canWrite:actor.kind==='client'||actor.canWrite}
}

export async function feedInteraction(request:Request,env:ConnectEnv,config:ConnectConfig,actor:ConnectIdentity,contact:string){
 const url=new URL(request.url)
 if(request.method==='GET')return json(await cardSocial(env,actor,contact,url.searchParams.get('card')||''))
 if(request.method!=='POST')fail(405,'Method unavailable.')
 writable(actor)
 const body=await readBody(request,config.origin),card=String(body.card||''),source=await feedSource(env,actor,contact,card),who=feedActor(actor),now=Math.floor(Date.now()/1000)
 if(body.action==='like'&&typeof body.liked==='boolean'){
  if(body.liked)await env.DB.prepare('INSERT INTO connect_feed_likes(tenant_id,contact_id,card_id,actor_key,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING').bind(actor.tenant_id,contact,card,who,now).run()
  else await env.DB.prepare('DELETE FROM connect_feed_likes WHERE tenant_id=? AND contact_id=? AND card_id=? AND actor_key=?').bind(actor.tenant_id,contact,card,who).run()
 }else if(body.action==='comment'){
  const text=typeof body.body==='string'?body.body.trim():''
  if(!text||text.length>2000||!uuid.test(String(body.command)))fail(400,'Enter a comment up to 2,000 characters.')
  const repeated=await env.DB.prepare('SELECT actor_key,card_id,body FROM connect_feed_comments WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,body.command).first<{actor_key:string;card_id:string;body:string}>()
  if(repeated&&(repeated.actor_key!==who||repeated.card_id!==card||repeated.body!==text))fail(409,'This comment changed. Please try again.')
  if(!repeated){const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM connect_feed_comments WHERE tenant_id=? AND contact_id=? AND card_id=?').bind(actor.tenant_id,contact,card).first<{n:number}>();if((count?.n||0)>=200)fail(409,'This discussion has reached its comment limit. Continue in Messages.')}
  await env.DB.prepare('INSERT INTO connect_feed_comments(id,tenant_id,contact_id,card_id,actor_key,author_name,body,created_at) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM connect_feed_comments WHERE tenant_id=? AND contact_id=? AND card_id=?)<200 ON CONFLICT DO NOTHING').bind(body.command,actor.tenant_id,contact,card,who,actor.name,text,now,actor.tenant_id,contact,card).run()
 }else if(body.action==='visibility'&&['private','relationship'].includes(String(body.visibility))){
  if(!source.canSetVisibility)fail(403,'The author controls this update’s visibility.')
  const [kind,...parts]=source.reference.split(':')
  if(kind==='search')await env.DB.prepare('UPDATE connect_saved_searches SET shared_at=? WHERE tenant_id=? AND contact_id=? AND id=?').bind(body.visibility==='relationship'?now:null,actor.tenant_id,contact,parts.join(':')).run()
  if(kind==='property')await env.DB.prepare('UPDATE connect_properties SET shared_at=? WHERE tenant_id=? AND contact_id=? AND source=? AND listing_id=?').bind(body.visibility==='relationship'?now:null,actor.tenant_id,contact,parts[0],parts[1]).run()
  if(kind==='post')await env.DB.prepare('UPDATE connect_feed_posts SET visibility=? WHERE tenant_id=? AND contact_id=? AND id=? AND actor_key=?').bind(body.visibility,actor.tenant_id,contact,parts.join(':'),who).run()
 }else if(body.action==='hide'&&typeof body.hidden==='boolean'){
  await env.DB.prepare('INSERT INTO connect_feed_preferences(tenant_id,contact_id,card_id,actor_key,hidden) VALUES(?,?,?,?,?) ON CONFLICT DO UPDATE SET hidden=excluded.hidden').bind(actor.tenant_id,contact,card,who,Number(body.hidden)).run()
 }else fail(400,'Choose an update action.')
 return json(await cardSocial(env,actor,contact,card))
}

export async function postUpdate(request:Request,env:ConnectEnv,config:ConnectConfig,actor:ConnectIdentity,contact:string){
 writable(actor);const body=await readBody(request,config.origin),text=typeof body.body==='string'?body.body.trim():''
 if(!text||text.length>2000||!uuid.test(String(body.command))||!['private','relationship'].includes(String(body.visibility)))fail(400,'Enter an update and choose who can see it.')
 const prior=await env.DB.prepare('SELECT actor_key,body,visibility FROM connect_feed_posts WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,body.command).first<{actor_key:string;body:string;visibility:string}>()
 if(prior&&(prior.actor_key!==feedActor(actor)||prior.body!==text||prior.visibility!==body.visibility))fail(409,'This update changed. Please try again.')
 await env.DB.prepare('INSERT INTO connect_feed_posts(id,tenant_id,contact_id,actor_key,author_name,author_kind,body,visibility,created_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(body.command,actor.tenant_id,contact,feedActor(actor),actor.name,actor.kind,text,body.visibility,Math.floor(Date.now()/1000)).run()
 return json({id:body.command})
}

export async function observeFeed(env:ConnectEnv,tenant:string,contact:string,reference:string,snapshot:unknown,title:string,detail:string){
 const encoded=JSON.stringify(snapshot),old=await env.DB.prepare('SELECT snapshot,revision FROM connect_feed_observations WHERE tenant_id=? AND contact_id=? AND reference=?').bind(tenant,contact,reference).first<{snapshot:string;revision:number}>()
 if(!old){await env.DB.prepare('INSERT INTO connect_feed_observations(tenant_id,contact_id,reference,snapshot) VALUES(?,?,?,?) ON CONFLICT DO NOTHING').bind(tenant,contact,reference,encoded).run();return}
 if(old.snapshot===encoded)return
 const stamp=Math.floor(Date.now()/1000)
 await env.DB.batch([
  env.DB.prepare('UPDATE connect_feed_observations SET snapshot=?,revision=revision+1 WHERE tenant_id=? AND contact_id=? AND reference=? AND revision=?').bind(encoded,tenant,contact,reference,old.revision),
  env.DB.prepare('INSERT INTO connect_feed_events(id,tenant_id,contact_id,reference,revision,title,detail,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM connect_feed_observations WHERE tenant_id=? AND contact_id=? AND reference=? AND revision=? AND snapshot=?) ON CONFLICT DO NOTHING').bind(crypto.randomUUID(),tenant,contact,reference,old.revision+1,title,detail,stamp,tenant,contact,reference,old.revision+1,encoded),
 ])
}
