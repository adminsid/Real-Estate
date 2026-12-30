export type DealBoardDensity = 'comfortable' | 'compact'

export type DealBoardSort =
  | 'default'
  | 'target_close_asc'
  | 'price_desc'
  | 'price_asc'
  | 'name_asc'

export interface DealCardFields {
  thumbnail: boolean
  price: boolean
  commission: boolean
  linkedListing: boolean
  health: boolean
  targetClose: boolean
}

export interface DealBoardPreferences {
  hiddenStages: string[]
  collapsedStages: string[]
  cardFields: DealCardFields
  density: DealBoardDensity
  sortBy: DealBoardSort
  showColumnVolume: boolean
}

export const DEFAULT_DEAL_CARD_FIELDS: DealCardFields = {
  thumbnail: true,
  price: true,
  commission: true,
  linkedListing: true,
  health: true,
  targetClose: true,
}

export const DEFAULT_DEAL_BOARD_PREFERENCES: DealBoardPreferences = {
  hiddenStages: [],
  collapsedStages: [],
  cardFields: { ...DEFAULT_DEAL_CARD_FIELDS },
  density: 'comfortable',
  sortBy: 'default',
  showColumnVolume: true,
}

const VALID_DENSITIES: ReadonlySet<DealBoardDensity> = new Set(['comfortable', 'compact'])
const VALID_SORTS: ReadonlySet<DealBoardSort> = new Set([
  'default',
  'target_close_asc',
  'price_desc',
  'price_asc',
  'name_asc',
])

export function boardPreferencesStorageKey(userId?: string | null): string {
  const safeUser = typeof userId === 'string' && userId.trim() ? userId.trim() : 'default'
  return `deal_board_preferences:${safeUser}`
}

function uniqueStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return Array.from(new Set(value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)))
}

export function normalizeBoardPreferences(raw: unknown): DealBoardPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_DEAL_BOARD_PREFERENCES,
      cardFields: { ...DEFAULT_DEAL_CARD_FIELDS },
    }
  }
  const data = raw as Record<string, unknown>
  const rawFields =
    data.cardFields && typeof data.cardFields === 'object' && !Array.isArray(data.cardFields)
      ? (data.cardFields as Record<string, unknown>)
      : {}

  const cardFields: DealCardFields = {
    thumbnail: typeof rawFields.thumbnail === 'boolean' ? rawFields.thumbnail : DEFAULT_DEAL_CARD_FIELDS.thumbnail,
    price: typeof rawFields.price === 'boolean' ? rawFields.price : DEFAULT_DEAL_CARD_FIELDS.price,
    commission: typeof rawFields.commission === 'boolean' ? rawFields.commission : DEFAULT_DEAL_CARD_FIELDS.commission,
    linkedListing: typeof rawFields.linkedListing === 'boolean' ? rawFields.linkedListing : DEFAULT_DEAL_CARD_FIELDS.linkedListing,
    health: typeof rawFields.health === 'boolean' ? rawFields.health : DEFAULT_DEAL_CARD_FIELDS.health,
    targetClose: typeof rawFields.targetClose === 'boolean' ? rawFields.targetClose : DEFAULT_DEAL_CARD_FIELDS.targetClose,
  }

  const density = VALID_DENSITIES.has(data.density as DealBoardDensity)
    ? (data.density as DealBoardDensity)
    : DEFAULT_DEAL_BOARD_PREFERENCES.density

  const sortBy = VALID_SORTS.has(data.sortBy as DealBoardSort)
    ? (data.sortBy as DealBoardSort)
    : DEFAULT_DEAL_BOARD_PREFERENCES.sortBy

  return {
    hiddenStages: uniqueStringArray(data.hiddenStages),
    collapsedStages: uniqueStringArray(data.collapsedStages),
    cardFields,
    density,
    sortBy,
    showColumnVolume:
      typeof data.showColumnVolume === 'boolean'
        ? data.showColumnVolume
        : DEFAULT_DEAL_BOARD_PREFERENCES.showColumnVolume,
  }
}

export function loadBoardPreferences(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId?: string | null,
): DealBoardPreferences {
  if (!storage) return normalizeBoardPreferences(null)
  try {
    const raw = storage.getItem(boardPreferencesStorageKey(userId))
    if (!raw) return normalizeBoardPreferences(null)
    return normalizeBoardPreferences(JSON.parse(raw))
  } catch {
    return normalizeBoardPreferences(null)
  }
}

export function saveBoardPreferences(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  prefs: DealBoardPreferences,
): void {
  if (!storage) return
  try {
    storage.setItem(boardPreferencesStorageKey(userId), JSON.stringify(normalizeBoardPreferences(prefs)))
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export function isBoardCustomized(prefs: DealBoardPreferences): boolean {
  if (prefs.hiddenStages.length > 0) return true
  if (prefs.collapsedStages.length > 0) return true
  if (prefs.density !== DEFAULT_DEAL_BOARD_PREFERENCES.density) return true
  if (prefs.sortBy !== DEFAULT_DEAL_BOARD_PREFERENCES.sortBy) return true
  if (prefs.showColumnVolume !== DEFAULT_DEAL_BOARD_PREFERENCES.showColumnVolume) return true
  return (Object.keys(DEFAULT_DEAL_CARD_FIELDS) as Array<keyof DealCardFields>).some(
    (key) => prefs.cardFields[key] !== DEFAULT_DEAL_CARD_FIELDS[key],
  )
}

export function sortBoardDeals<T extends { name: string; price: number | null; target_close_date: string | null }>(
  deals: T[],
  sortBy: DealBoardSort,
): T[] {
  if (sortBy === 'default') return deals
  return [...deals].sort((a, b) => {
    switch (sortBy) {
      case 'name_asc':
        return a.name.localeCompare(b.name)
      case 'price_desc':
      case 'price_asc': {
        const aValid = typeof a.price === 'number' && !Number.isNaN(a.price)
        const bValid = typeof b.price === 'number' && !Number.isNaN(b.price)
        if (!aValid && !bValid) return 0
        if (!aValid) return 1
        if (!bValid) return -1
        return sortBy === 'price_desc' ? (b.price as number) - (a.price as number) : (a.price as number) - (b.price as number)
      }
      case 'target_close_asc': {
        const aTime = a.target_close_date ? new Date(a.target_close_date).getTime() : NaN
        const bTime = b.target_close_date ? new Date(b.target_close_date).getTime() : NaN
        const aValid = !Number.isNaN(aTime)
        const bValid = !Number.isNaN(bTime)
        if (!aValid && !bValid) return 0
        if (!aValid) return 1
        if (!bValid) return -1
        return aTime - bTime
      }
      default:
        return 0
    }
  })
}

export function formatCompactVolume(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0'
  if (amount >= 1_000_000) {
    const millions = amount / 1_000_000
    return `$${millions >= 10 ? millions.toFixed(1).replace(/\.0$/, '') : millions.toFixed(2).replace(/\.?0+$/, '')}M`
  }
  if (amount >= 1_000) {
    return `$${Math.round(amount / 1_000)}K`
  }
  return `$${Math.round(amount).toLocaleString()}`
}
