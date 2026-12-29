export interface NetworkOutlineContact {
  id: string
  name: string
  company?: string | null
  address?: string | null
  poi?: string | null
  email?: string | null
  phone?: string | null
  telephone?: string | null
  fax?: string | null
  type?: string | null
}

export function matchingNetworkContacts(contacts: NetworkOutlineContact[], query: string) {
  const normalized = query.trim().toLowerCase()
  if (normalized.length < 2) return []
  const terms = normalized.split(/\s+/)
  const digits = normalized.replace(/\D/g, '')
  return contacts.filter(contact => {
    const searchable = [contact.name, contact.company, contact.email, contact.phone, contact.telephone].filter(Boolean).join(' ').toLowerCase()
    return terms.every(term => searchable.includes(term)) ||
      (digits.length >= 2 && /^[\d\s()+.-]+$/.test(normalized) &&
        [contact.phone, contact.telephone].some(phone => phone?.replace(/\D/g, '').includes(digits)))
  }).slice(0, 8)
}

export function networkAttorneyFields(side: 'buyer' | 'seller', contact: NetworkOutlineContact) {
  const prefix = `${side}Attorney`
  return {
    [`${prefix}NetworkId`]: contact.id,
    [`${prefix}Name`]: contact.name,
    [`${prefix}Firm`]: contact.company || '',
    [`${prefix}Address`]: contact.address || contact.poi || '',
    [`${prefix}Email`]: contact.email || '',
    [`${prefix}Phone`]: contact.phone || contact.telephone || '',
    [`${prefix}Fax`]: contact.fax || '',
  }
}
