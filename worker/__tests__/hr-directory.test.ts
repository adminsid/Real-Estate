import { afterEach, describe, expect, it } from 'vitest'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import handler from '../index'
import { signJWT } from '../lib/crypto'
const secret = 'hr-directory-tests-secret-at-least-32-characters'
const stores: ReturnType<typeof sqliteD1>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.sqlite.close()
})
function setup() {
  const store = sqliteD1()
  stores.push(store)
  store.sqlite
    .exec(`CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT,name TEXT,email TEXT,role TEXT,is_active INTEGER,license_number TEXT,created_at TEXT,password_hash TEXT);
    CREATE TABLE user_permissions(id TEXT,user_id TEXT,tenant_id TEXT,module TEXT,action TEXT,granted INTEGER);
    CREATE TABLE hr_agent_workflows(tenant_id TEXT,user_id TEXT,workflow TEXT,started_at TEXT,steps_json TEXT);
    CREATE TABLE impersonation_audit_log(id TEXT,tenant_id TEXT,impersonator_id TEXT,target_user_id TEXT,started_at TEXT);
    INSERT INTO users VALUES('admin-a','a','Admin','admin@example.test','admin',1,NULL,'2026-01-01','private'),
      ('agent-a','a','Alex','alex@example.test','salesperson',0,'123','2026-01-01','private'),
      ('agent-b','b','Alex B','alexb@example.test','salesperson',1,'123','2026-01-01','private'),
      ('other-a','a','Zara','zara@example.test','salesperson',1,'456','2026-01-01','private');
    INSERT INTO hr_agent_workflows VALUES('a','agent-a','offboarding','2026-10-01','{"revoke":{}}');`)
  const env = {
    DB: store.db,
    JWT_SECRET: secret,
    APP_ENV: 'test',
    APP_NAME: 'QA',
    APP_BASE_URL: 'https://workspace.primeamericany.com',
  }
  const request = async (query: string, role = 'admin', path = '/api/hr/users') =>
    handler.fetch(
      new Request(`https://workspace.primeamericany.com${path}${query}`, {
        headers: {
          Cookie: `re_session=${await signJWT({ userId: 'admin-a', tenantId: 'a', role }, secret)}`,
        },
      }),
      env as Parameters<typeof handler.fetch>[1],
      { waitUntil: () => {}, passThroughOnException: () => {} } as ExecutionContext
    )
  return { ...store, request }
}
describe('HR directory HTTP pagination', () => {
  it('returns filtered totals, keeps tenant scope and strips credentials', async () => {
    const { request } = setup()
    const response = await request('?q=Alex&team=1&limit=1&sort=name')
    expect(response.status).toBe(200)
    const { data } = await response.json()
    expect(data.total).toBe(1)
    expect(data.users.map((user: { id: string }) => user.id)).toEqual(['agent-a'])
    expect(data.users[0].password_hash).toBeUndefined()
  })
  it('filters shared workflows without changing access state', async () => {
    const { request } = setup()
    const { data } = await (await request('?team=1&workflow=offboarding&stage=in_progress')).json()
    expect(data.total).toBe(1)
    expect(data.users[0]).toMatchObject({ id: 'agent-a', is_active: 0 })
  })
  it('returns the next page and the same total', async () => {
    const { request } = setup()
    const { data } = await (await request('?team=1&limit=1&page=2&sort=name')).json()
    expect(data).toMatchObject({ total: 2, page: 2, limit: 1 })
    expect(data.users[0].id).toBe('other-a')
  })
  it('paginates audit events beyond the old first-50 limit', async () => {
    const { request, sqlite } = setup()
    const insert = sqlite.prepare('INSERT INTO impersonation_audit_log VALUES(?,?,?,?,?)')
    for (let i = 0; i < 61; i++)
      insert.run(
        `event-${i}`,
        'a',
        'admin-a',
        'agent-a',
        `2026-10-01T12:${String(i % 60).padStart(2, '0')}:00`
      )
    insert.run('other-tenant', 'b', 'admin-a', 'agent-b', '2026-10-02')
    const { data } = await (
      await request('?page=4&limit=20', 'admin', '/api/hr/impersonate/audit')
    ).json()
    expect(data.total).toBe(61)
    expect(data.entries).toHaveLength(1)
    expect(data.entries[0].tenant_id).toBe('a')
  })
  it('requires authentication for the directory', async () => {
    const { db } = setup()
    const response = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/hr/users'),
      { DB: db, JWT_SECRET: secret } as Parameters<typeof handler.fetch>[1],
      {} as ExecutionContext
    )
    expect(response.status).toBe(401)
  })
})
