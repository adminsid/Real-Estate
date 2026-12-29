import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  History,
  Megaphone,
  MessageSquare,
  Reply,
  RotateCcw,
  Send,
} from 'lucide-react'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { toast } from '@/lib/feedback'
import {
  formatRelativeAge,
  isSystemComment,
  type OperationsMember,
  type ProjectComment,
  type ProjectRecord,
  type ProjectTask,
} from '@/domain/operations'
import { MemberIdentity } from './MemberIdentity'
import { HealthBadge } from './OperationsBadges'
import { appendComment, toggleCommentResolved } from './operations-api'

export function ProjectActivityPanel({
  project,
  members,
  busy,
  onOpenTask,
  onOpenPostUpdate,
  onProjectUpdated,
}: {
  project: ProjectRecord
  members: OperationsMember[]
  busy: boolean
  onOpenTask: (task: ProjectTask) => void
  onOpenPostUpdate: () => void
  onProjectUpdated: (project: ProjectRecord) => void
}) {
  const { formatDateTime } = useWorkspaceDateTime()
  const [subTab, setSubTab] = useState<'updates' | 'notes' | 'history'>('updates')
  const [noteText, setNoteText] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [showResolved, setShowResolved] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const updates = project.updates || []
  const humanNotes = useMemo(
    () =>
      project.comments.filter(
        (c) => !isSystemComment(c) && c.kind !== 'update_reply',
      ),
    [project.comments],
  )
  const updateReplies = useMemo(
    () => project.comments.filter((c) => c.kind === 'update_reply'),
    [project.comments],
  )
  const rootNotes = useMemo(
    () => humanNotes.filter((c) => !c.parentCommentId),
    [humanNotes],
  )
  const repliesByParent = useMemo(() => {
    const map = new Map<string, ProjectComment[]>()
    for (const c of humanNotes) {
      if (!c.parentCommentId) continue
      const list = map.get(c.parentCommentId) || []
      list.push(c)
      map.set(c.parentCommentId, list)
    }
    return map
  }, [humanNotes])

  const historyItems = useMemo(() => {
    const events = (project.auditEvents || []).map((e) => ({
      id: `audit:${e.id}`,
      actor: e.actorName,
      actorId: e.actorUserId,
      summary: e.summary,
      createdAt: e.createdAt,
      taskId: e.taskId,
    }))
    if (events.length > 0) return events
    // Fallback to legacy system comments for older projects
    return project.comments
      .filter((c) => isSystemComment(c))
      .map((c) => ({
        id: `legacy:${c.id}`,
        actor: c.author,
        actorId: c.authorId,
        summary: c.message,
        createdAt: c.createdAt,
        taskId: c.taskId,
      }))
      .reverse()
  }, [project.auditEvents, project.comments])

  async function postNote() {
    if (!noteText.trim() || submitting) return
    setSubmitting(true)
    try {
      const updated = await appendComment(project.id, noteText.trim(), '')
      onProjectUpdated(updated)
      setNoteText('')
      toast.success('Note posted')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  async function postReply(
    parentId: string,
    taskId: string,
    kind: 'comment' | 'update_reply',
  ) {
    if (!replyText.trim() || submitting) return
    setSubmitting(true)
    try {
      const updated = await appendComment(project.id, replyText.trim(), taskId, {
        parentCommentId: parentId,
        kind,
      })
      onProjectUpdated(updated)
      setReplyText('')
      setReplyTo(null)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  async function setResolved(commentId: string, resolved: boolean) {
    setSubmitting(true)
    try {
      const updated = await toggleCommentResolved(
        project.id,
        commentId,
        resolved,
      )
      onProjectUpdated(updated)
      toast.success(resolved ? 'Marked resolved' : 'Thread reopened')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  const visibleRoots = rootNotes.filter((n) => showResolved || !n.resolvedAt)
  const resolvedCount = rootNotes.filter((n) => !!n.resolvedAt).length

  return (
    <section className="ops-panel">
      <div className="ops-section-heading">
        <div className="ops-filter-pills" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'updates'}
            className={`ops-filter-pill ${subTab === 'updates' ? 'active' : ''}`}
            onClick={() => setSubTab('updates')}
          >
            <Megaphone size={13} /> Updates ({updates.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'notes'}
            className={`ops-filter-pill ${subTab === 'notes' ? 'active' : ''}`}
            onClick={() => setSubTab('notes')}
          >
            <MessageSquare size={13} /> Notes &amp; Replies ({rootNotes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            className={`ops-filter-pill ${subTab === 'history' ? 'active' : ''}`}
            onClick={() => setSubTab('history')}
          >
            <History size={13} /> History ({historyItems.length})
          </button>
        </div>

        {subTab === 'updates' && (
          <button
            type="button"
            className="ops-primary"
            onClick={onOpenPostUpdate}
          >
            <Send size={14} /> Post update
          </button>
        )}
        {subTab === 'notes' && resolvedCount > 0 && (
          <label className="ops-check">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
            />
            Show resolved ({resolvedCount})
          </label>
        )}
      </div>

      {subTab === 'updates' && (
        <div className="ops-activity-feed">
          {updates.map((u) => {
            const replies = updateReplies.filter(
              (r) => r.parentCommentId === u.id,
            )
            return (
              <article key={u.id} className="ops-update-card">
                <div className="ops-update-card-head">
                  <HealthBadge health={u.health} />
                  <span className="ops-hint">
                    <b>{u.authorName}</b> · {formatDateTime(u.createdAt)}
                  </span>
                </div>
                <p className="ops-prewrap">{u.summary}</p>
                <div className="ops-pulse-meta">
                  <span>
                    {u.metrics.doneTasks}/{u.metrics.totalTasks} tasks done
                  </span>
                  {u.metrics.overdueCount > 0 && (
                    <span className="ops-text-danger">
                      {u.metrics.overdueCount} overdue
                    </span>
                  )}
                  <button
                    type="button"
                    className="ops-link-btn"
                    onClick={() => {
                      setReplyTo(replyTo === u.id ? null : u.id)
                      setReplyText('')
                    }}
                  >
                    <Reply size={12} /> Reply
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

                {replyTo === u.id && (
                  <div className="ops-inline-reply">
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Reply to this update…"
                      autoFocus
                    />
                    <button
                      type="button"
                      className="ops-primary ops-btn-xs"
                      disabled={submitting || !replyText.trim()}
                      onClick={() => void postReply(u.id, '', 'update_reply')}
                    >
                      Reply
                    </button>
                  </div>
                )}
              </article>
            )
          })}
          {!updates.length && (
            <div className="ops-empty compact">
              <Megaphone size={24} />
              <strong>No status updates yet</strong>
              <p>
                Post a quick weekly check-in so everyone knows if this project is
                on track.
              </p>
              <button
                type="button"
                className="ops-primary"
                onClick={onOpenPostUpdate}
              >
                Post first update
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'notes' && (
        <div className="ops-notes-lane">
          <div className="ops-note-composer">
            <textarea
              rows={2}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              maxLength={5000}
              placeholder="Write a note for your team…"
            />
            <button
              type="button"
              className="ops-primary"
              disabled={busy || submitting || !noteText.trim()}
              onClick={() => void postNote()}
            >
              <Send size={14} /> Post note
            </button>
          </div>

          <div className="ops-thread-list">
            {visibleRoots.map((c) => {
              const linkedTask = c.taskId
                ? project.tasks.find((t) => t.id === c.taskId)
                : null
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
                        Sent back for changes
                      </span>
                    )}
                    {c.resolvedAt && (
                      <span className="ops-chip ops-chip-success">
                        <CheckCircle2 size={11} /> Resolved
                      </span>
                    )}
                    <small>{formatDateTime(c.createdAt)}</small>
                  </div>

                  {linkedTask && (
                    <button
                      type="button"
                      className="ops-thread-task-link"
                      onClick={() => onOpenTask(linkedTask)}
                    >
                      Task: {linkedTask.title}
                    </button>
                  )}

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
                      disabled={submitting}
                      onClick={() => void setResolved(c.id, !c.resolvedAt)}
                    >
                      {c.resolvedAt ? (
                        <>
                          <RotateCcw size={12} /> Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={12} /> Mark resolved
                        </>
                      )}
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
                        disabled={submitting || !replyText.trim()}
                        onClick={() =>
                          void postReply(c.id, c.taskId || '', 'comment')
                        }
                      >
                        Reply
                      </button>
                    </div>
                  )}
                </article>
              )
            })}
            {!visibleRoots.length && (
              <p className="ops-empty compact">
                No open notes yet. Status changes stay neatly tucked away in
                History.
              </p>
            )}
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="ops-history-list">
          {historyItems.map((h) => (
            <div key={h.id} className="ops-history-row">
              <span className="ops-history-dot" />
              <div className="ops-history-body">
                <span>
                  <b>{h.actor}</b> — {h.summary}
                </span>
                <small>{formatDateTime(h.createdAt)}</small>
              </div>
            </div>
          ))}
          {!historyItems.length && (
            <p className="ops-empty compact">No recorded history yet.</p>
          )}
        </div>
      )}
    </section>
  )
}
