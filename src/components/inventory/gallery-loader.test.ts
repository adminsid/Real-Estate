import { beforeEach, expect, it, vi } from 'vitest'
import { createGalleryLoader, galleryCanSpeculate } from './gallery-loader'
import { listingImageURL } from '@/domain/listingImage'

function fixture() {
  const pending = new Map<string, { resolve: (image: HTMLImageElement) => void; reject: (error: Error) => void }>()
  const prepare = vi.fn((url: string) => new Promise<HTMLImageElement>((resolve, reject) => pending.set(url, { resolve, reject })))
  const loader = createGalleryLoader(prepare)
  const ready = async (source: string, width = 1280) => {
    const image = { src: listingImageURL(source, width), naturalWidth: width, naturalHeight: 800 } as HTMLImageElement
    pending.get(image.src)!.resolve(image)
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    return image
  }
  return { loader, prepare, pending, ready }
}
const photos = Array.from({ length: 10 }, (_, i) => `https://workspace.test/api/media/listing/photo${i}.jpg?share=p%2Falias`)
beforeEach(() => vi.unstubAllGlobals())

it('decodes a small opening window before the viewer opens and reuses the exact prepared image', async () => {
  const { loader, prepare, ready } = fixture()
  loader.warm(photos, 0, 1280)
  expect(prepare).toHaveBeenCalledTimes(2)
  const first = await ready(photos[0])
  await ready(photos[1]); await ready(photos[2])
  expect(prepare).toHaveBeenCalledTimes(3)
  expect(loader.peek(photos[0], 1280)?.image).toBe(first)
  expect((await loader.select(photos[0], 1280))?.image).toBe(first)
  expect(prepare).toHaveBeenCalledTimes(3)
})

it('prioritizes a requested photo ahead of queued speculative work and deduplicates requests', async () => {
  const { loader, prepare, ready } = fixture()
  loader.warm(photos, 0, 1280)
  const selected = loader.select(photos[8], 1280)
  await ready(photos[0])
  expect(prepare.mock.calls[2][0]).toBe(listingImageURL(photos[8], 1280))
  await ready(photos[8]); expect((await selected)?.url).toContain('photo8.jpg')
})

it('never commits an earlier slow navigation over a later selection', async () => {
  const { loader, ready } = fixture()
  const earlier = loader.select(photos[0], 1280)
  const latest = loader.select(photos[1], 1280)
  await ready(photos[1]); expect((await latest)?.url).toContain('photo1.jpg')
  await ready(photos[0]); expect(await earlier).toBeNull()
})

it('drops queued stale selections instead of making fast swipes wait behind them', async () => {
  const { loader, prepare, ready } = fixture()
  loader.warm(photos, 0, 1280)
  const old = loader.select(photos[7], 1280)
  const latest = loader.select(photos[9], 1280)
  expect(await old).toBeNull()
  await ready(photos[0])
  expect(prepare.mock.calls[2][0]).toBe(listingImageURL(photos[9], 1280))
  await ready(photos[9]); expect((await latest)?.url).toContain('photo9.jpg')
})

it('retains a bounded decoded cache and releases prepared photos when the listing closes', async () => {
  const { loader, ready } = fixture()
  for (let i = 0; i < photos.length; i++) {
    const selected = loader.select(photos[i], 1280)
    await ready(photos[i]); await selected
  }
  expect(loader.peek(photos[0], 1280)).toBeUndefined()
  expect(loader.peek(photos[9], 1280)).toBeDefined()
  loader.clear()
  expect(loader.peek(photos[9], 1280)).toBeUndefined()
})

it('evicts a newly decoded speculative frame when it would exceed the byte budget', async () => {
  const prepare = vi.fn(async (url: string) => ({ src: url, naturalWidth: 1800, naturalHeight: 5000 }) as HTMLImageElement)
  const loader = createGalleryLoader(prepare)
  await loader.select(photos[0], 1280)
  loader.warm(photos.slice(0, 2), 0, 1280)
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  expect(loader.peek(photos[0], 1280)).toBeDefined()
  expect(loader.peek(photos[1], 1280)).toBeUndefined()
})

it('keeps the browsing neighborhood warm when the pointer crosses distant thumbnails', async () => {
  const { loader, ready } = fixture()
  loader.warm(photos, 0, 1280)
  await ready(photos[0]); await ready(photos[1]); await ready(photos[2])
  await loader.select(photos[0], 1280)
  for (let i = 4; i < photos.length; i++) { loader.prime(photos[i], 1280); await ready(photos[i]) }
  expect(loader.peek(photos[1], 1280)).toBeDefined()
  expect(loader.peek(photos[2], 1280)).toBeDefined()
})

it('does not evict decoded neighbors to make room for pending rapid-hover requests', async () => {
  const { loader, prepare, ready } = fixture()
  loader.warm(photos, 0, 1280)
  await ready(photos[0]); await ready(photos[1]); await ready(photos[2])
  await loader.select(photos[0], 1280)
  for (let i = 3; i < photos.length; i++) loader.prime(photos[i], 1280)
  await ready(photos[3])
  expect(loader.peek(photos[1], 1280)).toBeDefined()
  expect(loader.peek(photos[2], 1280)).toBeDefined()
  expect(prepare.mock.calls[prepare.mock.calls.length - 1][0]).toBe(listingImageURL(photos[9], 1280))
  loader.clear()
})

it('ignores late results after cleanup and allows the same loader to work after a Strict Mode cleanup', async () => {
  const { loader, ready } = fixture()
  const abandoned = loader.select(photos[0], 1280)
  loader.clear()
  await ready(photos[0]); expect(await abandoned).toBeNull()
  const next = loader.select(photos[1], 1280)
  await ready(photos[1]); expect((await next)?.url).toContain('photo1.jpg')
})

it('disables speculative downloads on hidden tabs, data saver, or very slow connections', () => {
  vi.stubGlobal('document', { visibilityState: 'visible' })
  vi.stubGlobal('navigator', { connection: { saveData: true } })
  expect(galleryCanSpeculate()).toBe(false)
  vi.stubGlobal('navigator', { connection: { effectiveType: '2g' } })
  expect(galleryCanSpeculate()).toBe(false)
  vi.stubGlobal('navigator', {})
  expect(galleryCanSpeculate()).toBe(true)
  vi.stubGlobal('document', { visibilityState: 'hidden' })
  expect(galleryCanSpeculate()).toBe(false)
})
