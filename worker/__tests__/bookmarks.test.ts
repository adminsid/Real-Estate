/**
 * bookmarks.test.ts
 * SQLite integration tests for /api/bookmarks/* (seeding, scopes, search, pagination, bulk import & bulk edit, stars/pins).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import { handleBookmarksApi, searchBookmarksForPalette, type BookmarkSession } from '../lib/bookmarks'

let store: ReturnType<typeof sqliteD1>

beforeEach(() => {
  store = sqliteD1()
  const migration = readFileSync('worker/db/migrations/082_workspace_bookmarks.sql', 'utf8')
  store.sqlite.exec(`PRAGMA foreign_keys=ON;\n${migration}`)
})

afterEach(() => store.sqlite.close())

async function req(
  pathAndQuery: string,
  session: BookmarkSession,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
) {
  const url = new URL(`https://workspace.primeamericany.com${pathAndQuery}`)
  const request = new Request(url.toString(), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const res = await handleBookmarksApi(request, store.db, session, url.pathname, url)
  return { status: res.status, ...((await res.json()) as any) }
}

const broker: BookmarkSession = { userId: 'u_broker', tenantId: 't1', role: 'broker' }
const agentA: BookmarkSession = { userId: 'u_agent_a', tenantId: 't1', role: 'salesperson' }
const agentB: BookmarkSession = { userId: 'u_agent_b', tenantId: 't1', role: 'salesperson' }

describe('Workspace Bookmarks API', () => {
  it('auto-seeds Brokerage Library once, hides admin_broker items from agents, and supports intent search + pagination', async () => {
    const brokerList = await req('/api/bookmarks?scope=brokerage&limit=25&page=1', broker)
    expect(brokerList.status).toBe(200)
    expect(brokerList.data.total).toBeGreaterThan(95)
    expect(brokerList.data.bookmarks).toHaveLength(25)
    expect(brokerList.data.totalPages).toBeGreaterThanOrEqual(4)
    expect(brokerList.data.facets.scopes.brokerage).toBe(brokerList.data.total)

    // Salesperson sees slightly fewer brokerage items (admin_broker items hidden)
    const agentList = await req('/api/bookmarks?scope=brokerage&limit=25', agentA)
    expect(agentList.data.total).toBeLessThan(brokerList.data.total)

    // Intent search across descriptions & tags works without knowing the URL
    const deedSearch = await req('/api/bookmarks?scope=brokerage&q=deed', agentA)
    expect(deedSearch.data.bookmarks.some((b: any) => b.domain === 'a836-acris.nyc.gov')).toBe(true)

    const polishSearch = await req('/api/bookmarks?scope=brokerage&q=polish', agentA)
    expect(polishSearch.data.bookmarks.some((b: any) => b.domain === 'bazarynka.com')).toBe(true)

    // Collection + tag filter works accurately
    const rentals = await req('/api/bookmarks?scope=brokerage&collection=rentals-portals', agentA)
    expect(rentals.data.bookmarks.some((b: any) => b.domain === 'streeteasy.com')).toBe(true)
  })

  it('isolates personal bookmarks per user and enforces role guards on brokerage writes', async () => {
    // Salesperson cannot add directly to Brokerage Library
    const denied = await req('/api/bookmarks', agentA, 'POST', {
      scope: 'brokerage',
      url: 'https://example.com',
      title: 'Unauthorized',
    })
    expect(denied.status).toBe(403)

    // Agent A saves a personal bookmark
    const created = await req('/api/bookmarks', agentA, 'POST', {
      scope: 'personal',
      url: 'https://show.tours/12chipperdr',
      title: '12 Chipper Dr Virtual Tour',
      collection: 'ai-media-tools',
      tags: ['tour', 'listing'],
      pinnedToDashboard: true,
    })
    expect(created.status).toBe(201)
    const bmId = created.data.bookmark.id

    // Agent A sees it in personal + pinned; Agent B and Broker cannot see Agent A's personal bookmark
    expect((await req('/api/bookmarks?scope=personal', agentA)).data.total).toBe(1)
    expect((await req('/api/bookmarks/pinned', agentA)).data.bookmarks).toHaveLength(1)
    expect((await req('/api/bookmarks?scope=personal', agentB)).data.total).toBe(0)
    expect((await req('/api/bookmarks?scope=all&q=chipper', broker)).data.total).toBe(0)

    // Duplicate canonical URL in personal scope returns 409
    const dup = await req('/api/bookmarks', agentA, 'POST', {
      scope: 'personal',
      url: 'https://www.show.tours/12chipperdr/?utm_source=copy',
      title: 'Duplicate Tour',
    })
    expect(dup.status).toBe(409)

    // Agent B cannot edit or delete Agent A's personal bookmark
    expect((await req(`/api/bookmarks/${bmId}`, agentB, 'DELETE')).status).toBe(403)
  })

  it('bulk imports deduplicated URLs, supports bulk move/tag/copy-to-brokerage/pin, and feeds Cmd+K search', async () => {
    const imported = await req('/api/bookmarks/import', agentA, 'POST', {
      scope: 'personal',
      defaultTags: ['marketing-2026'],
      items: [
        { url: 'https://example-portal-1.com', title: 'Portal One' },
        { url: 'https://www.example-portal-1.com/?utm_source=test', title: 'Portal One Dup' },
        { url: 'https://example-portal-2.com', title: 'Portal Two' },
        { url: 'javascript:bad()', title: 'Bad' },
      ],
    })
    expect(imported.status).toBe(200)
    expect(imported.data).toEqual({ inserted: 2, skipped: 1, invalid: 1 })

    const list = (await req('/api/bookmarks?scope=personal', agentA)).data.bookmarks
    const ids = list.map((b: any) => b.id)

    // Bulk move + add tags + pin
    const moved = await req('/api/bookmarks/bulk', agentA, 'POST', {
      ids,
      action: 'move',
      collection: 'marketing-syndication',
    })
    expect(moved.data.affected).toBe(2)

    await req('/api/bookmarks/bulk', agentA, 'POST', {
      ids,
      action: 'add_tags',
      tags: ['queens', 'priority'],
    })
    await req('/api/bookmarks/bulk', agentA, 'POST', {
      ids: [ids[0]],
      action: 'pin',
    })

    const updated = (await req('/api/bookmarks?scope=personal&tag=queens', agentA)).data.bookmarks
    expect(updated).toHaveLength(2)
    expect(updated.every((b: any) => b.collection === 'marketing-syndication')).toBe(true)

    // Command palette search returns both personal and brokerage matches
    const palette = await searchBookmarksForPalette(store.db, agentA, 'portal one')
    expect(palette.some((p) => p.title === 'Portal One')).toBe(true)

    // Broker can copy personal bookmark to brokerage library
    const brokerPersonal = await req('/api/bookmarks', broker, 'POST', {
      scope: 'personal',
      url: 'https://unique-new-syndication-site.com',
      title: 'New Syndication Site',
    })
    const published = await req('/api/bookmarks/bulk', broker, 'POST', {
      ids: [brokerPersonal.data.bookmark.id],
      action: 'copy_to_brokerage',
    })
    expect(published.data.affected).toBe(1)
    expect(
      (await req('/api/bookmarks?scope=brokerage&q=unique-new-syndication-site', agentA)).data.total,
    ).toBe(1)

    // Bulk delete removes selected personal bookmarks cleanly
    const del = await req('/api/bookmarks/bulk', agentA, 'POST', {
      ids,
      action: 'delete',
    })
    expect(del.data.affected).toBe(2)
    expect((await req('/api/bookmarks?scope=personal', agentA)).data.total).toBe(0)
  })
})
