import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useState } from 'react'
import { Send, UserPlus } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { confirmAction } from '@/lib/feedback'
import {
  CAREER_TIERS,
  RECRUITING_SOURCES,
  RECRUITING_STAGES,
  type HROffice,
  type HRRecruitingEvent,
  type HRRecruitingProspect,
  type HRTeam,
  type RecruitingStage,
} from '@/domain/hr-org'
import { HRDialog } from './HRDialog'
import { useHRResource } from './hr-resource'

export function HRProspectDrawer({
  prospectId,
  canWrite,
  canInvite,
  onClose,
  onChanged,
}: {
  prospectId: string
  canWrite: boolean
  canInvite?: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const allowInvite = canInvite ?? canWrite
  const { formatDate } = useWorkspaceDateTime()
  const { user } = useAuth()
  const detail = useHRResource<{ prospect: HRRecruitingProspect; events: HRRecruitingEvent[] }>(
    `/api/hr/recruiting/${encodeURIComponent(prospectId)}`
  )
  const officesRes = useHRResource<{ offices: HROffice[] }>('/api/hr/offices')
  const teamsRes = useHRResource<{ teams: HRTeam[] }>('/api/hr/teams?status=active')

  const prospect = detail.data?.prospect
  const events = detail.data?.events || []
  const offices = officesRes.data?.offices || []
  const teams = teamsRes.data?.teams || []

  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    stage: 'prospect' as RecruitingStage,
    targetRole: 'salesperson' as 'salesperson' | 'broker' | 'assistant',
    targetOfficeId: '',
    targetTeamId: '',
    targetCareerTier: '',
    nextFollowUpAt: '',
    doNotContact: false,
    notes: '',
  })
  const [eventForm, setEventForm] = useState({
    eventType: 'outreach_logged' as 'outreach_logged' | 'nyceacademy_invite' | 'note',
    channel: 'phone',
    summary: '',
    nextFollowUpAt: '',
  })

  function startEdit() {
    if (!prospect) return
    setError('')
    setNotice('')
    setForm({
      fullName: prospect.full_name,
      email: prospect.email || '',
      phone: prospect.phone || '',
      stage: prospect.stage,
      targetRole: prospect.target_role,
      targetOfficeId: prospect.target_office_id || '',
      targetTeamId: prospect.target_team_id || '',
      targetCareerTier: prospect.target_career_tier || '',
      nextFollowUpAt: prospect.next_follow_up_at || '',
      doNotContact: Boolean(prospect.do_not_contact),
      notes: prospect.notes || '',
    })
    setEditing(true)
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault()
    if (!prospect) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/recruiting/${prospect.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          revision: prospect.revision,
          fullName: form.fullName,
          email: form.email || null,
          phone: form.phone || null,
          stage: form.stage,
          targetRole: form.targetRole,
          targetOfficeId: form.targetOfficeId || null,
          targetTeamId: form.targetTeamId || null,
          targetCareerTier: form.targetCareerTier || null,
          nextFollowUpAt: form.nextFollowUpAt || null,
          doNotContact: form.doNotContact,
          notes: form.notes || null,
        }),
      })
      setEditing(false)
      detail.refresh()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save prospect.')
    } finally {
      setBusy(false)
    }
  }

  async function logEvent(event: React.FormEvent) {
    event.preventDefault()
    if (!prospect || !eventForm.summary.trim()) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/recruiting/${prospect.id}/events`, {
        method: 'POST',
        body: JSON.stringify({
          eventType: eventForm.eventType,
          channel: eventForm.channel,
          summary: eventForm.summary,
          nextFollowUpAt: eventForm.nextFollowUpAt || undefined,
        }),
      })
      setEventForm({
        eventType: 'outreach_logged',
        channel: 'phone',
        summary: '',
        nextFollowUpAt: '',
      })
      detail.refresh()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log activity.')
    } finally {
      setBusy(false)
    }
  }

  async function convertToInvite() {
    if (!prospect) return
    const targetEmail = (editing ? form.email : prospect.email || '').trim()
    if (!targetEmail) {
      setError('Add a valid email address first (click Edit prospect) before sending an invite.')
      return
    }
    if (
      !(await confirmAction(
        `Send a Workspace invitation to ${prospect.full_name} (${targetEmail})? Accepting will automatically configure their office, team, NY DOS license, and onboarding checklist.`
      ))
    )
      return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await apiFetch(`/api/hr/recruiting/${prospect.id}/invite`, {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      })
      setNotice(`Workspace invitation sent to ${targetEmail}.`)
      detail.refresh()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send invitation.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <HRDialog
      title={prospect?.full_name || 'Recruiting Prospect'}
      onClose={onClose}
      busy={busy}
      drawer
    >
      {detail.loading ? (
        <p role="status">Loading prospect…</p>
      ) : !prospect ? (
        <p className="hr-notice" role="alert">
          {detail.error || 'Prospect not found.'}
        </p>
      ) : (
        <div className="space-y-5">
          {error && (
            <p className="hr-notice" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="hr-badge hr-enabled">
              {notice}
            </p>
          )}

          {/* Header badges & Convert CTA */}
          <div className="hr-toolbar">
            <div className="hr-inline-badges">
              <span className="hr-badge hr-enabled capitalize">{prospect.stage}</span>
              <span className="hr-badge hr-neutral">
                {RECRUITING_SOURCES.find((s) => s.id === prospect.source)?.label || prospect.source}
              </span>
              {Boolean(prospect.do_not_contact) && (
                <span className="hr-badge hr-danger-badge">Do Not Contact</span>
              )}
            </div>
            {allowInvite && !prospect.converted_user_id && prospect.stage !== 'invited' && (
              <button
                type="button"
                className="hr-primary-button"
                disabled={busy || Boolean(prospect.do_not_contact)}
                onClick={convertToInvite}
              >
                <UserPlus size={15} aria-hidden="true" />
                Convert to Workspace invite
              </button>
            )}
          </div>

          {/* NY DOS License Snapshot */}
          {prospect.license_number && (
            <div className="hr-section-card">
              <h3 className="mb-2">NY DOS License Snapshot</h3>
              <dl className="hr-facts mb-0">
                <div>
                  <dt>License #</dt>
                  <dd>
                    {prospect.license_number} ({prospect.license_type || 'NY License'})
                  </dd>
                </div>
                <div>
                  <dt>Expiration</dt>
                  <dd>
                    {prospect.license_expiration_date
                      ? formatDate(prospect.license_expiration_date)
                      : 'Unknown'}
                  </dd>
                </div>
                <div>
                  <dt>Current Brokerage</dt>
                  <dd>{prospect.current_brokerage || 'Not listed'}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>
                    {[prospect.business_city, prospect.county, prospect.business_zip]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Details / Edit Form */}
          <div className="hr-section-card">
            <div className="hr-toolbar">
              <h3>Prospect Details &amp; Target Placement</h3>
              {canWrite && !editing && (
                <button type="button" className="hr-text-button" onClick={startEdit}>
                  Edit prospect
                </button>
              )}
            </div>

            {editing ? (
              <form className="hr-form" onSubmit={saveEdit}>
                <div className="hr-profile-fields">
                  <label>
                    Full name
                    <input
                      required
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    />
                  </label>
                  <label>
                    Stage
                    <select
                      value={form.stage}
                      onChange={(e) =>
                        setForm({ ...form, stage: e.target.value as RecruitingStage })
                      }
                    >
                      {RECRUITING_STAGES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Email
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="Required before inviting"
                    />
                  </label>
                  <label>
                    Phone
                    <input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </label>
                  <label>
                    Target role
                    <select
                      value={form.targetRole}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          targetRole: e.target.value as 'salesperson' | 'broker' | 'assistant',
                        })
                      }
                    >
                      <option value="salesperson">Salesperson</option>
                      <option value="assistant">Assistant</option>
                      {user?.role === 'admin' && <option value="broker">Broker</option>}
                    </select>
                  </label>
                  <label>
                    Target office
                    <select
                      value={form.targetOfficeId}
                      onChange={(e) => setForm({ ...form, targetOfficeId: e.target.value })}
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
                    Target team
                    <select
                      value={form.targetTeamId}
                      onChange={(e) => setForm({ ...form, targetTeamId: e.target.value })}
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
                    Target Career Tier
                    <select
                      value={form.targetCareerTier}
                      onChange={(e) => setForm({ ...form, targetCareerTier: e.target.value })}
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
                    Next follow-up date
                    <input
                      type="date"
                      value={form.nextFollowUpAt}
                      onChange={(e) => setForm({ ...form, nextFollowUpAt: e.target.value })}
                    />
                  </label>
                  <label className="hr-check">
                    <input
                      type="checkbox"
                      checked={form.doNotContact}
                      onChange={(e) => setForm({ ...form, doNotContact: e.target.checked })}
                    />
                    Do Not Contact (opt-out)
                  </label>
                </div>
                <label>
                  Notes
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </label>
                <footer>
                  <button
                    type="button"
                    className="hr-text-button"
                    onClick={() => setEditing(false)}
                    disabled={busy}
                  >
                    Cancel
                  </button>
                  <button className="hr-primary-button" disabled={busy}>
                    {busy ? 'Saving…' : 'Save changes'}
                  </button>
                </footer>
              </form>
            ) : (
              <dl className="hr-facts mb-0">
                <div>
                  <dt>Email</dt>
                  <dd>{prospect.email || 'Not provided yet'}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{prospect.phone || 'Not provided'}</dd>
                </div>
                <div>
                  <dt>Target Office / Team</dt>
                  <dd>
                    {prospect.target_office_name || 'HQ / Unassigned'} ·{' '}
                    {prospect.target_team_name || 'Solo'}
                  </dd>
                </div>
                <div>
                  <dt>Next Follow-Up</dt>
                  <dd>
                    {prospect.next_follow_up_at
                      ? formatDate(prospect.next_follow_up_at)
                      : 'Not scheduled'}
                  </dd>
                </div>
                {prospect.notes && (
                  <div className="col-span-2">
                    <dt>Notes</dt>
                    <dd>{prospect.notes}</dd>
                  </div>
                )}
              </dl>
            )}
          </div>

          {/* Outreach & Activity Timeline */}
          <div className="hr-section-card">
            <h3 className="mb-3">Outreach &amp; Activity Log</h3>
            {canWrite && (
              <form className="hr-form mb-4" onSubmit={logEvent}>
                <div className="hr-profile-fields">
                  <label>
                    Activity type
                    <select
                      value={eventForm.eventType}
                      onChange={(e) =>
                        setEventForm({
                          ...eventForm,
                          eventType: e.target.value as
                            | 'outreach_logged'
                            | 'nyceacademy_invite'
                            | 'note',
                        })
                      }
                    >
                      <option value="outreach_logged">Outreach logged (Call/Email/Text)</option>
                      <option value="nyceacademy_invite">NYCEAcademy.com CE / Workshop Invite</option>
                      <option value="note">Internal Note</option>
                    </select>
                  </label>
                  <label>
                    Next follow-up
                    <input
                      type="date"
                      value={eventForm.nextFollowUpAt}
                      onChange={(e) =>
                        setEventForm({ ...eventForm, nextFollowUpAt: e.target.value })
                      }
                    />
                  </label>
                </div>
                <label>
                  Summary
                  <textarea
                    required
                    rows={2}
                    value={eventForm.summary}
                    onChange={(e) => setEventForm({ ...eventForm, summary: e.target.value })}
                    placeholder="Spoke about Queens sales team / invited to NYCEAcademy CE class…"
                  />
                </label>
                <footer>
                  <button className="hr-primary-button" disabled={busy}>
                    <Send size={14} aria-hidden="true" />
                    Log activity
                  </button>
                </footer>
              </form>
            )}

            <div className="hr-timeline">
              {events.map((ev) => {
                let parsed: Record<string, string | null> = {}
                try {
                  parsed = JSON.parse(ev.detail_json || '{}')
                } catch {}
                return (
                  <div key={ev.id} className="hr-timeline-item">
                    <div className="flex justify-between gap-2">
                      <strong className="capitalize">{ev.event_type.replace(/_/g, ' ')}</strong>
                      <span className="hr-secondary">{formatDate(ev.created_at)}</span>
                    </div>
                    {parsed.summary && <p className="mt-1">{parsed.summary}</p>}
                    {parsed.from && parsed.to && (
                      <p className="hr-secondary mt-1">
                        Stage: {parsed.from} → {parsed.to}
                      </p>
                    )}
                    {parsed.email && (
                      <p className="hr-secondary mt-1">Invited {parsed.email}</p>
                    )}
                    <p className="hr-secondary mt-1">By {ev.actor_name || 'HR team'}</p>
                  </div>
                )
              })}
              {!events.length && <p className="hr-secondary">No activity logged yet.</p>}
            </div>
          </div>
        </div>
      )}
    </HRDialog>
  )
}
