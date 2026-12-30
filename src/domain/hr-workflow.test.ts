import { describe, expect, it } from 'vitest'
import { emptyHRWorkflow, hrProgress, HR_STEPS, legacyHRWorkflows } from './hr-workflow'

describe('HR workflow states and browser migration', () => {
  it('distinguishes an unstarted checklist from active onboarding and completion', () => {
    expect(hrProgress(undefined, 'onboarding').status).toBe('not_started')
    const workflow = { ...emptyHRWorkflow(), startedAt: '2026-10-26T12:00:00Z' }
    expect(hrProgress(workflow, 'onboarding').status).toBe('in_progress')
    for (const step of HR_STEPS.onboarding) workflow.steps[step.id] = { completedAt: '2026-10-26T12:00:00Z', completedBy: 'broker', source: 'manual' }
    expect(hrProgress(workflow, 'onboarding')).toMatchObject({ status: 'complete', completed: HR_STEPS.onboarding.length, percentage: 100 })
  })

  it('only offers known steps belonging to current team members for review', () => {
    expect(legacyHRWorkflows({ agent: { onboarding_ica: true, onboarding_unknown: true, onboarding_license: 'yes' }, other: { onboarding_ica: true } }, new Set(['agent'])))
      .toEqual([{ userId: 'agent', kind: 'onboarding', completedSteps: ['ica'] }])
    expect(legacyHRWorkflows(null, new Set(['agent']))).toEqual([])
    expect(legacyHRWorkflows({ agent: [] }, new Set(['agent']))).toEqual([])
  })
})
