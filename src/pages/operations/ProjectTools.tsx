import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { MemberIdentity } from './MemberIdentity'
import { useOperationsDialog } from './useOperationsDialog'
import {
  useState,
  useRef,
  useEffect,
  lazy,
  Suspense,
  type FormEvent,
} from 'react'
import type { ProjectLive } from './useProjectLive'
const SharedTaskText = lazy(() => import('./SharedTaskText'))
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Download,
  FileText,
  History,
  MessageSquare,
  Reply,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { toast } from '@/lib/feedback'
import {
  buildProcedure,
  dateOnly,
  formatRelativeAge,
  isSocialTask,
  isSystemComment,
  PROJECT_STAGES,
  STATUS_LABELS,
  TASK_STATUSES,
  taskBlocker,
  mlsTaskDueDate,
  type CommentKind,
  type OperationsMember,
  type ProjectComment,
  type ProjectRecord,
  type ProjectAsset,
  type ProjectTask,
  type ProjectStage,
} from '@/domain/operations'
import {
  decideTaskReview,
  downloadContentPlan,
  toggleCommentResolved,
} from './operations-api'

function localDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}

export function TaskDrawer({
  task,
  live,
  onCanonicalTask,
  onSharedPending,
  project,
  members,
  busy,
  onClose,
  onSave,
  onComment,
  onProjectUpdated,
  onDelete,
  error,
}: {
  task: ProjectTask
  live?: ProjectLive
  onSharedPending?: (pending: boolean) => void
  onCanonicalTask?: (task: ProjectTask, version?: number) => void
  project: ProjectRecord
  members: OperationsMember[]
  busy: boolean
  onClose: () => void
  onSave: (
    task: ProjectTask,
    expected: ProjectTask | null,
    sharedFields?: string[],
    expectedAssets?: ProjectAsset[],
  ) => Promise<boolean>
  onComment: (
    message: string,
    options?: { parentCommentId?: string; kind?: CommentKind },
  ) => Promise<boolean>
  onProjectUpdated?: (project: ProjectRecord) => void
  onDelete: () => Promise<boolean>
  error: string
}) {
  const { formatDate, formatDateTime } = useWorkspaceDateTime()
  const { user } = useAuth()
  const [sharedPending, setSharedPending] = useState<Record<string, boolean>>(
    {},
  )
  const waiting = Object.values(sharedPending).some(Boolean)
  const [drawerTab, setDrawerTab] = useState<'details' | 'notes'>('details')
  const [draft, setDraft] = useState(task)
  const [comment, setComment] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [sendBackOpen, setSendBackOpen] = useState(false)
  const [sendBackReason, setSendBackReason] = useState('')
  const [reviewBusy, setReviewBusy] = useState(false)
  const [localError, setLocalError] = useState('')
  const reviewAssets = useRef(project.assets)
  const baseline = useRef(task)
  const persisted = project.tasks.some((value) => value.id === task.id)

  useEffect(() => {
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy && !waiting) onClose()
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [busy, waiting, onClose])

  useEffect(() => {
    const previous = baseline.current
    setDraft((current) => {
      const next = { ...current }
      const base = { ...previous }
      const reviewedContentChanged = [
        'description',
        'caption',
        'title',
        'assetIds',
        'platform',
      ].some(
        (key) =>
          JSON.stringify(previous[key as keyof ProjectTask]) !==
          JSON.stringify(task[key as keyof ProjectTask]),
      )
      for (const key of Object.keys(task) as (keyof ProjectTask)[]) {
        if (
          JSON.stringify(current[key]) === JSON.stringify(previous[key]) ||
          JSON.stringify(current[key]) === JSON.stringify(task[key]) ||
          key === 'description' ||
          key === 'caption'
        ) {
          Object.assign(next, { [key]: task[key] })
          Object.assign(base, { [key]: task[key] })
        }
      }
      if (
        reviewedContentChanged &&
        ['approved', 'done'].includes(current.status) &&
        current.status !== previous.status
      ) {
        next.status = task.status
        base.status = task.status
        setLocalError(
          'This task was updated while you were reviewing. Check the latest version before approving.',
        )
      }
      baseline.current = base
      return next
    })
  }, [task])

  const focusTask = live?.focus
  useEffect(() => {
    focusTask?.(task.id, 'task')
    return () => focusTask?.()
  }, [focusTask, task.id])

  const pendingFields = useRef<Record<string, boolean>>({})
  const textPending = (field: string, pending: boolean) => {
    pendingFields.current[field] = pending
    setSharedPending({ ...pendingFields.current })
    onSharedPending?.(Object.values(pendingFields.current).some(Boolean))
  }
  useEffect(() => () => onSharedPending?.(false), [onSharedPending])

  const patch = (value: Partial<ProjectTask>) =>
    setDraft((current) => ({ ...current, ...value }))

  const canApprove =
    user?.role !== 'assistant' &&
    (['admin', 'broker'].includes(user?.role || '') ||
      draft.approverId === user?.id)
  const blockers = project.tasks.filter((t) => t.blockedBy === task.id)
  const saved = project.tasks.some((t) => t.id === task.id)
  const social = isSocialTask(draft)

  const taskComments = project.comments.filter(
    (c) => c.taskId === task.id && !isSystemComment(c),
  )
  const rootComments = taskComments.filter((c) => !c.parentCommentId)
  const repliesByParent = new Map<string, ProjectComment[]>()
  for (const c of taskComments) {
    if (!c.parentCommentId) continue
    const list = repliesByParent.get(c.parentCommentId) || []
    list.push(c)
    repliesByParent.set(c.parentCommentId, list)
  }
  const taskHistory = (project.auditEvents || []).filter(
    (e) => e.taskId === task.id,
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    setLocalError('')
    if (waiting) {
      setLocalError(
        'Wait a moment for shared text to finish saving before closing.',
      )
      return
    }
    if (
      await onSave(
        draft,
        persisted ? baseline.current : null,
        persisted && live ? ['description', 'caption'] : [],
        reviewAssets.current,
      )
    ) {
      setLocalError('')
      toast.success(saved ? 'Task saved' : 'Task added')
    } else {
      setLocalError('Changes were not saved. Check the message below and retry.')
    }
  }

  async function handleQuickReview(decision: 'approve' | 'send_back') {
    if (reviewBusy || waiting) return
    if (decision === 'send_back' && sendBackReason.trim().length < 3) {
      setLocalError('Write a short note explaining what needs to be changed.')
      return
    }
    setReviewBusy(true)
    setLocalError('')
    try {
      const updated = await decideTaskReview(
        project.id,
        task.id,
        decision,
        baseline.current,
        reviewAssets.current,
        sendBackReason.trim(),
      )
      onProjectUpdated?.(updated)
      toast.success(
        decision === 'approve' ? 'Task approved' : 'Sent back for changes',
      )
      setSendBackOpen(false)
      setSendBackReason('')
    } catch (e) {
      setLocalError((e as Error).message)
    } finally {
      setReviewBusy(false)
    }
  }

  async function post() {
    if (!comment.trim()) return
    if (await onComment(comment.trim())) setComment('')
  }

  async function postReply(parentId: string) {
    if (!replyText.trim()) return
    if (
      await onComment(replyText.trim(), {
        parentCommentId: parentId,
        kind: 'comment',
      })
    ) {
      setReplyText('')
      setReplyTo(null)
    }
  }

  async function handleResolve(commentId: string, resolved: boolean) {
    try {
      const updated = await toggleCommentResolved(
        project.id,
        commentId,
        resolved,
      )
      onProjectUpdated?.(updated)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <aside
      className="ops-nonmodal-drawer"
      role="region"
      aria-labelledby="task-title"
    >
      <div className="ops-side-panel-head">
        <div>
          <span className="ops-eyebrow">{draft.phase}</span>
          <h2 id="task-title">{saved ? 'Task details' : 'New task'}</h2>
        </div>
        <button
          type="button"
          className="ops-icon-btn"
          aria-label="Close task panel"
          disabled={busy || waiting}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>

      <div className="ops-drawer-subhead">
        <div className="ops-deliverable-summary">
          <MemberIdentity
            name={draft.owner || 'Unassigned'}
            id={draft.ownerId}
            members={members}
          />
          <span className={`ops-pill status-${draft.status}`}>
            {STATUS_LABELS[draft.status]}
          </span>
          <span className="ops-hint">
            {draft.dueDate ? formatDate(dateOnly(draft.dueDate)) : 'No due date'}
          </span>
        </div>

        {saved && (
          <div className="ops-tabs inline" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'details'}
              className={drawerTab === 'details' ? 'active' : ''}
              onClick={() => setDrawerTab('details')}
            >
              Details
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerTab === 'notes'}
              className={drawerTab === 'notes' ? 'active' : ''}
              onClick={() => setDrawerTab('notes')}
            >
              <MessageSquare size={13} /> Notes &amp; History
              {rootComments.length > 0 && <small>{rootComments.length}</small>}
            </button>
          </div>
        )}
      </div>

      <div className="ops-side-panel-body">
        {saved && draft.status === 'in_review' && canApprove && (
          <div className="ops-drawer-review-banner">
            <div className="ops-drawer-review-top">
              <strong>Waiting for your review</strong>
              <div className="ops-actions">
                <button
                  type="button"
                  className="ops-btn-sendback ops-btn-xs"
                  disabled={reviewBusy || waiting}
                  onClick={() => setSendBackOpen((v) => !v)}
                >
                  <RotateCcw size={13} /> Send back
                </button>
                <button
                  type="button"
                  className="ops-btn-approve ops-btn-xs"
                  disabled={reviewBusy || waiting}
                  onClick={() => void handleQuickReview('approve')}
                >
                  <Check size={13} /> Approve
                </button>
              </div>
            </div>
            {sendBackOpen && (
              <div className="ops-sendback-inline">
                <textarea
                  rows={2}
                  value={sendBackReason}
                  onChange={(e) => setSendBackReason(e.target.value)}
                  placeholder="What should your teammate fix?"
                />
                <button
                  type="button"
                  className="ops-btn-sendback ops-btn-xs"
                  disabled={reviewBusy || sendBackReason.trim().length < 3}
                  onClick={() => void handleQuickReview('send_back')}
                >
                  Send back with note
                </button>
              </div>
            )}
          </div>
        )}

        {drawerTab === 'details' ? (
          <form id="ops-task-form" onSubmit={(e) => void submit(e)}>
            <fieldset disabled={busy}>
              <label>
                Task name
                <input
                  required
                  maxLength={240}
                  value={draft.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  autoFocus={!saved}
                  placeholder="Example: Upload edited listing photos"
                />
              </label>

              <div className="ops-form-grid">
                <label>
                  Status
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      patch({ status: e.target.value as ProjectTask['status'] })
                    }
                  >
                    {TASK_STATUSES.filter(
                      (s) =>
                        s !== 'approved' ||
                        canApprove ||
                        draft.status === 'approved',
                    ).map((s) => (
                      <option value={s} key={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Assigned to
                  <select
                    aria-label="Assigned to"
                    value={draft.ownerId}
                    onChange={(e) => {
                      const member = members.find(
                        (m) => m.id === e.target.value,
                      )
                      patch({
                        ownerId: e.target.value,
                        owner: member?.name || '',
                      })
                    }}
                  >
                    <option value="">
                      {draft.owner && !draft.ownerId
                        ? `${draft.owner} (pick a teammate)`
                        : 'Unassigned'}
                    </option>
                    {members.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Due date
                  <input
                    type="date"
                    value={dateOnly(draft.dueDate)}
                    onChange={(e) => patch({ dueDate: e.target.value })}
                  />
                </label>

                <label>
                  Project stage
                  <select
                    value={draft.phase}
                    onChange={(e) =>
                      patch({ phase: e.target.value as ProjectStage })
                    }
                  >
                    {PROJECT_STAGES.filter((s) => s !== 'Completed').map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="ops-drawer-section">
                <label>
                  Instructions &amp; notes
                  {persisted && live ? (
                    <Suspense
                      fallback={<p role="status">Loading shared notes…</p>}
                    >
                      <SharedTaskText
                        task={task}
                        field="description"
                        live={live}
                        onValue={(value) => patch({ description: value })}
                        onSaved={(value, version) =>
                          onCanonicalTask?.(value, version)
                        }
                        onPending={textPending}
                      />
                    </Suspense>
                  ) : (
                    <textarea
                      rows={3}
                      maxLength={5000}
                      value={draft.description}
                      onChange={(e) => patch({ description: e.target.value })}
                      placeholder="Add clear steps, links, or checklist details…"
                    />
                  )}
                </label>
              </div>

              {social ? (
                <div className="ops-drawer-section ops-social-box">
                  <h4>
                    <Sparkles size={14} /> Social post details
                  </h4>
                  <div className="ops-form-grid">
                    <label>
                      Platform
                      <select
                        value={draft.platform}
                        onChange={(e) => patch({ platform: e.target.value })}
                      >
                        <option value="">Choose platform</option>
                        {[
                          'Instagram',
                          'Facebook',
                          'LinkedIn',
                          'YouTube',
                          'TikTok',
                          'MLS',
                          'Website',
                          'Email',
                        ].map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Post date
                      <input
                        type="date"
                        value={dateOnly(draft.publishDate)}
                        onChange={(e) => patch({ publishDate: e.target.value })}
                      />
                    </label>
                  </div>
                  <label>
                    Post caption
                    {persisted && live ? (
                      <Suspense
                        fallback={<p role="status">Loading shared caption…</p>}
                      >
                        <SharedTaskText
                          task={task}
                          field="caption"
                          live={live}
                          onValue={(value) => patch({ caption: value })}
                          onSaved={(value, version) =>
                            onCanonicalTask?.(value, version)
                          }
                          onPending={textPending}
                        />
                      </Suspense>
                    ) : (
                      <textarea
                        rows={4}
                        value={draft.caption}
                        maxLength={5000}
                        onChange={(e) => patch({ caption: e.target.value })}
                      />
                    )}
                  </label>
                  <div className="ops-form-grid">
                    <label>
                      Posting status
                      <select
                        value={draft.publicationStatus}
                        onChange={(e) =>
                          patch({
                            publicationStatus: e.target
                              .value as ProjectTask['publicationStatus'],
                          })
                        }
                      >
                        <option value="planned">Planned</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="published">Published</option>
                      </select>
                    </label>
                    <label>
                      Scheduled or live post link
                      <input
                        type="url"
                        placeholder="https://…"
                        value={draft.schedulerUrl}
                        onChange={(e) =>
                          patch({ schedulerUrl: e.target.value })
                        }
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <details className="ops-detail-group">
                  <summary>Add social post details (optional)</summary>
                  <div className="ops-form-grid">
                    <label>
                      Platform
                      <select
                        value={draft.platform}
                        onChange={(e) => patch({ platform: e.target.value })}
                      >
                        <option value="">None</option>
                        {[
                          'Instagram',
                          'Facebook',
                          'LinkedIn',
                          'YouTube',
                          'TikTok',
                          'MLS',
                          'Website',
                          'Email',
                        ].map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Post date
                      <input
                        type="date"
                        value={dateOnly(draft.publishDate)}
                        onChange={(e) => patch({ publishDate: e.target.value })}
                      />
                    </label>
                  </div>
                </details>
              )}

              <div className="ops-drawer-section">
                <h4>
                  <FileText size={14} /> Attached files ({draft.assetIds.length})
                </h4>
                {project.assets.length > 0 ? (
                  <div className="ops-asset-picker">
                    {project.assets.map((asset) => (
                      <label key={asset.id} className="ops-check">
                        <input
                          type="checkbox"
                          checked={draft.assetIds.includes(asset.id)}
                          onChange={(e) =>
                            patch({
                              assetIds: e.target.checked
                                ? [...draft.assetIds, asset.id]
                                : draft.assetIds.filter((id) => id !== asset.id),
                            })
                          }
                        />
                        <span>{asset.name}</span>
                        <a href={asset.url} target="_blank" rel="noreferrer">
                          Open
                        </a>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="ops-hint">
                    Upload files in the <b>Files &amp; Links</b> tab to attach
                    them here.
                  </p>
                )}
              </div>

              <div className="ops-drawer-section">
                <h4>Approval &amp; dependencies</h4>
                <div className="ops-form-grid">
                  <label className="ops-check">
                    <input
                      type="checkbox"
                      disabled={!project.capabilities?.manage}
                      checked={draft.requiresApproval}
                      onChange={(e) =>
                        patch({ requiresApproval: e.target.checked })
                      }
                    />
                    Needs broker approval
                  </label>
                  <label>
                    Reviewer
                    <select
                      disabled={!project.capabilities?.manage}
                      value={draft.approverId}
                      onChange={(e) => patch({ approverId: e.target.value })}
                    >
                      <option value="">Broker or admin</option>
                      {members
                        .filter((m) => m.role !== 'assistant')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                {draft.approvedBy && (
                  <p className="ops-success">
                    Approved by{' '}
                    {members.find((m) => m.id === draft.approvedBy)?.name ||
                      draft.approvedBy}
                    . Editing content or files will request a fresh review.
                  </p>
                )}
                <label>
                  Waiting for another task
                  <select
                    value={draft.blockedBy}
                    onChange={(e) => patch({ blockedBy: e.target.value })}
                  >
                    <option value="">Not waiting on anything</option>
                    {project.tasks
                      .filter((t) => t.id !== draft.id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                  </select>
                </label>
                {taskBlocker(draft, project.tasks) && (
                  <p className="ops-warning">
                    Waiting on: {taskBlocker(draft, project.tasks)}
                  </p>
                )}
                {blockers.length > 0 && (
                  <p className="ops-hint">
                    {blockers.length} other task
                    {blockers.length === 1 ? '' : 's'} depend on this one.
                  </p>
                )}
              </div>

              <div className="ops-tool-links">
                <Link
                  to={
                    project.listingId
                      ? `/inventory/listings/${project.listingId}`
                      : '/listings'
                  }
                >
                  Open listing vault <ArrowUpRight size={14} />
                </Link>
                <Link to="/marketing/brand-marketing-hub">
                  Open Brand Hub <ArrowUpRight size={14} />
                </Link>
              </div>

              {(localError || error) && (
                <div className="ops-error" role="alert">
                  {error || localError}
                </div>
              )}

              {saved &&
                (!task.requiresApproval ||
                  ['admin', 'broker'].includes(user?.role || '')) && (
                  <details className="ops-remove">
                    <summary>Remove task</summary>
                    <p>
                      Remove this task from the project. Notes remain in project
                      history.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      className="ops-danger"
                      onClick={() => void onDelete()}
                    >
                      Remove task
                    </button>
                  </details>
                )}
            </fieldset>
          </form>
        ) : (
          <div className="ops-drawer-notes-tab">
            <div className="ops-note-composer">
              <textarea
                value={comment}
                maxLength={5000}
                onChange={(e) => setComment(e.target.value)}
                rows={2}
                placeholder="Leave feedback or ask a question about this task…"
              />
              <button
                type="button"
                className="ops-primary"
                disabled={busy || !comment.trim()}
                onClick={() => void post()}
              >
                <Send size={14} /> Post note
              </button>
            </div>

            <div className="ops-thread-list">
              {rootComments.map((c) => {
                const replies = repliesByParent.get(c.id) || []
                return (
                  <article
                    key={c.id}
                    className={`ops-thread-card ${c.kind === 'change_request' ? 'change-req' : ''} ${c.resolvedAt ? 'resolved' : ''}`}
                  >
                    <div className="ops-thread-head">
                      <MemberIdentity
                        name={c.author}
                        id={c.authorId}
                        members={members}
                      />
                      {c.kind === 'change_request' && (
                        <span className="ops-chip ops-chip-danger">
                          Sent back
                        </span>
                      )}
                      {c.resolvedAt && (
                        <span className="ops-chip ops-chip-success">
                          <CheckCircle2 size={11} /> Resolved
                        </span>
                      )}
                      <small>{formatDateTime(c.createdAt)}</small>
                    </div>
                    <p className="ops-prewrap">{c.message}</p>
                    <div className="ops-thread-actions">
                      <button
                        type="button"
                        className="ops-link-btn"
                        onClick={() => {
                          setReplyTo(replyTo === c.id ? null : c.id)
                          setReplyText('')
                        }}
                      >
                        <Reply size={12} /> Reply
                      </button>
                      <button
                        type="button"
                        className="ops-link-btn"
                        onClick={() => void handleResolve(c.id, !c.resolvedAt)}
                      >
                        {c.resolvedAt ? 'Reopen' : 'Mark resolved'}
                      </button>
                    </div>

                    {replies.length > 0 && (
                      <div className="ops-pulse-replies">
                        {replies.map((r) => (
                          <div key={r.id} className="ops-pulse-reply">
                            <strong>{r.author}</strong>
                            <span>{r.message}</span>
                            <small>{formatRelativeAge(r.createdAt)}</small>
                          </div>
                        ))}
                      </div>
                    )}

                    {replyTo === c.id && (
                      <div className="ops-inline-reply">
                        <input
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Write a reply…"
                          autoFocus
                        />
                        <button
                          type="button"
                          className="ops-primary ops-btn-xs"
                          disabled={busy || !replyText.trim()}
                          onClick={() => void postReply(c.id)}
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </article>
                )
              })}
              {!rootComments.length && (
                <p className="ops-hint">No notes on this task yet.</p>
              )}
            </div>

            {taskHistory.length > 0 && (
              <details className="ops-detail-group">
                <summary>
                  <History size={13} /> Task history ({taskHistory.length})
                </summary>
                <div className="ops-history-list">
                  {taskHistory.map((h) => (
                    <div key={h.id} className="ops-history-row">
                      <span className="ops-history-dot" />
                      <div className="ops-history-body">
                        <span>
                          <b>{h.actorName}</b> — {h.summary}
                        </span>
                        <small>{formatDateTime(h.createdAt)}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </div>

      {drawerTab === 'details' && (
        <div className="ops-side-panel-foot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            form="ops-task-form"
            disabled={waiting || busy}
            className="ops-primary"
          >
            {busy ? 'Saving…' : saved ? 'Save task' : 'Add task'}
          </button>
        </div>
      )}
    </aside>
  )
}

export function ProjectSettings({
  members,
  project,
  busy,
  onClose,
  onSave,
  onProcedure,
  onDelete,
  error,
}: {
  project: ProjectRecord
  members: OperationsMember[]
  busy: boolean
  onClose: () => void
  onSave: (p: ProjectRecord) => Promise<boolean>
  onProcedure: (phase: ProjectStage, anchor: string) => Promise<boolean>
  onDelete: (confirmation: string) => Promise<boolean>
  error: string
}) {
  const dialog = useOperationsDialog(onClose, busy)
  const { user } = useAuth()
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [draft, setDraft] = useState(project)
  const [phase, setPhase] = useState<ProjectStage>('Marketing')
  const [anchor, setAnchor] = useState(dateOnly(project.signedDate))
  const [notice, setNotice] = useState('')
  const patch = (value: Partial<ProjectRecord>) =>
    setDraft((p) => ({ ...p, ...value }))
  const workflow = (value: Partial<ProjectRecord['workflow']>) =>
    setDraft((p) => ({ ...p, workflow: { ...p.workflow, ...value } }))

  function choosePhase(value: ProjectStage) {
    setPhase(value)
    setAnchor(
      dateOnly(
        value === 'Marketing'
          ? project.signedDate
          : value === 'Under Contract'
            ? project.workflow.contractDate
            : project.workflow.closingDate,
      ),
    )
  }

  async function apply() {
    if (!anchor) return
    const count = buildProcedure(
      phase,
      anchor,
      project.owner,
      project.tasks,
      project.workflow.launchDate,
      project.workflow,
    ).length
    if (!count) {
      setNotice('These template tasks are already in your project.')
      return
    }
    if (await onProcedure(phase, anchor))
      setNotice(`${count} tasks added. Close settings to view them.`)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next = { ...draft }
    const mlsDatesChanged =
      draft.signedDate !== project.signedDate ||
      ['mlsListingDate', 'mlsEnteredAt', 'clearCooperationDueDate'].some(
        (key) =>
          draft.workflow[key as keyof ProjectRecord['workflow']] !==
          project.workflow[key as keyof ProjectRecord['workflow']],
      )
    if (mlsDatesChanged)
      next.tasks = next.tasks.map((task) =>
        task.presetKey.startsWith('mls:v1:') && task.status !== 'done'
          ? {
              ...task,
              dueDate: mlsTaskDueDate(
                task.presetKey.slice('mls:v1:'.length),
                draft.signedDate,
                draft.workflow,
              ),
            }
          : task,
      )
    if (draft.workflow.launchDate !== project.workflow.launchDate) {
      next.tasks = next.tasks.map((t) =>
        t.presetKey.startsWith('content:') && t.publicationStatus === 'planned'
          ? {
              ...t,
              publishDate:
                buildProcedure(
                  'Marketing',
                  draft.signedDate,
                  draft.owner,
                  [],
                  draft.workflow.launchDate,
                ).find((x) => x.presetKey === t.presetKey)?.publishDate ||
                t.publishDate,
            }
          : t,
      )
    }
    await onSave(next)
  }

  return (
    <div className="ops-overlay">
      <section
        className="ops-modal"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="ops-section-heading">
          <h2 id="settings-title">Project settings</h2>
          <button
            disabled={busy}
            aria-label="Close settings"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={(e) => void submit(e)}>
          <fieldset disabled={busy}>
            <label>
              Project name
              <input
                required
                maxLength={200}
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <div className="ops-form-grid">
              <label>
                Project lead
                <MemberIdentity
                  name={draft.owner}
                  id={draft.ownerUserId}
                  members={members}
                />
                <small>Change lead in Manage team.</small>
              </label>
              <label>
                Current stage
                <select
                  value={draft.currentStage}
                  onChange={(e) =>
                    patch({
                      currentStage: e.target.value as ProjectStage,
                      status:
                        e.target.value === 'Completed'
                          ? 'Complete'
                          : draft.status === 'Complete'
                            ? 'Active'
                            : draft.status,
                    })
                  }
                >
                  {PROJECT_STAGES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Project status
                <select
                  value={draft.status}
                  onChange={(e) =>
                    patch({
                      status: e.target.value as ProjectRecord['status'],
                    })
                  }
                >
                  {['Active', 'Paused', 'Delayed', 'Complete'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Final outcome
                <select
                  value={draft.workflow.result}
                  onChange={(e) =>
                    workflow({
                      result: e.target
                        .value as ProjectRecord['workflow']['result'],
                    })
                  }
                >
                  <option value="">Still in progress</option>
                  {['sold', 'leased', 'withdrawn', 'expired', 'cancelled'].map(
                    (s) => (
                      <option value={s} key={s}>
                        {s[0].toUpperCase() + s.slice(1)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Agreement signed
                <input
                  type="date"
                  value={dateOnly(draft.signedDate)}
                  onChange={(e) => patch({ signedDate: e.target.value })}
                />
              </label>
              <label>
                Project target date
                <input
                  type="date"
                  value={dateOnly(draft.dueDate)}
                  onChange={(e) => patch({ dueDate: e.target.value })}
                />
              </label>
              <label>
                Target launch
                <input
                  type="date"
                  value={dateOnly(draft.workflow.launchDate)}
                  onChange={(e) => workflow({ launchDate: e.target.value })}
                />
              </label>
              <label>
                Under contract date
                <input
                  type="date"
                  value={dateOnly(draft.workflow.contractDate)}
                  onChange={(e) => workflow({ contractDate: e.target.value })}
                />
              </label>
              <label>
                Closing date
                <input
                  type="date"
                  value={dateOnly(draft.workflow.closingDate)}
                  onChange={(e) => workflow({ closingDate: e.target.value })}
                />
              </label>
            </div>
            <p className="ops-hint">
              Changing Target launch updates planned social posts automatically.
              Scheduled or published posts keep their dates.
            </p>
            <label>
              Signed agreement reference
              <input
                maxLength={500}
                value={draft.workflow.agreementReference}
                onChange={(e) =>
                  workflow({ agreementReference: e.target.value })
                }
              />
            </label>
            <details>
              <summary>MLS dates &amp; deadlines</summary>
              <p className="ops-hint">
                Rule 302 uses the Listing Date, not the marketing launch date.
                Updating these dates recalculates open MLS checklist deadlines.
              </p>
              <div className="ops-form-grid">
                <label>
                  MLS Listing Date
                  <input
                    type="date"
                    value={
                      draft.workflow.mlsListingDate ||
                      dateOnly(draft.signedDate)
                    }
                    onChange={(e) =>
                      workflow({ mlsListingDate: e.target.value })
                    }
                  />
                </label>
                <label>
                  Retained original Listing Date
                  <input
                    type="date"
                    value={draft.workflow.originalListingDate || ''}
                    onChange={(e) =>
                      workflow({ originalListingDate: e.target.value })
                    }
                  />
                </label>
                <label>
                  Clear Cooperation deadline
                  <input
                    type="date"
                    value={draft.workflow.clearCooperationDueDate || ''}
                    onChange={(e) =>
                      workflow({ clearCooperationDueDate: e.target.value })
                    }
                  />
                </label>
                <label>
                  MLS entered at (your local time)
                  <input
                    type="datetime-local"
                    value={localDateTime(draft.workflow.mlsEnteredAt || '')}
                    onChange={(e) =>
                      workflow({
                        mlsEnteredAt: e.target.value
                          ? new Date(e.target.value).toISOString()
                          : '',
                      })
                    }
                  />
                </label>
              </div>
            </details>
            {error && (
              <div className="ops-error" role="alert">
                {error}
              </div>
            )}
            <div className="ops-actions end">
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="ops-primary">
                Save settings
              </button>
            </div>
          </fieldset>
        </form>
        <section className="ops-procedure">
          <h3>Add stage checklists</h3>
          <p className="ops-hint">
            Add standard checklists for Marketing, Under Contract, or Closing
            without overwriting existing tasks.
          </p>
          <div className="ops-form-grid">
            <label>
              Checklist template
              <select
                value={phase}
                onChange={(e) => choosePhase(e.target.value as ProjectStage)}
              >
                {['Marketing', 'Under Contract', 'Closed'].map((s) => (
                  <option key={s} value={s}>
                    {s === 'Closed' ? 'Closing prep & follow-up' : s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {phase === 'Closed'
                ? 'Closing date'
                : phase === 'Under Contract'
                  ? 'Contract date'
                  : 'Signed date'}
              <input
                type="date"
                value={anchor}
                onChange={(e) => setAnchor(e.target.value)}
              />
            </label>
          </div>
          <div className="ops-actions">
            <button disabled={busy || !anchor} onClick={() => void apply()}>
              Add missing tasks
            </button>
            <button onClick={() => downloadContentPlan(project)}>
              <Download size={14} /> Export social plan
            </button>
          </div>
          {notice && (
            <p className="ops-success" role="status">
              {notice}
            </p>
          )}
        </section>
        {['admin', 'broker'].includes(user?.role || '') && (
          <details className="ops-remove">
            <summary>Delete project</summary>
            <p>
              Permanently delete this project, its tasks, and its notes. Linked
              listing, CRM, and deal records stay untouched.
            </p>
            <label>
              Type delete to confirm
              <input
                autoComplete="off"
                value={deleteConfirmation}
                onChange={(e) => setDeleteConfirmation(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="ops-danger"
              disabled={busy || deleteConfirmation !== 'delete'}
              onClick={() => void onDelete(deleteConfirmation)}
            >
              Delete project permanently
            </button>
          </details>
        )}
      </section>
    </div>
  )
}
