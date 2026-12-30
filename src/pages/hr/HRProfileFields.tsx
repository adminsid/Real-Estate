import type { Dispatch, SetStateAction } from 'react'
import type { HRAgentForm } from './hr-types'

export function HRProfileFields({
  form,
  setForm,
  license,
  canEditRole,
}: {
  form: HRAgentForm
  setForm: Dispatch<SetStateAction<HRAgentForm>>
  license: boolean
  canEditRole: boolean
}) {
  const fields: Array<{ key: keyof HRAgentForm; label: string; type?: string }> = license
    ? [
        { key: 'licenseNumber', label: 'License number' },
        { key: 'licenseState', label: 'License state' },
        { key: 'licenseExpirationDate', label: 'Expiration date', type: 'date' },
      ]
    : [
        { key: 'name', label: 'Full name' },
        { key: 'email', label: 'Email address', type: 'email' },
        { key: 'phone', label: 'Phone number', type: 'tel' },
        { key: 'title', label: 'Professional title' },
      ]
  return (
    <div className="hr-profile-fields">
      {fields.map((field) => (
        <div key={field.key}>
          <label htmlFor={`hr-profile-${field.key}`}>{field.label}</label>
          <input
            id={`hr-profile-${field.key}`}
            type={field.type || 'text'}
            value={form[field.key]}
            onChange={(event) =>
              setForm((previous) => ({ ...previous, [field.key]: event.target.value }))
            }
            maxLength={field.key === 'licenseState' ? 2 : undefined}
            placeholder={field.key === 'email' ? 'Email not provided' : undefined}
          />
        </div>
      ))}
      {!license && (
        <div>
          <label htmlFor="hr-profile-role">Workspace role</label>
          <select
            id="hr-profile-role"
            value={form.role}
            disabled={!canEditRole}
            onChange={(event) => setForm((previous) => ({ ...previous, role: event.target.value }))}
          >
            <option value="salesperson">Salesperson</option>
            <option value="broker">Broker</option>
            <option value="assistant">Assistant</option>
          </select>
          {!canEditRole && (
            <p className="hr-secondary mt-1">Role changes are managed by an administrator.</p>
          )}
        </div>
      )}
    </div>
  )
}
