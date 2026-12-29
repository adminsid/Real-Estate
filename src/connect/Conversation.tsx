import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { MessageCircle, Send } from 'lucide-react'
import { connectApi, errorMessage, type Message } from './api'
import { ListingNotice, PropertyPreview, type Property } from './Feed'

const time = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' })

interface MessagePage { messages: Message[]; more: boolean }

function MessageProperty({ source, id }: { source: string; id: string }) {
  const [property, setProperty] = useState<Property | null>(null)
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void connectApi<{ property: Property | null }>('/property/' + source + '/' + id, undefined, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setProperty(value.property); setChecked(true) } })
      .catch(() => { if (!controller.signal.aborted) setChecked(true) })
    return () => controller.abort()
  }, [source, id])
  return property ? <PropertyPreview property={property} /> : <p className="muted">{checked ? 'Current listing details are unavailable.' : 'Checking property…'}</p>
}

export function Conversation({ contact, name, role, canWrite, initialDraft = '', onRead }: {
  contact: string; name: string; role: 'client' | 'agent'; canWrite: boolean; initialDraft?: string; onRead?: () => void
}) {
  const endpoint = '/conversations/' + encodeURIComponent(contact)
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [more, setMore] = useState(false)
  const [draft, setDraft] = useState(initialDraft)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [older, setOlder] = useState(false)
  const attempts = useRef<{ text: string; id: string }>()
  const acknowledged = useRef(0)
  const olderPageLoaded = useRef(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const listing = params.get('listing')
    if (!listing || !/^[\w-]{1,40}\/[\w-]{1,120}$/.test(listing) || role !== 'client') return
    const controller = new AbortController()
    void connectApi<{ property: Property | null }>('/property/' + listing, undefined, controller.signal).then(({property}) => {
      if (!controller.signal.aborted && property) setDraft('Hi ' + name.split(' ')[0] + ', ' + (params.get('intent') === 'tour' ? 'I’d like to discuss a viewing for ' : 'I have a question about ') + property.address + '.\n' + window.location.origin + property.url)
    }).catch(() => undefined)
    return () => controller.abort()
  }, [name, role])

  const load = useCallback(async (signal?: AbortSignal) => {
    const page = await connectApi<MessagePage>(endpoint, undefined, signal)
    if (signal?.aborted) return
    setMessages(current => {
      const known = new Map((current || []).map(item => [item.seq, item]))
      for (const item of page.messages) known.set(item.seq, item)
      return [...known.values()].sort((a, b) => a.seq - b.seq)
    })
    if (!olderPageLoaded.current) setMore(page.more)
  }, [endpoint])

  useEffect(() => {
    const controller = new AbortController()
    let busy = false
    async function refresh() {
      if (busy || document.hidden) return
      busy = true
      try { await load(controller.signal) }
      catch (err) { if (!controller.signal.aborted) setError(errorMessage(err)) }
      finally { busy = false }
    }
    void refresh()
    const interval = window.setInterval(refresh, 5000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  useEffect(() => {
    const last = messages?.[messages.length - 1]?.seq || 0
    if (last <= acknowledged.current || document.hidden) return
    acknowledged.current = last
    void connectApi(endpoint, { readThrough: last }).then(onRead).catch(() => { acknowledged.current = 0 })
  }, [messages, endpoint, onRead])

  async function send(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || sending) return
    setError('')
    setSending(true)
    if (attempts.current?.text !== text) attempts.current = { text, id: crypto.randomUUID() }
    try {
      await connectApi(endpoint, { command: attempts.current.id, message: text })
      attempts.current = undefined
      setDraft('')
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  async function loadOlder() {
    if (!messages?.length) return
    setOlder(true)
    setError('')
    try {
      const page = await connectApi<MessagePage>(endpoint + '?before=' + messages[0].seq)
      olderPageLoaded.current = true
      setMessages(current => [...page.messages, ...(current || [])])
      setMore(page.more)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setOlder(false)
    }
  }

  return <section className="panel thread" aria-labelledby="thread-name">
    <header className="thread-header">
      <div className="soft-icon"><MessageCircle size={19} /></div>
      <div><h2 id="thread-name">{name}</h2><p>Private conversation</p></div>
    </header>
    <div className="thread-content">
      {messages === null && !error && <p role="status">Loading messages…</p>}
      {messages?.length === 0 && <div className="thread-empty"><MessageCircle size={25} /><h3>Start the conversation</h3><p>Send a message when you’re ready.</p></div>}
      {more && <button type="button" className="btn secondary older" disabled={older} onClick={() => void loadOlder()}>Load earlier messages</button>}
      <ol className="message-list" aria-label="Conversation history">
        {messages?.map(item => <li key={item.id} data-mine={item.author === role}>
          <div className="message-meta"><strong>{item.name}</strong><time dateTime={new Date(item.sentAt * 1000).toISOString()}>{time.format(item.sentAt * 1000)} ET</time></div>
          <p>{item.body}</p>
          {item.propertySource && item.propertyId && <MessageProperty source={item.propertySource} id={item.propertyId} />}
        </li>)}
      </ol>
    </div>
    {error && <p className="form-error thread-error" role="alert">{error}</p>}
    {messages?.some(item=>item.propertySource) && <ListingNotice />}
    {canWrite && <form className="compose" onSubmit={send}>
      <label htmlFor="connect-message" className="sr-only">Your message</label>
      <textarea id="connect-message" placeholder="Write a message…" rows={2} maxLength={4000} required value={draft}
        onChange={event => setDraft(event.target.value)} disabled={sending} />
      <button className="btn primary" type="submit" disabled={sending || !draft.trim()}><Send size={16} /> {sending ? 'Sending…' : 'Send'}</button>
    </form>}
  </section>
}
