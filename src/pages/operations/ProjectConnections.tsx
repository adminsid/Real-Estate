import { useEffect, useState } from 'react'
import { ExternalLink, Lock, Link2, X } from 'lucide-react'
import type { ProjectRecord } from '@/domain/operations'
import { operationsRequest } from './operations-api'
import { WorkspaceRecordPicker } from './WorkspaceRecordPicker'
import { useOperationsDialog } from './useOperationsDialog'
export type ConnectionKind = 'listing' | 'contact' | 'deal'
type Connection = {
  kind: ConnectionKind
  state: 'linked' | 'empty' | 'restricted' | 'unavailable'
  label?: string
  status?: string
  href?: string
}
const labels = { listing: 'Listing', contact: 'Primary client', deal: 'Deal' }
export function ProjectConnections({
  project,
  onSave,
  busy,
}: {
  project: ProjectRecord
  onSave: (
    links: Pick<ProjectRecord, 'listingId' | 'crmContactId' | 'dealId'>,
  ) => Promise<boolean>
  busy: boolean
}) {
  const [records, setRecords] = useState<Connection[]>([]),
    [error, setError] = useState(''),
    [manage, setManage] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setRecords([])
    setError('')
    void operationsRequest<Connection[]>(
      `/projects/${encodeURIComponent(project.id)}/connections`,
      { signal: controller.signal },
    )
      .then(setRecords)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [project.id, project.listingId, project.crmContactId, project.dealId])
  return (
    <section
      className="ops-panel ops-connections"
      aria-label="Connected records"
    >
      <div className="ops-section-heading">
        <h2>
          <Link2 size={17} /> Connected records
        </h2>
        {project.capabilities?.manage && (
          <button onClick={() => setManage(true)}>Manage connections</button>
        )}
      </div>
      <div className="ops-connections-grid">
        {(['listing', 'contact', 'deal'] as const).map((kind) => {
          const record = records.find((record) => record.kind === kind)
          return (
            <div key={kind}>
              <small>{labels[kind]}</small>
              {!record ? (
                <span>{error ? 'Unavailable' : 'Loading…'}</span>
              ) : record.state === 'linked' ? (
                <>
                  <strong>{record.label}</strong>
                  {record.status && (
                    <span className="ops-hint">
                      {record.status.replace(/_/g, ' ')}
                    </span>
                  )}
                  <a href={record.href}>
                    Open{' '}
                    {kind === 'contact'
                      ? 'in CRM'
                      : kind === 'listing'
                        ? 'listing'
                        : 'Deal'}{' '}
                    <ExternalLink size={13} />
                  </a>
                </>
              ) : record.state === 'restricted' ? (
                <span className="ops-hint">
                  <Lock size={13} /> Restricted record
                </span>
              ) : record.state === 'unavailable' ? (
                <span className="ops-hint">Temporarily unavailable</span>
              ) : (
                <>
                  <span>
                    {kind === 'deal'
                      ? 'No Deal yet'
                      : `No ${kind === 'contact' ? 'client' : 'listing'} connected`}
                  </span>
                  {project.capabilities?.manage && (
                    <button onClick={() => setManage(true)}>
                      Connect {kind === 'contact' ? 'client' : kind}
                    </button>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
      <p className="ops-hint">
        Connections follow each record’s permissions. Your project invitation
        shares project work.
      </p>
      {manage && (
        <ConnectionManager
          project={project}
          busy={busy}
          onClose={() => setManage(false)}
          onSave={onSave}
        />
      )}
    </section>
  )
}
function ConnectionManager({
  project,
  busy,
  onClose,
  onSave,
}: {
  project: ProjectRecord
  busy: boolean
  onClose: () => void
  onSave: (
    links: Pick<ProjectRecord, 'listingId' | 'crmContactId' | 'dealId'>,
  ) => Promise<boolean>
}) {
  const [links, setLinks] = useState({
      listingId: project.listingId,
      crmContactId: project.crmContactId,
      dealId: project.dealId,
    }),
    [recordBusy, setRecordBusy] = useState(false),
    [error, setError] = useState('')
  const dialog = useOperationsDialog(onClose, busy || recordBusy)
  return (
    <div className="ops-overlay">
      <section
        className="ops-modal"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="connections-title"
      >
        <div className="ops-section-heading">
          <h2 id="connections-title">Connect workspace records</h2>
          <button
            disabled={busy || recordBusy}
            aria-label="Close connections"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <p className="ops-hint">
          Search existing records first. A Deal is optional. Saving changes
          connections for the project team; each record keeps its own access
          rules.
        </p>
        {(['listing', 'contact', 'deal'] as const).map((kind) => {
          const key =
            kind === 'listing'
              ? 'listingId'
              : kind === 'contact'
                ? 'crmContactId'
                : 'dealId'
          return (
            <WorkspaceRecordPicker
              key={kind}
              projectId={project.id}
              kind={kind}
              value={links[key]}
              onChange={(value) =>
                setLinks((old) => ({ ...old, [key]: value }))
              }
              address={project.propertyAddress}
              clientName={project.clientName}
              onBusy={setRecordBusy}
              ownerUserId={project.ownerUserId}
              ownerName={project.owner}
            />
          )
        })}
        {error && (
          <p className="ops-error" role="alert">
            {error}
          </p>
        )}
        <div className="ops-actions end">
          <button disabled={busy || recordBusy} onClick={onClose}>
            Cancel
          </button>
          <button
            className="ops-primary"
            disabled={busy || recordBusy}
            onClick={() =>
              void onSave(links).then((saved) =>
                saved
                  ? onClose()
                  : setError(
                      'Connections were not saved. Review the project message and retry.',
                    ),
              )
            }
          >
            Save connections
          </button>
        </div>
      </section>
    </div>
  )
}
