import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import { handleBrokerageForms, handlePublicProposal } from '../lib/brokerage-forms'
import type { AuthSession } from '../lib/auth'

const MIGRATION_SQL = fs.readFileSync(
  path.join(process.cwd(), 'worker/db/migrations/090_brokerage_forms.sql'),
  'utf8',
)

function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    userId: 'usr_agent_1',
    tenantId: 'tenant_primeamerica',
    role: 'salesperson',
    email: 'agent1@primeamericany.com',
    name: 'Agent One',
    ...overrides,
  } as AuthSession
}

function makeEnv(db: any): any {
  return { DB: db }
}

describe('Brokerage Forms & Proposals Worker API', () => {
  it('enforces tenant isolation and private BFI visibility across roles', async () => {
    const { sqlite, db } = sqliteD1()
    try {
      sqlite.exec(MIGRATION_SQL)
      const env = makeEnv(db)
      const agent1 = makeSession({ userId: 'usr_agent_1', role: 'salesperson' })
      const agent2 = makeSession({ userId: 'usr_agent_2', role: 'salesperson' })
      const broker = makeSession({ userId: 'usr_broker_1', role: 'broker' })
      const otherTenant = makeSession({ userId: 'usr_other', tenantId: 'tenant_other', role: 'admin' })

      // Agent 1 creates a BFI (defaults to visibility='private')
      const createReq = new Request('https://workspace.primeamericany.com/api/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form_type: 'bfi',
          data: {
            buyer1Name: 'Dawa B Bhote',
            buyer1Income: { salary: '150000' },
          },
        }),
      })
      const createRes = await handleBrokerageForms(
        createReq,
        env,
        '/api/forms',
        new URL(createReq.url),
        agent1,
      )
      expect(createRes.status).toBe(201)
      const createdJson = (await createRes.json()) as any
      const bfiId = createdJson.data.form.id as string
      expect(createdJson.data.form.visibility).toBe('private')
      expect(createdJson.data.form.title).toBe('BFI — Dawa B Bhote')

      // Agent 2 cannot see Agent 1's private BFI in list or GET or edit/delete it
      const listA2 = await handleBrokerageForms(
        new Request('https://workspace.primeamericany.com/api/forms'),
        env,
        '/api/forms',
        new URL('https://workspace.primeamericany.com/api/forms'),
        agent2,
      )
      const listA2Json = (await listA2.json()) as any
      expect(listA2Json.data.forms).toHaveLength(0)

      const getA2 = await handleBrokerageForms(
        new Request(`https://workspace.primeamericany.com/api/forms/${bfiId}`),
        env,
        `/api/forms/${bfiId}`,
        new URL(`https://workspace.primeamericany.com/api/forms/${bfiId}`),
        agent2,
      )
      expect(getA2.status).toBe(403)

      const delA2 = await handleBrokerageForms(
        new Request(`https://workspace.primeamericany.com/api/forms/${bfiId}`, { method: 'DELETE' }),
        env,
        `/api/forms/${bfiId}`,
        new URL(`https://workspace.primeamericany.com/api/forms/${bfiId}`),
        agent2,
      )
      expect(delA2.status).toBe(403)

      // Broker in the same tenant CAN view it
      const getBroker = await handleBrokerageForms(
        new Request(`https://workspace.primeamericany.com/api/forms/${bfiId}`),
        env,
        `/api/forms/${bfiId}`,
        new URL(`https://workspace.primeamericany.com/api/forms/${bfiId}`),
        broker,
      )
      expect(getBroker.status).toBe(200)

      // Admin in another tenant gets 404
      const getOther = await handleBrokerageForms(
        new Request(`https://workspace.other.com/api/forms/${bfiId}`),
        env,
        `/api/forms/${bfiId}`,
        new URL(`https://workspace.other.com/api/forms/${bfiId}`),
        otherTenant,
      )
      expect(getOther.status).toBe(404)
    } finally {
      sqlite.close()
    }
  })

  it('publishes proposals securely without leaking internalNotes and captures client confirmations + notifications', async () => {
    const { sqlite, db } = sqliteD1()
    try {
      sqlite.exec(MIGRATION_SQL)
      sqlite.exec(`
        CREATE TABLE notifications (
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          message TEXT NOT NULL,
          created_at TEXT DEFAULT (datetime('now'))
        );
      `)
      const env = makeEnv(db)
      const broker = makeSession({ userId: 'usr_broker_1', role: 'broker' })

      // 1. Create draft proposal (not published yet)
      const createReq = new Request('https://workspace.primeamericany.com/api/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form_type: 'proposal',
          slug: 'ridgewood-mixed-use',
          is_published: false,
          data: {
            clientName: 'Apex Holdings LLC',
            buildingName: '62-86 60th Pl (Mixed Use)',
            address: '62-86 60th Pl, Ridgewood, NY 11385',
            units: '6 Residential, 2 Retail',
            strategicFee: '6%',
            ultimateFee: '8.5%',
            internalNotes: 'CONFIDENTIAL: Owner willing to accept 6%',
          },
        }),
      })
      const createRes = await handleBrokerageForms(
        createReq,
        env,
        '/api/forms',
        new URL(createReq.url),
        broker,
      )
      expect(createRes.status).toBe(201)
      const { form } = ((await createRes.json()) as any).data

      // 2. Public route returns 404 while unpublished
      const draftPub = await handlePublicProposal(
        new Request('https://workspace.primeamericany.com/api/public/proposals/ridgewood-mixed-use'),
        env,
        '/api/public/proposals/ridgewood-mixed-use',
        'tenant_primeamerica',
      )
      expect(draftPub.status).toBe(404)

      // 3. Publish the proposal
      const pubReq = new Request(`https://workspace.primeamericany.com/api/forms/${form.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_published: true }),
      })
      const pubRes = await handleBrokerageForms(
        pubReq,
        env,
        `/api/forms/${form.id}`,
        new URL(pubReq.url),
        broker,
      )
      expect(pubRes.status).toBe(200)

      // 4. Public GET returns sanitized proposal with zero internalNotes
      const livePub = await handlePublicProposal(
        new Request('https://workspace.primeamericany.com/api/public/proposals/ridgewood-mixed-use'),
        env,
        '/api/public/proposals/ridgewood-mixed-use',
        'tenant_primeamerica',
      )
      expect(livePub.status).toBe(200)
      const liveJson = (await livePub.json()) as any
      expect(liveJson.data.proposal.buildingName).toBe('62-86 60th Pl (Mixed Use)')
      expect(liveJson.data.proposal.strategicFee).toBe('6%')
      expect(JSON.stringify(liveJson)).not.toContain('CONFIDENTIAL')

      // 5. Client submits tier selection confirmation
      const respondReq = new Request(
        'https://workspace.primeamericany.com/api/public/proposals/ridgewood-mixed-use/respond',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selectedTier: 'Strategic Advantage',
            feeStructure: '6% Gross Monthly Revenue',
            clientName: 'John Owner',
            clientEmail: 'owner@apexholdings.com',
            clientPhone: '718-555-0199',
            message: 'Please send over the Strategic Advantage management agreement.',
          }),
        },
      )
      const respondRes = await handlePublicProposal(
        respondReq,
        env,
        '/api/public/proposals/ridgewood-mixed-use/respond',
        'tenant_primeamerica',
      )
      expect(respondRes.status).toBe(201)

      // 6. Broker fetches proposal and sees confirmation + notification created
      const detailRes = await handleBrokerageForms(
        new Request(`https://workspace.primeamericany.com/api/forms/${form.id}`),
        env,
        `/api/forms/${form.id}`,
        new URL(`https://workspace.primeamericany.com/api/forms/${form.id}`),
        broker,
      )
      const detailJson = (await detailRes.json()) as any
      expect(detailJson.data.form.responses).toHaveLength(1)
      expect(detailJson.data.form.responses[0].selected_tier).toBe('Strategic Advantage')
      expect(detailJson.data.form.responses[0].client_email).toBe('owner@apexholdings.com')

      const notifRow = sqlite.prepare('SELECT message FROM notifications').get() as { message: string }
      expect(notifRow.message).toContain('John Owner')
      expect(notifRow.message).toContain('Strategic Advantage')

      // 7. Duplicate creates fresh unpublished draft with a unique slug
      const dupRes = await handleBrokerageForms(
        new Request(`https://workspace.primeamericany.com/api/forms/${form.id}/duplicate`, {
          method: 'POST',
        }),
        env,
        `/api/forms/${form.id}/duplicate`,
        new URL(`https://workspace.primeamericany.com/api/forms/${form.id}/duplicate`),
        broker,
      )
      expect(dupRes.status).toBe(201)
      const dupJson = (await dupRes.json()) as any
      expect(dupJson.data.form.id).not.toBe(form.id)
      expect(dupJson.data.form.slug).not.toBe('ridgewood-mixed-use')
      expect(dupJson.data.form.is_published).toBe(0)
    } finally {
      sqlite.close()
    }
  })
})
