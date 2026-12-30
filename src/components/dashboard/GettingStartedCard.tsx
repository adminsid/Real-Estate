import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Sparkles,
  X,
} from 'lucide-react'
import {
  buildRoleGettingStartedSteps,
  type GettingStartedStep,
  type UserOnboardingState,
} from '@/domain/onboarding'

interface GettingStartedCardProps {
  state: UserOnboardingState
  saving: boolean
  onDismiss: () => Promise<void>
  onToggleStep: (stepId: string, completed: boolean) => Promise<void>
  onCustomizeDashboard: () => void
}

export function GettingStartedCard({
  state,
  saving,
  onDismiss,
  onToggleStep,
  onCustomizeDashboard,
}: GettingStartedCardProps) {
  const [collapsed, setCollapsed] = useState(false)

  const steps = useMemo(() => buildRoleGettingStartedSteps(state), [state])
  const completedCount = steps.filter((s) => s.completed).length
  const totalCount = steps.length
  const percentage = totalCount
    ? Math.round((completedCount / totalCount) * 100)
    : 0
  const allDone = totalCount > 0 && completedCount === totalCount

  const hr = state.hrOnboarding
  const showHrStrip = Boolean(
    hr && hr.status === 'in_progress' && hr.remainingSteps.length > 0,
  )

  const roleHeadline =
    state.role === 'assistant'
      ? 'Assistant Quick Start'
      : state.role === 'admin' || state.role === 'broker'
        ? 'Brokerage Setup Checklist'
        : 'Get started in your workspace'

  const handleActionClick = (step: GettingStartedStep) => {
    if (!step.completed && !step.autoCompleted) {
      void onToggleStep(step.id, true)
    }
    if (step.action === 'customize_dashboard') {
      onCustomizeDashboard()
    }
  }

  return (
    <section
      className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs transition-all"
      aria-label="Getting started checklist"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-ws-md ${
              allDone
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-sky-50 text-ws-primary'
            }`}
          >
            {allDone ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Sparkles className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-ws-ink-strong">
                {allDone ? "You're all set!" : roleHeadline}
              </h3>
              <span className="inline-flex items-center rounded-full bg-ws-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ws-ink-secondary tabular-nums">
                {completedCount} of {totalCount} done
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ws-ink-muted">
              {allDone
                ? 'Your workspace is ready to go. You can hide this card anytime and bring it back from the Dashboard header.'
                : 'A few quick wins tailored to your role — skip or hide anytime.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-subtle cursor-pointer"
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <>
                Show steps <ChevronDown className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Collapse <ChevronUp className="h-3.5 w-3.5" />
              </>
            )}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void onDismiss()}
            className="inline-flex items-center gap-1 rounded-ws-sm px-2.5 py-1.5 text-xs font-semibold text-ws-ink-muted hover:bg-ws-subtle hover:text-ws-ink-strong cursor-pointer"
            title="Hide checklist (you can reopen it anytime)"
          >
            <X className="h-3.5 w-3.5" />
            {allDone ? 'Hide' : 'Skip for now'}
          </button>
        </div>
      </div>

      {/* Visual Progress Bar */}
      <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-ws-subtle">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            allDone ? 'bg-emerald-500' : 'bg-ws-primary'
          }`}
          style={{ width: `${percentage}%` }}
        />
      </div>

      {!collapsed && (
        <div className="mt-4 space-y-3">
          {/* Brokerage HR Onboarding Strip when active for this member */}
          {showHrStrip && hr && (
            <div className="rounded-ws-md border border-amber-200 bg-amber-50/70 px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                  <ClipboardCheck className="h-4 w-4 text-amber-700" />
                  <span>
                    Brokerage Onboarding · {hr.completedCount} of {hr.totalCount}{' '}
                    complete ({hr.percentage}%)
                  </span>
                </div>
                <span className="text-[11px] font-medium text-amber-800">
                  Tracked with your broker
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {hr.remainingSteps.slice(0, 3).map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-amber-900"
                  >
                    Next: {item.label}
                  </span>
                ))}
                {hr.remainingSteps.length > 3 && (
                  <span className="inline-flex items-center px-1.5 text-[11px] font-semibold text-amber-800">
                    +{hr.remainingSteps.length - 3} more
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Role-Specific Action Steps */}
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {steps.map((step) => (
              <div
                key={step.id}
                className={`flex items-start justify-between gap-3 rounded-ws-md border p-3 transition-colors ${
                  step.completed
                    ? 'border-ws-border-subtle bg-ws-subtle/60'
                    : 'border-ws-border bg-ws-surface hover:border-ws-border-input'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <button
                    type="button"
                    disabled={saving || step.autoCompleted}
                    onClick={() => void onToggleStep(step.id, !step.completed)}
                    aria-label={
                      step.completed
                        ? `${step.title} completed`
                        : `Mark "${step.title}" complete`
                    }
                    title={
                      step.autoCompleted
                        ? 'Completed automatically from your workspace activity'
                        : step.completed
                          ? 'Click to unmark'
                          : 'Click to mark done'
                    }
                    className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border transition-colors ${
                      step.completed
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-ws-border-input bg-ws-surface hover:border-ws-primary cursor-pointer'
                    }`}
                  >
                    {step.completed && <Check className="h-3 w-3 stroke-[3]" />}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-semibold leading-snug ${
                        step.completed
                          ? 'text-ws-ink-muted line-through'
                          : 'text-ws-ink-strong'
                      }`}
                    >
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-ws-ink-muted">
                      {step.description}
                    </p>
                  </div>
                </div>

                {!step.completed &&
                  (step.href ? (
                    <Link
                      to={step.href}
                      onClick={() => handleActionClick(step)}
                      className="inline-flex flex-shrink-0 items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2.5 py-1.5 text-[11.5px] font-semibold text-ws-link hover:border-ws-border-input hover:bg-ws-surface transition-colors whitespace-nowrap"
                    >
                      {step.ctaLabel}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleActionClick(step)}
                      className="inline-flex flex-shrink-0 items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2.5 py-1.5 text-[11.5px] font-semibold text-ws-link hover:border-ws-border-input hover:bg-ws-surface transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {step.ctaLabel}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
