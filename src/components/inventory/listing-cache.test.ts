import { afterEach, describe, expect, it, vi } from 'vitest'
import { ListingCache } from './listing-cache'
afterEach(() => vi.useRealTimers())
describe('listing request reuse', () => {
  it('shares one in-flight request across prewarming, Strict Mode and dialog remounts', async () => {
    const cache = new ListingCache<string>()
    let complete!: (value: string) => void
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          complete = resolve
        })
    )
    const first = cache.load('tenant-a:user-a', 'listing-1', loader)
    const second = cache.load('tenant-a:user-a', 'listing-1', loader)
    await Promise.resolve()
    expect(loader).toHaveBeenCalledTimes(1)
    complete('ready')
    expect(await first).toBe('ready')
    expect(await second).toBe('ready')
    expect(cache.read('tenant-a:user-a', 'listing-1')).toBe('ready')
    expect(await cache.load('tenant-a:user-a', 'listing-1', loader)).toBe('ready')
    expect(loader).toHaveBeenCalledTimes(1)
  })
  it('does not reuse another tenant/user’s data or late in-flight completion', async () => {
    const cache = new ListingCache<string>()
    let complete!: (value: string) => void
    const previous = cache.load(
      'old-scope',
      'same-listing',
      () =>
        new Promise<string>((resolve) => {
          complete = resolve
        })
    )
    await Promise.resolve()
    expect(cache.read('new-scope', 'same-listing')).toBeUndefined()
    complete('old-private-data')
    await previous
    expect(cache.read('new-scope', 'same-listing')).toBeUndefined()
    expect(await cache.load('new-scope', 'same-listing', async () => 'new-data')).toBe('new-data')
  })
  it('refreshes expired entries and retries a failed request', async () => {
    vi.useFakeTimers()
    const cache = new ListingCache<string>(100)
    await cache.load('a', '1', async () => 'first')
    vi.advanceTimersByTime(101)
    expect(cache.read('a', '1')).toBeUndefined()
    await expect(
      cache.load('a', '1', async () => {
        throw new Error('offline')
      })
    ).rejects.toThrow('offline')
    expect(await cache.load('a', '1', async () => 'new')).toBe('new')
  })
})
