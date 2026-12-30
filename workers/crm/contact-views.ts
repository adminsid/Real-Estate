// Origin and transaction participation are independent of relationship lifecycle.
// Keep these predicates shared by the list, counts, and exports.
export const HAS_DEAL = `EXISTS (SELECT 1 FROM transaction_parties vp
  JOIN transactions vt ON vt.id = vp.transaction_id AND vt.tenant_id = vp.tenant_id
  WHERE vp.contact_id = contacts.id AND vp.tenant_id = contacts.tenant_id AND vt.is_active = 1)`
export const DEAL_CONTACT = `(COALESCE(source, '') = 'deal_outline' OR ${HAS_DEAL})`

export function contactViewFilter(view: string): string {
  switch (view) {
    case 'leads': return `(lifecycle_stage = 'lead' OR (lifecycle_stage IS NULL AND status = 'prospect')) AND NOT ${DEAL_CONTACT}`
    case 'inquiries': return `lifecycle_stage = 'inquiry' AND NOT ${DEAL_CONTACT}`
    case 'deal_contacts': return DEAL_CONTACT
    case 'active_clients': return `(lifecycle_stage = 'active_client' OR (lifecycle_stage IS NULL AND status = 'active' AND COALESCE(source, '') <> 'deal_outline'))`
    case 'sphere': return `(lifecycle_stage = 'past_client' OR (lifecycle_stage IS NULL AND status IN ('closed', 'past_client')))`
    default: return '1 = 1'
  }
}

export function contactActionFilter(action: string, date: string): { sql: string; args: string[] } {
  switch (action) {
    case 'uncontacted': return { sql: "NOT EXISTS (SELECT 1 FROM contact_activities ca WHERE ca.contact_id = contacts.id AND ca.tenant_id = contacts.tenant_id AND ca.type IN ('call','email','sms','meeting'))", args: [] }
    case 'new_inquiries': return { sql: "COALESCE(qualification_status, 'unqualified') = 'unqualified'", args: [] }
    case 'qualified': return { sql: "qualification_status = 'qualified'", args: [] }
    case 'no_next_action': return { sql: "(next_follow_up_date IS NULL OR next_follow_up_date = '' OR next_action IS NULL OR trim(next_action) = '')", args: [] }
    case 'overdue': return { sql: 'date(next_follow_up_date) < date(?)', args: [date] }
    case 'today': return { sql: 'date(next_follow_up_date) = date(?)', args: [date] }
    case 'due': return { sql: 'date(next_follow_up_date) <= date(?)', args: [date] }
    default: return { sql: '1 = 1', args: [] }
  }
}

export function contactDate(value: string | null): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    ? value : new Date().toISOString().slice(0, 10)
}
