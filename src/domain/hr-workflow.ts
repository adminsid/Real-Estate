export const HR_STEPS = {
  onboarding: [
    { id: 'license', label: 'Verify NY DOS license & eAccessNY association' },
    { id: 'w9', label: 'Collect signed W-9 form' },
    { id: 'ica', label: 'Sign Independent Contractor Agreement (ICA)' },
    { id: 'sop_ack', label: 'Acknowledge Prime America SOP (Rev 2.0)' },
    { id: 'media_release', label: 'Collect headshot, NOC & signed Media Release' },
    { id: 'background', label: 'Complete background screening' },
    { id: 'email', label: 'Set up corporate email & Workspace access' },
    { id: 'mls', label: 'Verify MLS IDs & lockbox credentials' },
    { id: 'academy_orientation', label: 'Complete Workspace & NYCEAcademy.com Day-1 orientation' },
  ],
  offboarding: [
    { id: 'revoke', label: 'Revoke corporate email & workspace access' },
    { id: 'crm', label: 'Handover active CRM clients' },
    { id: 'license_term', label: 'Notify DOS of license termination' },
    { id: 'termination_agreement', label: 'Sign mutual termination agreement' },
    { id: 'keys', label: 'Return lockboxes & office keys' },
  ],
} as const

export type HRWorkflowKind = keyof typeof HR_STEPS
export interface HRStepCompletion {
  completedAt: string
  completedBy: string
  source: 'manual' | 'browser_import'
}
export interface HRWorkflow {
  revision: number
  startedAt: string | null
  updatedAt: string | null
  updatedBy: string | null
  steps: Record<string, HRStepCompletion>
}
export type HRWorkflows = Record<string, Partial<Record<HRWorkflowKind, HRWorkflow>>>
export type HRWorkflowAction =
  | { action: 'start' | 'reset'; revision: number }
  | { action: 'step'; revision: number; stepId: string; completed: boolean }
  | { action: 'import'; revision: number; completedSteps: string[] }

export function emptyHRWorkflow(): HRWorkflow {
  return { revision: 0, startedAt: null, updatedAt: null, updatedBy: null, steps: {} }
}

export function hrProgress(workflow: HRWorkflow | undefined, kind: HRWorkflowKind) {
  const completed = HR_STEPS[kind].filter(step => workflow?.steps[step.id]).length
  const total = HR_STEPS[kind].length
  const status: 'complete' | 'in_progress' | 'not_started' = completed === total ? 'complete' : workflow?.startedAt ? 'in_progress' : 'not_started'
  return { completed, total, percentage: Math.round(completed / total * 100), status }
}

export function legacyHRWorkflows(value: unknown, eligibleIds: ReadonlySet<string>) {
  const candidates: Array<{ userId: string; kind: HRWorkflowKind; completedSteps: string[] }> = []
  if (!value || typeof value !== 'object' || Array.isArray(value)) return candidates
  for (const [userId, saved] of Object.entries(value)) {
    if (!eligibleIds.has(userId) || !saved || typeof saved !== 'object' || Array.isArray(saved)) continue
    const flags = saved as Record<string, unknown>
    for (const kind of ['onboarding', 'offboarding'] as const) {
      const completedSteps = HR_STEPS[kind].filter(step => flags[`${kind}_${step.id}`] === true).map(step => step.id)
      if (completedSteps.length || flags[`${kind}_started`] === true) candidates.push({ userId, kind, completedSteps })
    }
  }
  return candidates
}
