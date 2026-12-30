import { useState } from 'react'
import { apiFetch } from '@/utils/api'
import { CRMDialog } from './CRMDialog'
import { CRMTagPicker } from './CRMTagPicker'
export function CRMBulkTags({
  ids,
  mode,
  onClose,
  onSaved,
}: {
  ids: string[]
  mode: 'add' | 'remove'
  onClose: () => void
  onSaved: () => void
}) {
  const [tags, setTags] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <CRMDialog title={mode === 'add' ? 'Add tags' : 'Remove tags'} onClose={onClose} busy={busy}>
      <p className="crm-caption mb-4">
        {ids.length} selected contacts.{' '}
        {mode === 'add' ? 'Existing tags will be kept.' : 'Only the chosen tags will be removed.'}
      </p>
      <CRMTagPicker value={tags} onChange={setTags} disabled={busy} />
      {error && (
        <p className="crm-error mt-4" role="alert">
          {error}
        </p>
      )}
      <div className="crm-form-actions mt-5">
        <button type="button" className="crm-button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="crm-button crm-primary"
          disabled={busy || !tags.length}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              await apiFetch('/api/contacts/bulk/tags', {
                method: 'POST',
                body: JSON.stringify({ contactIds: ids, tags, mode }),
              })
              onSaved()
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Unable to update tags')
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : mode === 'add' ? 'Add tags' : 'Remove tags'}
        </button>
      </div>
    </CRMDialog>
  )
}
