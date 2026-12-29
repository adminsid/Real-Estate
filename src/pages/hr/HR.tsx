import './hr.css'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { Layout } from '@/components/layout/Layout'
import { apiFetch } from '@/utils/api'
import type { HRScope, HRSummary } from '@/domain/hr-org'
import { HRTabs } from './HRTabs'
import { HRRoster } from './HRRoster'
import { HRMemberDrawer } from './HRMemberDrawer'
import { HRInvitations } from './HRInvitations'
import { HRCreateUser } from './HRCreateUser'
import { HRRosterSync } from './HRRosterSync'
import { HROrgManagerDialog } from './HROrgManagerDialog'
import { useHRResource } from './hr-resource'
import type { HRUser } from './hr-types'

const Compensation = lazy(() =>
  import('./HRCompensation').then((module) => ({ default: module.HRCompensation }))
)

type Area = 'people' | 'workflows' | 'invitations' | 'compensation'

export function HRPage() {
  const { user, can, branding } = useAuth()
  const [params, setParams] = useSearchParams()
  const requested = params.get('area') || params.get('tab')
  const requestedArea: Area =
    requested === 'workflows' || requested === 'onboarding'
      ? 'workflows'
      : requested === 'invitations' || requested === 'recruiting'
        ? 'invitations'
        : requested === 'compensation' || requested === 'commission'
          ? 'compensation'
          : 'people'
  const [selected, setSelected] = useState<HRUser | null>(null)
  const [create, setCreate] = useState(false)
  const [showSync, setShowSync] = useState(false)
  const [showOrg, setShowOrg] = useState(false)
  const [lastRosterSync, setLastRosterSync] = useState<string>()

  const hasFullFallback = Boolean(
    user && ['admin', 'broker'].includes(user.role) && can('hr', 'read')
  )
  const hasPotentialAccess = Boolean(
    user &&
      (hasFullFallback ||
        can('hr.recruiting', 'read') ||
        can('hr.compliance', 'read') ||
        user.hrDelegated)
  )

  const scopeRes = useHRResource<{ scope: HRScope }>(hasPotentialAccess ? '/api/hr/scope' : null)
  const scope: HRScope | null =
    scopeRes.data?.scope ||
    (hasFullFallback
      ? {
          kind: 'full',
          label: user?.role === 'admin' ? 'Brokerage Admin' : 'Broker of Record',
          canReadPeople: true,
          canWriteProfile: can('hr', 'write'),
          canWriteCompliance: can('hr', 'write'),
          canWriteCoaching: can('hr', 'write'),
          canManageOrg: can('hr', 'write'),
          canReadWorkflows: true,
          canWriteWorkflows: can('hr', 'write'),
          canReadRecruiting: true,
          canWriteRecruiting: can('hr', 'write'),
          canInvite: can('hr', 'write'),
          canReadCompensation: true,
          canBulkEdit: can('hr', 'write'),
          canSyncRoster: can('hr', 'write'),
          managedOfficeIds: [],
          managedTeamIds: [],
        }
      : null)

  const summaryRes = useHRResource<{ summary: HRSummary }>(
    scope && scope.kind !== 'none' ? '/api/hr/summary' : null
  )
  const linked = useHRResource<{ user: HRUser }>(
    scope && scope.kind !== 'none' && params.get('person')
      ? `/api/hr/users/${encodeURIComponent(params.get('person')!)}?compact=1`
      : null
  )
  const { refresh } = useHRResource<never>(null)
  const summary = summaryRes.data?.summary

  const change = (value: Area, personId?: string) => {
    setSelected(null)
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('area', value)
        next.delete('tab')
        next.delete('person')
        next.delete('page')
        if (value !== 'people' && value !== 'workflows') next.delete('exception')
        if (personId) next.set('agent', personId)
        return next
      },
      { replace: true }
    )
  }

  const toggleException = (exceptionKey: string, targetArea: Area = 'people') => {
    setSelected(null)
    const current = params.get('exception')
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('area', targetArea)
        next.delete('tab')
        next.delete('person')
        next.delete('page')
        if (current === exceptionKey) {
          next.delete('exception')
        } else {
          next.set('exception', exceptionKey)
        }
        return next
      },
      { replace: true }
    )
  }

  const jumpToRecruitingFollowUps = () => {
    setSelected(null)
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('area', 'invitations')
        next.set('view', 'pipeline')
        next.set('follow_up_due', '1')
        next.delete('exception')
        next.delete('page')
        return next
      },
      { replace: true }
    )
  }

  if (!user || !hasPotentialAccess || scope?.kind === 'none')
    return (
      <Layout title="Team & HR">
        <p className="p-6">You don't have access to Team &amp; HR.</p>
      </Layout>
    )

  if (!scope)
    return (
      <Layout title="Team & HR">
        <p className="p-6 hr-secondary" role="status">
          Loading HR permissions…
        </p>
      </Layout>
    )

  const tabOptions: Array<[Area, string]> = []
  if (scope.canReadPeople) tabOptions.push(['people', 'People'])
  if (scope.canReadWorkflows) tabOptions.push(['workflows', 'Workflows'])
  if (scope.canReadRecruiting) tabOptions.push(['invitations', 'Recruiting & Invitations'])
  if (scope.canReadCompensation) tabOptions.push(['compensation', 'Compensation'])

  const area: Area = tabOptions.some(([id]) => id === requestedArea)
    ? requestedArea
    : (tabOptions[0]?.[0] ?? 'people')

  const activeException = params.get('exception') || ''

  return (
    <Layout title="Team & HR">
      <div className="hr-page space-y-5">
        <div className="hr-page-heading">
          <div>
            <div className="hr-heading-title-row">
              <h2>Team &amp; HR</h2>
              {scope.kind !== 'full' && (
                <span className="hr-badge hr-pill-info">{scope.label}</span>
              )}
            </div>
            <p>
              {scope.kind === 'full'
                ? 'Offices, teams, NY DOS compliance, coaching, and recruiting across your brokerage.'
                : `Scoped workspace view — ${scope.label}.`}
            </p>
          </div>
          <div className="hr-heading-actions">
            {(scope.canManageOrg || scope.kind === 'branch_manager') && (
              <button className="hr-text-button" onClick={() => setShowOrg(true)}>
                Offices &amp; teams
                {summary ? ` (${summary.officesCount}/${summary.teamsCount})` : ''}
              </button>
            )}
            {scope.canSyncRoster && (
              <button className="hr-text-button" onClick={() => setShowSync(true)}>
                Sync DOS roster
              </button>
            )}
            {area !== 'invitations' && scope.kind === 'full' && scope.canWriteProfile && (
              <button className="hr-primary-button" onClick={() => setCreate(true)}>
                Add team member
              </button>
            )}
          </div>
        </div>

        {/* Exception-first strip for managing 1,000s of agents */}
        {summary && (
          <div className="hr-exception-strip" role="region" aria-label="HR exception alerts">
            <button
              type="button"
              className={`hr-exception-pill ${summary.expiringSoon > 0 ? 'hr-pill-warning' : ''} ${activeException === 'expiring_soon' ? 'hr-pill-active' : ''}`}
              onClick={() => toggleException('expiring_soon', 'people')}
            >
              <strong>{summary.expiringSoon}</strong> Expiring ≤60d
            </button>
            <button
              type="button"
              className={`hr-exception-pill ${summary.expired > 0 ? 'hr-pill-danger' : ''} ${activeException === 'expired' ? 'hr-pill-active' : ''}`}
              onClick={() => toggleException('expired', 'people')}
            >
              <strong>{summary.expired}</strong> Expired licenses
            </button>
            <button
              type="button"
              className={`hr-exception-pill ${summary.dosDrift > 0 ? 'hr-pill-danger' : ''} ${activeException === 'dos_drift' ? 'hr-pill-active' : ''}`}
              onClick={() => toggleException('dos_drift', 'people')}
            >
              <strong>{summary.dosDrift}</strong> DOS drift
            </button>
            <button
              type="button"
              className={`hr-exception-pill ${summary.missingSop > 0 ? 'hr-pill-warning' : ''} ${activeException === 'missing_sop' ? 'hr-pill-active' : ''}`}
              onClick={() => toggleException('missing_sop', 'people')}
            >
              <strong>{summary.missingSop}</strong> Missing SOP v{summary.currentSopRevision}
            </button>
            <button
              type="button"
              className={`hr-exception-pill ${summary.stuckOnboarding > 0 ? 'hr-pill-warning' : ''} ${activeException === 'stuck_onboarding' ? 'hr-pill-active' : ''}`}
              onClick={() => toggleException('stuck_onboarding', 'workflows')}
            >
              <strong>{summary.stuckOnboarding}</strong> Stuck onboarding
            </button>
            <button
              type="button"
              className={`hr-exception-pill hr-pill-info ${activeException === 'training_incomplete' ? 'hr-pill-active' : ''}`}
              onClick={() => toggleException('training_incomplete', 'people')}
            >
              <strong>{summary.trainingPct}%</strong> Training YTD ({summary.trainingCompleted}/
              {summary.trainingEligible})
            </button>
            {scope.canReadRecruiting && (
              <button
                type="button"
                className={`hr-exception-pill ${summary.recruitingFollowUpsDue > 0 ? 'hr-pill-info' : ''}`}
                onClick={jumpToRecruitingFollowUps}
              >
                <strong>{summary.activeProspects}</strong> Recruiting
                {summary.recruitingFollowUpsDue > 0
                  ? ` (${summary.recruitingFollowUpsDue} due)`
                  : ''}
              </button>
            )}
          </div>
        )}

        <HRTabs
          options={tabOptions}
          value={area}
          onChange={change}
          label="HR sections"
          panelId="hr-section-panel"
        />
        {linked.error && (
          <p className="hr-notice" role="alert">
            {linked.error}
          </p>
        )}
        <div id="hr-section-panel" role="tabpanel" aria-labelledby={`hr-section-panel-${area}`}>
          {(area === 'people' || area === 'workflows') && (
            <HRRoster
              mode={area === 'workflows' ? 'workflow' : 'people'}
              scope={scope}
              onSelect={setSelected}
              onBulkUpdated={() => {
                refresh()
                summaryRes.refresh()
              }}
            />
          )}
          {area === 'invitations' && scope.canReadRecruiting && (
            <HRInvitations scope={scope} onSummaryChange={summaryRes.refresh} />
          )}
          {area === 'compensation' && scope.canReadCompensation && (
            <CompensationDirectory agentId={params.get('agent') || ''} />
          )}
        </div>
        {(selected || linked.data?.user) && (
          <HRMemberDrawer
            key={(selected || linked.data!.user).id}
            person={selected || linked.data!.user}
            scope={scope}
            onClose={() => {
              setSelected(null)
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous)
                  next.delete('person')
                  return next
                },
                { replace: true }
              )
            }}
            initialTab={area === 'workflows' ? 'workflow' : 'overview'}
            initialWorkflow={
              params.get('workflow') === 'offboarding' ? 'offboarding' : 'onboarding'
            }
            onCompensation={(id) => change('compensation', id)}
            onProfileChanged={() => {
              refresh()
              summaryRes.refresh()
            }}
          />
        )}
        {create && scope.kind === 'full' && (
          <HRCreateUser
            onClose={() => setCreate(false)}
            onCreated={() => {
              refresh()
              summaryRes.refresh()
            }}
          />
        )}
        {showOrg && (
          <HROrgManagerDialog
            canWrite={scope.canManageOrg}
            onClose={() => setShowOrg(false)}
            onChanged={() => {
              refresh()
              summaryRes.refresh()
            }}
          />
        )}
        {showSync && scope.canSyncRoster && (
          <HRRosterSync
            companyLicense={branding.companyLicenseNumber}
            lastSyncedAt={lastRosterSync || branding.companyLicenseSyncedAt}
            canSync={scope.canSyncRoster}
            onClose={() => setShowSync(false)}
            onSynced={(result) => {
              refresh()
              summaryRes.refresh()
              setLastRosterSync(result.syncedAt)
            }}
            onOpenPerson={(id) => {
              setShowSync(false)
              setSelected(null)
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous)
                  next.set('area', 'people')
                  next.set('person', id)
                  next.delete('tab')
                  return next
                },
                { replace: true }
              )
            }}
          />
        )}
      </div>
    </Layout>
  )
}

function CompensationDirectory({ agentId }: { agentId: string }) {
  const { user } = useAuth()
  const [users, setUsers] = useState<HRUser[] | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setUsers(null)
    setError('')
    void (async () => {
      const all: HRUser[] = []
      let page = 1,
        total = Infinity
      while (all.length < total) {
        const data = await apiFetch<{ users: HRUser[]; total: number }>(
          `/api/hr/users?team=1&limit=100&page=${page++}&sort=name`,
          { signal: controller.signal }
        )
        all.push(...data.users)
        total = data.total
        if (!data.users.length) break
      }
      if (!controller.signal.aborted) setUsers(all)
    })().catch((err) => {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : 'Unable to load people.')
    })
    return () => controller.abort()
  }, [user?.tenantId, user?.id, revision])
  if (error)
    return (
      <div className="hr-notice" role="alert">
        {error}
        <button className="hr-text-button" onClick={() => setRevision((value) => value + 1)}>
          Retry
        </button>
      </div>
    )
  return users ? (
    <Suspense fallback={<p role="status">Loading compensation tools…</p>}>
      <Compensation users={users} initialAgent={agentId} />
    </Suspense>
  ) : (
    <p role="status" className="hr-secondary">
      Loading compensation directory…
    </p>
  )
}
