export const MAX_LEGAL_NAME_LENGTH = 200

interface ContactNames {
  first_name?: string | null
  last_name?: string | null
  legal_name?: string | null
}

export function parseLegalName(value: unknown): string | null | undefined {
  if (value == null) return null
  if (typeof value !== 'string') return undefined
  const name = value.trim()
  return name.length <= MAX_LEGAL_NAME_LENGTH ? name || null : undefined
}

export function contactName(contact: ContactNames): string {
  return [contact.first_name, contact.last_name === '-' ? '' : contact.last_name]
    .filter(Boolean).join(' ').trim()
}

export function outlineContactName(contact: ContactNames): string {
  return contact.legal_name?.trim() || contactName(contact)
}
