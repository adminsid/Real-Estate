import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ListingImage } from './ListingImage'
import type { ListingRecord } from './listing-types'

export function ListingPhotoDownloads({ listing }: { listing: ListingRecord }) {
  const downloadable = new Set(listing.downloadablePhotoIds)
  const photos = (listing.media ?? []).flatMap(photo =>
    photo.id && downloadable.has(photo.id) ? [{ ...photo, id: photo.id }] : [],
  )
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  const selectedIds = photos.filter(photo => selected.has(photo.id)).map(photo => photo.id)
  useEffect(() => () => request.current?.abort(), [])

  async function download(mode: 'all' | 'selected') {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setProgress('Preparing original photos…')
    try {
      const response = await fetch(`/api/listings/${encodeURIComponent(listing.id)}/photos/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, mediaIds: mode === 'selected' ? selectedIds : [] }),
        signal: controller.signal,
      })
      if (!response.ok || response.headers.get('Content-Type')?.split(';')[0] !== 'application/zip') {
        const body = await response.json().catch(() => null)
        throw new Error(typeof body?.error === 'string' ? body.error : 'Unable to download photos. Please try again.')
      }
      const archive = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = archive
      anchor.download = response.headers.get('Content-Disposition')?.match(/filename="([a-z0-9-]+\.zip)"/i)?.[1] ?? 'listing-photos.zip'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(archive), 30_000)
      setProgress('Photo download started.')
    } catch (error) {
      if (!controller.signal.aborted) {
        setProgress(error instanceof Error && !(error instanceof TypeError)
          ? error.message : 'Unable to download photos. Please try again.')
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (!photos.length) return null
  return (
    <section className="listing-section" aria-label="Download original photos">
      <div className="listing-section-heading">
        <h2>Original photos</h2>
        <button type="button" className="listing-text-button" disabled={busy} onClick={() => void download('all')}>
          <Download size={16} aria-hidden="true" /> Download all ({photos.length})
        </button>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer font-medium">Choose photos to download</summary>
        <div className="my-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo, index) => (
            <label key={photo.id} className="relative block cursor-pointer overflow-hidden rounded-lg border">
              <ListingImage src={photo.mediaUrl} width={320} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
              <span className="flex items-center gap-2 p-2 text-sm">
                <input type="checkbox" checked={selected.has(photo.id)} disabled={busy} onChange={event => {
                  const checked = event.target.checked
                  setSelected(previous => {
                    const next = new Set(previous)
                    if (checked) next.add(photo.id)
                    else next.delete(photo.id)
                    return next
                  })
                }} />
                Photo {index + 1}
              </span>
            </label>
          ))}
        </div>
        <button type="button" className="listing-text-button" disabled={busy || !selectedIds.length}
          onClick={() => void download('selected')}>
          <Download size={16} aria-hidden="true" /> Download selected ({selectedIds.length})
        </button>
      </details>
      <p role="status" className="listing-secondary">{progress}</p>
    </section>
  )
}
