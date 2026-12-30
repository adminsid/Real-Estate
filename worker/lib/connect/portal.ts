import { clientAccessPolicy, manageClientAccess } from './client-access'
import { nativeSearch, nativeSearchRequest } from './search'
import { connectContact, currentProperty, homeFeed, properties } from './collaboration'
import { originalPdf } from './documents'
import { feedInteraction,postUpdate } from './feed-social'
import { clientInputs,workspaceInputQueue } from './client-inputs'
import type { D1Database } from '@cloudflare/workers-types'
import {
  connectManager, getConnectIdentity, issueStaffHandoff, redeemStaffHandoff, requestLoginCode, signOut,
  staffFromWorkspace, startStaffHandoff, verifyLoginCode, workspaceOperator, preserveLegacyStaffSession, type ConnectIdentity, type StaffIdentity,
} from './auth'
import { connectError, emailAddress, fail, json, readBody, redirect, sendConnectEmail, type Background, type ConnectConfig, type ConnectEnv } from './config'

const seconds = () => Math.floor(Date.now() / 1000)
const idPattern = /^[\w-]{1,180}$/
const commandPattern = /^[a-f0-9-]{36}$/
const keepSearchFields = new Set([
  'q', 'borough', 'areas', 'type', 'status', 'beds', 'bedsExact', 'baths', 'minPrice', 'maxPrice',
  'minUnits', 'maxUnits', 'places', 'source', 'subtype', 'required', 'preferred', 'minArea',
  'minBuildingArea', 'minLot', 'maxTax', 'maxFee', 'availableBy', 'parking', 'bounds',
  'openHouses', 'photosOnly', 'recent', 'belowOriginal', 'sort',
])

interface ContactDetails {
  id: string
  name: string
  email: string | null
  phone: string | null
  goal: string
  lifecycle: string
  agentName: string | null
  agentId: string | null
  accepted_at: number | null
  revoked_at: number | null
  expires_at: number | null
  issued_at: number | null
  emailed_at: number | null
  invited_email: string | null
  unread?: number
}

function accessStatus(contact: ContactDetails) {
  if (!contact.issued_at) return 'new'
  if (contact.revoked_at || emailAddress(contact.email) !== contact.invited_email || !contact.agentId) return 'revoked'
  if (contact.accepted_at) return 'active'
  if ((contact.expires_at || 0) <= seconds()) return 'expired'
  return contact.emailed_at ? 'invited' : 'needs_email'
}

const contactFields = `
  c.id,trim(c.first_name || ' ' || c.last_name) AS name,c.email,c.phone,c.type AS goal,
  c.lifecycle_stage AS lifecycle,u.name AS agentName,u.id AS agentId,
  a.accepted_at,a.revoked_at,a.expires_at,a.issued_at,a.emailed_at,a.email AS invited_email`
const contactJoins = `
  FROM contacts c LEFT JOIN connect_access a ON a.tenant_id=c.tenant_id AND a.contact_id=c.id
  LEFT JOIN users u ON u.id=c.assigned_to AND u.tenant_id=c.tenant_id AND u.is_active=1
    AND u.role IN ('salesperson','broker','admin')`

async function staffContact(db: D1Database, staff: StaffIdentity, id: string) {
  const contact = await db.prepare(`
    SELECT ${contactFields} ${contactJoins}
    WHERE c.id=? AND c.tenant_id=? AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND (?=1 OR c.assigned_to=?)`
  ).bind(id, staff.tenant_id, Number(connectManager(staff)), staff.user_id).first<ContactDetails>()
  if (!contact) fail(404, 'This customer is unavailable.')
  return contact
}

function contactSummary(contact: ContactDetails) {
  return {
    id: contact.id, name: contact.name, goal: contact.goal, lifecycle: contact.lifecycle,
    agentName: contact.agentName, email: contact.email, phone: contact.phone,
    status: accessStatus(contact), unread: contact.unread || 0,
  }
}

async function staffContacts(db: D1Database, staff: StaffIdentity, url: URL) {
  const query = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 100)
  const offset = Math.min(10_000, Math.max(0, Math.floor(Number(url.searchParams.get('offset')) || 0)))
  const needsReply = url.searchParams.get('needs') === 'reply'
  const { results } = await db.prepare(`
    SELECT ${contactFields},
      (SELECT COUNT(*) FROM connect_messages m WHERE m.tenant_id=c.tenant_id AND m.contact_id=c.id
        AND m.author='client' AND m.seq>a.agent_read) AS unread
    ${contactJoins}
    WHERE c.tenant_id=? AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND (?=1 OR c.assigned_to=?)
      AND (?='' OR instr(lower(c.first_name || ' ' || c.last_name || ' ' || COALESCE(c.email,'')),?)>0)
      AND (a.id IS NOT NULL OR c.type IN ('buyer','seller','tenant','renter','landlord','both','investor'))
      AND (?=0 OR (a.accepted_at IS NOT NULL AND a.revoked_at IS NULL AND lower(trim(c.email))=a.email AND u.id IS NOT NULL))
      AND (?=0 OR COALESCE((SELECT MAX(m.seq) FROM connect_messages m WHERE m.tenant_id=c.tenant_id AND m.contact_id=c.id AND m.author='client'),0)>
        COALESCE((SELECT MAX(m.seq) FROM connect_messages m WHERE m.tenant_id=c.tenant_id AND m.contact_id=c.id AND m.author='agent'),0))
    ORDER BY CASE WHEN a.accepted_at IS NOT NULL AND a.revoked_at IS NULL THEN 0 ELSE 1 END,
      unread DESC, c.first_name COLLATE NOCASE,c.last_name COLLATE NOCASE,c.id
    LIMIT 41 OFFSET ?`
  ).bind(staff.tenant_id, Number(connectManager(staff)), staff.user_id, query, query, Number(url.searchParams.get('inbox') === '1' || needsReply), Number(needsReply), offset).all<ContactDetails>()
  return { people: results.slice(0, 40).map(contactSummary), more: results.length > 40 }
}

function workspaceLink(config: ConnectConfig, id: string) {
  return config.workspace + '/marketing/crm/' + encodeURIComponent(id)
}

async function agentOverview(env: ConnectEnv, staff: StaffIdentity) {
  const result = await env.DB.prepare(`WITH visible AS (
    SELECT c.id,a.accepted_at,a.emailed_at,a.expires_at,
      COALESCE((SELECT MAX(m.seq) FROM connect_messages m WHERE m.tenant_id=c.tenant_id AND m.contact_id=c.id AND m.author='client'),0) AS client_last,
      COALESCE((SELECT MAX(m.seq) FROM connect_messages m WHERE m.tenant_id=c.tenant_id AND m.contact_id=c.id AND m.author='agent'),0) AS agent_last
    ${contactJoins} WHERE c.tenant_id=? AND c.is_active=1 AND COALESCE(c.is_archived,0)=0
      AND (?=1 OR c.assigned_to=?) AND a.revoked_at IS NULL AND lower(trim(c.email))=a.email AND u.id IS NOT NULL
    ) SELECT COALESCE(SUM(accepted_at IS NOT NULL),0) AS connected,
      COALESCE(SUM(accepted_at IS NULL AND emailed_at IS NOT NULL AND expires_at>?),0) AS invited,
      COALESCE(SUM(accepted_at IS NOT NULL AND client_last>agent_last),0) AS awaitingReply FROM visible`)
    .bind(staff.tenant_id,Number(connectManager(staff)),staff.user_id,seconds()).first()
  const queue = await staffContacts(env.DB,staff,new URL('https://connect.invalid/contacts?needs=reply'))
  return json({metrics:result,attention:queue.people.slice(0,10)})
}

function invitationSummary(contact: ContactDetails, staff: StaffIdentity, config: ConnectConfig) {
  return {
    ...contactSummary(contact),
    canInvite: staff.canWrite && Boolean(contact.agentId && emailAddress(contact.email)),
    canRevoke: staff.canWrite && Boolean(contact.issued_at && !contact.revoked_at),
    openUrl: config.origin + '/connect/agent/start?contact=' + encodeURIComponent(contact.id),
  }
}

async function manageInvitation(
  request: Request, env: ConnectEnv, config: ConnectConfig, staff: StaffIdentity, id: string,
) {
  const contact = await staffContact(env.DB, staff, id)
  if (request.method === 'GET') return json(invitationSummary(contact, staff, config))
  if (request.method !== 'POST') fail(405, 'Method unavailable.')
  if (!staff.canWrite) fail(403, 'This Workspace session can view Connect access.')
  const { action } = await readBody(request, config.workspace)
  const now = seconds()
  if (action === 'revoke') {
    await env.DB.prepare(`
      UPDATE connect_access SET revoked_at=COALESCE(revoked_at,?),revoked_by=?
      WHERE tenant_id=? AND contact_id=? AND EXISTS (
        SELECT 1 FROM contacts c WHERE c.id=connect_access.contact_id AND c.tenant_id=connect_access.tenant_id
        AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND (?=1 OR c.assigned_to=?))`
    ).bind(now, staff.user_id, staff.tenant_id, id, Number(connectManager(staff)), staff.user_id).run()
    return json(invitationSummary(await staffContact(env.DB, staff, id), staff, config))
  }
  if (action !== 'invite') fail(400, 'Choose an invitation action.')
  const email = emailAddress(contact.email)
  if (!email || !contact.agentId) fail(400, 'Add a valid email and assign an active agent in Workspace.')
  if (accessStatus(contact) === 'active') fail(409, 'This person already has Connect access.')
  if (contact.issued_at && !contact.revoked_at && contact.issued_at > now - 60) fail(429, 'Wait one minute before sending again.')

  const duplicate = await env.DB.prepare(`
    SELECT id FROM connect_access WHERE tenant_id=? AND email=? AND contact_id<>? AND revoked_at IS NULL`
  ).bind(staff.tenant_id, email, id).first()
  if (duplicate) fail(409, 'This email already has a Connect invitation on another Workspace contact.')

  const grant = crypto.randomUUID()
  const rotateScope = `SELECT id FROM connect_access
    WHERE tenant_id=? AND contact_id=? AND
    (revoked_at IS NOT NULL OR email<>? OR (accepted_at IS NULL AND issued_at<=?))`
  const mayAssign = `SELECT 1 FROM contacts c JOIN users u ON u.id=c.assigned_to AND u.tenant_id=c.tenant_id
    WHERE c.id=? AND c.tenant_id=? AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND lower(trim(c.email))=? AND u.is_active=1
    AND u.role IN ('salesperson','broker','admin') AND (?=1 OR c.assigned_to=?)`
  const staffScope = [id, staff.tenant_id, email, Number(connectManager(staff)), staff.user_id]
  let inviteSaved = false
  try {
    const outcomes = await env.DB.batch([
      env.DB.prepare(`DELETE FROM connect_sessions WHERE access_id IN (${rotateScope}) AND EXISTS (${mayAssign})`)
        .bind(staff.tenant_id, id, email, now - 60, ...staffScope),
      env.DB.prepare(`DELETE FROM connect_challenges WHERE access_id IN (${rotateScope}) AND EXISTS (${mayAssign})`)
        .bind(staff.tenant_id, id, email, now - 60, ...staffScope),
      env.DB.prepare(`
        INSERT INTO connect_access(tenant_id,contact_id,id,email,invited_by,issued_at,expires_at)
        SELECT ?,?,?,?,?,?,? WHERE EXISTS (${mayAssign})
        ON CONFLICT(tenant_id,contact_id) DO UPDATE SET id=excluded.id,email=excluded.email,
          invited_by=excluded.invited_by,issued_at=excluded.issued_at,expires_at=excluded.expires_at,
          emailed_at=NULL,accepted_at=NULL,revoked_at=NULL,revoked_by=NULL
        WHERE connect_access.revoked_at IS NOT NULL OR connect_access.email<>excluded.email
          OR (connect_access.accepted_at IS NULL AND connect_access.issued_at<=?)`
      ).bind(staff.tenant_id, id, grant, email, staff.user_id, now, now + 7 * 86400, ...staffScope, now - 60),
    ])
    inviteSaved = Boolean(outcomes[2].meta.changes)
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) {
      fail(409, 'This email is already assigned to another Connect invitation.')
    }
    throw error
  }
  if (!inviteSaved) fail(409, 'Connect access changed. Reload the customer and try again.')
  try {
    await sendConnectEmail(env, email, 'You’re invited to Prime America Connect',
      'Your agent, ' + contact.agentName + ', invited you to Prime America Connect.\n\n' +
      'Open ' + config.origin + '/connect/ and use ' + email + ' to request a one-time sign-in code.\n\n' +
      'This invitation is available for seven days.')
  } catch {
    console.warn('connect_invitation_email_failed')
    fail(503, 'The invitation was recorded. Email could not be sent. Wait one minute and send it again.')
  }
  await env.DB.prepare('UPDATE connect_access SET emailed_at=? WHERE id=? AND revoked_at IS NULL')
    .bind(seconds(), grant).run()
  return json(invitationSummary(await staffContact(env.DB, staff, id), staff, config))
}

async function authorizeThread(db: D1Database, actor: ConnectIdentity, id: string) {
  if (actor.kind === 'client') {
    if (actor.contact_id !== id) fail(404, 'This conversation is unavailable.')
    return
  }
  const contact = await staffContact(db, actor, id)
  if (accessStatus(contact) !== 'active') fail(404, 'The customer can message you after accepting their invitation.')
}

async function conversation(
  request: Request, env: ConnectEnv, config: ConnectConfig, actor: ConnectIdentity, contactId: string, url: URL,
) {
  await authorizeThread(env.DB, actor, contactId)
  if (request.method === 'GET') {
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER
    if (!Number.isSafeInteger(before) || before < 1) fail(400, 'Invalid message page.')
    const { results } = await env.DB.prepare(`
      SELECT id,seq,author,author_name AS name,body,created_at AS sentAt,property_source AS propertySource,property_id AS propertyId
      FROM connect_messages WHERE tenant_id=? AND contact_id=? AND seq<?
      ORDER BY seq DESC LIMIT 41`
    ).bind(actor.tenant_id, contactId, before).all()
    return json({ messages: results.slice(0, 40).reverse(), more: results.length > 40 })
  }
  if (request.method !== 'POST') fail(405, 'Method unavailable.')
  const body = await readBody(request, config.origin)
  if (body.readThrough !== undefined) {
    if (!Number.isSafeInteger(body.readThrough) || Number(body.readThrough) < 1) fail(400, 'Invalid message reference.')
    if (actor.kind === 'agent' && actor.broker_id) return json({})
    const column = actor.kind === 'client' ? 'client_read' : 'agent_read'
    await env.DB.prepare(`
      UPDATE connect_access SET ${column}=MAX(${column},COALESCE((
        SELECT MAX(seq) FROM connect_messages WHERE tenant_id=? AND contact_id=? AND seq<=?
      ),0)) WHERE tenant_id=? AND contact_id=? AND revoked_at IS NULL`
    ).bind(actor.tenant_id, contactId, body.readThrough, actor.tenant_id, contactId).run()
    return json({})
  }
  if (actor.kind === 'agent' && !actor.canWrite) fail(403, 'This Workspace session can read messages.')
  const text = typeof body.message === 'string' ? body.message.trim() : ''
  const command = body.command
  if (!text || text.length > 4000 || typeof command !== 'string' || !commandPattern.test(command)) {
    fail(400, 'Enter a message of up to 4,000 characters.')
  }
  const staff = actor.kind === 'agent' ? actor : null
  const authorId = staff?.user_id || null
  const stamp = seconds()
  const record = await env.DB.prepare(`
    INSERT INTO connect_messages(id,tenant_id,contact_id,author,author_user_id,author_name,body,created_at)
    SELECT ?,?,?,?,?,?,?,? FROM connect_access a JOIN contacts c ON c.id=a.contact_id AND c.tenant_id=a.tenant_id
      JOIN users u ON u.id=c.assigned_to AND u.tenant_id=c.tenant_id
    WHERE a.tenant_id=? AND a.contact_id=? AND a.accepted_at IS NOT NULL AND a.revoked_at IS NULL
      AND c.is_active=1 AND COALESCE(c.is_archived,0)=0 AND u.is_active=1 AND u.role IN ('salesperson','broker','admin') AND lower(trim(c.email))=a.email
      AND ((? IS NOT NULL AND a.id=?) OR (? IS NOT NULL AND (?=1 OR c.assigned_to=?)))
    ON CONFLICT(tenant_id,contact_id,id) DO NOTHING`
  ).bind(command, actor.tenant_id, contactId, actor.kind, authorId, actor.name, text, stamp,
    actor.tenant_id, contactId, actor.kind === 'client' ? actor.access_id : null, actor.kind === 'client' ? actor.access_id : null,
    authorId, Number(Boolean(staff && connectManager(staff))), authorId).run()
  if (!record.meta.changes) {
    const repeat = await env.DB.prepare(`
      SELECT id FROM connect_messages WHERE tenant_id=? AND contact_id=? AND id=?
      AND author=? AND author_user_id IS ? AND body=?`
    ).bind(actor.tenant_id, contactId, command, actor.kind, authorId, text).first()
    if (!repeat) fail(409, 'This conversation changed. Reopen it and try again.')
  }
  return json({ id: command }, record.meta.changes ? 201 : 200)
}

async function savedSearches(
  request: Request, env: ConnectEnv, config: ConnectConfig, actor: ConnectIdentity,
) {
  const requested = new URL(request.url).searchParams.get('contact')
  if (actor.kind === 'agent' && (request.method !== 'GET' || !requested)) fail(403, 'Choose a client to view explicitly shared searches.')
  const [tenant, person] = [actor.tenant_id, await connectContact(env, actor, requested)]
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(`
      SELECT id,label,query,shared_at AS sharedAt FROM connect_saved_searches WHERE tenant_id=? AND contact_id=? ${actor.kind === 'agent' ? 'AND shared_at IS NOT NULL' : ''} ORDER BY created_at DESC,id`
    ).bind(tenant, person).all()
    return json({ saved: results })
  }
  if (request.method !== 'POST') fail(405, 'Method unavailable.')
  const body = await readBody(request, config.origin)
  if (['share','unshare'].includes(String(body.action)) && typeof body.id === 'string' && idPattern.test(body.id)) {
    await env.DB.prepare('UPDATE connect_saved_searches SET shared_at=? WHERE tenant_id=? AND contact_id=? AND id=?')
      .bind(body.action === 'share' ? seconds() : null, tenant, person, body.id).run()
    return json({})
  }
  if (body.action === 'remove' && typeof body.id === 'string' && idPattern.test(body.id)) {
    await env.DB.prepare('DELETE FROM connect_saved_searches WHERE id=? AND tenant_id=? AND contact_id=?')
      .bind(body.id, tenant, person).run()
    return json({})
  }
  if (body.action !== 'save' || typeof body.query !== 'string' || body.query.length > 1900) fail(400, 'This search cannot be saved.')
  const query = new URLSearchParams()
  for (const [name, value] of new URLSearchParams(body.query)) {
    if (keepSearchFields.has(name) && (value || name === 'type' || name === 'status') && value.length <= 400) query.set(name, value)
  }
  query.sort()
  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 100) : ''
  const outcome = await env.DB.prepare(`
    INSERT INTO connect_saved_searches (id,tenant_id,contact_id,label,query,created_at)
    SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM connect_saved_searches WHERE tenant_id=? AND contact_id=?)<24
      OR EXISTS (SELECT 1 FROM connect_saved_searches WHERE tenant_id=? AND contact_id=? AND query=?)
    ON CONFLICT(tenant_id,contact_id,query) DO UPDATE SET label=excluded.label`
  ).bind(crypto.randomUUID(), tenant, person, label || 'Saved property search', query.toString(), seconds(),
    tenant, person, tenant, person, query.toString()).run()
  if (!outcome.meta.changes) fail(409, 'Remove a saved search to make room for another.')
  return json({})
}

export async function workspaceConnect(request: Request, env: ConnectEnv, config: ConnectConfig) {
  try {
    const url = new URL(request.url)
    if (url.origin !== config.workspace) fail(404, 'Connect workspace access is unavailable here.')
    const session = await workspaceOperator(request, env, config)
    if (request.method === 'GET' && url.pathname === '/api/connect/handoff') {
      return await issueStaffHandoff(request, env, config, session)
    }
    if (['/api/connect/client-access', '/api/connect/client-sessions'].includes(url.pathname)) {
      return await manageClientAccess(request, env, config, await staffFromWorkspace(env, session))
    }
    const staff=await staffFromWorkspace(env,session)
    if(url.pathname==='/api/connect/inputs'&&request.method==='GET')return await workspaceInputQueue(env,staff,url.searchParams.get('includeReviewed')==='1')
    const inputPath=url.pathname.match(/^\/api\/connect\/contacts\/([\w-]{1,180})\/(inputs|feed|feed-interactions|posts)$/)
    if(inputPath){
      const contact=inputPath[1];await staffContact(env.DB,staff,contact)
      if(request.method==='POST'&&request.headers.get('Origin')!==config.workspace)fail(403,'Request origin rejected.')
      if(inputPath[2]==='inputs')return await clientInputs(request,env,config,staff,contact)
      await connectContact(env,staff,contact)
      const target=new URL(request.url);target.searchParams.set('contact',contact)
      const headers=new Headers(request.headers);headers.set('Origin',config.origin)
      const scoped=new Request(target,new Request(request,{headers}))
      if(inputPath[2]==='feed')return await homeFeed(scoped,env,config,staff)
      if(inputPath[2]==='posts')return await postUpdate(scoped,env,config,staff,contact)
      return await feedInteraction(scoped,env,config,staff,contact)
    }
    const match = url.pathname.match(/^\/api\/connect\/contacts\/([\w-]{1,180})$/)
    if (!match) fail(404, 'Connect workspace action unavailable.')
    return await manageInvitation(request, env, config, await staffFromWorkspace(env, session), match[1])
  } catch (error) {
    const result = connectError(error)
    const destination = new URL(request.url)
    if (result.status === 401 && destination.pathname === '/api/connect/handoff') {
      const login = new URL('/login', config.workspace)
      login.searchParams.set('redirect', destination.pathname + destination.search)
      return redirect(login.href)
    }
    return result
  }
}

async function listingNote(request: Request, env: ConnectEnv, config: ConnectConfig, actor: ConnectIdentity, source: string, id: string) {
  if (actor.kind !== 'client') fail(403, 'Private notes are available to the client.')
  const key = [actor.tenant_id, actor.contact_id, actor.email, source, id]
  const match = 'tenant_id=? AND contact_id=? AND owner_email=? AND source=? AND listing_id=?'
  const blank = { note: '', revision: null }
  const current = async () => await env.DB.prepare(
    'SELECT note,revision FROM connect_listing_notes WHERE ' + match
  ).bind(...key).first<{ note: string; revision: string }>() ?? blank
  if (request.method === 'GET') return json(await current())
  if (request.method !== 'POST') fail(405, 'Method unavailable.')
  const body = await readBody(request, config.origin)
  const { note: input, revision: expectRevision } = body
  if (typeof input !== 'string' || input.length > 2000 ||
    (expectRevision !== null && (typeof expectRevision !== 'string' || !commandPattern.test(expectRevision)))) {
    fail(400, 'Check the note and try again.')
  }
  const note = input.trim(), revision = crypto.randomUUID(), now = seconds()
  let save
  if (!note) {
    save = env.DB.prepare('DELETE FROM connect_listing_notes WHERE ' + match + ' AND revision=?').bind(...key, expectRevision)
  } else if (expectRevision === null) {
    save = env.DB.prepare(`INSERT INTO connect_listing_notes
      (tenant_id,contact_id,owner_email,source,listing_id,note,revision,updated_at)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`).bind(...key, note, revision, now)
  } else {
    save = env.DB.prepare('UPDATE connect_listing_notes SET note=?,revision=?,updated_at=? WHERE ' + match + ' AND revision=?')
      .bind(note, revision, now, ...key, expectRevision)
  }
  const result = await save.run()
  if (result.meta.changes) return json(note ? { note, revision } : blank)
  const latest = await current()
  if (latest.note === note) return json(latest)
  return fail(409, 'This note changed elsewhere. Copy your changes and reopen the note to see the latest version.')
}

export async function portalApi(request: Request, env: ConnectEnv, config: ConnectConfig, ctx: Background, assets: (path: string) => Promise<Response> = async () => new Response(null,{status:404})) {
  const url = new URL(request.url)
  const professional = url.pathname.startsWith('/connect/agent/api/')
  const path = url.pathname.slice((professional ? '/connect/agent/api' : '/connect/api').length)
  if (path === '/search-status') {
    if (request.method !== 'GET') fail(405, 'Method unavailable.')
    if (!config.search || request.headers.get('Origin') !== config.search) fail(403, 'Invalid request origin.')
    const signedIn = Boolean(await getConnectIdentity(request, env, config))
    return json({ signedIn }, 200, {
      'Access-Control-Allow-Origin': config.search,
      'Access-Control-Allow-Credentials': 'true',
      'Vary': 'Origin',
    })
  }
  if (request.method === 'POST' && ['/auth/code', '/auth/verify', '/auth/logout'].includes(path)) {
    const body = await readBody(request, config.origin)
    if (professional && path !== '/auth/logout') fail(403, 'Client sign-in is available from the client portal.')
    if (path === '/auth/code') return requestLoginCode(request, env, config, body, ctx)
    if (path === '/auth/verify') return verifyLoginCode(request, env, config, body)
    return signOut(request, env, config)
  }
  const activity = path === '/activity' && request.method === 'POST'
  if (activity) await readBody(request, config.origin)
  const actor = await getConnectIdentity(request, env, config, (path === '/session' && request.method === 'GET' && request.headers.get('Origin') !== config.search) || activity)
  if (path === '/session' && request.method === 'GET') {
    let user = null
    if (actor?.kind === 'agent') {
      user = { kind: actor.kind, name: actor.name, role: actor.role, broker: actor.brokerName, canWrite: actor.canWrite }
    } else if (actor) {
      const row = await env.DB.prepare(`
        SELECT c.type AS goal,(SELECT COUNT(*) FROM connect_messages m WHERE m.tenant_id=a.tenant_id
          AND m.contact_id=a.contact_id AND m.author='agent' AND m.seq>a.client_read) AS unread
        FROM connect_access a JOIN contacts c ON c.id=a.contact_id AND c.tenant_id=a.tenant_id WHERE a.id=?`
      ).bind(actor.access_id).first<{ goal: string; unread: number }>()
      user = {
        kind: actor.kind, name: actor.name, id: actor.contact_id, agent: actor.agentName, title: actor.agentTitle,
        goal: row?.goal || 'buyer', unread: row?.unread || 0,
      }
    }
    const { policy } = await clientAccessPolicy(env.DB, config.tenant)
    const headers = new Headers()
    if (actor?.kind === 'agent') await preserveLegacyStaffSession(request,env,config,headers)
    return json({ user, search: user ? config.search : null, workspace: config.workspace, clientAccess: { sessionLifetime: policy.sessionLifetime, codeLifetime: policy.codeLifetime } },200,headers)
  }
  if (!actor) fail(401, 'Sign in to Connect to continue.')
  if (activity) return json({})
  if (path==='/inputs')return clientInputs(request,env,config,actor,await connectContact(env,actor,new URL(request.url).searchParams.get('contact')))
  if (path==='/feed-interactions')return feedInteraction(request,env,config,actor,await connectContact(env,actor,new URL(request.url).searchParams.get('contact')))
  if (path==='/posts'&&request.method==='POST')return postUpdate(request,env,config,actor,await connectContact(env,actor,new URL(request.url).searchParams.get('contact')))
  if (path === '/overview' && request.method === 'GET' && actor.kind === 'agent') return agentOverview(env, actor)
  const original = path.match(/^\/documents\/([a-z-]{1,40})\/original$/)
  if (original && request.method === 'GET') return originalPdf(original[1], assets)
  if (path === '/feed' && request.method === 'GET') return homeFeed(request, env, config, actor)
  if (path === '/properties') return properties(request, env, config, actor)
  const property = path.match(/^\/property\/([\w-]{1,40})\/([\w-]{1,120})$/)
  if (property && request.method === 'GET') return json({ property: await currentProperty(env, config, property[1], property[2]) })
  if (path === '/saved-searches') return savedSearches(request, env, config, actor)
  const note = path.match(/^\/listing-notes\/([\w-]{1,40})\/([\w-]{1,120})$/)
  if (note) return listingNote(request, env, config, actor, note[1], note[2])
  if (path === '/contacts' && actor.kind === 'agent' && request.method === 'GET') {
    return json(await staffContacts(env.DB, actor, url))
  }
  const contact = path.match(/^\/contacts\/([\w-]{1,180})$/)
  if (contact && actor.kind === 'agent' && request.method === 'GET') {
    return json({ ...contactSummary(await staffContact(env.DB, actor, contact[1])), workspaceUrl: workspaceLink(config, contact[1]) })
  }
  const thread = path.match(/^\/conversations\/([\w-]{1,180})$/)
  if (thread) return conversation(request, env, config, actor, thread[1], url)
  return fail(404, 'This Connect page is unavailable.')
}

function portalHeaders(response: Response, config: ConnectConfig) {
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', 'private, no-store')
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Robots-Tag', 'noindex, nofollow')
  headers.set('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self' 'inline-speculation-rules'", "style-src 'self'", "img-src 'self' data: blob: https://tiles.openfreemap.org",
    "font-src 'self' data:", "connect-src 'self' https://tiles.openfreemap.org", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'",
    "frame-ancestors 'self'", "form-action 'self'", "frame-src 'self' " + (config.search || ''),
  ].join('; '))
  return new Response(response.body, { status: response.status, headers })
}

export async function connectPortal(
  request: Request, env: ConnectEnv, config: ConnectConfig, ctx: Background,
  assets: (path: string) => Promise<Response>,
) {
  const path = new URL(request.url).pathname
  const origin = request.headers.get('Origin')
  const accountPath = /^\/connect\/api\/(?:session|saved-searches|properties|activity|property\/[\w-]+\/[\w-]+|listing-notes\/[\w-]+\/[\w-]+)$/.test(path)
  const fromSearch = Boolean(accountPath && config.search && origin === config.search)
  const cors = (response: Response) => {
    if (!fromSearch) return response
    const headers=new Headers(response.headers)
    headers.set('Access-Control-Allow-Origin',config.search!)
    headers.set('Access-Control-Allow-Credentials','true')
    headers.set('Vary','Origin')
    return new Response(response.body,{status:response.status,headers})
  }
  try {
    if (path.startsWith('/connect/agent/api/') && origin && origin !== config.origin) fail(403, 'Request origin rejected.')
    if (request.method==='OPTIONS' && fromSearch) return cors(new Response(null,{status:204,headers:{'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'private, no-store'}}))
    if (accountPath && origin && origin!==config.origin && !fromSearch) fail(403,'Request origin rejected.')
    if (fromSearch && request.method==='POST') {
      const headers=new Headers(request.headers);headers.set('Origin',config.origin)
      request=new Request(request,{headers})
    }
    let response: Response
    if (path.startsWith('/connect/api/') || path.startsWith('/connect/agent/api/')) response = await portalApi(request, env, config, ctx, assets)
    else if (nativeSearchRequest(new URL(request.url))) response = await nativeSearch(request, env, config, ctx)
    else if (!['GET', 'HEAD'].includes(request.method)) fail(405, 'Method unavailable.')
    else if (path === '/') response = redirect(config.origin + '/connect/')
    else if (path === '/connect/agent/start') response = startStaffHandoff(request, config)
    else if (path === '/connect/agent/complete') response = await redeemStaffHandoff(request, env, config)
    else if (['/connect','/connect/'].includes(path) && new URL(request.url).searchParams.get('signin') === 'agent') response = redirect(config.origin + '/connect/agent/?signin=agent')
    else if (path === '/connect/agent') response = redirect(config.origin + '/connect/agent/')
    else if (/^\/connect\/clients(?:\/|$)/.test(path)) {
      const target = new URL(request.url); target.pathname = path.replace('/connect/clients', '/connect/agent/clients')
      response = redirect(target.href)
    }
    else if (/^\/connect\/assets\/[\w.-]+\.(?:js|css|woff2|webp|png|svg)$/.test(path)) response = await assets(path)
    else if (
      /^\/connect(?:\/agent)?(?:\/(?:home|saved|my-details|documents|search|messages|clients)?)?\/?$/.test(path) ||
      /^\/connect\/agent\/clients\/[\w-]{1,180}$/.test(path)
    ) response = await assets('/connect/index.html')
    else response = new Response('Page unavailable.', { status: 404 })
    return cors(portalHeaders(response, config))
  } catch (error) {
    return cors(portalHeaders(connectError(error), config))
  }
}
