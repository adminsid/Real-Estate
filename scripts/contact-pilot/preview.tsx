// Standalone demonstration. No credentials, network, personal records or persistence.
import { createRoot } from 'react-dom/client'
import { Directory } from '../../src/components/directory/Directory'
import {
  destination,
  type Card,
  type Book,
  type HistoryItem,
  type Transport,
} from '../../src/components/directory/model'
import { getLocalDateString } from '../../src/utils/date'

const broker = 'Gobinda Lama'
const actor = { name: broker, role: 'broker', write: true, export: true }
const agents = [
  { id: 'broker', name: broker, is_active: 1 },
  { id: 'a', name: 'Agent A', is_active: 1 },
  { id: 'b', name: 'Agent B', is_active: 1 },
  { id: 'old', name: 'Former agent', is_active: 0 },
]
const date = (n: number) => {
  const day = new Date()
  day.setDate(day.getDate() + n)
  return getLocalDateString(day)
}
const cards: Card[] = []
const history = new Map<string, HistoryItem[]>()
function log(id: string, action: string, detail: string, actor = broker) {
  history.set(id, [
    { actor, action, detail, created_at: new Date().toISOString().slice(0, 19).replace('T', ' ') },
    ...(history.get(id) || []),
  ])
}
function add(name: string, details: Partial<Card> = {}, book: Book = 'business') {
  const id = 'demo-' + cards.length
  const card: Card = {
    id,
    name,
    book,
    assigned_to: 'broker',
    creator: broker,
    agent: broker,
    agent_active: 1,
    revision: 1,
    phone: '',
    email: '',
    address: '',
    organization: '',
    household: '',
    properties: '',
    extra: '',
    tags: '[]',
    blocked: '[]',
    favorite: 0,
    stage: '',
    kind: '',
    crm_id: '',
    source: 'Address book',
    archived: 0,
    follow_up: '',
    next_action: '',
    ...details,
  }
  if (card.stage) card.crm_id = id
  cards.push(card)
  log(id, 'Created', card.source, card.creator)
  return card
}
const example = add('Avery Sample', {
  agency_disclosure: 'requested',
  discrimination_disclosure: 'requested',
  stage: 'active_client',
  kind: 'seller',
  phone: '(202) 555-0100',
  email: 'avery@example.test',
  address: '10 Example Lane\nSample City, NY 00000',
  tags: '["Exclusive seller","Queens"]',
  properties: '10 Example Lane · Sample listing',
  next_action: 'Confirm both disclosures before meeting',
  follow_up: date(0),
  favorite: 1,
})
log(
  example.id,
  'Disclosures requested',
  'Agency and anti-discrimination forms. Office to confirm email before sending.',
)
add('Bailey Example', {
  phone: '202-555-0102',
  stage: 'lead',
  kind: 'buyer',
  assigned_to: 'a',
  creator: 'Agent A',
  tags: '["Open house"]',
  blocked: '["sms"]',
})
add('Casey Sample', {
  phone: '202-555-0103',
  email: 'casey@example.test',
  address: example.address,
  assigned_to: 'b',
  stage: 'active_client',
  kind: 'seller',
  creator: 'Agent B',
  next_action: 'Discuss showing feedback',
  follow_up: date(-2),
})
add('Devon Demo', {
  assigned_to: 'old',
  email: 'devon@example.test',
  creator: 'Former agent',
  address: '11 Sample Lane\nSample City, NY 00000',
  stage: 'past_client',
  kind: 'seller',
})
add('Emery Example', {
  assigned_to: 'a',
  address: '15 Example Lane',
  blocked: '["mail"]',
  phone: '202-555-0105',
})
add('Finley Sample', {
  source: 'Google CSV',
  phone: '202-555-0106',
  organization: 'Example Title',
  tags: '["Title"]',
})
add('Gray Demo')
add('Personal Example', { phone: '202-555-0107' }, 'private')
add(
  'Example Holdings',
  {
    properties: '25 Sample Street · Synthetic research · ' + date(-3),
    organization: 'Example Holdings',
    address: '25 Sample Street',
    tags: '["Research"]',
  },
  'prospect',
)

export async function simulate(path: string, b?: Record<string, any>) {
  const url = new URL(path, 'https://offline.invalid'),
    params = url.searchParams,
    book = params.get('book') as Book,
    route = url.pathname.split('/').pop()
  const study = cards.filter((c) => c.book === book)
  const agent = (id: string) => agents.find((a) => a.id === id)
  if (route === 'agents') return agents
  if (route === 'history') return history.get(params.get('id') || '') || []
  if (route === 'sources') {
    return [
      ...new Set(
        study
          .filter(
            (c) =>
              !!c.archived === (params.get('view') === 'archived') &&
              (!params.get('agent') || params.get('agent') === c.assigned_to),
          )
          .map((c) => c.source?.trim() || ''),
      ),
    ].sort()
  }
  if (route === 'directory') {
    const view = params.get('view'),
      q = (params.get('q') || '').toLowerCase(),
      a = params.get('agent')
    const rows = study
      .filter((c) => {
        if (
          params.has('source') &&
          (c.source || '').trim().toLowerCase() !== params.get('source')!.trim().toLowerCase()
        )
          return false
        if (params.get('focus') && params.get('focus') !== c.id) return false
        const text = [
          c.name,
          c.phone,
          c.email,
          c.organization,
          c.address,
          c.household,
          c.properties,
          c.tags,
          c.extra,
          c.phone.replace(/\D/g, ''),
        ]
          .join(' ')
          .toLowerCase()
        if (
          !!c.archived !== (view === 'archived') ||
          !text.includes(q) ||
          (a && c.assigned_to !== a)
        )
          return false
        if (view === 'favorites') return c.favorite
        if (view === 'due') return c.follow_up && c.follow_up <= date(0)
        if (view === 'missing') return !c.follow_up || !c.next_action
        if (view === 'disclosures')
          return [c.agency_disclosure, c.discrimination_disclosure].some(
            (v) => v === 'sent' || v === 'requested',
          )
        if (view === 'sellers')
          return c.stage === 'active_client' && ['both', 'seller'].includes(c.kind)
        if (view === 'mail') return !!destination(c, 'mail')
        if (view === 'unassigned') return !agent(c.assigned_to)?.is_active
        if (view === 'plain') return !c.crm_id
        return true
      })
      .sort((x, y) => x.name.localeCompare(y.name))
    const start = rows.findIndex((c) => c.id === params.get('key')) + 1
    return {
      cards: rows.slice(start, start + 40).map((c) => ({
        ...c,
        agent: agent(c.assigned_to)?.name || '',
        agent_active: agent(c.assigned_to)?.is_active || 0,
      })),
      more: rows.length > start + 40,
    }
  }
  if (!b) throw Error('Choose an action')
  if (route === 'transfer') {
    for (const item of b!.records) {
      const card = study.find((c) => c.id === item.id)!
      card.assigned_to = b!.agent
      card.revision++
      log(card.id, 'Reassigned', agent(b!.agent)!.name)
    }
    return { id: b!.records[0].id }
  }
  if (route === 'labels') {
    const seen = new Set<string>()
    return study.filter((c) => {
      const k = destination(c, 'mail').toLowerCase().trim()
      if (!b.ids.includes(c.id) || !k || seen.has(k)) return false
      seen.add(k)
      return true
    })
  }
  function data(f: Record<string, any>) {
    return { ...f, tags: JSON.stringify(f.tags || []), blocked: JSON.stringify(f.blocked || []) }
  }
  if (route === 'check' || route === 'import')
    return b.rows.map((r: Record<string, any>) => {
      if (
        study.some(
          (c) =>
            c.name.toLowerCase() === r.name.toLowerCase() ||
            (r.email && r.email === c.email) ||
            (r.phone && c.phone.replace(/\D/g, '') === r.phone.replace(/\D/g, '')),
        )
      )
        return 'Review'
      if (route === 'import') add(r.name, { ...data(r), source: b.format }, book)
      return 'Ready'
    })
  if (route === 'create') return { id: add(b.name, data(b), book).id }
  const c = study.find((item) => item.id === b.id)
  if (!c) throw Error('Unavailable in preview')
  if (route === 'assign') {
    c.assigned_to = b.agent
    log(c.id, 'Reassigned', agent(b.agent)!.name)
  }
  if (route === 'archive') {
    c.archived = Number(b.value)
    log(c.id, b.value ? 'Archived' : 'Restored', '')
  }
  if (route === 'favorite') c.favorite = Number(b.value)
  if (route === 'follow') {
    c.follow_up = b.day
    c.next_action = b.action
    log(c.id, 'Follow-up', b.day + ' · ' + b.action)
  }
  if (route === 'log') {
    log(c.id, b.action, b.detail)
    if (b.forms === 'agency' || b.forms === 'both') c.agency_disclosure = b.action.split(' ')[1]
    if (b.forms === 'discrimination' || b.forms === 'both')
      c.discrimination_disclosure = b.action.split(' ')[1]
  }
  if (route === 'promote') {
    c.book = 'business'
    c.stage = b.stage
    c.kind = b.kind
    c.crm_id = c.id
    log(c.id, 'Started CRM', b.kind)
  }
  if (route === 'edit') {
    Object.assign(c, data(b))
    log(c.id, 'Updated', 'Contact details')
  }
  c.revision++
  return { id: c.id }
}
const api: Transport = async <T,>(path: string, body?: object) => (await simulate(path, body)) as T
export async function previewScreen() {
  const firstPage = (await simulate('/api/contacts/directory?book=business')) as {
    cards: Card[]
    more: boolean
  }
  return <Directory actor={actor} api={api} preview initialPage={firstPage} />
}
if (typeof document !== 'undefined')
  void previewScreen().then((page) => createRoot(document.getElementById('root')!).render(page))
