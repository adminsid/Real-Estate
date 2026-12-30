export const PROJECT_STAGES = [
  'Pre-Listing Due Diligence',
  'Listing Agreement Signed',
  'Marketing',
  'Under Contract',
  'Closed',
  'Completed',
] as const
export type ProjectStage = (typeof PROJECT_STAGES)[number]
type LegacyProjectStage = 'Marketing Plan' | 'Launch' | 'Closing'
export function normalizeProjectStage(stage: string): ProjectStage {
  if (stage === 'Marketing Plan' || stage === 'Launch') return 'Marketing'
  if (stage === 'Closing') return 'Under Contract'
  return PROJECT_STAGES.includes(stage as ProjectStage)
    ? (stage as ProjectStage)
    : 'Listing Agreement Signed'
}
export function parseAssetTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(',')
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]
}
export type ProjectStatus = 'Active' | 'Paused' | 'Delayed' | 'Complete'
export const TASK_STATUSES = [
  'todo',
  'in_progress',
  'in_review',
  'changes_required',
  'approved',
  'done',
] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]
export type ProjectHealth = 'on_track' | 'needs_attention' | 'behind'
export const HEALTH_LABELS: Record<ProjectHealth, string> = {
  on_track: 'On track',
  needs_attention: 'Needs attention',
  behind: 'Behind',
}
export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  in_review: 'Waiting review',
  changes_required: 'Needs changes',
  approved: 'Approved',
  done: 'Done',
}
export interface ProjectTask {
  id: string
  title: string
  owner: string
  dueDate: string
  status: TaskStatus
  phase: ProjectStage
  description: string
  ownerId: string
  approverId: string
  requiresApproval: boolean
  approvedBy: string
  approvedAt: string
  blockedBy: string
  assetIds: string[]
  presetKey: string
  platform: string
  publishDate: string
  publicationStatus: 'planned' | 'scheduled' | 'published'
  schedulerUrl: string
  caption: string
}
export interface ProjectAsset {
  id: string
  name: string
  kind: 'photo' | 'flyer' | 'video' | 'document' | 'link'
  tags?: string[]
  url: string
  hero: boolean
}
export type CommentKind =
  | 'comment'
  | 'change_request'
  | 'update_reply'
  | 'system'

export interface ProjectComment {
  id: string
  author: string
  authorId?: string
  message: string
  createdAt: string
  taskId?: string
  parentCommentId?: string
  kind?: CommentKind
  resolvedAt?: string
  resolvedByUserId?: string
  resolutionCommentId?: string
}

export interface ProjectUpdateMetrics {
  doneTasks: number
  totalTasks: number
  overdueCount: number
  reviewCount: number
  currentStage: ProjectStage
}

export interface ProjectUpdate {
  id: string
  projectId: string
  authorUserId?: string
  authorName: string
  health: ProjectHealth
  summary: string
  metrics: ProjectUpdateMetrics
  createdAt: string
}

export interface ProjectAuditEvent {
  id: string
  projectId: string
  taskId?: string
  actorUserId?: string
  actorName: string
  eventType: string
  summary: string
  payload?: Record<string, unknown>
  createdAt: string
}
export interface ProjectWorkflow {
  collaboratorIds?: string[]
  launchDate: string
  contractDate: string
  closingDate: string
  agreementReference: string
  result: '' | 'sold' | 'leased' | 'withdrawn' | 'expired' | 'cancelled'
  templateVersion: number
  mlsListingDate?: string
  mlsEnteredAt?: string
  clearCooperationDueDate?: string
  originalListingDate?: string
}
export interface ProjectInvitation {
  projectId: string
  projectName: string
  invitedBy: string
  expiresAt: string
  revision: number
}
export interface ProjectTeamMember extends OperationsMember {
  state: 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired'
  revision: number
}
export interface ProjectRecord {
  ownerUserId: string
  createdByUserId: string
  capabilities?: {
    manage: boolean
    transfer: boolean
    delete: boolean
    approve: boolean
  }

  id: string
  version: number
  name: string
  clientName: string
  propertyAddress: string
  dealId: string
  listingId: string
  crmContactId: string
  signedDate: string
  currentStage: ProjectStage
  status: ProjectStatus
  dueDate: string
  completion: number
  owner: string
  tasks: ProjectTask[]
  assets: ProjectAsset[]
  comments: ProjectComment[]
  workflow: ProjectWorkflow
  health?: ProjectHealth
  lastUpdateAt?: string
  updates?: ProjectUpdate[]
  auditEvents?: ProjectAuditEvent[]
}

export interface ProjectSummary {
  id: string
  name: string
  propertyAddress: string
  clientName: string
  owner: string
  ownerUserId: string
  status: ProjectStatus
  currentStage: ProjectStage
  health: ProjectHealth
  lastUpdateAt: string | null
  isStaleUpdate: boolean
  signedDate: string
  dueDate: string
  completion: number
  listingId: string
  dealId: string
  crmContactId: string
  heroPhotoUrl: string
  totalTasks: number
  doneTasks: number
  openTasks: number
  overdueCount: number
  reviewCount: number
  changesRequestedCount: number
  blockedCount: number
  mlsUrgentCount: number
  mlsOverdueCount: number
  acceptedTeamCount: number
  pendingInvitesCount: number
  nextTask: {
    id: string
    title: string
    dueDate: string
    status: TaskStatus
    owner: string
  } | null
  latestUpdate: ProjectUpdate | null
  updatedAt: string
  capabilities?: {
    manage: boolean
    transfer: boolean
    delete: boolean
    approve: boolean
  }
}

export interface PortfolioSummaryStats {
  activeProjects: number
  needsAttention: number
  overdueTasks: number
  waitingReview: number
  dueToday: number
  returnedToMe: number
  unresolvedOwnerCount: number
  staleCount: number
}

export interface PortfolioSummaryResponse {
  projects: ProjectSummary[]
  total: number
  hasMore: boolean
  nextOffset: number
  stats: PortfolioSummaryStats
}

export interface ReviewQueueItem {
  projectId: string
  projectName: string
  propertyAddress: string
  clientName: string
  projectOwner: string
  projectVersion: number
  projectAssets: ProjectAsset[]
  task: ProjectTask
  waitingSince: string
  isMls: boolean
  isOverdue: boolean
  comments: ProjectComment[]
  unresolvedChanges: number
}

export interface MyWorkItem {
  projectId: string
  projectName: string
  propertyAddress: string
  projectStage: ProjectStage
  projectHealth: ProjectHealth
  task: ProjectTask
  bucket: 'returned' | 'overdue' | 'today' | 'week' | 'later'
  isBlocked: boolean
  blockerTitle: string
}

export interface PulseUpdateItem extends ProjectUpdate {
  projectName: string
  propertyAddress: string
  projectStage: ProjectStage
  projectOwner: string
  heroPhotoUrl: string
  replies: ProjectComment[]
}

export interface StaleProjectItem {
  id: string
  name: string
  propertyAddress: string
  owner: string
  currentStage: ProjectStage
  lastUpdateAt: string | null
  daysSinceUpdate: number | null
}

export interface PulseResponse {
  updates: PulseUpdateItem[]
  staleProjects: StaleProjectItem[]
}

export interface InboxItem {
  id: string
  kind: 'returned' | 'review' | 'invitation' | 'alert_update'
  projectId: string
  projectName: string
  propertyAddress: string
  taskId?: string
  title: string
  subtitle: string
  actorName: string
  createdAt: string
  urgent: boolean
  invitation?: ProjectInvitation
  health?: ProjectHealth
}
export interface OperationsMember {
  avatarUrl?: string | null
  id: string
  name: string
  role: string
}
export const emptyWorkflow = (): ProjectWorkflow => ({
  launchDate: '',
  contractDate: '',
  closingDate: '',
  agreementReference: '',
  result: '',
  templateVersion: 1,
  mlsListingDate: '',
  mlsEnteredAt: '',
  clearCooperationDueDate: '',
  originalListingDate: '',
})
export function newTask(
  title = '',
  phase: ProjectStage = 'Marketing',
): ProjectTask {
  return {
    id: crypto.randomUUID(),
    title,
    phase,
    owner: '',
    ownerId: '',
    approverId: '',
    dueDate: '',
    status: 'todo',
    description: '',
    requiresApproval: false,
    approvedBy: '',
    approvedAt: '',
    blockedBy: '',
    assetIds: [],
    presetKey: '',
    platform: '',
    publishDate: '',
    publicationStatus: 'planned',
    schedulerUrl: '',
    caption: '',
  }
}
export function dateOnly(value: string) {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : ''
}
export function shiftDate(value: string, days: number) {
  const date = new Date(`${dateOnly(value)}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return ''
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
export function projectCompletion(project: Pick<ProjectRecord, 'tasks'>) {
  return project.tasks.length
    ? Math.round(
        (project.tasks.filter((t) => t.status === 'done').length /
          project.tasks.length) *
          100,
      )
    : 0
}
export function isOverdue(task: ProjectTask, today: string) {
  return (
    task.status !== 'done' && !!task.dueDate && dateOnly(task.dueDate) < today
  )
}
export function taskBlocker(task: ProjectTask, tasks: ProjectTask[]) {
  const predecessor = tasks.find((t) => t.id === task.blockedBy)
  return predecessor && predecessor.status !== 'done' ? predecessor.title : ''
}
export function safeAssetUrl(value: string) {
  if (
    /^\/api\/operations\/projects\/[A-Za-z0-9_-]+\/files\/[A-Za-z0-9_.-]+$/.test(
      value,
    )
  )
    return true
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}
export const MLS_REQUIREMENTS = [
  {
    id: 'entry',
    title: 'Enter exclusive listing — Rule 302',
    description:
      'Enter the exclusive listing before midnight on the calendar day after its Listing Date. Use any later entry date explicitly stated in the signed agreement. The marketing launch date does not postpone this requirement.',
    source:
      'https://support.onekeymls.com/hc/en-us/articles/37010139901204-Rules-and-Procedures-Violation-Overview',
  },
  {
    id: 'cooperation',
    title: 'Confirm Clear Cooperation',
    description:
      'Public marketing triggers MLS submission within one business day. This includes public websites, social posts, signs and flyers. Record the deadline when marketing first starts; confirm weekends, holidays and any applicable listing exemption with the broker.',
    source:
      'https://support.onekeymls.com/hc/en-us/articles/35177831768596-2-27-25-From-the-Desk-of-the-CEO-Ensuring-Fair-Housing-and-Equitable-Access-with-Compliance-to-Clear-Cooperation',
  },
  {
    id: 'photo',
    title: 'Upload front exterior photo',
    description:
      'Attach at least one front exterior photograph to the MLS listing within 24 hours of entry. For a documented seller instruction against photos, submit that instruction within the same window. Businesses for sale or rent are excepted by the photo rule.',
    source:
      'https://support.onekeymls.com/hc/en-us/articles/43263101370388-Photograph-Required-for-All-Listings',
  },
  {
    id: 'data',
    title: 'Verify listing data before submission',
    description:
      'Check the address, tax ID, property facts and required fields against official records before MLS submission. Correct discrepancies and attach the supporting research.',
    source:
      'https://support.onekeymls.com/hc/en-us/articles/43272204762388-Substantially-Complete-and-Accurate-Information',
  },
  {
    id: 'original-date',
    title: 'Verify original listing date — Rule 310.5',
    description:
      'A re-list by the same broker, in the same property class, before the original or extended expiration keeps its original Listing Date. A withdrawn or cancelled property off market for at least 60 days may have a newly signed agreement and date. Record the retained date and evidence before submission.',
    source:
      'https://support.onekeymls.com/hc/en-us/articles/43263287640596-Original-Listing-Date-Retained',
  },
] as const
export function mlsPhotoDeadline(enteredAt: string) {
  const timestamp = Date.parse(enteredAt)
  return Number.isFinite(timestamp)
    ? new Date(timestamp + 24 * 60 * 60 * 1000).toISOString()
    : ''
}
export function mlsTaskDueDate(
  id: string,
  signedDate: string,
  workflow: ProjectWorkflow,
) {
  const listingDate = workflow.mlsListingDate || signedDate
  if (id === 'entry') return shiftDate(listingDate, 1)
  if (id === 'cooperation') return workflow.clearCooperationDueDate || ''
  if (id === 'photo') {
    const deadline = mlsPhotoDeadline(workflow.mlsEnteredAt || '')
    return deadline
      ? new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/New_York',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(deadline))
      : ''
  }
  return dateOnly(listingDate)
}
export function buildMlsChecklist(
  signedDate: string,
  owner: string,
  existing: ProjectTask[] = [],
  workflow = emptyWorkflow(),
) {
  return MLS_REQUIREMENTS.filter(
    (rule) => !existing.some((task) => task.presetKey === `mls:v1:${rule.id}`),
  ).map((rule) => ({
    ...newTask(rule.title, 'Listing Agreement Signed'),
    owner,
    presetKey: `mls:v1:${rule.id}`,
    dueDate: mlsTaskDueDate(rule.id, signedDate, workflow),
    description: `${rule.description}\n\nOneKey rule: ${rule.source}`,
    requiresApproval: ['data', 'original-date'].includes(rule.id),
  }))
}
const procedures: Record<string, Array<[string, number, string, boolean?]>> = {
  'Marketing Plan': [
    [
      'Confirm signed agreement and kickoff',
      0,
      'Confirm the executed agreement, client preferences, project lead, and target launch date.',
    ],
    [
      'Research and verify property facts',
      1,
      'Verify unit, amenities, dimensions, pricing, disclosures, and source evidence.',
    ],
    [
      'Collect source photos and book photography',
      1,
      'Upload source media to the listing vault; confirm photography and access.',
    ],
    [
      'Select and organize photographs',
      2,
      'Select hero and supporting images, label rooms, and agree on the sequence.',
    ],
    [
      'Edit and approve the photo set',
      3,
      'Review corrected images and platform formats; attach the final media links.',
      true,
    ],
    [
      'Write and approve the listing description',
      3,
      'Write verified copy and obtain broker review before publication.',
      true,
    ],
    [
      'Complete Inventory listing record',
      0,
      'Open the linked listing and complete required facts and supporting documents.',
    ],
    [
      'Prepare MLS and marketing site drafts',
      0,
      'Prepare the MLS draft immediately for the Rule 302 entry deadline. Prepare other marketing sites alongside the launch kit; verify consistency with the canonical listing.',
      true,
    ],
    [
      'Prepare flyer and social templates',
      5,
      'Create print and social formats in Brand Hub and attach final assets.',
      true,
    ],
    [
      'Prepare property video',
      5,
      'Create, caption, and review the property video and vertical cut.',
      true,
    ],
    [
      'Review the 21-day marketing plan',
      6,
      'Check content variety, platform assignments, assets, captions, and publication dates.',
      true,
    ],
    [
      'Approve the launch kit',
      7,
      'Confirm photos, copy, listing drafts, flyer, video, and planned content are ready.',
      true,
    ],
  ],
  'Under Contract': [
    [
      'Confirm executed contract and key dates',
      0,
      'Record verified contract evidence and deadlines in the linked Deal.',
    ],
    [
      'Coordinate deposit and attorney handoff',
      1,
      'Confirm responsible parties and evidence in the transaction file.',
    ],
    [
      'Track inspections and financing',
      3,
      'Use actual transaction deadlines; adjust this suggested target to the contract.',
    ],
    [
      'Prepare condo or co-op board package',
      7,
      'Confirm building requirements, responsible parties, and submission readiness.',
      true,
    ],
    [
      'Review outstanding conditions',
      14,
      'Confirm conditions with the transaction coordinator and attorney.',
      true,
    ],
  ],
  Closing: [
    [
      'Confirm closing readiness',
      -7,
      'Verify closing date and remaining conditions with the transaction team.',
      true,
    ],
    [
      'Prepare closing documents and statement',
      -5,
      'Collect final documents and review the settlement information.',
      true,
    ],
    [
      'Coordinate final walkthrough',
      -1,
      'Confirm time, access, participants, and unresolved issues.',
    ],
    [
      'Confirm closing and archive the file',
      0,
      'Record verified closing evidence in the Deal; archive approved documents.',
    ],
    [
      'Send client follow-up',
      1,
      'Send a personal follow-up using permitted communication channels.',
    ],
  ],
}
export const CONTENT_TOPICS = [
  'Listing announcement',
  'Property photo tour',
  'Condo feature spotlight',
  'Neighborhood introduction',
  'Video walkthrough',
  'Open house invitation',
  'Week one recap',
  'Floor plan spotlight',
  'Kitchen and living spaces',
  'Building amenities',
  'Neighborhood lifestyle',
  'Frequently asked questions',
  'Property video highlight',
  'Week two recap',
  'Favorite property details',
  'Local destinations',
  'Photo carousel',
  'Viewing invitation',
  'Property story',
  'Weekend reminder',
  'Week three recap',
]
export function buildProcedure(
  phase: ProjectStage | LegacyProjectStage,
  anchor: string,
  owner: string,
  existing: ProjectTask[] = [],
  launchDate = '',
  workflow = emptyWorkflow(),
) {
  const procedureKey =
    phase === 'Marketing'
      ? 'Marketing Plan'
      : phase === 'Closed'
        ? 'Closing'
        : phase
  const generated = (procedures[procedureKey] || []).map(
    ([title, offset, description, review], index) => ({
      ...newTask(
        title,
        procedureKey === 'Closing' && offset < 0
          ? 'Under Contract'
          : procedureKey === 'Closing'
            ? 'Closed'
            : normalizeProjectStage(phase),
      ),
      dueDate: shiftDate(anchor, offset),
      owner,
      description,
      requiresApproval: !!review,
      presetKey: `${procedureKey}:v1:${index}`,
    }),
  )
  if (procedureKey === 'Marketing Plan') {
    generated.push(...buildMlsChecklist(anchor, owner, existing, workflow))
    CONTENT_TOPICS.forEach((topic, index) =>
      generated.push({
        ...newTask(topic, 'Marketing'),
        owner,
        dueDate: shiftDate(anchor, 6),
        publishDate: launchDate ? shiftDate(launchDate, index) : '',
        description:
          'Choose a platform, create or attach the asset, write the caption, and request review. After approval, schedule it in your social platform and save the scheduling link.',
        requiresApproval: true,
        presetKey: `content:v1:${index}`,
      }),
    )
  }
  return generated.filter(
    (task) => !existing.some((t) => t.presetKey === task.presetKey),
  )
}

/** Review compares the attached asset values the reviewer actually opened. */
export function taskAssetSnapshot(
  ids: readonly string[],
  assets: readonly unknown[],
) {
  return JSON.stringify(
    ids.map((id) => {
      const asset = assets.find(
        (value) =>
          value &&
          typeof value === 'object' &&
          'id' in value &&
          value.id === id,
      ) as Partial<ProjectAsset> | undefined
      return asset
        ? [
            asset.id,
            asset.name,
            asset.url,
            asset.kind,
            asset.hero,
            Array.isArray(asset.tags) ? [...asset.tags].sort() : [],
          ]
        : null
    }),
  )
}

export function normalizeProjectHealth(value: unknown): ProjectHealth {
  if (value === 'needs_attention' || value === 'behind' || value === 'on_track')
    return value
  return 'on_track'
}

export function isMlsTask(task: Pick<ProjectTask, 'presetKey'>): boolean {
  return !!task.presetKey && task.presetKey.startsWith('mls:')
}

export function isSocialTask(
  task: Pick<ProjectTask, 'presetKey' | 'platform'>,
): boolean {
  return (
    (!!task.presetKey && task.presetKey.startsWith('content:')) ||
    !!(task.platform && task.platform !== 'MLS')
  )
}

export function isSystemComment(comment: ProjectComment): boolean {
  if (comment.kind === 'system') return true
  if (comment.kind === 'change_request' || comment.kind === 'update_reply')
    return false
  const msg = comment.message || ''
  return (
    /^Work status changed from /.test(msg) ||
    /^(Listing|Deal|Primary client) connection (added|replaced|removed)\.$/.test(
      msg,
    ) ||
    / (accepted|declined) the project invitation\.$/.test(msg) ||
    / invited .+ to the project\.$/.test(msg) ||
    / removed .+ from the project\.$/.test(msg) ||
    / left the project\.$/.test(msg) ||
    / assigned .+ as project lead\.$/.test(msg)
  )
}

export function projectHeroPhoto(assets: readonly ProjectAsset[]): string {
  const hero = assets.find((a) => a.kind === 'photo' && a.hero && a.url)
  if (hero) return hero.url
  const firstPhoto = assets.find((a) => a.kind === 'photo' && a.url)
  return firstPhoto?.url || ''
}

export function formatRelativeAge(isoString: string | null | undefined): string {
  if (!isoString) return 'No update yet'
  const ts = Date.parse(isoString)
  if (!Number.isFinite(ts)) return ''
  const diffMs = Date.now() - ts
  if (diffMs < 60_000) return 'Just now'
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days}d ago`
  return `${Math.floor(days / 30)}mo ago`
}
