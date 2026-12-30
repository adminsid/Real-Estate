/**
 * outreach.test.ts
 * Real SQLite integration tests for ADR 030:
 * - Action Protocols seeding, preferences, and role isolation
 * - SSRF-hardened Link Preview Inspector + internal authority check + caching
 * - Reusable Campaign Packs CRUD + tenant-scoped R2 media
 * - Resumable Outreach Runs: eligibility breakdown, cooldowns, live mid-run recheck,
 *   honest launched_at vs confirmed sent_at, idempotent CRM activity logging,
 *   immediate opt-out sync to directory_cards & contacts, and strict private-book isolation.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import { isSafePublicPreviewUrl } from '../lib/link-preview'
import { handleOutreachApi, handlePublicCampaignMedia, type OutreachSession } from '../lib/outreach'

let store: ReturnType<typeof sqliteD1>

const BASE_SCHEMA = `
PRAGMA foreign_keys=ON;
CREATE TABLE tenants (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  title TEXT,
  role TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  assigned_to TEXT REFERENCES users(id),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  type TEXT NOT NULL DEFAULT 'buyer',
  status TEXT NOT NULL DEFAULT 'prospect',
  source TEXT,
  notes TEXT,
  tags TEXT,
  address TEXT,
  lifecycle_stage TEXT,
  next_follow_up_date TEXT,
  next_action TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE contact_activities (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL DEFAULT 'note',
  title TEXT NOT NULL,
  body TEXT,
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE crm_mailing_lists (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  is_shared INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE crm_mailing_list_members (
  list_id TEXT NOT NULL REFERENCES crm_mailing_lists(id) ON DELETE CASCADE,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  PRIMARY KEY (list_id, contact_id)
);
CREATE TABLE crm_mailing_list_shares (
  list_id TEXT NOT NULL REFERENCES crm_mailing_lists(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (list_id, user_id)
);
`

const broker: OutreachSession = { userId: 'u_broker', tenantId: 't1', role: 'broker' }
const agentA: OutreachSession = { userId: 'u_agent_a', tenantId: 't1', role: 'salesperson' }
const agentB: OutreachSession = { userId: 'u_agent_b', tenantId: 't1', role: 'salesperson' }
const impersonatedAgentA: OutreachSession = {
  userId: 'u_agent_a',
  tenantId: 't1',
  role: 'salesperson',
  impersonatedBy: 'u_broker',
}

beforeEach(() => {
  store = sqliteD1()
  const m078 = readFileSync('worker/db/migrations/078_workspace_directory.sql', 'utf8')
  // Strip FTS trigger definitions that reference full 078 FTS schema columns if any, keep core tables/triggers
  const core078 = m078.split('-- FTS5')[0]
  const m080 = readFileSync('worker/db/migrations/080_directory_bulk_actions.sql', 'utf8')
  const m083 = readFileSync('worker/db/migrations/083_marketing_outreach_protocols.sql', 'utf8')
  const m084 = readFileSync('worker/db/migrations/084_campaign_public_media.sql', 'utf8')
  store.sqlite.exec(`${BASE_SCHEMA}\n${core078}\n${m080}\n${m083}\n${m084}`)

  store.sqlite.exec(`
    INSERT INTO tenants (id, name) VALUES ('t1', 'Prime America Real Estate');
    INSERT INTO users (id, tenant_id, name, email, phone, title, role) VALUES
      ('u_broker', 't1', 'Gobinda Lama', 'gobinda@prime.test', '+12125550100', 'Principal Broker', 'broker'),
      ('u_agent_a', 't1', 'Agent Alpha', 'alpha@prime.test', '+12125550101', 'Licensed Salesperson', 'salesperson'),
      ('u_agent_b', 't1', 'Agent Beta', 'beta@prime.test', '+12125550102', 'Licensed Salesperson', 'salesperson');

    INSERT INTO contacts (id, tenant_id, assigned_to, first_name, last_name, email, phone, address, directory_blocked) VALUES
      ('card_1', 't1', 'u_agent_a', 'Maya', 'Chen', 'maya@example.test', '+12125551001', '10 Main St, NY', '[]'),
      ('card_2', 't1', 'u_agent_a', 'Liam', 'Patel', 'liam@example.test', '+12125551002', '20 Main St, NY', '[]'),
      ('card_3', 't1', 'u_agent_a', 'Noah', 'Blocked', 'noah@example.test', '+12125551003', '30 Main St, NY', '["sms"]'),
      ('card_4', 't1', 'u_agent_a', 'Ava', 'NoPhone', 'ava@example.test', NULL, '40 Main St, NY', '[]'),
      ('card_5', 't1', 'u_agent_b', 'Other', 'AgentsClient', 'other@example.test', '+12125551005', '50 Main St, NY', '[]');

    UPDATE directory_cards SET blocked = '["sms"]' WHERE id = 'card_3';

    INSERT INTO directory_cards (id, tenant_id, book, assigned_to, created_by, crm_id, name, phone, email, address, blocked, archived) VALUES
      ('card_priv', 't1', 'private', 'u_agent_a', 'u_agent_a', NULL, 'Personal Friend', '+12125551099', 'friend@example.test', NULL, '[]', 0);
  `)
})

afterEach(() => store.sqlite.close())

async function api(
  pathAndQuery: string,
  session: OutreachSession,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
  opts?: { fetchImpl?: typeof fetch },
) {
  const url = new URL(`https://workspace.primeamericany.com${pathAndQuery}`)
  const req = new Request(url.toString(), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const res = await handleOutreachApi(req, store.db, session, url.pathname, url, opts)
  return { status: res.status, ...((await res.json()) as any) }
}

describe('ADR 030 Outreach, Protocols, and Link Preview API', () => {
  it('auto-seeds brokerage protocols, persists user LLM preferences, and enforces RBAC', async () => {
    const list = await api('/api/protocols', agentA)
    expect(list.status).toBe(200)
    expect(list.data.protocols.length).toBeGreaterThanOrEqual(10)
    expect(list.data.protocols.some((p: any) => p.slug === 'llm_chatgpt')).toBe(true)
    expect(list.data.protocols.some((p: any) => p.slug === 'creative_canva')).toBe(true)

    // Salesperson cannot add a brokerage-wide protocol
    const denied = await api('/api/protocols', agentA, 'POST', {
      scope: 'brokerage',
      name: 'Unauthorized',
      category: 'ai_assist',
      mode: 'uri_template',
      piiPolicy: 'forbid_client_pii',
      spec: { urlTemplate: 'https://perplexity.ai/?q={{campaign.prompt}}', allowedSchemes: ['https'], allowedHosts: ['perplexity.ai'] },
    })
    expect(denied.status).toBe(403)

    // Salesperson can save a personal protocol and prefer Claude
    const personal = await api('/api/protocols', agentA, 'POST', {
      scope: 'personal',
      name: 'My Perplexity Prompt',
      category: 'ai_assist',
      mode: 'uri_template',
      piiPolicy: 'forbid_client_pii',
      spec: { urlTemplate: 'https://www.perplexity.ai/?q={{campaign.prompt|urlencode}}', allowedSchemes: ['https'], allowedHosts: ['perplexity.ai'] },
    })
    expect(personal.status).toBe(201)
    expect((await api('/api/protocols', agentB)).data.protocols.some((p: any) => p.name === 'My Perplexity Prompt')).toBe(false)

    const prefRes = await api('/api/protocols/preferences', agentA, 'PUT', {
      preferredLlmSlug: 'llm_claude',
      defaultPaceCap: 75,
      defaultCooldownDays: 14,
    })
    expect(prefRes.status).toBe(200)
    expect(prefRes.data.preferences).toEqual({
      preferredLlmSlug: 'llm_claude',
      defaultPaceCap: 75,
      defaultCooldownDays: 14,
    })
  })

  it('blocks SSRF URLs and inspects Open Graph metadata + Prime America publication authority with caching', async () => {
    for (const bad of [
      'http://forsale.tours/listing',
      'https://localhost/admin',
      'https://127.0.0.1/secret',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.1/internal',
      'https://[::1]/loopback',
      'https://user:pass@example.com/',
      'https://example.com:8443/nonstandard',
    ]) {
      expect(isSafePublicPreviewUrl(bad).ok).toBe(false)
      const res = await api('/api/outreach/preview-link', agentA, 'POST', { url: bad })
      expect(res.status).toBe(400)
    }

    let fetchCount = 0
    const mockFetch: typeof fetch = async (input, init) => {
      fetchCount++
      const u = String(input)
      if (u.includes('forsale.tours/draft')) {
        return new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/html' } })
      }
      if (init?.method === 'HEAD' && u.includes('og-card.jpg')) {
        return new Response(null, {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '245000' },
        })
      }
      return new Response(
        `<html><head>
          <meta property="og:title" content="420 Park Ave &amp; Residences" />
          <meta property="og:description" content="Sunlit 3BR Condo" />
          <meta property="og:image" content="https://forsale.tours/media/og-card.jpg" />
          <meta property="og:image:width" content="1200" />
          <meta property="og:image:height" content="630" />
        </head><body>ok</body></html>`,
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
      )
    }

    const first = await api(
      '/api/outreach/preview-link',
      agentA,
      'POST',
      { url: 'https://forsale.tours/420park' },
      { fetchImpl: mockFetch },
    )
    expect(first.status).toBe(200)
    expect(first.data.cached).toBe(false)
    expect(first.data.preview).toMatchObject({
      title: '420 Park Ave & Residences',
      imageBytes: 245000,
      imageWidth: 1200,
      imageMime: 'image/jpeg',
      internalDomain: true,
      internalAuthority: 'verified_public',
    })

    // Second call hits 15-min cache without refetching
    const countAfterFirst = fetchCount
    const cached = await api(
      '/api/outreach/preview-link',
      agentA,
      'POST',
      { url: 'https://forsale.tours/420park' },
      { fetchImpl: mockFetch },
    )
    expect(cached.data.cached).toBe(true)
    expect(fetchCount).toBe(countAfterFirst)

    // Unpublished brokerage draft flags internalAuthority = 'unpublished'
    const draftCheck = await api(
      '/api/outreach/preview-link',
      agentA,
      'POST',
      { url: 'https://forsale.tours/draft' },
      { fetchImpl: mockFetch },
    )
    expect(draftCheck.data.preview.internalAuthority).toBe('unpublished')
  })

  it('runs a full Rapid-Send lifecycle with eligibility breakdown, live mid-run recheck, honest launch vs sent, idempotency, cooldowns, and opt-out sync', async () => {
    const cmp = await api('/api/campaigns', agentA, 'POST', {
      title: 'Sunday Open House',
      campaignType: 'open_house',
      masterBody: 'Hi {{first_name}}, join us Sunday at 420 Park Ave!',
      variants: ['Hey {{first_name}}, quick invite for Sunday at 420 Park Ave!'],
      primaryLinkUrl: 'https://forsale.tours/420park',
      utmCampaign: 'sun_oh',
    })
    expect(cmp.status).toBe(201)
    const campaignId = cmp.data.campaign.id

    // Agent A attempts to include card_5 (assigned to Agent B) alongside own 4 cards
    const created = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'sms',
      sourceBook: 'business',
      cardIds: ['card_1', 'card_2', 'card_3', 'card_4', 'card_5'],
      cooldownDays: 7,
      dailyPaceCap: 50,
    })
    expect(created.status).toBe(201)
    // card_5 is outside Agent A's assignment scope so only 4 cards are examined:
    // card_1 & card_2 eligible, card_3 restricted (sms), card_4 missing phone
    expect(created.data.breakdown).toMatchObject({
      total: 4,
      eligible: 2,
      excluded: 2,
      reasons: { restricted: 1, missing_destination: 1, cooldown: 0, archived: 0, deleted: 0 },
    })

    const runId = created.data.run.id

    // Fetch first eligible contact (Liam Patel sorts before Maya Chen alphabetically)
    const next1 = await api(`/api/outreach/runs/${runId}/next`, agentA)
    expect(next1.status).toBe(200)
    expect(next1.data.item.contact.name).toBe('Liam Patel')
    expect(next1.data.item.renderedMessage).toContain('Hi Liam')
    expect(next1.data.item.renderedMessage).toContain('utm_source=sms')
    expect(next1.data.item.handoffLinks.ios).toContain('sms:+12125551002&body=')
    expect(next1.data.item.handoffLinks.android).toContain('sms:+12125551002?body=')

    // Launching records launched_at ONLY — does NOT increment sentCount or write CRM activity
    const pos1 = next1.data.item.position
    const launch1 = await api(`/api/outreach/runs/${runId}/items/${pos1}/launch`, agentA, 'POST')
    expect(launch1.status).toBe(200)
    expect(launch1.data.state).toBe('launched')
    const actBefore = store.sqlite.prepare('SELECT COUNT(*) AS n FROM contact_activities').get() as { n: number }
    expect(actBefore.n).toBe(0)

    // Confirm sent + follow-up date (and verify second duplicate click is idempotent!)
    const done1 = await api(`/api/outreach/runs/${runId}/items/${pos1}/complete`, agentA, 'POST', {
      outcome: 'sent',
      followUpDate: '2026-12-31',
      note: 'Sent Sunday invite',
    })
    expect(done1.status).toBe(200)
    expect(done1.data.state).toBe('sent')

    const dupDone = await api(`/api/outreach/runs/${runId}/items/${pos1}/complete`, agentA, 'POST', {
      outcome: 'sent',
    })
    expect(dupDone.data.idempotent).toBe(true)
    const actCount = store.sqlite.prepare('SELECT COUNT(*) AS n FROM contact_activities WHERE contact_id = ?').get('card_2') as { n: number }
    expect(actCount.n).toBe(1)

    // Fetch second eligible contact (Maya Chen) — gets Variant #2 (index 1)
    const next2 = await api(`/api/outreach/runs/${runId}/next`, agentA)
    expect(next2.data.item.contact.name).toBe('Maya Chen')
    expect(next2.data.item.variantIndex).toBe(1)
    expect(next2.data.item.renderedMessage).toContain('Hey Maya')

    // Maya opts out of SMS -> immediately written to directory_cards.blocked AND synced to contacts.directory_blocked!
    const optOut = await api(`/api/outreach/runs/${runId}/items/${next2.data.item.position}/complete`, agentA, 'POST', {
      outcome: 'opted_out',
    })
    expect(optOut.status).toBe(200)
    expect(optOut.data.remaining).toBe(0)

    const mayaCard = store.sqlite.prepare('SELECT blocked FROM directory_cards WHERE id = ?').get('card_1') as { blocked: string }
    const mayaContact = store.sqlite.prepare('SELECT directory_blocked FROM contacts WHERE id = ?').get('card_1') as { directory_blocked: string }
    expect(JSON.parse(mayaCard.blocked)).toContain('sms')
    expect(JSON.parse(mayaContact.directory_blocked)).toContain('sms')

    // Starting a second SMS run immediately afterwards excludes Liam (cooldown) and Maya (restricted)!
    const secondRun = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'sms',
      sourceBook: 'business',
      cardIds: ['card_1', 'card_2'],
      cooldownDays: 7,
    })
    expect(secondRun.data.breakdown).toMatchObject({
      total: 2,
      eligible: 0,
      excluded: 2,
      reasons: { restricted: 1, cooldown: 1 },
    })

    // Mid-run live reassignment exclusion: create a WhatsApp run for Maya & Liam, then reassign Maya before /next
    const waRun = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'whatsapp',
      sourceBook: 'business',
      cardIds: ['card_1', 'card_2'],
      cooldownDays: 7,
    })
    expect(waRun.data.breakdown.eligible).toBe(2) // SMS restriction/cooldown does NOT block independent WhatsApp channel!

    // Reassign Liam (card_2, first alphabetically) to Agent B mid-run
    store.sqlite.prepare("UPDATE directory_cards SET assigned_to = 'u_agent_b' WHERE id = 'card_2'").run()
    const waNext = await api(`/api/outreach/runs/${waRun.data.run.id}/next`, agentA)
    expect(waNext.data.item.contact.name).toBe('Maya Chen')
    expect(waNext.data.item.handoffLinks.ios).toContain('https://wa.me/12125551001?text=')
  })

  it('strictly isolates private book runs from brokers, other agents, and impersonated sessions', async () => {
    const cmp = await api('/api/campaigns', agentA, 'POST', {
      title: 'Personal Holiday Note',
      masterBody: 'Happy Holidays {{first_name}}!',
    })
    const campaignId = cmp.data.campaign.id

    // Impersonated session cannot create a private book run
    const impBlocked = await api('/api/outreach/runs', impersonatedAgentA, 'POST', {
      campaignId,
      channel: 'sms',
      sourceBook: 'private',
      cardIds: ['card_priv'],
    })
    expect(impBlocked.status).toBe(403)

    // Direct session succeeds
    const privRun = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'sms',
      sourceBook: 'private',
      cardIds: ['card_priv'],
    })
    expect(privRun.status).toBe(201)
    const runId = privRun.data.run.id

    // Broker, Agent B, and impersonated Agent A cannot see or advance Agent A's private run
    expect((await api(`/api/outreach/runs/${runId}`, broker)).status).toBe(404)
    expect((await api(`/api/outreach/runs/${runId}`, agentB)).status).toBe(404)
    expect((await api(`/api/outreach/runs/${runId}`, impersonatedAgentA)).status).toBe(404)
    expect((await api('/api/outreach/runs', broker)).data.runs.some((r: any) => r.id === runId)).toBe(false)
    expect((await api(`/api/outreach/runs/${runId}/next`, agentA)).data.item.contact.name).toBe('Personal Friend')
  })

  it('supports frozen directory_selection tokens (rejecting expired), CRM mailing lists, SSRF redirect blocking, and tenant-scoped R2 media', async () => {
    const cmp = await api('/api/campaigns', agentA, 'POST', {
      title: 'Brokerage Market Update',
      masterSubject: 'Q4 NYC Market Snapshot',
      masterBody: 'Hi {{first_name}}, see the latest market trends.',
    })
    const campaignId = cmp.data.campaign.id

    // 1. Frozen directory_selection token
    const future = Math.floor(Date.now() / 1000) + 3600
    const past = Math.floor(Date.now() / 1000) - 60
    store.sqlite.exec(`
      INSERT INTO directory_selection (token, tenant_id, actor_id, book, card_id, revision, expires) VALUES
        ('tok_live', 't1', 'u_agent_a', 'business', 'card_1', 1, ${future}),
        ('tok_live', 't1', 'u_agent_a', 'business', 'card_2', 1, ${future}),
        ('tok_exp',  't1', 'u_agent_a', 'business', 'card_1', 1, ${past});
    `)
    const expRes = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'email',
      sourceBook: 'business',
      selectionToken: 'tok_exp',
    })
    expect(expRes.status).toBe(409)

    const liveRes = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'email',
      sourceBook: 'business',
      selectionToken: 'tok_live',
    })
    expect(liveRes.status).toBe(201)
    expect(liveRes.data.breakdown.eligible).toBe(2)

    // 2. CRM Mailing List run
    store.sqlite.exec(`
      INSERT INTO crm_mailing_lists (id, tenant_id, name, created_by, is_shared) VALUES ('ml_1', 't1', 'VIP Buyers', 'u_agent_a', 0);
      INSERT INTO crm_mailing_list_members (list_id, contact_id) VALUES ('ml_1', 'card_1'), ('ml_1', 'card_4'), ('ml_1', 'card_5');
    `)
    const listRun = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'email',
      sourceBook: 'crm_list',
      mailingListId: 'ml_1',
    })
    expect(listRun.status).toBe(201)
    // card_5 belongs to Agent B, so Agent A gets card_1 and card_4 (2 eligible for email)
    expect(listRun.data.breakdown.total).toBe(2)
    expect(listRun.data.breakdown.eligible).toBe(2)

    // 3. SSRF redirect to private metadata IP must fail safely
    const ssrfRedirectFetch: typeof fetch = async () =>
      new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/latest/meta-data/' } })
    const redirRes = await api(
      '/api/outreach/preview-link',
      agentA,
      'POST',
      { url: 'https://example.com/sneaky-redirect', forceRefresh: true },
      { fetchImpl: ssrfRedirectFetch },
    )
    expect(redirRes.status).toBe(200)
    expect(redirRes.data.preview.httpStatus).toBe(0)
    expect(redirRes.data.preview.error).toContain('Direct IP addresses are not permitted')

    // 4. Tenant-scoped R2 media upload & cross-tenant read denial
    const bucketMap = new Map<string, { body: ArrayBuffer; contentType: string }>()
    const mockBucket = {
      put: async (key: string, value: ArrayBuffer, opts?: any) => {
        bucketMap.set(key, { body: value, contentType: opts?.httpMetadata?.contentType || 'application/octet-stream' })
      },
      get: async (key: string) => {
        const hit = bucketMap.get(key)
        if (!hit) return null
        return { body: hit.body, httpMetadata: { contentType: hit.contentType } }
      },
    } as any

    const form = new FormData()
    form.append('file', new File([new Uint8Array([1, 2, 3, 4])], 'flyer.jpg', { type: 'image/jpeg' }))
    const upUrl = new URL(`https://workspace.primeamericany.com/api/campaigns/${campaignId}/media`)
    const upRes = await handleOutreachApi(
      new Request(upUrl.toString(), { method: 'POST', body: form }),
      store.db,
      agentA,
      upUrl.pathname,
      upUrl,
      { assetsBucket: mockBucket },
    )
    expect(upRes.status).toBe(201)
    const upJson = (await upRes.json()) as any
    const mediaPath: string = upJson.data.asset.url

    // Same tenant reads cleanly
    const readUrl = new URL(`https://workspace.primeamericany.com${mediaPath}`)
    const okRead = await handleOutreachApi(
      new Request(readUrl.toString(), { method: 'GET' }),
      store.db,
      agentA,
      readUrl.pathname,
      readUrl,
      { assetsBucket: mockBucket },
    )
    expect(okRead.status).toBe(200)
    expect(okRead.headers.get('Content-Type')).toBe('image/jpeg')

    // Different tenant gets 403
    const crossTenant = await handleOutreachApi(
      new Request(readUrl.toString(), { method: 'GET' }),
      store.db,
      { userId: 'u_other', tenantId: 't2', role: 'admin' },
      readUrl.pathname,
      readUrl,
      { assetsBucket: mockBucket },
    )
    expect(crossTenant.status).toBe(403)
  })

  it('publishes and revokes opt-in public media cards (/m/:token), duplicates packs, and edits/deletes runs cleanly', async () => {
    const cmp = await api('/api/campaigns', agentA, 'POST', {
      title: '420 Park <Exclusive> Tour',
      masterSubject: 'Open House Flyer',
      masterBody: 'Hi {{first_name}}, take a look!',
    })
    const campaignId = cmp.data.campaign.id

    const bytes = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]).buffer
    const bucketMap = new Map<string, { body: ArrayBuffer; contentType: string }>()
    const mockBucket = {
      put: async (key: string, value: ArrayBuffer, opts?: any) => {
        bucketMap.set(key, { body: value, contentType: opts?.httpMetadata?.contentType || 'application/octet-stream' })
      },
      head: async (key: string) => {
        const hit = bucketMap.get(key)
        return hit ? { size: hit.body.byteLength } : null
      },
      get: async (key: string, opts?: any) => {
        const hit = bucketMap.get(key)
        if (!hit) return null
        if (opts?.range) {
          const slice = hit.body.slice(opts.range.offset, opts.range.offset + opts.range.length)
          return { body: slice, size: slice.byteLength, httpMetadata: { contentType: hit.contentType } }
        }
        return { body: hit.body, size: hit.body.byteLength, httpMetadata: { contentType: hit.contentType } }
      },
    } as any

    // Upload image asset
    const form = new FormData()
    form.append('file', new File([bytes], 'openhouse.jpg', { type: 'image/jpeg' }))
    const upUrl = new URL(`https://workspace.primeamericany.com/api/campaigns/${campaignId}/media`)
    const upRes = await handleOutreachApi(
      new Request(upUrl.toString(), { method: 'POST', body: form }),
      store.db,
      agentA,
      upUrl.pathname,
      upUrl,
      { assetsBucket: mockBucket },
    )
    const upJson = (await upRes.json()) as any
    const assetId = upJson.data.asset.id

    // Publish opt-in public media card
    const pubRes = await api(`/api/campaigns/${campaignId}/media/${assetId}/publish`, agentA, 'POST', {
      publish: true,
    })
    expect(pubRes.status).toBe(200)
    const shareUrl = new URL(pubRes.data.publicShareUrl)
    expect(shareUrl.pathname).toMatch(/^\/m\/[a-zA-Z0-9_-]{24}$/)

    // Unauthenticated public viewer renders escaped OG HTML
    const pageRes = await handlePublicCampaignMedia(
      new Request(shareUrl.toString(), { method: 'GET' }),
      store.db,
      mockBucket,
      shareUrl.pathname,
      shareUrl,
    )
    expect(pageRes.status).toBe(200)
    const html = await pageRes.text()
    expect(html).toContain('property="og:image"')
    expect(html).toContain(`${shareUrl.pathname}/file`)
    expect(html).toContain('420 Park &lt;Exclusive&gt; Tour')
    expect(html).not.toContain('<Exclusive>')

    // Public file endpoint supports Range requests (206 Partial Content for mobile video/image)
    const fileUrl = new URL(`${shareUrl.toString()}/file`)
    const rangeRes = await handlePublicCampaignMedia(
      new Request(fileUrl.toString(), { method: 'GET', headers: { Range: 'bytes=0-3' } }),
      store.db,
      mockBucket,
      fileUrl.pathname,
      fileUrl,
    )
    expect(rangeRes.status).toBe(206)
    expect(rangeRes.headers.get('Content-Range')).toBe('bytes 0-3/8')

    // Duplicate pack strips live public tokens
    const dup = await api(`/api/campaigns/${campaignId}/duplicate`, agentA, 'POST')
    expect(dup.status).toBe(201)
    expect(dup.data.campaign.title).toContain('(Copy)')
    expect(dup.data.campaign.mediaAssets[0].publicShareUrl).toBeNull()

    // Create an SMS run with card_1, card_2, card_3 (sms-blocked), card_4 (no phone, has email)
    const runRes = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'sms',
      sourceBook: 'business',
      cardIds: ['card_1', 'card_2', 'card_3', 'card_4'],
    })
    const runId = runRes.data.run.id
    expect(runRes.data.breakdown.eligible).toBe(2)

    // Runner /next includes both downloadUrl and publicShareUrl for media
    const next1 = await api(`/api/outreach/runs/${runId}/next`, agentA)
    expect(next1.data.item.media).toHaveLength(1)
    expect(next1.data.item.media[0].publicShareUrl).toBe(shareUrl.toString())

    // Confirm first item sent so we verify editing channel preserves sent items
    await api(`/api/outreach/runs/${runId}/items/${next1.data.item.position}/complete`, agentA, 'POST', {
      outcome: 'sent',
    })

    // Edit run: switch channel from SMS -> Email! card_3 and card_4 become eligible automatically!
    const editRes = await api(`/api/outreach/runs/${runId}`, agentA, 'PUT', {
      channel: 'email',
      dailyPaceCap: 250,
    })
    expect(editRes.status).toBe(200)
    expect(editRes.data.reevaluated).toBe(true)
    expect(editRes.data.run.channel).toBe('email')
    expect(editRes.data.run.dailyPaceCap).toBe(250)
    expect(editRes.data.run.eligibleCount).toBe(4) // 1 already sent + 3 now eligible for email!

    // Revoking public media immediately returns 404 on /m/:token
    const revRes = await api(`/api/campaigns/${campaignId}/media/${assetId}/publish`, agentA, 'POST', {
      publish: false,
    })
    expect(revRes.status).toBe(200)
    const afterRevoke = await handlePublicCampaignMedia(
      new Request(shareUrl.toString(), { method: 'GET' }),
      store.db,
      mockBucket,
      shareUrl.pathname,
      shareUrl,
    )
    expect(afterRevoke.status).toBe(404)

    // Deleting the run removes it while keeping logged CRM contact_activities intact
    const delRes = await api(`/api/outreach/runs/${runId}`, agentA, 'DELETE')
    expect(delRes.status).toBe(200)
    expect((await api(`/api/outreach/runs/${runId}`, agentA)).status).toBe(404)
    const preserved = store.sqlite.prepare('SELECT COUNT(*) AS n FROM contact_activities').get() as { n: number }
    expect(preserved.n).toBe(1)
  })

  it('persists subjectFields for live Runner placeholder interpolation and supports Archive, Restore, and Permanent Delete', async () => {
    const cmp = await api('/api/campaigns', agentA, 'POST', {
      title: 'Astoria Open House',
      campaignType: 'open_house',
      subjectFields: {
        address: '31-10 Broadway, Astoria',
        price: '$895,000',
        neighborhood: 'Astoria',
        eventDate: 'Sunday Jan 4',
        eventTime: '1-3 PM',
      },
      masterBody: 'Hi {{first_name}}, visit {{listing.address}} ({{listing.price}}) on {{event.date}} at {{event.time}}!',
    })
    expect(cmp.status).toBe(201)
    expect(cmp.data.campaign.subjectFields).toMatchObject({
      address: '31-10 Broadway, Astoria',
      price: '$895,000',
      eventDate: 'Sunday Jan 4',
    })
    const campaignId = cmp.data.campaign.id

    // Start a run and confirm live interpolation in /next uses saved subjectFields
    const runRes = await api('/api/outreach/runs', agentA, 'POST', {
      campaignId,
      channel: 'sms',
      sourceBook: 'business',
      cardIds: ['card_1'],
    })
    const runId = runRes.data.run.id
    const next = await api(`/api/outreach/runs/${runId}/next`, agentA)
    expect(next.data.item.renderedMessage).toBe(
      'Hi Maya, visit 31-10 Broadway, Astoria ($895,000) on Sunday Jan 4 at 1-3 PM!',
    )

    // Archive and Restore work cleanly
    expect((await api(`/api/campaigns/${campaignId}`, agentA, 'DELETE')).data.archived).toBe(true)
    expect((await api('/api/campaigns?status=archived', agentA)).data.campaigns.some((c: any) => c.id === campaignId)).toBe(true)
    expect((await api(`/api/campaigns/${campaignId}`, agentA, 'PUT', { status: 'draft' })).data.campaign.status).toBe('draft')

    // Permanent delete returns 409 while an attached run exists, then succeeds with deleteRuns=1
    const blockedDel = await api(`/api/campaigns/${campaignId}?permanent=1`, agentA, 'DELETE')
    expect(blockedDel.status).toBe(409)

    const forceDel = await api(`/api/campaigns/${campaignId}?permanent=1&deleteRuns=1`, agentA, 'DELETE')
    expect(forceDel.status).toBe(200)
    expect(forceDel.data).toEqual({ deleted: true, deletedRuns: 1 })
    expect((await api(`/api/campaigns/${campaignId}`, agentA)).status).toBe(404)
    expect((await api(`/api/outreach/runs/${runId}`, agentA)).status).toBe(404)
  })
})
