import { useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import {
  MLS_REQUIREMENTS,
  mlsPhotoDeadline,
  mlsTaskDueDate,
  STATUS_LABELS,
  type ProjectRecord,
  type ProjectTask,
} from '@/domain/operations'

export function MlsRequirementsPanel({
  project,
  busy,
  onOpen,
  onAdd,
  onSettings,
}: {
  project: ProjectRecord
  busy: boolean
  onOpen: (task: ProjectTask) => void
  onAdd: () => void
  onSettings?: () => void
}) {
  const { formatDateTime } = useWorkspaceDateTime()
  const tasks = MLS_REQUIREMENTS.map((rule) => ({
    rule,
    task: project.tasks.find((t) => t.presetKey === `mls:v1:${rule.id}`),
  }))
  const doneCount = tasks.filter((x) => x.task?.status === 'done').length
  const missing = tasks.some((x) => !x.task)
  const [expanded, setExpanded] = useState(doneCount < MLS_REQUIREMENTS.length && doneCount === 0)

  function deadline(id: string) {
    const date = mlsTaskDueDate(id, project.signedDate, project.workflow)
    if (id === 'entry')
      return date
        ? `Due before midnight ${date} (NY time)`
        : 'Add Listing Date in Settings'
    if (id === 'cooperation')
      return date
        ? `Confirmed deadline: ${date}`
        : 'Within 1 business day of first public marketing'
    if (id === 'photo') {
      const timestamp = mlsPhotoDeadline(project.workflow.mlsEnteredAt || '')
      return timestamp
        ? `Due ${formatDateTime(timestamp, 'America/New_York')} (NY time)`
        : 'Within 24 hours of MLS entry'
    }
    if (id === 'original-date')
      return project.workflow.originalListingDate
        ? `Original Listing Date: ${project.workflow.originalListingDate}`
        : 'Check original date or 60-day exception'
    return 'Before MLS submission'
  }

  return (
    <section className="ops-panel ops-mls-compact">
      <div className="ops-mls-header">
        <button
          type="button"
          className="ops-mls-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          <ShieldCheck size={16} />
          <strong>MLS Checklist</strong>
          <span
            className={`ops-chip ${doneCount === MLS_REQUIREMENTS.length ? 'ops-chip-success' : 'ops-chip-warn'}`}
          >
            {doneCount === MLS_REQUIREMENTS.length ? (
              <>
                <CheckCircle2 size={11} /> All 5 complete
              </>
            ) : (
              `${doneCount} of ${MLS_REQUIREMENTS.length} complete`
            )}
          </span>
        </button>

        <div className="ops-actions">
          {missing && (
            <button type="button" className="ops-btn-xs" disabled={busy} onClick={onAdd}>
              Add missing items
            </button>
          )}
          {onSettings && (
            <button type="button" className="ops-btn-xs" onClick={onSettings} disabled={busy}>
              MLS dates
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="ops-mls-rules">
          {tasks.map(({ rule, task }) => (
            <div key={rule.id} className="ops-mls-row">
              <div className="ops-mls-row-info">
                <strong>{rule.title}</strong>
                <small>{deadline(rule.id)}</small>
              </div>
              <div className="ops-actions">
                {task && (
                  <span className={`ops-pill status-${task.status}`}>
                    {STATUS_LABELS[task.status]}
                  </span>
                )}
                {task && (
                  <button
                    type="button"
                    className="ops-btn-xs"
                    onClick={() => onOpen(task)}
                  >
                    Open
                  </button>
                )}
                <a
                  href={rule.source}
                  target="_blank"
                  rel="noreferrer"
                  className="ops-inline-link"
                  title="Read OneKey MLS rule"
                >
                  Rule <ExternalLink size={12} />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
