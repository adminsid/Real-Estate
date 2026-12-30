// Resolve an entered New York wall time independently of the browser's time zone.
export function newYorkInstant(value: string): string {
  const candidate = Date.parse(`${value}:00Z`)
  if (!Number.isFinite(candidate)) throw new Error('Enter a valid date and time.')
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const matches = [4, 5]
    .map((offset) => new Date(candidate + offset * 3600000))
    .filter((date) => formatter.format(date).replace(' ', 'T') === value)
  if (matches.length !== 1)
    throw new Error(
      matches.length
        ? 'This time occurs twice when daylight saving ends. Please choose a time outside the repeated hour.'
        : 'This time does not exist when daylight saving starts. Please choose another time.'
    )
  return matches[0].toISOString()
}
export function wallTime(value: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(value))
    .replace(' ', 'T')
}

export const formatShowingTime = (value: string) =>
  new Date(value).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
