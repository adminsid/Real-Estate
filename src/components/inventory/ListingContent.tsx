import { useEffect, useState } from 'react'
import { resolveMediaUrl } from '@/utils/media'
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { getListingStreet, getListingPlace, formatListingStatus } from '@/domain/listingDisplay'
import {
  listingPhotos,
  listingText,
  listingPrice,
  listingPresentation,
  listingAgent,
  verifiedCoordinates,
} from '@/domain/listingContent'
import { ListingPhotoViewer } from './ListingPhotoViewer'
import { ListingImage } from './ListingImage'
import { createGalleryLoader, galleryCanSpeculate } from './gallery-loader'
import { galleryImageWidth } from '@/domain/listingImage'
import { ListingDialog } from './ListingDialog'
import { useListingResource } from './listing-resource'
import type { ListingRecord, PublicAgent } from './listing-types'
export function ListingStatusBadge({ status }: { status?: string; approval_status?: string }) {
  return (
    <span
      className={`listing-badge ${/active|coming/i.test(status || '') ? 'listing-active' : ''}`}
    >
      {formatListingStatus(status)}
    </span>
  )
}
export function ListingGallery({
  listing,
  story = false,
  onContact,
}: {
  listing: ListingRecord
  story?: boolean
  onContact?: () => void
}) {
  const photos = listingPhotos(listing),
    [index, setIndex] = useState(0),
    [open, setOpen] = useState(false),
    [viewerIndex, setViewerIndex] = useState(0),
    [loader] = useState(() => createGalleryLoader()),
    [heroReady, setHeroReady] = useState(''),
    [failed, setFailed] = useState<string[]>([]),
    [retry, setRetry] = useState(0),
    [storyOpen, setStoryOpen] = useState(false),
    [slide, setSlide] = useState(0)
  const available = photos,
    current = available[index % Math.max(1, available.length)]
  const presentation = listingPresentation(listing)
  const photoKey = photos.join('\n')
  const warm = (at = index) => {
    if (galleryCanSpeculate()) loader.warm(photos, at, galleryImageWidth())
  }
  const openViewer = () => { setViewerIndex(index); setOpen(true) }
  useEffect(() => () => loader.clear(), [loader])
  useEffect(() => {
    if (!current || heroReady !== current) return
    // Start after the important first frame; user intent skips this grace period.
    const timer = setTimeout(() => warm(), 250)
    return () => clearTimeout(timer)
  }, [loader, photoKey, index, heroReady, current])
  return (
    <section className="listing-gallery" aria-label="Property photos">
      {current ? (
        <div className="listing-hero">
          <button
            className="listing-photo-open"
            onClick={openViewer}
            onPointerEnter={() => warm()}
            onFocus={() => warm()}
            onPointerDown={() => warm()}
            aria-label="Open property photos"
          >
            <ListingImage
              key={`${current}:${retry}`}
              src={current}
              alt={getListingStreet(listing)}
              fetchPriority="high"
              onLoad={() => setHeroReady(current)}
              onError={() => setFailed((previous) => [...new Set([...previous, current])])}
            />
          </button>
          {available.length > 1 && (
            <div className="listing-photo-controls">
              <button
                aria-label="Previous photo"
                onClick={() =>
                  setIndex((value) => (value + available.length - 1) % available.length)
                }
              >
                <ChevronLeft size={19} />
              </button>
              <button
                aria-label="Next photo"
                onClick={() => setIndex((value) => (value + 1) % available.length)}
              >
                <ChevronRight size={19} />
              </button>
            </div>
          )}
          <button className="listing-photo-expand" onClick={openViewer} onPointerEnter={() => warm()} onFocus={() => warm()} onPointerDown={() => warm()}>
            <Maximize2 size={15} /> All photos
          </button>
        </div>
      ) : (
        <div className="listing-no-photo">Photos are not available.</div>
      )}
      {failed.length > 0 && (
        <p role="status" className="listing-secondary">
          A photo could not load.{' '}
          <button className="listing-text-button" onClick={() => { setFailed([]); setRetry(value => value + 1) }}>Retry photos</button>
        </p>
      )}
      {available.length > 1 && (
        <p className="listing-photo-counter" aria-live="polite">
          Photo {(index % available.length) + 1} of {available.length}
        </p>
      )}
      {available.length > 1 && (
        <div className="listing-thumbnails">
          {available.slice(0, 8).map((photo, i) => (
            <button
              key={photo}
              aria-label={`Photo ${i + 1}`}
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
              onPointerEnter={() => { if (galleryCanSpeculate()) loader.prime(photo, galleryImageWidth()) }}
              onFocus={() => { if (galleryCanSpeculate()) loader.prime(photo, galleryImageWidth()) }}
            >
              <ListingImage
                key={`${photo}:${retry}`}
                src={photo}
                width={320}
                alt=""
                loading="lazy"
                onError={() => setFailed((previous) => [...new Set([...previous, photo])])}
              />
            </button>
          ))}
          {available.length > 8 && (
            <button className="listing-text-button" onClick={openViewer} onPointerEnter={() => warm()} onFocus={() => warm()} onPointerDown={() => warm()}>
              +{available.length - 8} photos
            </button>
          )}
        </div>
      )}
      {story && available.length > 0 && (
        <button
          className="listing-text-button listing-story-trigger"
          onClick={() => {
            setSlide(0)
            setStoryOpen(true)
          }}
        >
          Story view
        </button>
      )}
      {open && available.length > 0 && (
        <ListingPhotoViewer
          key={photoKey}
          photos={available}
          loader={loader}
          index={viewerIndex}
          onIndex={setViewerIndex}
          onClose={() => setOpen(false)}
          address={getListingStreet(listing)}
        />
      )}
      {storyOpen && available.length > 0 && (
        <ListingDialog title="Property story" onClose={() => setStoryOpen(false)} wide>
          <div
            className="listing-story"
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') setSlide((value) => Math.min(value + 1, 2))
              if (event.key === 'ArrowLeft') setSlide((value) => Math.max(value - 1, 0))
            }}
          >
            <ListingImage src={available[slide % available.length]} alt={getListingStreet(listing)} />
            <div>
              <p className="listing-caption">{slide + 1} of 3</p>
              {slide === 0 ? (
                <>
                  <h3>{getListingStreet(listing)}</h3>
                  <p>{listingPrice(listing)}</p>
                </>
              ) : slide === 1 ? (
                <ListingFacts listing={listing} />
              ) : (
                <>
                  <h3>About the property</h3>
                  {listingText(listing.description) && <p>{listingText(listing.description)}</p>}
                  {onContact && (
                    <button
                      className="listing-primary"
                      onClick={() => {
                        setStoryOpen(false)
                        onContact()
                      }}
                    >
                      {presentation.inquiryAction}
                    </button>
                  )}
                </>
              )}
            </div>
            <footer>
              <button
                className="listing-text-button"
                disabled={slide === 0}
                onClick={() => setSlide((value) => value - 1)}
              >
                Previous
              </button>
              <button
                className="listing-primary"
                disabled={slide === 2}
                onClick={() => setSlide((value) => value + 1)}
              >
                Next
              </button>
            </footer>
          </div>
        </ListingDialog>
      )}
    </section>
  )
}
export function ListingHeading({ listing }: { listing: ListingRecord }) {
  return (
    <div className="listing-property-heading">
      <div>
        <ListingStatusBadge status={listing.status} />
        <h1>{listingText(getListingStreet(listing)) || 'Property details'}</h1>
        {getListingPlace(listing) && <p>{getListingPlace(listing)}</p>}
      </div>
      {listingPrice(listing) && (
        <div className="listing-price">
          <small>{listingPresentation(listing).priceLabel}</small>
          <strong>{listingPrice(listing)}</strong>
        </div>
      )}
    </div>
  )
}
export function ListingFacts({
  listing,
  details = false,
}: {
  listing: ListingRecord
  details?: boolean
}) {
  const presentation = listingPresentation(listing)
  const primary = presentation.primaryFacts.filter(
    (fact) => !['price', 'rent'].includes(fact.id) && listingText(fact.value)
  )
  if (details)
    return (
      <div className="listing-fact-sections">
        {presentation.sections.map((section) => {
          const facts = section.facts.filter((fact) => listingText(fact.value))
          return facts.length ? (
            <section key={section.title}>
              <h3>{section.title}</h3>
              <dl>
                {facts.map((fact) => (
                  <div key={fact.id}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null
        })}
        {!!listing.propertyDetails?.length && (
          <details className="listing-all-details">
            <summary>All property details</summary>
            {listing.propertyDetails.map(section => (
              <section key={section.title}>
                <h3>{section.title}</h3>
                <dl>{section.facts.filter(fact => listingText(fact.value)).map(fact => (
                  <div key={fact.id}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                ))}</dl>
              </section>
            ))}
          </details>
        )}
      </div>
    )
  return primary.length > 0 ? (
    <dl className="listing-primary-facts">
      {primary.slice(0, 5).map((fact) => (
        <div key={fact.id}>
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
    </dl>
  ) : null
}
export function ListingAgentCard({
  listing,
  shared,
  publicView = false,
  presented = false,
}: {
  listing: ListingRecord
  shared?: PublicAgent | null
  presented?: boolean
  publicView?: boolean
}) {
  const agent = listingAgent(listing, shared)
  if (!agent.name && !agent.email && !agent.phone && !agent.brokerage) return null
  return (
    <section className="listing-agent listing-section">
      <p className="listing-caption">{presented ? 'Presented by' : 'Listing agent'}</p>
      {agent.avatar && (
        <img
          className="listing-agent-portrait"
          src={agent.avatar}
          alt={agent.name || ''}
          loading="lazy"
          onError={(event) => {
            event.currentTarget.hidden = true
          }}
        />
      )}
      {agent.name && <h3>{agent.name}</h3>}
      {agent.brokerage && <p>{agent.brokerage}</p>}
      {agent.license && <p className="listing-caption">License {agent.license}</p>}
      <div className="listing-contact-links">
        {agent.phone && <a href={`tel:${agent.phone.replace(/[^+\d]/g, '')}`}>{agent.phone}</a>}
        {agent.email && <a href={`mailto:${agent.email}`}>{agent.email}</a>}
      </div>
      {publicView && agent.address && <p className="listing-caption">{agent.address}</p>}
    </section>
  )
}
export function ListingLocation({
  listing,
  publicView = false,
  inviteToken,
  shareCode,
}: {
  listing: ListingRecord
  publicView?: boolean
  inviteToken?: string | null
  shareCode?: string | null
}) {
  const [show, setShow] = useState(false)
  const resource = useListingResource<{ lat: number | null; lng: number | null } | null>(
    show
      ? `${publicView ? '/api/public' : '/api'}/listings/${listing.id}/map-settings${shareCode ? `?shareCode=${encodeURIComponent(shareCode)}` : inviteToken ? `?inviteToken=${encodeURIComponent(inviteToken)}` : ''}`
      : null,
    publicView
  )
  const coords =
    verifiedCoordinates(resource.data?.lat, resource.data?.lng) ||
    verifiedCoordinates(listing.latitude, listing.longitude)
  const address = [getListingStreet(listing), listing.city, listing.state, listing.zip]
    .filter(Boolean)
    .join(', ')
  if (!address) return null
  return (
    <section className="listing-section">
      <div className="listing-section-heading">
        <h2>Location</h2>
        <a
          className="listing-text-button"
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
          target="_blank"
          rel="noreferrer"
        >
          Directions
        </a>
      </div>
      <p className="listing-secondary">{address}</p>
      {!show ? (
        <button className="listing-text-button" onClick={() => setShow(true)}>
          Show map
        </button>
      ) : resource.loading ? (
        <p role="status" className="listing-secondary">
          Loading location…
        </p>
      ) : coords ? (
        <iframe
          className="listing-map"
          title={`Map of ${getListingStreet(listing)}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${coords.lng - 0.006},${coords.lat - 0.004},${coords.lng + 0.006},${coords.lat + 0.004}&layer=mapnik&marker=${coords.lat},${coords.lng}`}
        />
      ) : (
        <p className="listing-secondary">
          An exact map location is not available. Use the address for directions.
        </p>
      )}
    </section>
  )
}
export function ListingTour({ listing }: { listing: ListingRecord }) {
  const [selected, setSelected] = useState<string | null>(null)
  const links = [
    ...(listing.virtualTourUrl ? [{ url: listing.virtualTourUrl, label: 'Virtual tour' }] : []),
    ...(listing.media || [])
      .filter((media) => /video/i.test(media.type || ''))
      .map((media, index) => ({
        url: resolveMediaUrl(media.mediaUrl, listing.id),
        label: listingText(media.caption) || `Property video ${index + 1}`,
      })),
  ].filter((item) => {
    try {
      return ['https:', 'http:'].includes(new URL(item.url).protocol)
    } catch {
      return false
    }
  })
  if (!links.length) return null
  return (
    <section className="listing-section">
      <h2>Tours &amp; video</h2>
      <div className="listing-toolbar">
        {links.map((item) => (
          <button
            key={item.url}
            className="listing-text-button"
            onClick={() => setSelected(item.url)}
          >
            Open {item.label.toLowerCase()}
          </button>
        ))}
      </div>
      {selected && (
        <ListingDialog title="Property tour" onClose={() => setSelected(null)}>
          <a className="listing-primary" href={selected} target="_blank" rel="noreferrer">
            Launch tour or video
          </a>
        </ListingDialog>
      )}
    </section>
  )
}
