import { useState } from 'react'
import { apiFetch } from '@/utils/api'
import { CRMDialog } from './CRMDialog'
import { useCRMResource, useCRMSearch } from './useCRMResource'
import { CRMTagPicker } from './CRMTagPicker'
import type { CRMTag, CRMTagPage } from './crm-organization'

export function CRMTagManager({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState(''),
    [page, setPage] = useState(1),
    [archived, setArchived] = useState(false),
    [editing, setEditing] = useState<CRMTag | null>(null),
    [mode, setMode] = useState<'rename' | 'merge'>('rename'),
    [name, setName] = useState(''),
    [target, setTarget] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const search = useCRMSearch(query)
  const tags = useCRMResource<CRMTagPage>(
    `/api/contacts/tags?q=${encodeURIComponent(search)}&page=${page}&archived=${archived ? '1' : '0'}`
  )
  const targetLookup = useCRMResource<CRMTagPage>(
    target[0] ? `/api/contacts/tags?q=${encodeURIComponent(target[0])}` : null
  )
  const mutate = async (tag: CRMTag, body: object) => {
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/contacts/tags/${tag.id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      tags.refresh()
      setEditing(null)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to update tag')
    } finally {
      setBusy(false)
    }
  }
  if (editing)
    return (
      <CRMDialog
        title={mode === 'merge' ? 'Merge tag' : 'Rename tag'}
        onClose={() => setEditing(null)}
        busy={busy}
      >
        <form
          className="crm-stack"
          onSubmit={(event) => {
            event.preventDefault()
            if (mode === 'rename') void mutate(editing, { name })
            else {
              const match = targetLookup.data?.tags.find(
                (tag) => tag.name === target[0] && tag.id !== editing.id && !tag.is_archived
              )
              if (!match) {
                setError('Choose an existing active target tag')
                return
              }
              void mutate(editing, { mergeInto: match.id })
            }
          }}
        >
          {mode === 'rename' ? (
            <label>
              Tag name
              <input
                className="crm-field mt-2"
                autoFocus
                value={name}
                required
                maxLength={60}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          ) : (
            <>
              <p className="crm-caption">
                Move “{editing.name}” to an existing tag. Contacts and saved views will be updated.
              </p>
              <CRMTagPicker
                value={target}
                onChange={(values) => setTarget(values.slice(-1))}
                allowCreate={false}
                disabled={busy}
              />
            </>
          )}
          {error && (
            <p className="crm-error" role="alert">
              {error}
            </p>
          )}
          <div className="crm-form-actions">
            <button
              type="button"
              className="crm-button"
              disabled={busy}
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
            <button
              className="crm-button crm-primary"
              disabled={busy || (mode === 'merge' && (targetLookup.loading || !target.length))}
            >
              {busy ? 'Saving…' : mode === 'merge' ? 'Merge tags' : 'Save name'}
            </button>
          </div>
        </form>
      </CRMDialog>
    )
  return (
    <CRMDialog title="Manage tags" onClose={onClose} busy={busy}>
      <div className="crm-stack">
        <input
          className="crm-field"
          aria-label="Find managed tags"
          placeholder="Search tags"
          maxLength={60}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPage(1)
          }}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={archived}
            onChange={(event) => {
              setArchived(event.target.checked)
              setPage(1)
            }}
          />
          Include archived tags
        </label>
        {tags.loading && (
          <p className="crm-caption" role="status">
            Loading tags…
          </p>
        )}
        {tags.data?.tags.map((tag) => (
          <div key={tag.id} className="crm-tag-management-row">
            <div>
              <strong>{tag.name}</strong>
              <small>
                {tag.contact_count} contacts
                {tag.is_archived ? ' · Archived' : ''}
              </small>
            </div>
            <button
              type="button"
              className="crm-button"
              disabled={busy}
              aria-label={`Rename ${tag.name}`}
              onClick={() => {
                setEditing(tag)
                setMode('rename')
                setName(tag.name)
                setError('')
              }}
            >
              Rename
            </button>
            {!tag.is_archived && (
              <button
                type="button"
                className="crm-button"
                disabled={busy}
                aria-label={`Merge ${tag.name}`}
                onClick={() => {
                  setEditing(tag)
                  setMode('merge')
                  setTarget([])
                  setError('')
                }}
              >
                Merge
              </button>
            )}
            <button
              type="button"
              className="crm-button"
              disabled={busy}
              aria-label={`${tag.is_archived ? 'Restore' : 'Archive'} ${tag.name}`}
              onClick={() => void mutate(tag, { isArchived: !tag.is_archived })}
            >
              {tag.is_archived ? 'Restore' : 'Archive'}
            </button>
          </div>
        ))}
        {!tags.loading && tags.data?.tags.length === 0 && (
          <p className="crm-caption">No matching tags.</p>
        )}
        {(error || tags.error) && (
          <p className="crm-error" role="alert">
            {error || tags.error}
          </p>
        )}
        <div className="flex justify-between">
          <button
            type="button"
            className="crm-button"
            disabled={page === 1 || busy}
            onClick={() => setPage((v) => v - 1)}
          >
            Previous
          </button>
          <span className="crm-caption">Page {page}</span>
          <button
            type="button"
            className="crm-button"
            disabled={!tags.data?.hasMore || busy}
            onClick={() => setPage((v) => v + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </CRMDialog>
  )
}
