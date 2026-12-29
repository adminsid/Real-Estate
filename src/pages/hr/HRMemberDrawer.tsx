import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, GraduationCap, Trash2 } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { confirmAction } from '@/lib/feedback'
import {
  legacyHRWorkflows,
  type HRWorkflowKind,
  type HRWorkflowAction,
  type HRWorkflows,
} from '@/domain/hr-workflow'
import {
  CAREER_TIERS,
  COACHING_PROGRAMS,
  CURRENT_SOP_REVISION,
  ROLE_KB_SLUGS,
  TRAINING_SOURCES,
  WORKER_CLASSIFICATIONS,
  careerTierLabel,
  dosStatusLabel,
  type HRCoachingNote,
  type HRMemberProfile,
  type HROffice,
  type HRScope,
  type HRTeam,
  type HRTrainingRecord,
} from '@/domain/hr-org'
import { HRDialog } from './HRDialog'
import { HRTabs } from './HRTabs'
import { HRProfileFields } from './HRProfileFields'
import { HRWorkflowPanel } from './HRWorkflowPanel'
import { agentProfileForm, type HRUser } from './hr-types'
import { useHRResource } from './hr-resource'

export function HRMemberDrawer({
  person,
  scope,
  onClose,
  initialWorkflow = 'onboarding',
  initialTab = 'overview',
  onCompensation,
  onProfileChanged,
}: {
  person: HRUser
  scope?: HRScope
  onClose: () => void
  initialTab?: 'overview' | 'workflow' | 'coaching'
  initialWorkflow?: HRWorkflowKind
  onCompensation: (id: string) => void
  onProfileChanged?: () => void
}) {
  const { formatDate } = useWorkspaceDateTime()
  const { user, can } = useAuth()
  const [tab, setTab] = useState<'overview' | 'workflow' | 'coaching' | 'compensation'>(initialTab)
  const [kind, setKind] = useState<HRWorkflowKind>(initialWorkflow)
  const detail = useHRResource<{ user: HRUser }>(`/api/hr/users/${person.id}?compact=1`)
  const profileRes = useHRResource<{ profile: HRMemberProfile }>(`/api/hr/users/${person.id}/profile`)
  const officesRes = useHRResource<{ offices: HROffice[] }>('/api/hr/offices')
  const teamsRes = useHRResource<{ teams: HRTeam[] }>('/api/hr/teams?status=active')
  const trainingRes = useHRResource<{ records: HRTrainingRecord[] }>(
    tab === 'coaching' ? `/api/hr/users/${person.id}/training` : null
  )
  const coachingRes = useHRResource<{ notes: HRCoachingNote[] }>(
    tab === 'coaching' ? `/api/hr/users/${person.id}/coaching` : null
  )

  const current = detail.data?.user || person
  const hrProfile = profileRes.data?.profile
  const offices = officesRes.data?.offices || []
  const teams = teamsRes.data?.teams || []

  const resource = useHRResource<{ workflows: HRWorkflows; editors?: Record<string, string> }>(
    tab === 'workflow' ? `/api/hr/workflows?user_ids=${encodeURIComponent(person.id)}` : null
  )
  const [edit, setEdit] = useState(false)
  const [editCompliance, setEditCompliance] = useState(false)
  const [form, setForm] = useState(() => agentProfileForm(current))
  const [baseline, setBaseline] = useState(form)
  const [compForm, setCompForm] = useState({
    officeId: '',
    primaryTeamId: '',
    workerClassification: '1099_contractor',
    careerTier: '',
    roleKbSlug: '',
    sopRevisionAck: '',
    w9Status: 'missing' as 'missing' | 'on_file' | 'verified',
    icaStatus: 'missing' as 'missing' | 'signed',
    mediaReleaseStatus: 'missing' as 'missing' | 'signed',
  })
  const [trainingForm, setTrainingForm] = useState({
    source: 'nyceacademy',
    title: '',
    hours: '3',
    completedAt: new Date().toISOString().slice(0, 10),
    certificateRef: '',
  })
  const [coachingForm, setCoachingForm] = useState({
    program: 'mentorship_30_60_90',
    sessionDate: new Date().toISOString().slice(0, 10),
    goalsSummary: '',
    actionItems: '',
    nextCheckInDate: '',
  })

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [legacy, setLegacy] = useState<unknown>(() => {
    try {
      return JSON.parse(localStorage.getItem('hr_agent_checklists') || 'null')
    } catch {
      return null
    }
  })
  const dirty = edit && JSON.stringify(form) !== JSON.stringify(baseline)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const close = () => {
    if (busy) return
    if (!dirty) {
      onClose()
      return
    }
    void confirmAction({
      title: 'Discard changes?',
      message: 'Discard unsaved profile changes?',
      confirmLabel: 'Discard',
      tone: 'danger',
    }).then((ok) => {
      if (ok) onClose()
    })
  }
  const state = resource.data?.workflows[person.id]?.[kind]
  const imports = legacyHRWorkflows(legacy, new Set([person.id])).filter(
    (candidate) => candidate.kind === kind && !state?.revision
  )

  function openComplianceEdit() {
    setError('')
    setCompForm({
      officeId: hrProfile?.office_id || '',
      primaryTeamId: hrProfile?.primary_team_id || '',
      workerClassification: hrProfile?.worker_classification || '1099_contractor',
      careerTier: hrProfile?.career_tier || '',
      roleKbSlug: hrProfile?.role_kb_slug || '',
      sopRevisionAck: hrProfile?.sop_revision_ack || '',
      w9Status: hrProfile?.w9_status || 'missing',
      icaStatus: hrProfile?.ica_status || 'missing',
      mediaReleaseStatus: hrProfile?.media_release_status || 'missing',
    })
    setEditCompliance(true)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (!form.name.trim()) throw new Error('Enter a name before saving.')
      if (!form.email.trim() && !current.email.startsWith('unclaimed_'))
        throw new Error('An email address is required.')
      await apiFetch(`/api/hr/users/${person.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          email: form.email.trim() || undefined,
          role: user?.role === 'admin' && form.role !== current.role ? form.role : undefined,
        }),
      })
      setEdit(false)
      detail.refresh()
      onProfileChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.')
    } finally {
      setBusy(false)
    }
  }

  async function saveCompliance(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const payload = canEditOrgPlacement
        ? {
            revision: hrProfile?.revision,
            officeId: compForm.officeId || null,
            primaryTeamId: compForm.primaryTeamId || null,
            workerClassification: compForm.workerClassification,
            careerTier: compForm.careerTier || null,
            roleKbSlug: compForm.roleKbSlug || null,
            sopRevisionAck: compForm.sopRevisionAck || null,
            w9Status: compForm.w9Status,
            icaStatus: compForm.icaStatus,
            mediaReleaseStatus: compForm.mediaReleaseStatus,
          }
        : {
            revision: hrProfile?.revision,
            sopRevisionAck: compForm.sopRevisionAck || null,
            w9Status: compForm.w9Status,
            icaStatus: compForm.icaStatus,
            mediaReleaseStatus: compForm.mediaReleaseStatus,
          }
      await apiFetch(`/api/hr/users/${person.id}/profile`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
      setEditCompliance(false)
      profileRes.refresh()
      onProfileChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save organization & compliance.')
    } finally {
      setBusy(false)
    }
  }

  async function addTraining(event: React.FormEvent) {
    event.preventDefault()
    if (!trainingForm.title.trim()) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/users/${person.id}/training`, {
        method: 'POST',
        body: JSON.stringify({
          source: trainingForm.source,
          title: trainingForm.title,
          hours: Number(trainingForm.hours || 0),
          completedAt: trainingForm.completedAt,
          certificateRef: trainingForm.certificateRef || null,
        }),
      })
      setTrainingForm({
        source: 'nyceacademy',
        title: '',
        hours: '3',
        completedAt: new Date().toISOString().slice(0, 10),
        certificateRef: '',
      })
      trainingRes.refresh()
      profileRes.refresh()
      onProfileChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log training.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteTraining(recordId: string) {
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/users/${person.id}/training/${recordId}`, { method: 'DELETE' })
      trainingRes.refresh()
      profileRes.refresh()
      onProfileChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete training record.')
    } finally {
      setBusy(false)
    }
  }

  async function addCoaching(event: React.FormEvent) {
    event.preventDefault()
    if (!coachingForm.goalsSummary.trim()) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/users/${person.id}/coaching`, {
        method: 'POST',
        body: JSON.stringify({
          program: coachingForm.program,
          sessionDate: coachingForm.sessionDate,
          goalsSummary: coachingForm.goalsSummary,
          actionItems: coachingForm.actionItems || null,
          nextCheckInDate: coachingForm.nextCheckInDate || null,
        }),
      })
      setCoachingForm({
        program: 'mentorship_30_60_90',
        sessionDate: new Date().toISOString().slice(0, 10),
        goalsSummary: '',
        actionItems: '',
        nextCheckInDate: '',
      })
      coachingRes.refresh()
      profileRes.refresh()
      onProfileChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save coaching note.')
    } finally {
      setBusy(false)
    }
  }

  async function action(
    action:
      | Omit<Extract<HRWorkflowAction, { action: 'step' }>, 'revision'>
      | { action: 'start' | 'reset' }
      | { action: 'import'; completedSteps: string[] }
  ) {
    if (busy || resource.refreshing || !resource.data) return
    if (
      action.action === 'reset' &&
      !(await confirmAction(`Reset ${kind} progress for ${current.name}?`))
    )
      return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/workflows/${person.id}/${kind}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...action, revision: state?.revision || 0 }),
      })
      resource.refresh()
      profileRes.refresh()
      onProfileChanged?.()
      if (action.action === 'import') setLegacy(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save checklist.')
      resource.refresh()
    } finally {
      setBusy(false)
    }
  }

  const fallbackWrite = can('hr', 'write')
  const canEditAccount = scope ? scope.kind === 'full' && scope.canWriteProfile : fallbackWrite
  const canEditOrgPlacement = scope ? scope.canWriteProfile : fallbackWrite
  const canEditCompliance = scope ? scope.canWriteProfile || scope.canWriteCompliance : fallbackWrite
  const canEditWorkflows = scope ? scope.canWriteWorkflows : fallbackWrite
  const canEditTraining = scope
    ? scope.canWriteProfile || scope.canWriteCompliance || scope.canWriteCoaching
    : fallbackWrite
  const canEditCoaching = scope ? scope.canWriteProfile || scope.canWriteCoaching : fallbackWrite
  const canViewCompensation = scope ? scope.canReadCompensation : true

  const drawerTabs: Array<['overview' | 'workflow' | 'coaching' | 'compensation', string]> = [
    ['overview', 'Overview'],
    ['workflow', 'Workflow'],
    ['coaching', 'Coaching & Training'],
  ]
  if (canViewCompensation) drawerTabs.push(['compensation', 'Compensation'])

  return (
    <HRDialog title={current.name} onClose={close} busy={busy} drawer>
      <p className="hr-secondary mb-4">
        {current.email.startsWith('unclaimed_') ? 'Unclaimed profile' : current.email}
      </p>
      <HRTabs
        options={drawerTabs}
        value={tab}
        onChange={(value) => {
          if (!dirty) {
            setEdit(false)
            setEditCompliance(false)
            setError('')
            setTab(value)
            return
          }
          void confirmAction({
            title: 'Discard changes?',
            message: 'Discard unsaved profile changes?',
            confirmLabel: 'Discard',
            tone: 'danger',
          }).then((ok) => {
            if (ok) {
              setEdit(false)
              setEditCompliance(false)
              setError('')
              setTab(value)
            }
          })
        }}
        label="Team member details"
        panelId="hr-member-panel"
      />
      <div
        id="hr-member-panel"
        role="tabpanel"
        aria-labelledby={`hr-member-panel-${tab}`}
        className="hr-panel"
      >
        {(error || detail.error) && (
          <p className="hr-notice" role="alert">
            {error || detail.error}
          </p>
        )}
        {tab === 'overview' &&
          (edit ? (
            <form className="hr-form" onSubmit={save}>
              <HRProfileFields
                form={form}
                setForm={setForm}
                license={false}
                canEditRole={user?.role === 'admin'}
              />
              <details>
                <summary>License details</summary>
                <HRProfileFields form={form} setForm={setForm} license canEditRole={false} />
              </details>
              <footer>
                <button
                  type="button"
                  className="hr-text-button"
                  disabled={busy}
                  onClick={() => {
                    if (!dirty) {
                      setEdit(false)
                      return
                    }
                    void confirmAction({
                      title: 'Discard changes?',
                      message: 'Discard unsaved profile changes?',
                      confirmLabel: 'Discard',
                      tone: 'danger',
                    }).then((ok) => {
                      if (ok) setEdit(false)
                    })
                  }}
                >
                  Cancel
                </button>
                <button className="hr-primary-button" disabled={busy || !dirty}>
                  {busy ? 'Saving…' : 'Save profile'}
                </button>
              </footer>
            </form>
          ) : (
            <div className="space-y-5">
              <dl className="hr-facts">
                <div>
                  <dt>Role</dt>
                  <dd className="capitalize">{current.role}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{current.phone || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Title</dt>
                  <dd>{current.title || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Workspace access</dt>
                  <dd>{current.is_active ? 'Enabled' : 'Disabled'}</dd>
                </div>
                <div>
                  <dt>License</dt>
                  <dd>
                    {current.license_number || 'Not provided'}{' '}
                    {current.license_number ? current.license_state : ''}
                  </dd>
                </div>
                <div>
                  <dt>License expires</dt>
                  <dd>{formatDate(current.license_expiration_date) || 'Not provided'}</dd>
                </div>
              </dl>

              {/* Organization & Compliance Readiness (ADR 032) */}
              <div className="hr-section-card">
                <div className="hr-toolbar">
                  <h3>Organization &amp; Compliance</h3>
                  {canEditCompliance && !editCompliance && (
                    <button
                      type="button"
                      className="hr-text-button"
                      onClick={openComplianceEdit}
                    >
                      {canEditOrgPlacement ? 'Edit placement & compliance' : 'Edit compliance'}
                    </button>
                  )}
                </div>

                {editCompliance ? (
                  <form className="hr-form" onSubmit={saveCompliance}>
                    <div className="hr-profile-fields">
                      {canEditOrgPlacement && (
                        <>
                          <label>
                            Office / Branch
                            <select
                              value={compForm.officeId}
                              onChange={(e) => setCompForm({ ...compForm, officeId: e.target.value })}
                            >
                              <option value="">Unassigned</option>
                              {offices.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Primary Team
                            <select
                              value={compForm.primaryTeamId}
                              onChange={(e) =>
                                setCompForm({ ...compForm, primaryTeamId: e.target.value })
                              }
                            >
                              <option value="">Solo / No team</option>
                              {teams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Classification
                            <select
                              value={compForm.workerClassification}
                              onChange={(e) =>
                                setCompForm({ ...compForm, workerClassification: e.target.value })
                              }
                            >
                              {WORKER_CLASSIFICATIONS.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Career Tier
                            <select
                              value={compForm.careerTier}
                              onChange={(e) => setCompForm({ ...compForm, careerTier: e.target.value })}
                            >
                              <option value="">Unassigned</option>
                              {CAREER_TIERS.map((tier) => (
                                <option key={tier.id} value={tier.id}>
                                  {tier.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Role Scorecard (KB)
                            <select
                              value={compForm.roleKbSlug}
                              onChange={(e) => setCompForm({ ...compForm, roleKbSlug: e.target.value })}
                            >
                              <option value="">None linked</option>
                              {ROLE_KB_SLUGS.map((r) => (
                                <option key={r.slug} value={r.slug}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                      <label>
                        SOP Revision Acknowledged
                        <select
                          value={compForm.sopRevisionAck}
                          onChange={(e) =>
                            setCompForm({ ...compForm, sopRevisionAck: e.target.value })
                          }
                        >
                          <option value="">Not acknowledged</option>
                          <option value={CURRENT_SOP_REVISION}>
                            Rev {CURRENT_SOP_REVISION} (Current)
                          </option>
                          <option value="1.0">Rev 1.0 (3/1/18 Legacy)</option>
                        </select>
                      </label>
                      <label>
                        W-9 Form
                        <select
                          value={compForm.w9Status}
                          onChange={(e) =>
                            setCompForm({
                              ...compForm,
                              w9Status: e.target.value as 'missing' | 'on_file' | 'verified',
                            })
                          }
                        >
                          <option value="missing">Missing</option>
                          <option value="on_file">On file</option>
                          <option value="verified">Verified</option>
                        </select>
                      </label>
                      <label>
                        Independent Contractor Agreement
                        <select
                          value={compForm.icaStatus}
                          onChange={(e) =>
                            setCompForm({
                              ...compForm,
                              icaStatus: e.target.value as 'missing' | 'signed',
                            })
                          }
                        >
                          <option value="missing">Missing</option>
                          <option value="signed">Signed</option>
                        </select>
                      </label>
                      <label>
                        Media Release
                        <select
                          value={compForm.mediaReleaseStatus}
                          onChange={(e) =>
                            setCompForm({
                              ...compForm,
                              mediaReleaseStatus: e.target.value as 'missing' | 'signed',
                            })
                          }
                        >
                          <option value="missing">Missing</option>
                          <option value="signed">Signed</option>
                        </select>
                      </label>
                    </div>
                    <footer>
                      <button
                        type="button"
                        className="hr-text-button"
                        onClick={() => setEditCompliance(false)}
                        disabled={busy}
                      >
                        Cancel
                      </button>
                      <button className="hr-primary-button" disabled={busy}>
                        {busy ? 'Saving…' : 'Save placement & compliance'}
                      </button>
                    </footer>
                  </form>
                ) : (
                  <>
                    <dl className="hr-facts mb-3">
                      <div>
                        <dt>Office / Branch</dt>
                        <dd>{hrProfile?.office_name || 'Unassigned'}</dd>
                      </div>
                      <div>
                        <dt>Primary Team</dt>
                        <dd>{hrProfile?.team_name || 'Solo'}</dd>
                      </div>
                      <div>
                        <dt>Career Tier</dt>
                        <dd>{careerTierLabel(hrProfile?.career_tier)}</dd>
                      </div>
                      <div>
                        <dt>NY DOS Sync Status</dt>
                        <dd>
                          <span
                            className={`hr-badge ${
                              hrProfile?.dos_status === 'verified'
                                ? 'hr-enabled'
                                : hrProfile?.dos_status === 'expiring_soon'
                                  ? 'hr-pending'
                                  : hrProfile?.dos_status === 'expired' ||
                                      hrProfile?.dos_status === 'missing_from_dos'
                                    ? 'hr-danger-badge'
                                    : 'hr-neutral'
                            }`}
                          >
                            {dosStatusLabel(hrProfile?.dos_status)}
                          </span>
                        </dd>
                      </div>
                    </dl>
                    <div className="hr-compliance-grid">
                      <span
                        className={`hr-badge ${hrProfile?.sop_revision_ack === CURRENT_SOP_REVISION ? 'hr-enabled' : 'hr-pending'}`}
                      >
                        SOP: {hrProfile?.sop_revision_ack ? `Rev ${hrProfile.sop_revision_ack}` : 'Pending'}
                      </span>
                      <span
                        className={`hr-badge ${hrProfile?.w9_status && hrProfile.w9_status !== 'missing' ? 'hr-enabled' : 'hr-neutral'}`}
                      >
                        W-9: {hrProfile?.w9_status || 'missing'}
                      </span>
                      <span
                        className={`hr-badge ${hrProfile?.ica_status === 'signed' ? 'hr-enabled' : 'hr-neutral'}`}
                      >
                        ICA: {hrProfile?.ica_status || 'missing'}
                      </span>
                      <span
                        className={`hr-badge ${hrProfile?.media_release_status === 'signed' ? 'hr-enabled' : 'hr-neutral'}`}
                      >
                        Media Release: {hrProfile?.media_release_status || 'missing'}
                      </span>
                    </div>
                    {hrProfile?.role_kb_slug && (
                      <div className="mt-3">
                        <Link
                          className="hr-text-button"
                          to={`/resources/kb?slug=${encodeURIComponent(hrProfile.role_kb_slug)}`}
                        >
                          <BookOpen size={14} aria-hidden="true" />
                          View Role Scorecard in Knowledge Base
                        </Link>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="hr-toolbar">
                {canEditAccount && (
                  <button
                    className="hr-primary-button"
                    onClick={() => {
                      const initial = agentProfileForm(current)
                      setForm(initial)
                      setBaseline(initial)
                      setEdit(true)
                    }}
                  >
                    Edit contact &amp; license
                  </button>
                )}
                {user?.role === 'admin' ? (
                  <Link
                    className="hr-text-button"
                    to={`/user-management?person=${encodeURIComponent(person.id)}`}
                  >
                    Manage workspace access
                  </Link>
                ) : (
                  <p className="hr-secondary">
                    Workspace role and permission settings are managed by an administrator.
                  </p>
                )}
              </div>
              {user?.role === 'broker' && current.role !== 'broker' && (
                <BrokerAccountActions person={current} onUpdated={detail.refresh} />
              )}
            </div>
          ))}

        {tab === 'workflow' && (
          <>
            <label className="hr-select-label">
              Workflow
              <select
                value={kind}
                onChange={(event) => {
                  setError('')
                  setKind(event.target.value as HRWorkflowKind)
                }}
              >
                <option value="onboarding">Onboarding (SOP Rev {CURRENT_SOP_REVISION})</option>
                <option value="offboarding">Offboarding</option>
              </select>
            </label>
            {resource.error && (
              <p className="hr-notice" role="alert">
                {resource.error}
                <button className="hr-text-button" onClick={resource.refresh}>
                  Retry
                </button>
              </p>
            )}
            {resource.loading ? (
              <p role="status">Loading shared progress…</p>
            ) : (
              <HRWorkflowPanel
                workflow={state}
                kind={kind}
                ready={!!resource.data && !resource.error}
                busy={busy || resource.refreshing}
                editable={canEditWorkflows}
                onAction={action}
                names={
                  new Map([
                    ...Object.entries(resource.data?.editors || {}),
                    [user?.id || '', user?.name || 'HR team member'],
                  ])
                }
              />
            )}
            {!!resource.data && imports.length > 0 && (
              <details className="hr-legacy">
                <summary>Review progress saved on this browser</summary>
                <p className="hr-secondary">
                  {imports[0].completedSteps.length} steps available. Imported steps use today's
                  recording date. Existing shared progress is preserved.
                </p>
                <button
                  disabled={busy || !canEditWorkflows}
                  className="hr-text-button"
                  onClick={() =>
                    action({ action: 'import', completedSteps: imports[0].completedSteps })
                  }
                >
                  Import reviewed progress
                </button>
              </details>
            )}
          </>
        )}

        {tab === 'coaching' && (
          <div className="space-y-5">
            <p className="hr-secondary">
              Opt-in professional development, <strong>NYCEAcademy.com</strong> CE courses, and
              Coaching &amp; Mentorship notes—kept separate from mandatory NY DOS compliance.
            </p>

            {/* Training & CE Records */}
            <div className="hr-section-card">
              <div className="hr-toolbar">
                <h3>
                  <GraduationCap size={16} className="inline mr-1.5" aria-hidden="true" />
                  Training &amp; CE ({hrProfile?.training_hours_ytd || 0}h YTD)
                </h3>
              </div>
              <div className="hr-list mb-3">
                {(trainingRes.data?.records || []).map((rec) => (
                  <article key={rec.id} className="hr-list-row">
                    <div>
                      <strong>{rec.title}</strong>
                      <p className="hr-secondary">
                        {TRAINING_SOURCES.find((s) => s.id === rec.source)?.label || rec.source} ·{' '}
                        {rec.hours}h · {formatDate(rec.completed_at)}
                      </p>
                    </div>
                    {canEditTraining && (
                      <button
                        type="button"
                        className="hr-icon-button"
                        aria-label={`Remove ${rec.title}`}
                        disabled={busy}
                        onClick={() => deleteTraining(rec.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </article>
                ))}
                {!trainingRes.loading && !(trainingRes.data?.records || []).length && (
                  <div className="hr-empty">No training or CE courses logged yet.</div>
                )}
              </div>
              {canEditTraining && (
                <form className="hr-form" onSubmit={addTraining}>
                  <div className="hr-profile-fields">
                    <label>
                      Program / Source
                      <select
                        value={trainingForm.source}
                        onChange={(e) => setTrainingForm({ ...trainingForm, source: e.target.value })}
                      >
                        {TRAINING_SOURCES.map((src) => (
                          <option key={src.id} value={src.id}>
                            {src.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Completed date
                      <input
                        type="date"
                        required
                        value={trainingForm.completedAt}
                        onChange={(e) =>
                          setTrainingForm({ ...trainingForm, completedAt: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Course / Workshop title
                      <input
                        required
                        value={trainingForm.title}
                        onChange={(e) => setTrainingForm({ ...trainingForm, title: e.target.value })}
                        placeholder="e.g. NY Fair Housing & Agency CE"
                      />
                    </label>
                    <label>
                      Hours
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="500"
                        value={trainingForm.hours}
                        onChange={(e) => setTrainingForm({ ...trainingForm, hours: e.target.value })}
                      />
                    </label>
                  </div>
                  <footer>
                    <button className="hr-primary-button" disabled={busy}>
                      {busy ? 'Logging…' : 'Log training'}
                    </button>
                  </footer>
                </form>
              )}
            </div>

            {/* Coaching & Mentorship Check-Ins */}
            <div className="hr-section-card">
              <div className="hr-toolbar">
                <h3>Coaching &amp; Mentorship Check-Ins</h3>
                {hrProfile?.next_coaching_due && (
                  <span className="hr-badge hr-pending">
                    Next check-in {formatDate(hrProfile.next_coaching_due)}
                  </span>
                )}
              </div>
              <div className="hr-list mb-3">
                {(coachingRes.data?.notes || []).map((note) => (
                  <article key={note.id} className="hr-list-row">
                    <div>
                      <strong>
                        {COACHING_PROGRAMS.find((p) => p.id === note.program)?.label || note.program}{' '}
                        · {formatDate(note.session_date)}
                      </strong>
                      <p className="hr-secondary">{note.goals_summary}</p>
                      {note.action_items && (
                        <p className="hr-secondary">Next steps: {note.action_items}</p>
                      )}
                    </div>
                  </article>
                ))}
                {!coachingRes.loading && !(coachingRes.data?.notes || []).length && (
                  <div className="hr-empty">No coaching check-ins recorded yet.</div>
                )}
              </div>
              {canEditCoaching && (
                <form className="hr-form" onSubmit={addCoaching}>
                  <div className="hr-profile-fields">
                    <label>
                      Program
                      <select
                        value={coachingForm.program}
                        onChange={(e) =>
                          setCoachingForm({ ...coachingForm, program: e.target.value })
                        }
                      >
                        {COACHING_PROGRAMS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Session date
                      <input
                        type="date"
                        value={coachingForm.sessionDate}
                        onChange={(e) =>
                          setCoachingForm({ ...coachingForm, sessionDate: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <label>
                    Goals &amp; discussion summary
                    <textarea
                      required
                      rows={2}
                      value={coachingForm.goalsSummary}
                      onChange={(e) =>
                        setCoachingForm({ ...coachingForm, goalsSummary: e.target.value })
                      }
                      placeholder="Agent-chosen goals, NYCEAcademy track, or career tier milestone…"
                    />
                  </label>
                  <div className="hr-profile-fields">
                    <label>
                      Action items
                      <input
                        value={coachingForm.actionItems}
                        onChange={(e) =>
                          setCoachingForm({ ...coachingForm, actionItems: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Next check-in date
                      <input
                        type="date"
                        value={coachingForm.nextCheckInDate}
                        onChange={(e) =>
                          setCoachingForm({ ...coachingForm, nextCheckInDate: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <footer>
                    <button className="hr-primary-button" disabled={busy}>
                      {busy ? 'Saving…' : 'Save check-in'}
                    </button>
                  </footer>
                </form>
              )}
            </div>
          </div>
        )}

        {tab === 'compensation' && (
          <div className="hr-empty">
            <p>Review this person's plan, charges, payments, and reports in Compensation.</p>
            <button className="hr-primary-button mt-4" onClick={() => onCompensation(person.id)}>
              Open compensation
            </button>
          </div>
        )}
      </div>
    </HRDialog>
  )
}

function BrokerAccountActions({ person, onUpdated }: { person: HRUser; onUpdated: () => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function run(action: string) {
    if (action === 'impersonate') {
      const reason = prompt(`Reason for viewing the workspace as ${person.name}:`)
      if (reason === null) return
      setBusy(true)
      try {
        await apiFetch(`/api/hr/impersonate/${person.id}`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        })
        window.location.href = '/'
      } catch (err) {
        setMessage(err instanceof Error ? err.message : 'Unable to open workspace.')
        setBusy(false)
      }
      return
    }
    if (
      !(await confirmAction(
        `${action === 'send-welcome' ? 'Send welcome credentials to' : person.is_active ? 'Disable access for' : 'Enable access for'} ${person.name}?`
      ))
    )
      return
    setBusy(true)
    setMessage('')
    try {
      await apiFetch(`/api/hr/users/${person.id}/${action}`, { method: 'POST' })
      setMessage('Account updated.')
      onUpdated()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to update account.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="hr-legacy">
      <summary>Account support</summary>
      <div className="hr-toolbar">
        <button
          className="hr-text-button"
          disabled={busy}
          onClick={() => run(person.is_active ? 'deactivate' : 'reactivate')}
        >
          {person.is_active ? 'Disable access' : 'Enable access'}
        </button>
        <button
          className="hr-text-button"
          disabled={busy || person.email.startsWith('unclaimed_')}
          onClick={() => run('send-welcome')}
        >
          Send welcome credentials
        </button>
        <button
          className="hr-text-button"
          disabled={busy || !person.is_active}
          onClick={() => run('impersonate')}
        >
          View workspace as this user
        </button>
      </div>
      {message && (
        <p role="status" className="hr-secondary">
          {message}
        </p>
      )}
    </details>
  )
}
