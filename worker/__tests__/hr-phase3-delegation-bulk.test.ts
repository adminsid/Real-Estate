import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import handler from '../index'
import { signJWT } from '../lib/crypto'
import { buildHrRosterCsv, formatHrCsvCell } from '../../src/domain/hr-org'

const SECRET = 'hr-phase3-delegation-bulk-test-secret-32-chars!'
const stores: ReturnType<typeof sqliteD1>[] = []

afterEach(() => {
  for (const store of stores.splice(0)) store.sqlite.close()
})

function setup() {
  const store = sqliteD1()
  const dosStore = sqliteD1()
  stores.push(store, dosStore)

  store.sqlite.exec(`
    CREATE TABLE tenants(
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company_license_number TEXT,
      company_address TEXT,
      company_telephone TEXT,
      primary_color TEXT,
      accent_color TEXT
    );
    CREATE TABLE users(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      title TEXT,
      phone TEXT,
      license_number TEXT,
      license_state TEXT,
      license_expiration_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      email_verified INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE user_permissions(
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      module TEXT NOT NULL,
      action TEXT NOT NULL,
      granted INTEGER NOT NULL
    );
    CREATE TABLE invitations(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      invited_by TEXT NOT NULL,
      email TEXT NOT NULL,
      name TEXT,
      role TEXT NOT NULL,
      token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE commission_plans(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      plan_type TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      effective_from TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT INTO tenants(id, name, company_license_number, company_address)
      VALUES ('tenant_primeamerica', 'Prime America Real Estate', '10991227568', '6123 Fresh Pond Rd');

    INSERT INTO users(id, tenant_id, email, name, role, license_number, license_expiration_date, is_active) VALUES
      ('admin-1', 'tenant_primeamerica', 'ceo@primeamericany.com', 'Siddhartha Lama', 'admin', '10400000001', '2028-06-01', 1),
      ('bm-queens', 'tenant_primeamerica', 'bm.queens@primeamericany.com', 'Queens Branch Manager', 'salesperson', '10400000002', '2028-06-01', 1),
      ('tl-alpha', 'tenant_primeamerica', 'tl.alpha@primeamericany.com', 'Alpha Team Leader', 'salesperson', '10400000003', '2028-06-01', 1),
      ('recruiter-1', 'tenant_primeamerica', 'recruiter@primeamericany.com', 'Talent Recruiter', 'assistant', NULL, NULL, 1),
      ('compliance-1', 'tenant_primeamerica', 'compliance@primeamericany.com', 'Compliance Officer', 'assistant', NULL, NULL, 1),
      ('agent-q1', 'tenant_primeamerica', 'agent.q1@primeamericany.com', 'Queens Alpha Agent', 'salesperson', '10401111111', '2028-06-01', 1),
      ('agent-q2', 'tenant_primeamerica', 'agent.q2@primeamericany.com', 'Queens Beta Agent', 'salesperson', '10402222222', '2028-06-01', 1),
      ('agent-bk1', 'tenant_primeamerica', 'agent.bk1@primeamericany.com', 'Brooklyn Agent', 'salesperson', '10403333333', '2028-06-01', 1),
      ('plain-agent', 'tenant_primeamerica', 'plain@primeamericany.com', 'Plain Salesperson', 'salesperson', '10404444444', '2028-06-01', 1);

    INSERT INTO user_permissions(id, user_id, tenant_id, module, action, granted) VALUES
      ('p1', 'recruiter-1', 'tenant_primeamerica', 'hr.recruiting', 'read', 1),
      ('p2', 'recruiter-1', 'tenant_primeamerica', 'hr.recruiting', 'write', 1),
      ('p3', 'compliance-1', 'tenant_primeamerica', 'hr.compliance', 'read', 1),
      ('p4', 'compliance-1', 'tenant_primeamerica', 'hr.compliance', 'write', 1);
  `)

  store.sqlite.exec(readFileSync('worker/db/migrations/066_shared_hr_workflows.sql', 'utf8'))
  store.sqlite.exec(readFileSync('worker/db/migrations/086_hr_teams_and_compliance.sql', 'utf8'))
  store.sqlite.exec(readFileSync('worker/db/migrations/087_hr_recruiting.sql', 'utf8'))
  dosStore.sqlite.exec(readFileSync('worker/db/dos-mirror/001_ny_dos_licenses.sql', 'utf8'))

  // Seed two offices, three teams, profiles, and two recruiting prospects
  store.sqlite.exec(`
    INSERT INTO hr_offices(id, tenant_id, name, code, city, state, county, manager_user_id, is_primary, is_active) VALUES
      ('off-queens', 'tenant_primeamerica', 'Queens Branch', 'QNS', 'Flushing', 'NY', 'Queens', 'bm-queens', 0, 1),
      ('off-brooklyn', 'tenant_primeamerica', 'Brooklyn Branch', 'BK', 'Brooklyn', 'NY', 'Kings', NULL, 0, 1);

    INSERT INTO hr_teams(id, tenant_id, office_id, name, slug, team_leader_id, status) VALUES
      ('tm-alpha', 'tenant_primeamerica', 'off-queens', 'Alpha Team', 'alpha-team', 'tl-alpha', 'active'),
      ('tm-beta', 'tenant_primeamerica', 'off-queens', 'Beta Team', 'beta-team', NULL, 'active'),
      ('tm-bk', 'tenant_primeamerica', 'off-brooklyn', 'Brooklyn Team', 'brooklyn-team', NULL, 'active');

    UPDATE hr_member_profiles SET office_id = 'off-queens', primary_team_id = 'tm-alpha' WHERE user_id IN ('tl-alpha', 'agent-q1');
    UPDATE hr_member_profiles SET office_id = 'off-queens', primary_team_id = 'tm-beta' WHERE user_id IN ('bm-queens', 'agent-q2');
    UPDATE hr_member_profiles SET office_id = 'off-brooklyn', primary_team_id = 'tm-bk' WHERE user_id = 'agent-bk1';

    INSERT INTO hr_recruiting_prospects(id, tenant_id, full_name, email, source, stage, target_role, target_office_id, created_by) VALUES
      ('prs-q1', 'tenant_primeamerica', 'Queens Prospect', 'qp@example.com', 'ny_dos', 'prospect', 'salesperson', 'off-queens', 'admin-1'),
      ('prs-bk1', 'tenant_primeamerica', 'Brooklyn Prospect', 'bkp@example.com', 'ny_dos', 'contacted', 'salesperson', 'off-brooklyn', 'admin-1');
  `)

  dosStore.sqlite.exec(`
    INSERT INTO ny_dos_licenses(
      license_number, license_holder_name, license_type, business_name, business_city, business_state,
      business_zip, county, expiration_date, first_seen_at, last_seen_at, is_active
    ) VALUES (
      '10409999999', 'QUEENS PROSPECT AGENT', 'REAL ESTATE SALESPERSON', 'OTHER REALTY LLC',
      'FLUSHING', 'NY', '11354', 'QUEENS', '2027-02-01', datetime('now'), datetime('now'), 1
    );
  `)

  const sentEmails: unknown[] = []
  const env = {
    DB: store.db,
    DOS_DB: dosStore.db,
    EMAIL: {
      send: async (msg: unknown) => {
        sentEmails.push(msg)
      },
    },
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
        userId: options.userId || 'admin-1',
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

  return { store, dosStore, sentEmails, call }
}

describe('HR Phase 3: Scoped Delegated RBAC, Bulk Actions, and Safe CSV Export', () => {
  it('blocks plain salespersons without delegation from all HR endpoints', async () => {
    const { call } = setup()

    const meRes = await call('/api/auth/me', { userId: 'plain-agent', role: 'salesperson' })
    expect(meRes.status).toBe(200)
    const me = (await meRes.json()) as any
    expect(me.data.user.hrDelegated).toBe(false)

    for (const path of ['/api/hr/scope', '/api/hr/users', '/api/hr/workflows', '/api/hr/recruiting']) {
      const res = await call(path, { userId: 'plain-agent', role: 'salesperson' })
      expect(res.status).toBe(403)
    }
  })

  it('scopes Team Leaders strictly to their own team(s) and blocks recruiting, compensation, and org admin', async () => {
    const { call } = setup()

    const meRes = await call('/api/auth/me', { userId: 'tl-alpha', role: 'salesperson' })
    expect(((await meRes.json()) as any).data.user.hrDelegated).toBe(true)

    const scopeRes = await call('/api/hr/scope', { userId: 'tl-alpha', role: 'salesperson' })
    expect(scopeRes.status).toBe(200)
    const { scope } = ((await scopeRes.json()) as any).data
    expect(scope.kind).toBe('team_leader')
    expect(scope.managedTeamIds).toEqual(['tm-alpha'])
    expect(scope.canWriteCoaching).toBe(true)
    expect(scope.canWriteWorkflows).toBe(true)
    expect(scope.canReadRecruiting).toBe(false)
    expect(scope.canReadCompensation).toBe(false)

    // People directory returns only Alpha Team members
    const usersRes = await call('/api/hr/users?team=1', { userId: 'tl-alpha', role: 'salesperson' })
    expect(usersRes.status).toBe(200)
    const userIds = (((await usersRes.json()) as any).data.users as any[]).map((u) => u.id)
    expect(userIds).toContain('agent-q1')
    expect(userIds).not.toContain('agent-q2')
    expect(userIds).not.toContain('agent-bk1')

    // Allowed: coaching note & workflow update on own team member
    const coachOk = await call('/api/hr/users/agent-q1/coaching', {
      method: 'POST',
      userId: 'tl-alpha',
      role: 'salesperson',
      body: { program: 'one_on_one', goalsSummary: 'Q2 listing goal check-in' },
    })
    expect(coachOk.status).toBe(201)

    const wfOk = await call('/api/hr/workflows/agent-q1/onboarding', {
      method: 'PATCH',
      userId: 'tl-alpha',
      role: 'salesperson',
      body: { action: 'start', revision: 0 },
    })
    expect(wfOk.status).toBe(200)

    // Blocked: coaching, profile, workflow on another team's agent
    expect(
      (
        await call('/api/hr/users/agent-q2/coaching', {
          method: 'POST',
          userId: 'tl-alpha',
          role: 'salesperson',
          body: { program: 'one_on_one', goalsSummary: 'Unauthorized' },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call('/api/hr/workflows/agent-bk1/onboarding', {
          method: 'PATCH',
          userId: 'tl-alpha',
          role: 'salesperson',
          body: { action: 'start', revision: 0 },
        })
      ).status
    ).toBe(403)

    // Blocked: recruiting, compensation, org admin, bulk actions
    expect((await call('/api/hr/recruiting', { userId: 'tl-alpha', role: 'salesperson' })).status).toBe(403)
    expect((await call('/api/hr/commission-plans', { userId: 'tl-alpha', role: 'salesperson' })).status).toBe(403)
    expect(
      (
        await call('/api/hr/offices', {
          method: 'POST',
          userId: 'tl-alpha',
          role: 'salesperson',
          body: { name: 'Rogue Office' },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call('/api/hr/users/bulk', {
          method: 'POST',
          userId: 'tl-alpha',
          role: 'salesperson',
          body: { action: 'ack_sop', userIds: ['agent-q1'] },
        })
      ).status
    ).toBe(403)
  })

  it('scopes Branch Managers to managed offices for people, recruiting, and bulk team assignment', async () => {
    const { call } = setup()

    const scopeRes = await call('/api/hr/scope', { userId: 'bm-queens', role: 'salesperson' })
    const { scope } = ((await scopeRes.json()) as any).data
    expect(scope.kind).toBe('branch_manager')
    expect(scope.managedOfficeIds).toEqual(['off-queens'])
    expect(scope.canReadRecruiting).toBe(true)
    expect(scope.canWriteRecruiting).toBe(true)
    expect(scope.canInvite).toBe(false)
    expect(scope.canBulkEdit).toBe(true)
    expect(scope.canReadCompensation).toBe(false)

    // Directory scoped to Queens office only
    const usersRes = await call('/api/hr/users?team=1', { userId: 'bm-queens', role: 'salesperson' })
    const userIds = (((await usersRes.json()) as any).data.users as any[]).map((u) => u.id)
    expect(userIds).toContain('agent-q1')
    expect(userIds).toContain('agent-q2')
    expect(userIds).not.toContain('agent-bk1')

    // Recruiting pipeline scoped to Queens office only
    const recRes = await call('/api/hr/recruiting', { userId: 'bm-queens', role: 'salesperson' })
    const recData = ((await recRes.json()) as any).data
    expect(recData.prospects.map((p: any) => p.id)).toEqual(['prs-q1'])
    expect(recData.stageCounts.prospect).toBe(1)
    expect(recData.stageCounts.contacted).toBe(0)

    // Blocked from editing Brooklyn prospect or moving Queens prospect to Brooklyn
    expect(
      (
        await call('/api/hr/recruiting/prs-bk1', {
          method: 'PATCH',
          userId: 'bm-queens',
          role: 'salesperson',
          body: { notes: 'Snooping' },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call('/api/hr/recruiting/prs-q1', {
          method: 'PATCH',
          userId: 'bm-queens',
          role: 'salesperson',
          body: { targetOfficeId: 'off-brooklyn' },
        })
      ).status
    ).toBe(403)

    // Bulk assign_team succeeds inside Queens office
    const bulkOk = await call('/api/hr/users/bulk', {
      method: 'POST',
      userId: 'bm-queens',
      role: 'salesperson',
      body: { action: 'assign_team', userIds: ['agent-q2'], teamId: 'tm-alpha' },
    })
    expect(bulkOk.status).toBe(200)
    expect(((await bulkOk.json()) as any).data.updatedCount).toBe(1)

    // Bulk assign_team fails if targeting Brooklyn team or Brooklyn agent, or assign_office
    expect(
      (
        await call('/api/hr/users/bulk', {
          method: 'POST',
          userId: 'bm-queens',
          role: 'salesperson',
          body: { action: 'assign_team', userIds: ['agent-q1'], teamId: 'tm-bk' },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call('/api/hr/users/bulk', {
          method: 'POST',
          userId: 'bm-queens',
          role: 'salesperson',
          body: { action: 'assign_team', userIds: ['agent-bk1'], teamId: 'tm-alpha' },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call('/api/hr/users/bulk', {
          method: 'POST',
          userId: 'bm-queens',
          role: 'salesperson',
          body: { action: 'assign_office', userIds: ['agent-q1'], officeId: 'off-brooklyn' },
        })
      ).status
    ).toBe(403)

    // Blocked from compensation and sending invitations
    expect((await call('/api/hr/commission-plans', { userId: 'bm-queens', role: 'salesperson' })).status).toBe(403)
    expect(
      (
        await call('/api/hr/invitations', {
          method: 'POST',
          userId: 'bm-queens',
          role: 'salesperson',
          body: { email: 'new@example.com', role: 'salesperson' },
        })
      ).status
    ).toBe(403)
  })

  it('grants Recruiters DOS search, pipeline, and non-broker invites while blocking compensation and broker invites', async () => {
    const { call, sentEmails } = setup()

    const scopeRes = await call('/api/hr/scope', { userId: 'recruiter-1', role: 'assistant' })
    const { scope } = ((await scopeRes.json()) as any).data
    expect(scope.kind).toBe('recruiter')
    expect(scope.canReadRecruiting).toBe(true)
    expect(scope.canWriteRecruiting).toBe(true)
    expect(scope.canInvite).toBe(true)
    expect(scope.canReadCompensation).toBe(false)

    // Can search NY DOS mirror
    const dosRes = await call('/api/hr/dos/prospects?county=Queens', {
      userId: 'recruiter-1',
      role: 'assistant',
    })
    expect(dosRes.status).toBe(200)
    const dosData = ((await dosRes.json()) as any).data
    expect(dosData.source).toBe('dos_mirror')
    expect(dosData.prospects.length).toBe(1)

    // Can invite salesperson
    const invOk = await call('/api/hr/invitations', {
      method: 'POST',
      userId: 'recruiter-1',
      role: 'assistant',
      body: { email: 'newagent@example.com', name: 'New Agent', role: 'salesperson' },
    })
    expect(invOk.status).toBe(201)
    expect(sentEmails.length).toBe(1)

    // Cannot invite broker or admin
    const invBlocked = await call('/api/hr/invitations', {
      method: 'POST',
      userId: 'recruiter-1',
      role: 'assistant',
      body: { email: 'newbroker@example.com', name: 'New Broker', role: 'broker' },
    })
    expect(invBlocked.status).toBe(403)

    // Blocked from compensation and user account updates
    expect((await call('/api/hr/commission-plans', { userId: 'recruiter-1', role: 'assistant' })).status).toBe(403)
    expect(
      (
        await call('/api/hr/users/agent-q1', {
          method: 'PUT',
          userId: 'recruiter-1',
          role: 'assistant',
          body: { name: 'Hacked' },
        })
      ).status
    ).toBe(403)
  })

  it('grants Compliance Officers compliance edits & bulk SOP ack while blocking org placement & compensation', async () => {
    const { call } = setup()

    const scopeRes = await call('/api/hr/scope', { userId: 'compliance-1', role: 'assistant' })
    const { scope } = ((await scopeRes.json()) as any).data
    expect(scope.kind).toBe('compliance')
    expect(scope.canWriteCompliance).toBe(true)
    expect(scope.canWriteProfile).toBe(false)
    expect(scope.canSyncRoster).toBe(true)
    expect(scope.canReadCompensation).toBe(false)

    // Allowed: update compliance fields on profile
    const compOk = await call('/api/hr/users/agent-q1/profile', {
      method: 'PUT',
      userId: 'compliance-1',
      role: 'assistant',
      body: { sopRevisionAck: '2.0', w9Status: 'verified', icaStatus: 'signed' },
    })
    expect(compOk.status).toBe(200)
    expect(((await compOk.json()) as any).data.profile.sop_revision_ack).toBe('2.0')

    // Blocked: attempting to change org placement or career tier
    const orgBlocked = await call('/api/hr/users/agent-q1/profile', {
      method: 'PUT',
      userId: 'compliance-1',
      role: 'assistant',
      body: { officeId: 'off-brooklyn', careerTier: 'elite' },
    })
    expect(orgBlocked.status).toBe(403)

    // Allowed: bulk SOP ack and start_onboarding
    const bulkSop = await call('/api/hr/users/bulk', {
      method: 'POST',
      userId: 'compliance-1',
      role: 'assistant',
      body: { action: 'ack_sop', userIds: ['agent-q2', 'agent-bk1'] },
    })
    expect(bulkSop.status).toBe(200)
    expect(((await bulkSop.json()) as any).data.updatedCount).toBe(2)

    // Blocked: bulk assign_office, compensation
    expect(
      (
        await call('/api/hr/users/bulk', {
          method: 'POST',
          userId: 'compliance-1',
          role: 'assistant',
          body: { action: 'assign_office', userIds: ['agent-q2'], officeId: 'off-brooklyn' },
        })
      ).status
    ).toBe(403)
    expect((await call('/api/hr/commission-plans', { userId: 'compliance-1', role: 'assistant' })).status).toBe(403)
  })

  it('supports full admin bulk office/team/SOP/onboarding updates with FTS5 sync', async () => {
    const { call, store } = setup()

    const officeRes = await call('/api/hr/users/bulk', {
      method: 'POST',
      body: { action: 'assign_office', userIds: ['agent-q1', 'agent-q2'], officeId: 'off-brooklyn' },
    })
    expect(officeRes.status).toBe(200)
    expect(((await officeRes.json()) as any).data.updatedCount).toBe(2)

    const onbRes = await call('/api/hr/users/bulk', {
      method: 'POST',
      body: { action: 'start_onboarding', userIds: ['agent-q1', 'agent-q2'] },
    })
    expect(onbRes.status).toBe(200)
    expect(((await onbRes.json()) as any).data.updatedCount).toBe(2)

    const profiles = store.sqlite
      .prepare("SELECT user_id, office_id, onboarding_status FROM hr_member_profiles WHERE user_id IN ('agent-q1', 'agent-q2')")
      .all() as Array<{ user_id: string; office_id: string; onboarding_status: string }>
    expect(profiles).toHaveLength(2)
    for (const p of profiles) {
      expect(p.office_id).toBe('off-brooklyn')
      expect(p.onboarding_status).toBe('in_progress')
    }

    const wfCount = store.sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM hr_agent_workflows WHERE workflow = 'onboarding' AND started_at IS NOT NULL")
      .get() as { cnt: number }
    expect(wfCount.cnt).toBe(2)
  })

  it('neutralizes spreadsheet formula injection and escapes quotes/commas in HR CSV export', () => {
    expect(formatHrCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0")
    expect(formatHrCsvCell('+1-718-555-0100')).toBe("'+1-718-555-0100")
    expect(formatHrCsvCell('-2+3')).toBe("'-2+3")
    expect(formatHrCsvCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)")
    expect(formatHrCsvCell('Lama, "Sid"')).toBe('"Lama, ""Sid"""')

    const csv = buildHrRosterCsv([
      {
        name: '=HYPERLINK("https://evil.example","Click")',
        email: 'agent@primeamericany.com',
        role: 'salesperson',
        office: 'Middle Village, HQ',
        team: 'Alpha Team',
        careerTier: 'team_leader',
        dosStatus: 'verified',
        licenseNumber: '10401111111',
        licenseExpiration: '2028-06-01',
        sopRevision: '2.0',
        w9Status: 'verified',
        trainingHoursYtd: 9,
      },
    ])
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('"\'=HYPERLINK(""https://evil.example"",""Click"")"')
    expect(lines[1]).toContain('"Middle Village, HQ"')
  })
})
