import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { apiFetch } from '@/utils/api'
import { CRMDialog } from './CRMDialog'
import { useCRMResource } from './useCRMResource'
import { crmViewFilters, type CRMSavedView } from './crm-organization'

export function CRMSavedViews({
  params,
  onApply,
}: {
  params: URLSearchParams
  onApply: (filters: Record<string, string>) => void
}) {
  const [open, setOpen] = useState(false),
    [editing, setEditing] = useState<CRMSavedView | true | null>(null),
    [managing, setManaging] = useState(false),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const views = useCRMResource<CRMSavedView[]>(
    open || editing || managing ? '/api/contacts/views' : null
  )
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      await apiFetch(
        editing === true
          ? '/api/contacts/views'
          : `/api/contacts/views/${(editing as CRMSavedView).id}`,
        {
          method: editing === true ? 'POST' : 'PUT',
          body: JSON.stringify({
            name,
            filters: editing === true ? crmViewFilters(params) : (editing as CRMSavedView).filters,
          }),
        }
      )
      views.refresh()
      setEditing(null)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save view')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <details
        className="crm-menu"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="crm-button">
          <Bookmark size={14} />
          Views
        </summary>
        <div className="crm-menu-content crm-views-menu">
          {views.data?.map((view) => (
            <button
              key={view.id}
              type="button"
              onClick={() => {
                onApply(view.filters)
                setOpen(false)
              }}
            >
              {view.name}
            </button>
          ))}
          {views.loading && (
            <p className="crm-caption p-2" role="status">
              Loading views…
            </p>
          )}
          {views.error && (
            <p className="crm-error p-2" role="alert">
              {views.error}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setName('')
              setError('')
              setEditing(true)
              setOpen(false)
            }}
          >
            Save current view…
          </button>
          <button
            type="button"
            onClick={() => {
              setManaging(true)
              setError('')
              setOpen(false)
            }}
          >
            Manage my views…
          </button>
        </div>
      </details>
      {editing && (
        <CRMDialog
          title={editing === true ? 'Save view' : 'Rename view'}
          onClose={() => setEditing(null)}
          busy={busy}
        >
          <form
            className="crm-stack"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <label>
              View name
              <input
                className="crm-field mt-2"
                autoFocus
                required
                maxLength={60}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            {editing === true && (
              <p className="crm-caption">
                Saves this CRM view, search, filters, and column preference to your account.
              </p>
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
              <button className="crm-button crm-primary" disabled={busy || !name.trim()}>
                {busy ? 'Saving…' : 'Save view'}
              </button>
            </div>
          </form>
        </CRMDialog>
      )}
      {managing && !editing && (
        <CRMDialog title="My saved views" onClose={() => setManaging(false)} busy={busy}>
          <div className="crm-stack">
            {views.data?.length === 0 && <p className="crm-caption">No saved views yet.</p>}
            {views.data?.map((view) => (
              <div key={view.id} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 break-words text-sm">{view.name}</span>
                <button
                  type="button"
                  className="crm-button"
                  disabled={busy}
                  onClick={() => {
                    setEditing(view)
                    setName(view.name)
                    setError('')
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="crm-button text-red-700"
                  disabled={busy}
                  aria-label={`Delete view ${view.name}`}
                  onClick={async () => {
                    if (!confirm(`Delete saved view “${view.name}”?`)) return
                    setBusy(true)
                    setError('')
                    try {
                      await apiFetch(`/api/contacts/views/${view.id}`, {
                        method: 'DELETE',
                      })
                      views.refresh()
                    } catch (error) {
                      setError(error instanceof Error ? error.message : 'Unable to delete view')
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
            {(error || views.error) && (
              <p className="crm-error" role="alert">
                {error || views.error}
              </p>
            )}
          </div>
        </CRMDialog>
      )}
    </>
  )
}
