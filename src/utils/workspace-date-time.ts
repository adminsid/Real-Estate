export const WORKSPACE_DATE_FORMATS = ['MM/DD/YYYY', 'MM-DD-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'MMM D, YYYY'] as const
export const WORKSPACE_TIME_FORMATS = ['12-hour', '24-hour'] as const

export type WorkspaceDateFormat = typeof WORKSPACE_DATE_FORMATS[number]
export type WorkspaceTimeFormat = typeof WORKSPACE_TIME_FORMATS[number]

export function isWorkspaceDateFormat(value: unknown): value is WorkspaceDateFormat {
  return WORKSPACE_DATE_FORMATS.some(format => format === value)
}

export function isWorkspaceTimeFormat(value: unknown): value is WorkspaceTimeFormat {
  return WORKSPACE_TIME_FORMATS.some(format => format === value)
}

type DateValue = Date | string | number | null | undefined

function parseDisplayDate(value: DateValue): Date | undefined {
  if (value == null || value === '') return
  const input = typeof value === 'string'
    ? /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value + 'T00:00:00'
      : value.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/, '$1T$2Z')
    : value
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isFinite(date.getTime())) return date
}

export function workspaceDateTime(
  dateFormat: WorkspaceDateFormat = 'MM/DD/YYYY',
  timeFormat: WorkspaceTimeFormat = '12-hour',
) {
  function formatDate(value: DateValue, timeZone?: string): string {
    const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    const date = parseDisplayDate(value)
    if (!date) return typeof value === 'string' ? value : ''

    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: dateOnly ? undefined : timeZone,
      year: 'numeric',
      month: dateFormat === 'MMM D, YYYY' ? 'short' : '2-digit',
      day: dateFormat === 'MMM D, YYYY' ? 'numeric' : '2-digit',
    })
    if (dateFormat === 'MMM D, YYYY') return formatter.format(date)
    const parts = formatter.formatToParts(date)
    const year = parts.find(part => part.type === 'year')?.value
    const month = parts.find(part => part.type === 'month')?.value
    const day = parts.find(part => part.type === 'day')?.value
    if (dateFormat === 'YYYY-MM-DD') return `${year}-${month}-${day}`
    if (dateFormat === 'MM-DD-YYYY') return `${month}-${day}-${year}`
    if (dateFormat === 'DD/MM/YYYY') return `${day}/${month}/${year}`
    return `${month}/${day}/${year}`
  }

  function formatTime(value: DateValue, timeZone?: string): string {
    const date = parseDisplayDate(value)
    if (!date) return typeof value === 'string' ? value : ''
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: timeFormat === '24-hour' ? '2-digit' : 'numeric',
      minute: '2-digit',
      hourCycle: timeFormat === '24-hour' ? 'h23' : 'h12',
    }).format(date)
  }

  function formatDateTime(value: DateValue, timeZone?: string): string {
    if (!parseDisplayDate(value)) return typeof value === 'string' ? value : ''
    return `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`
  }

  return { formatDate, formatTime, formatDateTime }
}
