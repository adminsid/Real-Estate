import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  Mail,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { toast } from '@/lib/feedback'
import {
  dateOnly,
  formatRelativeAge,
  STATUS_LABELS,
  TASK_STATUSES,
  type InboxItem,
  type MyWorkItem,
  type ProjectHealth,
  type ProjectInvitation,
  type ProjectRecord,
  type ProjectSummary,
  type PulseResponse,
  type ReviewQueueItem,
  type TaskStatus,
} from '@/domain/operations'
import {
  appendComment,
  decideTaskReview,
  loadProject,
  saveTask,
} from './operations-api'
import {
  HealthBadge,
  ProjectThumb,
  TaskStatusBadge,
} from './OperationsBadges'

const SEND_BACK_REASONS = [
  'Missing signature or date',
  'Needs compliance edit',
  'Wrong file attached',
  "Details don't match listing",
  'Caption or copy needs edits',
]

export function LatestUpdatesDrawer({
  open,
  pulse,
  loading,
  onClose,
  onRefresh,
  onPostUpdateFor,
}: {
  open: boolean
  pulse: PulseResponse | null
  loading: boolean
  onClose: () => void
  onRefresh: () => Promise<void>
  onPostUpdateFor: (project: {
    id: string
    name: string
    health?: ProjectHealth
  }) => void
}) {
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [sending, setSending] = useState(false)

  if (!open) return null

  async function sendReply(projectId: string, updateId: string) {
    if (!replyText.trim() || sending) return
    setSending(true)
    try {
      await appendComment(projectId, replyText.trim(), '', {
        parentCommentId: updateId,
        kind: 'update_reply',
      })
      setReplyText('')
      setReplyOpenId(null)
      toast.success('Reply posted')
      await onRefresh()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <aside
      className="ops-side-panel"
      aria-label="Latest project updates"
    >
      <div className="ops-side-panel-head">
        <div>
          <span className="ops-eyebrow">TEAM PULSE</span>
          <h2>Latest updates</h2>
        </div>
        <button
          type="button"
          className="ops-icon-btn"
          aria-label="Close latest updates"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </div>

      <div className="ops-side-panel-body">
        {loading && !pulse ? (
          <p className="ops-empty">Loading updates…</p>
        ) : (
          <>
            {pulse && pulse.staleProjects.length > 0 && (
              <div className="ops-stale-box">
                <div className="ops-stale-head">
                  <strong>
                    <Clock size={14} /> Needs an update (
                    {pulse.staleProjects.length})
                  </strong>
                  <small>No check-in in over 7 days</small>
                </div>
                <div className="ops-stale-list">
                  {pulse.staleProjects.slice(0, 6).map((p) => (
                    <div key={p.id} className="ops-stale-row">
                      <div className="ops-stale-info">
                        <Link to={`/operations/projects/${p.id}`}>
                          {p.propertyAddress || p.name}
                        </Link>
                        <small>
                          {p.owner || 'Unassigned'} ·{' '}
                          {p.daysSinceUpdate === null
                            ? 'No update yet'
                            : `${p.daysSinceUpdate}d ago`}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="ops-btn-xs"
                        onClick={() =>
                          onPostUpdateFor({
                            id: p.id,
                            name: p.propertyAddress || p.name,
                            health: 'on_track',
                          })
                        }
                      >
                        Post update
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="ops-pulse-feed">
              {pulse?.updates.map((u) => (
                <article key={u.id} className="ops-pulse-card">
                  <div className="ops-pulse-card-top">
                    <ProjectThumb
                      url={u.heroPhotoUrl}
                      alt={u.propertyAddress || u.projectName}
                      size="sm"
                    />
                    <div className="ops-pulse-title">
                      <Link to={`/operations/projects/${u.projectId}`}>
                        {u.propertyAddress || u.projectName}
                      </Link>
                      <small>
                        {u.authorName} · {formatRelativeAge(u.createdAt)}
                      </small>
                    </div>
                    <HealthBadge health={u.health} compact />
                  </div>

                  <p className="ops-pulse-summary">{u.summary}</p>

                  <div className="ops-pulse-meta">
                    <span>
                      {u.metrics.doneTasks}/{u.metrics.totalTasks} tasks done
                    </span>
                    {u.metrics.overdueCount > 0 && (
                      <span className="ops-text-danger">
                        {u.metrics.overdueCount} overdue
                      </span>
                    )}
                    {u.metrics.reviewCount > 0 && (
                      <span>{u.metrics.reviewCount} waiting review</span>
                    )}
                    <button
                      type="button"
                      className="ops-link-btn"
                      onClick={() => {
                        setReplyOpenId(replyOpenId === u.id ? null : u.id)
                        setReplyText('')
                      }}
                    >
                      <MessageSquare size={12} /> Reply
                      {u.replies.length > 0 ? ` (${u.replies.length})` : ''}
                    </button>
                  </div>

                  {u.replies.length > 0 && (
                    <div className="ops-pulse-replies">
                      {u.replies.map((r) => (
                        <div key={r.id} className="ops-pulse-reply">
                          <strong>{r.author}</strong>
                          <span>{r.message}</span>
                          <small>{formatRelativeAge(r.createdAt)}</small>
                        </div>
                      ))}
                    </div>
                  )}

                  {replyOpenId === u.id && (
                    <div className="ops-inline-reply">
                      <input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a quick reply…"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            void sendReply(u.projectId, u.id)
                          }
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="ops-primary ops-btn-xs"
                        disabled={sending || !replyText.trim()}
                        onClick={() => void sendReply(u.projectId, u.id)}
                      >
                        <Send size={12} />
                      </button>
                    </div>
                  )}
                </article>
              ))}

              {(!pulse || pulse.updates.length === 0) && (
                <div className="ops-empty compact">
                  <Sparkles size={22} />
                  <strong>No project updates yet</strong>
                  <p>
                    Click <b>Post update</b> on any project to share a quick
                    status check-in with your team.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  )
}

export function ReviewQueueView({
  items,
  loading,
  onReload,
}: {
  items: ReviewQueueItem[]
  loading: boolean
  onReload: () => Promise<void>
}) {
  const { formatDate, formatDateTime } = useWorkspaceDateTime()
  const [selectedKey, setSelectedKey] = useState('')
  const [sendBackOpen, setSendBackOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [conflictError, setConflictError] = useState('')
  const reasonRef = useRef<HTMLTextAreaElement>(null)

  const keyOf = (item: ReviewQueueItem) => `${item.projectId}:${item.task.id}`
  const activeIndex = Math.max(
    0,
    items.findIndex((i) => keyOf(i) === selectedKey),
  )
  const current = items[activeIndex] || items[0] || null

  useEffect(() => {
    if (current && keyOf(current) !== selectedKey) {
      setSelectedKey(keyOf(current))
    }
  }, [current, selectedKey])

  useEffect(() => {
    setSendBackOpen(false)
    setReason('')
    setConflictError('')
  }, [selectedKey])

  async function runDecision(decision: 'approve' | 'send_back') {
    if (!current || busy) return
    if (decision === 'send_back' && reason.trim().length < 3) {
      setSendBackOpen(true)
      setTimeout(() => reasonRef.current?.focus(), 20)
      toast.warning('Pick a quick reason or type what needs to be fixed.')
      return
    }
    setBusy(true)
    setConflictError('')
    try {
      await decideTaskReview(
        current.projectId,
        current.task.id,
        decision,
        current.task,
        current.projectAssets,
        reason.trim(),
      )
      toast.success(
        decision === 'approve'
          ? `Approved "${current.task.title}"`
          : `Sent "${current.task.title}" back for changes`,
      )
      const nextItem = items[activeIndex + 1] || items[activeIndex - 1]
      setSelectedKey(nextItem ? keyOf(nextItem) : '')
      setSendBackOpen(false)
      setReason('')
      await onReload()
    } catch (e) {
      const msg = (e as Error).message
      if (msg.toLowerCase().includes('edited') || msg.toLowerCase().includes('changed')) {
        setConflictError(msg)
      } else {
        toast.error(msg)
      }
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      if (
        target &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      )
        return
      if (!items.length || !current) return
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault()
        const next = items[Math.min(items.length - 1, activeIndex + 1)]
        if (next) setSelectedKey(keyOf(next))
      } else if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault()
        const prev = items[Math.max(0, activeIndex - 1)]
        if (prev) setSelectedKey(keyOf(prev))
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault()
        void runDecision('approve')
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        setSendBackOpen(true)
        setTimeout(() => reasonRef.current?.focus(), 20)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (loading && !items.length) {
    return <p className="ops-empty">Loading review queue…</p>
  }

  if (!items.length) {
    return (
      <div className="ops-empty">
        <CheckCircle2 size={28} />
        <h2>All caught up!</h2>
        <p>Nothing is waiting for your approval right now.</p>
      </div>
    )
  }

  const attachedAssets = current
    ? current.projectAssets.filter((a) => current.task.assetIds.includes(a.id))
    : []

  return (
    <div className="ops-review-split">
      <div className="ops-review-list" role="listbox" aria-label="Items waiting for review">
        <div className="ops-review-list-head">
          <span>{items.length} waiting for review</span>
          <small>Most urgent first · J/K to move</small>
        </div>
        {items.map((item) => {
          const isSelected = current && keyOf(item) === keyOf(current)
          return (
            <button
              key={keyOf(item)}
              type="button"
              role="option"
              aria-selected={!!isSelected}
              className={`ops-review-item ${isSelected ? 'selected' : ''}`}
              onClick={() => setSelectedKey(keyOf(item))}
            >
              <div className="ops-review-item-top">
                <strong>{item.task.title}</strong>
                {item.isMls && (
                  <span className="ops-chip ops-chip-warn">MLS</span>
                )}
                {item.isOverdue && (
                  <span className="ops-chip ops-chip-danger">Overdue</span>
                )}
              </div>
              <small className="ops-review-item-sub">
                {item.propertyAddress || item.projectName} ·{' '}
                {item.task.owner || 'Unassigned'}
              </small>
              <div className="ops-review-item-meta">
                <span>
                  {item.task.dueDate
                    ? `Due ${formatDate(dateOnly(item.task.dueDate))}`
                    : 'No due date'}
                </span>
                <span>Waiting {formatRelativeAge(item.waitingSince)}</span>
              </div>
            </button>
          )
        })}
      </div>

      {current && (
        <div className="ops-review-pane">
          <div className="ops-review-pane-head">
            <div>
              <div className="ops-review-breadcrumbs">
                <Link to={`/operations/projects/${current.projectId}`}>
                  {current.propertyAddress || current.projectName}
                </Link>
                <span>·</span>
                <span>{current.task.phase}</span>
                {current.clientName && (
                  <>
                    <span>·</span>
                    <span>{current.clientName}</span>
                  </>
                )}
              </div>
              <h3>{current.task.title}</h3>
              <p className="ops-hint">
                Assigned to <b>{current.task.owner || 'Unassigned'}</b> · Due{' '}
                <b>
                  {current.task.dueDate
                    ? formatDate(dateOnly(current.task.dueDate))
                    : 'Not set'}
                </b>
                {current.task.platform ? ` · ${current.task.platform}` : ''}
              </p>
            </div>
            <Link
              className="ops-btn-sm"
              to={`/operations/projects/${current.projectId}?task=${current.task.id}`}
            >
              Open full task <ArrowUpRight size={14} />
            </Link>
          </div>

          {conflictError && (
            <div className="ops-error" role="alert">
              <span>{conflictError}</span>
              <button
                type="button"
                onClick={() => {
                  setConflictError('')
                  void onReload()
                }}
              >
                Refresh latest
              </button>
            </div>
          )}

          <div className="ops-review-pane-body">
            {current.task.description && (
              <section className="ops-review-block">
                <h4>Instructions &amp; details</h4>
                <p className="ops-prewrap">{current.task.description}</p>
              </section>
            )}

            {(current.task.caption || current.task.platform) && (
              <section className="ops-review-block">
                <h4>
                  Social post preview
                  {current.task.platform ? ` · ${current.task.platform}` : ''}
                  {current.task.publishDate
                    ? ` · Post ${formatDate(dateOnly(current.task.publishDate))}`
                    : ''}
                </h4>
                <p className="ops-prewrap">
                  {current.task.caption || 'No caption written yet.'}
                </p>
                {current.task.schedulerUrl && (
                  <a
                    href={current.task.schedulerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ops-inline-link"
                  >
                    Open scheduled link <ExternalLink size={13} />
                  </a>
                )}
              </section>
            )}

            <section className="ops-review-block">
              <h4>Attached files ({attachedAssets.length})</h4>
              {attachedAssets.length > 0 ? (
                <div className="ops-review-assets">
                  {attachedAssets.map((a) => (
                    <a
                      key={a.id}
                      href={a.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ops-review-asset-card"
                    >
                      {a.kind === 'photo' ? (
                        <img src={a.url} alt={a.name} />
                      ) : (
                        <div className="ops-review-asset-icon">
                          <FileText size={20} />
                        </div>
                      )}
                      <div>
                        <strong>{a.name}</strong>
                        <small>{a.kind}</small>
                      </div>
                      <ExternalLink size={13} />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="ops-hint">No files attached to this task.</p>
              )}
            </section>

            {current.comments.length > 0 && (
              <section className="ops-review-block">
                <h4>Notes on this task ({current.comments.length})</h4>
                <div className="ops-review-notes">
                  {current.comments.map((c) => (
                    <div
                      key={c.id}
                      className={`ops-note-chip ${c.kind === 'change_request' ? 'change-req' : ''}`}
                    >
                      <div>
                        <strong>{c.author}</strong>
                        {c.kind === 'change_request' && (
                          <span className="ops-chip ops-chip-danger">
                            Change requested
                          </span>
                        )}
                        <small>{formatDateTime(c.createdAt)}</small>
                      </div>
                      <p>{c.message}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <div className="ops-review-footer">
            {sendBackOpen && (
              <div className="ops-sendback-box">
                <div className="ops-sendback-chips">
                  {SEND_BACK_REASONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className={`ops-filter-pill ${reason === chip ? 'active' : ''}`}
                      onClick={() => setReason(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  ref={reasonRef}
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Tell your teammate clearly what needs to be updated…"
                />
              </div>
            )}

            <div className="ops-review-actions">
              <button
                type="button"
                className="ops-btn-sendback"
                disabled={busy}
                onClick={() => {
                  if (!sendBackOpen) {
                    setSendBackOpen(true)
                    setTimeout(() => reasonRef.current?.focus(), 20)
                  } else {
                    void runDecision('send_back')
                  }
                }}
              >
                <RotateCcw size={15} />
                {sendBackOpen ? 'Confirm send back' : 'Send back'}
                <kbd>R</kbd>
              </button>
              {sendBackOpen && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSendBackOpen(false)
                    setReason('')
                  }}
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                className="ops-btn-approve"
                disabled={busy}
                onClick={() => void runDecision('approve')}
              >
                <Check size={15} />
                {busy ? 'Saving…' : 'Approve'}
                <kbd>A</kbd>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function MyTasksView({
  items,
  loading,
  onReload,
}: {
  items: MyWorkItem[]
  loading: boolean
  onReload: () => Promise<void>
}) {
  const { formatDate } = useWorkspaceDateTime()
  const [busyId, setBusyId] = useState('')

  async function quickStatus(item: MyWorkItem, nextStatus: TaskStatus) {
    setBusyId(item.task.id)
    try {
      await saveTask(
        item.projectId,
        { ...item.task, status: nextStatus },
        item.task,
      )
      toast.success(`Updated "${item.task.title}" to ${STATUS_LABELS[nextStatus]}`)
      await onReload()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyId('')
    }
  }

  if (loading && !items.length) {
    return <p className="ops-empty">Loading your tasks…</p>
  }
  if (!items.length) {
    return (
      <div className="ops-empty">
        <CheckCircle2 size={28} />
        <h2>No open tasks assigned to you</h2>
        <p>When a task is assigned to you inside a project, it will show up here.</p>
      </div>
    )
  }

  const buckets: Array<{
    key: MyWorkItem['bucket']
    title: string
    tone: string
  }> = [
    { key: 'returned', title: 'Returned to me', tone: 'danger' },
    { key: 'overdue', title: 'Overdue', tone: 'danger' },
    { key: 'today', title: 'Due today', tone: 'warn' },
    { key: 'week', title: 'Due this week', tone: 'info' },
    { key: 'later', title: 'Coming up later', tone: 'muted' },
  ]

  return (
    <div className="ops-my-work">
      {buckets.map((b) => {
        const rows = items.filter((i) => i.bucket === b.key)
        if (!rows.length) return null
        return (
          <section key={b.key} className="ops-work-bucket">
            <div className={`ops-work-bucket-head tone-${b.tone}`}>
              <h3>{b.title}</h3>
              <span>{rows.length}</span>
            </div>
            <div className="ops-work-bucket-rows">
              {rows.map((item) => (
                <div
                  key={`${item.projectId}:${item.task.id}`}
                  className="ops-my-task-row"
                >
                  <div className="ops-my-task-main">
                    <Link
                      to={`/operations/projects/${item.projectId}?task=${item.task.id}`}
                      className="ops-my-task-title"
                    >
                      {item.task.title}
                    </Link>
                    <small>
                      <Link to={`/operations/projects/${item.projectId}`}>
                        {item.propertyAddress || item.projectName}
                      </Link>{' '}
                      · {item.task.phase}
                      {item.isBlocked && ` · Waiting on: ${item.blockerTitle}`}
                    </small>
                  </div>
                  <span
                    className={`ops-due-pill ${item.bucket === 'overdue' ? 'late' : item.bucket === 'today' ? 'today' : ''}`}
                  >
                    <CalendarDays size={12} />
                    {item.task.dueDate
                      ? formatDate(dateOnly(item.task.dueDate))
                      : 'No date'}
                  </span>
                  <select
                    aria-label={`Change status for ${item.task.title}`}
                    className={`ops-inline-select status-${item.task.status}`}
                    value={item.task.status}
                    disabled={busyId === item.task.id}
                    onChange={(e) =>
                      void quickStatus(item, e.target.value as TaskStatus)
                    }
                  >
                    {TASK_STATUSES.filter(
                      (s) => s !== 'approved' || item.task.status === 'approved',
                    ).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                  <Link
                    to={`/operations/projects/${item.projectId}?task=${item.task.id}`}
                    className="ops-icon-link"
                    aria-label={`Open ${item.task.title}`}
                  >
                    <ArrowUpRight size={15} />
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function InboxView({
  items,
  loading,
  onRespondInvite,
  invitationBusy,
  onOpenReview,
}: {
  items: InboxItem[]
  loading: boolean
  onRespondInvite: (
    invitation: ProjectInvitation,
    action: 'accept' | 'decline',
  ) => Promise<void>
  invitationBusy: boolean
  onOpenReview: () => void
}) {
  if (loading && !items.length) {
    return <p className="ops-empty">Loading inbox…</p>
  }
  if (!items.length) {
    return (
      <div className="ops-empty">
        <Inbox size={28} />
        <h2>Your inbox is clear</h2>
        <p>
          Invitations, returned tasks, review requests, and behind-schedule
          alerts appear here automatically.
        </p>
      </div>
    )
  }

  const actionable = items.filter((i) => i.kind !== 'alert_update')
  const alerts = items.filter((i) => i.kind === 'alert_update')

  return (
    <div className="ops-inbox-stack">
      {actionable.length > 0 && (
        <section className="ops-work-bucket">
          <div className="ops-work-bucket-head tone-danger">
            <h3>Needs your action</h3>
            <span>{actionable.length}</span>
          </div>
          <div className="ops-work-bucket-rows">
            {actionable.map((item) => (
              <div key={item.id} className="ops-inbox-row">
                <div className={`ops-inbox-icon kind-${item.kind}`}>
                  {item.kind === 'invitation' ? (
                    <UserPlus size={16} />
                  ) : item.kind === 'returned' ? (
                    <RotateCcw size={16} />
                  ) : (
                    <ShieldAlert size={16} />
                  )}
                </div>
                <div className="ops-inbox-body">
                  <strong>{item.title}</strong>
                  <small>
                    {item.propertyAddress || item.projectName} · {item.subtitle}{' '}
                    · {formatRelativeAge(item.createdAt)}
                  </small>
                </div>
                <div className="ops-actions">
                  {item.kind === 'invitation' && item.invitation ? (
                    <>
                      <button
                        type="button"
                        className="ops-primary ops-btn-xs"
                        disabled={invitationBusy}
                        onClick={() =>
                          void onRespondInvite(item.invitation!, 'accept')
                        }
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="ops-btn-xs"
                        disabled={invitationBusy}
                        onClick={() =>
                          void onRespondInvite(item.invitation!, 'decline')
                        }
                      >
                        Decline
                      </button>
                    </>
                  ) : item.kind === 'review' ? (
                    <button
                      type="button"
                      className="ops-primary ops-btn-xs"
                      onClick={onOpenReview}
                    >
                      Review now
                    </button>
                  ) : (
                    <Link
                      className="ops-btn-sm"
                      to={`/operations/projects/${item.projectId}${item.taskId ? `?task=${item.taskId}` : ''}`}
                    >
                      Open task <ArrowUpRight size={14} />
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {alerts.length > 0 && (
        <section className="ops-work-bucket">
          <div className="ops-work-bucket-head tone-warn">
            <h3>
              <Bell size={14} /> Project status alerts
            </h3>
            <span>{alerts.length}</span>
          </div>
          <div className="ops-work-bucket-rows">
            {alerts.map((item) => (
              <Link
                key={item.id}
                to={`/operations/projects/${item.projectId}`}
                className="ops-inbox-row link"
              >
                <div className="ops-inbox-icon kind-alert_update">
                  {item.health === 'behind' ? (
                    <AlertCircle size={16} />
                  ) : (
                    <AlertTriangle size={16} />
                  )}
                </div>
                <div className="ops-inbox-body">
                  <strong>{item.propertyAddress || item.projectName}</strong>
                  <p>{item.title}</p>
                  <small>
                    {item.subtitle} by {item.actorName} ·{' '}
                    {formatRelativeAge(item.createdAt)}
                  </small>
                </div>
                <ArrowUpRight size={15} />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export function ProjectQuickPreview({
  summary,
  onClose,
  onPostUpdate,
}: {
  summary: ProjectSummary | null
  onClose: () => void
  onPostUpdate: (summary: ProjectSummary) => void
}) {
  const { formatDate } = useWorkspaceDateTime()
  const [full, setFull] = useState<ProjectRecord | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!summary) {
      setFull(null)
      return
    }
    let cancelled = false
    setLoading(true)
    void loadProject(summary.id)
      .then((proj) => {
        if (!cancelled) setFull(proj)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [summary?.id])

  if (!summary) return null

  const openTasks = (full?.tasks || [])
    .filter((t) => t.status !== 'done')
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
    .slice(0, 5)

  return (
    <aside className="ops-side-panel" aria-label="Project quick preview">
      <div className="ops-side-panel-head">
        <div className="ops-preview-title-wrap">
          <ProjectThumb
            url={summary.heroPhotoUrl}
            alt={summary.propertyAddress || summary.name}
            size="md"
          />
          <div>
            <span className="ops-eyebrow">{summary.currentStage}</span>
            <h2>{summary.propertyAddress || summary.name}</h2>
          </div>
        </div>
        <button
          type="button"
          className="ops-icon-btn"
          aria-label="Close preview"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </div>

      <div className="ops-side-panel-body">
        <div className="ops-preview-badges">
          <HealthBadge health={summary.health} stale={summary.isStaleUpdate} />
          <span className="ops-pill">{summary.status}</span>
          <span className="ops-hint">
            Lead: <b>{summary.owner || 'Needs owner'}</b>
          </span>
        </div>

        <div className="ops-preview-progress">
          <div className="ops-preview-progress-top">
            <span>
              <b>{summary.doneTasks}</b> of <b>{summary.totalTasks}</b> tasks
              done
            </span>
            <b>{summary.completion}%</b>
          </div>
          <div className="ops-bar-track">
            <i style={{ width: `${summary.completion}%` }} />
          </div>
          <div className="ops-preview-counts">
            {summary.overdueCount > 0 && (
              <span className="ops-chip ops-chip-danger">
                {summary.overdueCount} overdue
              </span>
            )}
            {summary.reviewCount > 0 && (
              <span className="ops-chip ops-chip-info">
                {summary.reviewCount} waiting review
              </span>
            )}
            {summary.changesRequestedCount > 0 && (
              <span className="ops-chip ops-chip-warn">
                {summary.changesRequestedCount} needs changes
              </span>
            )}
            {summary.mlsUrgentCount > 0 && (
              <span className="ops-chip ops-chip-warn">
                {summary.mlsUrgentCount} MLS due soon
              </span>
            )}
          </div>
        </div>

        <section className="ops-preview-section">
          <div className="ops-preview-section-head">
            <h3>Latest update</h3>
            <button
              type="button"
              className="ops-btn-xs"
              onClick={() => onPostUpdate(summary)}
            >
              <Mail size={12} /> Post update
            </button>
          </div>
          {summary.latestUpdate ? (
            <div className="ops-preview-update">
              <p>{summary.latestUpdate.summary}</p>
              <small>
                {summary.latestUpdate.authorName} ·{' '}
                {formatRelativeAge(summary.latestUpdate.createdAt)}
              </small>
            </div>
          ) : (
            <p className="ops-hint">
              No update posted yet. Share a quick check-in so everyone knows the
              status.
            </p>
          )}
        </section>

        <section className="ops-preview-section">
          <h3>Next open tasks</h3>
          {loading ? (
            <p className="ops-hint">Loading tasks…</p>
          ) : openTasks.length > 0 ? (
            <div className="ops-preview-tasks">
              {openTasks.map((t) => (
                <Link
                  key={t.id}
                  to={`/operations/projects/${summary.id}?task=${t.id}`}
                  className="ops-preview-task-row"
                >
                  <div>
                    <strong>{t.title}</strong>
                    <small>
                      {t.owner || 'Unassigned'} ·{' '}
                      {t.dueDate
                        ? formatDate(dateOnly(t.dueDate))
                        : 'No date'}
                    </small>
                  </div>
                  <TaskStatusBadge status={t.status} />
                </Link>
              ))}
            </div>
          ) : (
            <p className="ops-hint">All tasks are complete.</p>
          )}
        </section>
      </div>

      <div className="ops-side-panel-foot">
        <button
          type="button"
          onClick={() => onPostUpdate(summary)}
        >
          Post update
        </button>
        <Link
          className="ops-primary ops-btn-link"
          to={`/operations/projects/${summary.id}`}
        >
          Open project <ArrowUpRight size={15} />
        </Link>
      </div>
    </aside>
  )
}
