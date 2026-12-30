import { beforeEach, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  authenticated: false,
  loading: false,
  path: '/',
  search: '',
  effect: undefined as undefined | (() => void | (() => void)),
  feed: { start: vi.fn(), dispose: vi.fn() },
}))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: () => unknown) => [initial(), vi.fn()],
  useRef: () => ({ current: null }),
  useEffect: (effect: () => void | (() => void)) => {
    state.effect = effect
  },
}))
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: state.path, search: state.search }),
}))
vi.mock('./AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.authenticated,
    isLoading: state.loading,
    user: { id: 'u1', tenantId: 't1', role: 'broker' },
  }),
}))
vi.mock('@/lib/notification-feed', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notification-feed')>()),
  createNotificationFeed: () => state.feed,
}))
import { NotificationProvider } from './NotificationContext'

beforeEach(() => {
  vi.clearAllMocks()
  state.authenticated = false
  state.loading = false
  state.path = '/'
  state.search = ''
})
function mount() {
  NotificationProvider({ children: null })
  return state.effect?.()
}

it('does not load notifications while signed out or session loading', () => {
  mount()
  state.authenticated = true
  state.loading = true
  mount()
  expect(state.feed.start).not.toHaveBeenCalled()
})
it.each([
  '/inventory/mls',
  '/inventory/listings/private-id',
  '/marketing/crm',
  '/transactions',
  '/hr',
])('keeps notifications enabled on workspace page %s', (path) => {
  state.authenticated = true
  state.path = path
  mount()
  expect(state.feed.start).toHaveBeenCalledOnce()
})
it.each([
  ['/public/listings/public-id', ''],
  ['/p/property-slug', ''],
  ['/s/share-code', ''],
  ['/inventory/listings/public-id', '?preview=true'],
  ['/inventory/listings/public-id', '?sharedBy=agent'],
  ['/login', ''],
  ['/signup', ''],
  ['/reset-password', ''],
])('does not load private notifications on public page %s%s', (path, search) => {
  state.authenticated = true
  state.path = path
  state.search = search
  mount()
  expect(state.feed.start).not.toHaveBeenCalled()
})
it('starts the signed-in feed and disposes it when its session scope ends', () => {
  state.authenticated = true
  const cleanup = mount()
  expect(state.feed.start).toHaveBeenCalledOnce()
  cleanup?.()
  expect(state.feed.dispose).toHaveBeenCalledOnce()
})
