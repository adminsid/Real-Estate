/**
 * kb.test.ts
 * SQLite integration tests for /api/kb/*:
 *   - Strict Tier 1/2/3 server-side isolation & zero-leak 404 on direct slug fetch
 *   - Fail-closed default Tier 3 on unspecified accessTier
 *   - Server-side wiki-link redaction for out-of-tier targets
 *   - Tier 3 access audit logging & governance health dashboard
 *   - Immutable revision history, rollback, archive-with-reason, restore, verify
 *   - Unanswered questions deduplication, upvote, & steward resolution
 *   - Idempotent Markdown sync push & portable export pull
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import {
  handleKbApi,
  runScheduledKbMaintenance,
  searchKbForPalette,
  type KbSession,
} from '../lib/kb'

const SYNC_SECRET = 'test-internal-kb-sync-secret-123456'

let store: ReturnType<typeof sqliteD1>

beforeEach(() => {
  store = sqliteD1()
  const migration = readFileSync('worker/db/migrations/085_workspace_kb.sql', 'utf8')
  store.sqlite.exec(`PRAGMA foreign_keys=ON;\n${migration}`)
})

afterEach(() => store.sqlite.close())

async function req(
  pathAndQuery: string,
  session: KbSession | null,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  headers?: Record<string, string>,
) {
  const url = new URL(`https://workspace.primeamericany.com${pathAndQuery}`)
  const request = new Request(url.toString(), {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(headers || {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const res = await handleKbApi(request, store.db, session, url.pathname, url, {
    syncSecret: SYNC_SECRET,
  })
  const ct = res.headers.get('Content-Type') || ''
  if (ct.includes('application/json')) {
    return { status: res.status, headers: res.headers, ...((await res.json()) as any) }
  }
  return { status: res.status, headers: res.headers, text: await res.text() }
}

const admin: KbSession = { userId: 'u_admin', tenantId: 't1', role: 'admin', name: 'Siddhartha Lama' }
const broker: KbSession = { userId: 'u_broker', tenantId: 't1', role: 'broker', name: 'Gobinda Lama' }
const agent: KbSession = { userId: 'u_agent', tenantId: 't1', role: 'salesperson', name: 'Jane Agent' }
const assistant: KbSession = { userId: 'u_asst', tenantId: 't1', role: 'assistant', name: 'Alex Assistant' }
const vendor: KbSession = { userId: 'u_vendor', tenantId: 't1', role: 'vendor', name: 'External Inspector' }
const otherTenantAdmin: KbSession = { userId: 'u_other', tenantId: 't2', role: 'admin', name: 'Other Admin' }

const SAMPLE_SYNC_DOCS = [
  {
    slug: 'company/overview',
    sourcePath: 'company/overview.md',
    space: 'company',
    title: 'Company Overview',
    contentMd: '# Company Overview\n\nPrime America Real Estate mission and profile.',
    summaryMd: 'Concise overview of Prime America Real Estate.',
    ownerName: 'Gobinda Lama',
    accessTier: 1,
    tags: ['company', 'overview'],
    status: 'live',
    reviewBy: '2027-06-01',
    sourceModifiedAt: '2026-12-20',
  },
  {
    slug: 'governance/agent-sop',
    sourcePath: 'governance/agent-sop.md',
    space: 'governance',
    title: 'Agent SOP',
    contentMd:
      '# Agent SOP\n\nSee [[company/overview]] for profile and [[company/compliance-and-licensing]] for broker filings.',
    ownerName: 'Gobinda Lama',
    accessTier: 2,
    tags: ['governance', 'sop', 'agent'],
    audienceRoles: ['admin', 'broker', 'salesperson', 'assistant'],
    status: 'live',
    reviewBy: '2026-08-01', // intentionally overdue
    sourceModifiedAt: '2026-08-01',
  },
  {
    slug: 'company/compliance-and-licensing',
    sourcePath: 'company/compliance-and-licensing.md',
    space: 'company',
    title: 'Compliance and Licensing',
    contentMd: '# Compliance\n\nConfidential NYS DOS broker filings and audit rules.',
    ownerName: 'Gobinda Lama',
    accessTier: 3,
    tags: ['company', 'compliance', 'licensing'],
    status: 'live',
    reviewBy: '2027-03-01',
    sourceModifiedAt: '2026-12-20',
  },
  {
    slug: 'finance/budget-and-runway',
    sourcePath: 'finance/budget-and-runway.md',
    space: 'finance',
    title: 'Budget and Runway',
    contentMd: '# Budget\n\nInternal executive financial projections.',
    ownerName: 'Surya Shrestha',
    // Omit accessTier to verify fail-closed Tier 3 default!
    status: 'draft',
    sourceModifiedAt: '2026-12-20',
  },
  {
    slug: 'brokerage/mls-draft',
    sourcePath: 'brokerage/mls-draft.md',
    space: 'brokerage',
    title: 'MLS Procedures Draft',
    contentMd: '# MLS Draft\n\nUnpublished draft for agents.',
    ownerName: 'Gobinda Lama',
    accessTier: 2,
    status: 'draft',
    sourceModifiedAt: '2026-12-20',
  },
]

describe('Workspace Knowledge Base API', () => {
  it('enforces idempotent Bearer sync push, fail-closed Tier 3 default, and tenant isolation', async () => {
    // Reject missing secret / non-admin
    const denied = await req('/api/kb/sync', agent, 'POST', { documents: SAMPLE_SYNC_DOCS })
    expect(denied.status).toBe(403)

    // Dry run reports inserts without persisting
    const dry = await req(
      '/api/kb/sync',
      null,
      'POST',
      { tenantId: 't1', dryRun: true, documents: SAMPLE_SYNC_DOCS },
      { Authorization: `Bearer ${SYNC_SECRET}`, 'X-KB-Tenant-Id': 't1' },
    )
    expect(dry.status).toBe(200)
    expect(dry.data.inserted).toBe(5)
    expect((await req('/api/kb/docs', admin)).data.total).toBe(0)

    // Real push inserts all 5
    const firstPush = await req(
      '/api/kb/sync',
      null,
      'POST',
      { tenantId: 't1', documents: SAMPLE_SYNC_DOCS },
      { Authorization: `Bearer ${SYNC_SECRET}`, 'X-KB-Tenant-Id': 't1' },
    )
    expect(firstPush.status).toBe(200)
    expect(firstPush.data.inserted).toBe(5)
    expect(firstPush.data.updated).toBe(0)

    // Second identical push is 100% idempotent (unchanged = 5)
    const secondPush = await req(
      '/api/kb/sync',
      null,
      'POST',
      { tenantId: 't1', documents: SAMPLE_SYNC_DOCS },
      { Authorization: `Bearer ${SYNC_SECRET}`, 'X-KB-Tenant-Id': 't1' },
    )
    expect(secondPush.data.inserted).toBe(0)
    expect(secondPush.data.updated).toBe(0)
    expect(secondPush.data.unchanged).toBe(5)

    // Budget doc omitted accessTier -> fail-closed Tier 3
    const budget = await req('/api/kb/docs/finance/budget-and-runway', admin)
    expect(budget.status).toBe(200)
    expect(budget.data.document.accessTier).toBe(3)

    // Other tenant sees 0 documents
    expect((await req('/api/kb/docs', otherTenantAdmin)).data.total).toBe(0)
  })

  it('strictly enforces Tier 1/2/3 boundaries, hides drafts, redacts Tier 3 wiki-links, and logs Tier 3 reads', async () => {
    await req(
      '/api/kb/sync',
      null,
      'POST',
      { tenantId: 't1', documents: SAMPLE_SYNC_DOCS },
      { Authorization: `Bearer ${SYNC_SECRET}`, 'X-KB-Tenant-Id': 't1' },
    )

    // Vendor is completely blocked (403)
    expect((await req('/api/kb/docs', vendor)).status).toBe(403)
    expect((await req('/api/kb/docs/company/overview', vendor)).status).toBe(403)

    // Admin & Broker see all 5 active docs (including Tier 3 + drafts)
    const brokerList = await req('/api/kb/docs', broker)
    expect(brokerList.status).toBe(200)
    expect(brokerList.data.total).toBe(5)
    expect(brokerList.data.roleProfile.maxTier).toBe(3)

    // Salesperson & Assistant ONLY see live Tier 1-2 docs (2 docs: company/overview + governance/agent-sop)
    for (const user of [agent, assistant]) {
      const list = await req('/api/kb/docs', user)
      expect(list.status).toBe(200)
      expect(list.data.roleProfile.maxTier).toBe(2)
      expect(list.data.total).toBe(2)
      const slugs = list.data.documents.map((d: any) => d.slug)
      expect(slugs).toContain('company/overview')
      expect(slugs).toContain('governance/agent-sop')
      expect(slugs).not.toContain('company/compliance-and-licensing')
      expect(slugs).not.toContain('finance/budget-and-runway')
      expect(slugs).not.toContain('brokerage/mls-draft')

      // Direct URL fetch of Tier 3 doc returns 404 (zero-leak)
      expect((await req('/api/kb/docs/company/compliance-and-licensing', user)).status).toBe(404)
      expect((await req('/api/kb/docs/company/compliance-and-licensing/raw', user)).status).toBe(404)

      // Direct URL fetch of Tier 2 draft returns 404 for non-steward
      expect((await req('/api/kb/docs/brokerage/mls-draft', user)).status).toBe(404)

      // Search for confidential keywords never leaks Tier 3
      const searchTier3 = await req('/api/kb/docs?q=Confidential', user)
      expect(searchTier3.data.total).toBe(0)

      // Command palette search never leaks Tier 3
      const palette = await searchKbForPalette(store.db, user, 'Compliance')
      expect(palette).toHaveLength(0)

      // Governance & Export endpoints return 403
      expect((await req('/api/kb/governance/health', user)).status).toBe(403)
      expect((await req('/api/kb/export', user)).status).toBe(403)
    }

    // Wiki-link redaction: agent viewing Agent SOP sees company/overview resolved,
    // but company/compliance-and-licensing (Tier 3) is null (redacted)
    const agentSop = await req('/api/kb/docs/governance/agent-sop', agent)
    expect(agentSop.status).toBe(200)
    expect(agentSop.data.document.resolvedLinks['company/overview']?.slug).toBe('company/overview')
    expect(agentSop.data.document.resolvedLinks['company/compliance-and-licensing']).toBeNull()
    expect(agentSop.data.revisions).toEqual([])

    // Broker viewing the same SOP DOES see the Tier 3 link resolved AND revision history
    const brokerSop = await req('/api/kb/docs/governance/agent-sop', broker)
    expect(brokerSop.data.document.resolvedLinks['company/compliance-and-licensing']?.slug).toBe(
      'company/compliance-and-licensing',
    )
    expect(brokerSop.data.revisions.length).toBeGreaterThanOrEqual(1)

    // Broker reads Tier 3 doc -> logged in kb_access_logs and visible in governance health
    const tier3Read = await req('/api/kb/docs/company/compliance-and-licensing', broker)
    expect(tier3Read.status).toBe(200)

    const health = await req('/api/kb/governance/health', broker)
    expect(health.status).toBe(200)
    expect(health.data.kpis.totalDocs).toBe(5)
    expect(health.data.kpis.staleDocs).toBeGreaterThanOrEqual(1) // governance/agent-sop overdue
    expect(
      health.data.recentAuditLogs.some(
        (l: any) => l.slug === 'company/compliance-and-licensing' && l.action === 'view' && l.userId === broker.userId,
      ),
    ).toBe(true)

    // Broker Command Palette finds Tier 3 doc
    const brokerPalette = await searchKbForPalette(store.db, broker, 'Compliance')
    expect(brokerPalette.some((p) => p.slug === 'company/compliance-and-licensing')).toBe(true)
  })

  it('supports steward CRUD, immutable revisions with rollback, verify, archive-with-reason, and portable raw export', async () => {
    // Salesperson cannot create
    expect(
      (await req('/api/kb/docs', agent, 'POST', { title: 'Unauthorized', space: 'operations', contentMd: 'No' })).status,
    ).toBe(403)

    // Broker creates a new Tier 2 live doc
    const created = await req('/api/kb/docs', broker, 'POST', {
      title: 'Open House Sign-In Protocol',
      space: 'operations',
      accessTier: 2,
      status: 'live',
      ownerName: 'Gobinda Lama',
      tags: ['operations', 'open-house'],
      contentMd: '# Open House Protocol\n\nVersion 1 instructions.',
      summaryMd: 'Quick open house summary.',
      changeNote: 'Initial publication',
    })
    expect(created.status).toBe(201)
    const slug = created.data.slug

    // Edit creates a 2nd revision
    const updated = await req(`/api/kb/docs/${slug}`, broker, 'PUT', {
      contentMd: '# Open House Protocol\n\nVersion 2 updated rules.',
      changeNote: 'Added QR code guidance',
    })
    expect(updated.status).toBe(200)

    const detailV2 = await req(`/api/kb/docs/${slug}`, broker)
    expect(detailV2.data.document.contentMd).toContain('Version 2')
    expect(detailV2.data.revisions).toHaveLength(2)

    // Restore original revision (revisions are DESC; index 1 is Version 1)
    const v1RevId = detailV2.data.revisions[1].id
    const restored = await req(`/api/kb/docs/${slug}/revisions/${v1RevId}/restore`, broker, 'POST')
    expect(restored.status).toBe(200)

    const detailAfterRestore = await req(`/api/kb/docs/${slug}`, broker)
    expect(detailAfterRestore.data.document.contentMd).toContain('Version 1')
    expect(detailAfterRestore.data.revisions).toHaveLength(3)

    // Raw Markdown download includes YAML frontmatter
    const raw = await req(`/api/kb/docs/${slug}/raw`, agent)
    expect(raw.status).toBe(200)
    expect(raw.text).toContain('title: "Open House Sign-In Protocol"')
    expect(raw.text).toContain('access_tier: 2')
    expect(raw.text).toContain('Version 1 instructions.')

    // Mark reviewed updates review_by
    const verified = await req(`/api/kb/docs/${slug}/verify`, broker, 'POST', { reviewBy: '2027-12-01' })
    expect(verified.status).toBe(200)
    expect(verified.data.document.reviewBy).toBe('2027-12-01')

    // Archive requires a reason and blocks non-brokers
    expect((await req(`/api/kb/docs/${slug}/archive`, agent, 'POST', { reason: 'Old' })).status).toBe(403)
    expect((await req(`/api/kb/docs/${slug}/archive`, broker, 'POST', { reason: '' })).status).toBe(400)

    const archived = await req(`/api/kb/docs/${slug}/archive`, broker, 'POST', {
      reason: 'Superseded by 2027 manual',
    })
    expect(archived.status).toBe(200)

    // Once archived, agent no longer sees it (404)
    expect((await req(`/api/kb/docs/${slug}`, agent)).status).toBe(404)

    // Broker restores archived doc -> agent sees it again
    const unarchived = await req(`/api/kb/docs/${slug}/restore`, broker, 'POST')
    expect(unarchived.status).toBe(200)
    expect((await req(`/api/kb/docs/${slug}`, agent)).status).toBe(200)

    // Portable export returns all docs for pull sync
    const exported = await req('/api/kb/export?tenant_id=t1', null, 'GET', undefined, {
      Authorization: `Bearer ${SYNC_SECRET}`,
      'X-KB-Tenant-Id': 't1',
    })
    expect(exported.status).toBe(200)
    expect(exported.data.count).toBe(1)
  })

  it('tracks unanswered questions with deduplication, upvotes, steward resolution, and scheduled weekly sweeps', async () => {
    await req(
      '/api/kb/sync',
      null,
      'POST',
      { tenantId: 't1', documents: SAMPLE_SYNC_DOCS },
      { Authorization: `Bearer ${SYNC_SECRET}`, 'X-KB-Tenant-Id': 't1' },
    )

    // Agent logs a new unanswered question
    const q1 = await req('/api/kb/questions', agent, 'POST', {
      question: 'How do we handle co-op board package submissions?',
      space: 'brokerage',
      category: 'Brokerage',
    })
    expect(q1.status).toBe(201)
    expect(q1.data.deduplicated).toBe(false)
    expect(q1.data.question.askCount).toBe(1)

    // Assistant asks the same question (different case) -> deduplicates & increments count
    const qDup = await req('/api/kb/questions', assistant, 'POST', {
      question: 'how do we handle co-op board package submissions?',
      space: 'brokerage',
    })
    expect(qDup.status).toBe(200)
    expect(qDup.data.deduplicated).toBe(true)
    expect(qDup.data.question.askCount).toBe(2)

    // Upvote endpoint increments askCount to 3
    const qUp = await req(`/api/kb/questions/${q1.data.question.id}/upvote`, agent, 'POST')
    expect(qUp.data.question.askCount).toBe(3)

    // Agent cannot resolve; Broker resolves linking a doc
    expect(
      (await req(`/api/kb/questions/${q1.data.question.id}`, agent, 'PATCH', { status: 'answered' })).status,
    ).toBe(403)

    const resolved = await req(`/api/kb/questions/${q1.data.question.id}`, broker, 'PATCH', {
      status: 'answered',
      answeredDocSlug: 'governance/agent-sop',
      answerNote: 'Covered in Section 4 of Agent SOP.',
    })
    expect(resolved.status).toBe(200)
    expect(resolved.data.question.status).toBe('answered')
    expect(resolved.data.question.answeredDocSlug).toBe('governance/agent-sop')

    // Scheduled weekly maintenance runs without error and records a freshness run
    await runScheduledKbMaintenance(store.db)
    const health = await req('/api/kb/governance/health', broker)
    expect(health.data.recentRuns.length).toBeGreaterThanOrEqual(1)
  })
})
