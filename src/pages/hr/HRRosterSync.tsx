import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { apiFetch } from '@/utils/api'
import type { RosterSyncResult } from '@/domain/hr-roster-sync'
import { HRDialog } from './HRDialog'
import { HRSyncResults } from './HRSyncResults'

export function HRRosterSync({ companyLicense, lastSyncedAt, canSync, onClose, onSynced, onOpenPerson }: {
  companyLicense?: string | null
  lastSyncedAt?: string | null
  canSync: boolean
  onClose: () => void
  onSynced: (result: RosterSyncResult) => void
  onOpenPerson: (id: string) => void
}) {
  const { formatDateTime } = useWorkspaceDateTime()
  const inFlight = useRef(false)
  const [syncing, setSyncing] = useState(false)
  const [result, setResult] = useState<RosterSyncResult | null>(null)
  const [error, setError] = useState('')
  async function sync() {
    if (inFlight.current) return
    inFlight.current = true
    setSyncing(true)
    setError('')
    try {
      const data = await apiFetch<{ licenseSync: RosterSyncResult }>('/api/tenant/sync-ny-license', { method: 'POST' })
      setResult(data.licenseSync)
      onSynced(data.licenseSync)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to sync roster. Please try again.')
    } finally {
      inFlight.current = false
      setSyncing(false)
    }
  }
  return (
    <HRDialog title="Sync roster" busy={syncing} onClose={onClose}>
      <div className="hr-sync" aria-busy={syncing}>
        {result ? <HRSyncResults result={result} onOpenPerson={onOpenPerson} /> : (
          <div className="space-y-4">
            <div>
              <h3>Keep NY license details current</h3>
              <p className="hr-secondary mt-2">Compare your brokerage’s NY Department of State roster with Team &amp; HR, using company license {companyLicense || 'not configured'}.</p>
            </div>
            <ol className="hr-sync-explainer">
              <li>Match existing profiles by their NY license number.</li>
              <li>Save the current license expiration date for each unique match.</li>
              <li>Show what changed and flag anything that needs your review.</li>
            </ol>
            <p className="hr-secondary">Names alone are never used to change license details. Missing licenses and ambiguous matches need review. Sync does not add or remove people or change account access.</p>
            <p className="hr-secondary">Last successful sync: {lastSyncedAt ? `${formatDateTime(lastSyncedAt, 'America/New_York')} ET` : 'Never'}.</p>
            {!companyLicense && <p className="hr-notice">Add the brokerage company license number in Tenant Branding settings before syncing.</p>}
          </div>
        )}
        {syncing && (
          <div role="status" className="hr-sync-progress">
            <Loader2 size={22} className="animate-spin" aria-hidden="true" />
            <div><strong>Syncing with NY DOS…</strong><p className="hr-secondary">Loading the state roster and comparing license details. Keep this window open; results will appear here.</p></div>
          </div>
        )}
        {error && <p className="hr-notice mt-4" role="alert">{error} Sync did not complete. Retry to check the latest license details.</p>}
        <footer className="hr-sync-footer">
          <button className="hr-text-button" disabled={syncing} onClick={onClose}>{result ? 'Done' : 'Cancel'}</button>
          {!result && canSync && <button className="hr-primary-button" disabled={syncing || !companyLicense} onClick={sync}>{syncing ? 'Syncing…' : error ? 'Retry sync' : 'Sync now'}</button>}
        </footer>
      </div>
    </HRDialog>
  )
}
