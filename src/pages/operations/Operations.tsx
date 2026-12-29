import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { ProjectConnections } from './ProjectConnections'
import { LiveProjectPresence } from './LiveProjectPresence'
import { useProjectLive, type LivePeer } from './useProjectLive'
import { ProjectTeam } from './ProjectTeam'
import { MemberIdentity } from './MemberIdentity'
import { AssetsPanel } from './AssetsPanel'
import { NewProjectModal } from './NewProjectModal'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Plus,
  Search,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { useAuth } from '@/context/AuthContext'
import {
  buildProcedure,
  buildMlsChecklist,
  dateOnly,
  isOverdue,
  newTask,
  PROJECT_STAGES,
  projectCompletion,
  STATUS_LABELS,
  taskBlocker,
  type OperationsMember,
  type ProjectInvitation,
  type ProjectRecord,
  type ProjectAsset,
  type ProjectStage,
  type ProjectTask,
} from '@/domain/operations'
import {
  downloadContentPlan,
  deleteProject,
  loadMembers,
  loadProject,
  loadProjects,
  saveProject,
  saveTask,
  removeTask,
  appendComment,
  normalizeProject,
  OperationsError,
  operationsRequest,
} from './operations-api'
import { OperationsCalendar } from './OperationsCalendar'
import { TaskDrawer, ProjectSettings } from './ProjectTools'
import { MlsRequirementsPanel } from './MlsRequirementsPanel'
import { toDateKey, type OperationCalendarEvent } from './operations-calendar'
import './operations.css'

function ErrorNotice({ error, retry }: { error: string; retry?: () => void }) {
  return error ? (
    <div className="ops-error" role="alert">
      <span>{error}</span>
      {retry && <button onClick={retry}>Reload latest</button>}
    </div>
  ) : null
}
function Progress({ project }: { project: ProjectRecord }) {
  const percent = projectCompletion(project)
  return (
    <div className="ops-progress">
      <div>
        <i style={{ width: `${percent}%` }} />
      </div>
      <span>{percent}%</span>
    </div>
  )
}
export function OperationsPage() {
  const { formatDate } = useWorkspaceDateTime()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [sourceParams, setSourceParams] = useSearchParams()
  const [prefill, setPrefill] = useState<Partial<ProjectRecord>>({})
  const management = ['admin', 'broker'].includes(user?.role || '')
  const assistant = user?.role === 'assistant'
  const [searchParams, setSearchParams] = useSearchParams()
  const view =
    !assistant && searchParams.get('view') === 'review'
      ? 'review'
      : searchParams.get('view') === 'mine'
        ? 'mine'
        : 'projects'
  const reviewRequested = view === 'review'
  const [agentId, setAgentId] = useState(''),
    [scope, setScope] = useState(
      user?.role === 'salesperson' && !reviewRequested ? 'mine' : 'all',
    )
  const [groupByAgent, setGroupByAgent] = useState(false)
  const [members, setMembers] = useState<OperationsMember[]>([]),
    [invitations, setInvitations] = useState<ProjectInvitation[]>([])
  const [invitationBusy, setInvitationBusy] = useState(false)
  const [projects, setProjects] = useState<ProjectRecord[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('')
  const [showNew, setShowNew] = useState(false),
    [filter, setFilter] = useState('active'),
    [query, setQuery] = useState('')
  function setView(next: 'projects' | 'mine' | 'review') {
    setSearchParams((current) => {
      const params = new URLSearchParams(current)
      if (next === 'projects') params.delete('view')
      else params.set('view', next)
      return params
    })
  }
  useEffect(() => {
    if (reviewRequested) {
      setScope('all')
      setAgentId('')
    }
  }, [reviewRequested])
  const reload = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const [projects, members, invitations] = await Promise.all([
        loadProjects({ agentId, scope }),
        loadMembers(),
        operationsRequest<ProjectInvitation[]>('/invitations'),
      ])
      setProjects(projects)
      setMembers(members)
      setInvitations(invitations)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [agentId, scope])
  useEffect(() => {
    void reload()
  }, [reload])
  async function respond(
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
      if (
        action === 'accept' &&
        !management &&
        !assistant &&
        scope !== 'shared'
      )
        setScope('shared')
      else await reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setInvitationBusy(false)
    }
  }
  useEffect(() => {
    const type = sourceParams.get('sourceType'),
      id = sourceParams.get('sourceId')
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
  }, [sourceParams])
  const closeNew = () => {
    setShowNew(false)
    setPrefill({})
    setSourceParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('sourceType')
        next.delete('sourceId')
        return next
      },
      { replace: true },
    )
  }
  const today = toDateKey(new Date())
  const active = projects.filter(
    (p) => !['Complete', 'Paused'].includes(p.status),
  )
  const openTasks = active.flatMap((project) =>
    project.tasks
      .filter((t) => t.status !== 'done')
      .map((task) => ({ project, task })),
  )
  const overdue = openTasks.filter(({ task }) => isOverdue(task, today))
  const reviews = openTasks.filter(
    ({ task }) =>
      task.status === 'in_review' &&
      (management || task.approverId === user?.id),
  )
  const mine = openTasks
    .filter(
      ({ task }) =>
        task.ownerId === user?.id ||
        (!task.ownerId && task.owner === user?.name),
    )
    .sort((a, b) =>
      (a.task.dueDate || '9999').localeCompare(b.task.dueDate || '9999'),
    )
  const visible = projects.filter(
    (p) =>
      (filter === 'all' ||
        (filter === 'active'
          ? p.status !== 'Complete'
          : p.currentStage === filter)) &&
      `${p.name} ${p.clientName} ${p.propertyAddress}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  )
  const arranged = groupByAgent
    ? [...visible].sort(
        (a, b) =>
          (a.owner || '').localeCompare(b.owner || '') ||
          a.name.localeCompare(b.name),
      )
    : visible
  return (
    <Layout title="Operations">
      <div className="ops">
        <header className="ops-actions end">
          {!assistant && (
            <button className="ops-primary" onClick={() => setShowNew(true)}>
              <Plus size={17} /> New project
            </button>
          )}
        </header>
        <ErrorNotice error={error} retry={() => void reload()} />
        {invitations.length > 0 && (
          <section
            className="ops-panel ops-invitations"
            aria-label="Project invitations"
          >
            <h2>
              Project invitations <small>{invitations.length}</small>
            </h2>
            {invitations.map((invitation) => (
              <div className="ops-team-row" key={invitation.projectId}>
                <div>
                  <strong>{invitation.projectName}</strong>
                  <p className="ops-hint">
                    Invited by {invitation.invitedBy} · expires{' '}
                    {formatDate(invitation.expiresAt)}
                  </p>
                </div>
                <button
                  className="ops-primary"
                  disabled={invitationBusy}
                  onClick={() => void respond(invitation, 'accept')}
                >
                  Accept invitation
                </button>
                <button
                  disabled={invitationBusy}
                  onClick={() => void respond(invitation, 'decline')}
                >
                  Decline
                </button>
              </div>
            ))}
          </section>
        )}
        <div className="ops-actions ops-portfolio-scope">
          {management ? (
            <>
              <label>
                Project lead
                <select
                  aria-label="Filter by agent"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                >
                  <option value="">All agents</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ops-check">
                <input
                  type="checkbox"
                  checked={groupByAgent}
                  onChange={(e) => setGroupByAgent(e.target.checked)}
                />
                Group by agent
              </label>
              <button
                className={scope === 'unresolved' ? 'ops-primary' : ''}
                onClick={() => {
                  setAgentId('')
                  setScope(scope === 'unresolved' ? 'all' : 'unresolved')
                }}
              >
                Ownership review
              </button>
            </>
          ) : assistant ? (
            <span className="ops-hint">
              Invited projects · access starts after acceptance
            </span>
          ) : (
            <div className="ops-tabs inline">
              <button
                className={scope === 'mine' ? 'active' : ''}
                onClick={() => setScope('mine')}
              >
                My projects
              </button>
              <button
                className={scope === 'shared' ? 'active' : ''}
                onClick={() => setScope('shared')}
              >
                Shared with me
              </button>
            </div>
          )}
        </div>
        <div className="ops-metrics">
          <div>
            <ClipboardList />
            <strong>{active.length}</strong>
            <span>Active projects</span>
          </div>
          <div>
            <Clock3 />
            <strong>{overdue.length}</strong>
            <span>Overdue deliverables</span>
          </div>
          <div>
            <CheckCircle2 />
            <strong>{reviews.length}</strong>
            <span>Waiting for review</span>
          </div>
          <div>
            <CalendarDays />
            <strong>
              {mine.filter((x) => dateOnly(x.task.dueDate) === today).length}
            </strong>
            <span>My work due today</span>
          </div>
        </div>
        <section className="ops-panel">
          <div className="ops-section-heading">
            <div className="ops-tabs inline">
              <button
                className={view === 'projects' ? 'active' : ''}
                onClick={() => setView('projects')}
              >
                {assistant
                  ? 'Invited projects'
                  : management
                    ? 'Projects'
                    : scope === 'mine'
                      ? 'My projects'
                      : 'Shared projects'}
              </button>
              <button
                className={view === 'mine' ? 'active' : ''}
                onClick={() => setView('mine')}
              >
                My work <small>{mine.length}</small>
              </button>
              {!assistant && (
                <button
                  className={view === 'review' ? 'active' : ''}
                  onClick={() => setView('review')}
                >
                  Review queue <small>{reviews.length}</small>
                </button>
              )}
            </div>
            {view === 'projects' && (
              <div className="ops-actions">
                <label className="ops-search">
                  <Search size={16} />
                  <input
                    aria-label="Search projects"
                    placeholder="Search address or client"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Filter projects"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="active">Active projects</option>
                  <option value="all">All projects</option>
                  {PROJECT_STAGES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {loading ? (
            <p className="ops-empty">Loading projects…</p>
          ) : view === 'projects' ? (
            <div className="ops-project-grid">
              {arranged.map((project, index) => {
                const blockers = project.tasks.filter((t) =>
                  taskBlocker(t, project.tasks),
                ).length
                const late = project.tasks.filter((t) =>
                  isOverdue(t, today),
                ).length
                const next = project.tasks
                  .filter((t) => t.status !== 'done')
                  .sort((a, b) =>
                    (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
                  )[0]
                return (
                  <div className="ops-project-group-item" key={project.id}>
                    {groupByAgent &&
                      (index === 0 ||
                        arranged[index - 1].ownerUserId !==
                          project.ownerUserId) && (
                        <h3 className="ops-agent-heading">
                          {project.ownerUserId
                            ? project.owner
                            : 'Ownership review required'}
                        </h3>
                      )}
                    <Link
                      className="ops-project-card"
                      to={`/operations/projects/${project.id}`}
                    >
                      <div className="ops-card-top">
                        <span className="ops-pill">{project.currentStage}</span>
                        <ArrowUpRight size={18} />
                      </div>
                      <h2>{project.propertyAddress || project.name}</h2>
                      <p>{project.clientName || 'Client not linked'}</p>
                      <MemberIdentity
                        name={project.owner || 'Ownership review required'}
                        id={project.ownerUserId}
                        members={members}
                      />
                      <Progress project={project} />
                      <div className="ops-card-next">
                        <small>NEXT DELIVERABLE</small>
                        <strong>
                          {next?.title || 'All deliverables complete'}
                        </strong>
                        <span>
                          {next?.dueDate
                            ? formatDate(dateOnly(next.dueDate))
                            : 'No deadline set'}
                        </span>
                      </div>
                      <div className="ops-card-footer">
                        <span>{project.status}</span>
                        {late > 0 && (
                          <span className="ops-danger">{late} overdue</span>
                        )}
                        {blockers > 0 && <span>{blockers} blocked</span>}
                      </div>
                    </Link>
                  </div>
                )
              })}
              {!visible.length && (
                <div className="ops-empty">
                  <ClipboardList size={28} />
                  <h2>
                    {assistant
                      ? 'No accepted project invitations yet.'
                      : 'No projects in this view.'}
                  </h2>
                  <p>
                    {assistant
                      ? 'Your project lead can invite you to join the team.'
                      : 'Create a project or adjust the filters to find your work.'}
                  </p>
                  {!assistant && (
                    <button onClick={() => setShowNew(true)}>
                      Create project
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="ops-task-list">
              {(view === 'mine' ? mine : reviews).map(({ task, project }) => (
                <button
                  className="ops-work-row"
                  key={`${project.id}-${task.id}`}
                  onClick={() =>
                    navigate(
                      `/operations/projects/${project.id}?task=${task.id}`,
                    )
                  }
                >
                  <div>
                    <strong>{task.title}</strong>
                    <small>
                      {project.name} · {task.owner || 'Unassigned'}
                    </small>
                  </div>
                  <span
                    className={`ops-pill ${isOverdue(task, today) ? 'late' : ''}`}
                  >
                    {task.dueDate ? formatDate(dateOnly(task.dueDate)) : 'No deadline'}
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              ))}
              {!(view === 'mine' ? mine : reviews).length && (
                <p className="ops-empty">
                  {view === 'mine'
                    ? 'No open tasks assigned to you. Assign owners inside a project.'
                    : 'No deliverables awaiting review.'}
                </p>
              )}
            </div>
          )}
        </section>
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
  const { formatDate, formatDateTime } = useWorkspaceDateTime()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [sharedSaving,setSharedSaving]=useState(false),[refreshError,setRefreshError]=useState('')
  const [params, setParams] = useSearchParams()
  const [project, setProject] = useState<ProjectRecord | null>(null),
    [members, setMembers] = useState<OperationsMember[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const saving = useRef(false),
    [tab, setTab] = useState<
      'overview' | 'calendar' | 'tasks' | 'assets' | 'activity'
    >('overview')
  const [task, setTask] = useState<ProjectTask | null>(null),
    [settings, setSettings] = useState(false),
    [teamOpen, setTeamOpen] = useState(false),
    [taskFilter, setTaskFilter] = useState('all'),
    [note, setNote] = useState('')
  const reload = useCallback(async () => {
    if (!id) return
    setLoading(true)
    setError('')
    try {
      const [p, m] = await Promise.all([loadProject(id), loadMembers(id)])
      setProject(p)
      setMembers(m)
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
        } else
          setRefreshError(
            'Project refresh is unavailable. Your open draft is kept.',
          )
      }
    }
  }, [id])
  const accessEnded = useCallback(() => {
    setError(
      'Project access changed. Reload to check your current permissions.',
    )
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
            tasks: old.tasks.map((task) => (task.id === next.id ? next : task)),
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
  async function comment(message: string, taskId = '') {
    if (!project || saving.current) return false
    saving.current = true
    setBusy(true)
    setError('')
    try {
      setProject(await appendComment(project.id, message, taskId))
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
  if (loading)
    return (
      <Layout title="Operations">
        <div className="ops">
          <p className="ops-empty">Loading project…</p>
        </div>
      </Layout>
    )
  if (!project)
    return (
      <Layout title="Operations">
        <div className="ops">
          <Link to="/operations">← Back to projects</Link>
          <ErrorNotice
            error={error || 'Project not found'}
            retry={() => void reload()}
          />
        </div>
      </Layout>
    )
  const today = toDateKey(new Date())
  const open = project.tasks.filter((t) => t.status !== 'done')
  const upcoming = [...open]
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
    .slice(0, 6)
  const review = open.filter((t) => t.status === 'in_review'),
    late = open.filter((t) => isOverdue(t, today))
  const filtered = project.tasks.filter(
    (t) =>
      taskFilter === 'all' ||
      (taskFilter === 'mine' ? t.ownerId === user?.id : t.phase === taskFilter),
  )
  async function postComment(taskId = '') {
    if (!project || !note.trim()) return
    const saved = await comment(note.trim(), taskId)
    if (saved) setNote('')
  }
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
    <Layout title="Operations">
      <div className="ops">
        <Link className="ops-back" to="/operations">
          <ArrowLeft size={15} /> All projects
        </Link>
        <header className="ops-project-header">
          <div>
            <span className="ops-eyebrow">
              {project.currentStage.toUpperCase()} ·{' '}
              {project.status.toUpperCase()}
            </span>
            <h1>{project.propertyAddress || project.name}</h1>
            <p>
              {project.clientName} <span>·</span>{' '}
              {project.owner || 'Unassigned lead'} <span>·</span> Signed{' '}
              {formatDate(dateOnly(project.signedDate)) || 'date not recorded'}
            </p>
          </div>
          <div className="ops-actions">
            {project.capabilities?.manage && (
              <button onClick={() => setSettings(true)}>
                Project settings
              </button>
            )}
            <button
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
              <Plus size={16} /> Add deliverable
            </button>
          </div>
        </header>
        <LiveProjectPresence live={live} saving={busy || sharedSaving} />
        <div className="ops-project-team">
          <MemberIdentity
            name={project.owner}
            id={project.ownerUserId}
            members={members}
          />
          <span className="ops-hint">Project lead</span>
          {members
            .filter(
              (member) =>
                member.id !== project.ownerUserId &&
                !!project.workflow.collaboratorIds?.includes(member.id),
            )
            .map((member) => (
              <MemberIdentity
                key={member.id}
                name={member.name}
                id={member.id}
                members={members}
              />
            ))}
          <button type="button" onClick={() => setTeamOpen(true)}>
            {project.capabilities?.manage ? 'Manage team' : 'View team'}
          </button>
        </div>
        <ErrorNotice
          error={error || refreshError}
          retry={() => void reload()}
        />
        {busy && (
          <p className="ops-hint" role="status">
            Saving changes…
          </p>
        )}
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
                body: JSON.stringify({ version: project.version, ...links }),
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
        <div className="ops-phase-strip">
          {PROJECT_STAGES.map((stage, index) => (
            <div
              key={stage}
              className={project.currentStage === stage ? 'active' : ''}
            >
              <span>{index + 1}</span>
              {stage}
            </div>
          ))}
          <Progress project={project} />
        </div>
        <div className="ops-tabs">
          {(
            ['overview', 'calendar', 'tasks', 'assets', 'activity'] as const
          ).map((t) => (
            <button
              key={t}
              className={tab === t ? 'active' : ''}
              onClick={() => setTab(t)}
            >
              {t === 'tasks' ? 'Deliverables' : t[0].toUpperCase() + t.slice(1)}
              {t === 'assets' && <small>{project.assets.length}</small>}
            </button>
          ))}
        </div>
        {tab === 'overview' && (
          <>
            <div className="ops-overview">
              <section className="ops-panel">
                <div className="ops-section-heading">
                  <div>
                    <span className="ops-eyebrow">KEEP THE WORK MOVING</span>
                    <h2>Up next</h2>
                  </div>
                  <button onClick={() => setTab('tasks')}>
                    All deliverables <ArrowUpRight size={15} />
                  </button>
                </div>
                <div className="ops-task-list">
                  {upcoming.map((t) => (
                    <TaskRow
                      key={t.id}
                      members={members}
                      peers={live.peers.filter(
                        (peer) => peer.id !== live.ownId,
                      )}
                      task={t}
                      project={project}
                      onOpen={() => setTask(t)}
                      today={today}
                    />
                  ))}
                  {!upcoming.length && (
                    <p className="ops-empty">
                      All deliverables complete. Review the project result in
                      settings.
                    </p>
                  )}
                </div>
              </section>
              <aside className="ops-panel ops-attention">
                <span className="ops-eyebrow">NEEDS ATTENTION</span>
                <h2>{late.length + review.length} items to check</h2>
                <p>
                  {late.length} overdue · {review.length} awaiting review
                </p>
                {[...review, ...late.filter((t) => t.status !== 'in_review')]
                  .slice(0, 4)
                  .map((t) => (
                    <button key={t.id} onClick={() => setTask(t)}>
                      <span>{t.title}</span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                <div className="ops-linked">
                  <h3>Workspace tools</h3>
                  <Link to="/marketing/brand-marketing-hub">
                    Brand &amp; Marketing Hub <ArrowUpRight size={14} />
                  </Link>
                  <Link to="/next">
                    Seller Journeys <ArrowUpRight size={14} />
                  </Link>
                </div>
              </aside>
            </div>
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
            <OperationsCalendar
              projects={[project]}
              onOpen={openEvent}
              onMove={(event, date) => void move(event, date)}
            />
          </>
        )}
        {tab === 'calendar' && (
          <OperationsCalendar
            projects={[project]}
            onOpen={openEvent}
            onMove={(event, date) => void move(event, date)}
          />
        )}
        {tab === 'tasks' && (
          <section className="ops-panel">
            <div className="ops-section-heading">
              <div>
                <h2>Deliverables</h2>
                <p>
                  Open any item to create content, assign an owner, or request
                  approval.
                </p>
              </div>
              <div className="ops-actions">
                <button onClick={() => downloadContentPlan(project)}>
                  Export content plan
                </button>
                <select
                  aria-label="Filter deliverables"
                  value={taskFilter}
                  onChange={(e) => setTaskFilter(e.target.value)}
                >
                  <option value="all">All phases</option>
                  <option value="mine">Assigned to me</option>
                  {PROJECT_STAGES.filter((s) => s !== 'Completed').map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="ops-task-list">
              {filtered.map((t) => (
                <TaskRow
                  members={members}
                  peers={live.peers.filter((peer) => peer.id !== live.ownId)}
                  key={t.id}
                  task={t}
                  project={project}
                  onOpen={() => setTask(t)}
                  today={today}
                />
              ))}
              {!filtered.length && (
                <p className="ops-empty">No deliverables in this view.</p>
              )}
            </div>
          </section>
        )}
        {tab === 'assets' && (
          <AssetsPanel project={project} busy={busy} onSave={commit} />
        )}
        {tab === 'activity' && (
          <section className="ops-panel">
            <h2>Team conversation</h2>
            <p className="ops-hint">
              Use comments inside a deliverable for specific feedback, or leave
              a project note here.
            </p>
            <div className="ops-comments">
              {project.comments.map((c) => (
                <article key={c.id}>
                  <div>
                    <MemberIdentity
                      name={c.author}
                      id={c.authorId}
                      members={members}
                    />
                    <small>{formatDateTime(c.createdAt)}</small>
                  </div>
                  {c.taskId && (
                    <button
                      onClick={() => {
                        const t = project.tasks.find((t) => t.id === c.taskId)
                        if (t) setTask(t)
                      }}
                    >
                      {project.tasks.find((t) => t.id === c.taskId)?.title ||
                        'Removed deliverable'}
                    </button>
                  )}
                  <p>{c.message}</p>
                </article>
              ))}
            </div>
            <label>
              Project note
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={5000}
                rows={3}
              />
            </label>
            <button
              className="ops-primary"
              disabled={busy || !note.trim()}
              onClick={() => void postComment()}
            >
              Post comment
            </button>
          </section>
        )}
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
            onComment={(message) => comment(message, task.id)}
            onDelete={async () => {
              if (project.tasks.some((t) => t.blockedBy === task.id)) {
                setError(
                  'Remove dependent task links before deleting this deliverable.',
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
              if (saved) setTask(null)
              return saved
            }}
            error={error}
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
              if (saved) setSettings(false)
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
function TaskRow({
  peers = [],
  members = [],
  task,
  project,
  onOpen,
  today,
}: {
  task: ProjectTask
  peers?: LivePeer[]
  members?: OperationsMember[]
  project: ProjectRecord
  onOpen: () => void
  today: string
}) {
  const { formatDate } = useWorkspaceDateTime()
  const blocker = taskBlocker(task, project.tasks)
  return (
    <button
      className={`ops-work-row ${task.status === 'done' ? 'completed' : ''}`}
      onClick={onOpen}
    >
      <span
        className={`ops-task-icon ${task.status === 'done' ? 'complete' : ''}`}
      >
        {task.status === 'done' ? (
          <CheckCircle2 size={18} />
        ) : (
          <ClipboardList size={17} />
        )}
      </span>
      <div>
        <strong>{task.title}</strong>
        {peers.some((peer) => peer.taskId === task.id) && (
          <small className="ops-editing-indicator">
            {[
              ...new Set(
                peers
                  .filter((peer) => peer.taskId === task.id)
                  .map((peer) => peer.name),
              ),
            ].join(', ')}{' '}
            working here
          </small>
        )}
        <small>
          <MemberIdentity
            name={task.owner}
            id={task.ownerId}
            members={members}
          />{' '}
          · {task.phase}
          {task.platform ? ` · ${task.platform}` : ''}
          {blocker ? ` · Waiting for ${blocker}` : ''}
        </small>
      </div>
      <span className={`ops-pill status-${task.status}`}>
        {STATUS_LABELS[task.status]}
      </span>
      <span className={isOverdue(task, today) ? 'ops-danger' : 'ops-due'}>
        {formatDate(dateOnly(task.dueDate)) || 'No deadline'}
      </span>
      <ArrowUpRight size={15} />
    </button>
  )
}
