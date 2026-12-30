import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import {
  HR_STEPS,
  hrProgress,
  type HRWorkflow,
  type HRWorkflowAction,
  type HRWorkflowKind,
} from '@/domain/hr-workflow'

export function HRWorkflowPanel({
  workflow,
  kind,
  ready,
  busy,
  editable,
  onAction,
  names,
}: {
  workflow: HRWorkflow | undefined
  kind: HRWorkflowKind
  ready: boolean
  busy: boolean
  editable: boolean
  onAction: (
    action:
      | Omit<Extract<HRWorkflowAction, { action: 'step' }>, 'revision'>
      | { action: 'start' | 'reset' }
  ) => void
  names: Map<string, string>
}) {
  const { formatDateTime } = useWorkspaceDateTime()
  const progress = hrProgress(workflow, kind)
  const label = kind === 'onboarding' ? 'Onboarding' : 'Offboarding'
  const dateLabel = (value: string) =>
    formatDateTime(value, 'America/New_York')
  const renderStep = (step: (typeof HR_STEPS)[HRWorkflowKind][number]) => {
    const completion = workflow?.steps[step.id]
    return (
      <label key={step.id} className={completion ? 'hr-step hr-step-complete' : 'hr-step'}>
        <input
          type="checkbox"
          checked={!!completion}
          disabled={!editable || !workflow?.startedAt || busy}
          onChange={(event) =>
            onAction({ action: 'step', stepId: step.id, completed: event.target.checked })
          }
        />
        <span>
          <strong>{step.label}</strong>
          {completion && (
            <small>
              {completion.source === 'browser_import' ? 'Imported' : 'Completed'}{' '}
              {dateLabel(completion.completedAt)} ·{' '}
              {names.get(completion.completedBy) || 'HR team member'}
            </small>
          )}
        </span>
      </label>
    )
  }
  if (!ready)
    return (
      <div className="hr-notice">
        Shared checklist progress is unavailable. Refresh shared progress before making changes.
      </div>
    )
  return (
    <section aria-label={`${label} checklist`}>
      <div className="hr-workflow-summary">
        <div>
          <h3>{label}</h3>
          <p>
            {progress.status === 'not_started'
              ? 'Not started'
              : `${progress.completed} of ${progress.total} steps complete`}
          </p>
        </div>
        {!workflow?.startedAt ? (
          <button
            className="hr-primary-button"
            disabled={!editable || busy}
            onClick={() => onAction({ action: 'start' })}
          >
            Start {kind}
          </button>
        ) : (
          <button
            className="hr-text-button"
            disabled={!editable || busy}
            onClick={() => onAction({ action: 'reset' })}
          >
            Reset progress
          </button>
        )}
      </div>
      <p className="hr-secondary mb-4">
        Changes are shared with your HR team. Checking a step records your confirmation; it does not
        perform the action for you.
      </p>
      <div className="hr-checklist">
        {HR_STEPS[kind].filter((step) => !workflow?.steps[step.id]).map(renderStep)}
      </div>
      {progress.completed > 0 && (
        <details className="hr-legacy">
          <summary>Completed steps ({progress.completed})</summary>
          <div className="hr-checklist">
            {HR_STEPS[kind].filter((step) => workflow?.steps[step.id]).map(renderStep)}
          </div>
        </details>
      )}

      {workflow?.updatedAt && (
        <p className="hr-secondary mt-4" role="status">
          Last saved {dateLabel(workflow.updatedAt)} ·{' '}
          {names.get(workflow.updatedBy || '') || 'HR team member'}
        </p>
      )}
      {busy && (
        <p className="hr-secondary mt-3" role="status">
          Saving shared progress…
        </p>
      )}
    </section>
  )
}
