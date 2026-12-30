import type { NavItem } from './constants/navigation'

/** Match canonical detail routes as well as their navigation landing pages. */
export function sidebarItemActive(current: string, item: Pick<NavItem, 'id' | 'path'>): boolean {
  const [pathname, search = ''] = current.split('?')
  const [target, targetSearch] = item.path.split('?')
  const within = (path: string) => pathname === path || pathname.startsWith(`${path}/`)
  if (item.id === 'mls') return within('/listings') || within('/inventory/mls') || within('/inventory/listings')
  if (item.id === 'deals') return within('/transactions') && !within('/transactions/cma') && !within('/transactions/desk')
  if (item.id === 'settings' && new URLSearchParams(search).get('tab') === 'pilot') return false
  if (targetSearch && !Array.from(new URLSearchParams(targetSearch)).every(([key, value]) => new URLSearchParams(search).get(key) === value)) return false
  return target === '/' ? pathname === '/' : within(target)
}
