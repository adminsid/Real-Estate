import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import handler from '../index'
import { signJWT } from '../lib/crypto'
import { hydrateAcceptedInvitation } from '../lib/hr-recruiting'

const SECRET = 'hr-org-recruiting-test-secret-at-least-32-chars'
const stores: ReturnType<typeof sqliteD1>[] = []

afterEach(() => {
  vi.unstubAllGlobals()
  for (const store of stores.splice(0)) store.sqlite.close()
})

function setup(withDosMirror = true) {
  const main = sqliteD1()
  stores.push(main)

  main.sqlite.exec(`
    CREATE TABLE tenants(
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company_license_number TEXT,
      company_address TEXT
    );
    CREATE TABLE users(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id),
      email TEXT NOT NULL,
      password_hash TEXT,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      title TEXT,
      phone TEXT,
      avatar_url TEXT,
      license_number TEXT,
      license_state TEXT,
      license_expiration_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      email_verified INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      invited_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE user_permissions(
      id TEXT, user_id TEXT, tenant_id TEXT, module TEXT, action TEXT, granted INTEGER
    );
    CREATE TABLE user_settings(user_id TEXT PRIMARY KEY);
    CREATE TABLE invitations(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL REFERENCES tenants(id),
      invited_by TEXT NOT NULL REFERENCES users(id),
      email TEXT NOT NULL,
      name TEXT,
      role TEXT NOT NULL DEFAULT 'salesperson',
      token TEXT UNIQUE NOT NULL,
      accepted_at TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO tenants(id, name, company_license_number, company_address)
      VALUES ('tenant_primeamerica', 'Prime America Real Estate', '10991234567', NULL),
             ('tenant_other', 'Other Brokerage', '10999999999', '100 Main St');
    INSERT INTO users(id, tenant_id, email, name, role, license_number, license_state, license_expiration_date, is_active)
      VALUES
        ('admin-1', 'tenant_primeamerica', 'ceo@primeamericany.com', 'Siddhartha Lama', 'admin', '10401000001', 'NY', '2028-06-01', 1),
        ('broker-1', 'tenant_primeamerica', 'broker@primeamericany.com', 'Gobinda Lama', 'broker', '10401000002', 'NY', '2028-06-01', 1),
        ('agent-1', 'tenant_primeamerica', 'jane@primeamericany.com', 'Jane Agent', 'salesperson', '10401111111', 'NY', date('now', '+25 days'), 1),
        ('agent-2', 'tenant_primeamerica', 'bob@primeamericany.com', 'Bob Expired', 'salesperson', '10402222222', 'NY', '2024-01-01', 1),
        ('other-1', 'tenant_other', 'other@other.test', 'Other Agent', 'salesperson', '10409999999', 'NY', '2028-01-01', 1);
  `)

  main.sqlite.exec(readFileSync('worker/db/migrations/066_shared_hr_workflows.sql', 'utf8'))
  main.sqlite.exec(readFileSync('worker/db/migrations/086_hr_teams_and_compliance.sql', 'utf8'))
  main.sqlite.exec(readFileSync('worker/db/migrations/087_hr_recruiting.sql', 'utf8'))

  let dosDb: ReturnType<typeof sqliteD1> | undefined
  if (withDosMirror) {
    dosDb = sqliteD1()
    stores.push(dosDb)
    dosDb.sqlite.exec(readFileSync('worker/db/dos-mirror/001_ny_dos_licenses.sql', 'utf8'))
    const nowIso = new Date().toISOString()
    const in45Days = new Date(Date.now() + 45 * 86400 * 1000).toISOString().slice(0, 10)
    const in300Days = new Date(Date.now() + 300 * 86400 * 1000).toISOString().slice(0, 10)
    dosDb.sqlite.exec(`
      INSERT INTO ny_dos_licenses(
        license_number, license_holder_name, license_type, business_name, business_address,
        business_city, business_state, business_zip, county, expiration_date,
        first_seen_at, last_seen_at, prev_business_name, moved_brokerage_at, is_active
      ) VALUES
        ('10401111111', 'JANE AGENT', 'REAL ESTATE SALESPERSON', 'PRIME AMERICA REAL ESTATE', '6123 FRESH POND RD', 'MIDDLE VILLAGE', 'NY', '11379', 'Queens', '${in45Days}', '2025-01-01T00:00:00Z', '${nowIso}', NULL, NULL, 1),
        ('10403333333', 'MARIA QUEENS', 'REAL ESTATE SALESPERSON', 'COMPETITOR REALTY LLC', '70-01 AUSTIN ST', 'FOREST HILLS', 'NY', '11375', 'Queens', '${in45Days}', '${nowIso}', '${nowIso}', 'OLD BROKERAGE INC', '${nowIso}', 1),
        ('10404444444', 'DAVID BROOKLYN', 'ASSOCIATE BROKER', 'BROOKLYN HOMES CORP', '200 COURT ST', 'BROOKLYN', 'NY', '11201', 'Kings', '${in300Days}', '2024-01-01T00:00:00Z', '${nowIso}', NULL, NULL, 1);
      INSERT INTO ny_dos_sync_runs(id, started_at, finished_at, status, rows_processed)
        VALUES ('run-1', '${nowIso}', '${nowIso}', 'succeeded', 3);
    `)
  }

  const env = {
    DB: main.db,
    DOS_DB: dosDb?.db,
    JWT_SECRET: SECRET,
    APP_ENV: 'test',
    APP_NAME: 'Prime America Test',
    APP_BASE_URL: 'https://workspace.primeamericany.com',
  }

  const call = async (
    path: string,
    options: { method?: string; body?: unknown; role?: string; userId?: string; tenantId?: string } = {}
  ) => {
    const jwt = await signJWT(
      {
        userId: options.userId || 'admin-1',
        tenantId: options.tenantId || 'tenant_primeamerica',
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

  return { main, dosDb, env, call }
}

describe('ADR 032 Phase 1: Offices, Teams, Compliance, Training & FTS5 Directory', () => {
  it('seeds primary HQ office and backfills hr_member_profiles and FTS5 search', async () => {
    const { call } = setup()
    const officesRes = await call('/api/hr/offices')
    expect(officesRes.status).toBe(200)
    const { data: officeData } = await officesRes.json<any>()
    expect(officeData.offices).toHaveLength(1)
    expect(officeData.offices[0]).toMatchObject({
      name: 'Middle Village HQ',
      address_line1: '6123 Fresh Pond Rd',
      city: 'Middle Village',
      zip: '11379',
      county: 'Queens',
      is_primary: 1,
    })

    const summaryRes = await call('/api/hr/summary')
    expect(summaryRes.status).toBe(200)
    const { data: summaryData } = await summaryRes.json<any>()
    expect(summaryData.summary).toMatchObject({
      totalActiveTeam: 3, // broker-1, agent-1, agent-2
      expiringSoon: 1,
      expired: 1,
      missingSop: 3,
      officesCount: 1,
      teamsCount: 0,
    })
  })

  it('creates teams, updates compliance profiles with optimistic locking, and tracks training & coaching', async () => {
    const { call } = setup()

    // Create team
    const teamRes = await call('/api/hr/teams', {
      method: 'POST',
      body: { name: 'Queens North Team', officeId: 'off_hq_tenant_primeamerica', teamLeaderId: 'broker-1' },
    })
    expect(teamRes.status).toBe(201)
    const { data: teamData } = await teamRes.json<any>()
    const teamId = teamData.team.id

    // Update agent-1 profile
    const updateRes = await call('/api/hr/users/agent-1/profile', {
      method: 'PUT',
      body: {
        revision: 1,
        primaryTeamId: teamId,
        careerTier: 'expert_agent',
        sopRevisionAck: '2.0',
        w9Status: 'verified',
        icaStatus: 'signed',
      },
    })
    expect(updateRes.status).toBe(200)
    const { data: profData } = await updateRes.json<any>()
    expect(profData.profile).toMatchObject({
      primary_team_id: teamId,
      team_name: 'Queens North Team',
      career_tier: 'expert_agent',
      sop_revision_ack: '2.0',
      w9_status: 'verified',
      ica_status: 'signed',
      revision: 2,
    })

    // Stale revision rejected with 409
    const staleRes = await call('/api/hr/users/agent-1/profile', {
      method: 'PUT',
      body: { revision: 1, w9Status: 'missing' },
    })
    expect(staleRes.status).toBe(409)

    // Log NYCEAcademy training record & verify rollup
    const trnRes = await call('/api/hr/users/agent-1/training', {
      method: 'POST',
      body: {
        source: 'nyceacademy',
        title: 'NY Fair Housing & Agency CE',
        hours: 7.5,
        completedAt: `${new Date().getUTCFullYear()}-05-15`,
      },
    })
    expect(trnRes.status).toBe(201)

    // Log coaching note
    const coachRes = await call('/api/hr/users/agent-1/coaching', {
      method: 'POST',
      body: {
        program: 'quarterly_goal',
        goalsSummary: 'Close 4 Queens listings in Q2',
        nextCheckInDate: '2027-01-15',
      },
    })
    expect(coachRes.status).toBe(201)

    // Filter enhanced directory by team + FTS search + exception
    const byTeam = await (await call(`/api/hr/users?team=1&team_id=${teamId}&q=Queens`)).json<any>()
    expect(byTeam.data.users.map((u: { id: string }) => u.id)).toContain('agent-1')

    const missingSop = await (await call('/api/hr/users?team=1&exception=missing_sop')).json<any>()
    expect(missingSop.data.users.map((u: { id: string }) => u.id)).not.toContain('agent-1')
    expect(missingSop.data.users.map((u: { id: string }) => u.id)).toContain('agent-2')

    const summary = await (await call('/api/hr/summary')).json<any>()
    expect(summary.data.summary.trainingCompleted).toBe(1)
    expect(summary.data.summary.missingSop).toBe(2)
  })
})

describe('ADR 032 Phase 2: NY DOS Mirror Prospect Finder & Recruiting Conversion', () => {
  it('queries DOS_DB mirror with county/expiry/new/moved filters and flags pipeline & roster matches', async () => {
    const { call } = setup(true)
    const res = await call('/api/hr/dos/prospects?county=Queens&expiring_days=90')
    expect(res.status).toBe(200)
    const { data } = await res.json<any>()
    expect(data.source).toBe('dos_mirror')
    expect(data.prospects).toHaveLength(2)

    const jane = data.prospects.find((p: any) => p.licenseNumber === '10401111111')
    const maria = data.prospects.find((p: any) => p.licenseNumber === '10403333333')
    expect(jane.alreadyOnRoster).toBe(true)
    expect(maria.alreadyOnRoster).toBe(false)
    expect(maria.inPipeline).toBe(false)
    expect(maria.prevBusinessName).toBe('OLD BROKERAGE INC')

    const movedRes = await (await call('/api/hr/dos/prospects?moved_only=1')).json<any>()
    expect(movedRes.data.prospects.map((p: any) => p.licenseNumber)).toEqual(['10403333333'])
  })

  it('adds NY DOS prospect, prevents duplicates, enforces Do Not Contact, converts to invite, and hydrates on accept', async () => {
    const { call, main } = setup(true)

    // Add Maria from NY DOS
    const addRes = await call('/api/hr/recruiting', {
      method: 'POST',
      body: {
        fullName: 'Maria Queens',
        source: 'ny_dos',
        licenseNumber: '10403333333',
        licenseType: 'REAL ESTATE SALESPERSON',
        currentBrokerage: 'COMPETITOR REALTY LLC',
        county: 'Queens',
        businessZip: '11375',
        licenseExpirationDate: '2027-02-15',
        targetOfficeId: 'off_hq_tenant_primeamerica',
        targetCareerTier: 'expert_agent',
      },
    })
    expect(addRes.status).toBe(201)
    const { data: addData } = await addRes.json<any>()
    const prospectId = addData.prospect.id

    // Duplicate license rejected with 409
    const dupRes = await call('/api/hr/recruiting', {
      method: 'POST',
      body: { fullName: 'Maria Dup', licenseNumber: '10403333333' },
    })
    expect(dupRes.status).toBe(409)

    // DOS search now shows Maria inPipeline=true
    const dosAfter = await (await call('/api/hr/dos/prospects?q=MARIA')).json<any>()
    expect(dosAfter.data.prospects[0]).toMatchObject({
      licenseNumber: '10403333333',
      inPipeline: true,
      prospectId,
      prospectStage: 'prospect',
    })

    // Log NYCEAcademy outreach → auto-moves stage prospect → contacted
    const evRes = await call(`/api/hr/recruiting/${prospectId}/events`, {
      method: 'POST',
      body: {
        eventType: 'nyceacademy_invite',
        summary: 'Invited to Queens CE workshop on NYCEAcademy.com',
      },
    })
    expect(evRes.status).toBe(201)
    const { data: evData } = await evRes.json<any>()
    expect(evData.stage).toBe('contacted')

    // 1-Click Convert to Workspace Invite
    const inviteRes = await call(`/api/hr/recruiting/${prospectId}/invite`, {
      method: 'POST',
      body: { email: 'maria.queens@example.com' },
    })
    expect(inviteRes.status).toBe(201)
    const { data: inviteData } = await inviteRes.json<any>()
    expect(inviteData.stage).toBe('invited')

    // Simulate invitation acceptance and verify hydration
    const inviteRow = main.sqlite
      .prepare('SELECT * FROM invitations WHERE id = ?')
      .get(inviteData.invitationId) as any
    expect(inviteRow.prospect_id).toBe(prospectId)
    expect(inviteRow.license_number).toBe('10403333333')

    main.sqlite
      .prepare("INSERT INTO users(id, tenant_id, email, name, role, is_active) VALUES ('usr_maria', 'tenant_primeamerica', 'maria.queens@example.com', 'Maria Queens', 'salesperson', 1)")
      .run()

    await hydrateAcceptedInvitation(main.db, 'usr_maria', inviteRow)

    const hydratedUser = main.sqlite.prepare("SELECT license_number, license_state FROM users WHERE id = 'usr_maria'").get() as any
    expect(hydratedUser).toMatchObject({ license_number: '10403333333', license_state: 'NY' })

    const hydratedProfile = main.sqlite.prepare("SELECT * FROM hr_member_profiles WHERE user_id = 'usr_maria'").get() as any
    expect(hydratedProfile).toMatchObject({
      office_id: 'off_hq_tenant_primeamerica',
      career_tier: 'expert_agent',
      onboarding_status: 'in_progress',
    })

    const workflow = main.sqlite.prepare("SELECT status, total_steps FROM hr_agent_workflows WHERE user_id = 'usr_maria' AND workflow = 'onboarding'").get() as any
    expect(workflow).toMatchObject({ status: 'in_progress', total_steps: 9 })

    const joinedProspect = main.sqlite.prepare('SELECT stage, converted_user_id FROM hr_recruiting_prospects WHERE id = ?').get(prospectId) as any
    expect(joinedProspect).toMatchObject({ stage: 'joined', converted_user_id: 'usr_maria' })
  })

  it('falls back to live NY Open Data when DOS_DB mirror is not bound', async () => {
    const { call } = setup(false)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json([
          {
            license_number: '10405555555',
            license_holder_name: 'LIVE FALLBACK AGENT',
            license_type: 'REAL ESTATE SALESPERSON',
            business_name: 'LIVE REALTY',
            business_city: 'ASTORIA',
            business_state: 'NY',
            business_zip: '11103',
            county: 'Queens',
            license_expiration_date: '2027-03-01T00:00:00.000',
          },
        ])
      )
    )
    const res = await call('/api/hr/dos/prospects?county=Queens')
    expect(res.status).toBe(200)
    const { data } = await res.json<any>()
    expect(data.source).toBe('ny_open_data_live')
    expect(data.prospects[0]).toMatchObject({
      licenseNumber: '10405555555',
      licenseHolderName: 'LIVE FALLBACK AGENT',
    })
  })
})
