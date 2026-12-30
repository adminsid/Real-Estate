import { beforeEach, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'

const state = vi.hoisted(() => ({ cells: [] as unknown[], cursor: 0 }))
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useEffect() {},
  useState(initial: unknown) {
    const slot = state.cursor++
    if (!(slot in state.cells)) state.cells[slot] = typeof initial === 'function' ? initial() : initial
    return [state.cells[slot], (next: unknown) => { state.cells[slot] = typeof next === 'function' ? next(state.cells[slot]) : next }]
  },
}))
import { ListingGallery } from './ListingContent'
import { ListingImage } from './ListingImage'

function find(node: ReactNode, predicate: (element: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>>[] {
  if (!node || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(child => find(child, predicate))
  if (!('props' in node)) return []
  const element = node as ReactElement<Record<string, unknown>>
  return [...(predicate(element) ? [element] : []), ...find(element.props.children as ReactNode, predicate)]
}
const listing = { id: 'l1', address: 'Photo test', heroMediaUrl: 'https://workspace.example/api/media/l1/hero.jpg' }
const render = () => { state.cursor = 0; return ListingGallery({ listing }) }
beforeEach(() => { state.cells = []; state.cursor = 0 })

it('retains a failed photo through metadata rerenders and provides a retry that remounts its image', () => {
  const before = find(render(), node => node.type === ListingImage)[0]
  ;(before.props.onError as () => void)()
  const after = render()
  expect(find(after, node => node.type === ListingImage)).toHaveLength(1)
  expect(find(after, node => node.props.className === 'listing-no-photo')).toHaveLength(0)
  const retry = find(after, node => node.type === 'button' && node.props.children === 'Retry photos')[0]
  expect(retry).toBeDefined()
  ;(retry.props.onClick as () => void)()
  const restored = render()
  expect(find(restored, node => node.type === ListingImage)[0].key).not.toBe(before.key)
  expect(find(restored, node => node.props.role === 'status')).toHaveLength(0)
})
