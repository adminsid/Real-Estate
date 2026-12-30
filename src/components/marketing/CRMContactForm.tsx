import { useState } from 'react'
import { MAX_LEGAL_NAME_LENGTH } from '@/domain/contact-name'
import { apiFetch } from '@/utils/api'
import { CRMTagFormField } from './CRMTagPicker'
import { CRMDialog } from './CRMDialog'
import { useCRMResource } from './useCRMResource'
import { QUALIFICATION, label, type ContactDetail } from './crm-types'

export function CRMContactForm({
  contactId,
  stage = 'lead',
  management = false,
  onClose,
  onSaved,
}: {
  contactId?: string
  stage?: string
  management?: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const resource = useCRMResource<ContactDetail>(
    contactId ? `/api/contacts/${contactId}?section=overview` : null
  )
  const [moreDetails, setMoreDetails] = useState(false)
  const users = useCRMResource<{ id: string; name: string }[]>(
    management && moreDetails ? '/api/contacts/tools/users' : null
  )
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const c = resource.data?.contact
  const input = (
    name: string,
    title: string,
    value: string | number | null | undefined,
    type = 'text',
    required = false
  ) => (
    <label>
      {title}
      <input
        className="crm-field"
        type={type}
        name={name}
        defaultValue={value ?? ''}
        required={required}
      />
    </label>
  )
  const select = (
    name: string,
    title: string,
    value: string | null | undefined,
    options: string[]
  ) => (
    <label>
      {title}
      <select name={name} defaultValue={value || ''} className="crm-field">
        {!['lifecycleStage', 'qualificationStatus', 'type'].includes(name) && (
          <option value="">Not recorded</option>
        )}
        {options.map((option) => (
          <option key={option} value={option}>
            {label(option)}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <CRMDialog title={contactId ? 'Edit contact' : 'Add contact'} onClose={onClose} busy={busy}>
      {resource.error ? (
        <p role="alert" className="crm-error">
          {resource.error}
        </p>
      ) : resource.loading ? (
        <div className="crm-progress" role="status" aria-label="Loading contact" />
      ) : (
        <form
          key={c?.id || 'new'}
          className="crm-form crm-stack"
          onSubmit={async (event) => {
            event.preventDefault()
            setBusy(true)
            setError('')
            const f = new FormData(event.currentTarget)
            const payload = Object.fromEntries(f.entries())
            delete payload.originalTags
            delete payload.tags
            const body = {
              ...payload,
              ...(!contactId && !f.get('assignedTo') ? { assignedTo: undefined } : {}),
              ...(String(f.get('tags') || '[]') !== String(f.get('originalTags') || '[]')
                ? {
                    tags: JSON.parse(String(f.get('tags') || '[]')),
                    expectedTags: JSON.parse(String(f.get('originalTags') || '[]')),
                  }
                : {}),
              budgetMin: Number(f.get('budgetMin')) || null,
              budgetMax: Number(f.get('budgetMax')) || null,
            }
            try {
              await apiFetch(contactId ? `/api/contacts/${contactId}` : '/api/contacts', {
                method: contactId ? 'PUT' : 'POST',
                body: JSON.stringify(body),
              })
              resource.refresh()
              onSaved()
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Unable to save contact.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="crm-form-grid">
            {input('firstName', 'First name', c?.first_name, 'text', true)}
            {input('lastName', 'Last name', c?.last_name, 'text', true)}
            {input('email', 'Email', c?.email, 'email')}
            {input('phone', 'Phone', c?.phone, 'tel')}
          </div>
          <label>
            Legal name (optional)
            <input
              className="crm-field"
              name="legalName"
              defaultValue={c?.legal_name ?? ''}
              maxLength={MAX_LEGAL_NAME_LENGTH}
            />
          </label>
          <div className="crm-form-grid">
            {select('type', 'Role', c?.type || 'buyer', [
              'buyer',
              'seller',
              'both',
              'tenant',
              'landlord',
              'referral',
              'vendor',
              'agent',
              'other',
            ])}
            {select('lifecycleStage', 'Relationship', c?.lifecycle_stage || stage, [
              'inquiry',
              'lead',
              'active_client',
              'past_client',
            ])}
          </div>
          <details
            className="crm-collapse"
            onToggle={(event) => setMoreDetails(event.currentTarget.open)}
          >
            <summary>More details</summary>
            <div className="crm-stack">
              <div className="crm-form-grid">
                {select(
                  'qualificationStatus',
                  'Qualification',
                  c?.qualification_status || 'unqualified',
                  QUALIFICATION
                )}
                {select('representationStatus', 'Representation', c?.representation_status, [
                  'unrepresented',
                  'represented_by_us',
                  'represented_by_other',
                ])}
              </div>
              {management && (
                <label>
                  Assigned agent
                  <select
                    name="assignedTo"
                    defaultValue={c?.assigned_to || ''}
                    className="crm-field"
                  >
                    <option value="">{contactId ? 'Unassigned' : 'Assign to me'}</option>
                    {c?.assigned_to && !users.data?.some((user) => user.id === c.assigned_to) && (
                      <option value={c.assigned_to}>{c.assigned_to_name || 'Current agent'}</option>
                    )}
                    {users.data?.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {input('source', 'Source', contactId ? c?.source : 'Manual entry')}
              {input('address', 'Address', c?.address)}
              <CRMTagFormField initialTags={c?.tags || []} />
              <div className="crm-form-grid">
                {input('budgetMin', 'Budget minimum', c?.budget_min, 'number')}
                {input('budgetMax', 'Budget maximum', c?.budget_max, 'number')}
                {select('financingReadiness', 'Financing', c?.financing_readiness, [
                  'pre_approved',
                  'pre_qualified',
                  'cash',
                  'needs_pre_approval',
                ])}
                {select('urgency', 'Urgency', c?.urgency, ['low', 'medium', 'high', 'immediate'])}
                {input('timeline', 'Timeline', c?.timeline)}
                {input('moveDate', 'Move date', c?.move_date, 'date')}
                {input('language', 'Language', c?.language)}
                {select(
                  'preferredContactMethod',
                  'Preferred contact',
                  c?.preferred_contact_method,
                  ['phone', 'email', 'sms']
                )}
              </div>
              {input('sellerMotivation', 'Seller motivation', c?.seller_motivation)}
              <label>
                Notes
                <textarea
                  name="notes"
                  className="crm-field"
                  rows={3}
                  defaultValue={c?.notes || ''}
                />
              </label>
            </div>
          </details>
          {error && (
            <p className="crm-error" role="alert">
              {error}
            </p>
          )}
          <div className="crm-form-actions">
            <button type="button" className="crm-button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="crm-button crm-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save contact'}
            </button>
          </div>
        </form>
      )}
    </CRMDialog>
  )
}
