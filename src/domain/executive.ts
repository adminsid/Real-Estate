export type ExecutivePillarId =
  | 'financial'
  | 'growth'
  | 'execution'
  | 'client_experience'
  | 'people'
  | 'bd_compliance'

export type ExecutiveKpiStatus = 'on_track' | 'at_risk' | 'off_track' | 'pending'

export interface ExecutiveKpiDefinition {
  key: string
  pillar: ExecutivePillarId
  label: string
  target: number
  unit: 'percent' | 'count' | 'score'
  direction: 'higher_is_better' | 'lower_is_better'
  cadence: 'quarterly' | 'annual'
  sourceKind: 'auto' | 'semi_auto' | 'manual'
  sourceLabel: string
  defaultOwner: string
  description: string
}

export const EXECUTIVE_PILLARS: Array<{ id: ExecutivePillarId; title: string; subtitle: string }> = [
  { id: 'financial', title: 'Financial Performance', subtitle: 'Revenue growth, net margin, and operating cost discipline' },
  { id: 'growth', title: 'Market Share & Growth', subtitle: 'Regional share expansion and quarterly client acquisition' },
  { id: 'execution', title: 'Deal Execution', subtitle: 'On-time closing velocity and pipeline delivery' },
  { id: 'client_experience', title: 'Client Experience', subtitle: 'Satisfaction and 1-business-day complaint SLA' },
  { id: 'people', title: 'People & Development', subtitle: 'Key team retention and NYCEAcademy / CE adoption' },
  { id: 'bd_compliance', title: 'Business Dev & Compliance', subtitle: 'Partnerships, campaigns, and quarterly NY 12-A audits' },
]

export const EXECUTIVE_KPI_DEFINITIONS: ExecutiveKpiDefinition[] = [
  {
    key: 'revenue_growth',
    pillar: 'financial',
    label: 'Annual Revenue Growth',
    target: 25,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'annual',
    sourceKind: 'manual',
    sourceLabel: 'Finance Actuals',
    defaultOwner: 'CFO / CEO',
    description: 'Year-over-year brokerage revenue growth from finance-approved P&L actuals.',
  },
  {
    key: 'net_profit_margin',
    pillar: 'financial',
    label: 'Net Profit Margin',
    target: 15,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'manual',
    sourceLabel: 'Finance Actuals',
    defaultOwner: 'CFO / Principal',
    description: 'Net profit divided by total brokerage revenue from closed monthly P&L.',
  },
  {
    key: 'operating_cost_reduction',
    pillar: 'financial',
    label: 'Operating Cost Reduction',
    target: 5,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'annual',
    sourceKind: 'manual',
    sourceLabel: 'Finance Actuals',
    defaultOwner: 'CEO / CFO',
    description: 'Year-over-year reduction in controllable operating expenses while maintaining quality.',
  },
  {
    key: 'market_share_growth',
    pillar: 'growth',
    label: 'Annual Market Share Growth',
    target: 25,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'annual',
    sourceKind: 'manual',
    sourceLabel: 'OneKey MLS Report',
    defaultOwner: 'CEO',
    description: 'Brokerage share growth within the agreed target MLS geography.',
  },
  {
    key: 'new_clients_quarterly',
    pillar: 'growth',
    label: 'New Clients Acquired',
    target: 90,
    unit: 'count',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'auto',
    sourceLabel: 'Auto: CRM',
    defaultOwner: 'CEO / Operations',
    description: 'New CRM clients acquired during the quarter (auto-counted from CRM; overridable if verified separately).',
  },
  {
    key: 'on_time_transactions',
    pillar: 'execution',
    label: 'On-Time Transaction Completion',
    target: 95,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'auto',
    sourceLabel: 'Auto: Deals',
    defaultOwner: 'TC / CEO',
    description: 'Percentage of closed transactions completed on or before their agreed target close date.',
  },
  {
    key: 'client_satisfaction',
    pillar: 'client_experience',
    label: 'Client Satisfaction Score',
    target: 99,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'manual',
    sourceLabel: 'Post-Close Surveys',
    defaultOwner: 'Operations / CEO',
    description: 'Client satisfaction rating across closed buyers, sellers, landlords, and tenants.',
  },
  {
    key: 'complaint_resolution_sla',
    pillar: 'client_experience',
    label: 'Complaints Resolved ≤1 Bus. Day',
    target: 100,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'semi_auto',
    sourceLabel: 'Auto: Complaint Log',
    defaultOwner: 'CEO / Broker',
    description: 'Percentage of logged client complaints resolved within one business day.',
  },
  {
    key: 'key_employee_retention',
    pillar: 'people',
    label: 'Key Team Retention Rate',
    target: 99,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'annual',
    sourceKind: 'auto',
    sourceLabel: 'Auto: HR Roster',
    defaultOwner: 'CEO / HR',
    description: 'Active non-offboarded retention across core brokerage personnel.',
  },
  {
    key: 'agent_training_completion',
    pillar: 'people',
    label: 'Annual Agent Training Completion',
    target: 50,
    unit: 'percent',
    direction: 'higher_is_better',
    cadence: 'annual',
    sourceKind: 'auto',
    sourceLabel: 'Auto: HR & NYCEAcademy',
    defaultOwner: 'CEO / Coaching',
    description: 'Percentage of active licensed agents & brokers with professional development logged this year.',
  },
  {
    key: 'strategic_partnerships',
    pillar: 'bd_compliance',
    label: 'Strategic Partnerships (Annual)',
    target: 12,
    unit: 'count',
    direction: 'higher_is_better',
    cadence: 'annual',
    sourceKind: 'auto',
    sourceLabel: 'Auto: Network',
    defaultOwner: 'CEO',
    description: 'Strategic lender, attorney, developer, and business partners added in the calendar year.',
  },
  {
    key: 'marketing_campaigns_quarterly',
    pillar: 'bd_compliance',
    label: 'Marketing Campaigns Launched',
    target: 1,
    unit: 'count',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'auto',
    sourceLabel: 'Auto: Marketing',
    defaultOwner: 'CEO / Marketing',
    description: 'Active/launched marketing campaigns per quarter in Campaign Studio.',
  },
  {
    key: 'quarterly_compliance_audit',
    pillar: 'bd_compliance',
    label: 'Quarterly Compliance Audit Score',
    target: 100,
    unit: 'score',
    direction: 'higher_is_better',
    cadence: 'quarterly',
    sourceKind: 'semi_auto',
    sourceLabel: 'Broker Audit Checklist',
    defaultOwner: 'Broker of Record',
    description: 'NY Article 12-A compliance audit across transaction files, licensing, advertising, and ledger.',
  },
]

export interface ExecutiveKpiItem {
  key: string
  pillar: ExecutivePillarId
  label: string
  target: number
  unit: 'percent' | 'count' | 'score'
  cadence: 'quarterly' | 'annual'
  sourceKind: 'auto' | 'semi_auto' | 'manual'
  sourceLabel: string
  autoValue: number | null
  manualValue: number | null
  effectiveValue: number | null
  autoDetail: string | null
  status: ExecutiveKpiStatus
  statusOverride: 'on_track' | 'at_risk' | 'off_track' | null
  ownerName: string
  sourceNote: string | null
  commentary: string | null
  updatedAt: string | null
}

export interface ExecutiveDecision {
  id: string
  tenant_id: string
  quarter_key: string
  title: string
  context: string | null
  owner_name: string
  due_date: string | null
  priority: 'high' | 'normal'
  status: 'needs_decision' | 'in_progress' | 'decided' | 'deferred'
  resolution_note: string | null
  decided_by: string | null
  decided_at: string | null
  created_at: string
  updated_at: string
}

export interface ExecutiveComplaint {
  id: string
  tenant_id: string
  quarter_key: string
  client_name: string
  subject: string
  owner_name: string
  opened_at: string
  resolved_at: string | null
  within_sla: number | null
  status: 'open' | 'resolved'
  resolution_summary: string | null
  created_at: string
}

export interface ExecutiveAudit {
  id?: string
  quarter_key: string
  files_score: number
  files_notes: string | null
  licensing_score: number
  licensing_notes: string | null
  advertising_score: number
  advertising_notes: string | null
  ledger_score: number
  ledger_notes: string | null
  total_score: number
  status: 'draft' | 'signed_off'
  signed_by_name: string | null
  signed_at: string | null
  updated_at: string | null
}

export interface ExecutiveSnapshot {
  id: string
  quarter_key: string
  snapshot_version: number
  executive_summary: string
  what_changed: string
  priorities_next_quarter: string
  kpi_definitions_json: string
  scorecard_json: string
  locked_by_name: string
  locked_at: string
}

export interface ExecutiveLiveContext {
  closedDealsCount: number
  closedVolume: number
  closedCommission: number
  onTimeCount: number
  measuredOnTimeCount: number
  hrDosDrift: number
  hrExpiredLicenses: number
  hrMissingSop: number
  openComplaintsCount: number
  breachedComplaintsCount: number
}

export interface ExecutiveScorecardResponse {
  quarterKey: string
  quarterRange: { start: string; end: string; year: number; quarter: number }
  kpis: ExecutiveKpiItem[]
  summary: {
    onTrack: number
    atRisk: number
    offTrack: number
    pending: number
    total: number
  }
  decisions: ExecutiveDecision[]
  complaints: ExecutiveComplaint[]
  audit: ExecutiveAudit
  snapshots: ExecutiveSnapshot[]
  liveContext: ExecutiveLiveContext
}

export function currentQuarterKey(date = new Date()): string {
  const year = date.getUTCFullYear()
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1
  return `${year}-Q${quarter}`
}

export function parseQuarterKey(raw?: string | null): {
  quarterKey: string
  year: number
  quarter: number
  start: string
  end: string
} {
  const match = (raw || '').trim().match(/^(\d{4})-Q([1-4])$/)
  const now = new Date()
  const year = match ? Number(match[1]) : now.getUTCFullYear()
  const quarter = match ? Number(match[2]) : Math.floor(now.getUTCMonth() / 3) + 1
  const startMonth = (quarter - 1) * 3
  const start = `${year}-${String(startMonth + 1).padStart(2, '0')}-01`
  const endDate = new Date(Date.UTC(year, startMonth + 3, 0))
  const end = endDate.toISOString().slice(0, 10)
  return { quarterKey: `${year}-Q${quarter}`, year, quarter, start, end }
}

export function recentQuarterOptions(count = 8, anchor = new Date()): string[] {
  let year = anchor.getUTCFullYear()
  let quarter = Math.floor(anchor.getUTCMonth() / 3) + 1
  const list: string[] = []
  for (let i = 0; i < count; i++) {
    list.push(`${year}-Q${quarter}`)
    quarter -= 1
    if (quarter === 0) {
      quarter = 4
      year -= 1
    }
  }
  return list
}

export function computeKpiStatus(
  actual: number | null,
  target: number,
  override?: 'on_track' | 'at_risk' | 'off_track' | null
): ExecutiveKpiStatus {
  if (override) return override
  if (actual === null || !Number.isFinite(actual)) return 'pending'
  if (target <= 0) return 'on_track'
  const ratio = actual / target
  if (ratio >= 0.98) return 'on_track'
  if (ratio >= 0.8) return 'at_risk'
  return 'off_track'
}

/** Count weekday business days between openedAt and resolvedAt (same-day = 0, next weekday = 1). */
export function businessDaysBetween(openedIso: string, resolvedIso: string): number {
  const start = new Date(`${openedIso.slice(0, 10)}T00:00:00Z`)
  const end = new Date(`${resolvedIso.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return 0
  let days = 0
  const cursor = new Date(start)
  while (cursor < end) {
    cursor.setUTCDate(cursor.getUTCDate() + 1)
    const dow = cursor.getUTCDay()
    if (dow !== 0 && dow !== 6) days += 1
    if (days > 365) break
  }
  return days
}

export function formatKpiValue(value: number | null, unit: 'percent' | 'count' | 'score'): string {
  if (value === null || !Number.isFinite(value)) return '—'
  if (unit === 'percent') return `${Math.round(value * 10) / 10}%`
  if (unit === 'score') return `${Math.round(value)}/100`
  return String(Math.round(value))
}
