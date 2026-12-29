import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { confirmAction } from '@/lib/feedback'
import { HRDialog } from './HRDialog'
import { HRTabs } from './HRTabs'
import { useHRResource } from './hr-resource'
import { TenantPermissions } from './TenantPermissions'
import type { HRUser } from './hr-types'
export function TenantUserDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { formatDateTime, formatDate } = useWorkspaceDateTime()
  const { user } = useAuth()
  const resource = useHRResource<{ user: HRUser }>(
    `/api/hr/users/${encodeURIComponent(id)}?compact=1`
  )
  const [tab, setTab] = useState<'overview' | 'permissions' | 'account'>('overview')
  const [busy, setBusy] = useState(false)
  const [permissionBusy, setPermissionBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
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
    if (busy || permissionBusy) return
    if (!dirty) {
      onClose()
      return
    }
    void confirmAction({
      title: 'Discard changes?',
      message: 'Discard unsaved permission changes?',
      confirmLabel: 'Discard',
      tone: 'danger',
    }).then((ok) => {
      if (ok) onClose()
    })
  }
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const person = resource.data?.user
  const self = id === user?.id
  const unclaimed = person?.email.startsWith('unclaimed_')
  async function run(action: string) {
    if (!person || busy) return
    let body: unknown
    if (action === 'set-password') {
      if (password.length < 8 || password !== confirmation) {
        setError('Enter matching passwords with at least 8 characters.')
        return
      }
      body = { password }
    }
    if (action === 'impersonate') {
      const reason = prompt(`Reason for viewing the workspace as ${person.name}:`)
      if (reason === null) return
      body = { reason }
    } else if (
      !(await confirmAction(
        `${action === 'delete' ? 'Permanently delete' : action === 'deactivate' ? 'Disable access for' : action === 'reactivate' ? 'Enable access for' : action === 'send-welcome' ? 'Send welcome credentials to' : action === 'reset-password' ? 'Send a password reset email to' : 'Set a new password for'} ${person.name}?`
      ))
    )
      return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await apiFetch(
        action === 'impersonate'
          ? `/api/hr/impersonate/${id}`
          : `/api/hr/users/${id}${action === 'delete' ? '' : `/${action}`}`,
        {
          method: action === 'delete' ? 'DELETE' : 'POST',
          body: body ? JSON.stringify(body) : undefined,
        }
      )
      if (action === 'impersonate') {
        window.location.href = '/'
        return
      }
      resource.refresh()
      setMessage(
        action === 'send-welcome' || action === 'reset-password'
          ? 'Email sent.'
          : 'Account updated.'
      )
      setPassword('')
      setConfirmation('')
      if (action === 'delete') onClose()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to update account.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <HRDialog
      title={person?.name || 'Manage user'}
      onClose={close}
      busy={busy || permissionBusy}
      drawer
    >
      <HRTabs
        options={[
          ['overview', 'Overview'],
          ['permissions', 'Permissions'],
          ['account', 'Account'],
        ]}
        value={tab}
        onChange={(value) => {
          if (busy || permissionBusy) return
          if (!dirty) {
            setTab(value)
            return
          }
          void confirmAction({
            title: 'Discard changes?',
            message: 'Discard unsaved permission changes?',
            confirmLabel: 'Discard',
            tone: 'danger',
          }).then((ok) => {
            if (ok) setTab(value)
          })
        }}
        label="User management"
        panelId="tenant-user-panel"
      />
      <div
        className="hr-panel"
        id="tenant-user-panel"
        role="tabpanel"
        aria-labelledby={`tenant-user-panel-${tab}`}
      >
        {(resource.error || error) && (
          <p className="hr-notice" role="alert">
            {resource.error || error}
            <button className="hr-text-button" onClick={resource.refresh}>
              Retry
            </button>
          </p>
        )}
        {message && (
          <p role="status" className="hr-secondary">
            {message}
          </p>
        )}
        {!person ? (
          !resource.error && <p role="status">Loading account…</p>
        ) : (
          <>
            {tab === 'overview' && (
              <>
                <dl className="hr-facts">
                  <div>
                    <dt>Email</dt>
                    <dd>{unclaimed ? 'Not provided' : person.email}</dd>
                  </div>
                  <div>
                    <dt>Role</dt>
                    <dd className="capitalize">{person.role}</dd>
                  </div>
                  <div>
                    <dt>Workspace access</dt>
                    <dd>{person.is_active ? 'Enabled' : 'Disabled'}</dd>
                  </div>
                  <div>
                    <dt>Email verification</dt>
                    <dd>
                      {unclaimed
                        ? 'Unclaimed profile'
                        : person.email_verified
                          ? 'Verified'
                          : 'Unverified'}
                    </dd>
                  </div>
                  <div>
                    <dt>Last sign-in</dt>
                    <dd>
                      {person.last_login_at
                        ? formatDateTime(person.last_login_at)
                        : 'Never'}
                    </dd>
                  </div>
                  <div>
                    <dt>Account created</dt>
                    <dd>
                      {person.created_at ? formatDate(person.created_at) : '—'}
                    </dd>
                  </div>
                </dl>
                {['salesperson', 'assistant', 'broker'].includes(person.role) && (
                  <Link to={`/hr?person=${encodeURIComponent(id)}`} className="hr-text-button">
                    Open HR profile
                  </Link>
                )}
              </>
            )}
            {tab === 'permissions' &&
              (self ? (
                <p className="hr-secondary">
                  Your account's permissions must be managed by another administrator.
                </p>
              ) : (
                <TenantPermissions person={person} onDirty={setDirty} onBusy={setPermissionBusy} />
              ))}
            {tab === 'account' &&
              (self ? (
                <p className="hr-secondary">Use Personal Settings to manage your own account.</p>
              ) : (
                <div className="hr-form">
                  <div className="hr-account-row">
                    <div>
                      <strong>Workspace access</strong>
                      <p className="hr-secondary">
                        {person.is_active ? 'This person can sign in.' : 'Sign-in is disabled.'}
                      </p>
                    </div>
                    <button
                      className="hr-text-button"
                      disabled={busy}
                      onClick={() => run(person.is_active ? 'deactivate' : 'reactivate')}
                    >
                      {person.is_active ? 'Disable access' : 'Enable access'}
                    </button>
                  </div>
                  <div className="hr-account-row">
                    <div>
                      <strong>Welcome credentials</strong>
                      <p className="hr-secondary">Email a temporary password.</p>
                    </div>
                    <button
                      className="hr-text-button"
                      disabled={busy || unclaimed}
                      onClick={() => run('send-welcome')}
                    >
                      Send email
                    </button>
                  </div>
                  <div className="hr-account-row">
                    <strong>Password reset</strong>
                    <button
                      className="hr-text-button"
                      disabled={busy || unclaimed}
                      onClick={() => run('reset-password')}
                    >
                      Send reset email
                    </button>
                  </div>
                  <details>
                    <summary>Set password directly</summary>
                    <label>
                      New password
                      <input
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </label>
                    <label>
                      Confirm password
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={confirmation}
                        onChange={(event) => setConfirmation(event.target.value)}
                      />
                    </label>
                    <button
                      className="hr-text-button"
                      disabled={busy || password.length < 8 || password !== confirmation}
                      onClick={() => run('set-password')}
                    >
                      Set password
                    </button>
                  </details>
                  <details>
                    <summary>Support access</summary>
                    <button
                      className="hr-text-button"
                      disabled={busy || !person.is_active}
                      onClick={() => run('impersonate')}
                    >
                      View workspace as this user
                    </button>
                  </details>
                  <details className="hr-danger">
                    <summary>Delete account</summary>
                    <p className="hr-secondary">Permanently remove this person's user account.</p>
                    <button
                      className="hr-text-button"
                      disabled={busy}
                      onClick={() => run('delete')}
                    >
                      Delete permanently
                    </button>
                  </details>
                </div>
              ))}
          </>
        )}
      </div>
    </HRDialog>
  )
}
