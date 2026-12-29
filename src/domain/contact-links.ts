// A device link is an intent to open an app. It is never evidence of delivery.
export const deviceChannels = { call: 'Call', sms: 'Text', email: 'Email' } as const
export type DeviceChannel = keyof typeof deviceChannels
type Target = {
  phone?: string | null
  email?: string | null
  restricted?: readonly string[]
  is_archived?: number
  is_active?: number
  deleted_at?: string | null
}

export function cleanSingleEmail(raw?: string | null): string {
  const address = raw?.trim() || ''
  // Allow exactly one recipient. Never accept headers or an embedded query from contact data.
  if (!/^[^\s@<>,;:?\\#\x00-\x1f\x7f]+@[^\s@<>,;:?\\#\x00-\x1f\x7f]+$/u.test(address)) return ''
  return address
}

export function cleanSinglePhone(raw?: string | null): string {
  // Remove display punctuation only. Do not join multiple numbers, dial control
  // codes, or append extension digits to a client's mobile number.
  const trimmed = raw?.trim() || ''
  if (!/^\+?[\d(). \u00a0\u202f\u2010-\u2014-]+$/u.test(trimmed)) return ''
  const number = trimmed.replace(/[^\d+]/g, '')
  if (!/^\+?\d{3,15}$/.test(number)) return ''
  return number
}

export function deviceLink(contact: Target, channel: DeviceChannel): string {
  if (
    contact.is_archived ||
    contact.is_active === 0 ||
    contact.deleted_at ||
    contact.restricted?.includes(channel)
  )
    return ''
  if (channel === 'email') {
    const address = cleanSingleEmail(contact.email)
    if (!address) return ''
    return 'mailto:' + encodeURIComponent(address).replace('%40', '@')
  }
  const number = cleanSinglePhone(contact.phone)
  if (!number) return ''
  return (channel === 'call' ? 'tel:' : 'sms:') + number
}
