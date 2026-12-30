import { feedActor, feedSource, observeFeed } from './feed-social'
import type { ConnectIdentity } from './auth'
import { fail, json, readBody, type ConnectConfig, type ConnectEnv } from './config'
import { searchRead } from './search'
import { listingAddress, listingPath } from '../../../scripts/mls-grid/listing-navigation.mjs'

const key = /^[\w-]{1,120}$/
interface PropertyRow { source: string; listing_id: string; saved: number; shared_at: number | null; observed_price: number | null; created_at: number; updated_at: number }
interface PublicListing { source: string; id: string; UnparsedAddress?: string; addressWithheld?: boolean; PostalCity?: string; ListPrice?: number; StandardStatus?: string; media?: { url: string }[]; ListOfficeName?: string; ListingId?: string; ModificationTimestamp?: string }
export interface PropertyCard { source: string; id: string; address: string; url: string; price: number | null; status: string; photo: string | null; brokerage: string; mls: string; updatedAt: string | null }

export async function connectContact(env: ConnectEnv, actor: ConnectIdentity, requested?: string | null) {
  if (actor.kind === 'client') {
    if (requested && requested !== actor.contact_id) fail(404, 'This client is unavailable.')
    return actor.contact_id
  }
  if (!requested || !key.test(requested)) fail(400, 'Choose a client.')
  const contact = await env.DB.prepare(`SELECT c.id FROM contacts c JOIN connect_access a ON a.contact_id=c.id AND a.tenant_id=c.tenant_id
    JOIN users u ON u.id=c.assigned_to AND u.tenant_id=c.tenant_id AND u.is_active=1 AND u.role IN ('salesperson','broker','admin')
    WHERE c.tenant_id=? AND c.id=? AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND lower(trim(c.email))=a.email
    AND a.accepted_at IS NOT NULL AND a.revoked_at IS NULL AND (c.assigned_to=? OR ?=1)`)
    .bind(actor.tenant_id, requested, actor.user_id, Number(!actor.broker_id && ['admin','broker'].includes(actor.role))).first()
  if (!contact) fail(404, 'This client is unavailable.')
  return requested
}

export async function currentProperty(env: ConnectEnv, config: ConnectConfig, source: string, id: string): Promise<PropertyCard | null> {
  if (!key.test(source) || source.length > 40 || !key.test(id)) fail(400, 'Invalid property.')
  const response = await searchRead(env, config, '/api/listing/' + source + '/' + id)
  if (response.status === 404) return null
  if (!response.ok) fail(503, 'Property details could not be checked. Please try again.')
  const data = await response.json() as { listing?: PublicListing }
  const listing = data.listing
  if (!listing || listing.source !== source || listing.id !== id) return null
  return propertyCard(listing,config.search)
}
function propertyCard(listing: PublicListing, origin?:string|null): PropertyCard {
  return { source: listing.source, id: listing.id, address: listingAddress(listing),
    url: origin ? new URL(listingPath(listing),origin).href : listingPath(listing), price: typeof listing.ListPrice === 'number' ? listing.ListPrice : null, status: listing.StandardStatus || '',
    photo: /^\/media\/[a-f0-9]{64}$/.test(listing.media?.[0]?.url || '') ? listing.media![0].url + '?variant=cardSmall' : null,
    brokerage: listing.ListOfficeName || '', mls: listing.ListingId || '', updatedAt: listing.ModificationTimestamp || null }
}

export async function properties(request: Request, env: ConnectEnv, config: ConnectConfig, actor: ConnectIdentity) {
  const url = new URL(request.url)
  const contact = await connectContact(env, actor, url.searchParams.get('contact'))
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT * FROM connect_properties WHERE tenant_id=? AND contact_id=? ${actor.kind === 'agent' ? 'AND shared_at IS NOT NULL' : ''}
      AND (saved=1 OR shared_at IS NOT NULL) ORDER BY updated_at DESC,source,listing_id LIMIT 100`).bind(actor.tenant_id, contact).all<PropertyRow>()
    if (url.searchParams.get('keys') === '1') return json({properties:results.map(({source,listing_id,saved})=>({source,listing_id,saved}))})
    const offset=Math.min(96,Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0)))
    const cards = await Promise.all(results.slice(offset, offset+24).map(async row => ({ ...row, property: await currentProperty(env, config, row.source, row.listing_id) })))
    return json({ properties: cards, more: results.length > offset+24 })
  }
  if (request.method !== 'POST') fail(405, 'Method unavailable.')
  if (actor.kind === 'agent' && !actor.canWrite) fail(403, 'This supervision session is read-only.')
  const body = await readBody(request, config.origin)
  if (!['save','unsave','share'].includes(String(body.action)) || typeof body.source !== 'string' || typeof body.id !== 'string' || typeof body.command !== 'string' || !/^[a-f0-9-]{36}$/.test(body.command)) fail(400, 'Choose a property action.')
  if (actor.kind === 'agent' && body.action !== 'share') fail(403, 'Personal saves belong to the client.')
  const property = body.action === 'unsave' ? null : await currentProperty(env, config, body.source, body.id)
  if (body.action !== 'unsave' && !property) fail(404, 'This listing is no longer available.')
  const stamp = Math.floor(Date.now()/1000)
  if (body.action === 'unsave') {
    if (!key.test(body.source) || !key.test(body.id)) fail(400, 'Invalid property.')
    await env.DB.prepare('UPDATE connect_properties SET saved=0,updated_at=? WHERE tenant_id=? AND contact_id=? AND source=? AND listing_id=?')
      .bind(stamp,actor.tenant_id,contact,body.source,body.id).run()
  } else {
    const share = body.action === 'share'
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM connect_properties WHERE tenant_id=? AND contact_id=? AND (saved=1 OR shared_at IS NOT NULL)').bind(actor.tenant_id,contact).first<{n:number}>()
    const exists = await env.DB.prepare('SELECT 1 FROM connect_properties WHERE tenant_id=? AND contact_id=? AND source=? AND listing_id=?').bind(actor.tenant_id,contact,body.source,body.id).first()
    if (!exists && (count?.n || 0) >= 100) fail(409, 'Remove a saved property to make room.')
    const write = env.DB.prepare(`INSERT INTO connect_properties(tenant_id,contact_id,source,listing_id,saved,shared_at,observed_price,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,contact_id,source,listing_id) DO UPDATE SET
      saved=CASE WHEN ?=1 THEN 1 ELSE saved END,shared_at=COALESCE(excluded.shared_at,shared_at),updated_at=excluded.updated_at`)
      .bind(actor.tenant_id,contact,body.source,body.id,Number(!share),share?stamp:null,property!.price,stamp,stamp,Number(!share))
    if (share) {
      const text = typeof body.message === 'string' && body.message.trim() ? body.message.trim().slice(0,2000) : 'I shared a property with you.'
      const message = env.DB.prepare(`INSERT INTO connect_messages(id,tenant_id,contact_id,author,author_user_id,author_name,body,created_at,property_source,property_id)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,contact_id,id) DO NOTHING`)
        .bind(body.command,actor.tenant_id,contact,actor.kind,actor.kind==='agent'?actor.user_id:null,actor.name,text,stamp,body.source,body.id)
      const repeated = await env.DB.prepare('SELECT author,author_user_id,property_source,property_id,body FROM connect_messages WHERE tenant_id=? AND contact_id=? AND id=?').bind(actor.tenant_id,contact,body.command).first<{author:string;author_user_id:string|null;property_source:string;property_id:string;body:string}>()
      if (repeated && (repeated.author!==actor.kind || repeated.author_user_id!==(actor.kind==='agent'?actor.user_id:null) || repeated.property_source!==body.source || repeated.property_id!==body.id || repeated.body!==text)) fail(409,'This action changed. Please try again.')
      if (!repeated) await env.DB.batch([write,message])
    } else await write.run()
  }
  return json({ property }, 200)
}

interface FeedCard { id:string; kind:string; title:string; detail:string; at:number; href:string; property?:PropertyCard; properties?:PropertyCard[] }
export async function homeFeed(request: Request, env: ConnectEnv, config: ConnectConfig, actor: ConnectIdentity) {
  const person = await connectContact(env,actor,new URL(request.url).searchParams.get('contact'))
  const cards: FeedCard[] = []
  const [searches,messages,saves,contact] = await Promise.all([
    env.DB.prepare(`SELECT id,label,query,created_at FROM connect_saved_searches WHERE tenant_id=? AND contact_id=? ${actor.kind==='agent'?'AND shared_at IS NOT NULL':''} ORDER BY created_at DESC,id LIMIT 3`).bind(actor.tenant_id,person).all<{id:string;label:string;query:string;created_at:number}>(),
    env.DB.prepare("SELECT seq,body,created_at,author_name FROM connect_messages WHERE tenant_id=? AND contact_id=? AND author='agent' ORDER BY seq DESC LIMIT 6").bind(actor.tenant_id,person).all<{seq:number;body:string;created_at:number;author_name:string}>(),
    env.DB.prepare(`SELECT * FROM connect_properties WHERE tenant_id=? AND contact_id=? AND (saved=1 OR shared_at IS NOT NULL) ${actor.kind==='agent'?'AND shared_at IS NOT NULL':''} ORDER BY updated_at DESC,source,listing_id LIMIT 8`).bind(actor.tenant_id,person).all<PropertyRow>(),
    env.DB.prepare('SELECT type FROM contacts WHERE tenant_id=? AND id=?').bind(actor.tenant_id,person).first<{type:string}>(),
  ])
  let searchUnavailable=false
  await Promise.all(searches.results.map(async search => {
    try {
      const query=new URLSearchParams(search.query);query.set('limit','12');query.set('offset','0')
      const response=await searchRead(env,config,'/api/search?'+query)
      if(!response.ok)throw Error('unavailable')
      const data=await response.json() as {listings:PublicListing[];total:number;matchedTotal?:number}
      await observeFeed(env,actor.tenant_id,person,'search:'+search.id,{total:data.matchedTotal??data.total,items:data.listings.slice(0,12).map(l=>[l.source,l.id,l.ListPrice,l.StandardStatus])},'Saved search updated',search.label+' · '+(data.matchedTotal??data.total)+' current matches')
      cards.push({id:'search:'+search.id,kind:'properties',title:search.label,detail:(data.matchedTotal??data.total)+' current matches for your saved search',at:search.created_at,href:'/connect/search?saved='+encodeURIComponent(search.id),properties:data.listings.slice(0,3).map(listing=>propertyCard(listing,config.search))})
    }catch{searchUnavailable=true}
  }))
  for(const message of messages.results)cards.push({id:'message:'+message.seq,kind:'journey',title:message.author_name+' sent an update',detail:message.body.slice(0,240),at:message.created_at,href:'/connect/messages'})
  await Promise.all(saves.results.map(async row=>{
    try {
      const property=await currentProperty(env,config,row.source,row.listing_id)
      if(!property){await observeFeed(env,actor.tenant_id,person,'property:'+row.source+':'+row.listing_id,{available:false},'Saved property unavailable','Open your saved properties to review current availability.');return}
      await observeFeed(env,actor.tenant_id,person,'property:'+row.source+':'+row.listing_id,{price:property.price,status:property.status},'Saved property updated',property.address+' · '+property.status)
      const drop=row.observed_price!==null&&property.price!==null&&property.price<row.observed_price
      cards.push({id:'property:'+row.source+':'+row.listing_id,kind:'properties',title:drop?'Price lower since you saved':row.shared_at?'Shared property':'Saved property',detail:property.address,at:row.updated_at,href:property.url,property})
    }catch{searchUnavailable=true}
  }))
  const [posts,inputs,events,preferences]=await Promise.all([
    env.DB.prepare("SELECT id,author_name,body,created_at FROM connect_feed_posts WHERE tenant_id=? AND contact_id=? AND (visibility='relationship' OR actor_key=?) ORDER BY created_at DESC LIMIT 20").bind(actor.tenant_id,person,feedActor(actor)).all<{id:string;author_name:string;body:string;created_at:number}>(),
    env.DB.prepare('SELECT id,kind,status,created_at FROM connect_client_inputs WHERE tenant_id=? AND contact_id=? ORDER BY created_at DESC LIMIT 10').bind(actor.tenant_id,person).all<{id:string;kind:string;status:string;created_at:number}>(),
    env.DB.prepare('SELECT id,reference,title,detail,created_at FROM connect_feed_events WHERE tenant_id=? AND contact_id=? ORDER BY created_at DESC,id LIMIT 20').bind(actor.tenant_id,person).all<{id:string;reference:string;title:string;detail:string;created_at:number}>(),
    env.DB.prepare('SELECT card_id FROM connect_feed_preferences WHERE tenant_id=? AND contact_id=? AND actor_key=? AND hidden=1').bind(actor.tenant_id,person,feedActor(actor)).all<{card_id:string}>(),
  ])
  for(const post of posts.results)cards.push({id:'post:'+post.id,kind:'journey',title:post.author_name+' shared an update',detail:post.body,at:post.created_at,href:'/connect/messages'})
  for(const input of inputs.results)cards.push({id:'input:'+input.id,kind:'journey',title:input.kind==='offer'?'Offer details '+(input.status==='reviewed'?'reviewed':'sent to your agent'):'Contact details synced to Workspace',detail:input.kind==='offer'?'Your agent reviews these details before preparing an offer.':'Your existing CRM contact has been updated.',at:input.created_at,href:'/connect/my-details'})
  for(const event of events.results){try{await feedSource(env,actor,person,'event:'+event.id);cards.push({id:'event:'+event.id,kind:'properties',title:event.title,detail:event.detail,at:event.created_at,href:'/connect/saved'})}catch{}}
  const hidden=new Set(preferences.results.map(row=>row.card_id))
  for(let i=cards.length-1;i>=0;i--)if(hidden.has(cards[i].id))cards.splice(i,1)
  cards.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id))
  const version=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(cards))))).map(n=>n.toString(16).padStart(2,'0')).join('')
  const url=new URL(request.url),kind=url.searchParams.get('kind'),filtered=cards.filter(card=>!kind||kind==='all'||card.kind===kind)
  if (url.searchParams.has('revision') && url.searchParams.get('revision') !== version) fail(409,'The feed changed. Show the latest updates before loading more.')
  const cursor=url.searchParams.get('after')
  let start=0
  if(cursor){const index=filtered.findIndex(card=>card.id===cursor);if(index<0)fail(409,'The feed changed. Refresh to continue.');start=index+1}
  const page=filtered.slice(start,start+10)
  return json({revision:version,cards:page,next:filtered[start+10]?page[page.length-1]?.id:null,checkedAt:Date.now(),searchUnavailable,goal:contact?.type||'buyer'})
}
