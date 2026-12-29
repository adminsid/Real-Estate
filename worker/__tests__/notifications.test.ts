import { afterEach, describe, expect, it, vi } from 'vitest'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import handler from '../index'
import { signJWT } from '../lib/crypto'
import { createNotificationFeed, type NotificationSnapshot } from '../../src/lib/notification-feed'
const secret = 'notification-diagnosis-test-secret-only'
const ctx = { waitUntil() {}, passThroughOnException() {} } as ExecutionContext
let cleanup = () => {}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
async function fixture(id: string) {
  const { sqlite, db } = sqliteD1()
  sqlite.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT,role TEXT,is_active INTEGER);
 INSERT INTO users VALUES('agent','tenant','salesperson',1),('peer','tenant','salesperson',1),('broker','tenant','broker',1),('broker2','tenant','broker',1),('outsider','other','salesperson',1);
 CREATE TABLE notifications(id TEXT PRIMARY KEY,tenant_id TEXT,user_id TEXT,message TEXT,created_at TEXT,is_read INTEGER DEFAULT 0,type TEXT,action_url TEXT);
 CREATE TABLE notification_states(tenant_id TEXT,notification_id TEXT,user_id TEXT,is_read INTEGER DEFAULT 0,dismissed INTEGER DEFAULT 0,PRIMARY KEY(tenant_id,notification_id,user_id));`)
  sqlite
    .prepare(
      "INSERT INTO notifications(id,tenant_id,user_id,message,created_at) VALUES(?, 'tenant','agent','Test inquiry','2026-10-29 12:00:00')"
    )
    .run(id)
  const cookie = await signJWT({ userId: 'agent', tenantId: 'tenant', role: 'salesperson' }, secret)
  const env = { DB: db, JWT_SECRET: secret }
  const call = async (path: string, method = 'GET', userId = 'agent', tenantId = 'tenant', headers: Record<string,string> = {}) => {
    const role = userId.startsWith('broker') ? 'broker' : 'salesperson'
    const jwt = await signJWT({ userId, tenantId, role }, secret)
    return handler.fetch(
      new Request('https://workspace.test' + path, {
        method,
        headers: { Cookie: 're_session=' + jwt, ...headers },
      }),
      env as never,
      ctx
    )
  }
  const mutations: { path: string; status: number }[] = []
  vi.stubGlobal('window', new EventTarget())
  const doc = new EventTarget()
  Object.defineProperty(doc, 'visibilityState', { value: 'visible' })
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const response = await handler.fetch(
      new Request('https://workspace.test' + path, {
        ...init,
        headers: { Cookie: 're_session=' + cookie },
      }),
      env as never,
      ctx
    )
    if (init?.method !== 'GET') mutations.push({ path, status: response.status })
    return response
  })
  let latest!: NotificationSnapshot
  const feed = createNotificationFeed((snapshot) => {
    latest = snapshot
  })
  cleanup = () => {
    feed.dispose()
    sqlite.close()
  }
  return {
    feed,
    sqlite,
    mutations,
    call,
    get snapshot() {
      return latest
    },
  }
}
describe('real notification ID dismissal across frontend and gateway', () => {
  it.each(['plain-notification-id', 'lead:tenant:inquiry-123:agent'])(
    'persists dismissal after refresh for %s',
    async (id) => {
      const f = await fixture(id)
      await f.feed.refresh()
      expect(f.snapshot.notifications.map((n) => n.id)).toContain(id)
      await f.feed.dismiss(id)
      const removedLocally = !f.snapshot.notifications.some((n) => n.id === id)
      const saved = f.sqlite
        .prepare(
          'SELECT count(*) AS total FROM notification_states WHERE notification_id=? AND dismissed=1'
        )
        .get(id)!.total
      await f.feed.refresh()
      const comesBack = f.snapshot.notifications.some((n) => n.id === id)
      expect(removedLocally).toBe(true)
      expect(saved).toBe(1)
      expect(f.mutations[0].status).toBe(200)
      expect(comesBack).toBe(false)
    }
  )
  it('persists mark-read for a real review notification ID', async () => {
    const id = 'review:tenant:inquiry-123:agent',
      f = await fixture(id)
    await f.feed.refresh()
    await f.feed.markRead(id)
    await f.feed.refresh()
    expect(f.mutations[0].status).toBe(200)
    expect(f.snapshot.notifications[0].is_read).toBe(true)
  })
})

it('returns an error for missing, foreign-recipient and foreign-tenant IDs without saving state', async () => {
  const f = await fixture('lead:tenant:inquiry:agent'),
    path = '/api/notifications/' + encodeURIComponent('lead:tenant:inquiry:agent')
  expect((await f.call(path, 'DELETE', 'peer')).status).toBe(404)
  expect((await f.call(path, 'DELETE', 'outsider', 'other')).status).toBe(404)
  expect((await f.call('/api/notifications/not-found', 'DELETE')).status).toBe(404)
  expect(f.sqlite.prepare('SELECT count(*) AS n FROM notification_states').get()!.n).toBe(0)
})
it('rejects malformed ID encoding, decodes once and does not accidentally treat DELETE read-all as bulk dismissal', async () => {
  const f = await fixture('lead:tenant:inquiry:agent')
  expect((await f.call('/api/notifications/%E0%A4%A', 'DELETE')).status).toBe(400)
  expect((await f.call('/api/notifications/%00', 'DELETE')).status).toBe(400)
  expect(
    (
      await f.call(
        '/api/notifications/' + encodeURIComponent(encodeURIComponent('lead:tenant:inquiry:agent')),
        'DELETE'
      )
    ).status
  ).toBe(404)
  expect((await f.call('/api/notifications/read-all', 'DELETE')).status).toBe(404)
  expect(f.sqlite.prepare('SELECT count(*) AS n FROM notification_states').get()!.n).toBe(0)
})
it('keeps repeated dismissal idempotent and read-all valid with nothing left to update', async () => {
  const f = await fixture('lead:tenant:inquiry:agent'),
    path = '/api/notifications/' + encodeURIComponent('lead:tenant:inquiry:agent')
  expect((await f.call(path, 'DELETE')).status).toBe(200)
  expect((await f.call(path, 'DELETE')).status).toBe(200)
  expect(
    f.sqlite.prepare('SELECT count(*) AS n FROM notification_states WHERE dismissed=1').get()!.n
  ).toBe(1)
  expect((await f.call('/api/notifications/read-all', 'POST')).status).toBe(200)
  expect((await f.call('/api/notifications/read-all', 'POST', 'peer')).status).toBe(200)
})
it('stores independent broker broadcast states after encoded-ID dismissal', async () => {
  const id = 'review:tenant:inquiry:broadcast',
    f = await fixture('personal')
  f.sqlite
    .prepare(
      "INSERT INTO notifications(id,tenant_id,user_id,message,created_at) VALUES(?,'tenant',NULL,'Broker update','2026-10-29 12:00:00')"
    )
    .run(id)
  expect(
    (await f.call('/api/notifications/' + encodeURIComponent(id), 'DELETE', 'broker')).status
  ).toBe(200)
  const first = await (await f.call('/api/notifications', 'GET', 'broker')).json()
  const other = await (await f.call('/api/notifications', 'GET', 'broker2')).json()
  expect(first.data).toHaveLength(0)
  expect(other.data.map((n: { id: string }) => n.id)).toContain(id)
})

it('supports conditional refreshes without caching private notification data', async () => {
  const f = await fixture('lead:tenant:conditional:agent')
  const first = await f.call('/api/notifications')
  const etag = first.headers.get('ETag')
  expect(etag).toBeTruthy()
  expect(first.headers.get('Cache-Control')).toBe('no-store')
  const unchanged = await f.call('/api/notifications', 'GET', 'agent', 'tenant', {
    'If-None-Match': etag!,
  })
  expect(unchanged.status).toBe(304)
  expect(await unchanged.text()).toBe('')
  await f.feed.refresh()
  await f.feed.dismiss('lead:tenant:conditional:agent')
  const changed = await f.call('/api/notifications', 'GET', 'agent', 'tenant', {
    'If-None-Match': etag!,
  })
  expect(changed.status).toBe(200)
  expect(changed.headers.get('ETag')).not.toBe(etag)
  expect((await changed.json()).data).toHaveLength(0)
})
