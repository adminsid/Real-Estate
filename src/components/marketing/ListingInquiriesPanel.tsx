import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MoreHorizontal, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { apiFetch } from '@/utils/api'
import { Pagination } from '@/components/common/Pagination'
import { CRMDialog } from './CRMDialog'
import { CRMInquiryForm, CRMShowingForm } from './CRMInquiryForm'
import { useCRMResource, useCRMSearch } from './useCRMResource'
import type { InquiryContact, InquiryListing, Inquiry, Showing } from './crm-inquiries-types'
import { label } from './crm-types'
import './crm.css'

type Props = {
  listing?: InquiryListing
  contact?: InquiryContact
  startOpen?: boolean
  unqualifiedOnly?: boolean
  mode?: 'inquiries' | 'showings'
}
export function ListingInquiriesPanel({
  listing,
  contact,
  startOpen = false,
  unqualifiedOnly = false,
  mode: requestedMode,
}: Props) {
  const { formatDate, formatDateTime } = useWorkspaceDateTime()
  const [onlyNew, setOnlyNew] = useState(unqualifiedOnly)
  const [localMode, setLocalMode] = useState<'inquiries' | 'showings'>('inquiries')
  const mode = requestedMode || localMode
  const [query, setQuery] = useState(''),
    [page, setPage] = useState(1),
    [archived, setArchived] = useState(false),
    [filters, setFilters] = useState(false),
    [view, setView] = useState('scheduled')
  const [selected, setSelected] = useState<Inquiry | null>(null),
    [menu, setMenu] = useState<Inquiry | null>(null),
    [editing, setEditing] = useState<Showing | null>(null)
  const [form, setForm] = useState<{
    kind: 'inquiry' | 'scheduled' | 'completed'
    row?: Inquiry
  } | null>(startOpen ? { kind: 'inquiry' } : null)
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const search = useCRMSearch(query)
  const params = new URLSearchParams({ page: String(page), q: search })
  if (listing) params.set('listingId', listing.id)
  if (contact) params.set('contactId', contact.id)
  if (mode === 'showings') params.set('view', view)
  else {
    params.set('archived', archived ? '1' : '0')
    if (onlyNew) params.set('qualification', 'unqualified')
  }
  const resource = useCRMResource<{ inquiries?: Inquiry[]; showings?: Showing[]; total: number }>(
    `/api/${mode === 'inquiries' ? 'listing-inquiries' : 'inquiry-showings'}?${params}`
  )
  const rows = resource.data?.inquiries || [],
    appointments = resource.data?.showings || [],
    total = resource.data?.total || 0
  const changeMode = (next: 'inquiries' | 'showings') => {
    setLocalMode(next)
    setPage(1)
    setQuery('')
  }
  const saved = () => {
    setForm(null)
    setEditing(null)
    setSelected(null)
    resource.refresh()
  }
  async function archive(row: Inquiry) {
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/listing-inquiries/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !archived }),
      })
      setMenu(null)
      resource.refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to update inquiry.')
    } finally {
      setBusy(false)
    }
  }
  const review = (row: Inquiry) => (
    <button type="button" className="crm-button !px-2 !py-1.5" onClick={() => setSelected(row)}>
      Review
    </button>
  )
  const more = (row: Inquiry) => (
    <button
      type="button"
      className="crm-icon"
      aria-label={`Inquiry actions for ${row.first_name} ${row.last_name}`}
      onClick={() => setMenu(row)}
    >
      <MoreHorizontal size={17} />
    </button>
  )
  return (
    <section className="crm">
      {!requestedMode && (
        <div className="crm-subnav" aria-label="Property activity views">
          <button
            type="button"
            aria-current={mode === 'inquiries' ? 'page' : undefined}
            onClick={() => changeMode('inquiries')}
          >
            Inquiries
          </button>
          <button
            type="button"
            aria-current={mode === 'showings' ? 'page' : undefined}
            onClick={() => changeMode('showings')}
          >
            Showings
          </button>
        </div>
      )}
      <div className="crm-list-heading">
        <div>
          <h1>{mode === 'inquiries' ? 'Inquiries' : 'Showings'}</h1>
          <p className="crm-caption">
            {mode === 'inquiries'
              ? 'People interested in a property.'
              : 'Appointments and visit outcomes.'}
          </p>
        </div>
        <button
          type="button"
          className="crm-button crm-primary"
          onClick={() => setForm({ kind: mode === 'inquiries' ? 'inquiry' : 'scheduled' })}
        >
          <Plus size={15} />
          {mode === 'inquiries' ? 'Add inquiry' : 'Schedule showing'}
        </button>
      </div>
      {onlyNew && mode === 'inquiries' && (
        <button
          type="button"
          className="crm-button mt-4 !py-1 !text-xs"
          onClick={() => {
            setOnlyNew(false)
            setPage(1)
          }}
        >
          New inquiries
          <X size={12} />
        </button>
      )}
      <div className="crm-toolbar">
        <div className="crm-search">
          <Search size={15} />
          <input
            className="crm-field"
            aria-label={`Search ${mode}`}
            placeholder="Search person or property"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(1)
            }}
          />
        </div>
        {mode === 'showings' ? (
          <select
            aria-label="Showing status"
            className="crm-field !w-auto"
            value={view}
            onChange={(event) => {
              setView(event.target.value)
              setPage(1)
            }}
          >
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="canceled">Canceled</option>
            <option value="no_show">No-shows</option>
            <option value="all">All showings</option>
          </select>
        ) : (
          <button
            type="button"
            className="crm-button"
            aria-expanded={filters}
            onClick={() => setFilters((value) => !value)}
          >
            <SlidersHorizontal size={14} />
            Filters{archived ? ' · 1' : ''}
          </button>
        )}
        <span className="crm-muted ml-auto">
          {total} {total === 1 ? (mode === 'inquiries' ? 'inquiry' : 'showing') : mode}
        </span>
      </div>
      {filters && mode === 'inquiries' && (
        <div className="crm-filters">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={archived}
              onChange={(event) => {
                setArchived(event.target.checked)
                setPage(1)
              }}
            />
            Archived inquiries
          </label>
        </div>
      )}
      {(error || resource.error) && (
        <div className="crm-error" role="alert">
          {error || resource.error}
          <button type="button" className="ml-3 underline" onClick={resource.refresh}>
            Retry
          </button>
        </div>
      )}
      <div className="crm-panel crm-list" aria-busy={resource.loading || resource.refreshing}>
        {(resource.loading || resource.refreshing) && (
          <div className="crm-progress" role="status" aria-label={`Loading ${mode}`} />
        )}
        {mode === 'inquiries' && rows.length > 0 && (
          <>
            <div className="crm-table-shell">
              <table className="crm-table" aria-label="Listing inquiries">
                <colgroup>
                  {!contact && <col />}
                  {!listing && <col />}
                  <col style={{ width: 132 }} />
                  <col style={{ width: 118 }} />
                </colgroup>
                <thead>
                  <tr>
                    {!contact && <th>Person</th>}
                    {!listing && <th>Property</th>}
                    <th>Received</th>
                    <th className="crm-row-actions">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      {!contact && (
                        <td>
                          <button
                            className="crm-name crm-clip text-left"
                            onClick={() => setSelected(row)}
                          >
                            {row.first_name} {row.last_name}
                          </button>
                        </td>
                      )}
                      {!listing && (
                        <td>
                          <Link className="crm-clip text-blue-700" to={`/inventory/listings/${encodeURIComponent(row.listing_id)}`} title={row.listing_address || row.listing_id}>
                            {row.listing_address || `Listing ${row.listing_id}`}
                          </Link>
                        </td>
                      )}
                      <td className="crm-muted">
                        {row.created_at
                          ? formatDate(row.created_at.includes('T')
                                ? row.created_at
                                : row.created_at.replace(' ', 'T') + 'Z')
                          : '—'}
                      </td>
                      <td className="crm-row-actions">
                        <div>
                          {review(row)}
                          {more(row)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="crm-cards">
              {rows.map((row) => (
                <article key={row.id}>
                  <div className="crm-card-top">
                    <div className="crm-card-body">
                      <button
                        type="button"
                        className="crm-name crm-clip text-left"
                        onClick={() => setSelected(row)}
                      >
                        {row.first_name} {row.last_name}
                      </button>
                      <Link className="crm-clip text-blue-700" to={`/inventory/listings/${encodeURIComponent(row.listing_id)}`}>{row.listing_address || `Listing ${row.listing_id}`}</Link>
                    </div>
                    {review(row)}
                    {more(row)}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {mode === 'showings' && appointments.length > 0 && (
          <>
            <div className="crm-table-shell">
              <table className="crm-table" aria-label="Showing appointments">
                <colgroup>
                  <col style={{ width: 170 }} />
                  {!contact && <col />}
                  {!listing && <col />}
                  <col style={{ width: 120 }} />
                  <col style={{ width: 104 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Date & time · ET</th>
                    {!contact && <th>Person</th>}
                    {!listing && <th>Property</th>}
                    <th>Status</th>
                    <th className="crm-row-actions">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <button
                          type="button"
                          className="text-left text-xs"
                          onClick={() => setEditing(row)}
                        >
                          {formatDateTime(row.shown_at, 'America/New_York')}
                        </button>
                      </td>
                      {!contact && (
                        <td>
                          <span className="crm-clip">
                            {row.first_name} {row.last_name}
                          </span>
                        </td>
                      )}
                      {!listing && (
                        <td>
                          <span className="crm-clip" title={row.listing_address}>
                            {row.listing_address}
                          </span>
                        </td>
                      )}
                      <td>
                        <span className="crm-badge">{label(row.status)}</span>
                      </td>
                      <td className="crm-row-actions">
                        <button
                          type="button"
                          className="crm-button !py-1.5"
                          onClick={() => setEditing(row)}
                        >
                          Update
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="crm-cards">
              {appointments.map((row) => (
                <article key={row.id}>
                  <div className="crm-card-top">
                    <div className="crm-card-body">
                      <p className="crm-name">{formatDateTime(row.shown_at, 'America/New_York')} ET</p>
                      <p className="crm-muted crm-clip mt-1">
                        {row.first_name} {row.last_name} · {row.listing_address}
                      </p>
                    </div>
                    <button type="button" className="crm-button" onClick={() => setEditing(row)}>
                      Update
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {!resource.loading && total === 0 && (
          <div className="crm-empty">
            {mode === 'inquiries' ? 'No matching inquiries.' : 'No matching showings.'}
          </div>
        )}
        <Pagination
          page={page}
          totalPages={Math.max(1, Math.ceil(total / 25))}
          totalItems={total}
          pageSize={25}
          onPageChange={setPage}
        />
      </div>
      {selected && (
        <InquiryDrawer
          row={selected}
          onClose={() => setSelected(null)}
          onSchedule={() => {
            setForm({ kind: 'scheduled', row: selected })
            setSelected(null)
          }}
          onUpdate={(showing) => {
            setEditing(showing)
            setSelected(null)
          }}
          onPromoted={saved}
        />
      )}
      {menu && (
        <CRMDialog
          title={`Inquiry actions for ${menu.first_name}`}
          busy={busy}
          onClose={() => setMenu(null)}
        >
          <div className="crm-stack">
            <button
              type="button"
              className="crm-button justify-start"
              onClick={() => {
                setForm({ kind: 'scheduled', row: menu })
                setMenu(null)
              }}
            >
              Schedule showing
            </button>
            <button
              type="button"
              className="crm-button justify-start"
              onClick={() => {
                setForm({ kind: 'completed', row: menu })
                setMenu(null)
              }}
            >
              Record completed showing
            </button>
            <Link className="crm-button justify-start" to={`/marketing/crm/${menu.contact_id}`}>
              Open contact profile
            </Link>
            <button
              disabled={busy}
              type="button"
              className="crm-button justify-start"
              onClick={() => void archive(menu)}
            >
              {archived ? 'Restore inquiry' : 'Archive inquiry'}
            </button>
          </div>
        </CRMDialog>
      )}
      {form && (
        <CRMInquiryForm
          attendeeRole={form.row?.attendee_role}
          kind={form.kind}
          contact={
            form.row
              ? {
                  id: form.row.contact_id,
                  first_name: form.row.first_name,
                  last_name: form.row.last_name,
                }
              : contact
          }
          listing={form.row ? { id: form.row.listing_id, name: form.row.listing_address } : listing}
          onClose={() => setForm(null)}
          onSaved={saved}
        />
      )}
      {editing && (
        <CRMShowingForm showing={editing} onClose={() => setEditing(null)} onSaved={saved} />
      )}
    </section>
  )
}

function InquiryDrawer({
  row,
  onClose,
  onSchedule,
  onUpdate,
  onPromoted,
}: {
  row: Inquiry
  onClose: () => void
  onSchedule: () => void
  onUpdate: (showing: Showing) => void
  onPromoted: () => void
}) {
  const { formatDateTime } = useWorkspaceDateTime()
  const visits = useCRMResource<{ showings: Showing[] }>(
    `/api/listing-inquiries/${encodeURIComponent(row.id)}/showings`
  )
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  return (
    <CRMDialog title={`${row.first_name} ${row.last_name}`} drawer onClose={onClose} busy={busy}>
      <Link
        to={`/inventory/listings/${row.listing_id}`}
        className="block text-sm text-blue-700 mb-5"
      >
        {row.listing_address || `Listing ${row.listing_id}`}
      </Link>
      <div className="flex gap-2">
        <button type="button" className="crm-button crm-primary" onClick={onSchedule}>
          Schedule showing
        </button>
        <Link className="crm-button" to={`/marketing/crm/${row.contact_id}`}>
          Contact profile
        </Link>
      </div>
      <section className="crm-detail-section">
        <h3>Visits</h3>
        {visits.loading && (
          <div className="crm-progress" role="status" aria-label="Loading visits" />
        )}
        {visits.error && (
          <p role="alert" className="crm-error">
            {visits.error}
          </p>
        )}
        {visits.data?.showings.length === 0 && <p className="crm-muted">No visits yet.</p>}
        {visits.data?.showings.map((visit) => (
          <div key={visit.id} className="crm-activity flex justify-between gap-3">
            <div>
              <p>{formatDateTime(visit.shown_at, 'America/New_York')} ET</p>
              <span className="crm-muted">{visit.status.replace('_', ' ')}</span>
              {visit.feedback && <p className="mt-2 text-gray-500">{visit.feedback}</p>}
            </div>
            <button
              type="button"
              className="crm-button self-start !py-1"
              onClick={() =>
                onUpdate({
                  ...visit,
                  first_name: row.first_name,
                  last_name: row.last_name,
                  listing_address: row.listing_address,
                  contact_id: row.contact_id,
                  listing_id: row.listing_id,
                })
              }
            >
              Update
            </button>
          </div>
        ))}
      </section>
      {row.lifecycle_stage === 'inquiry' && (
        <div className="crm-detail-section">
          <button
            type="button"
            className="crm-button"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await apiFetch('/api/contacts/promote-inquiry', {
                  method: 'POST',
                  body: JSON.stringify({ contactId: row.contact_id, targetStage: 'lead' }),
                })
                visits.refresh()
                onPromoted()
              } catch (error) {
                setError(error instanceof Error ? error.message : 'Unable to update contact.')
              } finally {
                setBusy(false)
              }
            }}
          >
            Move contact to Leads
          </button>
          {error && (
            <p role="alert" className="crm-error">
              {error}
            </p>
          )}
        </div>
      )}
    </CRMDialog>
  )
}
