/**
 * Workspace Knowledge Base (Company Brain) — Shared Domain Contract
 *
 * Defines spaces, access tiers, Workspace-role-to-tier resolution, freshness scoring,
 * wiki-link parsing, controlled tags, and role-personalized start guides.
 */

export type KbAccessTier = 1 | 2 | 3
export type KbDocStatus = 'draft' | 'live' | 'archived'
export type KbQuestionStatus = 'open' | 'answered' | 'gap' | 'archived'
export type KbRole = 'admin' | 'broker' | 'salesperson' | 'assistant'

export interface KbSpaceMeta {
  id: string
  label: string
  description: string
  color: string
  defaultTier: KbAccessTier
  fastMoving: boolean
}

export const KB_SPACES: KbSpaceMeta[] = [
  { id: 'company', label: 'Company', description: 'Profile, team, locations, licensing, leadership, bulletins', color: '#2563EB', defaultTier: 1, fastMoving: false },
  { id: 'brokerage', label: 'Brokerage', description: 'MLS procedures, transactions, fair housing, commissions, LIBOR', color: '#0284C7', defaultTier: 2, fastMoving: false },
  { id: 'governance', label: 'Governance', description: 'Agent SOPs, policies, desk & floor timing rosters', color: '#DC2626', defaultTier: 2, fastMoving: false },
  { id: 'operations', label: 'Operations', description: 'Client intake, office runbooks, open house manuals, vendors', color: '#16A34A', defaultTier: 2, fastMoving: true },
  { id: 'services', label: 'Services', description: 'Buying, selling, rentals, distressed & investor playbooks', color: '#10B981', defaultTier: 1, fastMoving: false },
  { id: 'markets', label: 'Markets', description: 'NYC service areas, tax abatements, weekly market reports', color: '#0891B2', defaultTier: 2, fastMoving: true },
  { id: 'people', label: 'People', description: 'Role directory, onboarding, training paths, volunteer program', color: '#7C3AED', defaultTier: 2, fastMoving: true },
  { id: 'training', label: 'Training', description: 'Day-1 quick-start guides, manuals, and agent orientation', color: '#6366F1', defaultTier: 2, fastMoving: true },
  { id: 'resources', label: 'Resources', description: 'Scripts, CMA templates, checklists, digital presence', color: '#D97706', defaultTier: 2, fastMoving: true },
  { id: 'procedures', label: 'Procedures', description: 'Step-by-step tech and onboarding orientation runbooks', color: '#EA580C', defaultTier: 2, fastMoving: true },
  { id: 'finance', label: 'Finance', description: 'Budget, runway, unit economics, monthly financial reviews', color: '#0F766E', defaultTier: 3, fastMoving: false },
  { id: 'decisions', label: 'Decisions', description: 'Executive ADRs, PRDs, and institutional decision records', color: '#B45309', defaultTier: 3, fastMoving: false },
  { id: 'knowledge', label: 'Knowledge Ops', description: 'KB architecture, conventions, role taxonomy, freshness audits', color: '#6D28D9', defaultTier: 2, fastMoving: false },
  { id: 'questions', label: 'Questions', description: 'Unanswered question digests and coverage gap tracking', color: '#E11D48', defaultTier: 2, fastMoving: true },
  { id: 'dev', label: 'Engineering', description: 'Internal apps guide, CI/CD status, infrastructure docs', color: '#475569', defaultTier: 3, fastMoving: true },
]

export const KB_SPACE_MAP: Record<string, KbSpaceMeta> = Object.fromEntries(
  KB_SPACES.map((s) => [s.id, s]),
)

export const KB_VALID_SPACES = new Set(KB_SPACES.map((s) => s.id))

export const KB_CONTROLLED_TAGS: readonly string[] = [
  // Space & Type
  'overview', 'architecture', 'plan', 'decision', 'policy', 'handbook', 'procedure',
  'runbook', 'checklist', 'form', 'reference', 'index', 'report', 'summary', 'digest', 'log', 'bulletin',
  // Firm & Governance
  'real-estate', 'compliance', 'licensing', 'legal', 'finance', 'risk', 'fair-housing',
  'confidentiality', 'governance', 'budget', 'dues', 'libor', 'calendar', 'escalation',
  // Operations & Brokerage
  'transactions', 'commission', 'mls', 'listings', 'inventory', 'vendors', 'office',
  'tools', 'forms', 'sop', 'open-house', 'client-intake', 'playbook', 'rollout', 're-workspace',
  // People & Services
  'team', 'roles', 'onboarding', 'training', 'volunteer', 'buying', 'selling', 'rentals',
  'property-management', 'foreclosure', 'investors', 'nyc', 'tax-abatement', 'scripts', 'cma',
  // Role Audience Tags
  'broker', 'executive', 'office-admin', 'agent', 'associate-broker', 'assistant',
] as const

export interface KbDocumentSummaryItem {
  id: string
  slug: string
  sourcePath: string
  space: string
  title: string
  hasSummary: boolean
  summaryExcerpt?: string
  ownerName: string
  accessTier: KbAccessTier
  audienceRoles: string[]
  tags: string[]
  status: KbDocStatus
  archiveReason: string | null
  reviewBy: string | null
  lastVerifiedAt: string | null
  sourceModifiedAt: string | null
  isPinned: boolean
  views30d: number
  freshnessScore: number
  isStale: boolean
  isOverdue: boolean
  updatedAt: string
}

export interface KbDocumentDetail extends KbDocumentSummaryItem {
  contentMd: string
  summaryMd: string | null
  relatedSlugs: string[]
  resolvedLinks: Record<string, { slug: string; title: string; space: string; accessTier: KbAccessTier } | null>
  createdAt: string
  createdBy: string | null
  updatedBy: string | null
}

export interface KbRevision {
  id: string
  documentId: string
  slug: string
  title: string
  contentMd: string
  summaryMd: string | null
  changeNote: string
  editorUserId: string | null
  editorName: string
  createdAt: string
}

export interface KbQuestion {
  id: string
  question: string
  space: string
  category: string
  askCount: number
  status: KbQuestionStatus
  answeredDocSlug: string | null
  answerNote: string | null
  askedByRole: string | null
  createdAt: string
  updatedAt: string
}

export interface KbAccessLogEntry {
  id: string
  slug: string
  accessTier: number
  userId: string
  userName: string
  userRole: string
  action: string
  detail: string | null
  createdAt: string
}

export interface KbStartCard {
  slug: string
  title: string
  space: string
  reason: string
}

export interface KbRoleProfile {
  role: string
  label: string
  maxTier: KbAccessTier | 0
  canAccess: boolean
  canWrite: boolean
  canArchive: boolean
  canViewAudit: boolean
  startSlugs: Array<{ slug: string; reason: string }>
}

/**
 * Authoritative server-side mapping from Workspace role to KB Access Tier.
 * Never trust a client-supplied role parameter (PRD 2026-08-01 §11 Q2).
 */
export function resolveKbRoleProfile(
  role: string,
  hasWriteOverride = false,
): KbRoleProfile {
  switch (role) {
    case 'admin':
      return {
        role,
        label: 'Executive / Super Admin',
        maxTier: 3,
        canAccess: true,
        canWrite: true,
        canArchive: true,
        canViewAudit: true,
        startSlugs: [
          { slug: 'decisions/README', reason: 'Executive decisions log & ADRs' },
          { slug: 'company/overview', reason: 'Company profile & positioning' },
          { slug: 'company/leadership-transition', reason: 'Leadership transition & strategy' },
          { slug: 'finance/README', reason: 'Budget, runway & unit economics' },
        ],
      }
    case 'broker':
      return {
        role,
        label: 'Broker of Record / Managing Broker',
        maxTier: 3,
        canAccess: true,
        canWrite: true,
        canArchive: true,
        canViewAudit: true,
        startSlugs: [
          { slug: 'company/compliance-and-licensing', reason: 'NYS licensing & compliance oversight' },
          { slug: 'company/license-renewal-calendar', reason: 'Upcoming agent license renewals' },
          { slug: 'governance/agent-sop', reason: 'Brokerage standard operating procedures' },
          { slug: 'brokerage/commission-rules-and-splits', reason: 'Commission policies & split rules' },
        ],
      }
    case 'salesperson':
      return {
        role,
        label: 'Licensed Salesperson',
        maxTier: 2,
        canAccess: true,
        canWrite: hasWriteOverride,
        canArchive: false,
        canViewAudit: false,
        startSlugs: [
          { slug: 'training/day1-sales-agent', reason: 'Day-1 sales agent workflow' },
          { slug: 'governance/agent-sop', reason: 'Core brokerage SOP & policies' },
          { slug: 'brokerage/fair-housing-quick-reference', reason: 'NY Fair Housing compliance guide' },
          { slug: 'operations/agent-procedures', reason: 'Day-to-day operational runbook' },
        ],
      }
    case 'assistant':
      return {
        role,
        label: 'Assistant / TC',
        maxTier: 2,
        canAccess: true,
        canWrite: hasWriteOverride,
        canArchive: false,
        canViewAudit: false,
        startSlugs: [
          { slug: 'people/onboarding/assistants', reason: 'Assistant onboarding & workflow' },
          { slug: 'operations/client-intake-sop', reason: 'Client intake & lead routing SOP' },
          { slug: 'operations/office-opening-closing-checklist', reason: 'Daily office operations checklist' },
          { slug: 'training/listing-research-manual', reason: 'Listing research & preparation manual' },
        ],
      }
    default:
      // Vendors, partners, and unknown roles have no KB access per ROLE_MATRIX.md
      return {
        role,
        label: role || 'External',
        maxTier: 0,
        canAccess: false,
        canWrite: false,
        canArchive: false,
        canViewAudit: false,
        startSlugs: [],
      }
  }
}

/** Fail-closed access tier coercion: anything invalid defaults to Tier 3. */
export function normalizeAccessTier(value: unknown): KbAccessTier {
  const n = Number(value)
  if (n === 1) return 1
  if (n === 2) return 2
  return 3
}

/** Normalize a KB slug (e.g. 'company/overview' or 'index') safely without path traversal. */
export function normalizeKbSlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\.md$/i, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/')
  if (!cleaned || cleaned.includes('..') || /[\u0000-\u001f\u007f]/.test(cleaned)) {
    return ''
  }
  return cleaned
}

export function slugifySegment(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

export function normalizeKbTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of tags) {
    const clean = String(t || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
    if (clean && !seen.has(clean)) {
      seen.add(clean)
      out.push(clean)
    }
    if (out.length >= 10) break
  }
  return out
}

export function normalizeAudienceRoles(roles: unknown, tier: KbAccessTier): string[] {
  const allowed = new Set<KbRole>(['admin', 'broker', 'salesperson', 'assistant'])
  const raw = Array.isArray(roles) ? roles : []
  const out = new Set<KbRole>()
  for (const r of raw) {
    const clean = String(r || '').toLowerCase().trim() as KbRole
    if (allowed.has(clean)) {
      if (tier >= 3 && (clean === 'salesperson' || clean === 'assistant')) continue
      out.add(clean)
    }
  }
  if (out.size === 0) {
    return tier >= 3 ? ['admin', 'broker'] : ['admin', 'broker', 'salesperson', 'assistant']
  }
  // Always ensure admin & broker remain included
  out.add('admin')
  out.add('broker')
  return Array.from(out)
}

/** Extract unique [[wiki-link]] targets from Markdown (ignoring code blocks/spans). */
export function extractWikiLinks(markdown: string): string[] {
  const cleaned = String(markdown || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]+`/g, '')
  const links = new Set<string>()
  const re = /\[\[([^\]|#\n`]+)(?:#[^\]|\n`]+)?(?:\|[^\]\n`]+)?\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(cleaned)) !== null) {
    const target = normalizeKbSlug(m[1].replace(/\\+$/, ''))
    if (target && !target.includes(' ') && target.length <= 120) {
      links.add(target)
    }
  }
  return Array.from(links)
}

/**
 * Compute freshness score (0-100) honoring knowledge/architecture.md cadence:
 * Fast-moving spaces decay after 90 days; stable spaces decay after 180 days.
 * Overdue review_by caps freshness and flags isOverdue + isStale.
 */
export function computeKbFreshness(
  space: string,
  modifiedIso: string | null | undefined,
  reviewByIso: string | null | undefined,
  now: Date = new Date(),
): { score: number; isStale: boolean; isOverdue: boolean; ageDays: number } {
  const meta = KB_SPACE_MAP[space]
  const maxFreshDays = meta?.fastMoving ? 90 : 180

  const modDate = modifiedIso ? new Date(modifiedIso) : null
  const ageDays =
    modDate && !Number.isNaN(modDate.getTime())
      ? Math.max(0, Math.floor((now.getTime() - modDate.getTime()) / 86_400_000))
      : 180

  let score = 100
  if (ageDays > 30) {
    const decayWindow = Math.max(30, maxFreshDays - 30)
    const ratio = (ageDays - 30) / decayWindow
    score = Math.max(10, Math.round(100 - ratio * 65))
  }

  let isOverdue = false
  if (reviewByIso) {
    const revDate = new Date(reviewByIso)
    if (!Number.isNaN(revDate.getTime()) && revDate.getTime() < now.getTime()) {
      isOverdue = true
      const daysOverdue = Math.floor((now.getTime() - revDate.getTime()) / 86_400_000)
      score = Math.min(score, Math.max(15, 55 - Math.floor(daysOverdue / 7) * 5))
    }
  }

  return { score, isStale: score < 40 || isOverdue, isOverdue, ageDays }
}

/** Reconstruct portable YAML-frontmatter Markdown for raw downloads and exports. */
export function buildPortableMarkdown(doc: {
  title: string
  createdAt?: string | null
  sourceModifiedAt?: string | null
  updatedAt?: string | null
  ownerName: string
  accessTier: KbAccessTier
  status: KbDocStatus
  reviewBy?: string | null
  audienceRoles: string[]
  tags: string[]
  contentMd: string
}): string {
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const lines = [
    '---',
    `title: "${esc(doc.title)}"`,
    ...(doc.createdAt ? [`created: '${doc.createdAt}'`] : []),
    `modified: '${doc.sourceModifiedAt || doc.updatedAt || new Date().toISOString()}'`,
    `owner: "${esc(doc.ownerName)}"`,
    `access_tier: ${doc.accessTier}`,
    `status: ${doc.status}`,
    ...(doc.reviewBy ? [`review_by: '${doc.reviewBy}'`] : []),
  ]
  if (doc.audienceRoles.length > 0) {
    lines.push('role:')
    for (const r of doc.audienceRoles) lines.push(`  - ${r}`)
  }
  if (doc.tags.length > 0) {
    lines.push('tags:')
    for (const t of doc.tags) lines.push(`  - ${t}`)
  }
  lines.push('---', '')
  return lines.join('\n') + doc.contentMd.replace(/^\n+/, '') + '\n'
}
