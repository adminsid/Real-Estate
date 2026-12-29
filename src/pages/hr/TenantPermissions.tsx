import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/utils/api'
import { confirmAction } from '@/lib/feedback'
import { useHRResource } from './hr-resource'
import type { HRUser } from './hr-types'
const modules = [
  'crm',
  'listings',
  'transactions',
  'network',
  'learning',
  'marketing',
  'storage',
  'reports',
  'hr',
  'hr.recruiting',
  'hr.compliance',
  'executive',
  'settings.tenant',
  'settings.user',
]
const actions = ['read', 'write', 'delete', 'export']
interface Override {
  module: string
  action: string
  granted: number
}
interface Permissions {
  effective: Record<string, boolean>
  overrides: Override[]
}
export function TenantPermissions({
  person,
  onDirty,
  onBusy,
}: {
  person: HRUser
  onDirty: (value: boolean) => void
  onBusy: (value: boolean) => void
}) {
  const [saved, setSaved] = useState('')
  const resource = useHRResource<Permissions>(`/api/hr/users/${person.id}/permissions`)
  if (!resource.data)
    return resource.error ? (
      <div className="hr-notice" role="alert">
        {resource.error}
        <button className="hr-text-button" onClick={resource.refresh}>
          Retry
        </button>
      </div>
    ) : (
      <p role="status">Loading permissions…</p>
    )
  return (
    <>
      {resource.error && (
        <div className="hr-notice" role="alert">
          {resource.error}
          <button className="hr-text-button" onClick={resource.refresh}>
            Retry
          </button>
        </div>
      )}
      {saved && (
        <p className="hr-secondary mb-4" role="status">
          {saved}
        </p>
      )}
      <PermissionEditor
        key={person.id}
        person={person}
        data={resource.data}
        refresh={resource.refresh}
        onDirty={onDirty}
        onBusy={onBusy}
        onSaved={() => setSaved('Permissions saved.')}
      />
    </>
  )
}
function PermissionEditor({
  person,
  data,
  refresh,
  onDirty,
  onBusy,
  onSaved,
}: {
  person: HRUser
  data: Permissions
  refresh: () => void
  onDirty: (value: boolean) => void
  onBusy: (value: boolean) => void
  onSaved: () => void
}) {
  const [baseline, setBaseline] = useState(data.overrides)
  const [baselineRole, setBaselineRole] = useState(person.role)
  const [conflict, setConflict] = useState(false)
  const received = useRef(JSON.stringify([person.role, data]))
  const [role, setRole] = useState(person.role)
  const [overrides, setOverrides] = useState(data.overrides)
  const [module, setModule] = useState('crm')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const dirty = JSON.stringify(overrides) !== JSON.stringify(baseline)
  useEffect(() => {
    const incoming = JSON.stringify([person.role, data])
    if (received.current === incoming) return
    received.current = incoming
    if (dirty || role !== baselineRole) {
      setConflict(true)
      return
    }
    setBaseline(data.overrides)
    setOverrides(data.overrides)
    setRole(person.role)
    setBaselineRole(person.role)
  }, [data, person.role, dirty, role, baselineRole])
  function reload() {
    setOverrides(data.overrides)
    setBaseline(data.overrides)
    setRole(person.role)
    setBaselineRole(person.role)
    setConflict(false)
  }
  useEffect(() => {
    onDirty(dirty || role !== baselineRole)
    return () => onDirty(false)
  }, [dirty, role, baselineRole, onDirty])
  useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])
  function update(action: string, value: string) {
    setOverrides((previous) => [
      ...previous.filter((row) => row.module !== module || row.action !== action),
      ...(value === 'default' ? [] : [{ module, action, granted: value === 'allow' ? 1 : 0 }]),
    ])
  }
  async function saveRole() {
    if (
      !(await confirmAction({
        title: `Change ${person.name}'s role?`,
        message: `Change ${person.name}'s role to ${role}? This changes their default access.`,
        confirmLabel: 'Change Role',
      }))
    )
      return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/hr/users/${person.id}`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      })
      setBaselineRole(role)
      refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save role.')
    } finally {
      setBusy(false)
    }
  }
  async function save(values: Override[]) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiFetch(`/api/hr/users/${person.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: values }),
      })
      setOverrides(values)
      setBaseline(values)
      setMessage('Permissions saved.')
      onSaved()
      refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save permissions.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="hr-form">
      {conflict && (
        <div className="hr-notice" role="alert">
          These permissions changed while you were editing. Your draft is preserved.
          <button className="hr-text-button" onClick={reload}>
            Discard draft and load latest
          </button>
        </div>
      )}
      {(error || message) && (
        <p role={error ? 'alert' : 'status'} className={error ? 'hr-notice' : 'hr-secondary'}>
          {error || message}
        </p>
      )}
      <label>
        Workspace role
        <select
          value={role}
          onChange={(event) => setRole(event.target.value)}
          disabled={busy || dirty}
        >
          {['salesperson', 'assistant', 'vendor', 'partner', 'broker', 'admin'].map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      {role !== person.role && (
        <button className="hr-primary-button" disabled={busy || conflict} onClick={saveRole}>
          Save role
        </button>
      )}
      <p className="hr-secondary">
        Role defaults provide the starting permissions. Record visibility follows the role and each
        area's access rules.
      </p>
      <dl className="hr-facts">
        <div>
          <dt>Current role</dt>
          <dd className="capitalize">{person.role}</dd>
        </div>
        <div>
          <dt>Permission exceptions</dt>
          <dd>{overrides.length}</dd>
        </div>
      </dl>
      {person.role === 'admin' ? (
        <p className="hr-secondary">
          Administrators have full access. Change the role to restrict access.
        </p>
      ) : (
        <details className="hr-legacy">
          <summary>Edit permission exceptions</summary>
          <label>
            Area
            <select value={module} onChange={(event) => setModule(event.target.value)}>
              {modules.map((module) => (
                <option key={module} value={module}>
                  {module
                    .replace('settings.tenant', 'Workspace settings')
                    .replace('settings.user', 'Personal settings')
                    .toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <div className="hr-permission-list">
            {actions.map((action) => {
              const override = overrides.find(
                (row) => row.module === module && row.action === action
              )
              return (
                <label key={action}>
                  <span className="capitalize">
                    {action}
                    <small>
                      {data.effective[`${module}:${action}`]
                        ? 'Currently allowed'
                        : 'Currently denied'}
                    </small>
                  </span>
                  <select
                    disabled={busy || role !== person.role}
                    aria-label={`${module} ${action} permission`}
                    value={override ? (override.granted ? 'allow' : 'deny') : 'default'}
                    onChange={(event) => update(action, event.target.value)}
                  >
                    <option value="default">Role default</option>
                    <option value="allow">Allow</option>
                    <option value="deny">Deny</option>
                  </select>
                </label>
              )
            })}
          </div>
          <footer>
            <button
              className="hr-text-button"
              disabled={busy || conflict || role !== person.role || !overrides.length}
              onClick={() => {
                void confirmAction({
                  title: 'Restore role defaults?',
                  message: 'Remove all permission exceptions and restore role defaults?',
                  confirmLabel: 'Restore Defaults',
                  tone: 'danger',
                }).then((ok) => {
                  if (ok) void save([])
                })
              }}
            >
              Restore role defaults
            </button>
            <button
              className="hr-primary-button"
              disabled={busy || conflict || role !== person.role || !dirty}
              onClick={() => save(overrides)}
            >
              {busy ? 'Saving…' : 'Save permissions'}
            </button>
          </footer>
        </details>
      )}
      {dirty && (
        <p className="hr-secondary" role="status">
          Unsaved permission changes.
        </p>
      )}
    </div>
  )
}
