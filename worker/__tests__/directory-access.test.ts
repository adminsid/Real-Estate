import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import gateway from '../index'
import { signJWT } from '../lib/crypto'
import crm from '../../workers/crm/index'
import { readFileSync } from 'node:fs'

const secret = 'synthetic-test-sessions-for-gateway-directory'
let store: ReturnType<typeof sqliteD1>
const migration = (name: string) => readFileSync('worker/db/migrations/' + name + '.sql', 'utf8')
beforeEach(() => {
  store = sqliteD1()
  store.sqlite
    .exec(`CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT,name TEXT,role TEXT,is_active INTEGER,updated_at TEXT);
 CREATE TABLE tenants(id TEXT PRIMARY KEY);
 INSERT INTO tenants VALUES('t');
 INSERT INTO users VALUES('a','t','A','salesperson',1,NULL),('b','t','B','salesperson',1,NULL),('boss','t','Manager','broker',1,NULL),('root','t','Admin','admin',1,NULL);
 CREATE TABLE user_permissions(user_id TEXT,module TEXT,action TEXT,granted INTEGER);
 CREATE TABLE assistant_assignments(id TEXT, tenant_id TEXT, assistant_id TEXT, principal_id TEXT, can_access_transactions INTEGER, can_access_contacts INTEGER, status TEXT, expires_at TEXT);
 INSERT INTO users VALUES ('help','t','Assistant','assistant',1,NULL);
 INSERT INTO assistant_assignments VALUES ('delegation','t','help','a',0,1,'active',NULL);
 ${migration('002_contacts')}
 ALTER TABLE contacts ADD COLUMN next_action TEXT;
 ALTER TABLE contacts ADD COLUMN next_follow_up_date TEXT;
 ${migration('043_crm_lifecycle_and_listing_inquiries')}
 INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name) VALUES('one','t','a','Only','A'),('two','t','b','Only','B');
 ${migration('078_workspace_directory')}
 ${migration('080_directory_bulk_actions')}
 ${migration('081_directory_source')}
 CREATE TABLE transactions(id TEXT, tenant_id TEXT, assigned_to TEXT,name TEXT,type TEXT,status TEXT,price REAL);
 `)
})
afterEach(() => {
  store.sqlite.close()
  vi.unstubAllGlobals()
})
async function cookie(userId: string, impersonatedBy?: string) {
  return (
    're_session=' +
    encodeURIComponent(
      await signJWT({ userId, tenantId: 't', role: 'broker', impersonatedBy }, secret),
    )
  )
}
async function send(
  session: string,
  path = '/api/contacts/directory',
  body?: object,
  method = body ? 'POST' : 'GET',
) {
  const req = new Request('https://workspace.primeamericany.com' + path, {
    method,
    headers: {
      cookie: session,
      'Content-Type': 'application/json',
      'X-User-Id': 'boss',
      'X-Tenant-Id': 'other',
      'X-User-Role': 'broker',
      'X-Internal-Principal-Id': 'boss',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const env = {
    DIRECTORY_TENANT_ID: 't',
    DB: store.db,
    JWT_SECRET: secret,
    CRM: { fetch: (r: Request) => crm.fetch(r, { DB: store.db }) },
    APP_ENV: 'test',
    APP_BASE_URL: 'https://workspace.primeamericany.com',
    INTERNAL_API_SECRET: 'test',
    INVENTORY_WORKER_URL: 'https://inventory.example.test',
  }
  return gateway.fetch(req, env as any, { waitUntil: () => {} } as any)
}
it('uses the current role and rejects the same signed session after deactivation, retaining both records', async () => {
  const a = await cookie('a'),
    manager = await cookie('boss')
  const first = await send(a)
  expect(first.status).toBe(200)
  expect(((await first.json()) as any).data.cards.map((c: any) => c.id)).toEqual(['one'])
  expect((await send(manager, '/api/hr/users/a/deactivate', {})).status).toBe(200)
  expect((await send(a)).status).toBe(401)
  const retained = await send(manager)
  expect(((await retained.json()) as any).data.cards).toHaveLength(2)
})
it('blocks impersonation, agent exports, denied permissions and administrator deletion of retained contacts', async () => {
  const a = await cookie('a'),
    boss = await cookie('boss')
  expect((await send(await cookie('root'), '/api/hr/users/a', undefined, 'DELETE')).status).toBe(
    409,
  )
  expect((await send(await cookie('root'))).status).toBe(200)
  const other = await send(await cookie('b'))
  expect(((await other.json()) as any).data.cards.map((c: any) => c.id)).toEqual(['two'])
  expect((await send(await cookie('a', 'root'))).status).toBe(403)
  for (const endpoint of ['/api/contacts/directory/labels', '/api/contacts/bulk/export'])
    expect((await send(a, endpoint, {})).status).toBe(403)
  store.sqlite.exec(
    "INSERT INTO user_permissions VALUES('boss','crm','export',0),('a','crm','read',0)",
  )
  expect((await send(boss, '/api/contacts/bulk/export', {})).status).toBe(403)
  expect((await send(a)).status).toBe(403)
})
it('limits command palette search to assigned records', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ listings: [] })),
  )
  const result = await send(await cookie('a'), '/api/search?q=Only')
  expect(((await result.json()) as any).data.contacts.map((c: any) => c.id)).toEqual(['one'])
})

it('uses current CRM permissions for directory visibility and writes across the brokerage', async () => {
  const session = await cookie('b')
  const visible = async (token: string) => {
    const res = await send(token, '/api/auth/me')
    expect(res.status).toBe(200)
    return ((await res.json()) as any).data.user.directoryEnabled
  }
  expect(await visible(session)).toBe(true)
  expect(await visible(await cookie('boss'))).toBe(true)
  expect(await visible(await cookie('root'))).toBe(true)
  expect(await visible(await cookie('a', 'root'))).toBe(false)
  store.sqlite.exec("INSERT INTO user_permissions VALUES ('b','crm','write',0)")
  expect((await send(session)).status).toBe(200)
  expect((await send(session, '/api/contacts/directory/create', { name: 'Denied' })).status).toBe(
    403,
  )
  store.sqlite.exec("INSERT INTO user_permissions VALUES ('b','crm','read',0)")
  expect(await visible(session)).toBe(false)
  expect((await send(session)).status).toBe(403)
})

it('does not enroll a different tenant, even for a signed administrator', async () => {
  store.sqlite.exec(`INSERT INTO tenants VALUES('outside');
   INSERT INTO users VALUES('other','outside','Other','admin',1,NULL)`)
  const outside =
    're_session=' +
    encodeURIComponent(
      await signJWT({ userId: 'other', tenantId: 'outside', role: 'admin' }, secret),
    )
  const me = await send(outside, '/api/auth/me')
  expect(((await me.json()) as any).data.user.directoryEnabled).toBe(false)
  expect((await send(outside)).status).toBe(403)
})

it('honors an active assistant delegation and revokes it without a new sign-in', async () => {
  const session = await cookie('help')
  const visible = async () =>
    ((await (await send(session, '/api/auth/me')).json()) as any).data.user.directoryEnabled
  expect(await visible()).toBe(true)
  expect(((await (await send(session)).json()) as any).data.cards.map((x: any) => x.id)).toEqual([
    'one',
  ])
  expect((await send(session, '/api/contacts/directory?book=private')).status).toBe(403)
  expect((await send(session, '/api/contacts/directory/create', { name: 'Denied' })).status).toBe(
    403,
  )
  store.sqlite.exec("UPDATE assistant_assignments SET status='revoked'")
  expect(await visible()).toBe(false)
  expect((await send(session)).status).toBe(403)
})

it('enforces separate live grants for batch actions at the gateway', async () => {
  const boss = await cookie('boss'),
    a = await cookie('a')
  const path = '/api/contacts/directory/batch/'
  const body = { records: [{ id: 'one', revision: 1 }] }
  for (const op of ['trash', 'recover', 'merge', 'purge', 'export', 'print', 'assign']) {
    expect((await send(a, path + op, body)).status, op).toBe(403)
  }
  expect((await send(await cookie('boss', 'root'), path + 'trash', body)).status).toBe(403)
  expect((await send(boss, path + 'export', body)).status).toBe(200)
  store.sqlite.exec(
    "INSERT INTO user_permissions VALUES ('boss','crm','delete',0),('boss','crm','export',0)",
  )
  for (const op of ['trash', 'recover', 'merge', 'purge', 'export', 'print']) {
    expect((await send(boss, path + op, body)).status, op).toBe(403)
  }
  expect((await send(a, path + 'archive', body)).status).toBe(200)
  expect((await send(boss, path + 'trash', { records: [{ id: 'one', revision: 2 }] })).status).toBe(
    403,
  )
  store.sqlite.exec("DELETE FROM user_permissions WHERE action='delete'")
  expect((await send(boss, path + 'trash', { records: [{ id: 'one', revision: 2 }] })).status).toBe(
    200,
  )
  expect(
    ((await (await send(boss, '/api/contacts/directory?view=trash')).json()) as any).data.cards,
  ).toHaveLength(1)
})

it('runs the toolbar across the signed gateway and private CRM and stops if permission is revoked between pages', async () => {
  const { runBulk } = await import('../../src/components/directory/bulk')
  const { endpoint } = await import('../../src/components/directory/model')
  const boss = await cookie('boss')
  store.sqlite.exec(
    "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<83) INSERT INTO contacts(id,tenant_id,assigned_to,first_name,last_name) SELECT 'contact-'||x,'t','a','Filtered','Test '||x FROM n",
  )
  const api = async <T>(path: string, body?: object): Promise<T> => {
    const response = await send(boss, path, body)
    if (!response.ok) throw Error('Request failed ' + response.status)
    return ((await response.json()) as { data: T }).data
  }
  const freeze = (view: string) =>
    api<{ count: number; token: string }>(
      endpoint('business', '/selection', { q: 'Filtered', view }),
      {},
    )
  const active = await freeze('all')
  expect(active.count).toBe(83)
  const progress: number[] = []
  await expect(
    runBulk(
      api,
      'business',
      'trash',
      83,
      active,
      (n) => {
        progress.push(n)
        if (n === 40)
          store.sqlite.exec("INSERT INTO user_permissions VALUES ('boss','crm','delete',0)")
      },
      () => false,
    ),
  ).rejects.toThrow('403')
  expect(progress).toEqual([40])
  store.sqlite.exec("DELETE FROM user_permissions WHERE user_id='boss'")
  const remaining = await freeze('all')
  expect(remaining.count).toBe(43)
  await runBulk(
    api,
    'business',
    'trash',
    43,
    remaining,
    (n) => progress.push(n),
    () => false,
  )
  expect(progress).toEqual([40, 40, 43])
  const trash = await freeze('trash')
  expect(trash.count).toBe(83)
  expect(
    store.sqlite.prepare('SELECT count(*) AS n FROM contacts WHERE is_active=1').get()?.n,
  ).toBe(2)
  await runBulk(
    api,
    'business',
    'recover',
    83,
    trash,
    (n) => progress.push(n),
    () => false,
  )
  expect(progress.slice(-3)).toEqual([40, 80, 83])
  expect(
    store.sqlite.prepare('SELECT count(*) AS n FROM contacts WHERE is_active=1').get()?.n,
  ).toBe(85)
  expect(store.sqlite.prepare('SELECT count(*) AS n FROM directory_events').get()?.n).toBe(166)
})
