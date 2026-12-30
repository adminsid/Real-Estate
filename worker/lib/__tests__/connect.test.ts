import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../../workers/transactions/__tests__/helpers/sqlite'
import { signJWT } from '../crypto'
import { startImpersonation } from '../auth'
import { connectPortal, workspaceConnect } from '../connect/portal'
import { getConnectConfig, type ConnectEnv } from '../connect/config'
import gateway, { type Env } from '../../index'

let store: ReturnType<typeof sqliteD1>
let env: ConnectEnv
const mail: { to: string; text: string }[] = []
const pending: Promise<unknown>[] = []
const send = vi.fn(async (email: { to: string; text: string }) => { mail.push(email) })
const ctx = { waitUntil: (work: Promise<unknown>) => { pending.push(work) } }
const workspace = 'https://workspace.example.com'
const connect = 'https://connect.example.com'

function request(path: string, base: string, cookie = '', body?: object, origin = base) {
  return new Request(new URL(path, base), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Cookie: cookie, ...(body ? { Origin: origin, 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function portal(path: string, cookie = '', body?: object, origin?: string) {
  return connectPortal(request(path, connect, cookie, body, origin), env, getConnectConfig(env)!, ctx, async () => new Response('Connect shell'))
}

async function staffPortal(path:string,cookie='',body?:object,origin?:string) {
  return portal(path.replace('/connect/api','/connect/agent/api'),cookie,body,origin)
}

async function workspaceRequest(path: string, cookie: string, body?: object, origin?: string) {
  return workspaceConnect(request(path, workspace, cookie, body, origin), env, getConnectConfig(env)!)
}

function cookieNamed(response: Response, name: string) {
  return response.headers.getSetCookie().find(value => value.startsWith(name + '='))?.split(';')[0] || ''
}

async function staffCookie(id: string, role = 'salesperson', tenant = 'tenant_primeamerica') {
  return 're_session=' + await signJWT({ userId: id, tenantId: tenant, role }, env.JWT_SECRET)
}

async function invite(id: string, staff: string) {
  return workspaceRequest('/api/connect/contacts/' + id, staff, { action: 'invite' })
}

async function clientCode(email = 'maya@example.test') {
  const response = await portal('/connect/api/auth/code', '', { email })
  await Promise.all(pending.splice(0))
  expect(response.status).toBe(202)
  return { challenge: cookieNamed(response, '__Host-pa_connect_code'), code: mail.at(-1)?.text.match(/\d{6}/)?.[0] || '' }
}

async function connectStaff(workspaceCookie: string) {
  const start = await portal('/connect/agent/start?contact=maya')
  const state = cookieNamed(start, '__Host-pa_connect_handoff')
  const launch = await workspaceRequest(start.headers.get('location')!, workspaceCookie)
  expect(launch.status).toBe(303)
  const callback = launch.headers.get('location')!
  const result = await portal(callback, state)
  expect(result.headers.get('location')).toBe(connect + '/connect/agent/clients/maya')
  return { cookie: cookieNamed(result, '__Host-pa_connect_staff'), callback, state }
}

beforeEach(() => {
  store = sqliteD1()
  for (const migration of [
    '001_init.sql', '002_contacts.sql', '043_crm_lifecycle_and_listing_inquiries.sql',
    '072_connect_portal.sql', '073_connect_listing_notes.sql', '074_connect_client_access.sql', '075_connect_shared_properties.sql', '076_connect_feed_and_client_inputs.sql',
  ]) store.sqlite.exec(readFileSync('worker/db/migrations/' + migration, 'utf8'))
  store.sqlite.exec(`
    INSERT INTO tenants(id,name,slug) VALUES('other','Other tenant','other');
    INSERT INTO users(id,tenant_id,email,password_hash,name,role) VALUES
      ('agent','tenant_primeamerica','agent@example.test','fake','Alex Agent','salesperson'),
      ('other-agent','tenant_primeamerica','other@example.test','fake','Other Agent','salesperson'),
      ('broker','tenant_primeamerica','broker@example.test','fake','Morgan Broker','broker'),
      ('elsewhere','other','elsewhere@example.test','fake','Outside Agent','salesperson');
    INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name,email,lifecycle_stage) VALUES
      ('maya','tenant_primeamerica','agent','Maya','Client','maya@example.test','active_client'),
      ('nick','tenant_primeamerica','other-agent','Nick','Buyer','nick@example.test','lead'),
      ('other','other','elsewhere','External','Buyer','outside@example.test','lead');
  `)
  env = {
    DB: store.db, EMAIL: { send }, JWT_SECRET: 'local fixture secret', FROM_EMAIL: 'mail@example.test',
    APP_BASE_URL: workspace, CONNECT_ORIGIN: connect, CONNECT_TENANT_ID: 'tenant_primeamerica',
    CONNECT_SEARCH_ORIGIN: 'https://search.example.com',
  }
  mail.length = 0
  pending.length = 0
  send.mockClear()
})
afterEach(() => { store.sqlite.close(); vi.useRealTimers() })

describe('Workspace invitations and Connect access', () => {
  it('limits legacy professional cookies to explicit agent routes and rejects swapped roles', async () => {
    const staff = await connectStaff(await staffCookie('agent'))
    const legacy = staff.cookie.replace('__Host-pa_connect_staff=','__Host-pa_connect=')
    expect((await (await portal('/connect/api/session',legacy)).json()).data.user).toBeNull()
    const migrated = await staffPortal('/connect/api/session',legacy)
    expect((await migrated.json()).data.user.kind).toBe('agent')
    expect(cookieNamed(migrated,'__Host-pa_connect_staff')).toBe(staff.cookie)
    const migratedLifetime = Number(migrated.headers.getSetCookie().find(value=>value.startsWith('__Host-pa_connect_staff='))?.match(/Max-Age=(\d+)/)?.[1])
    expect(migratedLifetime).toBeGreaterThan(0)
    expect(migratedLifetime).toBeLessThanOrEqual(6*60*60)
    await invite('maya',await staffCookie('agent'))
    const next = await clientCode()
    const clientLogin = await portal('/connect/api/auth/verify',legacy+'; '+next.challenge,{code:next.code})
    expect(clientLogin.status).toBe(200)
    expect(cookieNamed(clientLogin,'__Host-pa_connect_staff')).toBe(staff.cookie)
    expect((await (await portal('/connect/api/session',cookieNamed(clientLogin,'__Host-pa_connect'))).json()).data.user.kind).toBe('client')
    const hostile = new Request(connect+'/connect/agent/api/session',{headers:{Cookie:staff.cookie,Origin:env.CONNECT_SEARCH_ORIGIN!}})
    expect((await connectPortal(hostile,env,getConnectConfig(env)!,ctx,async()=>new Response('shell'))).status).toBe(403)
    const logout = await staffPortal('/connect/api/auth/logout',legacy,{})
    expect(cookieNamed(logout,'__Host-pa_connect')).toBe('')
    expect((await (await staffPortal('/connect/api/session',legacy)).json()).data.user).toBeNull()
    const oldPage = await portal('/connect/clients/maya?from=bookmark')
    expect(oldPage.headers.get('Location')).toBe(connect+'/connect/agent/clients/maya?from=bookmark')
  })

  it('preserves the client identity when the same browser opens professional Connect from Workspace', async () => {
    const agent = await staffCookie('agent')
    await invite('maya', agent)
    const { challenge, code } = await clientCode()
    const jar = new Map<string,string>()
    async function browser(path:string, body?:object) {
      const response = await portal(path, [...jar].map(([key,value])=>key+'='+value).join('; '), body)
      for (const header of response.headers.getSetCookie()) {
        const pair=header.split(';')[0], separator=pair.indexOf('=')
        if (/Max-Age=0(?:;|$)/i.test(header)) jar.delete(pair.slice(0,separator))
        else jar.set(pair.slice(0,separator),pair.slice(separator+1))
      }
      return response
    }
    jar.set(challenge.split('=')[0],challenge.split('=')[1])
    expect((await browser('/connect/api/auth/verify',{code})).status).toBe(200)
    expect((await (await browser('/connect/api/session')).json()).data.user.kind).toBe('client')
    const start = await browser('/connect/agent/start?contact=maya')
    const launch = await workspaceRequest(start.headers.get('Location')!,agent)
    expect(launch.status).toBe(303)
    expect((await browser(launch.headers.get('Location')!)).status).toBe(303)
    // A different tab still uses the client's ordinary Connect API and Search account bridge.
    expect((await (await browser('/connect/api/session')).json()).data.user.kind).toBe('client')
    expect((await (await browser('/connect/agent/api/session')).json()).data.user.kind).toBe('agent')
    expect((await browser('/connect/api/saved-searches')).status).toBe(200)
    const allCookies = [...jar].map(([key,value])=>key+'='+value).join('; ')
    const clientOnly = allCookies.split('; ').filter(pair=>!pair.startsWith('__Host-pa_connect_staff=')).join('; ')
    const staffOnly = allCookies.split('; ').filter(pair=>!pair.startsWith('__Host-pa_connect=')).join('; ')
    const forgedStaff = clientOnly.replace('__Host-pa_connect=', '__Host-pa_connect_staff=')
    expect((await (await portal('/connect/agent/api/session',forgedStaff)).json()).data.user).toBeNull()
    expect((await (await portal('/connect/api/session',staffOnly)).json()).data.user).toBeNull()
    expect((await (await portal('/connect/agent/api/session',clientOnly)).json()).data.user).toBeNull()
    const search = await connectPortal(new Request(connect+'/connect/api/session',{headers:{Origin:env.CONNECT_SEARCH_ORIGIN!,Cookie:allCookies}}),env,getConnectConfig(env)!,ctx,async()=>new Response('shell'))
    expect((await search.json()).data.user.kind).toBe('client')
    expect((await portal('/connect/agent/api/auth/code',allCookies,{email:'maya@example.test'})).status).toBe(403)
    // Re-verifying the client changes only the client cookie and preserves the professional.
    const again = await clientCode()
    jar.set(again.challenge.split('=')[0],again.challenge.split('=')[1])
    expect((await browser('/connect/api/auth/verify',{code:again.code})).status).toBe(200)
    expect((await (await browser('/connect/agent/api/session')).json()).data.user.kind).toBe('agent')
    // Each sign-out ends only its own role.
    expect((await browser('/connect/api/auth/logout',{})).status).toBe(200)
    expect((await (await browser('/connect/api/session')).json()).data.user).toBeNull()
    expect((await (await browser('/connect/agent/api/session')).json()).data.user.kind).toBe('agent')
    const restore = await clientCode()
    jar.set(restore.challenge.split('=')[0],restore.challenge.split('=')[1])
    expect((await browser('/connect/api/auth/verify',{code:restore.code})).status).toBe(200)
    expect((await browser('/connect/agent/api/auth/logout',{})).status).toBe(200)
    expect((await (await browser('/connect/agent/api/session')).json()).data.user).toBeNull()
    expect((await (await browser('/connect/api/session')).json()).data.user.kind).toBe('client')
  })

  it('shares a read-only session indicator with the configured Search origin', async () => {
    const search = env.CONNECT_SEARCH_ORIGIN!
    const status = (origin: string, cookie = '', method = 'GET') => connectPortal(
      new Request(connect + '/connect/api/search-status', {method, headers: {Origin: origin, Cookie: cookie}}),
      env, getConnectConfig(env)!, ctx, async () => new Response('Connect shell'),
    )
    expect(await (await status(search)).json()).toEqual({success: true, data: {signedIn: false}})
    expect((await status(search, '', 'POST')).status).toBe(405)
    const agent = await staffCookie('agent')
    expect((await invite('maya', agent)).status).toBe(200)
    const {challenge, code} = await clientCode()
    const session = cookieNamed(await portal('/connect/api/auth/verify', challenge, {code}), '__Host-pa_connect')
    const lastSeen = () => store.sqlite.prepare('SELECT last_seen_at FROM connect_sessions WHERE access_id IS NOT NULL').get()
    const seen = lastSeen()
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 30_000)
    const denied = await status('https://unrelated.example.com', session)
    expect(denied.status).toBe(403)
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const response = await status(search, session)
    expect(await response.json()).toEqual({success: true, data: {signedIn: true}})
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(search)
    expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true')
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(response.headers.has('Set-Cookie')).toBe(false)
    expect(lastSeen()).toEqual(seen)
    expect((await workspaceRequest('/api/connect/contacts/maya', agent, {action:'revoke'})).status).toBe(200)
    expect(await (await status(search, session)).json()).toEqual({success: true, data: {signedIn: false}})
  })
  it('exposes the separate portal through the Workspace gateway only when configured', async () => {
    const runtime = ctx as Parameters<typeof gateway.fetch>[2]
    const config = env as Env
    const response = await gateway.fetch(request('/connect/api/session', connect), config, runtime)
    expect(await response.json()).toMatchObject({ data: { user: null, search: null } })
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    const missing = await gateway.fetch(request('/api/connect/contacts/maya', workspace), {
      ...config, CONNECT_ORIGIN: undefined,
    }, runtime)
    expect(missing.status).toBe(404)
    expect(missing.headers.get('Cache-Control')).toBe('private, no-store')
  })
  it('restricts invitations to eligible staff and accepts a browser-bound code once', async () => {
    const actor = await staffCookie('agent')
    expect((await invite('nick', actor)).status).toBe(404)
    expect((await invite('other', actor)).status).toBe(404)
    expect((await invite('maya', await staffCookie('elsewhere', 'salesperson', 'other'))).status).toBe(403)
    expect((await workspaceRequest('/api/connect/contacts/maya', actor, { action: 'invite' }, 'https://other.example.com')).status).toBe(403)
    expect(send).not.toHaveBeenCalled()

    expect((await invite('maya', actor)).status).toBe(200)
    expect(mail[0]).toMatchObject({ to: 'maya@example.test' })
    expect(mail[0].text).toContain(connect + '/connect/')
    const { challenge, code } = await clientCode()
    expect(challenge).toBeTruthy()
    expect(code).toMatch(/^\d{6}$/)
    expect((await portal('/connect/api/auth/verify', '', { code })).status).toBe(401)
    const accepted = await portal('/connect/api/auth/verify', challenge, { code })
    expect(accepted.status).toBe(200)
    const session = cookieNamed(accepted, '__Host-pa_connect')
    expect(accepted.headers.get('cache-control')).toBe('private, no-store')
    expect(accepted.headers.getSetCookie()[0]).toContain('HttpOnly')
    expect(accepted.headers.getSetCookie()[0]).toContain('Secure')
    expect((await portal('/connect/api/auth/verify', challenge, { code })).status).toBe(401)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({
      data: { user: { kind: 'client', name: 'Maya Client', agent: 'Alex Agent' }, search: env.CONNECT_SEARCH_ORIGIN },
    })
    expect((await portal('/connect/api/contacts', session)).status).toBe(404)
    expect((await portal('/connect/api/conversations/nick', session)).status).toBe(404)
    expect((await workspaceRequest('/api/connect/contacts/maya', actor, { action: 'revoke' })).status).toBe(200)
    expect((await portal('/connect/api/conversations/maya', session)).status).toBe(401)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({ data: { user: null, search: null } })
  })

  it('remembers an invited client across returning visits for 180 days without another email', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const started = Date.now()
    await invite('maya', await staffCookie('agent'))
    const { challenge, code } = await clientCode()
    const signedIn = await portal('/connect/api/auth/verify', challenge, { code })
    const session = cookieNamed(signedIn, '__Host-pa_connect')
    expect(signedIn.headers.getSetCookie().find(value => value.startsWith('__Host-pa_connect=')))
      .toContain('Max-Age=15552000')
    const delivered = mail.length

    // A fresh request represents reopening Connect with the browser's saved cookie.
    vi.setSystemTime(started + 45 * 24 * 60 * 60 * 1000)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({
      data: { user: { kind: 'client', name: 'Maya Client' } },
    })
    expect(mail).toHaveLength(delivered)
    expect((await portal('/connect/api/auth/logout', session, {})).status).toBe(200)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({ data: { user: null } })
  })

  it('uses a temporary browser session when the client does not want to stay signed in', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const started = Date.now()
    await invite('maya', await staffCookie('agent'))
    const { challenge, code } = await clientCode()
    const signedIn = await portal('/connect/api/auth/verify', challenge, { code, remember: false })
    expect(signedIn.status).toBe(200)
    const sessionHeader = signedIn.headers.getSetCookie().find(value => value.startsWith('__Host-pa_connect='))!
    expect(sessionHeader).not.toContain('Max-Age=')
    expect(sessionHeader).toContain('HttpOnly')
    expect(sessionHeader).toContain('Secure')
    const session = cookieNamed(signedIn, '__Host-pa_connect')
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({ data: { user: { kind: 'client' } } })
    vi.setSystemTime(started + 13 * 60 * 60 * 1000)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({ data: { user: null } })
  })

  it('ends remembered access on revocation and at the 180-day expiry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const started = Date.now()
    const actor = await staffCookie('agent')
    await invite('maya', actor)
    const { challenge, code } = await clientCode()
    const session = cookieNamed(await portal('/connect/api/auth/verify', challenge, { code, remember: true }), '__Host-pa_connect')
    vi.setSystemTime(started + 179 * 24 * 60 * 60 * 1000)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({ data: { user: { kind: 'client' } } })
    vi.setSystemTime(started + 180 * 24 * 60 * 60 * 1000)
    expect(await (await portal('/connect/api/session', session)).json()).toMatchObject({ data: { user: null } })

    vi.setSystemTime(started + 45 * 24 * 60 * 60 * 1000)
    // Revocation checks the current Workspace operator, with a fresh staff sign-in.
    expect((await workspaceRequest('/api/connect/contacts/maya', await staffCookie('agent'), { action: 'revoke' })).status).toBe(200)
    expect((await portal('/connect/api/conversations/maya', session)).status).toBe(401)
  })

  it('does not send a code to an uninvited email and locks a repeatedly guessed challenge', async () => {
    const actor = await staffCookie('agent')
    await invite('maya', actor)
    const sent = mail.length
    expect((await clientCode('nick@example.test')).challenge).toBeTruthy()
    expect(mail).toHaveLength(sent)
    const { challenge, code } = await clientCode()
    const wrong = code === '000000' ? '000001' : '000000'
    for (let attempt = 0; attempt < 6; attempt++) {
      expect((await portal('/connect/api/auth/verify', challenge, { code: wrong })).status).toBe(401)
    }
    expect((await portal('/connect/api/auth/verify', challenge, { code })).status).toBe(401)
  })

  it('keeps listing notes private to the verified client and rejects stale edits', async () => {
    const actor = await staffCookie('agent')
    await invite('maya', actor)
    const { challenge, code } = await clientCode()
    const session = cookieNamed(await portal('/connect/api/auth/verify', challenge, { code }), '__Host-pa_connect')
    const path = '/connect/api/listing-notes/onekey2/KEY-1'
    expect((await portal(path)).status).toBe(401)
    expect(await (await portal(path, session)).json()).toMatchObject({ data: { note: '', revision: null } })
    const body = { note: 'Ask about the backyard fence.', revision: null }
    expect((await portal(path, session, body, 'https://unrelated.example.com')).status).toBe(403)
    const saved = (await (await portal(path, session, body)).json()).data
    expect(saved).toMatchObject({ note: body.note, revision: expect.any(String) })
    expect(await (await portal(path, session, body)).json()).toMatchObject({ data: saved })
    expect((await portal(path, session, { note: 'Stale edits', revision: null })).status).toBe(409)
    expect(await (await portal(path, session)).json()).toMatchObject({ data: saved })
    expect((await staffPortal(path, (await connectStaff(actor)).cookie)).status).toBe(403)
    expect(await (await portal(path.replace('KEY-1', 'KEY-2'), session)).json()).toMatchObject({ data: { note: '' } })
    expect(await (await portal(path, session, { note: '', revision: saved.revision })).json()).toMatchObject({ data: { note: '', revision: null } })
    expect((await portal(path, session, body)).status).toBe(200)
    await workspaceRequest('/api/connect/contacts/maya', actor, { action: 'revoke' })
    expect((await portal(path, session)).status).toBe(401)
    store.sqlite.prepare('UPDATE contacts SET email=? WHERE id=?').run('new@example.test', 'maya')
    await invite('maya', actor)
    const next = await clientCode('new@example.test')
    const changed = cookieNamed(await portal('/connect/api/auth/verify', next.challenge, { code: next.code }), '__Host-pa_connect')
    expect(await (await portal(path, changed)).json()).toMatchObject({ data: { note: '', revision: null } })
  })

  it('keeps the supervising broker and terminates access when Workspace ends the view', async () => {
    const view = await startImpersonation(
      { userId: 'broker', tenantId: 'tenant_primeamerica', role: 'broker' }, 'agent', 'Review case', store.db, env.JWT_SECRET,
    )
    const session = await connectStaff('re_session=' + view.jwt)
    const data = await (await staffPortal('/connect/api/session', session.cookie)).json()
    expect(data).toMatchObject({ data: { user: { name: 'Alex Agent', broker: 'Morgan Broker', canWrite: false } } })
    const list = await (await staffPortal('/connect/api/contacts', session.cookie)).json() as { data: { people: { id: string }[] } }
    expect(list.data.people.map(person => person.id)).toEqual(['maya'])
    expect((await invite('maya', 're_session=' + view.jwt)).status).toBe(403)
    expect(cookieNamed(await portal(session.callback, session.state), '__Host-pa_connect_staff')).toBe('')
    store.sqlite.exec("UPDATE impersonation_audit_log SET ended_at=datetime('now')")
    expect((await staffPortal('/connect/api/contacts', session.cookie)).status).toBe(401)
  })

  it('shares one conversation and keeps saved search filters with the signed-in client', async () => {
    const actor = await staffCookie('agent')
    await invite('maya', actor)
    const { challenge, code } = await clientCode()
    const client = cookieNamed(await portal('/connect/api/auth/verify', challenge, { code }), '__Host-pa_connect')
    const agent = (await connectStaff(actor)).cookie
    const thread = '/connect/api/conversations/maya'
    const outgoing = { command: crypto.randomUUID(), message: 'Can we discuss the property tomorrow?' }
    expect((await portal(thread, client, outgoing)).status).toBe(201)
    expect((await portal(thread, client, outgoing)).status).toBe(200)
    expect((await staffPortal(thread, agent, { command: crypto.randomUUID(), message: 'Yes, I can call at 1.' })).status).toBe(201)
    const visible = await (await portal(thread, client)).json() as { data: { messages: { author: string }[] } }
    expect(visible.data.messages.map(message => message.author)).toEqual(['client', 'agent'])
    const anotherAgent = (await connectStaff(await staffCookie('other-agent'))).cookie
    expect((await staffPortal(thread, anotherAgent)).status).toBe(404)
    expect((await portal('/connect/api/saved-searches', client, {
      action: 'save', query: 'borough=Queens&maxPrice=900000&offset=24&saved=private&type=', label: 'Queens, up to $900,000',
    })).status).toBe(200)
    expect(await (await portal('/connect/api/saved-searches', client)).json()).toMatchObject({
      data: { saved: [{ label: 'Queens, up to $900,000', query: 'borough=Queens&maxPrice=900000&type=' }] },
    })
    expect((await staffPortal('/connect/api/saved-searches', agent)).status).toBe(403)
  })
})

describe('Native Search and shared property feed', () => {
  const listing = { source: 'onekey2', id: 'fixture', UnparsedAddress: '100 Fictional Avenue', ListPrice: 700000, StandardStatus: 'Active', ListOfficeName: 'Fictional Brokerage', ListingId: 'TEST-ONLY', media: [] }
  async function fixtureClient() {
    await invite('maya', await staffCookie('agent'))
    const { challenge, code } = await clientCode()
    const client = cookieNamed(await portal('/connect/api/auth/verify', challenge, { code }), '__Host-pa_connect')
    env.CONNECT_SEARCH = { fetch: vi.fn(async input => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      if (url.pathname.startsWith('/api/listing/')) return Response.json({ listing })
      if (url.pathname === '/api/search') return Response.json({ listings: [listing], total: 1 })
      return new Response('<main>Native Search fixture</main>', {headers: {'Content-Type': 'text/html'}})
    }) }
    return client
  }
  it('requires Connect authorization before calling the private Search binding', async () => {
    const client = await fixtureClient()
    expect((await portal('/api/search')).status).toBe(401)
    expect((await portal('/connect/search')).status).toBe(302)
    expect(env.CONNECT_SEARCH!.fetch).not.toHaveBeenCalled()
    const launch=await portal('/connect/search?borough=Queens',client)
    expect(launch.status).toBe(302)
    expect(launch.headers.get('Location')).toBe('https://search.example.com/?borough=Queens')
    expect((await portal('/api/search?borough=Queens', client)).status).toBe(200)
    expect(env.CONNECT_SEARCH!.fetch).toHaveBeenCalledOnce()
    const call = vi.mocked(env.CONNECT_SEARCH!.fetch).mock.calls[0][0]
    expect(call).toBeInstanceOf(Request)
    if (!(call instanceof Request)) throw Error('Expected constructed service request')
    expect(call.headers.get('Cookie')).toBeNull()
    expect(call.headers.get('X-Connect-Client')).toBe('1')
    expect(new URL(call.url).searchParams.get('borough')).toBe('Queens')
    expect((await portal('/api/listing/onekey2/fixture/enrich', client, {}, 'https://attacker.example')).status).toBe(403)
    await workspaceRequest('/api/connect/contacts/maya', await staffCookie('agent'), {action:'revoke'})
    expect((await portal('/api/search', client)).status).toBe(401)
  })
  it('keeps saves private and shares one canonical property message on retries', async () => {
    const client = await fixtureClient()
    const agent = (await connectStaff(await staffCookie('agent'))).cookie
    const save = { action:'save', source:'onekey2', id:'fixture', command:crypto.randomUUID() }
    expect((await portal('/connect/api/properties', client, save)).status).toBe(200)
    expect(await (await staffPortal('/connect/api/properties?contact=maya', agent)).json()).toMatchObject({data:{properties:[]}})
    const share = {...save, action:'share', command:crypto.randomUUID()}
    expect((await portal('/connect/api/properties', client, share)).status).toBe(200)
    expect((await portal('/connect/api/properties', client, share)).status).toBe(200)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS n FROM connect_messages').get()).toMatchObject({n:1})
    expect(await (await staffPortal('/connect/api/overview', agent)).json()).toMatchObject({data:{metrics:{connected:1,awaitingReply:1},attention:[{id:'maya'}]}})
    expect(await (await staffPortal('/connect/api/conversations/maya', agent)).json()).toMatchObject({data:{messages:[{propertySource:'onekey2',propertyId:'fixture'}]}})
    const other = (await connectStaff(await staffCookie('other-agent'))).cookie
    expect((await staffPortal('/connect/api/properties?contact=maya', other)).status).toBe(404)
    expect((await portal('/connect/api/properties?contact=nick', client)).status).toBe(404)
    expect((await portal('/connect/api/properties', client, {...share,id:'different'})).status).toBe(404)
  })
  it('keeps professional media in the professional namespace without using client credentials', async () => {
    const client = await fixtureClient(), staff = (await connectStaff(await staffCookie('agent'))).cookie
    const path = '/connect/agent/media/' + 'a'.repeat(64)
    expect((await portal(path,client)).status).toBe(401)
    expect((await portal('/media/'+'a'.repeat(64),staff)).status).toBe(401)
    expect((await portal(path,staff)).status).toBe(200)
    const binding = env.CONNECT_SEARCH!.fetch as ReturnType<typeof vi.fn>
    expect(new URL(binding.mock.calls.at(-1)![0].url).pathname).toBe('/media/'+'a'.repeat(64))
  })
  it('makes the feed deterministic and leaves messages unread and sessions untouched', async () => {
    const client = await fixtureClient()
    const agent = (await connectStaff(await staffCookie('agent'))).cookie
    await portal('/connect/api/saved-searches', client, {action:'save',query:'borough=Queens',label:'My Queens search'})
    await staffPortal('/connect/api/conversations/maya', agent, {command:crypto.randomUUID(),message:'I have an update for you.'})
    const before = store.sqlite.prepare('SELECT client_read FROM connect_access WHERE contact_id=?').get('maya')
    const activity = store.sqlite.prepare('SELECT last_seen_at FROM connect_sessions WHERE access_id IS NOT NULL').get()
    const first = await (await portal('/connect/api/feed', client)).json()
    const second = await (await portal('/connect/api/feed', client)).json()
    expect(first.data.revision).toBe(second.data.revision)
    expect(first.data.cards).toEqual(second.data.cards)
    expect(first.data.cards.map((card:{kind:string})=>card.kind)).toContain('properties')
    expect(store.sqlite.prepare('SELECT client_read FROM connect_access WHERE contact_id=?').get('maya')).toEqual(before)
    expect(store.sqlite.prepare('SELECT last_seen_at FROM connect_sessions WHERE access_id IS NOT NULL').get()).toEqual(activity)
    expect((await portal('/connect/api/feed?revision=stale',client)).status).toBe(409)
    expect((await staffPortal('/connect/api/feed', agent)).status).toBe(400)
    const saved = store.sqlite.prepare('SELECT id FROM connect_saved_searches WHERE contact_id=?').get('maya') as {id:string}
    expect(await (await staffPortal('/connect/api/saved-searches?contact=maya', agent)).json()).toMatchObject({data:{saved:[]}})
    expect((await portal('/connect/api/saved-searches',client,{action:'share',id:saved.id})).status).toBe(200)
    expect(await (await staffPortal('/connect/api/saved-searches?contact=maya', agent)).json()).toMatchObject({data:{saved:[{id:saved.id}]}})
  })
  it('uses the complete match count and the shared address formatter for summary records', async () => {
    const client=await fixtureClient()
    env.CONNECT_SEARCH={fetch:async()=>Response.json({total:2500,matchedTotal:5272,listings:[{source:'onekey2',id:'summary',StreetNumber:'123',StreetName:'Fictional',StreetSuffix:'Avenue',UnitNumber:'2A',ListPrice:700000}]})}
    await portal('/connect/api/saved-searches',client,{action:'save',query:'borough=Queens',label:'My search'})
    expect(await (await portal('/connect/api/feed',client)).json()).toMatchObject({data:{cards:[{detail:'5272 current matches for your saved search',properties:[{address:'123 Fictional Avenue #2A'}]}]}})
  })
  it('keeps private comments private and lets the assigned agent engage after sharing',async()=>{
    const client=await fixtureClient(),agent=await staffCookie('agent'),other=await staffCookie('other-agent')
    await portal('/connect/api/saved-searches',client,{action:'save',query:'borough=Queens',label:'Private search'})
    const saved=store.sqlite.prepare('SELECT id FROM connect_saved_searches WHERE contact_id=?').get('maya') as {id:string}
    const card='search:'+saved.id
    const comment={card,action:'comment',body:'I like this area.',command:crypto.randomUUID()}
    expect((await portal('/connect/api/feed-interactions',client,comment)).status).toBe(200)
    expect((await portal('/connect/api/feed-interactions',client,comment)).status).toBe(200)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS n FROM connect_feed_comments').get()).toMatchObject({n:1})
    expect((await workspaceRequest('/api/connect/contacts/maya/feed-interactions?card='+card,agent)).status).toBe(404)
    await portal('/connect/api/feed-interactions',client,{card,action:'like',liked:true})
    await portal('/connect/api/feed-interactions',client,{card,action:'like',liked:true})
    expect(store.sqlite.prepare('SELECT COUNT(*) AS n FROM connect_feed_likes').get()).toMatchObject({n:1})
    await portal('/connect/api/feed-interactions',client,{card,action:'visibility',visibility:'relationship'})
    expect(await (await workspaceRequest('/api/connect/contacts/maya/feed-interactions?card='+card,agent)).json()).toMatchObject({data:{visibility:'relationship',likeCount:1,comments:[{body:'I like this area.'}]}})
    expect((await workspaceRequest('/api/connect/contacts/maya/feed-interactions',other,{card,action:'like',liked:true})).status).toBe(404)
    expect((await workspaceRequest('/api/connect/contacts/maya/feed-interactions',agent,{card,action:'comment',body:'Let’s review the options.',command:crypto.randomUUID()})).status).toBe(200)
    await portal('/connect/api/feed-interactions',client,{card,action:'visibility',visibility:'private'})
    expect((await workspaceRequest('/api/connect/contacts/maya/feed-interactions?card='+card,agent)).status).toBe(404)
  })
  it('updates the same CRM contact and delivers proposed offer details into Workspace',async()=>{
    const client=await fixtureClient(),agent=await staffCookie('agent')
    const profile=await (await portal('/connect/api/inputs',client)).json()
    const update={action:'profile',first_name:'Maya',last_name:'Client',phone:'555-0100',address:'Fictional contact address',revision:profile.data.revision,command:crypto.randomUUID()}
    expect((await portal('/connect/api/inputs',client,update)).status).toBe(200)
    expect((await portal('/connect/api/inputs',client,update)).status).toBe(200)
    expect(store.sqlite.prepare('SELECT phone,address,email FROM contacts WHERE id=?').get('maya')).toMatchObject({phone:'555-0100',address:'Fictional contact address',email:'maya@example.test'})
    expect((await portal('/connect/api/inputs',client,{...update,command:crypto.randomUUID(),phone:'555-0199'})).status).toBe(409)
    const offer={action:'offer',property:'100 Fictional Avenue',price:'700000',financing:'financing',notes:'Please discuss with me.',command:crypto.randomUUID()}
    expect((await portal('/connect/api/inputs',client,offer)).status).toBe(200)
    expect((await portal('/connect/api/inputs',client,offer)).status).toBe(200)
    const queue=await (await workspaceRequest('/api/connect/inputs',agent)).json()
    expect(queue.data.inputs).toHaveLength(1)
    expect(JSON.parse(queue.data.inputs[0].payload)).toMatchObject({price:700000,intent:'agent_review'})
    expect((await workspaceRequest('/api/connect/contacts/maya/inputs',agent,{action:'review',id:offer.command})).status).toBe(200)
    expect((await (await workspaceRequest('/api/connect/inputs',agent)).json()).data.inputs).toHaveLength(0)
    expect((await (await workspaceRequest('/api/connect/inputs?includeReviewed=1',agent)).json()).data.inputs[0].id).toBe(offer.command)
  })
  it('records real saved-property changes once and keeps hidden feed items hidden',async()=>{
    const client=await fixtureClient()
    await portal('/connect/api/properties',client,{action:'save',source:'onekey2',id:'fixture',command:crypto.randomUUID()})
    await portal('/connect/api/feed',client)
    env.CONNECT_SEARCH={fetch:async()=>Response.json({listing:{...listing,ListPrice:650000}})}
    await portal('/connect/api/feed',client)
    await portal('/connect/api/feed',client)
    expect(store.sqlite.prepare('SELECT COUNT(*) AS n FROM connect_feed_events').get()).toMatchObject({n:1})
    const card='property:onekey2:fixture'
    await portal('/connect/api/feed-interactions',client,{card,action:'hide',hidden:true})
    const feed=await (await portal('/connect/api/feed',client)).json()
    expect(feed.data.cards.some((item:{id:string})=>item.id===card)).toBe(false)
    expect(feed.data.cards.some((item:{id:string})=>item.id.startsWith('event:'))).toBe(true)
  })
  it('allows the dedicated Search origin to save to the account without exposing auth endpoints',async()=>{
    const client=await fixtureClient(),origin=env.CONNECT_SEARCH_ORIGIN!
    const response=await portal('/connect/api/saved-searches',client,{action:'save',query:'borough=Queens',label:'Search-site save'},origin)
    expect(response.status).toBe(200)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    expect((await portal('/connect/api/saved-searches',client,{action:'save',query:'borough=Queens'},'https://attacker.example')).status).toBe(403)
    expect((await portal('/connect/api/auth/code','',{email:'maya@example.test'},origin)).status).toBe(403)
  })
})

describe('Client access policy and sessions manager', () => {
  async function policySave(changes: Record<string, unknown>) {
    const broker = await staffCookie('broker', 'broker')
    const current = await (await workspaceRequest('/api/connect/client-access', broker)).json() as {
      data: { policy: Record<string, unknown>; version: number }
    }
    return workspaceRequest('/api/connect/client-access', broker, { ...current.data.policy, version: current.data.version, ...changes })
  }
  async function signInClient() {
    const { challenge, code } = await clientCode()
    return cookieNamed(await portal('/connect/api/auth/verify', challenge, { code }), '__Host-pa_connect')
  }
  async function resend(challenge: string) {
    const result = await portal('/connect/api/auth/code', challenge, { email: 'maya@example.test' })
    await Promise.all(pending.splice(0))
    return { challenge: cookieNamed(result, '__Host-pa_connect_code'), code: mail.at(-1)?.text.match(/\d{6}/)?.[0] || '' }
  }
  it('restricts settings to management, rejects cross-origin saves, and detects stale edits', async () => {
    expect((await workspaceRequest('/api/connect/client-access', await staffCookie('agent'))).status).toBe(403)
    expect((await workspaceRequest('/api/connect/client-sessions', await staffCookie('agent'))).status).toBe(403)
    const broker = await staffCookie('broker', 'broker')
    const result = await (await workspaceRequest('/api/connect/client-access', broker)).json() as { data: { policy: object; version: number } }
    const body = { ...result.data.policy, version: result.data.version, sessionLifetime: 2592000 }
    expect((await workspaceRequest('/api/connect/client-access', broker, body, 'https://elsewhere.example.com')).status).toBe(403)
    expect((await workspaceRequest('/api/connect/client-access', broker, { ...body, sessionLifetime: -1 })).status).toBe(400)
    expect((await workspaceRequest('/api/connect/client-access', broker, body)).status).toBe(200)
    expect((await workspaceRequest('/api/connect/client-access', broker, body)).status).toBe(409)
    expect(store.sqlite.prepare('SELECT actor_id,action FROM connect_client_access_audit').all()).toEqual([{ actor_id: 'broker', action: 'policy_updated' }])
  })
  it('blocks supervised policy changes and never lists staff sessions in the client manager', async () => {
    const view = await startImpersonation({ userId: 'broker', tenantId: 'tenant_primeamerica', role: 'broker' }, 'agent', 'Pilot review', store.db, env.JWT_SECRET)
    expect((await workspaceRequest('/api/connect/client-access', 're_session=' + view.jwt)).status).toBe(403)
    await connectStaff(await staffCookie('agent'))
    const response = await workspaceRequest('/api/connect/client-sessions', await staffCookie('broker', 'broker'))
    expect(await response.json()).toMatchObject({ data: { sessions: [] } })
  })
  it('uses saved code and session durations and checks code expiry', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    expect((await policySave({ codeLifetime: 300, sessionLifetime: 43200 })).status).toBe(200)
    await invite('maya', await staffCookie('agent'))
    const started = Date.now()
    const first = await clientCode()
    expect(mail.at(-1)?.text).toContain('5 minutes')
    vi.setSystemTime(started + 300000)
    expect((await portal('/connect/api/auth/verify', first.challenge, { code: first.code })).status).toBe(401)
    const next = await clientCode()
    const signedIn = await portal('/connect/api/auth/verify', next.challenge, { code: next.code })
    expect(signedIn.headers.getSetCookie()[0]).toContain('Max-Age=43200')
  })
  it('expires older codes after a successful resend and preserves them if delivery fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    await invite('maya', await staffCookie('agent'))
    const first = await clientCode()
    send.mockRejectedValueOnce(new Error('mail delivery unavailable'))
    const failed = await resend(first.challenge)
    expect((await portal('/connect/api/auth/verify', failed.challenge, { code: first.code })).status).toBe(200)
    vi.setSystemTime(Date.now() + 11 * 60000)
    // A different browser begins another sign-in; a successful replacement invalidates its earlier code.
    const second = await clientCode()
    const third = await resend(second.challenge)
    expect((await portal('/connect/api/auth/verify', second.challenge, { code: second.code })).status).toBe(401)
    expect((await portal('/connect/api/auth/verify', third.challenge, { code: third.code })).status).toBe(200)
  })
  it('can keep earlier browser-bound codes on resend while keeping each code single-use', async () => {
    expect((await policySave({ expireOnResend: false })).status).toBe(200)
    await invite('maya', await staffCookie('agent'))
    const first = await clientCode()
    const second = await resend(first.challenge)
    expect((await portal('/connect/api/auth/verify', '', { code: first.code })).status).toBe(401)
    expect((await portal('/connect/api/auth/verify', second.challenge, { code: first.code })).status).toBe(200)
    expect((await portal('/connect/api/auth/verify', first.challenge, { code: first.code })).status).toBe(401)
    expect((await portal('/connect/api/auth/verify', second.challenge, { code: second.code })).status).toBe(200)
  })
  it('ends the oldest session at the configured client limit', async () => {
    expect((await policySave({ sessionLimit: 2 })).status).toBe(200)
    await invite('maya', await staffCookie('agent'))
    const first = await signInClient(), second = await signInClient(), third = await signInClient()
    expect(await (await portal('/connect/api/session', first)).json()).toMatchObject({ data: { user: null } })
    for (const current of [second, third]) expect(await (await portal('/connect/api/session', current)).json()).toMatchObject({ data: { user: { kind: 'client' } } })
    expect(store.sqlite.prepare('SELECT COUNT(*) AS count FROM connect_sessions WHERE access_id IS NOT NULL').get()).toMatchObject({ count: 2 })
  })
  it('does not count expired temporary sessions against a client device limit', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    expect((await policySave({ sessionLimit: 2 })).status).toBe(200)
    await invite('maya', await staffCookie('agent'))
    const first = await signInClient()
    const next = await clientCode()
    const temporary = cookieNamed(await portal('/connect/api/auth/verify', next.challenge, { code: next.code, remember: false }), '__Host-pa_connect')
    vi.setSystemTime(Date.now() + 13 * 60 * 60 * 1000)
    const third = await signInClient()
    expect(await (await portal('/connect/api/session', temporary)).json()).toMatchObject({ data: { user: null } })
    for (const current of [first, third]) expect(await (await portal('/connect/api/session', current)).json()).toMatchObject({ data: { user: { kind: 'client' } } })
  })
  it('accepts browser-bound codes and sessions issued by the preceding Worker during rollout', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.useFakeTimers({ toFake: ['Date'] })
    await invite('maya', await staffCookie('agent'))
    const { challenge, code } = await clientCode()
    store.sqlite.exec('UPDATE connect_challenges SET id=browser_id,browser_id=NULL,delivered_at=NULL')
    const signedIn = await portal('/connect/api/auth/verify', challenge, { code })
    expect(signedIn.status).toBe(200)
    const client = cookieNamed(signedIn, '__Host-pa_connect')
    const now = Math.floor(Date.now() / 1000)
    store.sqlite.prepare('UPDATE connect_sessions SET created_at=0,last_seen_at=0,expires_at=? WHERE access_id IS NOT NULL').run(now + 604800)
    expect(await (await portal('/connect/api/session', client)).json()).toMatchObject({ data: { user: { kind: 'client' } } })
    expect(store.sqlite.prepare('SELECT created_at,last_seen_at FROM connect_sessions WHERE access_id IS NOT NULL').get()).toMatchObject({ created_at: now, last_seen_at: now })
  })
  it('counts real portal activity for idle expiry, without counting background reads', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    expect((await policySave({ inactivity: 900 })).status).toBe(200)
    await invite('maya', await staffCookie('agent'))
    const started = Date.now(), client = await signInClient()
    vi.setSystemTime(started + 10 * 60000)
    expect((await portal('/connect/api/conversations/maya', client)).status).toBe(200)
    vi.setSystemTime(started + 16 * 60000)
    expect((await portal('/connect/api/conversations/maya', client)).status).toBe(401)
    const current = await signInClient(), renewed = Date.now()
    vi.setSystemTime(renewed + 10 * 60000)
    expect((await portal('/connect/api/activity', current, {}, 'https://elsewhere.example.com')).status).toBe(403)
    expect((await portal('/connect/api/activity', current, {})).status).toBe(200)
    vi.setSystemTime(renewed + 20 * 60000)
    expect((await portal('/connect/api/conversations/maya', current)).status).toBe(200)
    vi.setSystemTime(renewed + 26 * 60000)
    expect((await portal('/connect/api/conversations/maya', current)).status).toBe(401)
  })
  it('lists client sessions and immediately ends one device or every device for that client', async () => {
    await invite('maya', await staffCookie('agent'))
    const first = await signInClient(), second = await signInClient()
    const broker = await staffCookie('broker', 'broker')
    const response = await (await workspaceRequest('/api/connect/client-sessions?q=maya', broker)).json() as {
      data: { sessions: { id: string; contactId: string; name: string }[] }
    }
    expect(response.data.sessions).toHaveLength(2)
    expect(response.data.sessions[0]).toMatchObject({ contactId: 'maya', name: 'Maya Client' })
    expect((await workspaceRequest('/api/connect/client-sessions', broker, { action: 'end_session', id: response.data.sessions[1].id })).status).toBe(200)
    expect(await (await portal('/connect/api/session', first)).json()).toMatchObject({ data: { user: null } })
    expect(await (await portal('/connect/api/session', second)).json()).toMatchObject({ data: { user: { kind: 'client' } } })
    expect((await workspaceRequest('/api/connect/client-sessions', broker, { action: 'end_client', id: 'maya' })).status).toBe(200)
    expect((await portal('/connect/api/conversations/maya', second)).status).toBe(401)
    expect(store.sqlite.prepare('SELECT revoked_at FROM connect_access WHERE contact_id=?').get('maya')).toMatchObject({ revoked_at: null })
    expect(store.sqlite.prepare('SELECT COUNT(*) AS count FROM connect_client_access_audit WHERE actor_id=?').get('broker')).toMatchObject({ count: 2 })
  })
})
