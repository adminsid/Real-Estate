import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  FolderOpen,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Table2,
  Upload,
  X,
} from 'lucide-react'
import { getLocalDateString } from '../../utils/date'
import {
  books,
  channels,
  destination,
  endpoint,
  message,
  strings,
  type Actor,
  type Agent,
  type Book,
  type BookCounts,
  type Card,
  type HistoryItem,
  type Page,
  type Transport,
} from './model'
import { ImportCards } from './ImportCards'
import { Modal } from './Modal'
import { BulkActions, type Selection } from './BulkActions'
import { QuickEditTable } from './QuickEditTable'
import './directory.css'

const titles = {
  create: 'New contact',
  edit: 'Edit details',
  copy: 'Copy selected details to Brokerage',
  follow: 'Schedule a follow-up',
  log: 'Log activity',
  promote: 'Start a CRM relationship',
  assign: 'Reassign contact',
  transfer: 'Reassign selected contacts',
  archive: 'Change archive status',
  guide: 'Your CRM guide',
  import: 'Review an import',
  labels: 'Mailing labels',
  mail: 'Mailing address',
}
type Mode = keyof typeof titles
const icon = { call: Phone, sms: MessageSquare, email: Mail, mail: MapPin }
const filters = {
  all: 'Everyone',
  favorites: 'Favorites',
  due: 'Due or overdue',
  missing: 'Missing next step',
  sellers: 'Active sellers',
  disclosures: 'Pending disclosures',
  plain: 'Outside CRM',
  mail: 'Has mailing address',
  unassigned: 'Needs reassignment',
  archived: 'Archived',
  trash: 'Trash',
}
function Guide({ preview }: { preview: boolean }) {
  return (
    <div className="ab-stack">
      <p>
        Start with a name in the address book. Add a phone or email whenever you have it. Search by
        name, number, label, company or property. Use <b>All sources</b> to filter by where the
        contact came from. Choose <b>No source</b> for contacts with no recorded origin. You can
        combine this filter with a search or an assigned agent.
      </p>
      <h3>Choose where it belongs</h3>
      <p>
        <b>Brokerage</b> holds business records. The assigned agent can change. Prime America keeps
        the record and its history. <b>Personal</b> is visible to you alone. <b>Prospecting</b>{' '}
        keeps research separate until you choose Start CRM.
      </p>
      <h3>Find your way around CRM</h3>
      {[
        [
          'today',
          'Today',
          'Work through due and overdue calls. Use Missing next step in the address book to find people without a plan.',
        ],
        [
          'contacts',
          'Contacts',
          'Leads are potential relationships. Deal Contacts are transaction participants. Active Clients are people you currently represent. Past Clients & Sphere keeps former clients and your network together. All Contacts spans CRM records.',
        ],
        [
          'inquiries',
          'Inquiries',
          'Review questions about a specific listing, then decide whether to qualify the person as a lead.',
        ],
        [
          'showings',
          'Showings',
          'Review appointments, record feedback and decide what happens next.',
        ],
      ].map(([key, title, body]) => (
        <div key={key}>
          <b>{preview ? title : <a href={'/marketing/crm?area=' + key}>{title} ↗</a>}</b>
          <p>{body}</p>
        </div>
      ))}
      {!preview && (
        <>
          <h3>Work with multiple contacts</h3>
          <p>
            Check names or select the page. Choose “Select all matches” to include every page for
            the current search and filters. Changing the search clears your selection. Available
            actions depend on your CRM permissions.
          </p>
          <p>
            Archive keeps a record out of the active list. Delete moves it to Trash. Choose Archived
            or Trash in the filter to restore records. For a CRM contact, the change applies in both
            places. To merge duplicates, check exactly two contacts and review which details to
            keep.
          </p>
          <p>
            Postal lists are saved under Mailing lists in this address book. They exclude missing
            addresses and mail restrictions. A saved list does not send anything or create CRM
            leads.
          </p>
        </>
      )}
      <h3>Before a first appointment</h3>
      <p>
        Confirm the email. Log a disclosure request for each form, contact the office and use
        TransactionDesk separately. Record which forms were sent or signed after confirmation. Use
        Pending disclosures to review outstanding forms. Set a follow-up before the meeting. Logging
        here sends nothing.
      </p>
      <h3>Call, text or email a contact</h3>
      <p>
        In CRM or the Address Book, choose Call, Text or Email. Your device opens the appropriate
        app. Check the line or sending account there before you call or send. Replies stay in that
        app. Unavailable or restricted channels are disabled or hidden.
      </p>
      <p>
        Return to the same contact and choose Log contact in CRM or Log activity in the Address
        Book. Confirm the outcome and save. Opening an app never completes a follow-up. For broker
        oversight, choose an agent and review overdue or missing steps.
      </p>
    </div>
  )
}
const initial = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
function describeActivity(h: HistoryItem) {
  if (h.action === 'Reassigned' && h.detail.startsWith('{')) {
    try {
      const { previous_assignee, new_assignee } = JSON.parse(h.detail)
      return (previous_assignee || 'Unassigned') + ' → ' + new_assignee
    } catch {
      return 'Assignment changed'
    }
  }
  return h.detail
}
const pretty = (name: string) => name?.replace(/_/g, ' ')
type Label = Pick<Card, 'name' | 'address'>
type FieldFilters = {
  has_phone: '' | 'yes' | 'no'
  has_email: '' | 'yes' | 'no'
  has_full_name: '' | 'yes' | 'no'
  has_address: '' | 'yes' | 'no'
  has_org: '' | 'yes' | 'no'
  has_tags: '' | 'yes' | 'no'
  restricted: '' | 'any' | 'none' | 'call' | 'sms' | 'email' | 'mail'
  crm_link: '' | 'linked' | 'unlinked'
}
const emptyFieldFilters: FieldFilters = {
  has_phone: '',
  has_email: '',
  has_full_name: '',
  has_address: '',
  has_org: '',
  has_tags: '',
  restricted: '',
  crm_link: '',
}
const fieldFilterChipLabels: Record<keyof FieldFilters, Record<string, string>> = {
  has_phone: { yes: 'Has phone', no: 'Missing phone' },
  has_email: { yes: 'Has email', no: 'Missing email' },
  has_full_name: { yes: 'Full name', no: 'Incomplete name' },
  has_address: { yes: 'Has mailing address', no: 'Missing address' },
  has_org: { yes: 'Has organization', no: 'No organization' },
  has_tags: { yes: 'Has labels', no: 'Unlabeled' },
  restricted: {
    any: 'Has restrictions',
    none: 'No restrictions',
    call: 'Call restricted',
    sms: 'Text restricted',
    email: 'Email restricted',
    mail: 'Mail restricted',
  },
  crm_link: { linked: 'In CRM', unlinked: 'Not in CRM' },
}
function sourceLabel(value: string | null) {
  const label = value?.trim()
  if (!label) return 'No source'
  if (label === 'listing_inquiry') return 'Listing inquiry'
  if (label === 'open_house_attendance') return 'Open house attendance'
  return label
}

export function Directory({
  actor,
  api,
  preview = false,
  openImport = false,
  initialPage,
  initialId = '',
  onStartOutreach,
}: {
  actor: Actor
  api: Transport
  preview?: boolean
  openImport?: boolean
  initialPage?: Page
  initialId?: string
  onStartOutreach?: (payload: { book: Book; selectionToken?: string; cardIds?: string[]; count: number }) => void
}) {
  const manager = ['broker', 'admin'].includes(actor.role)
  const [book, setBook] = useState<Book>('business'),
    [view, setView] = useState('all'),
    [agent, setAgent] = useState(''),
    [q, setQ] = useState('')
  const [source, setSource] = useState<string | null>(null)
  const [sources, setSources] = useState<string[]>([])
  const [fieldFilters, setFieldFilters] = useState<FieldFilters>(emptyFieldFilters)
  const [showFilters, setShowFilters] = useState(false)
  const [agents, setAgents] = useState<Agent[]>([]),
    [cards, setCards] = useState<Card[]>(initialPage?.cards || []),
    [more, setMore] = useState(false),
    [total, setTotal] = useState<number | undefined>(initialPage?.total),
    [bookCounts, setBookCounts] = useState<BookCounts | null>(null),
    [quickEdit, setQuickEdit] = useState(false),
    [picked, pick] = useState(''),
    [history, setHistory] = useState<HistoryItem[]>([])
  const [checked, select] = useState<string[]>([]),
    [labels, setLabels] = useState<Label[]>([])
  const [matches, setMatches] = useState<Selection | null>(null)
  const [lists, setLists] = useState<{ id: string; name: string }[]>([])
  const [list, setList] = useState('')
  const [mode, open] = useState<Mode | null>(openImport && actor.write ? 'import' : null),
    [error, fail] = useState(''),
    [info, tell] = useState(''),
    [loading, load] = useState(!initialPage),
    [busy, setBusy] = useState(false),
    [rev, reload] = useState(0)
  const [lastApp, setLastApp] = useState<{ id: string; channel: string } | null>(null)
  const [focus, setFocus] = useState(initialId)
  const [mobile, detail] = useState(!!initialId),
    [logging, setLogging] = useState('call')
  const [pages, setPages] = useState<{ after: string; key: string }[]>([])
  const current = picked ? cards.find((c) => c.id === picked) : cards[0]
  const personal = book === 'private',
    oversight = manager && !personal
  const canPrint = oversight && actor.export
  const canDelete = actor.write && !!actor.delete && actor.role !== 'assistant'
  const selectable = preview
    ? oversight && (actor.write || canPrint)
    : view === 'trash'
      ? canDelete
      : actor.write || (canPrint && view !== 'archived')
  const today = getLocalDateString()
  const sourceView = view === 'archived' || view === 'trash' ? view : 'all'
  const activeFieldFilters = (Object.entries(fieldFilters) as [keyof FieldFilters, string][]).filter(
    ([, value]) => Boolean(value),
  )
  const fieldFilterCount = activeFieldFilters.length
  const query = useMemo(() => {
    const f: Record<string, string> = { q, agent, view, today, focus, list }
    if (source !== null) f.source = source
    for (const [k, v] of Object.entries(fieldFilters)) {
      if (v) f[k] = v
    }
    return f
  }, [q, agent, view, today, focus, list, source, fieldFilters])
  function patchFieldFilters(next: Partial<FieldFilters>) {
    reset()
    setFieldFilters((prev) => ({ ...prev, ...next }))
  }
  function clearFieldFilters() {
    reset()
    setFieldFilters(emptyFieldFilters)
  }
  const sourceOptions = source === null || sources.includes(source) ? sources : [source, ...sources]
  const refresh = () => {
    setMatches(null)
    reload((v) => v + 1)
  }
  function reset() {
    setFocus('')
    setPages([])
    pick('')
    select([])
    setMatches(null)
    detail(false)
    tell('')
    fail('')
    setCards([])
    load(true)
  }
  function show(m: Mode | null) {
    fail('')
    tell('')
    setLogging(m === 'log' && current && lastApp?.id === current.id ? lastApp.channel : 'call')
    open(m)
  }
  useEffect(() => {
    let active = true
    setSources([])
    api<string[]>(endpoint(book, '/sources', { agent, view: sourceView }))
      .then((options) => {
        if (active) setSources(options)
      })
      .catch((e) => {
        if (active) fail(message(e))
      })
    return () => {
      active = false
    }
  }, [api, book, agent, sourceView, rev])
  useEffect(() => {
    if (preview) return
    let active = true
    api<{ id: string; name: string }[]>(endpoint(book, '/lists'))
      .then((r) => {
        if (active) setLists(r)
      })
      .catch((e) => {
        if (active) fail(message(e))
      })
    return () => {
      active = false
    }
  }, [book, api, preview, rev])
  useEffect(() => {
    let active = true
    if (oversight)
      api<Agent[]>(endpoint(book, '/agents'))
        .then((a) => {
          if (active) setAgents(a)
        })
        .catch((e) => {
          if (active) fail(message(e))
        })
    return () => {
      active = false
    }
  }, [api, book, oversight, rev])
  useEffect(() => {
    if (preview) return
    let active = true
    api<BookCounts>(endpoint(book, '/counts'))
      .then((r) => {
        if (active) setBookCounts(r)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [api, book, preview, rev])
  useEffect(() => {
    let active = true
    load(true)
    const timer = setTimeout(
      () => {
        api<Page>(endpoint(book, '', { ...query, ...pages[pages.length - 1] }))
          .then((r) => {
            if (active) {
              setCards(r.cards)
              setMore(r.more)
              setTotal(r.total)
              select([])
            }
          })
          .catch((e) => {
            if (active) {
              setCards([])
              setTotal(undefined)
              fail(message(e))
            }
          })
          .finally(() => {
            if (active) load(false)
          })
      },
      q ? 220 : 0,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [api, book, query, q, pages, rev])
  useEffect(() => {
    let active = true
    setHistory([])
    if (current)
      api<HistoryItem[]>(endpoint(book, '/history', { id: current.id }))
        .then((r) => {
          if (active) setHistory(r)
        })
        .catch((e) => {
          if (active) fail(message(e))
        })
    return () => {
      active = false
    }
  }, [api, book, current?.id, rev])
  async function save(route: string, payload: object = {}, target = book) {
    if (busy) return
    setBusy(true)
    fail('')
    tell('')
    try {
      const create = route === 'create'
      const result = await api<{ id: string }>(endpoint(target, '/' + route), {
        ...(!create && current ? { id: current.id, revision: current.revision } : {}),
        ...payload,
      })
      const moved = route === 'promote' && book === 'prospect'
      if (create || moved) {
        reset()
        setQ('')
        setAgent('')
        setSource(null)
        setBook(moved ? 'business' : target)
        setList('')
        setLists([])
        setView('all')
        setFocus(result.id)
        detail(true)
      }
      if (route === 'archive') setFocus('')
      if (route === 'log') setLastApp(null)
      pick(result.id)
      open(null)
      tell(
        route === 'log'
          ? 'Activity recorded. No message sent.'
          : route === 'promote'
            ? 'Saved in Brokerage and CRM.'
            : 'Saved successfully.',
      )
      refresh()
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function printList() {
    setBusy(true)
    fail('')
    try {
      const r = await api<Label[]>(endpoint(book, '/labels'), { ids: checked })
      setLabels(r)
      show('labels')
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget),
      values = Object.fromEntries(f)
    if (mode === 'edit' || mode === 'create') {
      void save(mode, {
        ...values,
        tags: String(values.tags || '')
          .split(/\r?\n/)
          .map((t) => t.trim())
          .filter(Boolean),
        blocked: f.getAll('blocked'),
      })
    } else if (mode === 'copy') {
      if (!current) return
      void save(
        'create',
        { name: current.name, ...values, blocked: strings(current.blocked) },
        'business',
      )
    } else if (mode === 'transfer')
      void save('transfer', {
        ...values,
        records: cards
          .filter((c) => checked.includes(c.id))
          .map(({ id, revision }) => ({ id, revision })),
      })
    else if (mode === 'archive' && current) void save('archive', { value: !current.archived })
    else if (mode && current) void save(mode, values)
  }
  function fields() {
    const c = mode === 'edit' ? current : undefined
    switch (mode) {
      case 'copy':
        if (!current) return null
        return (
          <>
            <p>
              Create a separate brokerage record for <b>{current.name}</b>. Only the name,
              restrictions and details you check will be copied. Personal history stays here.
            </p>
            {(['email', 'phone', 'address'] as const).map(
              (k) =>
                current[k] && (
                  <label key={k} className="ab-check">
                    <input type="checkbox" name={k} value={current[k]} />
                    {current[k]}
                  </label>
                ),
            )}
          </>
        )
      case 'edit':
      case 'create':
        return (
          <>
            <label>
              Name or company
              <input
                name="name"
                required
                maxLength={250}
                defaultValue={c?.name}
                readOnly={!!c?.crm_id}
                placeholder="Full name"
              />
            </label>
            {c?.crm_id && <small>Use the CRM record to rename this person.</small>}
            <div className="ab-pair">
              <label>
                Phone
                <input name="phone" type="tel" defaultValue={c?.phone || ''} />
              </label>
              <label>
                Email
                <input type="email" name="email" defaultValue={c?.email || ''} />
              </label>
            </div>
            <label>
              Postal address
              <textarea name="address" defaultValue={c?.address || ''} rows={2} />
            </label>
            <label>
              Labels, one per line
              <textarea name="tags" rows={2} defaultValue={strings(c?.tags).join('\n')} />
            </label>
            <div className="ab-pair">
              <label>
                Organization
                <input name="organization" defaultValue={c?.organization || ''} />
              </label>
              <label>
                Household
                <input name="household" defaultValue={c?.household || ''} />
              </label>
            </div>
            <label>
              Source
              <input
                name="source"
                maxLength={200}
                defaultValue={c?.source || ''}
                placeholder="e.g. Open House, Referral, Google CSV"
              />
            </label>
            <label>
              Related properties, source and date
              <textarea rows={2} name="properties" defaultValue={c?.properties || ''} />
            </label>
            <label>
              Additional details
              <textarea rows={2} name="extra" defaultValue={c?.extra || ''} />
            </label>
            <fieldset>
              <legend>Do not contact by</legend>
              <div className="ab-row">
                {Object.entries(channels).map(([k, label]) => (
                  <label key={k} className="ab-check">
                    <input
                      type="checkbox"
                      name="blocked"
                      value={k}
                      defaultChecked={strings(c?.blocked).includes(k)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <small>Check permission separately. An unchecked box does not establish consent.</small>
          </>
        )
      case 'transfer':
      case 'assign':
        return (
          <>
            <p>
              {mode === 'transfer' ? checked.length + ' records selected. ' : ''}Prime America
              retains the record and original history. The previous assignment ends when you save.
            </p>
            <label>
              Assigned agent
              <select required name="agent" defaultValue="">
                <option value="" disabled>
                  Choose an active agent
                </option>
                {agents
                  .filter(
                    (a) => a.is_active && (mode === 'transfer' || a.id !== current?.assigned_to),
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )
      case 'follow':
        if (!current) return null
        return (
          <>
            <label>
              What happens next?
              <input
                name="action"
                required
                maxLength={250}
                defaultValue={current.next_action || ''}
              />
            </label>
            <label>
              Due date
              <input type="date" name="day" required defaultValue={current.follow_up || today} />
            </label>
          </>
        )
      case 'log':
        return (
          <>
            <label>
              Activity
              <select name="action" value={logging} onChange={(e) => setLogging(e.target.value)}>
                {Object.entries(channels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
                <option value="meeting">Meeting</option>
                <option value="note">Note</option>
                {book === 'business' && (
                  <>
                    <option>Disclosures requested</option>
                    <option>Disclosures sent</option>
                    <option>Disclosures signed</option>
                  </>
                )}
              </select>
            </label>
            {logging.startsWith('Disclosures') && (
              <label>
                Which forms?
                <select required name="forms" defaultValue="">
                  <option value="" disabled>
                    Choose forms
                  </option>
                  <option value="agency">Agency disclosure</option>
                  <option value="discrimination">Anti-discrimination disclosure</option>
                  <option value="both">Both forms</option>
                </select>
              </label>
            )}
            <label>
              Confirmed outcome
              <textarea
                rows={4}
                required
                name="detail"
                maxLength={1500}
                placeholder="Record the outcome or which forms were confirmed."
              />
            </label>
            <small>
              Use TransactionDesk separately for agency and anti-discrimination disclosures. This
              record does not send or sign anything.
            </small>
          </>
        )
      case 'promote':
        return (
          <>
            <p>
              This creates a brokerage CRM relationship with the same contact, history and assigned
              agent.
            </p>
            <label>
              Role
              <select required name="kind" defaultValue="">
                <option value="" disabled>
                  Choose a role
                </option>
                {['seller', 'buyer', 'both', 'referral', 'vendor', 'other'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Relationship
              <select required name="stage" defaultValue="">
                <option value="" disabled>
                  Choose a stage
                </option>
                <option value="lead">Lead</option>
                <option value="active_client">Active client</option>
                <option value="past_client">Past client</option>
              </select>
            </label>
          </>
        )
      case 'archive':
        if (!current) return null
        return (
          <p>
            {current.archived ? 'Restore' : 'Archive'} {current.name}
            {current.crm_id ? ' in the address book and CRM' : ''}? History is retained.
          </p>
        )
    }
  }
  function reach(c: Card) {
    return (
      <div className="ab-actions">
        {(Object.keys(channels) as (keyof typeof channels)[]).map((k) => {
          const Icon = icon[k],
            href = destination(c, k)
          const label = (
            <>
              <Icon size={17} />
              {channels[k]}
            </>
          )
          return !href ? (
            <button
              key={k}
              disabled
              title={strings(c.blocked).includes(k) ? 'Restricted' : 'Unavailable'}
            >
              {label}
            </button>
          ) : k === 'mail' ? (
            <button key={k} onClick={() => show('mail')}>
              {label}
            </button>
          ) : preview ? (
            <button
              key={k}
              onClick={() =>
                tell(
                  'Preview only. ' +
                    channels[k] +
                    ' would open the device app. Nothing was sent or logged.',
                )
              }
            >
              {label}
            </button>
          ) : (
            <a key={k} href={href} onClick={() => setLastApp({ id: c.id, channel: k })}>
              {label}
            </a>
          )
        })}
      </div>
    )
  }
  return (
    <div className="ab-root">
      {preview && (
        <header className="ab-banner">
          <span>
            PRIME AMERICA <b> / </b> WORKSPACE
          </span>
          <span>{actor.name} · Broker preview</span>
        </header>
      )}
      <div className="ab-shell">
        {preview && (
          <div className="ab-notice">
            Interactive preview · Fictional contacts · Changes reset on reload · No live
            communications
          </div>
        )}
        <div className="ab-line ab-head">
          <div>
            <small>WORKSPACE &nbsp; / &nbsp; CONTACTS</small>
            <div className="ab-title-row">
              <h1>Address book</h1>
              {bookCounts !== null && (
                <span className="ab-total-pill" aria-label="Total active contacts across books">
                  {bookCounts.total.toLocaleString()}{' '}
                  {bookCounts.total === 1 ? 'total contact' : 'total contacts'}
                </span>
              )}
            </div>
          </div>
          <div className="ab-row">
            <button onClick={() => show('guide')}>
              <BookOpen size={16} /> Guide
            </button>
            {actor.write && !preview && view !== 'trash' && (
              <button
                aria-pressed={quickEdit}
                className={quickEdit ? 'ab-toggle-active' : ''}
                onClick={() => setQuickEdit((v) => !v)}
              >
                <Table2 size={16} /> {quickEdit ? 'Exit Quick Edit' : 'Quick Edit'}
              </button>
            )}
            {actor.write && (
              <>
                <button onClick={() => show('import')}>
                  <Upload size={16} /> Import
                </button>
                <button className="ab-primary" onClick={() => show('create')}>
                  <Plus size={17} /> New contact
                </button>
              </>
            )}
          </div>
        </div>
        <nav aria-label="Address books">
          {(Object.keys(books) as Book[])
            .filter((k) => k !== 'private' || actor.role !== 'assistant')
            .map((k) => (
              <button
                key={k}
                aria-pressed={k === book}
                onClick={() => {
                  reset()
                  setQuickEdit(false)
                  setBook(k)
                  setSources([])
                  setSource(null)
                  setFieldFilters(emptyFieldFilters)
                  setList('')
                  setLists([])
                  setAgent('')
                  setQ('')
                  setView('all')
                }}
              >
                <span>{books[k]}</span>
                {bookCounts !== null && (
                  <span className="ab-tab-count">{bookCounts[k].toLocaleString()}</span>
                )}
              </button>
            ))}
        </nav>
        <p className="ab-hint">
          {personal
            ? 'Only you can see this book. Keep private contacts separate from business records.'
            : book === 'prospect'
              ? 'Research properties and people here. Choose Start CRM when the relationship is confirmed.'
              : 'Prime America owns these records. Assignment controls who works with each contact.'}
        </p>
        {focus && (
          <button onClick={reset}>
            <ArrowLeft size={14} /> Show all contacts
          </button>
        )}
        <div className="ab-toolbar">
          <label className="ab-search">
            <Search size={18} />
            <input
              type="search"
              aria-label="Search contacts"
              value={q}
              maxLength={150}
              onChange={(e) => {
                reset()
                setQ(e.target.value)
              }}
              placeholder="Search names, numbers, labels or properties"
            />
          </label>
          <select
            aria-label="Contact filter"
            value={view}
            onChange={(e) => {
              reset()
              if (e.target.value === 'trash') setQuickEdit(false)
              setView(e.target.value)
            }}
          >
            {Object.entries(filters)
              .filter(
                ([k]) =>
                  (!preview || k !== 'trash') &&
                  (oversight || k !== 'unassigned') &&
                  (book === 'business' || !['sellers', 'plain', 'disclosures'].includes(k)),
              )
              .map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
          </select>
          <select
            aria-label="Contact source"
            className="ab-source"
            value={source === null ? '' : '=' + source}
            onChange={(e) => {
              reset()
              setSource(e.target.value ? e.target.value.slice(1) : null)
            }}
          >
            <option value="">All sources</option>
            {sourceOptions.map((value) => (
              <option key={value} value={'=' + value}>
                {sourceLabel(value)}
              </option>
            ))}
          </select>
          {(lists.length > 0 || list) && (
            <select
              aria-label="Mailing lists"
              value={list}
              onChange={(e) => {
                reset()
                setView('all')
                setList(e.target.value)
              }}
            >
              <option value="">Mailing lists · All contacts</option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
          {oversight && (
            <select
              aria-label="Assigned agent"
              value={agent}
              onChange={(e) => {
                reset()
                setAgent(e.target.value)
              }}
            >
              <option value="">All agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {!a.is_active ? ' · inactive' : ''}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            aria-expanded={showFilters}
            className={showFilters || fieldFilterCount > 0 ? 'ab-toggle-active' : ''}
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal size={15} />
            Filters{fieldFilterCount ? ` · ${fieldFilterCount}` : ''}
          </button>
          <button
            disabled={loading || busy}
            onClick={() => {
              fail('')
              refresh()
            }}
          >
            Refresh
          </button>
        </div>
        {showFilters && (
          <div className="ab-filter-panel" role="region" aria-label="Contact field filters">
            <div className="ab-filter-presets">
              <small>Quick filters:</small>
              <button
                type="button"
                onClick={() => {
                  reset()
                  setFieldFilters({
                    ...emptyFieldFilters,
                    has_full_name: 'yes',
                    has_phone: 'yes',
                    has_email: 'yes',
                  })
                }}
              >
                Complete profile
              </button>
              <button
                type="button"
                onClick={() => {
                  reset()
                  setFieldFilters({
                    ...emptyFieldFilters,
                    has_phone: 'no',
                    has_email: 'no',
                  })
                }}
              >
                No phone &amp; no email
              </button>
              <button
                type="button"
                onClick={() => {
                  reset()
                  setFieldFilters({ ...emptyFieldFilters, has_full_name: 'no' })
                }}
              >
                Incomplete name
              </button>
              <button
                type="button"
                onClick={() => {
                  reset()
                  setFieldFilters({ ...emptyFieldFilters, has_address: 'no' })
                }}
              >
                Missing address
              </button>
              {book !== 'private' && (
                <button
                  type="button"
                  onClick={() => {
                    reset()
                    setFieldFilters({
                      ...emptyFieldFilters,
                      crm_link: 'unlinked',
                      has_full_name: 'yes',
                      has_phone: 'yes',
                    })
                  }}
                >
                  Ready for CRM
                </button>
              )}
              {fieldFilterCount > 0 && (
                <button type="button" className="ab-link" onClick={clearFieldFilters}>
                  Clear all
                </button>
              )}
            </div>
            <div className="ab-filter-grid">
              <label>
                Phone number
                <select
                  aria-label="Filter by phone number"
                  value={fieldFilters.has_phone}
                  onChange={(e) =>
                    patchFieldFilters({ has_phone: e.target.value as FieldFilters['has_phone'] })
                  }
                >
                  <option value="">Any</option>
                  <option value="yes">Has phone</option>
                  <option value="no">Missing phone</option>
                </select>
              </label>
              <label>
                Email address
                <select
                  aria-label="Filter by email address"
                  value={fieldFilters.has_email}
                  onChange={(e) =>
                    patchFieldFilters({ has_email: e.target.value as FieldFilters['has_email'] })
                  }
                >
                  <option value="">Any</option>
                  <option value="yes">Has email</option>
                  <option value="no">Missing email</option>
                </select>
              </label>
              <label>
                Full name
                <select
                  aria-label="Filter by full name"
                  value={fieldFilters.has_full_name}
                  onChange={(e) =>
                    patchFieldFilters({
                      has_full_name: e.target.value as FieldFilters['has_full_name'],
                    })
                  }
                >
                  <option value="">Any</option>
                  <option value="yes">Has first &amp; last name</option>
                  <option value="no">Single name only</option>
                </select>
              </label>
              <label>
                Mailing address
                <select
                  aria-label="Filter by mailing address"
                  value={fieldFilters.has_address}
                  onChange={(e) =>
                    patchFieldFilters({
                      has_address: e.target.value as FieldFilters['has_address'],
                    })
                  }
                >
                  <option value="">Any</option>
                  <option value="yes">Has address</option>
                  <option value="no">Missing address</option>
                </select>
              </label>
              <label>
                Organization
                <select
                  aria-label="Filter by organization"
                  value={fieldFilters.has_org}
                  onChange={(e) =>
                    patchFieldFilters({ has_org: e.target.value as FieldFilters['has_org'] })
                  }
                >
                  <option value="">Any</option>
                  <option value="yes">Has organization</option>
                  <option value="no">No organization</option>
                </select>
              </label>
              <label>
                Labels
                <select
                  aria-label="Filter by labels"
                  value={fieldFilters.has_tags}
                  onChange={(e) =>
                    patchFieldFilters({ has_tags: e.target.value as FieldFilters['has_tags'] })
                  }
                >
                  <option value="">Any</option>
                  <option value="yes">Has labels</option>
                  <option value="no">Unlabeled</option>
                </select>
              </label>
              <label>
                Restrictions (DNC)
                <select
                  aria-label="Filter by restrictions"
                  value={fieldFilters.restricted}
                  onChange={(e) =>
                    patchFieldFilters({ restricted: e.target.value as FieldFilters['restricted'] })
                  }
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
              {book === 'business' && (
                <label>
                  CRM status
                  <select
                    aria-label="Filter by CRM link"
                    value={fieldFilters.crm_link}
                    onChange={(e) =>
                      patchFieldFilters({ crm_link: e.target.value as FieldFilters['crm_link'] })
                    }
                  >
                    <option value="">Any</option>
                    <option value="linked">Linked in CRM</option>
                    <option value="unlinked">Not in CRM</option>
                  </select>
                </label>
              )}
            </div>
          </div>
        )}
        {fieldFilterCount > 0 && (
          <div className="ab-filter-chips" aria-label="Active field filters">
            {activeFieldFilters.map(([key, value]) => (
              <button
                key={key}
                type="button"
                className="ab-chip"
                onClick={() => patchFieldFilters({ [key]: '' })}
              >
                <span>{fieldFilterChipLabels[key]?.[value] || value}</span>
                <X size={12} />
              </button>
            ))}
            <button type="button" className="ab-chip ab-chip-clear" onClick={clearFieldFilters}>
              Clear filters
            </button>
          </div>
        )}
        {!mode && error && <p role="alert">{error}</p>}
        {info && (
          <div className="ab-notice" role="status">
            {info}
          </div>
        )}
        {quickEdit && !preview && actor.write && view !== 'trash' ? (
          <QuickEditTable
            api={api}
            book={book}
            cards={cards}
            loading={loading}
            total={total}
            pageIndex={pages.length}
            totalPages={total !== undefined ? Math.max(1, Math.ceil(total / 40)) : 0}
            more={more}
            onPrevPage={() => {
              setPages((p) => p.slice(0, -1))
              pick('')
            }}
            onNextPage={() => {
              const last = cards[cards.length - 1]
              if (!last) return
              setPages((p) => [...p, { after: last.name, key: last.id }])
              pick('')
            }}
            onClose={() => setQuickEdit(false)}
            onSaved={(notice) => {
              tell(notice)
              refresh()
            }}
          />
        ) : (
        <div className={'ab-grid' + (mobile && current ? ' ab-detail' : '')}>
          <section className="ab-list">
            {!preview ? (
              <BulkActions
                key={JSON.stringify([book, query, rev])}
                {...{
                  api,
                  book,
                  actor,
                  view,
                  cards,
                  agents,
                  loading,
                  checked,
                  select,
                  matches,
                  setMatches,
                  selectable,
                  canPrint,
                  canDelete,
                  oversight,
                }}
                more={more || pages.length > 0}
                total={total}
                pageIndex={pages.length}
                query={query}
                onStartOutreach={onStartOutreach}
                done={(info, newList) => {
                  reset()
                  if (newList) {
                    setList(newList)
                    setSource(null)
                    setQ('')
                    setAgent('')
                    setView('all')
                  }
                  tell(info)
                  refresh()
                }}
              />
            ) : (
              <div className="ab-line ab-cap">
                <b>
                  {loading
                    ? 'Searching…'
                    : total !== undefined
                      ? total.toLocaleString() + (total === 1 ? ' contact' : ' contacts')
                      : cards.length + (more ? '+' : '') + ' contacts on this page'}
                </b>
                <div className="ab-row">
                  {oversight && actor.write && !!checked.length && (
                    <button disabled={busy} onClick={() => show('transfer')}>
                      Reassign {checked.length}
                    </button>
                  )}
                  {canPrint && (
                    <button disabled={!checked.length || busy} onClick={() => void printList()}>
                      Mailing labels {checked.length || ''}
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="ab-scroll" key={pages.length}>
              {cards.map((c) => (
                <div
                  key={c.id}
                  className={
                    'ab-entry' +
                    (current?.id === c.id ? ' ab-selected' : '') +
                    (matches || checked.includes(c.id) ? ' ab-picked' : '')
                  }
                >
                  {selectable && (
                    <input
                      aria-label={'Select ' + c.name}
                      type="checkbox"
                      checked={!!matches || checked.includes(c.id)}
                      disabled={!!matches || loading}
                      onChange={() =>
                        select((old) =>
                          old.includes(c.id) ? old.filter((id) => id !== c.id) : [...old, c.id],
                        )
                      }
                    />
                  )}
                  <button
                    aria-pressed={current?.id === c.id}
                    onClick={() => {
                      pick(c.id)
                      detail(true)
                      fail('')
                      tell('')
                    }}
                  >
                    <span className="ab-avatar">{initial(c.name)}</span>
                    <span className="ab-grow">
                      <b>
                        {c.name}{' '}
                        {c.favorite ? <Star size={13} fill="#d69e24" stroke="#d69e24" /> : null}
                      </b>
                      <small>{c.phone || c.email || c.organization || 'Name only'}</small>
                    </span>
                    <span className="ab-end">
                      <small>{!personal && (c.agent || 'Unassigned')}</small>
                      <small className={c.follow_up && c.follow_up <= today ? 'ab-urgent' : ''}>
                        {c.follow_up || 'No next date'}
                      </small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                </div>
              ))}
              {!cards.length && !loading && (
                <div className="ab-empty">
                  <FolderOpen />
                  {q || view !== 'all' || fieldFilterCount > 0 ? (
                    <>
                      <h3>No contacts match your filters</h3>
                      <p>Try clearing your search or filters to see all contacts in this book.</p>
                      <div className="ab-row" style={{ justifyContent: 'center', marginTop: 12 }}>
                        <button
                          type="button"
                          className="ab-primary"
                          onClick={() => {
                            setQ('')
                            setView('all')
                            clearFieldFilters()
                          }}
                        >
                          Clear filters
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h3>
                        {book === 'private'
                          ? 'Your personal address book is empty'
                          : 'No contacts in this address book yet'}
                      </h3>
                      <p>
                        Add your first contact or import a CSV / vCard file from your phone or Google
                        Contacts to get started quickly.
                      </p>
                      {actor.write && (
                        <div className="ab-row" style={{ justifyContent: 'center', marginTop: 12 }}>
                          <button type="button" className="ab-primary" onClick={() => show('create')}>
                            <Plus size={15} /> Add first contact
                          </button>
                          <button type="button" onClick={() => show('import')}>
                            <Upload size={15} /> Import CSV / vCard
                          </button>
                          {book === 'private' && (
                            <button type="button" onClick={() => setBook('business')}>
                              View Brokerage book
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
            <footer className="ab-line">
              <button
                disabled={!pages.length || loading || !!matches}
                onClick={() => {
                  setPages((p) => p.slice(0, -1))
                  pick('')
                }}
              >
                <ArrowLeft size={14} /> Back
              </button>
              <span>
                Page {pages.length + 1}
                {total !== undefined && total > 0
                  ? ` of ${Math.max(1, Math.ceil(total / 40)).toLocaleString()}`
                  : ''}
              </span>
              <button
                disabled={!more || !cards.length || loading || !!matches}
                onClick={() => {
                  const last = cards[cards.length - 1]
                  setPages((p) => [...p, { after: last.name, key: last.id }])
                  pick('')
                }}
              >
                Next <ArrowRight size={14} />
              </button>
            </footer>
          </section>
          {current && (
            <section className="ab-profile" key={current.id}>
              <button className="ab-back" onClick={() => (focus ? reset() : detail(false))}>
                <ArrowLeft size={16} /> Contacts
              </button>
              <div className="ab-line">
                <div className="ab-row">
                  <span className="ab-avatar ab-big">{initial(current.name)}</span>
                  <div>
                    <h2>{current.name}</h2>
                    <small>
                      {current.crm_id
                        ? pretty(current.stage) + ' · ' + current.kind
                        : books[book] + ' contact'}
                    </small>
                  </div>
                </div>
                <div className="ab-row">
                  {actor.write && !current.deleted_at && (
                    <>
                      <button
                        disabled={busy}
                        aria-label="Favorite"
                        aria-pressed={!!current.favorite}
                        onClick={() => void save('favorite', { value: !current.favorite })}
                      >
                        <Star size={17} fill={current.favorite ? '#e9b73b' : 'none'} />
                      </button>
                      <button onClick={() => show('edit')}>Edit</button>
                    </>
                  )}
                </div>
              </div>
              {current.deleted_at ? (
                <p className="ab-notice">
                  {current.merged_into ? 'Merged duplicate. ' : ''}In Trash.{' '}
                  {canDelete
                    ? 'Select this record in the list to recover it.'
                    : 'Contact management to request recovery.'}
                </p>
              ) : (
                reach(current)
              )}
              {strings(current.blocked).length > 0 && (
                <p className="ab-urgent">Restricted · {strings(current.blocked).join(', ')}</p>
              )}
              <div className="ab-plan">
                <small>NEXT STEP</small>
                <h3>{current.next_action || 'No next step scheduled'}</h3>
                {current.follow_up && (
                  <p className={current.follow_up <= today ? 'ab-urgent' : ''}>
                    {current.follow_up < today
                      ? 'Overdue · '
                      : current.follow_up === today
                        ? 'Due today · '
                        : ''}
                    {current.follow_up}
                  </p>
                )}
                {actor.write && !current.deleted_at && !current.archived && (
                  <div className="ab-row">
                    <button className="ab-primary" onClick={() => show('follow')}>
                      {current.follow_up ? 'Reschedule' : 'Set follow-up'}
                    </button>
                    <button onClick={() => show('log')}>
                      <Check size={15} /> Log activity
                    </button>
                  </div>
                )}
              </div>
              <dl>
                {[
                  ['Phone', current.phone],
                  ['Email', current.email],
                  ['Mailing address', current.address],
                  ['Organization', current.organization],
                  ['Household', current.household],
                  ['Properties', current.properties],
                  ['Agency disclosure', current.agency_disclosure],
                  ['Anti-discrimination', current.discrimination_disclosure],
                  ['Labels', strings(current.tags).join(' · ')],
                  ['Details', current.extra],
                  ['Assigned agent', !personal && (current.agent || 'Unassigned')],
                  ['Added by', current.creator || 'Unknown'],
                  ['Source', sourceLabel(current.source)],
                ].map(([key, value]) =>
                  value ? (
                    <div key={String(key)}>
                      <dt>{key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
              <div className="ab-row">
                {current.crm_id && !current.deleted_at && !preview && (
                  <a href={'/marketing/crm/' + encodeURIComponent(current.id)}>Open CRM ↗</a>
                )}
                {actor.write && !current.deleted_at && (
                  <>
                    {!current.crm_id && !current.archived && (
                      <button onClick={() => show(personal ? 'copy' : 'promote')}>
                        {personal ? 'Copy to Brokerage' : 'Start CRM'}
                      </button>
                    )}
                    {oversight && <button onClick={() => show('assign')}>Reassign</button>}
                    <button onClick={() => show('archive')}>
                      {current.archived ? 'Restore' : 'Archive'}
                    </button>
                  </>
                )}
              </div>
              <div className="ab-history">
                <h3>Directory history</h3>
                {history.length === 0 && <small>No directory activity recorded.</small>}
                {history.map((h, i) => (
                  <div key={i}>
                    <b>{h.action}</b>
                    <p>{describeActivity(h)}</p>
                    <small>
                      {h.actor} · {h.created_at} UTC
                    </small>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
        )}
        {mode && (
          <Modal title={titles[mode]} busy={busy} close={() => show(null)}>
            {error && <p role="alert">{error}</p>}
            {mode === 'guide' ? (
              <Guide preview={preview} />
            ) : mode === 'import' ? (
              <ImportCards
                preview={preview}
                book={book}
                api={api}
                loading={busy}
                onBusy={setBusy}
                done={refresh}
              />
            ) : mode === 'labels' ? (
              <>
                <p>
                  {labels.length} addresses · {checked.length - labels.length} skipped for
                  duplicate, missing or restricted addresses. Review before printing.
                </p>
                <div className="ab-labels">
                  {labels.map((l) => (
                    <div key={l.address}>
                      <b>{l.name}</b>
                      <br />
                      {l.address}
                    </div>
                  ))}
                </div>
                <button
                  className="ab-primary"
                  disabled={!labels.length}
                  onClick={() => window.print()}
                >
                  Print labels
                </button>
              </>
            ) : !current && mode !== 'create' && mode !== 'transfer' ? (
              <p role="alert">
                This contact is no longer available in this view. Close and select a contact.
              </p>
            ) : mode === 'mail' && current ? (
              <div className="ab-stack">
                <b>{current.name}</b>
                <p style={{ whiteSpace: 'pre-line' }}>{current.address}</p>
                <small>Log the mailing after it goes out.</small>
              </div>
            ) : (
              <form className="ab-stack" onSubmit={submit}>
                {fields()}
                <button className="ab-primary" disabled={busy}>
                  {busy
                    ? 'Saving…'
                    : mode === 'archive'
                      ? current?.archived
                        ? 'Restore'
                        : 'Archive'
                      : mode === 'copy'
                        ? 'Create brokerage copy'
                        : 'Save'}
                </button>
              </form>
            )}
          </Modal>
        )}
      </div>
    </div>
  )
}
