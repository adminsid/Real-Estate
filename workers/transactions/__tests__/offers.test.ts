import { describe, expect, it } from 'vitest'
import handler, { type Env } from '../index'
import { sqliteD1 } from './helpers/sqlite'

function setup() {
  const { sqlite, db } = sqliteD1()
  sqlite.exec(`CREATE TABLE transactions(id TEXT PRIMARY KEY,tenant_id TEXT,assigned_to TEXT,is_locked INTEGER,is_active INTEGER);
    INSERT INTO transactions VALUES('deal','tenant','agent',0,1);
    CREATE TABLE transaction_team(transaction_id TEXT,user_id TEXT,tenant_id TEXT);
    CREATE TABLE transaction_offers(id TEXT PRIMARY KEY,transaction_id TEXT,tenant_id TEXT,purchaser_name TEXT,purchase_price REAL,offer_date TEXT,offer_type TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT);`)
  const call = (offer?: unknown, tenant = 'tenant', role = 'salesperson') => handler.fetch(new Request('https://test/api/transactions/deal/offers', {
    method: offer ? 'POST' : 'GET',
    headers: { 'X-User-Id': 'agent', 'X-Tenant-Id': tenant, 'X-User-Role': role },
    ...(offer ? { body: JSON.stringify({ offer }) } : {}),
  }), { DB: db } as Env)
  return { sqlite, call }
}

describe('offer editing persistence', () => {
  it('updates the same accepted offer and preserves its other terms across reloads', async () => {
    const { call, sqlite } = setup()
    const created = await (await call({ purchaserName: 'Test Buyer', purchasePrice: 1000000, offerType: 'loi', status: 'accepted', contingencies: 'Inspection', attorneyName: 'Test Attorney' })).json()
    const response = await call({ ...created.data, purchasePrice: 1100000, contingencies: 'Financing' })
    expect(response.status, await response.clone().text()).toBe(200)
    const reloaded = await (await call()).json()
    expect(reloaded.data).toHaveLength(1)
    expect(reloaded.data[0]).toMatchObject({ id: created.data.id, purchasePrice: 1100000, status: 'accepted', offerType: 'loi', attorneyName: 'Test Attorney', contingencies: 'Financing' })
    expect(sqlite.prepare('SELECT purchase_price FROM transaction_offers').get()?.purchase_price).toBe(1100000)
  })

  it('refuses edits to locked deals and deals in another tenant', async () => {
    const { call, sqlite } = setup()
    const created = await (await call({ purchaserName: 'Buyer', purchasePrice: 1000000 })).json()
    sqlite.exec('UPDATE transactions SET is_locked=1')
    expect((await call({ ...created.data, purchasePrice: 5 })).status).toBe(403)
    expect((await call({ ...created.data, purchasePrice: 5 }, 'other')).status).toBe(404)
    expect(sqlite.prepare('SELECT purchase_price FROM transaction_offers').get()?.purchase_price).toBe(1000000)
  })
})
