import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import { handleHRWorkflows } from '../lib/hr-workflows'
import handler from '../index'
import { signJWT } from '../lib/crypto'

const secret = 'hr-workflow-tests-secret-at-least-32-characters'
const stores: ReturnType<typeof sqliteD1>[] = []
afterEach(() => { for (const store of stores.splice(0)) store.sqlite.close() })

function setup() {
  const store = sqliteD1()
  stores.push(store)
  store.sqlite.exec(`CREATE TABLE tenants(id TEXT PRIMARY KEY);
    CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,role TEXT,is_active INTEGER,name TEXT);
    CREATE TABLE user_permissions(id TEXT,user_id TEXT,tenant_id TEXT,module TEXT,action TEXT,granted INTEGER);
    INSERT INTO tenants VALUES('tenant-a'),('tenant-b');
    INSERT INTO users(id,tenant_id,role,is_active) VALUES('broker-a','tenant-a','broker',1),('agent-a','tenant-a','salesperson',1),('agent-b','tenant-b','salesperson',1);`)
  store.sqlite.exec(readFileSync('worker/db/migrations/066_shared_hr_workflows.sql', 'utf8'))
  const session = { userId: 'broker-a', tenantId: 'tenant-a', role: 'broker' }
  const request = (path: string, body?: unknown, actor = session) => handleHRWorkflows(new Request(`https://workspace.primeamericany.com/api/hr/workflows${path}`, {
    method: body === undefined ? 'GET' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }), store.db, actor)
  return { ...store, request }
}

describe('shared HR workflows', () => {
  it('shares step completion between sessions and records editor and completion time', async () => {
    const { request } = setup()
    expect((await request('/agent-a/onboarding', { action: 'start', revision: 0 })).status).toBe(200)
    expect((await request('/agent-a/onboarding', { action: 'step', revision: 1, stepId: 'license', completed: true })).status).toBe(200)
    const response = await request('')
    const body = await response.json()
    expect(body.data.workflows['agent-a'].onboarding).toMatchObject({ revision: 2, steps: { license: { completedBy: 'broker-a', source: 'manual' } } })
    expect(Number.isNaN(Date.parse(body.data.workflows['agent-a'].onboarding.steps.license.completedAt))).toBe(false)
  })

  it('loads only requested people while retaining tenant scope', async () => {
    const { request } = setup()
    await request('/agent-a/onboarding', { action:'start',revision:0 })
    await request('/broker-a/onboarding', { action:'start',revision:0 })
    const body = await (await request('?user_ids=agent-a,agent-b')).json()
    expect(Object.keys(body.data.workflows)).toEqual(['agent-a'])
  })

  it('returns editor names for a focused profile checklist', async () => {
    const { request,sqlite } = setup()
    sqlite.exec("UPDATE users SET name='Fixture Broker' WHERE id='broker-a'")
    await request('/agent-a/onboarding', { action:'start',revision:0 })
    const body = await (await request('?user_ids=agent-a')).json()
    expect(body.data.editors).toEqual({ 'broker-a':'Fixture Broker' })
  })

  it('rejects stale saves without overwriting another editor’s progress', async () => {
    const { request } = setup()
    await request('/agent-a/onboarding', { action: 'start', revision: 0 })
    await request('/agent-a/onboarding', { action: 'step', revision: 1, stepId: 'ica', completed: true })
    expect((await request('/agent-a/onboarding', { action: 'step', revision: 1, stepId: 'email', completed: true })).status).toBe(409)
    const body = await (await request('')).json()
    expect(Object.keys(body.data.workflows['agent-a'].onboarding.steps)).toEqual(['ica'])
  })

  it('keeps reads and writes tenant-scoped and refuses non-HR roles', async () => {
    const { request } = setup()
    expect((await request('/agent-b/onboarding', { action: 'start', revision: 0 })).status).toBe(404)
    expect((await request('', undefined, { userId: 'agent-a', tenantId: 'tenant-a', role: 'salesperson' })).status).toBe(403)
    await request('/agent-b/onboarding', { action: 'start', revision: 0 }, { userId: 'other-broker', tenantId: 'tenant-b', role: 'broker' })
    expect((await (await request('')).json()).data.workflows).toEqual({})
  })

  it('requires an explicit start and validates step IDs, booleans and revision numbers', async () => {
    const { request } = setup()
    expect((await request('/agent-a/offboarding', { action: 'step', revision: 0, stepId: 'revoke', completed: true })).status).toBe(400)
    for (const body of [
      { action: 'step', revision: 0, stepId: 'unknown', completed: true },
      { action: 'step', revision: 0, stepId: 'license', completed: 'yes' },
      { action: 'start', revision: -1 }, { action: 'start', revision: 1.2 },
    ]) expect((await request('/agent-a/onboarding', body)).status).toBe(400)
  })

  it('imports reviewed browser steps once without overwriting shared progress', async () => {
    const { request } = setup()
    expect((await request('/agent-a/onboarding', { action: 'import', revision: 0, completedSteps: ['ica', 'license'] })).status).toBe(200)
    expect((await request('/agent-a/onboarding', { action: 'import', revision: 1, completedSteps: ['email'] })).status).toBe(409)
    const body = await (await request('')).json()
    expect(body.data.workflows['agent-a'].onboarding.steps.license.source).toBe('browser_import')
    expect(Object.keys(body.data.workflows['agent-a'].onboarding.steps)).toEqual(['ica', 'license'])
  })

  it('can reset progress and preserves other workflow kinds', async () => {
    const { request } = setup()
    await request('/agent-a/onboarding', { action: 'start', revision: 0 })
    await request('/agent-a/offboarding', { action: 'start', revision: 0 })
    await request('/agent-a/onboarding', { action: 'reset', revision: 1 })
    const body = await (await request('')).json()
    expect(body.data.workflows['agent-a'].onboarding).toMatchObject({ revision: 2, startedAt: null, steps: {} })
    expect(body.data.workflows['agent-a'].offboarding.startedAt).toBeTruthy()
  })

  it('enforces authentication and explicit HR write denials at the HTTP route', async () => {
    const { db, sqlite } = setup()
    sqlite.exec("INSERT INTO user_permissions VALUES('deny-write','broker-a','tenant-a','hr','write',0)")
    const env = { DB: db, JWT_SECRET: secret, APP_BASE_URL: 'https://workspace.primeamericany.com' }
    const context = { waitUntil: () => {}, passThroughOnException: () => {} }
    const path = 'https://workspace.primeamericany.com/api/hr/workflows/agent-a/onboarding'
    const cookie = `re_session=${await signJWT({ userId: 'broker-a', tenantId: 'tenant-a', role: 'broker' }, secret)}`
    const body = JSON.stringify({ action: 'start', revision: 0 })
    const anonymous = await handler.fetch(new Request(path, { method: 'PATCH', body }), env as Parameters<typeof handler.fetch>[1], context as ExecutionContext)
    expect(anonymous.status).toBe(401)
    const denied = await handler.fetch(new Request(path, { method: 'PATCH', headers: { Cookie: cookie }, body }), env as Parameters<typeof handler.fetch>[1], context as ExecutionContext)
    expect(denied.status).toBe(403)
    expect(sqlite.prepare('SELECT count(*) AS count FROM hr_agent_workflows').get()?.count).toBe(0)
  })
})
