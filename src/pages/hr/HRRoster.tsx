import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Search } from 'lucide-react'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Pagination } from '@/components/common/Pagination'
import { SkeletonTable } from '@/components/common/SkeletonLoader'
import { apiFetch } from '@/utils/api'
import { hrProgress, HR_STEPS, type HRWorkflows } from '@/domain/hr-workflow'
import {
  CAREER_TIERS,
  CURRENT_SOP_REVISION,
  buildHrRosterCsv,
  careerTierLabel,
  dosStatusLabel,
  type HRBulkAction,
  type HROffice,
  type HRScope,
  type HRTeam,
} from '@/domain/hr-org'
import { useHRResource, useHRSearch } from './hr-resource'
import type { HRUser } from './hr-types'

const EXCEPTION_LABELS: Record<string, string> = {
  expiring_soon: 'Licenses expiring ≤60 days',
  expired: 'Expired licenses',
  dos_drift: 'NY DOS roster drift',
  missing_sop: `Missing SOP Rev ${CURRENT_SOP_REVISION}`,
  stuck_onboarding: 'Onboarding stuck >7 days',
  training_incomplete: 'Annual training not yet logged',
}

export function HRRoster({
  onSelect,
  mode = 'people',
  scope,
  onBulkUpdated,
}: {
  onSelect: (person: HRUser) => void
  mode?: 'people' | 'workflow' | 'access'
  scope?: HRScope
  onBulkUpdated?: () => void
}) {
  const { formatDate } = useWorkspaceDateTime()
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [bulkOfficeId, setBulkOfficeId] = useState('')
  const [bulkTeamId, setBulkTeamId] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkNotice, setBulkNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const selectable = mode !== 'access'
  const set = (key: string, value: string) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        value ? next.set(key, value) : next.delete(key)
        if (key !== 'page') next.delete('page')
        return next
      },
      { replace: true }
    )
  const search = params.get('q') || ''
  const debounced = useHRSearch(search)
  const page = Math.max(1, Number(params.get('page')) || 1)
  const kind = params.get('workflow') === 'offboarding' ? 'offboarding' : 'onboarding'
  const query = new URLSearchParams({ limit: '20', page: String(page), sort: 'name', q: debounced })
  if (mode !== 'access') query.set('team', '1')
  for (const key of ['role', 'access', 'office_id', 'team_id', 'dos_status', 'tier', 'exception']) {
    if (params.get(key)) query.set(key, params.get(key)!)
  }
  if (mode === 'workflow') {
    query.set('workflow', kind)
    if (params.get('stage')) query.set('stage', params.get('stage')!)
  }

  const resource = useHRResource<{ users: HRUser[]; total: number }>(`/api/hr/users?${query}`)
  const officesRes = useHRResource<{ offices: HROffice[] }>(mode !== 'access' ? '/api/hr/offices' : null)
  const teamsRes = useHRResource<{ teams: HRTeam[] }>(
    mode !== 'access'
      ? `/api/hr/teams?status=active${params.get('office_id') && params.get('office_id') !== 'unassigned' ? `&office_id=${encodeURIComponent(params.get('office_id')!)}` : ''}`
      : null
  )
  const people = resource.data?.users || []
  const offices = officesRes.data?.offices || []
  const teams = teamsRes.data?.teams || []

  const workflow = useHRResource<{ workflows: HRWorkflows }>(
    mode === 'workflow' && people.length
      ? `/api/hr/workflows?user_ids=${people.map((person) => encodeURIComponent(person.id)).join(',')}`
      : null
  )
  const activeFilters = [
    'role',
    'access',
    'dos_status',
    'tier',
    ...(mode === 'workflow' ? ['stage'] : []),
  ].filter((key) => params.get(key)).length
  const activeException = params.get('exception') || ''
  const currentYear = new Date().getFullYear()
  const queryKey = query.toString()

  useEffect(() => {
    setSelectedIds(new Set())
  }, [queryKey, mode])

  const allOnPageSelected =
    selectable && people.length > 0 && people.every((person) => selectedIds.has(person.id))

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllOnPage() {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allOnPageSelected) {
        people.forEach((p) => next.delete(p.id))
      } else {
        people.forEach((p) => next.add(p.id))
      }
      return next
    })
  }

  async function runBulkAction(payload: HRBulkAction, successLabel: string) {
    if (bulkBusy || !payload.userIds.length) return
    setBulkBusy(true)
    setBulkNotice(null)
    try {
      const data = await apiFetch<{ updatedCount: number; skippedCount: number }>(
        '/api/hr/users/bulk',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      )
      setSelectedIds(new Set())
      setBulkOfficeId('')
      setBulkTeamId('')
      setBulkNotice({
        tone: 'info',
        text: `${successLabel}: updated ${data.updatedCount} member${data.updatedCount === 1 ? '' : 's'}.`,
      })
      resource.refresh()
      workflow.refresh()
      onBulkUpdated?.()
    } catch (err) {
      setBulkNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Bulk update failed.',
      })
    } finally {
      setBulkBusy(false)
    }
  }

  function exportCsv(subset?: HRUser[]) {
    const targetPeople = subset && subset.length > 0 ? subset : people
    if (!targetPeople.length) return
    const csv = buildHrRosterCsv(
      targetPeople.map((p) => ({
        name: p.name,
        email: p.email,
        role: p.role,
        office: p.hr_office_name,
        team: p.hr_team_name,
        careerTier: p.hr_career_tier,
        dosStatus: p.hr_dos_status,
        licenseNumber: p.license_number,
        licenseExpiration: p.license_expiration_date,
        sopRevision: p.hr_sop_revision_ack,
        w9Status: p.hr_w9_status,
        trainingHoursYtd: p.hr_training_hours_ytd,
      }))
    )
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prime-america-hr-roster-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const rows = people.map((person) => {
    const state = workflow.data?.workflows[person.id]?.[kind]
    const progress = hrProgress(state, kind)
    const nextStep = HR_STEPS[kind].find((step) => !state?.steps[step.id])
    const expiration = person.license_expiration_date
    const expired =
      !!expiration &&
      expiration <
        new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())
    const dosStatus =
      person.hr_dos_status ||
      (!person.license_number ? 'untracked' : expired ? 'expired' : expiration ? 'verified' : 'untracked')
    const sopCurrent = person.hr_sop_revision_ack === CURRENT_SOP_REVISION
    const trainingDone = (person.hr_training_year_completed || 0) >= currentYear
    return {
      person,
      progress,
      nextStep,
      dosStatus,
      sopCurrent,
      trainingDone,
      license: !person.license_number
        ? 'Not provided'
        : expired
          ? 'Expired'
          : expiration
            ? dosStatusLabel(dosStatus)
            : 'Expiration missing',
    }
  })

  return (
    <section
      className="hr-roster"
      aria-label={
        mode === 'workflow'
          ? 'Workflow roster'
          : mode === 'access'
            ? 'Workspace users'
            : 'Team roster'
      }
    >
      <div className="hr-roster-toolbar">
        <label className="hr-search">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Search people</span>
          <input
            type="search"
            value={search}
            onChange={(event) => set('q', event.target.value)}
            placeholder="Search name, email, license, team…"
          />
        </label>
        {mode !== 'access' && offices.length > 0 && (
          <label>
            <span className="sr-only">Office</span>
            <select
              value={params.get('office_id') || ''}
              onChange={(event) => {
                setParams(
                  (prev) => {
                    const next = new URLSearchParams(prev)
                    event.target.value
                      ? next.set('office_id', event.target.value)
                      : next.delete('office_id')
                    next.delete('team_id')
                    next.delete('page')
                    return next
                  },
                  { replace: true }
                )
              }}
            >
              <option value="">All offices</option>
              {offices.map((office) => (
                <option key={office.id} value={office.id}>
                  {office.name}
                </option>
              ))}
              <option value="unassigned">Unassigned office</option>
            </select>
          </label>
        )}
        {mode !== 'access' && teams.length > 0 && (
          <label>
            <span className="sr-only">Team</span>
            <select
              value={params.get('team_id') || ''}
              onChange={(event) => set('team_id', event.target.value)}
            >
              <option value="">All teams</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
              <option value="unassigned">Solo / no team</option>
            </select>
          </label>
        )}
        {mode === 'workflow' && (
          <label>
            <span className="sr-only">Workflow</span>
            <select value={kind} onChange={(event) => set('workflow', event.target.value)}>
              <option value="onboarding">Onboarding</option>
              <option value="offboarding">Offboarding</option>
            </select>
          </label>
        )}
        <button
          className="hr-text-button"
          aria-expanded={filters}
          onClick={() => setFilters(!filters)}
        >
          Filters{activeFilters ? ` (${activeFilters})` : ''}
        </button>
      </div>
      {activeException && (
        <div className="hr-active-filter-bar">
          <span>
            Exception view: <strong>{EXCEPTION_LABELS[activeException] || activeException}</strong>
          </span>
          <button className="hr-text-button" onClick={() => set('exception', '')}>
            Clear exception
          </button>
        </div>
      )}
      {filters && (
        <div className="hr-filter-panel">
          <label>
            Role
            <select
              value={params.get('role') || ''}
              onChange={(event) => set('role', event.target.value)}
            >
              <option value="">All roles</option>
              {(mode === 'access'
                ? ['admin', 'broker', 'salesperson', 'assistant', 'vendor', 'partner']
                : ['salesperson', 'broker', 'assistant']
              ).map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>
          <label>
            Workspace access
            <select
              value={params.get('access') || ''}
              onChange={(event) => set('access', event.target.value)}
            >
              <option value="">All access states</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
              <option value="unclaimed">Unclaimed profiles</option>
            </select>
          </label>
          {mode !== 'access' && (
            <>
              <label>
                NY DOS status
                <select
                  value={params.get('dos_status') || ''}
                  onChange={(event) => set('dos_status', event.target.value)}
                >
                  <option value="">All DOS states</option>
                  <option value="verified">Verified</option>
                  <option value="expiring_soon">Expiring ≤60d</option>
                  <option value="expired">Expired</option>
                  <option value="missing_from_dos">DOS Drift</option>
                  <option value="license_mismatch">License Mismatch</option>
                  <option value="untracked">Untracked</option>
                </select>
              </label>
              <label>
                Career tier
                <select
                  value={params.get('tier') || ''}
                  onChange={(event) => set('tier', event.target.value)}
                >
                  <option value="">All tiers</option>
                  {CAREER_TIERS.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {mode === 'workflow' && (
            <label>
              Stage
              <select
                value={params.get('stage') || ''}
                onChange={(event) => set('stage', event.target.value)}
              >
                <option value="">All stages</option>
                <option value="not_started">Not started</option>
                <option value="in_progress">In progress</option>
                <option value="complete">Complete</option>
              </select>
            </label>
          )}
          <button
            className="hr-text-button"
            onClick={() =>
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous)
                  ;[
                    'q',
                    'page',
                    'stage',
                    'role',
                    'access',
                    'office_id',
                    'team_id',
                    'dos_status',
                    'tier',
                    'exception',
                  ].forEach((key) => next.delete(key))
                  return next
                },
                { replace: true }
              )
            }
          >
            Clear filters
          </button>
        </div>
      )}
      <div className="hr-roster-count">
        <span>
          {resource.data
            ? `${resource.data.total} ${mode === 'access' ? 'users' : 'people'}`
            : 'Loading people…'}
          {resource.refreshing ? ' · Updating…' : ''}
        </span>
        <div className="hr-heading-actions">
          {mode === 'workflow' && <span className="capitalize">{kind}</span>}
          {selectable && rows.length > 0 && selectedIds.size === 0 && (
            <button type="button" className="hr-text-button" onClick={() => exportCsv()}>
              <Download size={14} aria-hidden="true" />
              Export page CSV
            </button>
          )}
        </div>
      </div>
      {selectable && selectedIds.size > 0 && (
        <div className="hr-bulk-bar" role="region" aria-label="Bulk actions">
          <strong>
            {selectedIds.size} member{selectedIds.size === 1 ? '' : 's'} selected
          </strong>
          <div className="hr-bulk-actions">
            {scope?.kind === 'full' && offices.length > 0 && (
              <>
                <select
                  aria-label="Target office for bulk assignment"
                  value={bulkOfficeId}
                  onChange={(e) => setBulkOfficeId(e.target.value)}
                  disabled={bulkBusy}
                >
                  <option value="">Assign office…</option>
                  {offices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                  <option value="__clear__">Clear office</option>
                </select>
                {bulkOfficeId && (
                  <button
                    type="button"
                    className="hr-primary-button"
                    disabled={bulkBusy}
                    onClick={() =>
                      runBulkAction(
                        {
                          action: 'assign_office',
                          userIds: Array.from(selectedIds),
                          officeId: bulkOfficeId === '__clear__' ? null : bulkOfficeId,
                        },
                        'Office assignment'
                      )
                    }
                  >
                    Apply
                  </button>
                )}
              </>
            )}
            {(scope?.kind === 'full' || scope?.kind === 'branch_manager') && teams.length > 0 && (
              <>
                <select
                  aria-label="Target team for bulk assignment"
                  value={bulkTeamId}
                  onChange={(e) => setBulkTeamId(e.target.value)}
                  disabled={bulkBusy}
                >
                  <option value="">Assign team…</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                  <option value="__clear__">Clear team</option>
                </select>
                {bulkTeamId && (
                  <button
                    type="button"
                    className="hr-primary-button"
                    disabled={bulkBusy}
                    onClick={() =>
                      runBulkAction(
                        {
                          action: 'assign_team',
                          userIds: Array.from(selectedIds),
                          teamId: bulkTeamId === '__clear__' ? null : bulkTeamId,
                        },
                        'Team assignment'
                      )
                    }
                  >
                    Apply
                  </button>
                )}
              </>
            )}
            {scope?.canWriteCompliance && (
              <button
                type="button"
                className="hr-text-button"
                disabled={bulkBusy}
                onClick={() =>
                  runBulkAction(
                    {
                      action: 'ack_sop',
                      userIds: Array.from(selectedIds),
                      sopRevision: CURRENT_SOP_REVISION,
                    },
                    `SOP Rev ${CURRENT_SOP_REVISION} acknowledged`
                  )
                }
              >
                Mark SOP v{CURRENT_SOP_REVISION} Ack
              </button>
            )}
            {scope?.canBulkEdit && (
              <button
                type="button"
                className="hr-text-button"
                disabled={bulkBusy}
                onClick={() =>
                  runBulkAction(
                    {
                      action: 'start_onboarding',
                      userIds: Array.from(selectedIds),
                    },
                    'Onboarding started'
                  )
                }
              >
                Start Onboarding
              </button>
            )}
            <button
              type="button"
              className="hr-text-button"
              disabled={bulkBusy}
              onClick={() => exportCsv(people.filter((p) => selectedIds.has(p.id)))}
            >
              <Download size={14} aria-hidden="true" />
              Export CSV
            </button>
            <button
              type="button"
              className="hr-text-button"
              disabled={bulkBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear
            </button>
          </div>
        </div>
      )}
      {bulkNotice && (
        <div
          className={bulkNotice.tone === 'error' ? 'hr-notice' : 'hr-active-filter-bar'}
          role={bulkNotice.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{bulkNotice.text}</span>
          <button
            type="button"
            className="hr-text-button"
            onClick={() => setBulkNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}
      {resource.error && (
        <div className="hr-notice" role="alert">
          {resource.error}
          <button className="hr-text-button" onClick={resource.refresh}>
            Retry
          </button>
        </div>
      )}
      {workflow.error && (
        <div className="hr-notice" role="alert">
          Shared progress could not be loaded.
          <button className="hr-text-button" onClick={workflow.refresh}>
            Retry progress
          </button>
        </div>
      )}
      {resource.loading ? (
        <SkeletonTable rows={6} cols={5} />
      ) : (
        <>
          <div className="hr-table-wrap">
            <table className={`hr-people-table${selectable ? ' hr-selectable' : ''}`}>
              <thead>
                <tr>
                  {selectable && (
                    <th scope="col" className="hr-check-col">
                      <input
                        type="checkbox"
                        aria-label="Select all members on this page"
                        checked={allOnPageSelected}
                        onChange={toggleAllOnPage}
                      />
                    </th>
                  )}
                  <th scope="col">Person</th>
                  <th scope="col">{mode === 'access' ? 'Role' : 'Office / Team'}</th>
                  <th scope="col">
                    {mode === 'workflow' ? 'Progress' : mode === 'access' ? 'Access' : 'NY DOS'}
                  </th>
                  <th scope="col">
                    {mode === 'workflow'
                      ? 'Next step'
                      : mode === 'access'
                        ? 'Last sign-in'
                        : 'Compliance & Training'}
                  </th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ person, progress, nextStep, dosStatus, sopCurrent, trainingDone, license }) => (
                  <tr key={person.id}>
                    {selectable && (
                      <td className="hr-check-col">
                        <input
                          type="checkbox"
                          aria-label={`Select ${person.name}`}
                          checked={selectedIds.has(person.id)}
                          onChange={() => toggleOne(person.id)}
                        />
                      </td>
                    )}
                    <td>
                      <div className="hr-person">
                        <UserAvatar
                          name={person.name}
                          src={person.avatar_url}
                          className="h-8 w-8 flex-shrink-0"
                        />
                        <div>
                          <button className="hr-person-name" onClick={() => onSelect(person)}>
                            {person.name}
                          </button>
                          <p title={person.email}>
                            {person.role}
                            {person.hr_career_tier ? ` · ${careerTierLabel(person.hr_career_tier)}` : ''}
                            {' · '}
                            {person.email.startsWith('unclaimed_')
                              ? 'Unclaimed profile'
                              : person.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      {mode === 'access' ? (
                        <span className="capitalize">{person.role}</span>
                      ) : (
                        <div>
                          <span>{person.hr_office_name || 'Unassigned'}</span>
                          <p className="hr-secondary">{person.hr_team_name || 'Solo'}</p>
                        </div>
                      )}
                    </td>
                    <td>
                      {mode === 'workflow' ? (
                        workflow.data ? (
                          <span>
                            {progress.status === 'not_started'
                              ? 'Not started'
                              : `${progress.completed}/${progress.total} complete`}
                          </span>
                        ) : (
                          'Loading…'
                        )
                      ) : mode === 'access' ? (
                        <span
                          className={`hr-badge ${person.is_active ? 'hr-enabled' : 'hr-neutral'}`}
                        >
                          {person.is_active ? 'Enabled' : 'Disabled'}
                        </span>
                      ) : (
                        <div>
                          <span
                            className={`hr-badge ${
                              dosStatus === 'verified'
                                ? 'hr-enabled'
                                : dosStatus === 'expired' ||
                                    dosStatus === 'missing_from_dos' ||
                                    dosStatus === 'license_mismatch'
                                  ? 'hr-danger-badge'
                                  : dosStatus === 'expiring_soon'
                                    ? 'hr-pending'
                                    : 'hr-neutral'
                            }`}
                          >
                            {license}
                          </span>
                          {person.license_expiration_date && (
                            <p className="hr-secondary">
                              Exp {formatDate(person.license_expiration_date)}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      {mode === 'workflow' ? (
                        <span title={workflow.data ? nextStep?.label : undefined}>
                          {workflow.data ? nextStep?.label || 'Complete' : '—'}
                        </span>
                      ) : mode === 'access' ? (
                        <span>
                          {person.last_login_at
                            ? formatDate(person.last_login_at)
                            : 'Never'}
                        </span>
                      ) : (
                        <div>
                          <div className="hr-inline-badges">
                            <span className={`hr-badge ${sopCurrent ? 'hr-enabled' : 'hr-pending'}`}>
                              {sopCurrent ? `SOP v${CURRENT_SOP_REVISION}` : 'SOP Missing'}
                            </span>
                            {person.hr_w9_status && person.hr_w9_status !== 'missing' && (
                              <span className="hr-badge hr-enabled">W-9</span>
                            )}
                          </div>
                          <p className="hr-secondary">
                            {trainingDone
                              ? `${person.hr_training_hours_ytd || 0}h logged (${currentYear})`
                              : 'No training logged YTD'}
                          </p>
                        </div>
                      )}
                    </td>
                    <td>
                      <button
                        className="hr-profile-action"
                        aria-label={`${mode === 'access' ? 'Manage' : 'View'} ${person.name}`}
                        onClick={() => onSelect(person)}
                      >
                        {mode === 'access' ? 'Manage' : mode === 'workflow' ? 'Review' : 'View'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="hr-people-cards">
            {rows.map(({ person, progress, nextStep, license }) => (
              <article key={person.id}>
                <div>
                  <h3>{person.name}</h3>
                  <p className="hr-secondary">
                    {person.role}
                    {person.hr_team_name ? ` · ${person.hr_team_name}` : ''} ·{' '}
                    {mode === 'workflow'
                      ? workflow.data
                        ? `${progress.completed}/${progress.total} steps`
                        : 'Loading progress…'
                      : person.is_active
                        ? 'Access enabled'
                        : 'Access disabled'}
                  </p>
                  <p className="hr-secondary hr-card-detail">
                    {mode === 'workflow'
                      ? workflow.data
                        ? nextStep?.label || 'Complete'
                        : ''
                      : mode === 'access'
                        ? person.last_login_at
                          ? `Last sign-in ${formatDate(person.last_login_at)}`
                          : 'Never signed in'
                        : `NY DOS: ${license}`}
                  </p>
                </div>
                <button
                  className="hr-profile-action"
                  aria-label={`${mode === 'access' ? 'Manage' : 'View'} ${person.name}`}
                  onClick={() => onSelect(person)}
                >
                  {mode === 'access' ? 'Manage' : 'View'}
                </button>
              </article>
            ))}
          </div>
          {!rows.length && !resource.error && (
            <div className="hr-empty">No people match this view.</div>
          )}
          {!!resource.data && (
            <Pagination
              page={page}
              totalPages={Math.max(1, Math.ceil(resource.data.total / 20))}
              totalItems={resource.data.total}
              pageSize={20}
              onPageChange={(value) => set('page', String(value))}
            />
          )}
        </>
      )}
    </section>
  )
}
