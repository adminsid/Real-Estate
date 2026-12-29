import { useEffect, useState } from 'react'
import { ExternalLink, Mail } from 'lucide-react'
import { personStatus, type Person } from '@/connect/api'
import { ApiError, apiFetch } from '@/utils/api'
import { ConnectClientPanel } from './ConnectClientPanel'

type Access = Pick<Person, 'status' | 'email'> & { canInvite: boolean; canRevoke: boolean; openUrl: string }

export function ConnectAccess({ contactId }: { contactId: string }) {
  const path = '/api/connect/contacts/' + encodeURIComponent(contactId)
  const [access, setAccess] = useState<Access | null>(null)
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setAccess(null)
    setLoading(true)
    setError('')
    void apiFetch<Access>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setAccess(result) })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError && [401, 403, 404].includes(err.status)
            ? 'Connect is unavailable for this contact in your current access scope.'
            : 'Connect access could not be loaded.')
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [path])

  async function change(action: 'invite' | 'revoke') {
    setPending(true)
    setError('')
    setStatus('')
    try {
      const result = await apiFetch<Access>(path, { method: 'POST', body: JSON.stringify({ action }) })
      setAccess(result)
      setStatus(action === 'invite' ? 'Invitation emailed to ' + result.email + '.' : 'Connect access revoked.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connect access could not be updated.')
      void apiFetch<Access>(path).then(setAccess).catch(() => undefined)
    } finally {
      setPending(false)
    }
  }

  if (loading) return <section className="crm-panel p-5" aria-label="Connect access"><p className="crm-muted" role="status">Loading Connect…</p></section>
  return <section className="crm-panel p-5" aria-label="Connect access">
    {access && <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold text-gray-900">Connect</h2>
        <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-gray-700">{personStatus[access.status]}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {access.canInvite && access.status !== 'active' &&
          <button type="button" disabled={pending} onClick={() => void change('invite')}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-900 px-3 text-sm font-semibold text-white focus-visible:outline-teal-700 disabled:opacity-60">
            <Mail className="h-4 w-4" /> {access.status === 'new' || access.status === 'revoked' ? 'Invite to Connect' : 'Send invitation again'}
          </button>}
        <a href={access.openUrl} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-900 underline">
          Open Connect <ExternalLink className="h-3.5 w-3.5" />
        </a>
        {access.canRevoke && <button type="button" disabled={pending} onClick={() => void change('revoke')}
          className="min-h-11 text-sm font-semibold text-rose-800 underline disabled:opacity-60">Revoke access</button>}
      </div>
      {!access.canInvite && access.status === 'new' && <p className="mt-1 text-xs text-gray-600">An assigned agent and client email are required to send an invitation.</p>}
      {access.status==='active'&&<ConnectClientPanel contactId={contactId}/>}
    </>}
    {status && <p className="mt-2 text-sm text-teal-900" role="status">{status}</p>}
    {error && <p className="mt-2 text-sm text-rose-800" role="alert">{error}</p>}
  </section>
}
