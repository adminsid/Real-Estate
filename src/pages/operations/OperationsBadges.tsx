import { useState, type FormEvent } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  HelpCircle,
  Send,
  X,
} from 'lucide-react'
import {
  HEALTH_LABELS,
  STATUS_LABELS,
  type ProjectHealth,
  type TaskStatus,
} from '@/domain/operations'
import { postProjectUpdate } from './operations-api'
import { useOperationsDialog } from './useOperationsDialog'

export function HealthBadge({
  health,
  stale = false,
  compact = false,
}: {
  health: ProjectHealth
  stale?: boolean
  compact?: boolean
}) {
  if (stale && health === 'on_track') {
    return (
      <span
        className={`ops-health-badge health-stale ${compact ? 'compact' : ''}`}
        title="No status update posted in over 7 days"
      >
        <Clock size={12} />
        <span>Needs update</span>
      </span>
    )
  }
  const Icon =
    health === 'behind'
      ? AlertCircle
      : health === 'needs_attention'
        ? AlertTriangle
        : CheckCircle2
  return (
    <span
      className={`ops-health-badge health-${health} ${compact ? 'compact' : ''}`}
    >
      <Icon size={12} />
      <span>{HEALTH_LABELS[health]}</span>
    </span>
  )
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className={`ops-pill status-${status}`}>{STATUS_LABELS[status]}</span>
  )
}

export function ProjectThumb({
  url,
  alt,
  size = 'sm',
}: {
  url?: string
  alt: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const [broken, setBroken] = useState(false)
  if (url && !broken) {
    return (
      <div className={`ops-thumb ops-thumb-${size}`}>
        <img
          src={url}
          alt={alt}
          loading="lazy"
          onError={() => setBroken(true)}
        />
      </div>
    )
  }
  return (
    <div className={`ops-thumb ops-thumb-${size} fallback`} aria-hidden="true">
      <Building2 size={size === 'lg' ? 22 : size === 'md' ? 18 : 16} />
    </div>
  )
}

export function PostUpdateModal({
  projectId,
  projectName,
  initialHealth = 'on_track',
  statsText,
  onClose,
  onPosted,
}: {
  projectId: string
  projectName: string
  initialHealth?: ProjectHealth
  statsText?: string
  onClose: () => void
  onPosted: () => Promise<void> | void
}) {
  const [health, setHealth] = useState<ProjectHealth>(initialHealth)
  const [summary, setSummary] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useOperationsDialog(onClose, busy)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!summary.trim()) {
      setError('Write a short update so your team knows how things are going.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await postProjectUpdate(projectId, health, summary.trim())
      await onPosted()
      onClose()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ops-overlay">
      <section
        className="ops-modal ops-update-modal"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-update-title"
      >
        <div className="ops-section-heading">
          <div>
            <span className="ops-eyebrow">PROJECT UPDATE</span>
            <h2 id="post-update-title">{projectName}</h2>
            {statsText && <p>{statsText}</p>}
          </div>
          <button
            type="button"
            aria-label="Close update composer"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void submit(e)}>
          <fieldset disabled={busy}>
            <div className="ops-field-block">
              <span className="ops-field-label">How is this project going?</span>
              <div className="ops-health-picker" role="radiogroup">
                {(
                  [
                    [
                      'on_track',
                      'Moving smoothly on schedule',
                    ],
                    [
                      'needs_attention',
                      'Minor delay or waiting on someone',
                    ],
                    [
                      'behind',
                      'Blocked or needs broker help now',
                    ],
                  ] as const
                ).map(([value, desc]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={health === value}
                    className={`ops-health-option health-${value} ${health === value ? 'selected' : ''}`}
                    onClick={() => setHealth(value)}
                  >
                    <HealthBadge health={value} compact />
                    <small>{desc}</small>
                  </button>
                ))}
              </div>
            </div>

            <label>
              What&apos;s the latest?
              <textarea
                rows={4}
                required
                maxLength={2000}
                autoFocus
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Example: Photos are uploaded and ready for review. Waiting on seller signature for the disclosure before going live Friday."
              />
            </label>

            {error && (
              <div className="ops-error" role="alert">
                {error}
              </div>
            )}

            <div className="ops-actions end">
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="ops-primary"
                disabled={busy || !summary.trim()}
              >
                <Send size={14} />
                {busy ? 'Posting…' : 'Post update'}
              </button>
            </div>
          </fieldset>
        </form>
      </section>
    </div>
  )
}

export function KeyboardShortcutsModal({ onClose }: { onClose: () => void }) {
  const dialog = useOperationsDialog(onClose, false)
  const items = [
    ['/', 'Focus search'],
    ['J / K', 'Move down / up in lists'],
    ['Enter', 'Open highlighted project or task'],
    ['Space', 'Quick preview highlighted project'],
    ['A', 'Approve current item in Needs Review'],
    ['R', 'Send back current item in Needs Review'],
    ['Esc', 'Close drawer or clear selection'],
    ['?', 'Show or hide shortcuts'],
  ]
  return (
    <div className="ops-overlay">
      <section
        className="ops-modal ops-shortcuts-modal"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
      >
        <div className="ops-section-heading">
          <div>
            <h2 id="shortcuts-title">
              <HelpCircle size={17} /> Quick keyboard shortcuts
            </h2>
            <p>Optional shortcuts for moving faster through high volume.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="ops-shortcuts-grid">
          {items.map(([key, label]) => (
            <div key={key} className="ops-shortcut-row">
              <span>{label}</span>
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
