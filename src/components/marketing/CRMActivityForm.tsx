import type { DeviceChannel } from '@/domain/contact-links'
import { useState } from 'react'
import { apiFetch } from '@/utils/api'
import { CRMDialog } from './CRMDialog'
import type { Activity } from './crm-types'

export function CRMActivityForm({
  contactId,
  activity,
  initialChannel,
  onClose,
  onSaved,
}: {
  contactId: string
  activity?: Activity
  initialChannel?: DeviceChannel
  onClose: () => void
  onSaved: () => void
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <CRMDialog title={activity ? 'Edit activity' : 'Log contact'} busy={busy} onClose={onClose}>
      <form
        className="crm-form crm-stack"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          const f = new FormData(event.currentTarget)
          try {
            await apiFetch(
              `/api/contacts/${contactId}/activities${activity ? `/${activity.id}` : ''}`,
              {
                method: activity ? 'PUT' : 'POST',
                body: JSON.stringify({
                  type: f.get('type'),
                  title: f.get('title'),
                  body: f.get('body'),
                }),
              },
            )
            onSaved()
          } catch (error) {
            setError(error instanceof Error ? error.message : 'Unable to save activity.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <label>
          Type
          <select
            className="crm-field"
            name="type"
            defaultValue={activity?.type || initialChannel || 'call'}
          >
            <option value="call">Call</option>
            <option value="email">Email</option>
            <option value="meeting">Meeting</option>
            <option value="sms">Text message</option>
            <option value="note">Note</option>
          </select>
        </label>
        {!activity && initialChannel && (
          <p className="crm-caption">
            Confirm the outcome before saving. Opening an app does not log an activity.
          </p>
        )}
        <label>
          Summary
          <input
            autoFocus
            required
            name="title"
            className="crm-field"
            defaultValue={activity?.title || ''}
          />
        </label>
        <label>
          Notes
          <textarea
            name="body"
            rows={4}
            className="crm-field"
            defaultValue={activity?.body || ''}
          />
        </label>
        {error && (
          <p role="alert" className="crm-error">
            {error}
          </p>
        )}
        <div className="crm-form-actions">
          <button type="button" className="crm-button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="crm-button crm-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save activity'}
          </button>
        </div>
      </form>
    </CRMDialog>
  )
}
