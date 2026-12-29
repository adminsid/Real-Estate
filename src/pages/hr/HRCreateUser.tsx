import { useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { HRDialog } from './HRDialog'
export function HRCreateUser({
  onClose,
  onCreated,
  tenant = false,
}: {
  onClose: () => void
  onCreated: () => void
  tenant?: boolean
}) {
  const { user } = useAuth()
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'salesperson',
    licenseNumber: '',
    sendWelcomeEmail: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const roles =
    user?.role === 'admin'
      ? ['salesperson', 'assistant', 'broker', 'vendor', 'partner', ...(tenant ? ['admin'] : [])]
      : ['salesperson', 'assistant', 'vendor', 'partner']
  async function create(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiFetch('/api/hr/users/manual', { method: 'POST', body: JSON.stringify(form) })
      onCreated()
      onClose()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to create account.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <HRDialog title={tenant ? 'Add user' : 'Add team member'} onClose={onClose} busy={busy}>
      <form className="hr-form" onSubmit={create}>
        {error && (
          <p className="hr-notice" role="alert">
            {error}
          </p>
        )}
        <label>
          Full name
          <input
            required
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </label>
        <label>
          Email
          <input
            type="email"
            required
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
          />
        </label>
        <label>
          Role
          <select
            value={form.role}
            onChange={(event) => setForm({ ...form, role: event.target.value })}
          >
            {roles.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </label>
        <details>
          <summary>More details</summary>
          <label>
            License number
            <input
              value={form.licenseNumber}
              onChange={(event) => setForm({ ...form, licenseNumber: event.target.value })}
            />
          </label>
        </details>
        <label className="hr-check">
          <input
            type="checkbox"
            checked={form.sendWelcomeEmail}
            onChange={(event) => setForm({ ...form, sendWelcomeEmail: event.target.checked })}
          />
          Send welcome email with sign-in credentials
        </label>
        {!form.sendWelcomeEmail && (
          <p className="hr-secondary">
            Send welcome credentials from account settings when this person is ready to sign in.
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} className="hr-text-button" onClick={onClose}>
            Cancel
          </button>
          <button className="hr-primary-button" disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
        </footer>
      </form>
    </HRDialog>
  )
}
