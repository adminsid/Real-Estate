export interface CRMTag {
  id: string
  name: string
  is_archived: number
  contact_count: number
}
export interface CRMTagPage {
  tags: CRMTag[]
  hasMore: boolean
}
export interface CRMSavedView {
  id: string
  name: string
  filters: Record<string, string>
}
export const CRM_VIEW_KEYS = [
  'area',
  'view',
  'q',
  'action',
  'type',
  'budget_bracket',
  'assigned_to',
  'archived',
  'tags',
  'tag_mode',
  'show_tags',
] as const
export function crmViewFilters(params: URLSearchParams) {
  const filters: Record<string, string> = {
    area: params.get('area') || 'contacts',
  }
  if (filters.area === 'contacts') filters.view = params.get('view') || 'leads'
  for (const key of CRM_VIEW_KEYS) if (params.get(key)) filters[key] = params.get(key)!
  return filters
}
export const sameTagName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
