import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  createNotificationFeed,
  notificationAge,
  notificationDate,
  notificationPath,
  type NotificationSnapshot,
} from '../notification-feed'

const rows = [
  {
    id: 'one',
    message: 'New listing inquiry',
    created_at: '2026-10-26 13:00:00',
    is_read: 0,
    action_url: '/leads',
    type: 'leads',
  },
  { id: 'two', message: 'Review completed', created_at: '2026-10-25T13:00:00Z', is_read: 1 },
]
const response = (data: unknown = rows, status = 200) =>
  new Response(JSON.stringify({ success: status === 200, data }), { status })
let visible: boolean, online: boolean
let win: EventTarget, doc: EventTarget
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>
let feed: ReturnType<typeof createNotificationFeed>
let snapshots: NotificationSnapshot[]
const latest = () => snapshots[snapshots.length - 1]
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-26T13:01:00Z'))
  visible = true
  online = true
  win = new EventTarget()
  doc = new EventTarget()
  Object.defineProperty(doc, 'visibilityState', { get: () => (visible ? 'visible' : 'hidden') })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('navigator', {
    get onLine() {
      return online
    },
  })
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => response())
  vi.stubGlobal('fetch', fetchMock)
  snapshots = []
  feed = createNotificationFeed((snapshot) => snapshots.push(snapshot))
})
afterEach(() => {
  feed.dispose()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('uses only the supported REST feed, without EventSource connections or repeated console errors', async () => {
  const stream = vi.fn()
  vi.stubGlobal('EventSource', stream)
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  feed.start()
  await settle()
  await vi.advanceTimersByTimeAsync(9000)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][0]).toBe('/api/notifications')
  expect(stream).not.toHaveBeenCalled()
  expect(errors).not.toHaveBeenCalled()
  expect(latest().notifications.map((item) => item.is_read)).toEqual([false, true])
})

it('backs off repeated failures instead of retrying every five seconds', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network unavailable'))
  feed.start()
  await settle()
  expect(latest().error).toContain('could not be refreshed')
  await vi.advanceTimersByTimeAsync(59999)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(119999)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

it('pauses while hidden or offline and refreshes when the app becomes available', async () => {
  feed.start()
  await settle()
  visible = false
  doc.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(90000)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  visible = true
  doc.dispatchEvent(new Event('visibilitychange'))
  await settle()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  online = false
  win.dispatchEvent(new Event('offline'))
  expect(latest().error).toContain('offline')
  await vi.advanceTimersByTimeAsync(90000)
  expect(fetchMock).toHaveBeenCalledTimes(2)
  online = true
  win.dispatchEvent(new Event('online'))
  await settle()
  expect(fetchMock).toHaveBeenCalledTimes(3)
  expect(latest().error).toBe('')
})

it('shares an in-flight refresh and aborts it when the signed-in scope ends', async () => {
  let signal: AbortSignal | null | undefined
  fetchMock.mockImplementationOnce((_url, init) => {
    signal = init?.signal
    return new Promise((_resolve, reject) =>
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    )
  })
  feed.start()
  const first = feed.refresh(),
    second = feed.refresh()
  win.dispatchEvent(new Event('focus'))
  expect(first).toBe(second)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const count = snapshots.length
  feed.dispose()
  await settle()
  expect(signal?.aborted).toBe(true)
  expect(snapshots).toHaveLength(count)
  expect(vi.getTimerCount()).toBe(0)
})

it('times out a hung request and offers a retry', async () => {
  fetchMock.mockImplementationOnce(
    (_url, init) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        )
      )
  )
  feed.start()
  await vi.advanceTimersByTimeAsync(15000)
  expect(latest().loading).toBe(false)
  expect(latest().error).toContain('could not be refreshed')
  await feed.refresh()
  expect(latest().notifications).toHaveLength(2)
})

it('stops automatic requests after an expired session until explicitly retried', async () => {
  fetchMock.mockResolvedValueOnce(response(null, 401))
  feed.start()
  await settle()
  expect(latest().error).toContain('Sign in again')
  await vi.advanceTimersByTimeAsync(600000)
  win.dispatchEvent(new Event('focus'))
  await settle()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await feed.refresh()
  expect(latest().error).toBe('')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('saves read and dismiss actions without decrementing already-read counts', async () => {
  feed.start()
  await settle()
  await feed.markRead('two')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await feed.markRead('one')
  expect(latest().notifications.every((item) => item.is_read)).toBe(true)
  expect(fetchMock.mock.calls[1][0]).toBe('/api/notifications/one/read')
  await feed.dismiss('two')
  expect(latest().notifications.map((item) => item.id)).toEqual(['one'])
  expect(fetchMock.mock.calls[2][1]?.method).toBe('DELETE')
})

it('does not let a stale refresh undo a successful read action', async () => {
  feed.start()
  await settle()
  let resolve: (value: Response) => void = () => {}
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      })
  )
  const refresh = feed.refresh()
  await feed.markRead('one')
  resolve(response(rows))
  await refresh
  expect(latest().notifications.find((item) => item.id === 'one')?.is_read).toBe(true)
})

it('deduplicates pending actions and preserves notifications when saving fails', async () => {
  feed.start()
  await settle()
  let resolve: (value: Response) => void = () => {}
  fetchMock.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      })
  )
  const dismiss = feed.dismiss('one')
  await feed.dismiss('one')
  expect(latest().pending).toEqual(['one'])
  expect(fetchMock).toHaveBeenCalledTimes(2)
  resolve(response(null, 500))
  await dismiss
  expect(latest().notifications).toHaveLength(2)
  expect(latest().actionError).toContain('could not be saved')
  expect(latest().pending).toEqual([])
})

it('marks the feed read only after the server accepts the bulk action', async () => {
  feed.start()
  await settle()
  await feed.markAllRead()
  expect(fetchMock.mock.calls[1][0]).toBe('/api/notifications/read-all')
  expect(latest().notifications.filter((item) => !item.is_read)).toHaveLength(0)
})

it('formats SQLite UTC timestamps correctly and rejects unsafe notification links', () => {
  expect(notificationDate('2026-10-26 13:00:00')?.toISOString()).toBe('2026-10-26T13:00:00.000Z')
  expect(notificationAge('2026-10-26 13:00:00')).toBe('1m ago')
  expect(notificationAge('invalid')).toBe('Date unavailable')
  expect(notificationPath('/leads?id=one')).toBe('/leads?id=one')
  for (const path of [
    '//external.example',
    '/\\external.example',
    'javascript:alert(1)',
    '/\nexternal',
  ])
    expect(notificationPath(path)).toBeNull()
})

it('rechecks active device sessions every ten seconds and accepts unchanged conditional responses', async () => {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ success: true, data: rows }), { headers: { ETag: '"first"' } })
  )
  feed.start()
  await settle()
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 304, headers: { ETag: '"first"' } }))
  await vi.advanceTimersByTimeAsync(10000)
  expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('If-None-Match')).toBe('"first"')
  expect(latest().notifications).toHaveLength(2)
  expect(latest().error).toBe('')
})
it('does not advance the conditional tag from a refresh discarded after a mutation', async () => {
  feed.start()
  await settle()
  let complete!: (response: Response) => void
  fetchMock.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        complete = resolve
      })
  )
  const refresh = feed.refresh()
  await feed.dismiss('one')
  complete(
    new Response(JSON.stringify({ success: true, data: rows }), {
      headers: { ETag: '"discarded"' },
    })
  )
  await refresh
  await feed.refresh()
  expect(
    new Headers(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1]?.headers).has(
      'If-None-Match'
    )
  ).toBe(false)
})
it('synchronizes same-user tabs immediately and never broadcasts notification data to other scopes', async () => {
  class Channel {
    static all = new Map<string, Set<Channel>>()
    onmessage: ((event: MessageEvent) => void) | null = null
    constructor(readonly name: string) {
      const peers = Channel.all.get(name) || new Set()
      peers.add(this)
      Channel.all.set(name, peers)
    }
    postMessage(data: unknown) {
      for (const peer of Channel.all.get(this.name) || [])
        if (peer !== this) queueMicrotask(() => peer.onmessage?.({ data } as MessageEvent))
    }
    close() {
      Channel.all.get(this.name)?.delete(this)
    }
  }
  vi.stubGlobal('BroadcastChannel', Channel)
  let serverRows = [...rows]
  fetchMock.mockImplementation(async (_path, options) => {
    if (options?.method === 'DELETE') serverRows = serverRows.filter((row) => row.id !== 'one')
    return response(serverRows)
  })
  let second: NotificationSnapshot | undefined, other: NotificationSnapshot | undefined
  feed.dispose()
  feed = createNotificationFeed((snapshot) => snapshots.push(snapshot), { scope: 'tenant:user-a' })
  const peer = createNotificationFeed(
    (snapshot) => {
      second = snapshot
    },
    { scope: 'tenant:user-a' }
  )
  const foreign = createNotificationFeed(
    (snapshot) => {
      other = snapshot
    },
    { scope: 'tenant:user-b' }
  )
  try {
    feed.start()
    peer.start()
    foreign.start()
    await settle()
    let completePeer!: (response: Response) => void
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          completePeer = resolve
        })
    )
    const stalePeer = peer.refresh()
    await feed.dismiss('one')
    await settle()
    completePeer(response(rows))
    await stalePeer
    await settle()
    expect(second!.notifications.map((row) => row.id)).toEqual(['two'])
    expect(other!.notifications.map((row) => row.id)).toEqual(['one', 'two'])
  } finally {
    peer.dispose()
    foreign.dispose()
  }
})
