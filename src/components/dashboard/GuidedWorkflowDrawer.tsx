import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import {
  getWorkflowsForRole,
  type RealEstateWorkflow,
} from '@/domain/real-estate-workflows'

const STORAGE_PREFIX = 're_workspace_guided_wf_v1_'

function loadCompletedSteps(userId: string, workflowId: string): string[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}_${workflowId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : []
  } catch {
    return []
  }
}

function saveCompletedSteps(
  userId: string,
  workflowId: string,
  steps: string[],
) {
  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${userId}_${workflowId}`,
      JSON.stringify(steps),
    )
  } catch {
    // Ignore storage errors
  }
}

interface GuidedWorkflowDrawerProps {
  isOpen: boolean
  initialWorkflowId?: string | null
  userRole?: string | null
  userId?: string
  onClose: () => void
}

export function GuidedWorkflowDrawer({
  isOpen,
  initialWorkflowId,
  userRole,
  userId = 'me',
  onClose,
}: GuidedWorkflowDrawerProps) {
  const workflows = useMemo(() => getWorkflowsForRole(userRole), [userRole])
  const [activeId, setActiveId] = useState<string | null>(
    initialWorkflowId || null,
  )
  const [checkedByWorkflow, setCheckedByWorkflow] = useState<
    Record<string, string[]>
  >({})

  useEffect(() => {
    if (isOpen) {
      setActiveId(initialWorkflowId || null)
      const next: Record<string, string[]> = {}
      for (const wf of workflows) {
        next[wf.id] = loadCompletedSteps(userId, wf.id)
      }
      setCheckedByWorkflow(next)
    }
  }, [isOpen, initialWorkflowId, workflows, userId])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const activeWorkflow: RealEstateWorkflow | null = activeId
    ? workflows.find((w) => w.id === activeId) || null
    : null

  const toggleStep = (wfId: string, stepId: string) => {
    setCheckedByWorkflow((prev) => {
      const current = prev[wfId] || []
      const next = current.includes(stepId)
        ? current.filter((id) => id !== stepId)
        : [...current, stepId]
      saveCompletedSteps(userId, wfId, next)
      return { ...prev, [wfId]: next }
    })
  }

  const resetWorkflow = (wfId: string) => {
    saveCompletedSteps(userId, wfId, [])
    setCheckedByWorkflow((prev) => ({ ...prev, [wfId]: [] }))
  }

  const activeChecked = activeWorkflow
    ? checkedByWorkflow[activeWorkflow.id] || []
    : []
  const activePercent = activeWorkflow
    ? Math.round((activeChecked.length / activeWorkflow.steps.length) * 100)
    : 0
  const activeDone =
    Boolean(activeWorkflow) &&
    activeChecked.length === activeWorkflow!.steps.length

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-[1px]">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="fixed inset-y-0 right-0 flex max-w-full pl-8">
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Start a Real Estate Workflow"
          className="flex w-screen max-w-md flex-col border-l border-ws-border bg-ws-surface shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-ws-border bg-ws-subtle px-5 py-4">
            <div className="flex items-center gap-2.5 min-w-0">
              {activeWorkflow ? (
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  aria-label="Back to all workflows"
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-ws-sm border border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              ) : (
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-ws-sm bg-sky-50 text-ws-primary border border-sky-100">
                  <Compass className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-ws-primary">
                  {activeWorkflow ? activeWorkflow.badge : 'Guided Procedures'}
                </p>
                <h2 className="truncate text-sm font-bold text-ws-ink-strong">
                  {activeWorkflow
                    ? activeWorkflow.title
                    : 'What would you like to get done?'}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close workflows"
              className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink-strong cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!activeWorkflow ? (
              <>
                <p className="text-xs leading-relaxed text-ws-ink-muted">
                  Pick a brokerage workflow below for a clear, step-by-step path
                  with 1-click links into each tool.
                </p>

                <div className="space-y-2.5">
                  {workflows.map((wf) => {
                    const doneCount = (checkedByWorkflow[wf.id] || []).length
                    const started = doneCount > 0
                    return (
                      <button
                        key={wf.id}
                        type="button"
                        onClick={() => setActiveId(wf.id)}
                        className="group flex w-full items-start justify-between gap-3 rounded-ws-md border border-ws-border bg-ws-surface p-3.5 text-left hover:border-ws-primary/60 hover:bg-ws-subtle/60 transition-all cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ backgroundColor: wf.accentColor }}
                            >
                              {wf.badge}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-ws-ink-muted">
                              <Clock className="h-3 w-3" />~{wf.estimatedMinutes}m
                            </span>
                            {started && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                                {doneCount}/{wf.steps.length} done
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-ws-ink-strong group-hover:text-ws-link">
                            {wf.title}
                          </h3>
                          <p className="mt-0.5 text-xs text-ws-ink-muted leading-relaxed">
                            {wf.subtitle}
                          </p>
                        </div>
                        <ArrowRight className="mt-2 h-4 w-4 flex-shrink-0 text-ws-ink-muted group-hover:text-ws-link" />
                      </button>
                    )
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="rounded-ws-md border border-ws-border bg-ws-subtle p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ws-ink-strong">
                      {activeDone ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700">
                          <CheckCircle2 className="h-4 w-4" /> Procedure complete!
                        </span>
                      ) : (
                        `${activeChecked.length} of ${activeWorkflow.steps.length} steps done`
                      )}
                    </span>
                    {activeChecked.length > 0 && (
                      <button
                        type="button"
                        onClick={() => resetWorkflow(activeWorkflow.id)}
                        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-ws-ink-muted hover:text-ws-ink-strong cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" /> Start fresh
                      </button>
                    )}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-ws-surface">
                    <div
                      className={clsx(
                        'h-full rounded-full transition-all duration-300',
                        activeDone ? 'bg-emerald-500' : 'bg-ws-primary',
                      )}
                      style={{ width: `${activePercent}%` }}
                    />
                  </div>
                  <p className="text-xs text-ws-ink-muted leading-relaxed">
                    {activeWorkflow.subtitle}
                  </p>
                </div>

                <ol className="space-y-2.5">
                  {activeWorkflow.steps.map((step, index) => {
                    const checked = activeChecked.includes(step.id)
                    return (
                      <li
                        key={step.id}
                        className={clsx(
                          'rounded-ws-md border p-3.5 transition-colors',
                          checked
                            ? 'border-ws-border-subtle bg-ws-subtle/70'
                            : 'border-ws-border bg-ws-surface',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => toggleStep(activeWorkflow.id, step.id)}
                            aria-label={
                              checked
                                ? `Uncheck ${step.title}`
                                : `Mark ${step.title} done`
                            }
                            className={clsx(
                              'mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border text-[11px] font-bold transition-colors cursor-pointer',
                              checked
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-ws-border-input bg-ws-surface text-ws-ink-secondary hover:border-ws-primary',
                            )}
                          >
                            {checked ? (
                              <Check className="h-3 w-3 stroke-[3]" />
                            ) : (
                              index + 1
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <p
                              className={clsx(
                                'text-xs font-bold leading-snug',
                                checked
                                  ? 'text-ws-ink-muted line-through'
                                  : 'text-ws-ink-strong',
                              )}
                            >
                              {step.title}
                            </p>
                            <p className="mt-0.5 text-[11.5px] leading-relaxed text-ws-ink-muted">
                              {step.description}
                            </p>

                            <div className="mt-2.5">
                              {step.externalUrl ? (
                                <a
                                  href={step.externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => {
                                    if (!checked)
                                      toggleStep(activeWorkflow.id, step.id)
                                  }}
                                  className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2.5 py-1 text-[11.5px] font-semibold text-ws-link hover:bg-ws-hover transition-colors"
                                >
                                  {step.ctaLabel}{' '}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : step.href ? (
                                <Link
                                  to={step.href}
                                  onClick={() => {
                                    if (!checked)
                                      toggleStep(activeWorkflow.id, step.id)
                                    onClose()
                                  }}
                                  className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2.5 py-1 text-[11.5px] font-semibold text-ws-link hover:bg-ws-hover transition-colors"
                                >
                                  {step.ctaLabel}{' '}
                                  <ArrowRight className="h-3 w-3" />
                                </Link>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 border-t border-ws-border bg-ws-subtle px-5 py-3 text-xs">
            <Link
              to="/resources/kb"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 font-semibold text-ws-link hover:underline"
            >
              <BookOpen className="h-3.5 w-3.5" /> Full Brokerage SOPs
            </Link>
            <span className="inline-flex items-center gap-1 text-[11px] text-ws-ink-muted">
              <Sparkles className="h-3 w-3 text-ws-primary" /> Progress saved
              locally
            </span>
          </div>
        </aside>
      </div>
    </div>
  )
}
