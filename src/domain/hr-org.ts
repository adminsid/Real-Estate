export const CURRENT_SOP_REVISION = '2.0'

export const WORKER_CLASSIFICATIONS = [
  { id: '1099_contractor', label: '1099 Independent Contractor' },
  { id: 'w2_employee', label: 'W-2 Employee' },
  { id: 'va_contractor', label: 'Remote VA / Contractor' },
  { id: 'volunteer', label: 'Volunteer' },
] as const
export type WorkerClassification = (typeof WORKER_CLASSIFICATIONS)[number]['id']

export const CAREER_TIERS = [
  { id: 'new_licensee', label: 'New Licensee (65/35)' },
  { id: 'team_leader', label: 'Team Leader (70/30)' },
  { id: 'expert_agent', label: 'Expert Agent (75/25 cap)' },
  { id: 'pro', label: 'Pro (Flat Fee)' },
  { id: 'elite', label: 'Elite (Subscription)' },
  { id: 'staff', label: 'Brokerage Staff' },
] as const
export type CareerTier = (typeof CAREER_TIERS)[number]['id']

export const DOS_STATUSES = [
  'verified',
  'expiring_soon',
  'expired',
  'missing_from_dos',
  'license_mismatch',
  'untracked',
] as const
export type DosStatus = (typeof DOS_STATUSES)[number]

export const ROLE_KB_SLUGS = [
  { slug: 'people/roles/ceo', label: 'Chief Executive Officer (CEO)' },
  { slug: 'people/roles/broker-of-record', label: 'Principal Broker / Broker of Record' },
  { slug: 'people/roles/cfo-admin-director', label: 'CFO / Administrative Director' },
  { slug: 'people/roles/office-admin', label: 'Office Admin / Remote VA' },
  { slug: 'people/roles/transaction-coordinator', label: 'Transaction Coordinator (TC)' },
  { slug: 'people/roles/licensed-agent', label: 'Licensed Real Estate Agent' },
] as const

export const TRAINING_SOURCES = [
  { id: 'nyceacademy', label: 'NYCEAcademy.com' },
  { id: 'ny_dos_ce', label: 'NY DOS Continuing Education' },
  { id: 'brokerage_workshop', label: 'Brokerage Workshop' },
  { id: 'other', label: 'Other Professional Development' },
] as const
export type TrainingSource = (typeof TRAINING_SOURCES)[number]['id']

export const COACHING_PROGRAMS = [
  { id: 'mentorship_30_60_90', label: '30-60-90 Day Mentorship' },
  { id: 'quarterly_goal', label: 'Quarterly Goal Check-In' },
  { id: 'tier_review', label: 'Career Tier Upgrade Review' },
  { id: 'one_on_one', label: '1-on-1 Coaching' },
] as const
export type CoachingProgram = (typeof COACHING_PROGRAMS)[number]['id']

export const RECRUITING_STAGES = [
  { id: 'prospect', label: 'Prospect' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'interview', label: 'Interview' },
  { id: 'offer', label: 'Offer' },
  { id: 'invited', label: 'Invited' },
  { id: 'joined', label: 'Joined' },
  { id: 'archived', label: 'Archived' },
] as const
export type RecruitingStage = (typeof RECRUITING_STAGES)[number]['id']

export const RECRUITING_SOURCES = [
  { id: 'ny_dos', label: 'NY DOS Registry' },
  { id: 'nyceacademy', label: 'NYCEAcademy.com' },
  { id: 'co_broke', label: 'Co-Broke Agent' },
  { id: 'referral', label: 'Agent Referral' },
  { id: 'inbound', label: 'Inbound Application' },
  { id: 'other', label: 'Other' },
] as const
export type RecruitingSource = (typeof RECRUITING_SOURCES)[number]['id']

export interface HROffice {
  id: string
  tenant_id: string
  name: string
  code: string | null
  dos_license_number: string | null
  address_line1: string | null
  city: string | null
  state: string
  zip: string | null
  county: string | null
  manager_user_id: string | null
  manager_name?: string | null
  is_primary: number
  is_active: number
  member_count?: number
  team_count?: number
  created_at: string
  updated_at: string
}

export interface HRTeam {
  id: string
  tenant_id: string
  office_id: string | null
  office_name?: string | null
  name: string
  slug: string
  team_leader_id: string | null
  team_leader_name?: string | null
  default_career_tier: string | null
  status: 'active' | 'archived'
  member_count?: number
  created_at: string
  updated_at: string
}

export interface HRMemberProfile {
  tenant_id: string
  user_id: string
  office_id: string | null
  office_name?: string | null
  primary_team_id: string | null
  team_name?: string | null
  worker_classification: WorkerClassification
  career_tier: CareerTier | null
  role_kb_slug: string | null
  dos_status: DosStatus
  dos_license_type: string | null
  dos_last_synced_at: string | null
  sop_revision_ack: string | null
  sop_acknowledged_at: string | null
  w9_status: 'missing' | 'on_file' | 'verified'
  ica_status: 'missing' | 'signed'
  media_release_status: 'missing' | 'signed'
  onboarding_status: 'not_started' | 'in_progress' | 'complete'
  onboarding_started_at: string | null
  onboarding_completed_at: string | null
  offboarding_status: 'not_started' | 'in_progress' | 'complete'
  training_year_completed: number | null
  training_hours_ytd: number
  last_coaching_at: string | null
  next_coaching_due: string | null
  revision: number
  updated_at: string
  updated_by: string | null
}

export interface HRTrainingRecord {
  id: string
  tenant_id: string
  user_id: string
  source: TrainingSource
  title: string
  hours: number
  completed_at: string
  certificate_ref: string | null
  verified_by: string | null
  verified_by_name?: string | null
  created_at: string
}

export interface HRCoachingNote {
  id: string
  tenant_id: string
  user_id: string
  coach_user_id: string
  coach_name?: string | null
  session_date: string
  program: CoachingProgram
  goals_summary: string
  action_items: string | null
  next_check_in_date: string | null
  created_at: string
}

export interface HRSummary {
  totalActiveTeam: number
  expiringSoon: number
  expired: number
  dosDrift: number
  missingSop: number
  stuckOnboarding: number
  trainingCompleted: number
  trainingEligible: number
  trainingPct: number
  activeProspects: number
  recruitingFollowUpsDue: number
  officesCount: number
  teamsCount: number
  currentSopRevision: string
}

export interface HRRecruitingProspect {
  id: string
  tenant_id: string
  full_name: string
  email: string | null
  phone: string | null
  source: RecruitingSource
  source_detail: string | null
  license_number: string | null
  license_type: string | null
  current_brokerage: string | null
  business_city: string | null
  business_zip: string | null
  county: string | null
  license_expiration_date: string | null
  dos_snapshot_at: string | null
  stage: RecruitingStage
  target_role: 'salesperson' | 'broker' | 'assistant'
  target_office_id: string | null
  target_office_name?: string | null
  target_team_id: string | null
  target_team_name?: string | null
  target_career_tier: string | null
  assigned_recruiter_id: string | null
  assigned_recruiter_name?: string | null
  next_follow_up_at: string | null
  last_contacted_at: string | null
  do_not_contact: number
  notes: string | null
  invitation_id: string | null
  converted_user_id: string | null
  revision: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface HRRecruitingEvent {
  id: string
  tenant_id: string
  prospect_id: string
  actor_id: string
  actor_name?: string | null
  event_type:
    | 'created'
    | 'stage_changed'
    | 'outreach_logged'
    | 'nyceacademy_invite'
    | 'note'
    | 'workspace_invited'
    | 'joined'
    | 'archived'
  detail_json: string
  created_at: string
}

export interface DosProspectRow {
  licenseNumber: string
  licenseHolderName: string
  licenseType: string
  businessName: string
  businessAddress: string
  businessCity: string
  businessState: string
  businessZip: string
  county: string
  expirationDate: string
  firstSeenAt?: string | null
  prevBusinessName?: string | null
  movedBrokerageAt?: string | null
  inPipeline: boolean
  prospectId?: string | null
  prospectStage?: RecruitingStage | null
}

export function careerTierLabel(tier?: string | null): string {
  if (!tier) return 'Unassigned'
  return CAREER_TIERS.find((item) => item.id === tier)?.label || tier
}

export function dosStatusLabel(status?: string | null): string {
  switch (status) {
    case 'verified':
      return 'Verified'
    case 'expiring_soon':
      return 'Expiring ≤60d'
    case 'expired':
      return 'Expired'
    case 'missing_from_dos':
      return 'DOS Drift'
    case 'license_mismatch':
      return 'License Mismatch'
    default:
      return 'Untracked'
  }
}

export type HRScopeKind =
  | 'full'
  | 'compliance'
  | 'recruiter'
  | 'branch_manager'
  | 'team_leader'
  | 'none'

export interface HRScope {
  kind: HRScopeKind
  label: string
  canReadPeople: boolean
  canWriteProfile: boolean
  canWriteCompliance: boolean
  canWriteCoaching: boolean
  canManageOrg: boolean
  canReadWorkflows: boolean
  canWriteWorkflows: boolean
  canReadRecruiting: boolean
  canWriteRecruiting: boolean
  canInvite: boolean
  canReadCompensation: boolean
  canBulkEdit: boolean
  canSyncRoster: boolean
  managedOfficeIds: string[]
  managedTeamIds: string[]
}

export type HRBulkAction =
  | { action: 'assign_office'; userIds: string[]; officeId: string | null }
  | { action: 'assign_team'; userIds: string[]; teamId: string | null }
  | { action: 'ack_sop'; userIds: string[]; sopRevision?: string }
  | { action: 'start_onboarding'; userIds: string[] }

/** RFC 4180 CSV cell escaping with spreadsheet formula-injection neutralization. */
export function formatHrCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function buildHrRosterCsv(
  rows: Array<{
    name: string
    email: string
    role: string
    office?: string | null
    team?: string | null
    careerTier?: string | null
    dosStatus?: string | null
    licenseNumber?: string | null
    licenseExpiration?: string | null
    sopRevision?: string | null
    w9Status?: string | null
    trainingHoursYtd?: number | null
  }>
): string {
  const headers = [
    'Name',
    'Email',
    'Role',
    'Office',
    'Team',
    'Career Tier',
    'NY DOS Status',
    'License Number',
    'License Expiration',
    'SOP Revision',
    'W-9 Status',
    'Training Hours YTD',
  ]
  const lines = [
    headers.map(formatHrCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.name,
        r.email,
        r.role,
        r.office || '',
        r.team || '',
        careerTierLabel(r.careerTier),
        dosStatusLabel(r.dosStatus),
        r.licenseNumber || '',
        r.licenseExpiration || '',
        r.sopRevision || 'Missing',
        r.w9Status || 'missing',
        r.trainingHoursYtd ?? 0,
      ]
        .map(formatHrCsvCell)
        .join(',')
    ),
  ]
  return lines.join('\r\n')
}
