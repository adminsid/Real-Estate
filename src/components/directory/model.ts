import { deviceChannels, deviceLink } from '../../domain/contact-links'
export const books = { business: 'Brokerage', private: 'Personal', prospect: 'Prospecting' }
export type Book = keyof typeof books
export type Agent = { id: string; name: string; is_active: number }
export type Card = {
  id: string
  book: Book
  revision: number
  name: string
  agent: string
  assigned_to: string
  creator: string
  agent_active: number
  email: string
  phone: string
  address: string
  organization: string
  household: string
  properties: string
  extra: string
  blocked: string
  tags: string
  favorite: number
  stage: string
  kind: string
  crm_id: string
  source: string
  deleted_at?: string | null
  merged_into?: string | null
  merge_history?: number
  archived: number
  agency_disclosure?: string
  discrimination_disclosure?: string
  next_action: string
  follow_up: string
}
export type HistoryItem = { actor: string; detail: string; action: string; created_at: string }
export type Transport = <T>(path: string, body?: object) => Promise<T>
export type Page = { cards: Card[]; more: boolean; total?: number }
export type BookCounts = { business: number; prospect: number; private: number; total: number }
export type Actor = {
  role: string
  name: string
  write: boolean
  export: boolean
  delete?: boolean
}
export const channels = { ...deviceChannels, mail: 'Mail' }
export function strings(json: string | null | undefined): string[] {
  try {
    const list: unknown = JSON.parse(json || '[]')
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}
export function destination(c: Card, key: keyof typeof channels) {
  const restricted = strings(c.blocked)
  if (key === 'mail')
    return c.deleted_at || c.archived || restricted.includes(key) ? '' : c.address || ''
  return deviceLink(
    {
      phone: c.phone,
      email: c.email,
      is_archived: c.archived,
      deleted_at: c.deleted_at,
      restricted,
    },
    key,
  )
}
export const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Could not complete this action'
export function endpoint(book: Book, route = '', params: Record<string, string> = {}) {
  return '/api/contacts/directory' + route + '?' + new URLSearchParams({ book, ...params })
}
