import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BulkActions } from './BulkActions'
import { runBulk, csvRows } from './bulk'
import type { Card, Transport } from './model'

describe('address book toolbar', () => {
  function render(view = 'all', role = 'broker', deletes = true, crm = false) {
    return renderToStaticMarkup(
      createElement(BulkActions, {
        api: vi.fn() as Transport,
        actor: { name: 'Test', role, write: true, delete: deletes, export: role === 'broker' },
        book: 'business',
        view,
        agents: [],
        cards: [{ id: 'a', crm_id: crm ? 'a' : '', blocked: '[]' } as Card],
        checked: ['a'],
        matches: null,
        loading: false,
        select: vi.fn(),
        setMatches: vi.fn(),
        selectable: true,
        canPrint: role === 'broker',
        canDelete: deletes,
        oversight: role === 'broker',
        more: true,
        query: {},
        done: vi.fn(),
      }),
    )
  }
  it('offers selection and management actions based on role and view', () => {
    const normal = render()
    for (const text of [
      '1 selected',
      'Select all matches',
      'Edit',
      'Add labels',
      'Remove labels',
      'Start CRM',
      'Archive',
      'Delete',
      'Create mailing list',
      'Mailing labels',
      'Export CSV',
      'Reassign',
    ])
      expect(normal).toContain(text)
    const limited = render('all', 'salesperson', false)
    for (const text of ['Delete', 'Reassign', 'Export CSV', 'Mailing labels'])
      expect(limited).not.toContain(text)
    expect(render('archived')).toContain('Restore')
    expect(render('trash')).toContain('Recover')
    expect(render('trash')).toContain('Delete permanently')
    expect(render('trash', 'broker', true, true)).not.toContain('Delete permanently')
  })
  it('quotes CSV data and guards against spreadsheet formulas', () => {
    const text = csvRows([
      {
        name: '=2+2',
        organization: ' "Team", Inc',
        phone: '+12125550123',
        address: 'A\nB',
        email: '  @value',
      },
    ])
    expect(text).toContain('"\'=2+2"')
    expect(text).toContain('" ""Team"", Inc"')
    expect(text).toContain('"\'  @value"')
    expect(text).toContain('"A\nB"')
  })
  it('uses only the frozen scope and deduplicates postal labels across batches', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce({
        processed: 40,
        cursor: 'next',
        rows: [{ name: 'A', address: ' 1 Road' }],
      })
      .mockResolvedValueOnce({
        processed: 2,
        rows: [
          { name: 'B', address: '1 road' },
          { name: 'C', address: '2 Road' },
        ],
      })
    const progress = vi.fn()
    const result = await runBulk(
      call as Transport,
      'business',
      'print',
      42,
      { token: 'key' },
      progress,
      () => false,
    )
    expect(result.labels).toHaveLength(2)
    expect(call.mock.calls[1][1]).toMatchObject({ cursor: 'next', token: 'key' })
    expect(progress.mock.calls).toEqual([[40], [42]])
  })
  it('stops on cancellation and refuses incomplete results', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce({ processed: 40, cursor: 'next' })
      .mockResolvedValueOnce({ processed: 40 })
    await expect(
      runBulk(call as Transport, 'prospect', 'archive', 90, { token: 'key' }, vi.fn(), () => true),
    ).rejects.toThrow(/Stopped/)
    expect(call).toHaveBeenCalledTimes(1)
    await expect(
      runBulk(call as Transport, 'prospect', 'archive', 90, { token: 'key' }, vi.fn(), () => false),
    ).rejects.toThrow(/changed/)
  })
  it('displays total filtered counts and aggregates bulk promote counts across batches', async () => {
    const html = renderToStaticMarkup(
      createElement(BulkActions, {
        api: vi.fn() as Transport,
        actor: { name: 'Test', role: 'broker', write: true, delete: true, export: true },
        book: 'business',
        view: 'all',
        agents: [],
        cards: [{ id: 'a', crm_id: '', blocked: '[]' } as Card],
        checked: [],
        matches: null,
        loading: false,
        select: vi.fn(),
        setMatches: vi.fn(),
        selectable: true,
        canPrint: true,
        canDelete: true,
        oversight: true,
        more: true,
        total: 125,
        pageIndex: 0,
        query: {},
        done: vi.fn(),
      }),
    )
    expect(html).toContain('Showing 1–1 of 125 contacts')

    const call = vi
      .fn()
      .mockResolvedValueOnce({ processed: 40, cursor: 'c2', promoted: 35, skipped: 5 })
      .mockResolvedValueOnce({ processed: 5, promoted: 3, skipped: 2 })
    const result = await runBulk(
      call as Transport,
      'prospect',
      'promote',
      45,
      { token: 'tok', kind: 'buyer', stage: 'lead' },
      vi.fn(),
      () => false,
    )
    expect(result.promoted).toBe(38)
    expect(result.skipped).toBe(7)
  })
})
