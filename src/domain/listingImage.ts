/** Keep SSR preloads, displayed images and anticipatory requests on exactly the same URL. */
export function listingImageURL(source: string, width: number): string {
  const url = new URL(source, 'https://listing.invalid')
  if (!url.pathname.startsWith('/api/media/')) return source
  url.searchParams.set('w', String(width))
  return source.startsWith('/') ? url.pathname + url.search : url.href
}

export function galleryImageWidth() {
  const pixels = window.innerWidth * Math.min(window.devicePixelRatio || 1, 2)
  return [640, 960, 1280, 1920].find(width => width >= pixels) || 1920
}
