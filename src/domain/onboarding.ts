import { HR_STEPS } from './hr-workflow'

export interface OnboardingSignals {
  hasAvatar: boolean
  hasPhone: boolean
  hasContacts: boolean
  hasBookmarks: boolean
  hasProjects: boolean
  hasAcceptedProjects: boolean
  pendingInvitations: number
  pendingReviews: number
  hasNetwork: boolean
  customizedDashboard: boolean
  activeTeamCount: number
}

export interface HrOnboardingProgress {
  status: 'not_started' | 'in_progress' | 'complete'
  startedAt: string | null
  completedCount: number
  totalCount: number
  percentage: number
  remainingSteps: Array<{ id: string; label: string }>
}

export interface UserOnboardingState {
  role: string
  dismissed: boolean
  completedSteps: string[]
  dismissedTips: string[]
  signals: OnboardingSignals
  hrOnboarding: HrOnboardingProgress | null
}

export interface GettingStartedStep {
  id: string
  title: string
  description: string
  ctaLabel: string
  href?: string
  action?: 'customize_dashboard'
  completed: boolean
  autoCompleted: boolean
}

export function buildHrOnboardingProgress(
  workflow: {
    status?: string | null
    started_at?: string | null
    steps_json?: string | null
  } | null,
): HrOnboardingProgress | null {
  if (!workflow) return null
  let stepsMap: Record<string, unknown> = {}
  if (workflow.steps_json) {
    try {
      const parsed = JSON.parse(workflow.steps_json)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        stepsMap = parsed as Record<string, unknown>
      }
    } catch {
      stepsMap = {}
    }
  }
  const totalCount = HR_STEPS.onboarding.length
  const remainingSteps = HR_STEPS.onboarding.filter((s) => !stepsMap[s.id]).map(
    (s) => ({ id: s.id, label: s.label }),
  )
  const completedCount = totalCount - remainingSteps.length
  const status: HrOnboardingProgress['status'] =
    completedCount >= totalCount
      ? 'complete'
      : workflow.started_at || workflow.status === 'in_progress' || completedCount > 0
        ? 'in_progress'
        : 'not_started'
  return {
    status,
    startedAt: workflow.started_at || null,
    completedCount,
    totalCount,
    percentage: Math.round((completedCount / totalCount) * 100),
    remainingSteps,
  }
}

export function buildRoleGettingStartedSteps(
  state: UserOnboardingState,
): GettingStartedStep[] {
  const manual = new Set(state.completedSteps)
  const s = state.signals

  const make = (
    id: string,
    title: string,
    description: string,
    ctaLabel: string,
    autoCompleted: boolean,
    target: { href?: string; action?: 'customize_dashboard' },
  ): GettingStartedStep => ({
    id,
    title,
    description,
    ctaLabel,
    ...target,
    autoCompleted,
    completed: autoCompleted || manual.has(id),
  })

  if (state.role === 'assistant') {
    return [
      make(
        'profile',
        'Add your photo & phone number',
        'Help agents and brokers recognize you across projects and tasks.',
        'Open Profile',
        s.hasAvatar || s.hasPhone,
        { href: '/settings' },
      ),
      make(
        'invitations',
        s.pendingInvitations > 0
          ? `Accept your project invitation${s.pendingInvitations === 1 ? '' : 's'} (${s.pendingInvitations})`
          : 'Check project invitations',
        'Once you accept an invitation, the listing project opens up for you.',
        'Open Inbox',
        s.hasAcceptedProjects && s.pendingInvitations === 0,
        { href: '/operations?view=inbox' },
      ),
      make(
        'my_tasks',
        'Open My Tasks in Projects',
        'See every task assigned to you, organized by due date.',
        'View My Tasks',
        false,
        { href: '/operations?view=mine' },
      ),
      make(
        'bookmarks',
        'Star your daily MLS & forms links',
        'Keep TransactionDesk, MLS, and office portals one click away.',
        'Open Bookmarks',
        s.hasBookmarks,
        { href: '/resources/bookmarks' },
      ),
    ]
  }

  if (state.role === 'admin' || state.role === 'broker') {
    return [
      make(
        'profile',
        'Confirm your profile & photo',
        'Shown on approvals, project updates, and client introductions.',
        'Open Profile',
        s.hasAvatar || s.hasPhone,
        { href: '/settings' },
      ),
      make(
        'team',
        'Review office roster & NY DOS sync',
        'Track active agents, license renewals, and new-agent onboarding.',
        'Open Brokerage',
        s.activeTeamCount > 1,
        { href: '/hr' },
      ),
      make(
        'reviews',
        s.pendingReviews > 0
          ? `Review items waiting for approval (${s.pendingReviews})`
          : 'Try the Needs Review queue in Projects',
        'Approve or send back listing tasks and social posts from one screen.',
        'Open Needs Review',
        false,
        { href: '/operations?view=review' },
      ),
      make(
        'network',
        'Build your Brokerage Network',
        'Add preferred attorneys, lenders, title agents, and inspectors for your team.',
        'Open Network',
        s.hasNetwork,
        { href: '/network' },
      ),
      make(
        'customize',
        'Customize your Dashboard layout',
        'Choose which pipeline KPIs and widgets sit at the top of your morning view.',
        'Customize',
        s.customizedDashboard,
        { action: 'customize_dashboard' },
      ),
    ]
  }

  // Default: salesperson / agent
  return [
    make(
      'profile',
      'Add your photo & phone number',
      'Shown on your listings, projects, and network introductions.',
      'Open Profile',
      s.hasAvatar || s.hasPhone,
      { href: '/settings' },
    ),
    make(
      'contacts',
      'Add or import your first contact',
      'Bring in a CSV or add a client in Address Book to start tracking follow-ups.',
      'Open Address Book',
      s.hasContacts,
      { href: '/contacts' },
    ),
    make(
      'bookmarks',
      'Save your daily portals & bookmarks',
      'Browse the brokerage library for OneKey MLS, TransactionDesk, and marketing sites.',
      'Open Bookmarks',
      s.hasBookmarks,
      { href: '/resources/bookmarks' },
    ),
    make(
      'projects',
      'Explore or start a listing project',
      'Auto-builds your 5-item MLS checklist and 21-day social post plan.',
      'Open Projects',
      s.hasProjects,
      { href: '/operations' },
    ),
    make(
      'customize',
      'Pin your daily tools on the Dashboard',
      'Arrange widgets and pin the apps you open every morning.',
      'Customize',
      s.customizedDashboard,
      { action: 'customize_dashboard' },
    ),
  ]
}
