import { useState } from 'react'
import { apiFetch } from '@/utils/api'
import { CAREER_TIERS, type HROffice, type HRTeam } from '@/domain/hr-org'
import { HRDialog } from './HRDialog'
import { HRTabs } from './HRTabs'
import { useHRResource } from './hr-resource'
import type { HRUser } from './hr-types'

export function HROrgManagerDialog({
  canWrite,
  onClose,
  onChanged,
}: {
  canWrite: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const [tab, setTab] = useState<'offices' | 'teams'>('offices')
  const officesRes = useHRResource<{ offices: HROffice[] }>('/api/hr/offices')
  const teamsRes = useHRResource<{ teams: HRTeam[] }>('/api/hr/teams')
  const leadersRes = useHRResource<{ users: HRUser[] }>('/api/hr/users?team=1&limit=100&sort=name')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editingOffice, setEditingOffice] = useState<HROffice | null>(null)
  const [officeForm, setOfficeForm] = useState({
    name: '',
    code: '',
    dosLicenseNumber: '',
    addressLine1: '',
    city: '',
    state: 'NY',
    zip: '',
    county: '',
    isPrimary: false,
  })
  const [editingTeam, setEditingTeam] = useState<HRTeam | null>(null)
  const [teamForm, setTeamForm] = useState({
    name: '',
    officeId: '',
    teamLeaderId: '',
    defaultCareerTier: 'team_leader',
    status: 'active' as 'active' | 'archived',
  })

  const offices = officesRes.data?.offices || []
  const teams = teamsRes.data?.teams || []
  const leaders = leadersRes.data?.users || []

  function startEditOffice(office: HROffice) {
    setError('')
    setEditingOffice(office)
    setOfficeForm({
      name: office.name,
      code: office.code || '',
      dosLicenseNumber: office.dos_license_number || '',
      addressLine1: office.address_line1 || '',
      city: office.city || '',
      state: office.state || 'NY',
      zip: office.zip || '',
      county: office.county || '',
      isPrimary: Boolean(office.is_primary),
    })
  }

  function resetOfficeForm() {
    setEditingOffice(null)
    setOfficeForm({
      name: '',
      code: '',
      dosLicenseNumber: '',
      addressLine1: '',
      city: '',
      state: 'NY',
      zip: '',
      county: '',
      isPrimary: false,
    })
  }

  async function saveOffice(event: React.FormEvent) {
    event.preventDefault()
    if (!officeForm.name.trim()) {
      setError('Office name is required.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (editingOffice) {
        await apiFetch(`/api/hr/offices/${editingOffice.id}`, {
          method: 'PUT',
          body: JSON.stringify(officeForm),
        })
      } else {
        await apiFetch('/api/hr/offices', {
          method: 'POST',
          body: JSON.stringify(officeForm),
        })
      }
      resetOfficeForm()
      officesRes.refresh()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save office.')
    } finally {
      setBusy(false)
    }
  }

  function startEditTeam(team: HRTeam) {
    setError('')
    setEditingTeam(team)
    setTeamForm({
      name: team.name,
      officeId: team.office_id || '',
      teamLeaderId: team.team_leader_id || '',
      defaultCareerTier: team.default_career_tier || '',
      status: team.status,
    })
  }

  function resetTeamForm() {
    setEditingTeam(null)
    setTeamForm({
      name: '',
      officeId: offices.find((o) => o.is_primary)?.id || '',
      teamLeaderId: '',
      defaultCareerTier: 'team_leader',
      status: 'active',
    })
  }

  async function saveTeam(event: React.FormEvent) {
    event.preventDefault()
    if (!teamForm.name.trim()) {
      setError('Team name is required.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const payload = {
        name: teamForm.name,
        officeId: teamForm.officeId || null,
        teamLeaderId: teamForm.teamLeaderId || null,
        defaultCareerTier: teamForm.defaultCareerTier || null,
        status: teamForm.status,
      }
      if (editingTeam) {
        await apiFetch(`/api/hr/teams/${editingTeam.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      } else {
        await apiFetch('/api/hr/teams', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
      }
      resetTeamForm()
      teamsRes.refresh()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save team.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <HRDialog title="Offices & Teams" onClose={onClose} busy={busy} drawer>
      <p className="hr-secondary mb-3">
        Organize brokerage branches (with NY DOS branch licenses for multi-office sync) and production teams.
      </p>
      <HRTabs
        options={[
          ['offices', `Offices (${offices.length})`],
          ['teams', `Teams (${teams.length})`],
        ]}
        value={tab}
        onChange={(next) => {
          setError('')
          setTab(next)
        }}
        label="Organization sections"
        panelId="hr-org-panel"
      />
      <div id="hr-org-panel" className="hr-panel space-y-4">
        {error && (
          <p className="hr-notice" role="alert">
            {error}
          </p>
        )}

        {tab === 'offices' && (
          <>
            <div className="hr-list">
              {offices.map((office) => (
                <article key={office.id} className="hr-list-row">
                  <div>
                    <strong>
                      {office.name}
                      {office.code ? ` (${office.code})` : ''}
                      {office.is_primary ? ' · HQ' : ''}
                    </strong>
                    <p className="hr-secondary">
                      {[office.address_line1, office.city, office.state, office.zip]
                        .filter(Boolean)
                        .join(', ') || 'No address set'}
                    </p>
                    <p className="hr-secondary">
                      {office.dos_license_number
                        ? `DOS #${office.dos_license_number}`
                        : 'No branch DOS license'}{' '}
                      · {office.member_count ?? 0} people · {office.team_count ?? 0} teams
                    </p>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      className="hr-text-button"
                      onClick={() => startEditOffice(office)}
                    >
                      Edit
                    </button>
                  )}
                </article>
              ))}
              {!offices.length && <div className="hr-empty">No offices configured yet.</div>}
            </div>

            {canWrite && (
              <form className="hr-form hr-section-card" onSubmit={saveOffice}>
                <h3>{editingOffice ? `Edit ${editingOffice.name}` : 'Add office / branch'}</h3>
                <div className="hr-profile-fields">
                  <label>
                    Office name
                    <input
                      required
                      value={officeForm.name}
                      onChange={(e) => setOfficeForm({ ...officeForm, name: e.target.value })}
                      placeholder="e.g. Middle Village HQ"
                    />
                  </label>
                  <label>
                    Short code
                    <input
                      value={officeForm.code}
                      onChange={(e) => setOfficeForm({ ...officeForm, code: e.target.value })}
                      placeholder="HQ / BK / MN"
                    />
                  </label>
                  <label>
                    NY DOS License #
                    <input
                      value={officeForm.dosLicenseNumber}
                      onChange={(e) =>
                        setOfficeForm({ ...officeForm, dosLicenseNumber: e.target.value })
                      }
                      placeholder="1099..."
                    />
                  </label>
                  <label>
                    County
                    <input
                      value={officeForm.county}
                      onChange={(e) => setOfficeForm({ ...officeForm, county: e.target.value })}
                      placeholder="Queens"
                    />
                  </label>
                  <label>
                    Street address
                    <input
                      value={officeForm.addressLine1}
                      onChange={(e) =>
                        setOfficeForm({ ...officeForm, addressLine1: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    City
                    <input
                      value={officeForm.city}
                      onChange={(e) => setOfficeForm({ ...officeForm, city: e.target.value })}
                    />
                  </label>
                  <label>
                    ZIP
                    <input
                      value={officeForm.zip}
                      onChange={(e) => setOfficeForm({ ...officeForm, zip: e.target.value })}
                    />
                  </label>
                  <label className="hr-check">
                    <input
                      type="checkbox"
                      checked={officeForm.isPrimary}
                      onChange={(e) =>
                        setOfficeForm({ ...officeForm, isPrimary: e.target.checked })
                      }
                    />
                    Primary headquarters
                  </label>
                </div>
                <footer>
                  {editingOffice && (
                    <button
                      type="button"
                      className="hr-text-button"
                      onClick={resetOfficeForm}
                      disabled={busy}
                    >
                      Cancel edit
                    </button>
                  )}
                  <button className="hr-primary-button" disabled={busy}>
                    {busy ? 'Saving…' : editingOffice ? 'Update office' : 'Create office'}
                  </button>
                </footer>
              </form>
            )}
          </>
        )}

        {tab === 'teams' && (
          <>
            <div className="hr-list">
              {teams.map((team) => (
                <article key={team.id} className="hr-list-row">
                  <div>
                    <strong>
                      {team.name}
                      {team.status === 'archived' ? ' (Archived)' : ''}
                    </strong>
                    <p className="hr-secondary">
                      {team.office_name || 'No office'} · Lead:{' '}
                      {team.team_leader_name || 'Unassigned'} · {team.member_count ?? 0} members
                    </p>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      className="hr-text-button"
                      onClick={() => startEditTeam(team)}
                    >
                      Edit
                    </button>
                  )}
                </article>
              ))}
              {!teams.length && <div className="hr-empty">No teams created yet.</div>}
            </div>

            {canWrite && (
              <form className="hr-form hr-section-card" onSubmit={saveTeam}>
                <h3>{editingTeam ? `Edit ${editingTeam.name}` : 'Create production team'}</h3>
                <div className="hr-profile-fields">
                  <label>
                    Team name
                    <input
                      required
                      value={teamForm.name}
                      onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                      placeholder="e.g. Queens Sales Group"
                    />
                  </label>
                  <label>
                    Office
                    <select
                      value={teamForm.officeId}
                      onChange={(e) => setTeamForm({ ...teamForm, officeId: e.target.value })}
                    >
                      <option value="">All / Unassigned</option>
                      {offices.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Team Leader
                    <select
                      value={teamForm.teamLeaderId}
                      onChange={(e) => setTeamForm({ ...teamForm, teamLeaderId: e.target.value })}
                    >
                      <option value="">Unassigned</option>
                      {leaders.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Default Career Tier
                    <select
                      value={teamForm.defaultCareerTier}
                      onChange={(e) =>
                        setTeamForm({ ...teamForm, defaultCareerTier: e.target.value })
                      }
                    >
                      <option value="">None</option>
                      {CAREER_TIERS.map((tier) => (
                        <option key={tier.id} value={tier.id}>
                          {tier.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <footer>
                  {editingTeam && (
                    <button
                      type="button"
                      className="hr-text-button"
                      onClick={resetTeamForm}
                      disabled={busy}
                    >
                      Cancel edit
                    </button>
                  )}
                  <button className="hr-primary-button" disabled={busy}>
                    {busy ? 'Saving…' : editingTeam ? 'Update team' : 'Create team'}
                  </button>
                </footer>
              </form>
            )}
          </>
        )}
      </div>
    </HRDialog>
  )
}
