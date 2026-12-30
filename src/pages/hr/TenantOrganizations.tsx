import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useCallback, useEffect, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { useAuth } from '@/context/AuthContext'
import { HRDialog } from './HRDialog'
interface Organization {
  id: string
  name: string
  slug: string
  createdAt?: Date | string
}
export function TenantOrganizations() {
  const { formatDate } = useWorkspaceDateTime()
  const { user } = useAuth()
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [create, setCreate] = useState(false)
  const [selected, setSelected] = useState<Organization | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await authClient.organization.list()
      if (response.error) throw new Error(response.error.message || 'Unable to load organizations.')
      setOrganizations(response.data || [])
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to load organizations.')
      setOrganizations([])
    } finally {
      setLoading(false)
    }
  }, [user?.tenantId, user?.id])
  useEffect(() => {
    void load()
  }, [load])
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFormError('')
    try {
      const response = await authClient.organization.create({ name, slug })
      if (response.error)
        throw new Error(response.error.message || 'Unable to create organization.')
      setCreate(false)
      setName('')
      setSlug('')
      await load()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to create organization.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <div className="hr-toolbar">
        <p className="hr-secondary">Organizations available to your account.</p>
        <button
          className="hr-primary-button"
          onClick={() => {
            setFormError('')
            setCreate(true)
          }}
        >
          Create organization
        </button>
      </div>
      {error && (
        <div className="hr-notice" role="alert">
          {error}
          <button onClick={load} className="hr-text-button">
            Retry
          </button>
        </div>
      )}
      {loading ? (
        <p role="status">Loading organizations…</p>
      ) : (
        <div className="hr-list">
          {organizations.map((organization) => (
            <article className="hr-list-row" key={organization.id}>
              <div>
                <strong>{organization.name}</strong>
                <p className="hr-secondary">{organization.slug}</p>
              </div>
              <button className="hr-text-button" onClick={() => setSelected(organization)}>
                View details<span className="sr-only"> for {organization.name}</span>
              </button>
            </article>
          ))}
          {!organizations.length && !error && (
            <div className="hr-empty">No organizations are available.</div>
          )}
        </div>
      )}
      {selected && (
        <HRDialog title={selected.name} drawer onClose={() => setSelected(null)}>
          <dl className="hr-facts">
            <div>
              <dt>Name</dt>
              <dd>{selected.name}</dd>
            </div>
            <div>
              <dt>Address name</dt>
              <dd>{selected.slug}</dd>
            </div>
            <div>
              <dt>Organization ID</dt>
              <dd>{selected.id}</dd>
            </div>
            {selected.createdAt && (
              <div>
                <dt>Created</dt>
                <dd>{formatDate(selected.createdAt)}</dd>
              </div>
            )}
          </dl>
        </HRDialog>
      )}
      {create && (
        <HRDialog title="Create organization" onClose={() => setCreate(false)} busy={busy}>
          <form className="hr-form" onSubmit={submit}>
            {formError && (
              <p className="hr-notice" role="alert">
                {formError}
              </p>
            )}
            <label>
              Office or team name
              <input
                required
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setSlug(
                    event.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/(^-|-$)/g, '')
                  )
                }}
              />
            </label>
            <label>
              Address name
              <input
                required
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
              />
            </label>
            <footer>
              <button
                type="button"
                disabled={busy}
                className="hr-text-button"
                onClick={() => setCreate(false)}
              >
                Cancel
              </button>
              <button className="hr-primary-button" disabled={busy}>
                {busy ? 'Creating…' : 'Create organization'}
              </button>
            </footer>
          </form>
        </HRDialog>
      )}
    </section>
  )
}
