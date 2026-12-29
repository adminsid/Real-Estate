import { CRMContactLinks, type ContactLaunch } from '@/components/marketing/CRMContactLinks'
import { ConnectAccess } from '@/components/marketing/ConnectAccess'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import {RelatedProjects} from '../operations/RelatedProjects'
import { CRMContactTags } from '@/components/marketing/CRMContactTags'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Calendar, MoreHorizontal } from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { confirmAction } from '@/lib/feedback'
import { RelatedContacts } from '@/components/next/RelatedContacts'
import { apiFetch } from '@/utils/api'
import { useAuth } from '@/context/AuthContext'
import { CRMContactForm } from '@/components/marketing/CRMContactForm'
import { CRMActivityForm } from '@/components/marketing/CRMActivityForm'
import { CRMFollowUpDialog } from '@/components/marketing/CRMFollowUpDialog'
import { CRMContactActions } from '@/components/marketing/CRMContactActions'
import { CRMPropertyInquiries } from '@/components/marketing/CRMPropertyInquiries'
import { ContactFacts } from '@/components/marketing/CRMContactDrawer'
import { followUpDate } from '@/components/marketing/CRMContactsList'
import { useCRMResource } from '@/components/marketing/useCRMResource'
import { label, type Activity, type ContactDetail } from '@/components/marketing/crm-types'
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
type ProfileTab = 'overview' | 'activity' | 'related' | 'connect'
export function CRMContactDetailPage() {
  const { formatDate, formatDateTime } = useWorkspaceDateTime()
  const { id } = useParams<{ id: string }>(),
    navigate = useNavigate(),
    [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const management = ['admin', 'broker'].includes(user?.role || '')
  const requested = params.get('tab')
  const tab: ProfileTab =
    params.get('activity') === 'log' || requested === 'activity'
      ? 'activity'
      : ['related', 'records', 'listings'].includes(requested || '')
        ? 'related'
        : requested === 'connect'
          ? 'connect'
          : 'overview'
  const overview = useCRMResource<ContactDetail>(id ? `/api/contacts/${id}?section=overview` : null)
  const activity = useCRMResource<ContactDetail>(
    id && tab === 'activity' ? `/api/contacts/${id}?section=activity` : null
  )
  const related = useCRMResource<ContactDetail>(
    id && tab === 'related' ? `/api/contacts/${id}?section=related` : null
  )
  const [permissionsOpen, setPermissionsOpen] = useState(false),
    [propertyActivity, setPropertyActivity] = useState(false)
  const permissions = useCRMResource<ContactDetail>(
    id && permissionsOpen ? `/api/contacts/${id}?section=permissions` : null
  )
  const [editing, setEditing] = useState(false),
    [logging, setLogging] = useState<Activity | true | null>(
      params.get('activity') === 'log' ? true : null
    ),
    [menu, setMenu] = useState(false),
    [converting, setConverting] = useState(false)
  const [followUp, setFollowUp] = useState<'complete' | 'reschedule' | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('')
  const [launch,setLaunch]=useState<ContactLaunch|null>(null)
  const c = overview.data?.contact
  const fullName = c ? `${c.first_name} ${c.last_name}` : 'Contact'
  useEffect(() => {
    setPermissionsOpen(false)
    setPropertyActivity(false)
    setEditing(false)
    setMenu(false)
    setConverting(false)
    setFollowUp(null)
    setError('')
    setNotice('')
  }, [id])
  const changeTab = (next: ProfileTab) =>
    setParams(
      (current) => {
        const p = new URLSearchParams(current)
        p.set('tab', next)
        p.delete('activity')
        return p
      },
      { replace: true }
    )
  const saved = () => {
    overview.refresh()
    setEditing(false)
    setLogging(null)
    setLaunch(null)
    setFollowUp(null)
    setMenu(false)
    setNotice('Saved')
    if (params.has('activity')) changeTab('activity')
  }
  async function removeActivity(record: Activity) {
    if (!id || !(await confirmAction('Delete this activity?'))) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/contacts/${id}/activities/${record.id}`, { method: 'DELETE' })
      saved()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to delete activity.')
    } finally {
      setBusy(false)
    }
  }
  async function act(action: Parameters<Parameters<typeof CRMContactActions>[0]['onAction']>[0]) {
    setMenu(false)
    if (!c) return
    if (action === 'open') return
    if (action === 'edit') {
      setEditing(true)
      return
    }
    if (action === 'log') {
      setLogging(true)
      return
    }
    if (action === 'schedule' || action === 'complete') {
      setFollowUp(action === 'complete' ? 'complete' : 'reschedule')
      return
    }
    if (action === 'convert') {
      setConverting(true)
      return
    }
    if (action === 'delete' && !(await confirmAction(`Delete ${fullName}?`))) return
    setBusy(true)
    setError('')
    try {
      if (action === 'delete') {
        await apiFetch(`/api/contacts/${c.id}`, { method: 'DELETE' })
        overview.refresh()
        navigate('/marketing/crm?area=contacts&view=all')
      } else {
        await apiFetch('/api/contacts/batch-archive', {
          method: 'POST',
          body: JSON.stringify({ contactIds: [c.id], isArchived: !c.is_archived }),
        })
        saved()
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to update contact.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Layout title="CRM">
      <div className="crm mx-auto max-w-5xl">
        <button
          type="button"
          className="mb-5 flex items-center gap-2 text-xs text-gray-500"
          onClick={() =>
            window.history.state?.idx > 0
              ? navigate(-1)
              : navigate('/marketing/crm?area=contacts&view=all')
          }
        >
          <ArrowLeft size={14} />
          Contacts
        </button>
        {overview.loading && (
          <div className="crm-progress" role="status" aria-label="Loading profile" />
        )}
        {(overview.error || error) && (
          <div className="crm-error" role="alert">
            {overview.error || error}
            <button type="button" className="ml-3 underline" onClick={overview.refresh}>
              Retry
            </button>
          </div>
        )}
        {c && (
          <>
            <div className="crm-list-heading crm-profile-heading">
              <div className="min-w-0">
                <h1 className="break-words">{fullName}</h1>
                <p className="crm-caption">
                  {c.source === 'deal_outline' && c.lifecycle_stage === 'lead'
                    ? 'Deal contact'
                    : label(c.lifecycle_stage)}
                  {c.assigned_to_name ? ` · ${c.assigned_to_name}` : ''}
                  {user?.directoryEnabled && !c.is_archived && <button type="button" className="ml-2 underline" onClick={()=>navigate('/contacts?contact='+encodeURIComponent(c.id))}>Address book</button>}
                </p>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                <CRMContactLinks contact={c} onLaunch={setLaunch} />
                <button
                  type="button"
                  className="crm-icon"
                  aria-label="Contact actions"
                  onClick={() => setMenu(true)}
                >
                  <MoreHorizontal size={19} />
                </button>
              </div>
            </div>
            <nav className="crm-subnav" aria-label="Contact sections">
              {(['overview', 'activity', 'connect', 'related'] as const).map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-current={tab === item ? 'page' : undefined}
                  onClick={() => changeTab(item)}
                >
                  {label(item)}
                </button>
              ))}
            </nav>
            {notice && (
              <p role="status" className="crm-muted mb-3">
                {notice}
              </p>
            )}
            {tab === 'overview' && (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <section className="crm-panel p-5">
                  <div className="mb-5 flex items-center justify-between">
                    <h2>Contact</h2>
                    <button
                      type="button"
                      className="text-xs text-blue-700"
                      onClick={() => setEditing(true)}
                    >
                      Edit
                    </button>
                  </div>
                  <ContactFacts contact={c} onLaunch={setLaunch} />
                  <RelatedProjects kind="contact" id={c.id}/>
                  <CRMPropertyInquiries contact={c} />
                  <CRMContactTags contact={c}/>
                  <details className="crm-collapse">
                    <summary>Qualification & preferences</summary>
                    <dl className="crm-info">
                      <dt>Qualification</dt>
                      <dd>{label(c.qualification_status)}</dd>
                      <dt>Representation</dt>
                      <dd>{label(c.representation_status)}</dd>
                      <dt>Source</dt>
                      <dd>{c.source === 'deal_outline' ? 'Deal' : label(c.source)}</dd>
                      <dt>Budget</dt>
                      <dd>{c.budget_max ? `$${Number(c.budget_max).toLocaleString()}` : '—'}</dd>
                      <dt>Financing</dt>
                      <dd>{label(c.financing_readiness)}</dd>
                      <dt>Timeline</dt>
                      <dd>{c.timeline || '—'}</dd>
                      <dt>Move date</dt>
                      <dd>{c.move_date || '—'}</dd>
                      <dt>Motivation</dt>
                      <dd>{c.seller_motivation || '—'}</dd>
                      <dt>Preferred contact</dt>
                      <dd>{label(c.preferred_contact_method)}</dd>
                      <dt>Language</dt>
                      <dd>{c.language || '—'}</dd>
                      <dt>Address</dt>
                      <dd>{c.address || '—'}</dd>

                    </dl>
                  </details>
                  <details className="crm-collapse">
                    <summary>Notes</summary>
                    <p className="text-sm whitespace-pre-wrap break-words">{c.notes || '—'}</p>
                  </details>
                  <details
                    className="crm-collapse"
                    onToggle={(event) => setPermissionsOpen(event.currentTarget.open)}
                  >
                    <summary>Permission records</summary>
                    {permissions.loading && (
                      <div
                        className="crm-progress"
                        role="status"
                        aria-label="Loading permission records"
                      />
                    )}
                    {permissions.error && (
                      <p role="alert" className="crm-error">
                        {permissions.error}
                      </p>
                    )}
                    {permissions.data?.consentEvidence.length === 0 && (
                      <p className="crm-muted">No records.</p>
                    )}
                    {permissions.data?.consentEvidence.map((evidence) => (
                      <div className="crm-activity" key={evidence.id}>
                        <p>{label(evidence.source_type)}</p>
                        <span className="crm-muted">
                          {evidence.consent_status === 'property_contact_only'
                            ? 'Property inquiry only'
                            : evidence.consent_status === 'property_and_marketing'
                              ? 'Property and marketing permission captured'
                              : label(evidence.consent_status)}
                          {evidence.consent_captured_at
                            ? ` · ${formatDate(evidence.consent_captured_at)}`
                            : ''}
                        </span>
                      </div>
                    ))}
                  </details>
                </section>
                <section className="crm-panel p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h2>Next follow-up</h2>
                    <button
                      type="button"
                      className="crm-icon"
                      aria-label="Schedule follow-up"
                      onClick={() => setFollowUp('reschedule')}
                    >
                      <Calendar size={16} />
                    </button>
                  </div>
                  <p className="text-sm whitespace-pre-wrap break-words">{c.next_action || '—'}</p>
                  <div className="mt-3 flex justify-between items-center">
                    <span className="crm-muted">{followUpDate(c, formatDate)}</span>
                    {c.next_follow_up_date && (
                      <button
                        type="button"
                        className="crm-button"
                        onClick={() => setFollowUp('complete')}
                      >
                        Complete
                      </button>
                    )}
                  </div>
                  <section className="crm-detail-section">
                    <div className="mb-2 flex items-center justify-between">
                      <h2>Recent activity</h2>
                      <button
                        type="button"
                        className="text-xs text-blue-700"
                        onClick={() => setLogging(true)}
                      >
                        Log contact
                      </button>
                    </div>
                    {overview.refreshing && (
                      <div className="crm-progress" role="status" aria-label="Refreshing contact" />
                    )}
                    {overview.data?.activities.length === 0 && (
                      <p className="crm-muted mt-3">No activity yet.</p>
                    )}
                    {overview.data?.activities.map((record) => (
                      <div key={record.id} className="crm-activity">
                        <p className="break-words">{record.title}</p>
                        <time>
                          {formatDate(record.occurred_at)} · {label(record.type)}
                        </time>
                      </div>
                    ))}
                  </section>
                </section>
              </div>
            )}
            {tab === 'connect' && (
              <div className="max-w-4xl">
                <ConnectAccess key={[c.id, c.email, c.assigned_to].join(':')} contactId={c.id} />
              </div>
            )}
            {tab === 'activity' && (
              <section className="crm-panel p-5">
                <div className="crm-list-heading mb-3">
                  <h2>Activity</h2>
                  <button
                    type="button"
                    className="crm-button crm-primary"
                    onClick={() => setLogging(true)}
                  >
                    Log contact
                  </button>
                </div>
                {(activity.loading || activity.refreshing) && (
                  <div className="crm-progress" role="status" aria-label="Loading activity" />
                )}
                {activity.error && (
                  <p role="alert" className="crm-error">
                    {activity.error}
                  </p>
                )}
                {activity.data?.activities.length === 0 && (
                  <p className="crm-empty">No activity yet.</p>
                )}
                {activity.data?.activities.map((record) => (
                  <div key={record.id} className="crm-activity flex gap-3 items-start">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium break-words">{record.title}</p>
                      <time>
                        {formatDateTime(record.occurred_at)} · {label(record.type)}
                      </time>
                      {record.body && (
                        <p className="mt-2 whitespace-pre-wrap break-words text-gray-500">
                          {record.body}
                        </p>
                      )}
                    </div>
                    <details className="crm-menu">
                      <summary className="crm-icon" aria-label={`Actions for ${record.title}`}>
                        <MoreHorizontal size={16} />
                      </summary>
                      <div className="crm-menu-content">
                        <button type="button" onClick={() => setLogging(record)}>
                          Edit activity
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void removeActivity(record)}
                        >
                          Delete activity
                        </button>
                      </div>
                    </details>
                  </div>
                ))}
              </section>
            )}
            {tab === 'related' && (
              <div className="crm-stack">
                <section className="crm-panel p-5">
                  <h2 className="mb-3">Deals</h2>
                  {(related.loading || related.refreshing) && (
                    <div className="crm-progress" role="status" aria-label="Loading linked deals" />
                  )}
                  {related.error && (
                    <p role="alert" className="crm-error">
                      {related.error}
                    </p>
                  )}
                  {related.data?.transactions.length === 0 && (
                    <p className="crm-muted">No linked deals.</p>
                  )}
                  {related.data?.transactions.map((deal) => (
                    <div
                      className="crm-activity flex items-start gap-3"
                      key={`${deal.id}:${deal.party_id}`}
                    >
                      <div className="flex-1 min-w-0">
                        <Link className="crm-name crm-clip" to={`/transactions/${deal.id}`}>
                          {deal.name}
                        </Link>
                        <span className="crm-muted">
                          {label(deal.party_role)} · {label(deal.status)}
                        </span>
                      </div>
                      <details className="crm-menu">
                        <summary className="crm-icon" aria-label={`Actions for ${deal.name}`}>
                          <MoreHorizontal size={16} />
                        </summary>
                        <div className="crm-menu-content">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (!(await confirmAction(`Unlink ${fullName} from ${deal.name}?`))) return
                              setBusy(true)
                              try {
                                await apiFetch(
                                  `/api/transactions/${deal.id}/parties/${deal.party_id}`,
                                  { method: 'DELETE' }
                                )
                                saved()
                              } catch (error) {
                                setError(
                                  error instanceof Error
                                    ? error.message
                                    : 'Unable to unlink contact.'
                                )
                              } finally {
                                setBusy(false)
                              }
                            }}
                          >
                            Unlink contact
                          </button>
                        </div>
                      </details>
                    </div>
                  ))}
                </section>
                <section className="crm-panel p-5">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between text-left"
                    aria-expanded={propertyActivity}
                    onClick={() => setPropertyActivity((value) => !value)}
                  >
                    <h2>Property activity</h2>
                    <span className="crm-muted">{propertyActivity ? 'Hide' : 'View'}</span>
                  </button>
                  {propertyActivity && (
                    <Suspense fallback={<div className="crm-progress" />}>
                      <div className="mt-4">
                        <ListingActivity contact={c} />
                      </div>
                    </Suspense>
                  )}
                </section>
                <RelatedContacts contactId={c.id} />
              </div>
            )}
            {menu && (
              <CRMContactActions
                contact={c}
                showOpen={false}
                onClose={() => setMenu(false)}
                onAction={(action) => void act(action)}
              />
            )}
            {editing && (
              <CRMContactForm
                contactId={c.id}
                management={management}
                onClose={() => setEditing(false)}
                onSaved={saved}
              />
            )}
            {logging && (
              <CRMActivityForm
                contactId={c.id}
                activity={logging === true ? undefined : logging}
                initialChannel={launch?.id===c.id?launch.channel:undefined}
                onClose={() => {
                  setLogging(null)
                  if (params.has('activity')) changeTab('activity')
                }}
                onSaved={saved}
              />
            )}
            {followUp && (
              <CRMFollowUpDialog
                contact={c}
                mode={followUp}
                onClose={() => setFollowUp(null)}
                onSaved={saved}
              />
            )}
            {converting && (
              <Suspense fallback={null}>
                <ConvertToDeal
                  contact={c}
                  isOpen
                  onClose={() => setConverting(false)}
                  onSuccess={() => {
                    setConverting(false)
                    saved()
                  }}
                />
              </Suspense>
            )}
          </>
        )}
        {busy && (
          <span className="sr-only" role="status">
            Saving changes
          </span>
        )}
      </div>
    </Layout>
  )
}
