import type { ContactLaunch } from '@/components/marketing/CRMContactLinks'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Download, MoreHorizontal, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { CheckCircle2, Users } from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { confirmAction } from '@/lib/feedback'
import { Pagination } from '@/components/common/Pagination'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { getLocalDateString } from '@/utils/date'
import { CRMWorkspaceHeader } from '@/components/marketing/CRMWorkspaceHeader'
import { CRMContactsList } from '@/components/marketing/CRMContactsList'
import { CRMContactDrawer } from '@/components/marketing/CRMContactDrawer'
import { CRMContactActions } from '@/components/marketing/CRMContactActions'
import { CRMContactForm } from '@/components/marketing/CRMContactForm'
import { CRMActivityForm } from '@/components/marketing/CRMActivityForm'
import { CRMFollowUpDialog } from '@/components/marketing/CRMFollowUpDialog'
import { CRMTagFilter } from '@/components/marketing/CRMTagFilter'
import { CRMSavedViews } from '@/components/marketing/CRMSavedViews'
import { CRMBulkTags } from '@/components/marketing/CRMBulkTags'
import { CRMTagManager } from '@/components/marketing/CRMTagManager'
import { useCRMResource, useCRMSearch } from '@/components/marketing/useCRMResource'
import {
  CONTACT_VIEWS,
  label,
  type Contact,
  type ContactView,
  type CRMArea,
} from '@/components/marketing/crm-types'
import '@/components/marketing/crm.css'

const ListingActivity = lazy(() =>
  import('@/components/marketing/ListingInquiriesPanel').then((module) => ({
    default: module.ListingInquiriesPanel,
  }))
)
const ConvertToDeal = lazy(() =>
  import('@/components/marketing/ConvertToDealModal').then((module) => ({
    default: module.ConvertToDealModal,
  }))
)
type Stats = { overdue: number; needsFollowUp: number; inquiries: number }
type Owner = { id: string; name: string; role: string }
const stages = [
  'buyer',
  'seller',
  'both',
  'tenant',
  'landlord',
  'referral',
  'vendor',
  'agent',
  'other',
]

export function CRMPage() {
  const { user, can } = useAuth()
  const allowExport = user?.role === 'admin' || (user?.role === 'broker' && can('crm','export'))
  const management = ['admin', 'broker'].includes(user?.role || '')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const oldTab = params.get('tab')
  const requestedArea = params.get('area')
  const area: CRMArea = ['today', 'contacts', 'inquiries', 'showings'].includes(requestedArea || '')
    ? (requestedArea as CRMArea)
    : oldTab === 'inquiries'
      ? 'inquiries'
      : CONTACT_VIEWS.some((view) => view.id === oldTab)
        ? 'contacts'
        : 'today'
  const requestedView = params.get('view') || oldTab
  const view: ContactView = CONTACT_VIEWS.some((item) => item.id === requestedView)
    ? (requestedView as ContactView)
    : 'leads'
  const [bulkTags, setBulkTags] = useState<'add' | 'remove' | null>(null)
  const [tagManager, setTagManager] = useState(false)
  const [query, setQuery] = useState(params.get('q') || '')
  const search = useCRMSearch(query)
  const [filters, setFilters] = useState(false),
    [selected, setSelected] = useState<Set<string>>(new Set())
  const [drawer, setDrawer] = useState<Contact | null>(null),
    [menu, setMenu] = useState<Contact | null>(null),
    [editing, setEditing] = useState<string | true | null>(null)
  const [launch, setLaunch] = useState<ContactLaunch|null>(null)
  const [logging, setLogging] = useState<Contact | null>(null),
    [converting, setConverting] = useState<Contact | null>(null)
  const [followUp, setFollowUp] = useState<{
    contact: Contact
    mode: 'complete' | 'reschedule'
  } | null>(null)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [assignee, setAssignee] = useState('')
  const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1)
  const action = params.get('action') || (area === 'today' ? 'due' : '')
  const patch = (values: Record<string, string>, reset = true) =>
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.set('area', area)
      if (area === 'contacts') next.set('view', view)
      next.delete('tab')
      next.delete('qualification')
      if (reset) next.delete('page')
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    })
  const changeArea = (next: CRMArea) => {
    setQuery('')
    patch({
      area: next,
      action: '',
      q: '',
      archived: '',
      type: '',
      budget_bracket: '',
      has_phone: '',
      has_email: '',
      has_full_name: '',
      has_address: '',
      has_source: '',
      restricted: '',
      tags: '',
      tag_mode: '',
      show_tags: '',
    })
    setDrawer(null)
  }
  const request = new URLSearchParams({
    page: String(page),
    limit: '20',
    compact: '1',
    lifecycle_stage: area === 'today' ? 'today' : view,
    action,
    client_date: getLocalDateString(),
    is_archived: params.get('archived') === '1' ? '1' : '0',
  })
  if (search) request.set('q', search)
  for (const name of [
    'type',
    'budget_bracket',
    'assigned_to',
    'tags',
    'tag_mode',
    'has_phone',
    'has_email',
    'has_full_name',
    'has_address',
    'has_source',
    'restricted',
  ]) {
    const value = params.get(name)
    if (value) request.set(name, value)
  }
  if (params.get('show_tags') === '1') request.set('include_tags', '1')
  const activeList = area === 'today' || area === 'contacts'
  const contacts = useCRMResource<{ contacts: Contact[]; total: number }>(
    activeList ? `/api/contacts?${request}` : null
  )
  const counts = useCRMResource<Stats>(area === 'today' ? `/api/contacts/stats?${request}` : null)
  const owners = useCRMResource<Owner[]>(
    management && (filters || selected.size > 0) ? '/api/contacts/tools/users' : null
  )
  const rows = contacts.data?.contacts || [],
    total = contacts.data?.total || 0
  const filterCount = [
    'type',
    'budget_bracket',
    'assigned_to',
    'archived',
    'action',
    'has_phone',
    'has_email',
    'has_full_name',
    'has_address',
    'has_source',
    'restricted',
  ].filter((name) => params.has(name)).length
  const filterKey = [
    area,
    view,
    search,
    action,
    params.get('type'),
    params.get('budget_bracket'),
    params.get('assigned_to'),
    params.get('archived'),
    params.get('tags'),
    params.get('tag_mode'),
    params.get('has_phone'),
    params.get('has_email'),
    params.get('has_full_name'),
    params.get('has_address'),
    params.get('has_source'),
    params.get('restricted'),
  ].join(':')
  useEffect(() => {
    setSelected(new Set())
    setError('')
    setDrawer(null)
  }, [filterKey])
  useEffect(() => {
    const q = params.get('q') || ''
    setQuery(q)
  }, [params.get('q')])
  const changed = () => {
    contacts.refresh()
    setSelected(new Set())
    setDrawer(null)
    setMenu(null)
    setEditing(null)
    setLogging(null)
    setLaunch(null)
    setFollowUp(null)
  }
  const select = (id: string, checked: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  const schedule = (contact: Contact, mode: 'complete' | 'reschedule') => {
    setDrawer(null)
    setFollowUp({ contact, mode })
  }
  async function mutate(path: string, body: object, method = 'POST') {
    setBusy(true)
    setError('')
    try {
      await apiFetch(path, { method, body: JSON.stringify(body) })
      changed()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save changes.')
    } finally {
      setBusy(false)
    }
  }
  async function exportContacts(selection = false) {
    setBusy(true)
    setError('')
    try {
      const data = await apiFetch<{ csv: string; filename: string }>('/api/contacts/bulk/export', {
        method: 'POST',
        body: JSON.stringify(
          selection ? { contactIds: [...selected] } : Object.fromEntries(request)
        ),
      })
      const url = URL.createObjectURL(new Blob([data.csv], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.download = data.filename
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to export contacts.')
    } finally {
      setBusy(false)
    }
  }
  function act(action: Parameters<Parameters<typeof CRMContactActions>[0]['onAction']>[0]) {
    if (!menu) return
    const contact = menu
    setMenu(null)
    if (action === 'open') setDrawer(contact)
    else if (action === 'edit') setEditing(contact.id)
    else if (action === 'log') setLogging(contact)
    else if (action === 'schedule' || action === 'complete')
      schedule(contact, action === 'complete' ? 'complete' : 'reschedule')
    else if (action === 'convert') setConverting(contact)
    else if (action === 'archive')
      void mutate('/api/contacts/batch-archive', {
        contactIds: [contact.id],
        isArchived: !contact.is_archived,
      })
    else {
      void confirmAction(`Delete ${contact.first_name} ${contact.last_name}?`).then((ok) => {
        if (ok) void mutate(`/api/contacts/${contact.id}`, {}, 'DELETE')
      })
    }
  }
  return (
    <Layout title="CRM">
      <div className="crm">
        <CRMWorkspaceHeader area={area} onChange={changeArea} />
        {area === 'inquiries' || area === 'showings' ? (
          <Suspense
            fallback={<div className="crm-progress" role="status" aria-label="Loading activity" />}
          >
            <ListingActivity
              key={`${area}:${params.get('qualification')}`}
              mode={area}
              unqualifiedOnly={params.get('qualification') === 'unqualified'}
            />
          </Suspense>
        ) : (
          <>
            <div className="crm-list-heading">
              <div>
                <h1>{area === 'today' ? 'Today' : 'Contacts'}</h1>
                <p className="crm-caption">
                  {area === 'today'
                    ? 'Follow-ups that need your attention.'
                    : 'People and client relationships.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {user?.directoryEnabled && <button type="button" className="crm-button" onClick={() => navigate('/contacts')}>Address book</button>}
                <details className="crm-menu">
                  <summary className="crm-icon" aria-label="Contact tools">
                    <MoreHorizontal size={19} />
                  </summary>
                  <div className="crm-menu-content">
                    {allowExport && <button type="button" onClick={() => void exportContacts()}>
                      Export CSV
                    </button>}
                    {management && (
                      <button type="button" onClick={() => setTagManager(true)}>
                        Manage tags
                      </button>
                    )}
                    {user?.directoryEnabled && (user.role === 'admin' || can('crm','write')) && !(area === 'contacts' && view === 'deal_contacts') && (
                      <button type="button" onClick={() => navigate('/contacts?import=1')}>
                        Import CSV or vCard
                      </button>
                    )}
                  </div>
                </details>
                <button
                  type="button"
                  className="crm-button crm-primary"
                  onClick={() =>
                    area === 'contacts' && view === 'deal_contacts'
                      ? navigate('/transactions')
                      : setEditing(true)
                  }
                >
                  <Plus size={15} />
                  {area === 'contacts' && view === 'deal_contacts' ? 'Open deals' : 'Add contact'}
                </button>
              </div>
            </div>
            {area === 'today' && (
              <div className="mt-5 flex flex-wrap items-center gap-5 text-sm">
                <button
                  type="button"
                  className={action === 'overdue' ? 'font-semibold text-red-700' : 'text-gray-500'}
                  onClick={() =>
                    patch({ area: 'today', action: action === 'overdue' ? 'due' : 'overdue' })
                  }
                >
                  Overdue{' '}
                  <span className="ml-1 font-semibold tabular-nums">
                    {counts.data?.overdue ?? '—'}
                  </span>
                </button>
                <button
                  type="button"
                  className={action === 'today' ? 'font-semibold text-blue-700' : 'text-gray-500'}
                  onClick={() =>
                    patch({ area: 'today', action: action === 'today' ? 'due' : 'today' })
                  }
                >
                  Today{' '}
                  <span className="ml-1 font-semibold tabular-nums">
                    {counts.data?.needsFollowUp ?? '—'}
                  </span>
                </button>
              </div>
            )}
            <div className="crm-toolbar">
              {area === 'contacts' && (
                <select
                  className="crm-field !w-auto font-medium"
                  aria-label="Contact view"
                  value={view}
                  onChange={(event) =>
                    patch({ area: 'contacts', view: event.target.value, action: '', archived: '' })
                  }
                >
                  {CONTACT_VIEWS.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              )}
              <div className="crm-search">
                <Search size={15} />
                <input
                  aria-label="Search contacts"
                  maxLength={200}
                  className="crm-field"
                  placeholder="Search contacts or tags"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    patch({ q: event.target.value })
                    setSelected(new Set())
                  }}
                />
              </div>
              <button
                type="button"
                className="crm-button"
                aria-expanded={filters}
                onClick={() => setFilters((value) => !value)}
              >
                <SlidersHorizontal size={14} />
                Filters{filterCount ? ` · ${filterCount}` : ''}
              </button>
              <CRMTagFilter params={params} onChange={patch} />
              <CRMSavedViews
                params={params}
                onApply={(filters) => {
                  setQuery(filters.q || '')
                  setParams(new URLSearchParams(filters))
                  setDrawer(null)
                }}
              />
              <span className="crm-muted ml-auto">
                {contacts.loading ? '' : `${total} ${total === 1 ? 'contact' : 'contacts'}`}
              </span>
            </div>
            {filters && (
              <div className="crm-filters">
                <label>
                  Follow-up
                  <select
                    className="crm-field"
                    value={action}
                    onChange={(event) => patch({ action: event.target.value })}
                  >
                    <option value="">All</option>
                    <option value="due">All due</option>
                    <option value="overdue">Overdue</option>
                    <option value="today">Today</option>
                    <option value="no_next_action">No next action</option>
                    <option value="uncontacted">No contact logged</option>
                    <option value="qualified">Qualified</option>
                  </select>
                </label>
                <label>
                  Role
                  <select
                    className="crm-field"
                    value={params.get('type') || ''}
                    onChange={(event) => patch({ type: event.target.value })}
                  >
                    <option value="">All roles</option>
                    {stages.map((type) => (
                      <option value={type} key={type}>
                        {label(type)}
                      </option>
                    ))}
                  </select>
                </label>
                {management && (
                  <label>
                    Assigned agent
                    <select
                      className="crm-field"
                      value={params.get('assigned_to') || ''}
                      onChange={(event) => patch({ assigned_to: event.target.value })}
                    >
                      <option value="">All agents</option>
                      <option value="unassigned">Unassigned</option>
                      {owners.data?.map((owner) => (
                        <option key={owner.id} value={owner.id}>
                          {owner.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Budget
                  <select
                    className="crm-field"
                    value={params.get('budget_bracket') || ''}
                    onChange={(event) => patch({ budget_bracket: event.target.value })}
                  >
                    <option value="">All budgets</option>
                    <option value="under_500k">Under $500k</option>
                    <option value="500k_1m">$500k–$1M</option>
                    <option value="1m_2m">$1M–$2M</option>
                    <option value="2m_plus">$2M+</option>
                  </select>
                </label>
                <label>
                  Phone number
                  <select
                    className="crm-field"
                    value={params.get('has_phone') || ''}
                    onChange={(event) => patch({ has_phone: event.target.value })}
                  >
                    <option value="">Any</option>
                    <option value="yes">Has phone</option>
                    <option value="no">Missing phone</option>
                  </select>
                </label>
                <label>
                  Email address
                  <select
                    className="crm-field"
                    value={params.get('has_email') || ''}
                    onChange={(event) => patch({ has_email: event.target.value })}
                  >
                    <option value="">Any</option>
                    <option value="yes">Has email</option>
                    <option value="no">Missing email</option>
                  </select>
                </label>
                <label>
                  Full name
                  <select
                    className="crm-field"
                    value={params.get('has_full_name') || ''}
                    onChange={(event) => patch({ has_full_name: event.target.value })}
                  >
                    <option value="">Any</option>
                    <option value="yes">Has first &amp; last name</option>
                    <option value="no">Missing first or last</option>
                  </select>
                </label>
                <label>
                  Mailing address
                  <select
                    className="crm-field"
                    value={params.get('has_address') || ''}
                    onChange={(event) => patch({ has_address: event.target.value })}
                  >
                    <option value="">Any</option>
                    <option value="yes">Has address</option>
                    <option value="no">Missing address</option>
                  </select>
                </label>
                <label>
                  Source
                  <select
                    className="crm-field"
                    value={params.get('has_source') || ''}
                    onChange={(event) => patch({ has_source: event.target.value })}
                  >
                    <option value="">Any</option>
                    <option value="yes">Has source</option>
                    <option value="no">Missing source</option>
                  </select>
                </label>
                <label>
                  Restrictions (DNC)
                  <select
                    className="crm-field"
                    value={params.get('restricted') || ''}
                    onChange={(event) => patch({ restricted: event.target.value })}
                  >
                    <option value="">Any</option>
                    <option value="none">No restrictions</option>
                    <option value="any">Any restriction</option>
                    <option value="call">Call blocked</option>
                    <option value="sms">Text blocked</option>
                    <option value="email">Email blocked</option>
                    <option value="mail">Mail blocked</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 self-end !mb-2">
                  <input
                    type="checkbox"
                    checked={params.get('archived') === '1'}
                    onChange={(event) => patch({ archived: event.target.checked ? '1' : '' })}
                  />
                  Archived contacts
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={params.get('show_tags') === '1'}
                    onChange={(event) =>
                      patch({ show_tags: event.target.checked ? '1' : '' }, false)
                    }
                  />
                  Show tags in table
                </label>
              </div>
            )}
            {filterCount > 0 && (
              <div className="mb-4 flex flex-wrap gap-2">
                {[
                  'action',
                  'type',
                  'assigned_to',
                  'budget_bracket',
                  'has_phone',
                  'has_email',
                  'has_full_name',
                  'has_address',
                  'has_source',
                  'restricted',
                  'archived',
                ]
                  .filter((name) => params.get(name))
                  .map((name) => {
                    const val = params.get(name) || ''
                    const chipText =
                      name === 'assigned_to'
                        ? owners.data?.find((owner) => owner.id === val)?.name || 'Assigned agent'
                        : name === 'archived'
                          ? 'Archived'
                          : name === 'has_phone'
                            ? val === 'yes'
                              ? 'Has phone'
                              : 'Missing phone'
                            : name === 'has_email'
                              ? val === 'yes'
                                ? 'Has email'
                                : 'Missing email'
                              : name === 'has_full_name'
                                ? val === 'yes'
                                  ? 'Full name'
                                  : 'Incomplete name'
                                : name === 'has_address'
                                  ? val === 'yes'
                                    ? 'Has address'
                                    : 'Missing address'
                                  : name === 'has_source'
                                    ? val === 'yes'
                                      ? 'Has source'
                                      : 'Missing source'
                                    : name === 'restricted'
                                      ? val === 'any'
                                        ? 'Has restrictions'
                                        : val === 'none'
                                          ? 'No restrictions'
                                          : `${label(val)} restricted`
                                      : label(val)
                    return (
                      <button
                        className="crm-button !py-1 !text-xs"
                        type="button"
                        key={name}
                        onClick={() => patch({ [name]: '' })}
                      >
                        {chipText}
                        <X size={12} />
                      </button>
                    )
                  })}
              </div>
            )}
            {selected.size > 0 && (
              <div className="crm-panel mb-4 flex flex-wrap items-center gap-2 p-3">
                <span className="text-xs font-medium mr-2">{selected.size} selected</span>
                {allowExport && <button
                  className="crm-button !py-1.5"
                  disabled={busy}
                  onClick={() => void exportContacts(true)}
                >
                  <Download size={13} />
                  Export
                </button>}
                <button
                  className="crm-button !py-1.5"
                  disabled={busy}
                  onClick={() =>
                    void mutate('/api/contacts/batch-archive', {
                      contactIds: [...selected],
                      isArchived: params.get('archived') !== '1',
                    })
                  }
                >
                  {params.get('archived') === '1' ? 'Restore' : 'Archive'}
                </button>
                <button
                  type="button"
                  className="crm-button !py-1.5"
                  disabled={busy}
                  onClick={() => setBulkTags('add')}
                >
                  Add tags
                </button>
                <button
                  type="button"
                  className="crm-button !py-1.5"
                  disabled={busy}
                  onClick={() => setBulkTags('remove')}
                >
                  Remove tags
                </button>
                {management && (
                  <>
                    <select
                      className="crm-field !w-auto !py-1.5"
                      aria-label="Assign selected contacts"
                      value={assignee}
                      onChange={(event) => setAssignee(event.target.value)}
                    >
                      <option value="">Assign to…</option>
                      {owners.data?.map((owner) => (
                        <option value={owner.id} key={owner.id}>
                          {owner.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className="crm-button !py-1.5"
                      disabled={busy || !assignee}
                      onClick={() =>
                        void mutate('/api/contacts/bulk/assign', {
                          contactIds: [...selected],
                          assignedTo: assignee,
                        })
                      }
                    >
                      Assign
                    </button>
                  </>
                )}
                <button
                  className="crm-button !py-1.5 text-red-700"
                  disabled={busy}
                  onClick={() => {
                    void confirmAction(`Delete ${selected.size} selected contacts?`).then((ok) => {
                      if (ok) void mutate('/api/contacts/bulk/delete', { contactIds: [...selected] })
                    })
                  }}
                >
                  Delete
                </button>
                <button
                  className="crm-icon ml-auto"
                  aria-label="Clear selection"
                  onClick={() => setSelected(new Set())}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {(error || contacts.error) && (
              <div className="crm-error" role="alert">
                {error || contacts.error}
                <button type="button" className="underline ml-3" onClick={contacts.refresh}>
                  Retry
                </button>
              </div>
            )}
            <div className="crm-panel crm-list" aria-busy={contacts.loading || contacts.refreshing}>
              {(contacts.loading || contacts.refreshing) && (
                <div className="crm-progress" role="status" aria-label="Loading contacts" />
              )}
              {rows.length > 0 && (
                <CRMContactsList
                  contacts={rows}
                  showTags={params.get('show_tags') === '1'}
                  today={area === 'today'}
                  view={view}
                  management={management}
                  selected={selected}
                  onSelect={select}
                  onSelectAll={(checked) =>
                    setSelected((previous) => {
                      const next = new Set(previous)
                      for (const row of rows) {
                        if (checked) next.add(row.id)
                        else next.delete(row.id)
                      }
                      return next
                    })
                  }
                  onLaunch={setLaunch}
                  onOpen={setDrawer}
                  onMore={setMenu}
                  onComplete={(contact) => schedule(contact, 'complete')}
                />
              )}
              {!contacts.loading && rows.length === 0 && (
                <div className="p-4">
                  {area === 'today' ? (
                    <EmptyState
                      icon={CheckCircle2}
                      tone="done"
                      title="You're all caught up on follow-ups"
                      description="No overdue or due-today client follow-ups right now."
                      ctaLabel="View all contacts"
                      onCTA={() => patch({ area: 'contacts', action: '' })}
                      secondaryCtaLabel="Add a client"
                      onSecondaryCTA={() => setEditing(true)}
                    />
                  ) : query || filterCount > 0 ? (
                    <EmptyState
                      icon={Search}
                      tone="filtered"
                      title="No contacts match your filters"
                      description="Clear your search or filters to see your full client list."
                      ctaLabel="Clear filters"
                      onCTA={() =>
                        patch({
                          q: '',
                          type: '',
                          budget_bracket: '',
                          assigned_to: '',
                          archived: '',
                          tags: '',
                          has_phone: '',
                          has_email: '',
                          has_full_name: '',
                          has_address: '',
                          has_source: '',
                          restricted: '',
                        })
                      }
                    />
                  ) : (
                    <EmptyState
                      icon={Users}
                      title="Start building your CRM"
                      description="Keep every buyer, seller, and lead organized with follow-up reminders and deal history."
                      highlights={[
                        'Daily Today follow-up queue',
                        'Linked to listings & deals',
                        'Import contacts in seconds',
                      ]}
                      ctaLabel="Add your first contact"
                      onCTA={() => setEditing(true)}
                      secondaryCtaLabel={
                        user?.directoryEnabled ? 'Import from Address Book' : undefined
                      }
                      secondaryHref={
                        user?.directoryEnabled ? '/contacts?import=1' : undefined
                      }
                    />
                  )}
                </div>
              )}
              <Pagination
                page={page}
                totalPages={Math.max(1, Math.ceil(total / 20))}
                totalItems={total}
                pageSize={20}
                onPageChange={(value) => patch({ page: String(value) }, false)}
              />
            </div>
          </>
        )}
        {tagManager && <CRMTagManager onClose={() => setTagManager(false)} />}
        {bulkTags && (
          <CRMBulkTags
            ids={[...selected]}
            mode={bulkTags}
            onClose={() => setBulkTags(null)}
            onSaved={() => {
              setBulkTags(null)
              changed()
            }}
          />
        )}
        {drawer && (
          <CRMContactDrawer
            contact={drawer}
            onLaunch={setLaunch}
            onClose={() => setDrawer(null)}
            onEdit={(contact) => {
              setDrawer(null)
              setEditing(contact.id)
            }}
            onLog={(contact) => {
              setDrawer(null)
              setLogging(contact)
            }}
            onSchedule={(contact) => schedule(contact, 'reschedule')}
            onComplete={(contact) => schedule(contact, 'complete')}
          />
        )}
        {menu && <CRMContactActions contact={menu} onClose={() => setMenu(null)} onAction={act} />}
        {editing && (
          <CRMContactForm
            contactId={editing === true ? undefined : editing}
            stage={
              area === 'contacts' && view === 'active_clients'
                ? 'active_client'
                : area === 'contacts' && view === 'sphere'
                  ? 'past_client'
                  : 'lead'
            }
            management={management}
            onClose={() => setEditing(null)}
            onSaved={changed}
          />
        )}
        {logging && (
          <CRMActivityForm
            contactId={logging.id}
            initialChannel={launch?.id===logging.id?launch.channel:undefined}
            onClose={() => setLogging(null)}
            onSaved={changed}
          />
        )}
        {followUp && (
          <CRMFollowUpDialog
            contact={followUp.contact}
            mode={followUp.mode}
            onClose={() => setFollowUp(null)}
            onSaved={changed}
          />
        )}
        {converting && (
          <Suspense fallback={null}>
            <ConvertToDeal
              contact={converting}
              isOpen
              onClose={() => setConverting(null)}
              onSuccess={() => {
                setConverting(null)
                changed()
              }}
            />
          </Suspense>
        )}
      </div>
    </Layout>
  )
}
