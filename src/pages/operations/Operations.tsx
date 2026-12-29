import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  Eye,
  HelpCircle,
  Inbox,
  Kanban,
  LayoutGrid,
  Megaphone,
  Plus,
  Search,
  Send,
  Settings,
  Table2,
  Users,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { EmptyState, ModuleTipBanner } from '@/components/common/EmptyState'
import { useAuth } from '@/context/AuthContext'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { toast } from '@/lib/feedback'
import {
  buildMlsChecklist,
  buildProcedure,
  dateOnly,
  formatRelativeAge,
  isOverdue,
  newTask,
  normalizeProjectHealth,
  PROJECT_STAGES,
  projectCompletion,
  projectHeroPhoto,
  type InboxItem,
  type MyWorkItem,
  type OperationsMember,
  type PortfolioSummaryStats,
  type ProjectAsset,
  type ProjectHealth,
  type ProjectInvitation,
  type ProjectRecord,
  type ProjectStage,
  type ProjectSummary,
  type ProjectTask,
  type ProjectTeamMember,
  type PulseResponse,
  type ReviewQueueItem,
} from '@/domain/operations'
import {
  appendComment,
  decideTaskReview,
  deleteProject,
  downloadContentPlan,
  loadInbox,
  loadMembers,
  loadMyWork,
  loadProject,
  loadProjectSummaries,
  loadPulse,
  loadReviewQueue,
  normalizeProject,
  OperationsError,
  operationsRequest,
  removeTask,
  saveProject,
  saveTask,
} from './operations-api'
import { AssetsPanel } from './AssetsPanel'
import {
  InboxView,
  LatestUpdatesDrawer,
  MyTasksView,
  ProjectQuickPreview,
  ReviewQueueView,
} from './CommandCenterViews'
import { LiveProjectPresence } from './LiveProjectPresence'
import { MemberIdentity } from './MemberIdentity'
import { MlsRequirementsPanel } from './MlsRequirementsPanel'
import { NewProjectModal } from './NewProjectModal'
import {
  HealthBadge,
  KeyboardShortcutsModal,
  PostUpdateModal,
  ProjectThumb,
  TaskStatusBadge,
} from './OperationsBadges'
import { OperationsCalendar } from './OperationsCalendar'
import { toDateKey, type OperationCalendarEvent } from './operations-calendar'
import { ProjectActivityPanel } from './ProjectActivityPanel'
import { ProjectConnections } from './ProjectConnections'
import { ProjectTasksWorkspace } from './ProjectTasksWorkspace'
import { ProjectTeam } from './ProjectTeam'
import { ProjectSettings, TaskDrawer } from './ProjectTools'
import { useProjectLive } from './useProjectLive'
import './operations.css'

function ErrorNotice({ error, retry }: { error: string; retry?: () => void }) {
  return error ? (
    <div className="ops-error" role="alert">
      <span>{error}</span>
      {retry && (
        <button type="button" onClick={retry}>
          Reload latest
        </button>
      )}
    </div>
  ) : null
}

const EMPTY_STATS: PortfolioSummaryStats = {
  activeProjects: 0,
  needsAttention: 0,
  overdueTasks: 0,
  waitingReview: 0,
  dueToday: 0,
  returnedToMe: 0,
  unresolvedOwnerCount: 0,
  staleCount: 0,
}

export function OperationsPage() {
  const { formatDate } = useWorkspaceDateTime()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const management = ['admin', 'broker'].includes(user?.role || '')
  const assistant = user?.role === 'assistant'

  // Redirect legacy ?project=<id> links directly to /operations/projects/:id
  const legacyProjectId = searchParams.get('project')
  useEffect(() => {
    if (legacyProjectId) {
      navigate(`/operations/projects/${encodeURIComponent(legacyProjectId)}`, {
        replace: true,
      })
    }
  }, [legacyProjectId, navigate])

  const rawView = searchParams.get('view')
  const view: 'projects' | 'mine' | 'review' | 'inbox' =
    !assistant && rawView === 'review'
      ? 'review'
      : rawView === 'mine'
        ? 'mine'
        : rawView === 'inbox'
          ? 'inbox'
          : 'projects'

  const [scope, setScope] = useState(
    user?.role === 'salesperson' && view !== 'review' ? 'mine' : 'all',
  )
  const [agentId, setAgentId] = useState('')
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active')
  const [stageFilter, setStageFilter] = useState('')
  const [healthFilter, setHealthFilter] = useState('')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [sort, setSort] = useState<'risk' | 'updated' | 'due' | 'name'>('risk')
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards' | 'board'>(
    () => (typeof window !== 'undefined' && window.innerWidth < 860 ? 'cards' : 'table'),
  )

  const [summaries, setSummaries] = useState<ProjectSummary[]>([])
  const [stats, setStats] = useState<PortfolioSummaryStats>(EMPTY_STATS)
  const [totalProjects, setTotalProjects] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const [reviewItems, setReviewItems] = useState<ReviewQueueItem[]>([])
  const [myWorkItems, setMyWorkItems] = useState<MyWorkItem[]>([])
  const [inboxItems, setInboxItems] = useState<InboxItem[]>([])
  const [pulse, setPulse] = useState<PulseResponse | null>(null)
  const [members, setMembers] = useState<OperationsMember[]>([])
  const [invitations, setInvitations] = useState<ProjectInvitation[]>([])

  const [loading, setLoading] = useState(true)
  const [tabLoading, setTabLoading] = useState(false)
  const [error, setError] = useState('')
  const [invitationBusy, setInvitationBusy] = useState(false)

  const [updatesOpen, setUpdatesOpen] = useState(false)
  const [previewProject, setPreviewProject] = useState<ProjectSummary | null>(
    null,
  )
  const [updateTarget, setUpdateTarget] = useState<{
    id: string
    name: string
    health?: ProjectHealth
    statsText?: string
  } | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [prefill, setPrefill] = useState<Partial<ProjectRecord>>({})
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [focusedIndex, setFocusedIndex] = useState(-1)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 180)
    return () => clearTimeout(timer)
  }, [query])

  function setView(next: 'projects' | 'mine' | 'review' | 'inbox') {
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      if (next === 'projects') params.delete('view')
      else params.set('view', next)
      return params
    })
  }

  const loadPortfolio = useCallback(
    async (appendOffset = 0) => {
      if (appendOffset === 0) setLoading(true)
      else setLoadingMore(true)
      setError('')
      try {
        const [summaryRes, memberList, inviteList] = await Promise.all([
          loadProjectSummaries({
            scope,
            agentId,
            status: statusFilter,
            stage: stageFilter,
            health: healthFilter,
            q: debouncedQuery,
            sort,
            limit: 50,
            offset: appendOffset,
          }),
          appendOffset === 0 ? loadMembers() : Promise.resolve(null),
          appendOffset === 0
            ? operationsRequest<ProjectInvitation[]>('/invitations')
            : Promise.resolve(null),
        ])
        setSummaries((prev) =>
          appendOffset === 0
            ? summaryRes.projects
            : [...prev, ...summaryRes.projects],
        )
        setStats(summaryRes.stats)
        setTotalProjects(summaryRes.total)
        setHasMore(summaryRes.hasMore)
        if (memberList) setMembers(memberList)
        if (inviteList) setInvitations(inviteList)
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [scope, agentId, statusFilter, stageFilter, healthFilter, debouncedQuery, sort],
  )

  const loadActiveTab = useCallback(async () => {
    setTabLoading(true)
    try {
      if (view === 'review' && !assistant) {
        setReviewItems(await loadReviewQueue())
      } else if (view === 'mine') {
        setMyWorkItems(await loadMyWork())
      } else if (view === 'inbox') {
        setInboxItems(await loadInbox())
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setTabLoading(false)
    }
  }, [view, assistant])

  const reloadPulse = useCallback(async () => {
    try {
      setPulse(await loadPulse())
    } catch {
      // Quiet background failure; main view stays usable
    }
  }, [])

  const reloadAll = useCallback(async () => {
    await Promise.all([
      loadPortfolio(0),
      view !== 'projects' ? loadActiveTab() : Promise.resolve(),
      updatesOpen ? reloadPulse() : Promise.resolve(),
    ])
  }, [loadPortfolio, loadActiveTab, reloadPulse, view, updatesOpen])

  useEffect(() => {
    void loadPortfolio(0)
  }, [loadPortfolio])

  useEffect(() => {
    if (view !== 'projects') void loadActiveTab()
  }, [view, loadActiveTab])

  useEffect(() => {
    if (updatesOpen) void reloadPulse()
  }, [updatesOpen, reloadPulse])

  useEffect(() => {
    const type = searchParams.get('sourceType')
    const id = searchParams.get('sourceId')
    if (!type || !id) return
    const controller = new AbortController()
    void operationsRequest<{ prefill: Partial<ProjectRecord> }>(
      `/source?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`,
      { signal: controller.signal },
    )
      .then((value) => {
        setPrefill(value.prefill)
        setShowNew(true)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [searchParams])

  // Subtle optional keyboard shortcuts for power users
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing =
        target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      if (e.key === '?' && !typing) {
        e.preventDefault()
        setShowShortcuts((v) => !v)
        return
      }
      if (e.key === '/' && !typing && view === 'projects') {
        e.preventDefault()
        searchInputRef.current?.focus()
        return
      }
      if (e.key === 'Escape') {
        setPreviewProject(null)
        setUpdatesOpen(false)
        setShowShortcuts(false)
        return
      }
      if (typing || view !== 'projects' || !summaries.length) return
      if (e.key === 'j') {
        e.preventDefault()
        setFocusedIndex((i) => Math.min(summaries.length - 1, i + 1))
      } else if (e.key === 'k') {
        e.preventDefault()
        setFocusedIndex((i) => Math.max(0, i - 1))
      } else if (e.key === 'Enter' && focusedIndex >= 0 && summaries[focusedIndex]) {
        navigate(`/operations/projects/${summaries[focusedIndex].id}`)
      } else if (e.key === ' ' && focusedIndex >= 0 && summaries[focusedIndex]) {
        e.preventDefault()
        setUpdatesOpen(false)
        setPreviewProject(summaries[focusedIndex])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, summaries, focusedIndex, navigate])

  const closeNew = () => {
    setShowNew(false)
    setPrefill({})
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('sourceType')
        next.delete('sourceId')
        return next
      },
      { replace: true },
    )
  }

  async function respondInvitation(
    invitation: ProjectInvitation,
    action: 'accept' | 'decline',
  ) {
    setInvitationBusy(true)
    setError('')
    try {
      await operationsRequest(
        `/projects/${encodeURIComponent(invitation.projectId)}/team/${action}`,
        {
          method: 'POST',
          body: JSON.stringify({ revision: invitation.revision }),
        },
      )
      toast.success(
        action === 'accept'
          ? `Joined ${invitation.projectName}`
          : 'Invitation declined',
      )
      if (
        action === 'accept' &&
        !management &&
        !assistant &&
        scope !== 'shared'
      ) {
        setScope('shared')
      } else {
        await reloadAll()
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setInvitationBusy(false)
    }
  }

  const openPostUpdate = (p: ProjectSummary) => {
    setUpdateTarget({
      id: p.id,
      name: p.propertyAddress || p.name,
      health: p.health,
      statsText: `${p.doneTasks} of ${p.totalTasks} tasks done${p.overdueCount > 0 ? ` · ${p.overdueCount} overdue` : ''}`,
    })
  }

  const inboxCount =
    invitations.length + stats.returnedToMe + (assistant ? 0 : stats.waitingReview)

  const boardStages = PROJECT_STAGES.filter((s) => s !== 'Completed')

  return (
    <Layout title="Projects">
      <div className={`ops ${updatesOpen || previewProject ? 'ops-with-drawer' : ''}`}>
        <div className="ops-main-col">
          <header className="ops-page-head">
            <div>
              <h1>Projects</h1>
              <p>
                Keep every active listing moving — tasks, reviews, and team
                updates in one place.
              </p>
            </div>
            <div className="ops-actions">
              <button
                type="button"
                className={updatesOpen ? 'ops-btn-active' : ''}
                onClick={() => {
                  setPreviewProject(null)
                  setUpdatesOpen((v) => !v)
                }}
              >
                <Megaphone size={15} />
                Latest updates
                {stats.staleCount > 0 && (
                  <span className="ops-count-badge warn">
                    {stats.staleCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                className="ops-icon-btn"
                title="Keyboard shortcuts (?)"
                aria-label="Keyboard shortcuts"
                onClick={() => setShowShortcuts(true)}
              >
                <HelpCircle size={16} />
              </button>
              {!assistant && (
                <button
                  type="button"
                  className="ops-primary"
                  onClick={() => setShowNew(true)}
                >
                  <Plus size={16} /> New project
                </button>
              )}
            </div>
          </header>

          <ErrorNotice error={error} retry={() => void reloadAll()} />

          <ModuleTipBanner
            tipId="projects_hub_v2"
            title="Welcome to the redesigned Projects hub"
            message="Switch between Projects, My Tasks, Needs Review, and Inbox below — or click Update on any project to post a quick 10-second status check-in."
          />

          {invitations.length > 0 && (
            <section
              className="ops-panel ops-invitations"
              aria-label="Project invitations"
            >
              <div className="ops-section-heading compact">
                <h2>
                  You have {invitations.length} project invitation
                  {invitations.length === 1 ? '' : 's'}
                </h2>
              </div>
              {invitations.map((invitation) => (
                <div className="ops-team-row" key={invitation.projectId}>
                  <div>
                    <strong>{invitation.projectName}</strong>
                    <p className="ops-hint">
                      Invited by {invitation.invitedBy} · expires{' '}
                      {formatDate(invitation.expiresAt)}
                    </p>
                  </div>
                  <div className="ops-actions">
                    <button
                      type="button"
                      className="ops-primary ops-btn-sm"
                      disabled={invitationBusy}
                      onClick={() =>
                        void respondInvitation(invitation, 'accept')
                      }
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="ops-btn-sm"
                      disabled={invitationBusy}
                      onClick={() =>
                        void respondInvitation(invitation, 'decline')
                      }
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <div className="ops-kpi-strip" role="region" aria-label="Project summary">
            <button
              type="button"
              className={`ops-kpi-card ${view === 'projects' && !healthFilter && statusFilter === 'active' ? 'active' : ''}`}
              onClick={() => {
                setView('projects')
                setStatusFilter('active')
                setHealthFilter('')
                setStageFilter('')
              }}
            >
              <span className="ops-kpi-icon">
                <ClipboardList size={16} />
              </span>
              <strong>{stats.activeProjects}</strong>
              <span>Active projects</span>
            </button>

            <button
              type="button"
              className={`ops-kpi-card ${stats.needsAttention > 0 ? 'tone-warn' : ''} ${view === 'projects' && healthFilter === 'needs_attention' ? 'active' : ''}`}
              onClick={() => {
                setView('projects')
                setStatusFilter('active')
                setHealthFilter(
                  healthFilter === 'needs_attention' ? '' : 'needs_attention',
                )
              }}
            >
              <span className="ops-kpi-icon">
                <AlertTriangle size={16} />
              </span>
              <strong>{stats.needsAttention}</strong>
              <span>Needs attention</span>
            </button>

            <button
              type="button"
              className={`ops-kpi-card ${stats.overdueTasks > 0 ? 'tone-danger' : ''}`}
              onClick={() => setView('mine')}
            >
              <span className="ops-kpi-icon">
                <Clock3 size={16} />
              </span>
              <strong>{stats.overdueTasks}</strong>
              <span>Overdue tasks</span>
            </button>

            {!assistant && (
              <button
                type="button"
                className={`ops-kpi-card ${stats.waitingReview > 0 ? 'tone-info' : ''} ${view === 'review' ? 'active' : ''}`}
                onClick={() => setView('review')}
              >
                <span className="ops-kpi-icon">
                  <CheckCircle2 size={16} />
                </span>
                <strong>{stats.waitingReview}</strong>
                <span>Waiting review</span>
              </button>
            )}

            <button
              type="button"
              className={`ops-kpi-card ${view === 'mine' ? 'active' : ''}`}
              onClick={() => setView('mine')}
            >
              <span className="ops-kpi-icon">
                <CalendarDays size={16} />
              </span>
              <strong>{stats.dueToday}</strong>
              <span>My tasks due today</span>
            </button>
          </div>

          <section className="ops-panel ops-hub-panel">
            <div className="ops-hub-toolbar">
              <div className="ops-tabs inline" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'projects'}
                  className={view === 'projects' ? 'active' : ''}
                  onClick={() => setView('projects')}
                >
                  Projects <small>{totalProjects}</small>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'mine'}
                  className={view === 'mine' ? 'active' : ''}
                  onClick={() => setView('mine')}
                >
                  My Tasks
                  {stats.returnedToMe > 0 && (
                    <small className="danger">{stats.returnedToMe}</small>
                  )}
                </button>
                {!assistant && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={view === 'review'}
                    className={view === 'review' ? 'active' : ''}
                    onClick={() => setView('review')}
                  >
                    Needs Review <small>{stats.waitingReview}</small>
                  </button>
                )}
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'inbox'}
                  className={view === 'inbox' ? 'active' : ''}
                  onClick={() => setView('inbox')}
                >
                  <Inbox size={14} /> Inbox
                  {inboxCount > 0 && <small>{inboxCount}</small>}
                </button>
              </div>

              {view === 'projects' && (
                <div className="ops-actions">
                  <label className="ops-search compact">
                    <Search size={14} />
                    <input
                      ref={searchInputRef}
                      aria-label="Search projects"
                      placeholder="Search address, client, lead… (/)"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>

                  {management ? (
                    <select
                      aria-label="Filter by lead"
                      value={agentId}
                      onChange={(e) => setAgentId(e.target.value)}
                    >
                      <option value="">All leads</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  ) : !assistant ? (
                    <div className="ops-segmented">
                      <button
                        type="button"
                        className={scope === 'mine' ? 'active' : ''}
                        onClick={() => setScope('mine')}
                      >
                        Mine
                      </button>
                      <button
                        type="button"
                        className={scope === 'shared' ? 'active' : ''}
                        onClick={() => setScope('shared')}
                      >
                        Shared
                      </button>
                      <button
                        type="button"
                        className={scope === 'all' ? 'active' : ''}
                        onClick={() => setScope('all')}
                      >
                        All
                      </button>
                    </div>
                  ) : null}

                  <select
                    aria-label="Sort projects"
                    value={sort}
                    onChange={(e) =>
                      setSort(
                        e.target.value as 'risk' | 'updated' | 'due' | 'name',
                      )
                    }
                  >
                    <option value="risk">Needs attention first</option>
                    <option value="updated">Recently updated</option>
                    <option value="due">Target date</option>
                    <option value="name">Address A–Z</option>
                  </select>

                  <div className="ops-segmented" role="group" aria-label="Layout view">
                    <button
                      type="button"
                      className={layoutMode === 'table' ? 'active' : ''}
                      onClick={() => setLayoutMode('table')}
                      title="Table view"
                    >
                      <Table2 size={14} /> Table
                    </button>
                    <button
                      type="button"
                      className={layoutMode === 'cards' ? 'active' : ''}
                      onClick={() => setLayoutMode('cards')}
                      title="Card view"
                    >
                      <LayoutGrid size={14} /> Cards
                    </button>
                    <button
                      type="button"
                      className={layoutMode === 'board' ? 'active' : ''}
                      onClick={() => setLayoutMode('board')}
                      title="Stage board"
                    >
                      <Kanban size={14} /> Board
                    </button>
                  </div>
                </div>
              )}
            </div>

            {view === 'projects' && (
              <div className="ops-filter-bar">
                <div className="ops-filter-pills">
                  <button
                    type="button"
                    className={`ops-filter-pill ${statusFilter === 'active' && !healthFilter && scope !== 'unresolved' ? 'active' : ''}`}
                    onClick={() => {
                      setStatusFilter('active')
                      setHealthFilter('')
                      if (scope === 'unresolved') setScope('all')
                    }}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    className={`ops-filter-pill ${healthFilter === 'needs_attention' ? 'active' : ''}`}
                    onClick={() =>
                      setHealthFilter(
                        healthFilter === 'needs_attention'
                          ? ''
                          : 'needs_attention',
                      )
                    }
                  >
                    Needs attention
                  </button>
                  <button
                    type="button"
                    className={`ops-filter-pill ${healthFilter === 'mls_soon' ? 'active' : ''}`}
                    onClick={() =>
                      setHealthFilter(
                        healthFilter === 'mls_soon' ? '' : 'mls_soon',
                      )
                    }
                  >
                    MLS due soon
                  </button>
                  <button
                    type="button"
                    className={`ops-filter-pill ${healthFilter === 'stale' ? 'active' : ''}`}
                    onClick={() =>
                      setHealthFilter(healthFilter === 'stale' ? '' : 'stale')
                    }
                  >
                    Needs update ({stats.staleCount})
                  </button>
                  <button
                    type="button"
                    className={`ops-filter-pill ${statusFilter === 'all' && !healthFilter ? 'active' : ''}`}
                    onClick={() => {
                      setStatusFilter('all')
                      setHealthFilter('')
                    }}
                  >
                    Include completed
                  </button>
                  {management && stats.unresolvedOwnerCount > 0 && (
                    <button
                      type="button"
                      className={`ops-filter-pill warn ${scope === 'unresolved' ? 'active' : ''}`}
                      onClick={() => {
                        setAgentId('')
                        setScope(scope === 'unresolved' ? 'all' : 'unresolved')
                      }}
                    >
                      Needs owner ({stats.unresolvedOwnerCount})
                    </button>
                  )}
                </div>

                <select
                  aria-label="Filter by stage"
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value)}
                >
                  <option value="">All stages</option>
                  {PROJECT_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {view === 'projects' && (
              <>
                {loading && !summaries.length ? (
                  <p className="ops-empty">Loading projects…</p>
                ) : !summaries.length ? (
                  query.trim() || stageFilter || healthFilter ? (
                    <EmptyState
                      icon={Search}
                      tone="filtered"
                      title="No projects match these filters"
                      description="Clear your search or filter pills to see all accessible projects."
                      ctaLabel="Clear filters"
                      onCTA={() => {
                        setQuery('')
                        setStageFilter('')
                        setHealthFilter('')
                        setStatusFilter('active')
                      }}
                      className="border-0"
                    />
                  ) : (
                    <EmptyState
                      icon={ClipboardList}
                      title={
                        assistant
                          ? 'No accepted project invitations yet'
                          : 'Start your first listing project'
                      }
                      description={
                        assistant
                          ? 'Once an agent or broker invites you to a project and you accept, it will appear here right away.'
                          : 'Organize listing prep, MLS compliance, social posts, and broker approvals in one clear timeline.'
                      }
                      highlights={
                        assistant
                          ? undefined
                          : [
                              '5-item MLS checklist built in',
                              '21-day social plan auto-dated',
                              '1-click broker review queue',
                            ]
                      }
                      ctaLabel={assistant ? 'Check Inbox' : 'Start your first project'}
                      onCTA={
                        assistant
                          ? () => setView('inbox')
                          : () => setShowNew(true)
                      }
                      className="border-0"
                    />
                  )
                ) : layoutMode === 'table' ? (
                  <div className="ops-table-wrap">
                    <table className="ops-table ops-portfolio-table">
                      <thead>
                        <tr>
                          <th>Project</th>
                          <th>Status</th>
                          <th>Stage</th>
                          <th>Lead</th>
                          <th>Progress &amp; Alerts</th>
                          <th>Next task</th>
                          <th style={{ width: 132 }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summaries.map((p, idx) => (
                          <tr
                            key={p.id}
                            className={`${focusedIndex === idx ? 'focused' : ''} ${previewProject?.id === p.id ? 'selected' : ''}`}
                            onClick={() => setFocusedIndex(idx)}
                          >
                            <td>
                              <Link
                                to={`/operations/projects/${p.id}`}
                                className="ops-project-cell"
                              >
                                <ProjectThumb
                                  url={p.heroPhotoUrl}
                                  alt={p.propertyAddress || p.name}
                                  size="sm"
                                />
                                <div className="ops-project-cell-text">
                                  <strong>
                                    {p.propertyAddress || p.name}
                                  </strong>
                                  <small>
                                    {p.clientName || 'Client not linked'}
                                  </small>
                                </div>
                              </Link>
                            </td>

                            <td>
                              <div className="ops-status-cell">
                                <HealthBadge
                                  health={p.health}
                                  stale={p.isStaleUpdate}
                                  compact
                                />
                                <small>
                                  {formatRelativeAge(p.lastUpdateAt)}
                                </small>
                              </div>
                            </td>

                            <td>
                              <span className="ops-stage-pill">
                                {p.currentStage}
                              </span>
                            </td>

                            <td>
                              <div className="ops-lead-cell">
                                <span>{p.owner || 'Needs owner'}</span>
                                {p.acceptedTeamCount > 0 && (
                                  <small>+{p.acceptedTeamCount} team</small>
                                )}
                              </div>
                            </td>

                            <td>
                              <div className="ops-progress-cell">
                                <div className="ops-mini-bar">
                                  <div className="ops-bar-track">
                                    <i style={{ width: `${p.completion}%` }} />
                                  </div>
                                  <span>
                                    {p.doneTasks}/{p.totalTasks}
                                  </span>
                                </div>
                                <div className="ops-exception-pills">
                                  {p.overdueCount > 0 && (
                                    <span className="ops-chip ops-chip-danger">
                                      {p.overdueCount} overdue
                                    </span>
                                  )}
                                  {p.reviewCount > 0 && (
                                    <span className="ops-chip ops-chip-info">
                                      {p.reviewCount} review
                                    </span>
                                  )}
                                  {p.mlsUrgentCount > 0 && (
                                    <span className="ops-chip ops-chip-warn">
                                      MLS due
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td>
                              {p.nextTask ? (
                                <Link
                                  to={`/operations/projects/${p.id}?task=${p.nextTask.id}`}
                                  className="ops-next-cell"
                                >
                                  <span>{p.nextTask.title}</span>
                                  <small>
                                    {p.nextTask.dueDate
                                      ? formatDate(dateOnly(p.nextTask.dueDate))
                                      : 'No date'}
                                  </small>
                                </Link>
                              ) : (
                                <span className="ops-hint">All tasks done</span>
                              )}
                            </td>

                            <td>
                              <div className="ops-row-actions">
                                <button
                                  type="button"
                                  className="ops-icon-btn"
                                  title="Quick preview (Space)"
                                  aria-label={`Quick preview ${p.propertyAddress || p.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setUpdatesOpen(false)
                                    setPreviewProject(p)
                                  }}
                                >
                                  <Eye size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="ops-btn-xs"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    openPostUpdate(p)
                                  }}
                                >
                                  Update
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : layoutMode === 'cards' ? (
                  <div className="ops-project-grid">
                    {summaries.map((p) => (
                      <article className="ops-project-card" key={p.id}>
                        <div className="ops-card-header">
                          <ProjectThumb
                            url={p.heroPhotoUrl}
                            alt={p.propertyAddress || p.name}
                            size="md"
                          />
                          <div className="ops-card-title-block">
                            <HealthBadge
                              health={p.health}
                              stale={p.isStaleUpdate}
                              compact
                            />
                            <Link to={`/operations/projects/${p.id}`}>
                              <h2>{p.propertyAddress || p.name}</h2>
                            </Link>
                            <small>
                              {p.clientName || 'Client not linked'} ·{' '}
                              {p.owner || 'Needs owner'}
                            </small>
                          </div>
                        </div>

                        <div className="ops-card-meta-row">
                          <span className="ops-stage-pill">
                            {p.currentStage}
                          </span>
                          <span className="ops-hint">
                            {p.doneTasks}/{p.totalTasks} tasks ({p.completion}%)
                          </span>
                        </div>
                        <div className="ops-bar-track">
                          <i style={{ width: `${p.completion}%` }} />
                        </div>

                        {p.latestUpdate ? (
                          <p className="ops-card-update">
                            “{p.latestUpdate.summary.slice(0, 100)}
                            {p.latestUpdate.summary.length > 100 ? '…' : ''}”
                            <small>
                              {' '}
                              — {formatRelativeAge(p.latestUpdate.createdAt)}
                            </small>
                          </p>
                        ) : p.nextTask ? (
                          <div className="ops-card-next">
                            <small>NEXT TASK</small>
                            <strong>{p.nextTask.title}</strong>
                            <span>
                              {p.nextTask.dueDate
                                ? formatDate(dateOnly(p.nextTask.dueDate))
                                : 'No date set'}
                            </span>
                          </div>
                        ) : null}

                        <div className="ops-card-footer">
                          <div className="ops-exception-pills">
                            {p.overdueCount > 0 && (
                              <span className="ops-chip ops-chip-danger">
                                {p.overdueCount} overdue
                              </span>
                            )}
                            {p.reviewCount > 0 && (
                              <span className="ops-chip ops-chip-info">
                                {p.reviewCount} review
                              </span>
                            )}
                          </div>
                          <div className="ops-actions">
                            <button
                              type="button"
                              className="ops-btn-xs"
                              onClick={() => openPostUpdate(p)}
                            >
                              Update
                            </button>
                            <Link
                              className="ops-btn-xs ops-btn-primary-soft"
                              to={`/operations/projects/${p.id}`}
                            >
                              Open <ArrowUpRight size={13} />
                            </Link>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="ops-board ops-portfolio-board">
                    {boardStages.map((stage) => {
                      const stageProjects = summaries.filter(
                        (p) => p.currentStage === stage,
                      )
                      return (
                        <div key={stage} className="ops-board-col">
                          <div className="ops-board-col-head">
                            <strong>{stage}</strong>
                            <span>{stageProjects.length}</span>
                          </div>
                          <div className="ops-board-cards">
                            {stageProjects.map((p) => (
                              <Link
                                key={p.id}
                                to={`/operations/projects/${p.id}`}
                                className="ops-board-card"
                              >
                                <div className="ops-board-card-top">
                                  <HealthBadge
                                    health={p.health}
                                    stale={p.isStaleUpdate}
                                    compact
                                  />
                                  <small>{p.completion}%</small>
                                </div>
                                <strong>{p.propertyAddress || p.name}</strong>
                                <small>{p.owner || 'Needs owner'}</small>
                                <div className="ops-exception-pills">
                                  {p.overdueCount > 0 && (
                                    <span className="ops-chip ops-chip-danger">
                                      {p.overdueCount} overdue
                                    </span>
                                  )}
                                  {p.reviewCount > 0 && (
                                    <span className="ops-chip ops-chip-info">
                                      {p.reviewCount} review
                                    </span>
                                  )}
                                </div>
                              </Link>
                            ))}
                            {!stageProjects.length && (
                              <p className="ops-board-empty">No projects</p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {hasMore && (
                  <div className="ops-load-more">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void loadPortfolio(summaries.length)}
                    >
                      {loadingMore
                        ? 'Loading more…'
                        : `Load more projects (${summaries.length} of ${totalProjects})`}
                    </button>
                  </div>
                )}
              </>
            )}

            {view === 'mine' && (
              <MyTasksView
                items={myWorkItems}
                loading={tabLoading}
                onReload={reloadAll}
              />
            )}

            {view === 'review' && !assistant && (
              <ReviewQueueView
                items={reviewItems}
                loading={tabLoading}
                onReload={reloadAll}
              />
            )}

            {view === 'inbox' && (
              <InboxView
                items={inboxItems}
                loading={tabLoading}
                onRespondInvite={respondInvitation}
                invitationBusy={invitationBusy}
                onOpenReview={() => setView('review')}
              />
            )}
          </section>
        </div>

        <LatestUpdatesDrawer
          open={updatesOpen}
          pulse={pulse}
          loading={loading}
          onClose={() => setUpdatesOpen(false)}
          onRefresh={reloadPulse}
          onPostUpdateFor={(target) => setUpdateTarget(target)}
        />

        <ProjectQuickPreview
          summary={previewProject}
          onClose={() => setPreviewProject(null)}
          onPostUpdate={openPostUpdate}
        />

        {updateTarget && (
          <PostUpdateModal
            projectId={updateTarget.id}
            projectName={updateTarget.name}
            initialHealth={updateTarget.health}
            statsText={updateTarget.statsText}
            onClose={() => setUpdateTarget(null)}
            onPosted={async () => {
              toast.success('Project update posted')
              await reloadAll()
            }}
          />
        )}

        {showShortcuts && (
          <KeyboardShortcutsModal onClose={() => setShowShortcuts(false)} />
        )}

        {showNew && members.length > 0 && (
          <NewProjectModal
            onClose={closeNew}
            prefill={prefill}
            onCreated={(project) =>
              navigate(`/operations/projects/${project.id}`)
            }
            defaultOwnerId={user?.id || ''}
            members={members}
          />
        )}
      </div>
    </Layout>
  )
}

export function OperationsProjectDetailPage() {
  const { formatDate } = useWorkspaceDateTime()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [sharedSaving, setSharedSaving] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const [params, setParams] = useSearchParams()
  const [project, setProject] = useState<ProjectRecord | null>(null)
  const [members, setMembers] = useState<OperationsMember[]>([])
  const [pendingInvites, setPendingInvites] = useState<ProjectTeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [tab, setTab] = useState<
    'overview' | 'tasks' | 'calendar' | 'assets' | 'activity'
  >('overview')
  const [task, setTask] = useState<ProjectTask | null>(null)
  const [settings, setSettings] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  const [postUpdateOpen, setPostUpdateOpen] = useState(false)

  const reload = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError('')
    try {
      const [p, m, teamData] = await Promise.all([
        loadProject(id),
        loadMembers(id),
        operationsRequest<{ members: ProjectTeamMember[] }>(
          `/projects/${encodeURIComponent(id)}/team`,
        ).catch(() => ({ members: [] })),
      ])
      setProject(p)
      setMembers(m)
      setPendingInvites(
        (teamData.members || []).filter((mem) => mem.state === 'pending'),
      )
    } catch (e) {
      setProject(null)
      setTask(null)
      setSettings(false)
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [id])

  const currentId = useRef(id)
  currentId.current = id

  const refreshQuiet = useCallback(async () => {
    if (!id) return
    try {
      const [next, team] = await Promise.all([loadProject(id), loadMembers(id)])
      if (currentId.current !== id) return
      setProject((old) => (!old || next.version >= old.version ? next : old))
      setMembers(team)
      setRefreshError('')
    } catch (e) {
      if (currentId.current === id) {
        if (
          e instanceof OperationsError &&
          [401, 403, 404].includes(e.status)
        ) {
          setError(e.message)
          setProject(null)
          setTask(null)
        } else {
          setRefreshError(
            'Live refresh paused. Your open work is kept safely.',
          )
        }
      }
    }
  }, [id])

  const accessEnded = useCallback(() => {
    setError('Project access changed. Reload to check your current permissions.')
    setProject(null)
    setTask(null)
    setTeamOpen(false)
    setSettings(false)
  }, [])

  const live = useProjectLive(
    project?.id,
    () => void refreshQuiet(),
    accessEnded,
  )

  const acceptCanonicalTask = (next: ProjectTask, version?: number) =>
    setProject((old) =>
      old && (!version || version >= old.version)
        ? {
            ...old,
            version: version || old.version,
            tasks: old.tasks.map((t) => (t.id === next.id ? next : t)),
          }
        : old,
    )

  useEffect(() => {
    setProject(null)
    setTask(null)
    void reload()
  }, [reload])

  useEffect(() => {
    const taskId = params.get('task')
    if (project && taskId) {
      const found = project.tasks.find((t) => t.id === taskId)
      if (found) setTask(found)
      setParams({}, { replace: true })
    }
  }, [project, params, setParams])

  async function commit(next: ProjectRecord) {
    if (saving.current) return false
    saving.current = true
    setBusy(true)
    setError('')
    try {
      setProject(await saveProject(next))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function persistTask(
    nextTask: ProjectTask,
    expected?: ProjectTask | null,
    sharedFields: string[] = [],
    expectedAssets: ProjectAsset[] = [],
  ) {
    if (!project || saving.current) return false
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const saved = await saveTask(
        project.id,
        nextTask,
        expected === undefined
          ? project.tasks.find((t) => t.id === nextTask.id) || null
          : expected,
        sharedFields,
        expectedAssets,
      )
      setProject((old) => (old && old.version > saved.version ? old : saved))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function comment(
    message: string,
    taskId = '',
    options?: { parentCommentId?: string; kind?: 'comment' | 'change_request' | 'update_reply' | 'system' },
  ) {
    if (!project || saving.current) return false
    saving.current = true
    setBusy(true)
    setError('')
    try {
      setProject(await appendComment(project.id, message, taskId, options))
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  function openEvent(event: OperationCalendarEvent) {
    if (event.taskId) {
      const found = project?.tasks.find((t) => t.id === event.taskId)
      if (found) setTask(found)
    } else if (project?.capabilities?.manage) setSettings(true)
  }

  async function move(event: OperationCalendarEvent, date: string) {
    if (!project || busy) return
    const original = project.tasks.find((t) => t.id === event.taskId)
    if (!original) return
    const dependents = project.tasks.filter((t) => t.blockedBy === original.id)
    if (dependents.length) {
      setTask({
        ...original,
        [event.kind === 'publication' ? 'publishDate' : 'dueDate']: date,
      })
      return
    }
    await persistTask({
      ...original,
      [event.kind === 'publication' ? 'publishDate' : 'dueDate']: date,
    })
  }

  async function quickApprove(targetTask: ProjectTask) {
    if (!project || busy) return
    setBusy(true)
    try {
      const updated = await decideTaskReview(
        project.id,
        targetTask.id,
        'approve',
        targetTask,
        project.assets,
      )
      setProject(updated)
      toast.success(`Approved "${targetTask.title}"`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const today = toDateKey(new Date())
  const openTasks = useMemo(
    () => (project ? project.tasks.filter((t) => t.status !== 'done') : []),
    [project],
  )
  const doneCount = project ? project.tasks.length - openTasks.length : 0
  const percent = project ? projectCompletion(project) : 0
  const heroUrl = project ? projectHeroPhoto(project.assets) : ''
  const latestUpdate = project?.updates?.[0] || null

  if (loading)
    return (
      <Layout title="Projects">
        <div className="ops">
          <p className="ops-empty">Loading project…</p>
        </div>
      </Layout>
    )

  if (!project)
    return (
      <Layout title="Projects">
        <div className="ops">
          <Link className="ops-back" to="/operations">
            <ArrowLeft size={15} /> Back to Projects
          </Link>
          <ErrorNotice
            error={error || 'Project not found'}
            retry={() => void reload()}
          />
        </div>
      </Layout>
    )

  const returnedTasks = openTasks.filter((t) => t.status === 'changes_required')
  const reviewTasks = openTasks.filter((t) => t.status === 'in_review')
  const overdueTasks = openTasks.filter(
    (t) =>
      isOverdue(t, today) &&
      t.status !== 'in_review' &&
      t.status !== 'changes_required',
  )
  const upNextTasks = [...openTasks]
    .filter(
      (t) =>
        t.status !== 'in_review' &&
        t.status !== 'changes_required' &&
        !isOverdue(t, today),
    )
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
    .slice(0, 6)

  const canApproveTask = (t: ProjectTask) =>
    user?.role !== 'assistant' &&
    (['admin', 'broker'].includes(user?.role || '') ||
      t.approverId === user?.id)

  const collaborators = members.filter(
    (m) =>
      m.id !== project.ownerUserId &&
      !!project.workflow.collaboratorIds?.includes(m.id),
  )

  async function applyProcedure(phase: ProjectStage, anchor: string) {
    const additions = buildProcedure(
      phase,
      anchor,
      project!.owner,
      project!.tasks,
      project!.workflow.launchDate,
      project!.workflow,
    )
    const saved = await commit({
      ...project!,
      tasks: [...project!.tasks, ...additions],
    })
    if (saved) setSettings(false)
    return saved
  }

  return (
    <Layout title="Projects">
      <div className={`ops ${task ? 'ops-with-drawer' : ''}`}>
        <div className="ops-main-col">
          <div className="ops-breadcrumb-bar">
            <Link className="ops-back" to="/operations">
              <ArrowLeft size={14} /> Projects
            </Link>
            <LiveProjectPresence live={live} saving={busy || sharedSaving} />
          </div>

          <header className="ops-detail-header">
            <div className="ops-detail-title">
              <ProjectThumb
                url={heroUrl}
                alt={project.propertyAddress || project.name}
                size="lg"
              />
              <div>
                <div className="ops-detail-badges">
                  <HealthBadge
                    health={normalizeProjectHealth(project.health)}
                  />
                  <span className="ops-stage-pill">{project.currentStage}</span>
                  <span className="ops-pill">{project.status}</span>
                </div>
                <h1>{project.propertyAddress || project.name}</h1>
                <p>
                  {project.clientName || 'Client not linked'} · Lead:{' '}
                  <b>{project.owner || 'Unassigned'}</b>
                  {project.signedDate &&
                    ` · Signed ${formatDate(dateOnly(project.signedDate))}`}
                </p>
              </div>
            </div>

            <div className="ops-actions">
              <button
                type="button"
                onClick={() => setPostUpdateOpen(true)}
              >
                <Megaphone size={15} /> Post update
              </button>
              <button
                type="button"
                className="ops-primary"
                disabled={busy}
                onClick={() =>
                  setTask(
                    newTask(
                      '',
                      project.currentStage === 'Completed'
                        ? 'Closed'
                        : project.currentStage,
                    ),
                  )
                }
              >
                <Plus size={15} /> New task
              </button>
              {project.capabilities?.manage && (
                <button
                  type="button"
                  className="ops-icon-btn"
                  title="Project settings"
                  aria-label="Project settings"
                  onClick={() => setSettings(true)}
                >
                  <Settings size={16} />
                </button>
              )}
            </div>
          </header>

          <ErrorNotice
            error={error || refreshError}
            retry={() => void reload()}
          />

          <div className="ops-stage-progress-bar">
            <div className="ops-stage-steps">
              {PROJECT_STAGES.map((stage, index) => {
                const currentIdx = PROJECT_STAGES.indexOf(project.currentStage)
                const state =
                  index < currentIdx
                    ? 'done'
                    : index === currentIdx
                      ? 'active'
                      : 'upcoming'
                return (
                  <div key={stage} className={`ops-stage-step ${state}`}>
                    <span>{index + 1}</span>
                    <b>{stage}</b>
                  </div>
                )
              })}
            </div>
            <div className="ops-stage-pct">
              <strong>
                {doneCount}/{project.tasks.length}
              </strong>
              <span>{percent}% done</span>
            </div>
          </div>

          <div className="ops-detail-grid">
            <div className="ops-detail-main">
              <div className="ops-tabs" role="tablist">
                {(
                  [
                    ['overview', 'Overview'],
                    ['tasks', `Tasks (${openTasks.length} open)`],
                    ['calendar', 'Calendar'],
                    ['assets', `Files & Links (${project.assets.length})`],
                    ['activity', 'Updates & Activity'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    className={tab === key ? 'active' : ''}
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {tab === 'overview' && (
                <div className="ops-overview-stack">
                  <section className="ops-panel ops-latest-update-card">
                    <div className="ops-section-heading compact">
                      <div className="ops-inline-flex">
                        <HealthBadge
                          health={normalizeProjectHealth(
                            latestUpdate?.health || project.health,
                          )}
                        />
                        <h3>Latest project update</h3>
                      </div>
                      <button
                        type="button"
                        className="ops-btn-xs"
                        onClick={() => setPostUpdateOpen(true)}
                      >
                        <Send size={12} /> Post update
                      </button>
                    </div>
                    {latestUpdate ? (
                      <>
                        <p className="ops-prewrap">{latestUpdate.summary}</p>
                        <small className="ops-hint">
                          Posted by <b>{latestUpdate.authorName}</b> ·{' '}
                          {formatRelativeAge(latestUpdate.createdAt)}
                        </small>
                      </>
                    ) : (
                      <p className="ops-hint">
                        No update posted yet. Click <b>Post update</b> to let
                        everyone know whether this project is on track or needs
                        help.
                      </p>
                    )}
                  </section>

                  <section className="ops-panel">
                    <div className="ops-section-heading">
                      <div>
                        <h2>Needs attention now</h2>
                        <p>
                          Returned work, review requests, overdue items, and what
                          comes next.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="ops-btn-sm"
                        onClick={() => setTab('tasks')}
                      >
                        All tasks ({project.tasks.length}){' '}
                        <ArrowUpRight size={14} />
                      </button>
                    </div>

                    {returnedTasks.length +
                      reviewTasks.length +
                      overdueTasks.length +
                      upNextTasks.length ===
                    0 ? (
                      <div className="ops-empty compact">
                        <CheckCircle2 size={24} />
                        <strong>All tasks are complete!</strong>
                        <p>
                          Review the project outcome in Settings when you&apos;re
                          ready to close it out.
                        </p>
                      </div>
                    ) : (
                      <div className="ops-attention-groups">
                        {returnedTasks.length > 0 && (
                          <div className="ops-att-group">
                            <span className="ops-att-label danger">
                              Needs changes ({returnedTasks.length})
                            </span>
                            {returnedTasks.map((t) => (
                              <div key={t.id} className="ops-overview-task-row">
                                <button
                                  type="button"
                                  className="ops-overview-task-btn"
                                  onClick={() => setTask(t)}
                                >
                                  <strong>{t.title}</strong>
                                  <small>
                                    {t.owner || 'Unassigned'} ·{' '}
                                    {t.dueDate
                                      ? formatDate(dateOnly(t.dueDate))
                                      : 'No due date'}
                                  </small>
                                </button>
                                <TaskStatusBadge status={t.status} />
                              </div>
                            ))}
                          </div>
                        )}

                        {reviewTasks.length > 0 && (
                          <div className="ops-att-group">
                            <span className="ops-att-label info">
                              Waiting for review ({reviewTasks.length})
                            </span>
                            {reviewTasks.map((t) => (
                              <div key={t.id} className="ops-overview-task-row">
                                <button
                                  type="button"
                                  className="ops-overview-task-btn"
                                  onClick={() => setTask(t)}
                                >
                                  <strong>{t.title}</strong>
                                  <small>
                                    {t.owner || 'Unassigned'} ·{' '}
                                    {t.dueDate
                                      ? formatDate(dateOnly(t.dueDate))
                                      : 'No due date'}
                                  </small>
                                </button>
                                <div className="ops-actions">
                                  {canApproveTask(t) && (
                                    <button
                                      type="button"
                                      className="ops-btn-approve ops-btn-xs"
                                      disabled={busy}
                                      onClick={() => void quickApprove(t)}
                                    >
                                      <Check size={12} /> Approve
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="ops-btn-xs"
                                    onClick={() => setTask(t)}
                                  >
                                    Review
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {overdueTasks.length > 0 && (
                          <div className="ops-att-group">
                            <span className="ops-att-label danger">
                              Overdue ({overdueTasks.length})
                            </span>
                            {overdueTasks.slice(0, 5).map((t) => (
                              <div key={t.id} className="ops-overview-task-row">
                                <button
                                  type="button"
                                  className="ops-overview-task-btn"
                                  onClick={() => setTask(t)}
                                >
                                  <strong>{t.title}</strong>
                                  <small className="ops-text-danger">
                                    Due {formatDate(dateOnly(t.dueDate))} ·{' '}
                                    {t.owner || 'Unassigned'}
                                  </small>
                                </button>
                                <TaskStatusBadge status={t.status} />
                              </div>
                            ))}
                          </div>
                        )}

                        {upNextTasks.length > 0 && (
                          <div className="ops-att-group">
                            <span className="ops-att-label">Up next</span>
                            {upNextTasks.map((t) => (
                              <div key={t.id} className="ops-overview-task-row">
                                <button
                                  type="button"
                                  className="ops-overview-task-btn"
                                  onClick={() => setTask(t)}
                                >
                                  <strong>{t.title}</strong>
                                  <small>
                                    {t.owner || 'Unassigned'} ·{' '}
                                    {t.dueDate
                                      ? formatDate(dateOnly(t.dueDate))
                                      : 'No due date'}
                                  </small>
                                </button>
                                <TaskStatusBadge status={t.status} />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  <MlsRequirementsPanel
                    project={project}
                    busy={busy}
                    onOpen={setTask}
                    onSettings={
                      project.capabilities?.manage
                        ? () => setSettings(true)
                        : undefined
                    }
                    onAdd={() =>
                      void commit({
                        ...project,
                        tasks: [
                          ...project.tasks,
                          ...buildMlsChecklist(
                            project.signedDate,
                            project.owner,
                            project.tasks,
                            project.workflow,
                          ),
                        ],
                      })
                    }
                  />
                </div>
              )}

              {tab === 'tasks' && (
                <ProjectTasksWorkspace
                  project={project}
                  members={members}
                  pendingInvites={pendingInvites}
                  peers={live.peers.filter((p) => p.id !== live.ownId)}
                  today={today}
                  busy={busy}
                  onOpenTask={setTask}
                  onQuickSaveTask={(next, expected) =>
                    persistTask(next, expected)
                  }
                  onBulkSaved={setProject}
                  onNewTask={(phase) =>
                    setTask(
                      newTask(
                        '',
                        phase ||
                          (project.currentStage === 'Completed'
                            ? 'Closed'
                            : project.currentStage),
                      ),
                    )
                  }
                  onOpenTeam={() => setTeamOpen(true)}
                />
              )}

              {tab === 'calendar' && (
                <OperationsCalendar
                  projects={[project]}
                  onOpen={openEvent}
                  onMove={(event, date) => void move(event, date)}
                />
              )}

              {tab === 'assets' && (
                <AssetsPanel project={project} busy={busy} onSave={commit} />
              )}

              {tab === 'activity' && (
                <ProjectActivityPanel
                  project={project}
                  members={members}
                  busy={busy}
                  onOpenTask={setTask}
                  onOpenPostUpdate={() => setPostUpdateOpen(true)}
                  onProjectUpdated={setProject}
                />
              )}
            </div>

            <aside className="ops-context-rail" aria-label="Project details">
              <ProjectConnections
                project={project}
                busy={busy}
                onSave={async (links) => {
                  if (saving.current) return false
                  saving.current = true
                  setBusy(true)
                  setError('')
                  try {
                    const result = await operationsRequest<{
                      project: ProjectRecord
                    }>(`/projects/${encodeURIComponent(project.id)}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        version: project.version,
                        ...links,
                      }),
                    })
                    setProject(normalizeProject(result.project))
                    return true
                  } catch (e) {
                    setError((e as Error).message)
                    return false
                  } finally {
                    saving.current = false
                    setBusy(false)
                  }
                }}
              />

              <section className="ops-panel ops-rail-card">
                <div className="ops-section-heading compact">
                  <h3>
                    <Users size={15} /> Project team
                  </h3>
                  <button
                    type="button"
                    className="ops-btn-xs"
                    onClick={() => setTeamOpen(true)}
                  >
                    {project.capabilities?.manage ? 'Manage' : 'View'}
                  </button>
                </div>
                <div className="ops-rail-team-list">
                  <div className="ops-rail-member">
                    <MemberIdentity
                      name={project.owner || 'Unassigned'}
                      id={project.ownerUserId}
                      members={members}
                    />
                    <span className="ops-chip ops-chip-subtle">Lead</span>
                  </div>
                  {collaborators.map((m) => (
                    <div key={m.id} className="ops-rail-member">
                      <MemberIdentity
                        name={m.name}
                        id={m.id}
                        members={members}
                      />
                      <span className="ops-hint">Teammate</span>
                    </div>
                  ))}
                  {pendingInvites.length > 0 && (
                    <p className="ops-hint">
                      {pendingInvites.length} pending invitation
                      {pendingInvites.length === 1 ? '' : 's'}
                    </p>
                  )}
                </div>
              </section>

              <section className="ops-panel ops-rail-card">
                <div className="ops-section-heading compact">
                  <h3>
                    <CalendarDays size={15} /> Key dates
                  </h3>
                  {project.capabilities?.manage && (
                    <button
                      type="button"
                      className="ops-btn-xs"
                      onClick={() => setSettings(true)}
                    >
                      Edit
                    </button>
                  )}
                </div>
                <dl className="ops-key-dates">
                  <div>
                    <dt>Signed</dt>
                    <dd>
                      {project.signedDate
                        ? formatDate(dateOnly(project.signedDate))
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Target launch</dt>
                    <dd>
                      {project.workflow.launchDate
                        ? formatDate(dateOnly(project.workflow.launchDate))
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Under contract</dt>
                    <dd>
                      {project.workflow.contractDate
                        ? formatDate(dateOnly(project.workflow.contractDate))
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Closing</dt>
                    <dd>
                      {project.workflow.closingDate
                        ? formatDate(dateOnly(project.workflow.closingDate))
                        : '—'}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="ops-panel ops-rail-card">
                <h3>Quick links</h3>
                <div className="ops-rail-links">
                  <Link to="/marketing/brand-marketing-hub">
                    Brand &amp; Marketing Hub <ArrowUpRight size={14} />
                  </Link>
                  <Link to="/next">
                    Seller Journeys <ArrowUpRight size={14} />
                  </Link>
                  <button
                    type="button"
                    className="ops-rail-link-btn"
                    onClick={() => downloadContentPlan(project)}
                  >
                    <Download size={14} /> Export social plan (CSV)
                  </button>
                </div>
              </section>
            </aside>
          </div>
        </div>

        {task && (
          <TaskDrawer
            key={task.id}
            task={project.tasks.find((t) => t.id === task.id) || task}
            live={live}
            onCanonicalTask={acceptCanonicalTask}
            onSharedPending={setSharedSaving}
            project={project}
            members={members}
            busy={busy}
            onClose={() => setTask(null)}
            onSave={async (next, expected, sharedFields, expectedAssets) => {
              const saved = await persistTask(
                next,
                expected,
                sharedFields,
                expectedAssets,
              )
              if (saved) setTask(null)
              return saved
            }}
            onComment={(message, options) => comment(message, task.id, options)}
            onProjectUpdated={setProject}
            onDelete={async () => {
              if (project.tasks.some((t) => t.blockedBy === task.id)) {
                setError(
                  'Remove dependent task links before deleting this task.',
                )
                return false
              }
              if (saving.current) return false
              saving.current = true
              setBusy(true)
              setError('')
              let saved = false
              try {
                setProject(
                  await removeTask(
                    project.id,
                    project.tasks.find((t) => t.id === task.id) || task,
                  ),
                )
                saved = true
              } catch (e) {
                setError((e as Error).message)
              } finally {
                saving.current = false
                setBusy(false)
              }
              if (saved) {
                toast.success('Task removed')
                setTask(null)
              }
              return saved
            }}
            error={error}
          />
        )}

        {postUpdateOpen && (
          <PostUpdateModal
            projectId={project.id}
            projectName={project.propertyAddress || project.name}
            initialHealth={normalizeProjectHealth(project.health)}
            statsText={`${doneCount} of ${project.tasks.length} tasks done`}
            onClose={() => setPostUpdateOpen(false)}
            onPosted={async () => {
              toast.success('Project update posted')
              await reload()
            }}
          />
        )}

        {teamOpen && (
          <ProjectTeam
            project={project}
            onClose={() => setTeamOpen(false)}
            onChanged={reload}
          />
        )}

        {settings && project.capabilities?.manage && (
          <ProjectSettings
            members={members}
            project={project}
            busy={busy}
            onClose={() => setSettings(false)}
            onSave={async (next) => {
              const saved = await commit(next)
              if (saved) {
                toast.success('Project settings saved')
                setSettings(false)
              }
              return saved
            }}
            onProcedure={applyProcedure}
            onDelete={async (confirmation) => {
              if (saving.current) return false
              saving.current = true
              setBusy(true)
              setError('')
              try {
                await deleteProject(project, confirmation)
                toast.success('Project deleted')
                navigate('/operations', { replace: true })
                return true
              } catch (e) {
                setError((e as Error).message)
                return false
              } finally {
                saving.current = false
                setBusy(false)
              }
            }}
            error={error}
          />
        )}
      </div>
    </Layout>
  )
}
