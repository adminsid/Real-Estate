import { afterEach, describe, expect, it, vi } from 'vitest'
import { isOpenDashboardDeal, isUpcomingClosing } from '../upcoming-closings'

afterEach(() => vi.useRealTimers())

describe('dashboard upcoming closings', () => {
  it('includes the current contract, board-package and closing-prep stages in the open snapshot', () => {
    const statuses = ['lead', 'offer_received', 'contract_out', 'under_contract', 'board_package', 'closing_prep', 'closed', 'fallen_through']
    expect(statuses.filter(status => isOpenDashboardDeal({ status })))
      .toEqual(['lead', 'offer_received', 'contract_out', 'under_contract', 'board_package', 'closing_prep'])
  })
  it('includes today and day 14, excluding past dates and day 15', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 26, 12))
    const dates = ['2026-10-25', '2026-10-26', '2026-11-09', '2026-11-10']
    expect(dates.filter(target_close_date => isUpcomingClosing({ status: 'under_contract', target_close_date })))
      .toEqual(['2026-10-26', '2026-11-09'])
  })

  it('excludes finished deals and accepts each current open transaction stage', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 26, 12))
    const statuses = ['contract_out', 'board_package', 'closing_prep', 'closed', 'fallen_through', 'cancelled', 'archived', 'paused']
    expect(statuses.filter(status => isUpcomingClosing({ status, target_close_date: '2026-10-27' })))
      .toEqual(['contract_out', 'board_package', 'closing_prep'])
  })

  it('rejects missing or impossible dates', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 1, 28, 12))
    for (const date of [undefined, null, '', 'invalid', '2026-02-30']) {
      expect(isUpcomingClosing({ status: 'under_contract', target_close_date: date })).toBe(false)
    }
  })
})
