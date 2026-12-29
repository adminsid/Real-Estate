import { useMemo, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Kanban,
  List,
  Lock,
  Plus,
  Search,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { toast } from '@/lib/feedback'
import {
  dateOnly,
  isMlsTask,
  isOverdue,
  isSocialTask,
  PROJECT_STAGES,
  STATUS_LABELS,
  TASK_STATUSES,
  taskBlocker,
  type OperationsMember,
  type ProjectRecord,
  type ProjectStage,
  type ProjectTask,
  type ProjectTeamMember,
  type TaskStatus,
} from '@/domain/operations'
import type { LivePeer } from './useProjectLive'
import { bulkUpdateTasks, downloadContentPlan } from './operations-api'
import { TaskStatusBadge } from './OperationsBadges'

type QuickFilter = 'open' | 'mls' | 'social' | 'review' | 'mine' | 'all'

const STATUS_PRIORITY: Record<TaskStatus, number> = {
  changes_required: 0,
  in_review: 1,
  approved: 2,
  in_progress: 3,
  todo: 4,
  done: 5,
}

export function ProjectTasksWorkspace({
  project,
  members,
  pendingInvites = [],
  peers,
  today,
  busy,
  onOpenTask,
  onQuickSaveTask,
  onBulkSaved,
  onNewTask,
  onOpenTeam,
}: {
  project: ProjectRecord
  members: OperationsMember[]
  pendingInvites?: ProjectTeamMember[]
  peers: LivePeer[]
  today: string
  busy: boolean
  onOpenTask: (task: ProjectTask) => void
  onQuickSaveTask: (task: ProjectTask, expected: ProjectTask) => Promise<boolean>
  onBulkSaved: (updated: ProjectRecord) => void
  onNewTask: (phase?: ProjectStage) => void
  onOpenTeam: () => void
}) {
  const { user } = useAuth()
  const { formatDate } = useWorkspaceDateTime()
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('open')
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list')
  const [query, setQuery] = useState('')
  const [collapsedPhases, setCollapsedPhases] = useState<Record<string, boolean>>({})
  const [socialExpanded, setSocialExpanded] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkDue, setBulkDue] = useState('')
  const [assignPopoverTaskId, setAssignPopoverTaskId] = useState<string | null>(null)

  const counts = useMemo(() => {
    const open = project.tasks.filter((t) => t.status !== 'done').length
    const mls = project.tasks.filter((t) => isMlsTask(t)).length
    const social = project.tasks.filter((t) => isSocialTask(t)).length
    const review = project.tasks.filter((t) => t.status === 'in_review').length
    const mine = project.tasks.filter(
      (t) =>
        t.status !== 'done' &&
        (t.ownerId === user?.id || (!t.ownerId && t.owner === user?.name)),
    ).length
    return { open, mls, social, review, mine, all: project.tasks.length }
  }, [project.tasks, user?.id, user?.name])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return project.tasks
      .filter((t) => {
        if (quickFilter === 'open' && t.status === 'done') return false
        if (quickFilter === 'mls' && !isMlsTask(t)) return false
        if (quickFilter === 'social' && !isSocialTask(t)) return false
        if (quickFilter === 'review' && t.status !== 'in_review') return false
        if (
          quickFilter === 'mine' &&
          !(
            t.status !== 'done' &&
            (t.ownerId === user?.id || (!t.ownerId && t.owner === user?.name))
          )
        )
          return false
        if (q) {
          const hay =
            `${t.title} ${t.owner} ${t.phase} ${t.platform} ${t.caption}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort(
        (a, b) =>
          STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] ||
          (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
          a.title.localeCompare(b.title),
      )
  }, [project.tasks, quickFilter, query, user?.id, user?.name])

  const toggleSelect = (taskId: string) => {
    setSelectedIds((prev) =>
      prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId],
    )
  }

  const toggleSelectMany = (ids: string[]) => {
    const allSelected = ids.every((id) => selectedIds.includes(id))
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)))
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...ids])])
    }
  }

  async function applyBulk(patch: {
    status?: TaskStatus
    ownerId?: string
    dueDate?: string
    phase?: ProjectStage
  }) {
    if (!selectedIds.length || bulkBusy) return
    setBulkBusy(true)
    try {
      const updated = await bulkUpdateTasks(project.id, selectedIds, patch)
      onBulkSaved(updated)
      toast.success(
        `Updated ${selectedIds.length} task${selectedIds.length === 1 ? '' : 's'}`,
      )
      setSelectedIds([])
      setBulkDue('')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBulkBusy(false)
    }
  }

  async function inlinePatch(task: ProjectTask, changes: Partial<ProjectTask>) {
    const ok = await onQuickSaveTask({ ...task, ...changes }, task)
    if (ok) {
      setAssignPopoverTaskId(null)
    }
  }

  const phases = PROJECT_STAGES.filter((s) => s !== 'Completed')

  // Fold social posts inside Open / All list views when no search query is active
  const shouldFoldSocial =
    viewMode === 'list' &&
    !query.trim() &&
    (quickFilter === 'open' || quickFilter === 'all')

  const socialTasksInFiltered = shouldFoldSocial
    ? filtered.filter((t) => isSocialTask(t))
    : []
  const coreTasksInFiltered = shouldFoldSocial
    ? filtered.filter((t) => !isSocialTask(t))
    : filtered

  const boardColumns: Array<{ key: string; title: string; statuses: TaskStatus[] }> = [
    { key: 'todo', title: 'To do', statuses: ['todo'] },
    { key: 'in_progress', title: 'In progress', statuses: ['in_progress'] },
    { key: 'in_review', title: 'Waiting review', statuses: ['in_review'] },
    {
      key: 'changes_required',
      title: 'Needs changes',
      statuses: ['changes_required'],
    },
    { key: 'done', title: 'Approved & Done', statuses: ['approved', 'done'] },
  ]

  function renderTaskRow(task: ProjectTask) {
    const blocker = taskBlocker(task, project.tasks)
    const late = isOverdue(task, today)
    const checked = selectedIds.includes(task.id)
    const liveEditors = [
      ...new Set(
        peers.filter((peer) => peer.taskId === task.id).map((p) => p.name),
      ),
    ]
    const canApprove =
      user?.role !== 'assistant' &&
      (['admin', 'broker'].includes(user?.role || '') ||
        task.approverId === user?.id)

    return (
      <div
        key={task.id}
        className={`ops-task-line ${task.status === 'done' ? 'done' : ''} ${checked ? 'selected' : ''}`}
      >
        <input
          type="checkbox"
          className="ops-row-check"
          aria-label={`Select ${task.title}`}
          checked={checked}
          onChange={() => toggleSelect(task.id)}
        />

        <button
          type="button"
          className="ops-task-line-main"
          onClick={() => onOpenTask(task)}
        >
          <span className="ops-task-line-title">
            {task.title}
            {isMlsTask(task) && (
              <span className="ops-chip ops-chip-warn">MLS</span>
            )}
            {task.requiresApproval && (
              <span
                className="ops-chip ops-chip-subtle"
                title="Needs broker or approver sign-off"
              >
                Approval
              </span>
            )}
            {liveEditors.length > 0 && (
              <span className="ops-editing-indicator">
                {liveEditors.join(', ')} editing
              </span>
            )}
          </span>
          {(blocker || task.platform) && (
            <small className="ops-task-line-sub">
              {task.platform ? `${task.platform}` : ''}
              {task.platform && blocker ? ' · ' : ''}
              {blocker ? `Waiting on: ${blocker}` : ''}
            </small>
          )}
        </button>

        <div className="ops-task-line-controls">
          <div className="ops-assign-wrap">
            <button
              type="button"
              className="ops-inline-chip"
              disabled={busy}
              onClick={() =>
                setAssignPopoverTaskId(
                  assignPopoverTaskId === task.id ? null : task.id,
                )
              }
              title="Assign to teammate"
            >
              {task.owner || 'Unassigned'}
            </button>
            {assignPopoverTaskId === task.id && (
              <div
                className="ops-assign-popover"
                role="dialog"
                aria-label="Assign task"
              >
                <div className="ops-assign-head">
                  <strong>Assign to</strong>
                  <button
                    type="button"
                    className="ops-icon-btn"
                    onClick={() => setAssignPopoverTaskId(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="ops-assign-section">
                  <small>Ready to assign (Project team)</small>
                  <button
                    type="button"
                    className={`ops-assign-opt ${!task.ownerId ? 'active' : ''}`}
                    onClick={() =>
                      void inlinePatch(task, { ownerId: '', owner: '' })
                    }
                  >
                    Unassigned
                  </button>
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`ops-assign-opt ${task.ownerId === m.id ? 'active' : ''}`}
                      onClick={() =>
                        void inlinePatch(task, {
                          ownerId: m.id,
                          owner: m.name,
                        })
                      }
                    >
                      <span>{m.name}</span>
                      <small>{m.role === 'salesperson' ? 'Agent' : m.role}</small>
                    </button>
                  ))}
                </div>

                {pendingInvites.length > 0 && (
                  <div className="ops-assign-section">
                    <small>Invited (waiting to accept)</small>
                    {pendingInvites.map((p) => (
                      <div key={p.id} className="ops-assign-pending">
                        <Lock size={12} />
                        <span>{p.name}</span>
                        <small>Pending invite</small>
                      </div>
                    ))}
                  </div>
                )}

                {project.capabilities?.manage && (
                  <button
                    type="button"
                    className="ops-assign-invite-btn"
                    onClick={() => {
                      setAssignPopoverTaskId(null)
                      onOpenTeam()
                    }}
                  >
                    <UserPlus size={13} /> Invite someone else to this project
                  </button>
                )}
              </div>
            )}
          </div>

          <label className={`ops-inline-date ${late ? 'late' : ''}`}>
            <CalendarDays size={12} />
            <input
              type="date"
              aria-label={`Due date for ${task.title}`}
              value={dateOnly(task.dueDate)}
              disabled={busy}
              onChange={(e) =>
                void inlinePatch(task, { dueDate: e.target.value })
              }
            />
          </label>

          <select
            aria-label={`Status for ${task.title}`}
            className={`ops-inline-select status-${task.status}`}
            value={task.status}
            disabled={busy}
            onChange={(e) =>
              void inlinePatch(task, {
                status: e.target.value as TaskStatus,
              })
            }
          >
            {TASK_STATUSES.filter(
              (s) => s !== 'approved' || canApprove || task.status === 'approved',
            ).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
    )
  }

  return (
    <section className="ops-panel ops-tasks-workspace">
      <div className="ops-tasks-toolbar">
        <div className="ops-filter-pills" role="tablist" aria-label="Task views">
          {(
            [
              ['open', `Open (${counts.open})`],
              ['mls', `MLS Checklist (${counts.mls})`],
              ['social', `Social Posts (${counts.social})`],
              ['review', `Waiting Review (${counts.review})`],
              ['mine', `My Tasks (${counts.mine})`],
              ['all', `All (${counts.all})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={quickFilter === key}
              className={`ops-filter-pill ${quickFilter === key ? 'active' : ''}`}
              onClick={() => setQuickFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ops-actions">
          <label className="ops-search compact">
            <Search size={14} />
            <input
              aria-label="Search tasks"
              placeholder="Find a task…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <div className="ops-segmented" role="group" aria-label="Task view mode">
            <button
              type="button"
              className={viewMode === 'list' ? 'active' : ''}
              onClick={() => setViewMode('list')}
            >
              <List size={14} /> List
            </button>
            <button
              type="button"
              className={viewMode === 'board' ? 'active' : ''}
              onClick={() => setViewMode('board')}
            >
              <Kanban size={14} /> Board
            </button>
          </div>

          <button
            type="button"
            className="ops-btn-sm"
            onClick={() => downloadContentPlan(project)}
          >
            <Download size={14} /> Export Social Plan
          </button>
        </div>
      </div>

      {quickFilter === 'social' && viewMode === 'list' ? (
        <div className="ops-social-table-wrap">
          <table className="ops-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input
                    type="checkbox"
                    aria-label="Select all social posts"
                    checked={
                      filtered.length > 0 &&
                      filtered.every((t) => selectedIds.includes(t.id))
                    }
                    onChange={() =>
                      toggleSelectMany(filtered.map((t) => t.id))
                    }
                  />
                </th>
                <th>Post topic</th>
                <th>Platform</th>
                <th>Post date</th>
                <th>Assigned to</th>
                <th>Status</th>
                <th>Link</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id} className={selectedIds.includes(t.id) ? 'selected' : ''}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${t.title}`}
                      checked={selectedIds.includes(t.id)}
                      onChange={() => toggleSelect(t.id)}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="ops-table-link"
                      onClick={() => onOpenTask(t)}
                    >
                      <strong>{t.title}</strong>
                      {t.caption && (
                        <small className="ops-truncate">
                          {t.caption.slice(0, 72)}
                        </small>
                      )}
                    </button>
                  </td>
                  <td>{t.platform || 'Not chosen'}</td>
                  <td>
                    {t.publishDate
                      ? formatDate(dateOnly(t.publishDate))
                      : 'Not set'}
                  </td>
                  <td>{t.owner || 'Unassigned'}</td>
                  <td>
                    <TaskStatusBadge status={t.status} />
                  </td>
                  <td>
                    {t.schedulerUrl ? (
                      <a
                        href={t.schedulerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="ops-inline-link"
                      >
                        View <ExternalLink size={12} />
                      </a>
                    ) : (
                      <span className="ops-hint">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="ops-empty">No social posts match this filter.</p>
          )}
        </div>
      ) : viewMode === 'board' ? (
        <div className="ops-board">
          {boardColumns.map((col) => {
            const colTasks = filtered.filter((t) =>
              col.statuses.includes(t.status),
            )
            return (
              <div key={col.key} className="ops-board-col">
                <div className="ops-board-col-head">
                  <strong>{col.title}</strong>
                  <span>{colTasks.length}</span>
                </div>
                <div className="ops-board-cards">
                  {colTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="ops-board-card"
                      onClick={() => onOpenTask(t)}
                    >
                      <div className="ops-board-card-top">
                        <span className="ops-eyebrow">{t.phase}</span>
                        {isMlsTask(t) && (
                          <span className="ops-chip ops-chip-warn">MLS</span>
                        )}
                      </div>
                      <strong>{t.title}</strong>
                      <div className="ops-board-card-foot">
                        <span>{t.owner || 'Unassigned'}</span>
                        <span
                          className={
                            isOverdue(t, today) ? 'ops-text-danger' : ''
                          }
                        >
                          {t.dueDate
                            ? formatDate(dateOnly(t.dueDate))
                            : 'No date'}
                        </span>
                      </div>
                    </button>
                  ))}
                  {!colTasks.length && (
                    <p className="ops-board-empty">No tasks</p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="ops-phase-groups">
          {phases.map((phase) => {
            const phaseTasks = coreTasksInFiltered.filter(
              (t) => t.phase === phase,
            )
            if (!phaseTasks.length) return null
            const allDone = phaseTasks.every((t) => t.status === 'done')
            const isCollapsed = collapsedPhases[phase] ?? allDone
            const doneCount = phaseTasks.filter((t) => t.status === 'done').length
            const allPhaseSelected = phaseTasks.every((t) =>
              selectedIds.includes(t.id),
            )

            return (
              <div key={phase} className="ops-phase-group">
                <div className="ops-phase-group-head">
                  <input
                    type="checkbox"
                    aria-label={`Select all tasks in ${phase}`}
                    checked={allPhaseSelected}
                    onChange={() =>
                      toggleSelectMany(phaseTasks.map((t) => t.id))
                    }
                  />
                  <button
                    type="button"
                    className="ops-phase-toggle"
                    onClick={() =>
                      setCollapsedPhases((prev) => ({
                        ...prev,
                        [phase]: !isCollapsed,
                      }))
                    }
                  >
                    {isCollapsed ? (
                      <ChevronRight size={15} />
                    ) : (
                      <ChevronDown size={15} />
                    )}
                    <strong>{phase}</strong>
                    <span className="ops-group-count">
                      {doneCount}/{phaseTasks.length} done
                    </span>
                    {allDone && (
                      <span className="ops-chip ops-chip-success">
                        <CheckCircle2 size={11} /> Complete
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="ops-btn-xs"
                    onClick={() => onNewTask(phase)}
                  >
                    <Plus size={12} /> Add task
                  </button>
                </div>

                {!isCollapsed && (
                  <div className="ops-phase-group-rows">
                    {phaseTasks.map(renderTaskRow)}
                  </div>
                )}
              </div>
            )
          })}

          {shouldFoldSocial && socialTasksInFiltered.length > 0 && (
            <div className="ops-phase-group ops-social-fold">
              <div className="ops-phase-group-head">
                <input
                  type="checkbox"
                  aria-label="Select all social posts"
                  checked={socialTasksInFiltered.every((t) =>
                    selectedIds.includes(t.id),
                  )}
                  onChange={() =>
                    toggleSelectMany(socialTasksInFiltered.map((t) => t.id))
                  }
                />
                <button
                  type="button"
                  className="ops-phase-toggle"
                  onClick={() => setSocialExpanded((v) => !v)}
                >
                  {socialExpanded ? (
                    <ChevronDown size={15} />
                  ) : (
                    <ChevronRight size={15} />
                  )}
                  <Sparkles size={14} />
                  <strong>
                    21-Day Social Posts ({socialTasksInFiltered.length})
                  </strong>
                  <span className="ops-group-count">
                    {
                      socialTasksInFiltered.filter((t) => t.status === 'done')
                        .length
                    }{' '}
                    done ·{' '}
                    {
                      socialTasksInFiltered.filter(
                        (t) => t.status === 'in_review',
                      ).length
                    }{' '}
                    waiting review
                  </span>
                </button>
                <button
                  type="button"
                  className="ops-btn-xs"
                  onClick={() => setQuickFilter('social')}
                >
                  Open social table
                </button>
              </div>
              {socialExpanded && (
                <div className="ops-phase-group-rows">
                  {socialTasksInFiltered.map(renderTaskRow)}
                </div>
              )}
            </div>
          )}

          {!filtered.length && (
            <div className="ops-empty compact">
              <CheckCircle2 size={24} />
              <strong>No tasks in this view</strong>
              <p>Try switching filter tabs or add a new task.</p>
            </div>
          )}
        </div>
      )}

      {selectedIds.length > 0 && (
        <div
          className="ops-bulk-bar"
          role="region"
          aria-label="Bulk task actions"
        >
          <span className="ops-bulk-count">
            <b>{selectedIds.length}</b> selected
          </span>

          <select
            aria-label="Bulk set status"
            defaultValue=""
            disabled={bulkBusy}
            onChange={(e) => {
              if (e.target.value) {
                void applyBulk({ status: e.target.value as TaskStatus })
                e.target.value = ''
              }
            }}
          >
            <option value="">Set status…</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            aria-label="Bulk assign to"
            defaultValue=""
            disabled={bulkBusy}
            onChange={(e) => {
              if (e.target.value !== '') {
                void applyBulk({
                  ownerId:
                    e.target.value === '__unassign__' ? '' : e.target.value,
                })
                e.target.value = ''
              }
            }}
          >
            <option value="">Assign to…</option>
            <option value="__unassign__">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <div className="ops-bulk-date">
            <input
              type="date"
              aria-label="Bulk set due date"
              value={bulkDue}
              disabled={bulkBusy}
              onChange={(e) => setBulkDue(e.target.value)}
            />
            {bulkDue && (
              <button
                type="button"
                className="ops-btn-xs"
                disabled={bulkBusy}
                onClick={() => void applyBulk({ dueDate: bulkDue })}
              >
                Apply date
              </button>
            )}
          </div>

          <select
            aria-label="Bulk move stage"
            defaultValue=""
            disabled={bulkBusy}
            onChange={(e) => {
              if (e.target.value) {
                void applyBulk({ phase: e.target.value as ProjectStage })
                e.target.value = ''
              }
            }}
          >
            <option value="">Move stage…</option>
            {phases.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="ops-bulk-clear"
            onClick={() => setSelectedIds([])}
          >
            <X size={14} /> Clear
          </button>
        </div>
      )}
    </section>
  )
}
