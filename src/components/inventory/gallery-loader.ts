import { listingImageURL } from '@/domain/listingImage'

export interface GalleryPhoto { url: string; image: HTMLImageElement }
type Priority = 'high' | 'low'
type Prepare = (url: string, priority: Priority, signal: AbortSignal) => Promise<HTMLImageElement>
interface Entry {
  source: string; url: string; priority: Priority; generation: number; touched: number; bytes: number
  ready?: GalleryPhoto; controller: AbortController; promise: Promise<GalleryPhoto>
  resolve: (photo: GalleryPhoto) => void; reject: (error: unknown) => void
}
const aborted = () => new DOMException('Gallery request cancelled', 'AbortError')

function decodeImage(url: string, priority: Priority, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const cancel = () => { image.src = ''; reject(aborted()) }
    signal.addEventListener('abort', cancel, { once: true })
    image.decoding = 'async'
    image.fetchPriority = priority
    image.src = url
    void image.decode().then(() => {
      if (!signal.aborted) resolve(image)
    }, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

export function galleryCanSpeculate() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return document.visibilityState !== 'hidden' && !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType || '')
}

/** Per mounted listing, never a global or persistent cache of private media. */
export function createGalleryLoader(prepare: Prepare = decodeImage) {
  const entries = new Map<string, Entry>()
  let neighborhood = new Set<string>()
  let queue: Entry[] = [], active = 0, generation = 0, selection = 0, pinned = '', clock = 0
  function trim(keep: string) {
    let bytes = [...entries.values()].reduce((sum, entry) => sum + entry.bytes, 0)
    let count = [...entries.values()].filter(entry => entry.ready).length
    for (const entry of [...entries.values()].sort((a, b) => Number(neighborhood.has(a.url)) - Number(neighborhood.has(b.url)) || a.touched - b.touched)) {
      if (count <= 6 && bytes <= 48 * 1024 * 1024) break
      // A selected frame may temporarily overlap the old visible frame while it swaps.
      // Speculative frames never receive that exemption, even when they just finished.
      if (!entry.ready || entry.url === pinned || (entry.url === keep && entry.priority === 'high')) continue
      entries.delete(entry.url)
      bytes -= entry.bytes
      count--
    }
  }
  function pump() {
    while (active < 2 && queue.length) {
      queue.sort((a, b) => Number(b.priority === 'high') - Number(a.priority === 'high'))
      if (queue[0].priority === 'low' && typeof document !== 'undefined' && !galleryCanSpeculate()) break
      const entry = queue.shift()!
      active++
      void prepare(entry.url, entry.priority, entry.controller.signal).then(image => {
        if (entry.generation !== generation) return
        const photo = { url: entry.url, image }
        entry.ready = photo
        entry.bytes = image.naturalWidth * image.naturalHeight * 4
        entry.touched = ++clock
        entry.resolve(photo)
        trim(entry.url)
      }, error => {
        if (entry.generation !== generation) return
        entries.delete(entry.url)
        entry.reject(error)
      }).finally(() => {
        if (entry.generation === generation) { active--; pump() }
      })
    }
  }
  function request(source: string, url: string, priority: Priority) {
    const existing = entries.get(url)
    if (existing) {
      existing.touched = ++clock
      if (priority === 'high') existing.priority = 'high'
      pump()
      return existing.promise
    }
    let resolve!: Entry['resolve'], reject!: Entry['reject']
    const promise = new Promise<GalleryPhoto>((yes, no) => { resolve = yes; reject = no })
    const entry: Entry = { source, url, priority, generation, touched: ++clock, bytes: 0, controller: new AbortController(), promise, resolve, reject }
    entries.set(url, entry)
    queue.push(entry)
    pump()
    return promise
  }
  return {
    peek(source: string, width: number) {
      const entry = entries.get(listingImageURL(source, width))
      if (entry) entry.touched = ++clock
      return entry?.ready
    },
    async select(source: string, width: number): Promise<GalleryPhoto | null> {
      const version = ++selection
      const url = listingImageURL(source, width)
      queue = queue.filter(entry => {
        if (entry.priority !== 'high' || entry.url === url) return true
        entries.delete(entry.url); entry.reject(aborted()); return false
      })
      let photo: GalleryPhoto
      try { photo = await request(source, url, 'high') }
      catch (error) {
        if (version !== selection) return null
        if (url === source) throw error
        photo = await request(source, source, 'high')
      }
      if (version !== selection) return null
      pinned = photo.url
      trim(pinned)
      return photo
    },
    prime(source: string, width: number) {
      const url = listingImageURL(source, width)
      queue = queue.filter(entry => {
        if (entry.priority === 'high' || neighborhood.has(entry.url) || entry.url === url) return true
        entries.delete(entry.url); entry.reject(aborted()); return false
      })
      void request(source, url, 'low').catch(() => {})
    },
    warm(photos: string[], index: number, width: number, direction = 1, behind = false) {
      if (!photos.length) return
      const targets = [...new Set([0, direction, 2 * direction, ...(behind ? [-direction] : [])].map(offset => photos[(index + offset + photos.length) % photos.length]))]
      const wanted = new Set(targets.map(source => listingImageURL(source, width)))
      neighborhood = wanted
      queue = queue.filter(entry => {
        if (entry.priority === 'high' || wanted.has(entry.url)) return true
        entries.delete(entry.url); entry.reject(aborted()); return false
      })
      for (const source of targets) void request(source, listingImageURL(source, width), 'low').catch(() => {})
    },
    cancelSelection() { selection++; pinned = '' },
    clear() {
      generation++; selection++; pinned = ''; active = 0; queue = []; neighborhood.clear()
      for (const entry of entries.values()) { entry.controller.abort(); entry.reject(aborted()) }
      entries.clear()
    },
  }
}
export type GalleryLoader = ReturnType<typeof createGalleryLoader>
