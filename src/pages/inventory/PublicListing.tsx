import { ListingFloorplans } from '@/components/inventory/ListingFloorplans'
import { listingContextURL } from '@/domain/listingPublicBoot'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  ListingGallery,
  ListingHeading,
  ListingFacts,
  ListingAgentCard,
  ListingLocation,
  ListingTour,
} from '@/components/inventory/ListingContent'
import { ListingInquiry } from '@/components/inventory/ListingInquiry'
import { useListingResource } from '@/components/inventory/listing-resource'
import {
  listingPresentation,
  listingText,
  listingAgent,
  listingPhotos,
  listingPrice,
} from '@/domain/listingContent'
import type { ListingRecord, PublicListingContext } from '@/components/inventory/listing-types'
import '@/components/inventory/listings.css'
const Flyer = lazy(() =>
  import('@/components/inventory/ListingFlyerPreview').then((module) => ({
    default: module.ListingFlyerPreview,
  }))
)
export function PublicListingPage() {
  const location = useLocation(),
    [params] = useSearchParams(),
    [inquiry, setInquiry] = useState(false),
    [flyer, setFlyer] = useState(false)
  const token = params.get('inviteToken')
  const endpoint = listingContextURL(location.pathname, location.search)
  const resource = useListingResource<PublicListingContext>(endpoint, true)
  const context = resource.data
  const listing = context?.listing
  const sharedBy = context?.sharedBy || null
  const presented = context?.mode === 'shared_agent'
  const originalAgent = context?.listingAgent
  const contactAgent = presented ? context?.presentingAgent : originalAgent
  const company = context?.company
  useEffect(() => {
    if (!listing) return
    const previous = document.title
    document.title = [listingText(listing.address), listingText(listing.listingAgentBrokerage)]
      .filter(Boolean)
      .join(' | ')
    return () => {
      document.title = previous
    }
  }, [listing?.id, listing?.address])
  if (resource.loading)
    return (
      <main className="public-listing public-listing-loading">
        <div className="listing-skeleton" />
        <p role="status">Loading property…</p>
      </main>
    )
  if (!listing || resource.error)
    return (
      <main className="public-listing public-listing-unavailable">
        <h1>Listing unavailable</h1>
        <p>This listing may no longer be published, or the invitation may have expired.</p>
        <button className="listing-text-button" onClick={resource.refresh}>
          Try again
        </button>
      </main>
    )
  const agent = listingAgent(listing, presented ? contactAgent || { id: '' } : contactAgent),
    presentation = listingPresentation(listing),
    disabled = presented && !contactAgent
  return (
    <main className="public-listing">
      <header className="public-listing-header">
        <div className="public-listing-brand">
          {company?.companyLogoPublicUrl && (
            <img
              className="public-listing-logo"
              src={company.companyLogoPublicUrl}
              alt={company.companyName}
              onError={(event) => {
                event.currentTarget.hidden = true
              }}
            />
          )}
          {(company?.companyName || agent.brokerage) && (
            <span>{company?.companyName || agent.brokerage}</span>
          )}
        </div>
        <a className="listing-text-button" href="#property-contact">
          Contact
        </a>
      </header>
      <ListingGallery key={listing.id} listing={listing} onContact={() => setInquiry(true)} />
      <div className="public-listing-layout">
        <div className="public-listing-main">
          <ListingHeading listing={listing} />
          <ListingFacts listing={listing} />
          {listingText(listing.description) && (
            <section className="listing-section">
              <h2>About the property</h2>
              <p className="listing-description">{listingText(listing.description)}</p>
            </section>
          )}
          {(listing.propertyDetails?.length || presentation.sections.some((section) => section.facts.length > 0)) && (
            <section className="listing-section">
              <h2>Property details</h2>
              <ListingFacts listing={listing} details />
            </section>
          )}
          <ListingFloorplans listing={listing} />
              <ListingTour listing={listing} />
          <ListingLocation
            listing={listing}
            publicView
            inviteToken={token}
            shareCode={context?.shareCode}
          />
          <PublicOpenHouses listing={listing} />
        </div>
        <aside className="public-listing-contact" id="property-contact">
          {(!presented || contactAgent) && (
            <ListingAgentCard
              listing={listing}
              shared={contactAgent}
              presented={presented}
              publicView
            />
          )}
          <button className="listing-primary" disabled={disabled} onClick={() => setInquiry(true)}>
            {presentation.inquiryAction}
          </button>
          <p className="listing-secondary">
            Send an inquiry to discuss the property and available viewing times.
          </p>
        </aside>
      </div>
      <PublicListingBrowse currentId={listing.id} sharedBy={sharedBy} />
      <footer className="public-listing-footer">
        {agent.brokerage && (
          <p>
            Listing courtesy of {listingText(listing.listingAgentBrokerage) || agent.brokerage}.
          </p>
        )}
        <p>
          Information is supplied by the listing source and is subject to change. Verify property
          details with the responsible agent.
        </p>
        {listing.mlsNumber && <p>MLS #{listing.mlsNumber}</p>}
        {presented && listingText(listing.listingAgentName) && (
          <p>Listing agent: {listingText(listing.listingAgentName)}</p>
        )}
        <button className="listing-text-button" disabled={disabled} onClick={() => setFlyer(true)}>
          Print property flyer
        </button>
        <img
          className="listing-equal-housing"
          src="/images/equal-housing-opportunity.gif"
          alt="Equal Housing Opportunity"
        />
      </footer>
      <div className="public-listing-mobile-contact">
        {agent.phone && (
          <a className="listing-text-button" href={`tel:${agent.phone.replace(/[^+\d]/g, '')}`}>
            Call agent
          </a>
        )}
        <button className="listing-primary" disabled={disabled} onClick={() => setInquiry(true)}>
          {presentation.inquiryAction}
        </button>
      </div>
      {flyer && (
        <Suspense fallback={<p role="status">Loading flyer…</p>}>
          <Flyer
            listing={listing}
            branding={{
              listingAgent: originalAgent || null,
              presentingAgent: presented ? contactAgent || null : null,
              company: company || { companyName: listingText(listing.listingAgentBrokerage) },
            }}
            onClose={() => setFlyer(false)}
          />
        </Suspense>
      )}
      {inquiry && !disabled && (
        <ListingInquiry
          listing={listing}
          sharedBy={sharedBy}
          shareCode={context?.shareCode}
          onClose={() => setInquiry(false)}
        />
      )}
    </main>
  )
}
export function PublicOpenHouses({ listing }: { listing: ListingRecord }) {
  const [open, setOpen] = useState(false)
  const query = new URLSearchParams({
    listingId: listing.id,
    address: listing.address,
    city: listing.city || '',
    state: listing.state || '',
    zip: listing.zip || '',
  })
  const resource = useListingResource<
    {
      id: string
      title?: string
      start_time?: string
      startTime?: string
      end_time?: string
      endTime?: string
      url?: string
    }[]
  >(open ? `/api/public/openhouses/search?${query}` : null, true)
  const events = (resource.data || []).filter((event) => {
    const start = Date.parse(event.start_time || event.startTime || ''),
      end = Date.parse(event.end_time || event.endTime || '')
    return Number.isFinite(start) && Number.isFinite(end) && end > Date.now()
  })
  return (
    <section className="listing-section">
      <h2>Open houses</h2>
      {!open ? (
        <button className="listing-text-button" onClick={() => setOpen(true)}>
          Check upcoming open houses
        </button>
      ) : resource.loading ? (
        <p role="status" className="listing-secondary">
          Checking open houses…
        </p>
      ) : resource.error ? (
        <p className="listing-secondary">
          Open house information is unavailable.
          <button className="listing-text-button" onClick={resource.refresh}>
            Retry
          </button>
        </p>
      ) : events.length ? (
        events.map((event) => (
          <div key={event.id} className="listing-event">
            <strong>
              {new Date(event.start_time || event.startTime || '').toLocaleString('en-US', {
                timeZone: 'America/New_York',
                dateStyle: 'medium',
                timeStyle: 'short',
              })}{' '}
              ET
            </strong>
            {event.title && <p>{event.title}</p>}
          </div>
        ))
      ) : (
        <p className="listing-secondary">No upcoming open houses are scheduled.</p>
      )}
    </section>
  )
}

function PublicListingBrowse({
  currentId,
  sharedBy,
}: {
  currentId: string
  sharedBy: string | null
}) {
  const [open, setOpen] = useState(false)
  const resource = useListingResource<ListingRecord[]>(
    open ? '/api/public/listings?limit=6' : null,
    true
  )
  const records = (resource.data || []).filter((listing) => listing.id !== currentId).slice(0, 6)
  return (
    <section className="public-listing-browse">
      <button className="listing-text-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Explore other listings
      </button>
      {open &&
        (resource.loading ? (
          <p role="status" className="listing-secondary">
            Loading listings…
          </p>
        ) : resource.error ? (
          <p className="listing-secondary">Other listings are unavailable.</p>
        ) : records.length ? (
          <div className="listing-cards">
            {records.map((listing) => (
              <article key={listing.id} className="listing-property-card">
                <Link
                  to={`/public/listings/${encodeURIComponent(listing.id)}${sharedBy ? `?sharedBy=${encodeURIComponent(sharedBy)}` : ''}`}
                >
                  {listingPhotos(listing)[0] && (
                    <img
                      className="listing-card-photo"
                      src={listingPhotos(listing)[0]}
                      alt={listing.address}
                      loading="lazy"
                    />
                  )}
                  <div>
                    <strong>{listingText(listing.address) || 'Property details'}</strong>
                    {listingPrice(listing) && <p>{listingPrice(listing)}</p>}
                  </div>
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <p className="listing-secondary">No other published listings are available.</p>
        ))}
    </section>
  )
}
