import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import handler from '../index'
import { signJWT } from '../lib/crypto'
import { businessDaysBetween } from '../../src/domain/executive'

const SECRET = 'executive-scorecard-test-secret-at-least-32-chars'
const stores: ReturnType<typeof sqliteD1>[] = []

afterEach(() => {
  for (const store of stores.splice(0)) store.sqlite.close()
})

function setup() {
  const store = sqliteD1()
  stores.push(store)

  store.sqlite.exec(`
    CREATE TABLE tenants(id TEXT PRIMARY KEY, name TEXT NOT NULL, company_license_number TEXT, company_address TEXT);
    CREATE TABLE users(
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL,
      role TEXT NOT NULL, title TEXT, phone TEXT, license_number TEXT, license_state TEXT,
      license_expiration_date TEXT, is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE user_permissions(id TEXT, user_id TEXT, tenant_id TEXT, module TEXT, action TEXT, granted INTEGER);
    CREATE TABLE transactions(
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, status TEXT NOT NULL, price REAL,
      commission_amount REAL, target_close_date TEXT, actual_close_date TEXT, closing_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE contacts(
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, lifecycle_stage TEXT, status TEXT,
      is_active INTEGER NOT NULL DEFAULT 1, is_archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
    );
    CREATE TABLE network_connections(
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, connected_at TEXT NOT NULL
    );
    CREATE TABLE marketing_campaigns(
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
    );

    INSERT INTO tenants VALUES ('tenant_primeamerica', 'Prime America Real Estate', '10991227568', '6123 Fresh Pond Rd');
    INSERT INTO users(id, tenant_id, email, name, role, license_number, license_expiration_date, is_active) VALUES
      ('ceo-1', 'tenant_primeamerica', 'ceo@primeamericany.com', 'Siddhartha Lama', 'admin', '10401000001', '2028-06-01', 1),
      ('broker-1', 'tenant_primeamerica', 'broker@primeamericany.com', 'Gobinda Lama', 'broker', '10401000002', '2028-06-01', 1),
      ('broker-denied', 'tenant_primeamerica', 'branch@primeamericany.com', 'Branch Broker', 'broker', '10401000003', '2028-06-01', 1),
      ('agent-1', 'tenant_primeamerica', 'agent1@primeamericany.com', 'Jane Agent', 'salesperson', '10401111111', '2028-06-01', 1),
      ('agent-2', 'tenant_primeamerica', 'agent2@primeamericany.com', 'Bob Agent', 'salesperson', '10402222222', '2024-01-01', 1);

    INSERT INTO user_permissions VALUES ('deny-exec', 'broker-denied', 'tenant_primeamerica', 'executive', 'read', 0);

    INSERT INTO transactions VALUES
      ('tx-1', 'tenant_primeamerica', 'closed', 900000, 27000, '2026-11-15', '2026-11-10', NULL, 1),
      ('tx-2', 'tenant_primeamerica', 'closed', 700000, 21000, '2026-11-01', '2026-11-20', NULL, 1);

    INSERT INTO contacts VALUES
      ('c-1', 'tenant_primeamerica', 'active_client', 'active', 1, 0, '2026-10-15T10:00:00Z'),
      ('c-2', 'tenant_primeamerica', 'past_client', 'closed', 1, 0, '2026-11-05T10:00:00Z'),
      ('c-3', 'tenant_primeamerica', 'inquiry', 'new', 1, 0, '2026-11-06T10:00:00Z');

    INSERT INTO network_connections VALUES
      ('n-1', 'tenant_primeamerica', 'Queens Mortgage Partner', '2026-03-10T10:00:00Z'),
      ('n-2', 'tenant_primeamerica', 'NYC Title Partner', '2026-10-02T10:00:00Z');

    INSERT INTO marketing_campaigns VALUES
      ('mc-1', 'tenant_primeamerica', 'active', '2026-10-20T10:00:00Z'),
      ('mc-2', 'tenant_primeamerica', 'draft', '2026-10-25T10:00:00Z');
  `)

  store.sqlite.exec(readFileSync('worker/db/migrations/066_shared_hr_workflows.sql', 'utf8'))
  store.sqlite.exec(readFileSync('worker/db/migrations/086_hr_teams_and_compliance.sql', 'utf8'))
  store.sqlite.exec(readFileSync('worker/db/migrations/088_executive_scorecard.sql', 'utf8'))

  store.sqlite.exec(`
    UPDATE hr_member_profiles SET training_year_completed = 2026, training_hours_ytd = 9 WHERE user_id IN ('broker-1', 'agent-1');
  `)

  const env = {
    DB: store.db,
    JWT_SECRET: SECRET,
    APP_ENV: 'test',
    APP_NAME: 'Prime America Test',
    APP_BASE_URL: 'https://workspace.primeamericany.com',
  }

  const call = async (
    path: string,
    options: { method?: string; body?: unknown; userId?: string; role?: string } = {}
  ) => {
    const jwt = await signJWT(
      {
        userId: options.userId || 'ceo-1',
        tenantId: 'tenant_primeamerica',
        role: options.role || 'admin',
      },
      SECRET
    )
    return handler.fetch(
      new Request(`https://workspace.primeamericany.com${path}`, {
        method: options.method || 'GET',
        headers: {
          Cookie: `re_session=${jwt}`,
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      }),
      env as Parameters<typeof handler.fetch>[1],
      { waitUntil: () => {}, passThroughOnException: () => {} } as ExecutionContext
    )
  }

  return { store, call }
}

describe('ADR 033: CEO & Principal Executive Scorecard', () => {
  it('computes weekday business days accurately for 1-business-day complaint SLA', () => {
    // Friday to Monday = 1 business day (within SLA)
    expect(businessDaysBetween('2026-12-18', '2026-12-21')).toBe(1)
    // Monday to Thursday = 3 business days (breached)
    expect(businessDaysBetween('2026-12-14', '2026-12-17')).toBe(3)
    // Same day = 0 business days
    expect(businessDaysBetween('2026-12-18', '2026-12-18')).toBe(0)
  })

  it('enforces executive permission separately from regular roles and honors explicit deny overrides', async () => {
    const { call } = setup()
    expect((await call('/api/executive/scorecard', { userId: 'agent-1', role: 'salesperson' })).status).toBe(403)
    expect((await call('/api/executive/scorecard', { userId: 'broker-denied', role: 'broker' })).status).toBe(403)
    expect((await call('/api/executive/scorecard', { userId: 'broker-1', role: 'broker' })).status).toBe(200)
    expect((await call('/api/executive/scorecard', { userId: 'ceo-1', role: 'admin' })).status).toBe(200)
  })

  it('aggregates live automated KPIs, supports Finance/Audit/Complaint/Decision mutations, and locks immutable snapshots', async () => {
    const { call, store } = setup()

    // 1. Live automated KPIs for 2026-Q4
    const initial = await (await call('/api/executive/scorecard?quarter=2026-Q4')).json<any>()
    const kpi = (key: string) => initial.data.kpis.find((item: any) => item.key === key)

    expect(kpi('on_time_transactions').effectiveValue).toBe(50) // 1 of 2 closed deals on time
    expect(kpi('new_clients_quarterly').effectiveValue).toBe(2) // c-1 & c-2 (not inquiry c-3)
    expect(kpi('strategic_partnerships').effectiveValue).toBe(2)
    expect(kpi('marketing_campaigns_quarterly').effectiveValue).toBe(1) // active mc-1 only
    expect(kpi('agent_training_completion').effectiveValue).toBe(50) // 2 of 4 active brokers/agents
    expect(initial.data.liveContext.closedCommission).toBe(48000)

    // 2. Finance owner enters Net Profit Margin actual
    const kpiSave = await call('/api/executive/kpis/net_profit_margin', {
      method: 'PUT',
      body: { quarterKey: '2026-Q4', actualValue: 16.5, sourceNote: 'QuickBooks Q4 P&L' },
    })
    expect(kpiSave.status).toBe(200)

    // 3. Log 2 client complaints (1 within 1 business day over weekend, 1 breached)
    await call('/api/executive/complaints', {
      method: 'POST',
      body: { quarterKey: '2026-Q4', clientName: 'Client A', subject: 'Showing delay', openedAt: '2026-12-18', resolvedAt: '2026-12-21' },
    })
    const cmp2 = await (await call('/api/executive/complaints', {
      method: 'POST',
      body: { quarterKey: '2026-Q4', clientName: 'Client B', subject: 'Follow-up lag', openedAt: '2026-12-14' },
    })).json<any>()
    await call(`/api/executive/complaints/${cmp2.data.complaint.id}`, {
      method: 'PATCH',
      body: { status: 'resolved', resolvedAt: '2026-12-17', resolutionSummary: 'Broker called client' },
    })

    // 4. Broker signs off quarterly NY 12-A audit (100/100)
    const auditRes = await call('/api/executive/audit', {
      method: 'PUT',
      userId: 'broker-1',
      role: 'broker',
      body: {
        quarterKey: '2026-Q4',
        filesScore: 25,
        licensingScore: 25,
        advertisingScore: 25,
        ledgerScore: 25,
        status: 'signed_off',
      },
    })
    expect(auditRes.status).toBe(200)

    // 5. Add & decide a Principal decision item
    const decRes = await (await call('/api/executive/decisions', {
      method: 'POST',
      body: { quarterKey: '2026-Q4', title: 'Sign off Agent SOP Rev 2.0', priority: 'high' },
    })).json<any>()
    expect(decRes.data.decision.status).toBe('needs_decision')

    // 6. Lock quarterly snapshot
    const snapRes = await call('/api/executive/snapshots', {
      method: 'POST',
      body: {
        quarterKey: '2026-Q4',
        executiveSummary: 'Strong Q4 net margin at 16.5% and 100% audit pass.',
        whatChanged: 'Shipped native KB, scaled HR with 101k NY DOS mirror.',
        prioritiesNextQuarter: 'Grow Queens recruiting pipeline and reach 95% on-time closes.',
        kpiDefinitions: { newClientRule: 'Active/Past Client in CRM' },
      },
    })
    expect(snapRes.status).toBe(201)
    const { data: snapData } = await snapRes.json<any>()
    const frozenBefore = JSON.parse(snapData.snapshot.scorecard_json)
    expect(frozenBefore.kpis.find((k: any) => k.key === 'net_profit_margin').effectiveValue).toBe(16.5)
    expect(frozenBefore.kpis.find((k: any) => k.key === 'complaint_resolution_sla').effectiveValue).toBe(50)
    expect(frozenBefore.kpis.find((k: any) => k.key === 'quarterly_compliance_audit').effectiveValue).toBe(100)

    // 7. Mutate transactions afterward → frozen snapshot stays completely unchanged!
    store.sqlite.exec("UPDATE transactions SET actual_close_date = '2026-10-30' WHERE id = 'tx-2'")
    const after = await (await call('/api/executive/scorecard?quarter=2026-Q4')).json<any>()
    expect(after.data.kpis.find((k: any) => k.key === 'on_time_transactions').effectiveValue).toBe(100)
    const frozenAfter = JSON.parse(after.data.snapshots[0].scorecard_json)
    expect(frozenAfter.kpis.find((k: any) => k.key === 'on_time_transactions').effectiveValue).toBe(50)
  })
})
