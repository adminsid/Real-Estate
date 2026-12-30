import { describe, expect, it } from 'vitest'
import { workspaceDateTime } from '../workspace-date-time'

describe('workspace date and time formats', () => {
  it.each([
    ['MM/DD/YYYY', '11/20/2026'],
    ['MM-DD-YYYY', '11-20-2026'],
    ['DD/MM/YYYY', '20/11/2026'],
    ['YYYY-MM-DD', '2026-11-20'],
    ['MMM D, YYYY', 'Nov 20, 2026'],
  ] as const)('formats date-only records as %s without converting the calendar day', (format, expected) => {
    expect(workspaceDateTime(format).formatDate('2026-11-20', 'Pacific/Honolulu')).toBe(expected)
  })

  it('formats the same timestamp in 12-hour and 24-hour time', () => {
    const timestamp = '2026-11-21T00:05:00Z'
    const timeZone = 'America/New_York'
    expect(workspaceDateTime('DD/MM/YYYY').formatDateTime(timestamp, timeZone)).toBe('20/11/2026, 7:05 PM')
    expect(workspaceDateTime('DD/MM/YYYY', '24-hour').formatDateTime(timestamp, timeZone)).toBe('20/11/2026, 19:05')
    expect(workspaceDateTime(undefined, '24-hour').formatTime(timestamp, 'UTC')).toBe('00:05')
  })

  it('preserves an existing free-text date and an empty field', () => {
    expect(workspaceDateTime().formatDate('At contract signing')).toBe('At contract signing')
    expect(workspaceDateTime().formatDate(undefined)).toBe('')
  })
})
