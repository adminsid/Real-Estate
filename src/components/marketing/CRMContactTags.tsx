import { useEffect, useState } from 'react'
import { apiFetch } from '@/utils/api'
import { CRMTagPicker } from './CRMTagPicker'
import { useCRMResource } from './useCRMResource'
import type { Contact } from './crm-types'

export function CRMContactTags({ contact }: { contact: Contact }) {
  const initial = JSON.stringify(contact.tags || [])
  const [tags, setTags] = useState<string[]>(contact.tags || []),
    [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const { refresh } = useCRMResource(null)
  useEffect(() => {
    setTags(JSON.parse(initial))
    setError('')
  }, [initial, contact.id])
  return (
    <details className="crm-collapse" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Tags{contact.tags?.length ? ` · ${contact.tags.length}` : ''}</summary>
      {open && (
        <div className="crm-stack">
          <CRMTagPicker value={tags} onChange={setTags} disabled={busy} />
          {error && (
            <p className="crm-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="crm-button self-start"
            disabled={busy || JSON.stringify(tags) === initial}
            onClick={async () => {
              setBusy(true)
              setError('')
              try {
                await apiFetch(`/api/contacts/${contact.id}/tags`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    tags,
                    expectedTags: JSON.parse(initial),
                  }),
                })
                refresh()
              } catch (error) {
                setError(error instanceof Error ? error.message : 'Unable to save tags')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Saving…' : 'Save tags'}
          </button>
        </div>
      )}
    </details>
  )
}
