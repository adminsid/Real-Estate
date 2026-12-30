import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, UserPlus } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { confirmAction } from '@/lib/feedback'
import {
  RECRUITING_SOURCES,
  RECRUITING_STAGES,
  type DosProspectRow,
  type HRRecruitingProspect,
  type HRScope,
} from '@/domain/hr-org'
import { HRDialog } from './HRDialog'
import { HRProspectDrawer } from './HRProspectDrawer'
import { useHRResource, useHRSearch } from './hr-resource'
import { Pagination } from '@/components/common/Pagination'
import { SkeletonTable } from '@/components/common/SkeletonLoader'

interface Invitation {
  id: string
  email: string
  name: string | null
  role: string
  invited_by_name: string
  expires_at: string
  prospect_id?: string | null
}

const NY_COUNTIES = [
  'Queens',
  'Kings',
  'New York',
  'Bronx',
  'Richmond',
  'Nassau',
  'Suffolk',
  'Westchester',
]

export function HRInvitations({
  scope,
  onSummaryChange,
}: {
  scope?: HRScope
  onSummaryChange?: () => void
}) {
  const { formatDate } = useWorkspaceDateTime()
  const { user, can } = useAuth()
  const [params, setParams] = useSearchParams()
  const viewParam = params.get('view')
  const view: 'pipeline' | 'dos' | 'invitations' =
    viewParam === 'dos' ? 'dos' : viewParam === 'invitations' ? 'invitations' : 'pipeline'

  const setView = (nextView: 'pipeline' | 'dos' | 'invitations') => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('view', nextView)
        next.delete('page')
        return next
      },
      { replace: true }
    )
  }

  // ── Recruiting Pipeline state ──────────────────────────────────────────────
  const stageFilter = params.get('r_stage') || ''
  const followUpDue = params.get('follow_up_due') === '1'
  const [pipelineQuery, setPipelineQuery] = useState('')
  const debouncedPipelineQ = useHRSearch(pipelineQuery)
  const [pipelinePage, setPipelinePage] = useState(1)
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null)
  const [showAddProspect, setShowAddProspect] = useState(false)
  const [newProspectForm, setNewProspectForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    source: 'nyceacademy',
    sourceDetail: '',
    licenseNumber: '',
    currentBrokerage: '',
    nextFollowUpAt: '',
    notes: '',
  })

  const pipelineParams = new URLSearchParams({
    page: String(pipelinePage),
    limit: '25',
  })
  if (stageFilter) pipelineParams.set('stage', stageFilter)
  if (followUpDue) pipelineParams.set('follow_up_due', '1')
  if (debouncedPipelineQ) pipelineParams.set('q', debouncedPipelineQ)

  const pipelineRes = useHRResource<{
    prospects: HRRecruitingProspect[]
    total: number
    stageCounts: Record<string, number>
  }>(view === 'pipeline' ? `/api/hr/recruiting?${pipelineParams}` : null)

  // ── NY DOS Prospect Finder state ───────────────────────────────────────────
  const [dosQ, setDosQ] = useState('')
  const [dosCounty, setDosCounty] = useState('Queens')
  const [dosZip, setDosZip] = useState('')
  const [dosBrokerage, setDosBrokerage] = useState('')
  const [dosLicenseType, setDosLicenseType] = useState('')
  const [dosExpiringDays, setDosExpiringDays] = useState('90')
  const [dosNewOnly, setDosNewOnly] = useState(false)
  const [dosMovedOnly, setDosMovedOnly] = useState(false)
  const [dosPage, setDosPage] = useState(1)
  const debouncedDosQ = useHRSearch(dosQ)
  const debouncedDosZip = useHRSearch(dosZip)
  const debouncedDosBrokerage = useHRSearch(dosBrokerage)

  const dosParams = new URLSearchParams({
    limit: '25',
    offset: String((dosPage - 1) * 25),
  })
  if (debouncedDosQ) dosParams.set('q', debouncedDosQ)
  if (dosCounty) dosParams.set('county', dosCounty)
  if (debouncedDosZip) dosParams.set('zip', debouncedDosZip)
  if (debouncedDosBrokerage) dosParams.set('business_name', debouncedDosBrokerage)
  if (dosLicenseType) dosParams.set('license_type', dosLicenseType)
  if (dosExpiringDays) dosParams.set('expiring_days', dosExpiringDays)
  if (dosNewOnly) dosParams.set('new_only', '1')
  if (dosMovedOnly) dosParams.set('moved_only', '1')

  const dosRes = useHRResource<{
    prospects: Array<DosProspectRow & { alreadyOnRoster?: boolean }>
    total: number
    source: 'dos_mirror' | 'ny_open_data_live'
    lastSyncAt: string | null
  }>(view === 'dos' ? `/api/hr/dos/prospects?${dosParams}` : null)

  // ── Pending Invitations state ──────────────────────────────────────────────
  const invitationsRes = useHRResource<{ invitations: Invitation[] }>('/api/hr/invitations')
  const [showInviteForm, setShowInviteForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [inviteForm, setInviteForm] = useState({ name: '', email: '', role: 'salesperson' })
  const [invitePage, setInvitePage] = useState(1)

  const roles =
    user?.role === 'admin'
      ? ['salesperson', 'assistant', 'vendor', 'partner', 'broker', 'admin']
      : ['salesperson', 'assistant', 'vendor', 'partner']
  const invitations = invitationsRes.data?.invitations || []
  const currentInvitePage = Math.min(invitePage, Math.max(1, Math.ceil(invitations.length / 20)))
  const writable = scope ? scope.canWriteRecruiting : can('hr', 'write')
  const invitable = scope ? scope.canInvite : can('hr', 'write')

  async function sendInvite(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/hr/invitations', { method: 'POST', body: JSON.stringify(inviteForm) })
      invitationsRes.refresh()
      setShowInviteForm(false)
      setInviteForm({ name: '', email: '', role: 'salesperson' })
      onSummaryChange?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send invitation.')
    } finally {
      setBusy(false)
    }
  }

  async function revokeInvite(invitation: Invitation) {
    if (!(await confirmAction(`Revoke the invitation for ${invitation.email}?`))) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/invitations/${invitation.id}`, { method: 'DELETE' })
      invitationsRes.refresh()
      onSummaryChange?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke invitation.')
    } finally {
      setBusy(false)
    }
  }

  async function addManualProspect(event: React.FormEvent) {
    event.preventDefault()
    if (!newProspectForm.fullName.trim()) return
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/hr/recruiting', {
        method: 'POST',
        body: JSON.stringify(newProspectForm),
      })
      setShowAddProspect(false)
      setNewProspectForm({
        fullName: '',
        email: '',
        phone: '',
        source: 'nyceacademy',
        sourceDetail: '',
        licenseNumber: '',
        currentBrokerage: '',
        nextFollowUpAt: '',
        notes: '',
      })
      pipelineRes.refresh()
      onSummaryChange?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add prospect.')
    } finally {
      setBusy(false)
    }
  }

  async function addDosProspectToPipeline(row: DosProspectRow) {
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/hr/recruiting', {
        method: 'POST',
        body: JSON.stringify({
          fullName: row.licenseHolderName,
          source: 'ny_dos',
          licenseNumber: row.licenseNumber,
          licenseType: row.licenseType,
          currentBrokerage: row.businessName,
          businessCity: row.businessCity,
          businessZip: row.businessZip,
          county: row.county,
          licenseExpirationDate: row.expirationDate || null,
        }),
      })
      dosRes.refresh()
      onSummaryChange?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add NY DOS prospect.')
    } finally {
      setBusy(false)
    }
  }

  const stageCounts = pipelineRes.data?.stageCounts || {}
  const activePipelineCount = Object.entries(stageCounts)
    .filter(([k]) => k !== 'archived' && k !== 'joined')
    .reduce((sum, [, n]) => sum + n, 0)

  return (
    <section className="space-y-4">
      <div className="hr-toolbar">
        <div className="hr-segmented" role="group" aria-label="Recruiting views">
          <button
            type="button"
            aria-pressed={view === 'pipeline'}
            onClick={() => setView('pipeline')}
          >
            Recruiting Pipeline{pipelineRes.data ? ` (${activePipelineCount})` : ''}
          </button>
          <button type="button" aria-pressed={view === 'dos'} onClick={() => setView('dos')}>
            Find NY DOS Prospects
          </button>
          <button
            type="button"
            aria-pressed={view === 'invitations'}
            onClick={() => setView('invitations')}
          >
            Pending Invitations ({invitations.length})
          </button>
        </div>

        <div className="hr-heading-actions">
          {writable && view === 'pipeline' && (
            <button
              type="button"
              className="hr-primary-button"
              onClick={() => {
                setError('')
                setShowAddProspect(true)
              }}
            >
              <UserPlus size={15} aria-hidden="true" />
              Add prospect
            </button>
          )}
          {invitable && (
            <button
              type="button"
              className={view === 'invitations' ? 'hr-primary-button' : 'hr-text-button'}
              onClick={() => {
                setError('')
                setShowInviteForm(true)
              }}
            >
              Direct invite
            </button>
          )}
        </div>
      </div>

      {error && !showInviteForm && !showAddProspect && (
        <div role="alert" className="hr-notice">
          {error}
        </div>
      )}

      {/* ── VIEW 1: Recruiting Pipeline ──────────────────────────────────── */}
      {view === 'pipeline' && (
        <div className="hr-roster">
          <div className="hr-roster-toolbar">
            <label className="hr-search">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">Search recruiting pipeline</span>
              <input
                type="search"
                value={pipelineQuery}
                onChange={(e) => {
                  setPipelineQuery(e.target.value)
                  setPipelinePage(1)
                }}
                placeholder="Search prospect name, license, brokerage, email…"
              />
            </label>
            <button
              type="button"
              className={`hr-stage-pill ${followUpDue ? 'hr-pill-active' : ''}`}
              aria-pressed={followUpDue}
              onClick={() => {
                setParams(
                  (prev) => {
                    const next = new URLSearchParams(prev)
                    if (followUpDue) next.delete('follow_up_due')
                    else next.set('follow_up_due', '1')
                    return next
                  },
                  { replace: true }
                )
              }}
            >
              Follow-ups due
            </button>
          </div>

          <div className="px-4 pb-3 hr-stage-bar">
            <button
              type="button"
              className="hr-stage-pill"
              aria-pressed={!stageFilter}
              onClick={() => {
                setParams(
                  (prev) => {
                    const next = new URLSearchParams(prev)
                    next.delete('r_stage')
                    return next
                  },
                  { replace: true }
                )
                setPipelinePage(1)
              }}
            >
              All active ({activePipelineCount})
            </button>
            {RECRUITING_STAGES.filter((s) => s.id !== 'archived').map((stage) => (
              <button
                key={stage.id}
                type="button"
                className="hr-stage-pill"
                aria-pressed={stageFilter === stage.id}
                onClick={() => {
                  setParams(
                    (prev) => {
                      const next = new URLSearchParams(prev)
                      next.set('r_stage', stage.id)
                      return next
                    },
                    { replace: true }
                  )
                  setPipelinePage(1)
                }}
              >
                {stage.label} ({stageCounts[stage.id] || 0})
              </button>
            ))}
          </div>

          {pipelineRes.loading ? (
            <SkeletonTable rows={5} cols={5} />
          ) : (
            <>
              <div className="hr-list border-0 rounded-none">
                {(pipelineRes.data?.prospects || []).map((p) => (
                  <article key={p.id} className="hr-list-row">
                    <div>
                      <button
                        type="button"
                        className="hr-person-name"
                        onClick={() => setSelectedProspectId(p.id)}
                      >
                        {p.full_name}
                      </button>
                      <p className="hr-secondary">
                        {p.current_brokerage || 'No brokerage listed'}
                        {p.license_number ? ` · DOS #${p.license_number}` : ''}
                        {p.license_expiration_date
                          ? ` · Exp ${formatDate(p.license_expiration_date)}`
                          : ''}
                      </p>
                    </div>
                    <span className="hr-badge hr-neutral">
                      {RECRUITING_SOURCES.find((s) => s.id === p.source)?.label || p.source}
                    </span>
                    <span className="hr-badge hr-enabled capitalize">{p.stage}</span>
                    <span className="hr-secondary">
                      {p.next_follow_up_at
                        ? `Follow-up ${formatDate(p.next_follow_up_at)}`
                        : 'No follow-up'}
                    </span>
                    <button
                      type="button"
                      className="hr-profile-action"
                      onClick={() => setSelectedProspectId(p.id)}
                    >
                      Open
                    </button>
                  </article>
                ))}
                {!(pipelineRes.data?.prospects || []).length && (
                  <div className="hr-empty">
                    <h3>No recruiting prospects in this view</h3>
                    <p>
                      Use <strong>Find NY DOS Prospects</strong> to filter licensed agents by
                      county, ZIP, or CE renewal window, or add a prospect from NYCEAcademy.com.
                    </p>
                  </div>
                )}
              </div>
              {!!pipelineRes.data && pipelineRes.data.total > 25 && (
                <Pagination
                  page={pipelinePage}
                  totalPages={Math.max(1, Math.ceil(pipelineRes.data.total / 25))}
                  totalItems={pipelineRes.data.total}
                  pageSize={25}
                  onPageChange={setPipelinePage}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* ── VIEW 2: NY DOS Prospect Finder ───────────────────────────────── */}
      {view === 'dos' && (
        <div className="hr-roster">
          <div className="hr-prospect-filters">
            <label>
              Name / License / Brokerage
              <input
                type="search"
                value={dosQ}
                onChange={(e) => {
                  setDosQ(e.target.value)
                  setDosPage(1)
                }}
                placeholder="Search NY DOS…"
              />
            </label>
            <label>
              County
              <select
                value={dosCounty}
                onChange={(e) => {
                  setDosCounty(e.target.value)
                  setDosPage(1)
                }}
              >
                <option value="">All NY counties</option>
                {NY_COUNTIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              ZIP prefix
              <input
                value={dosZip}
                onChange={(e) => {
                  setDosZip(e.target.value)
                  setDosPage(1)
                }}
                placeholder="e.g. 11379"
              />
            </label>
            <label>
              Current brokerage
              <input
                value={dosBrokerage}
                onChange={(e) => {
                  setDosBrokerage(e.target.value)
                  setDosPage(1)
                }}
                placeholder="Filter company…"
              />
            </label>
            <label>
              License type
              <select
                value={dosLicenseType}
                onChange={(e) => {
                  setDosLicenseType(e.target.value)
                  setDosPage(1)
                }}
              >
                <option value="">All agent types</option>
                <option value="REAL ESTATE SALESPERSON">Salesperson</option>
                <option value="ASSOCIATE BROKER">Associate Broker</option>
                <option value="INDIVIDUAL BROKER">Individual Broker</option>
              </select>
            </label>
            <label>
              Expiring window (CE hook)
              <select
                value={dosExpiringDays}
                onChange={(e) => {
                  setDosExpiringDays(e.target.value)
                  setDosPage(1)
                }}
              >
                <option value="">Any expiration</option>
                <option value="30">Next 30 days</option>
                <option value="60">Next 60 days</option>
                <option value="90">Next 90 days (NYCEAcademy CE)</option>
                <option value="180">Next 180 days</option>
              </select>
            </label>
          </div>

          <div className="hr-prospect-checks">
            {dosRes.data?.source === 'dos_mirror' && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={dosNewOnly}
                    onChange={(e) => {
                      setDosNewOnly(e.target.checked)
                      setDosPage(1)
                    }}
                  />
                  Newly licensed (30d)
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={dosMovedOnly}
                    onChange={(e) => {
                      setDosMovedOnly(e.target.checked)
                      setDosPage(1)
                    }}
                  />
                  Recent brokerage switch (60d)
                </label>
              </>
            )}
            <span className="hr-secondary ml-auto">
              Source:{' '}
              <strong>
                {dosRes.data?.source === 'dos_mirror'
                  ? `Local NY DOS Mirror${dosRes.data.lastSyncAt ? ` (synced ${formatDate(dosRes.data.lastSyncAt)})` : ''}`
                  : 'Live NY Open Data (yg7h-zjbf)'}
              </strong>
            </span>
          </div>

          {dosRes.error && (
            <div className="hr-notice m-4" role="alert">
              {dosRes.error}
              <button className="hr-text-button" onClick={dosRes.refresh}>
                Retry
              </button>
            </div>
          )}

          {dosRes.loading ? (
            <SkeletonTable rows={6} cols={5} />
          ) : (
            <>
              <div className="hr-list border-0 rounded-none">
                {(dosRes.data?.prospects || []).map((row) => (
                  <article key={row.licenseNumber} className="hr-list-row">
                    <div>
                      <strong>{row.licenseHolderName}</strong>
                      <p className="hr-secondary">
                        {row.businessName || 'No brokerage'} ·{' '}
                        {[row.businessCity, row.county, row.businessZip].filter(Boolean).join(', ')}
                      </p>
                      <p className="hr-secondary">
                        DOS #{row.licenseNumber} · {row.licenseType}
                        {row.prevBusinessName ? ` · Moved from ${row.prevBusinessName}` : ''}
                      </p>
                    </div>
                    <span className="hr-badge hr-pending">
                      {row.expirationDate ? `Exp ${formatDate(row.expirationDate)}` : 'No exp'}
                    </span>
                    {row.alreadyOnRoster ? (
                      <span className="hr-badge hr-enabled">On roster</span>
                    ) : row.inPipeline ? (
                      <button
                        type="button"
                        className="hr-text-button"
                        onClick={() => row.prospectId && setSelectedProspectId(row.prospectId)}
                      >
                        In pipeline ({row.prospectStage})
                      </button>
                    ) : (
                      writable && (
                        <button
                          type="button"
                          className="hr-primary-button"
                          disabled={busy}
                          onClick={() => addDosProspectToPipeline(row)}
                        >
                          + Pipeline
                        </button>
                      )
                    )}
                  </article>
                ))}
                {!(dosRes.data?.prospects || []).length && !dosRes.error && (
                  <div className="hr-empty">No NY DOS licenses match those filters.</div>
                )}
              </div>
              {!!dosRes.data && dosRes.data.total > 25 && (
                <Pagination
                  page={dosPage}
                  totalPages={Math.max(1, Math.ceil(dosRes.data.total / 25))}
                  totalItems={dosRes.data.total}
                  pageSize={25}
                  onPageChange={setDosPage}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* ── VIEW 3: Pending Invitations ──────────────────────────────────── */}
      {view === 'invitations' && (
        <>
          {invitationsRes.error && (
            <div role="alert" className="hr-notice">
              {invitationsRes.error}
              <button onClick={invitationsRes.refresh} className="hr-text-button">
                Retry
              </button>
            </div>
          )}
          {invitationsRes.loading ? (
            <SkeletonTable />
          ) : (
            <div className="hr-list">
              {invitations
                .slice((currentInvitePage - 1) * 20, currentInvitePage * 20)
                .map((invitation) => (
                  <article className="hr-list-row" key={invitation.id}>
                    <div>
                      <strong>{invitation.name || invitation.email}</strong>
                      <p className="hr-secondary">
                        {invitation.name ? invitation.email : invitation.role}
                        {invitation.prospect_id ? ' · Converted from Recruiting' : ''}
                      </p>
                    </div>
                    <span className="hr-secondary capitalize">{invitation.role}</span>
                    <span className="hr-secondary">
                      Expires {formatDate(invitation.expires_at)}
                    </span>
                    {invitable && (
                      <button
                        className="hr-text-button"
                        disabled={busy}
                        aria-label={`Revoke invitation for ${invitation.email}`}
                        onClick={() => revokeInvite(invitation)}
                      >
                        Revoke
                      </button>
                    )}
                  </article>
                ))}
              {!invitations.length && !invitationsRes.error && (
                <div className="hr-empty">No pending invitations.</div>
              )}
              <Pagination
                page={currentInvitePage}
                totalPages={Math.ceil(invitations.length / 20)}
                totalItems={invitations.length}
                pageSize={20}
                onPageChange={setInvitePage}
              />
            </div>
          )}
        </>
      )}

      {/* Direct Invite Dialog */}
      {showInviteForm && (
        <HRDialog title="Invite person" onClose={() => setShowInviteForm(false)} busy={busy}>
          <form className="hr-form" onSubmit={sendInvite}>
            {error && (
              <p role="alert" className="hr-notice">
                {error}
              </p>
            )}
            <label>
              Name
              <input
                value={inviteForm.name}
                onChange={(event) => setInviteForm({ ...inviteForm, name: event.target.value })}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                required
                value={inviteForm.email}
                onChange={(event) => setInviteForm({ ...inviteForm, email: event.target.value })}
              />
            </label>
            <label>
              Role
              <select
                value={inviteForm.role}
                onChange={(event) => setInviteForm({ ...inviteForm, role: event.target.value })}
              >
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>
            <footer>
              <button
                type="button"
                className="hr-text-button"
                onClick={() => setShowInviteForm(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button className="hr-primary-button" disabled={busy}>
                {busy ? 'Sending…' : 'Send invitation'}
              </button>
            </footer>
          </form>
        </HRDialog>
      )}

      {/* Manual Add Prospect Dialog */}
      {showAddProspect && (
        <HRDialog title="Add recruiting prospect" onClose={() => setShowAddProspect(false)} busy={busy}>
          <form className="hr-form" onSubmit={addManualProspect}>
            {error && (
              <p role="alert" className="hr-notice">
                {error}
              </p>
            )}
            <div className="hr-profile-fields">
              <label>
                Full name
                <input
                  required
                  value={newProspectForm.fullName}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, fullName: e.target.value })
                  }
                />
              </label>
              <label>
                Source
                <select
                  value={newProspectForm.source}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, source: e.target.value })
                  }
                >
                  {RECRUITING_SOURCES.map((s) => (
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
                  value={newProspectForm.email}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, email: e.target.value })
                  }
                />
              </label>
              <label>
                Phone
                <input
                  value={newProspectForm.phone}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, phone: e.target.value })
                  }
                />
              </label>
              <label>
                NY DOS License # (optional)
                <input
                  value={newProspectForm.licenseNumber}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, licenseNumber: e.target.value })
                  }
                />
              </label>
              <label>
                Current Brokerage
                <input
                  value={newProspectForm.currentBrokerage}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, currentBrokerage: e.target.value })
                  }
                />
              </label>
              <label>
                Next follow-up
                <input
                  type="date"
                  value={newProspectForm.nextFollowUpAt}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, nextFollowUpAt: e.target.value })
                  }
                />
              </label>
              <label>
                Source detail
                <input
                  value={newProspectForm.sourceDetail}
                  onChange={(e) =>
                    setNewProspectForm({ ...newProspectForm, sourceDetail: e.target.value })
                  }
                  placeholder="NYCEAcademy cohort / referrer"
                />
              </label>
            </div>
            <label>
              Notes
              <textarea
                rows={2}
                value={newProspectForm.notes}
                onChange={(e) => setNewProspectForm({ ...newProspectForm, notes: e.target.value })}
              />
            </label>
            <footer>
              <button
                type="button"
                className="hr-text-button"
                onClick={() => setShowAddProspect(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button className="hr-primary-button" disabled={busy}>
                {busy ? 'Saving…' : 'Add to pipeline'}
              </button>
            </footer>
          </form>
        </HRDialog>
      )}

      {selectedProspectId && (
        <HRProspectDrawer
          prospectId={selectedProspectId}
          canWrite={writable}
          canInvite={invitable}
          onClose={() => setSelectedProspectId(null)}
          onChanged={() => {
            pipelineRes.refresh()
            invitationsRes.refresh()
            onSummaryChange?.()
          }}
        />
      )}
    </section>
  )
}
