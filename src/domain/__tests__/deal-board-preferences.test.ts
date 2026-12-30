import { describe, expect, it } from 'vitest'
import {
  boardPreferencesStorageKey,
  DEFAULT_DEAL_BOARD_PREFERENCES,
  formatCompactVolume,
  isBoardCustomized,
  loadBoardPreferences,
  normalizeBoardPreferences,
  saveBoardPreferences,
  sortBoardDeals,
} from '../deal-board-preferences'

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    raw: map,
  }
}

describe('deal board preferences', () => {
  it('saves and reloads per-user customization preferences cleanly', () => {
    const storage = memoryStorage()
    const custom = {
      ...DEFAULT_DEAL_BOARD_PREFERENCES,
      hiddenStages: ['lead'],
      collapsedStages: ['board_package'],
      density: 'compact' as const,
      sortBy: 'price_desc' as const,
      showColumnVolume: false,
      cardFields: {
        ...DEFAULT_DEAL_BOARD_PREFERENCES.cardFields,
        commission: false,
      },
    }

    saveBoardPreferences(storage, 'agent-42', custom)

    expect(boardPreferencesStorageKey('agent-42')).toBe('deal_board_preferences:agent-42')
    expect(loadBoardPreferences(storage, 'agent-42')).toEqual(custom)
    expect(loadBoardPreferences(storage, 'other-agent')).toEqual(DEFAULT_DEAL_BOARD_PREFERENCES)
    expect(isBoardCustomized(custom)).toBe(true)
    expect(isBoardCustomized(DEFAULT_DEAL_BOARD_PREFERENCES)).toBe(false)
  })

  it('recovers gracefully from malformed or partial saved JSON', () => {
    const storage = memoryStorage()
    storage.setItem(boardPreferencesStorageKey('user-1'), '{not valid json')
    expect(loadBoardPreferences(storage, 'user-1')).toEqual(DEFAULT_DEAL_BOARD_PREFERENCES)

    const partial = normalizeBoardPreferences({
      density: 'invalid',
      sortBy: 'name_asc',
      hiddenStages: ['lead', 'lead', 123, ''],
      cardFields: { thumbnail: false },
    })
    expect(partial.density).toBe('comfortable')
    expect(partial.sortBy).toBe('name_asc')
    expect(partial.hiddenStages).toEqual(['lead'])
    expect(partial.cardFields.thumbnail).toBe(false)
    expect(partial.cardFields.price).toBe(true)
  })

  it('sorts column deals accurately and keeps missing values at the end', () => {
    const deals = [
      { id: '1', name: 'Oak Street', price: 500000, target_close_date: '2026-06-15' },
      { id: '2', name: 'Alpine Ave', price: null, target_close_date: null },
      { id: '3', name: 'Maple Blvd', price: 1200000, target_close_date: '2026-05-01' },
    ]

    expect(sortBoardDeals(deals, 'default').map((d) => d.id)).toEqual(['1', '2', '3'])
    expect(sortBoardDeals(deals, 'name_asc').map((d) => d.id)).toEqual(['2', '3', '1'])
    expect(sortBoardDeals(deals, 'price_desc').map((d) => d.id)).toEqual(['3', '1', '2'])
    expect(sortBoardDeals(deals, 'price_asc').map((d) => d.id)).toEqual(['1', '3', '2'])
    expect(sortBoardDeals(deals, 'target_close_asc').map((d) => d.id)).toEqual(['3', '1', '2'])
  })

  it('formats compact column volume totals clearly', () => {
    expect(formatCompactVolume(0)).toBe('$0')
    expect(formatCompactVolume(950)).toBe('$950')
    expect(formatCompactVolume(425000)).toBe('$425K')
    expect(formatCompactVolume(1250000)).toBe('$1.25M')
    expect(formatCompactVolume(12400000)).toBe('$12.4M')
  })
})
