import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ListingImage } from './ListingImage'
import { galleryImageWidth } from '@/domain/listingImage'
import { galleryCanSpeculate, type GalleryLoader, type GalleryPhoto } from './gallery-loader'
import { ChevronLeft, ChevronRight, Expand, Minimize2, X, ZoomIn, ZoomOut } from 'lucide-react'

export function ListingPhotoViewer({
  photos,
  loader,
  index,
  onIndex,
  onClose,
  address,
}: {
  photos: string[]
  loader: GalleryLoader
  index: number
  onIndex: (index: number) => void
  onClose: () => void
  address: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const wheelAt = useRef(0)
  const [zoom, setZoom] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [width, setWidth] = useState(galleryImageWidth)
  const [displayed, setDisplayed] = useState(index)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const direction = useRef(1)
  const current = index % Math.max(photos.length, 1)
  const photoKey = photos.join('\n')
  const move = (offset: number) => {
    direction.current = offset < 0 ? -1 : 1
    setZoom(false)
    onIndex((current + offset + photos.length) % photos.length)
  }
  useEffect(() => {
    const element = dialog.current!
    const previousFocus = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    const scroll = window.scrollY
    document.body.style.overflow = 'hidden'
    element.showModal()
    const changed = () => setFullscreen(document.fullscreenElement === element)
    document.addEventListener('fullscreenchange', changed)
    return () => {
      if (document.fullscreenElement === element) void document.exitFullscreen().catch(() => {})
      element.close()
      document.removeEventListener('fullscreenchange', changed)
      document.body.style.overflow = overflow
      previousFocus?.focus({ preventScroll: true })
      window.scrollTo(0, scroll)
    }
  }, [])
  useEffect(() => {
    setZoom(false)
    stage.current?.scrollTo(0, 0)
  }, [current])
  useEffect(() => {
    const resize = () => setWidth(galleryImageWidth())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useLayoutEffect(() => {
    let active = true
    const commit = (photo: GalleryPhoto) => {
      if (!active || !stage.current) return
      photo.image.alt = `${address} · photo ${current + 1}`
      // Reuse the already-decoded element, including for no-store/private image responses.
      stage.current.replaceChildren(photo.image)
      setDisplayed(current)
      setPending(false)
      setError(false)
    }
    const ready = loader.peek(photos[current], width)
    setError(false)
    setPending(!ready)
    if (ready) commit(ready)
    void loader.select(photos[current], width).then(photo => {
      if (photo) commit(photo)
    }, () => {
      if (active) { setError(true); setPending(false) }
    })
    return () => { active = false; loader.cancelSelection() }
  }, [loader, photoKey, current, width, retry, address])
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      if (zoom || event.ctrlKey || photos.length < 2) return
      event.preventDefault()
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (Math.abs(delta) < 12 || Date.now() - wheelAt.current < 400) return
      wheelAt.current = Date.now()
      move(delta > 0 ? 1 : -1)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [current, zoom, photos.length])
  useEffect(() => {
    if (galleryCanSpeculate()) loader.warm(photos, current, width, direction.current, true)
  }, [loader, photoKey, current, width])
  return (
    <dialog
      ref={dialog}
      className="listing-photo-viewer"
      aria-label="Property photos"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault()
          move(event.key === 'ArrowRight' ? 1 : -1)
        }
      }}
    >
      <header className="listing-viewer-header">
        <span>
          {displayed + 1} / {photos.length}
        </span>
        <div>
          <button onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Zoom out' : 'Zoom in'}>
            {zoom ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
          </button>
          {document.fullscreenEnabled && (
            <button
              aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
                else void dialog.current?.requestFullscreen().catch(() => {})
              }}
            >
              {fullscreen ? <Minimize2 size={20} /> : <Expand size={20} />}
            </button>
          )}
          <button onClick={onClose} aria-label="Close photos" autoFocus>
            <X size={21} />
            <span>Close</span>
          </button>
        </div>
      </header>
      <div
        ref={stage}
        className={`listing-viewer-stage ${zoom ? 'is-zoomed' : ''}`}
        aria-busy={pending}
        onDoubleClick={() => setZoom(value => !value)}
        onTouchStart={(event) => {
          if (!zoom && event.touches.length === 1)
            touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
        }}
        onTouchEnd={(event) => {
          if (!touch.current || zoom) return
          const dx = event.changedTouches[0].clientX - touch.current.x
          const dy = event.changedTouches[0].clientY - touch.current.y
          touch.current = null
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1)
        }}
      />
      {(pending || error) && <div className="listing-viewer-status" role="status">
        {pending ? `Loading photo ${current + 1}…` : <>Photo could not load. <button onClick={() => setRetry(value => value + 1)}>Retry</button></>}
      </div>}
      {photos.length > 1 && (
        <>
          <button
            className="listing-viewer-prev"
            aria-label="Previous photo"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <button className="listing-viewer-next" aria-label="Next photo" onClick={() => move(1)}>
            <ChevronRight />
          </button>
          <nav className="listing-viewer-thumbnails" aria-label="Choose property photo">
            {photos.map((photo, i) => (
              <button
                key={photo}
                aria-label={`Photo ${i + 1}`}
                aria-current={i === current ? 'true' : undefined}
                ref={(element) => {
                  if (i === current)
                    element?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                }}
                onClick={() => { direction.current = i < current ? -1 : 1; onIndex(i) }}
                onPointerEnter={() => { if (galleryCanSpeculate()) loader.prime(photo, width) }}
                onFocus={() => { if (galleryCanSpeculate()) loader.prime(photo, width) }}
              >
                <ListingImage src={photo} width={320} alt="" loading="lazy" />
              </button>
            ))}
          </nav>
        </>
      )}
      <p className="listing-viewer-hint">
        Swipe, scroll or use arrow keys to browse. Esc to close.
      </p>
    </dialog>
  )
}
