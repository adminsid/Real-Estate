import './hr.css'
import { lazy, Suspense, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { Layout } from '@/components/layout/Layout'
import { HRTabs } from './HRTabs'
import { HRRoster } from './HRRoster'
import { HRInvitations } from './HRInvitations'
import { HRCreateUser } from './HRCreateUser'
import { TenantUserDrawer } from './TenantUserDrawer'
import { useHRResource } from './hr-resource'
const Organizations = lazy(() =>
  import('./TenantOrganizations').then((module) => ({ default: module.TenantOrganizations }))
)
const Audit = lazy(() => import('./TenantSystem').then((module) => ({ default: module.AuditTab })))
const System = lazy(() =>
  import('./TenantSystem').then((module) => ({ default: module.SystemTab }))
)
type Area = 'access' | 'organizations' | 'audit' | 'system'
export function UserManagementPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const requested = params.get('area') || params.get('tab')
  const area: Area =
    requested === 'organizations' || requested === 'audit' || requested === 'system'
      ? requested
      : 'access'
  const invitations = params.get('view') === 'invitations' || requested === 'invitations'
  const [create, setCreate] = useState(false)
  const resource = useHRResource<never>(null)
  const person = params.get('person')
  const set = (key: string, value: string) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        value ? next.set(key, value) : next.delete(key)
        if (key === 'area') {
          next.delete('person')
          next.delete('tab')
        }
        return next
      },
      { replace: true }
    )
  if (!user || user.role !== 'admin')
    return (
      <Layout title="Tenant Management">
        <p className="p-6">Only administrators can access Tenant Management.</p>
      </Layout>
    )
  return (
    <Layout title="Tenant Management">
      <div className="hr-page space-y-5">
        <div className="hr-page-heading">
          <div>
            <h2>Tenant Management</h2>
            <p>Workspace access and administration.</p>
          </div>
          {area === 'access' && !invitations && (
            <button className="hr-primary-button" onClick={() => setCreate(true)}>
              Add user
            </button>
          )}
        </div>
        <HRTabs
          options={[
            ['access', 'Access'],
            ['organizations', 'Organizations'],
            ['audit', 'Audit'],
            ['system', 'System'],
          ]}
          value={area}
          onChange={(value) => set('area', value)}
          label="Tenant administration"
          panelId="tenant-section-panel"
        />
        <div
          role="tabpanel"
          id="tenant-section-panel"
          aria-labelledby={`tenant-section-panel-${area}`}
        >
          {area === 'access' && (
            <>
              <div className="hr-toolbar">
                <label className="hr-select-label">
                  View
                  <select
                    value={invitations ? 'invitations' : 'users'}
                    onChange={(event) => {
                      set('view', event.target.value)
                      if (requested === 'invitations') set('tab', '')
                    }}
                  >
                    <option value="users">Workspace users</option>
                    <option value="invitations">Invitations</option>
                  </select>
                </label>
              </div>
              {invitations ? (
                <HRInvitations />
              ) : (
                <HRRoster mode="access" onSelect={(person) => set('person', person.id)} />
              )}
            </>
          )}
          <Suspense
            fallback={
              <p className="hr-secondary" role="status">
                Loading view…
              </p>
            }
          >
            {area === 'organizations' && <Organizations />}
            {area === 'audit' && <Audit />}
            {area === 'system' && <System />}
          </Suspense>
        </div>
        {person && <TenantUserDrawer key={person} id={person} onClose={() => set('person', '')} />}
        {create && (
          <HRCreateUser tenant onClose={() => setCreate(false)} onCreated={resource.refresh} />
        )}
      </div>
    </Layout>
  )
}
