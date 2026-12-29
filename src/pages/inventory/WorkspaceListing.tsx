import { ListingPhotoDownloads } from '@/components/inventory/ListingPhotoDownloads'
import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { ListingFloorplans } from '@/components/inventory/ListingFloorplans'
import {RelatedProjects} from '../operations/RelatedProjects'
import { lazy, Suspense, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { useAuth } from '@/context/AuthContext'
import {
  ListingGallery,
  ListingHeading,
  ListingFacts,
  ListingAgentCard,
  ListingLocation,
  ListingTour,
} from '@/components/inventory/ListingContent'
import { ListingReview } from '@/components/inventory/ListingReview'
import { ListingDialog } from '@/components/inventory/ListingDialog'
import { useListingResource } from '@/components/inventory/listing-resource'
import { ListingShareReady, useListingShareLinks } from '@/components/inventory/listing-share-url'
import { listingText, listingPresentation, canEditListing } from '@/domain/listingContent'
import { formatListingStatus } from '@/domain/listingDisplay'
import type { ListingRecord, ListingBranding } from '@/components/inventory/listing-types'
import '@/components/inventory/listings.css'
const Flyer = lazy(() =>
  import('@/components/inventory/ListingFlyerPreview').then((module) => ({
    default: module.ListingFlyerPreview,
  }))
)
const Share = lazy(() =>
  import('@/components/inventory/ListingShare').then((module) => ({ default: module.ListingShare }))
)
const Calculator = lazy(() =>
  import('@/components/inventory/ListingCalculator').then((module) => ({
    default: module.ListingCalculator,
  }))
)
const Inquiries = lazy(() =>
  import('@/components/marketing/ListingInquiriesPanel').then((module) => ({
    default: module.ListingInquiriesPanel,
  }))
)
const Showing = lazy(() =>
  import('@/components/marketing/ShowingSchedulerModal').then((module) => ({
    default: module.ShowingSchedulerModal,
  }))
)
const AddDeal = lazy(() =>
  import('@/components/transactions/AddListingToDeals').then((module) => ({
    default: module.AddListingToDeals,
  }))
)
const Routing = lazy(() =>
  import('@/components/inventory/LeadEmailRouting').then((module) => ({
    default: module.LeadEmailRouting,
  }))
)
const OpenHouses = lazy(() =>
  import('./PublicListing').then((module) => ({ default: module.PublicOpenHouses }))
)
type Tab = 'overview' | 'activity' | 'media' | 'sharing'
export function WorkspaceListingPage() {
  const { formatDate } = useWorkspaceDateTime()
  const { id } = useParams(),
    { user, can } = useAuth(),
    location = useLocation(),
    [params, setParams] = useSearchParams()
  const resource = useListingResource<ListingRecord>(
    id ? `/api/listings/${encodeURIComponent(id)}` : null
  )
  const fallbackBranding = useListingResource<ListingBranding>(
    id && resource.data && !resource.data.branding
      ? `/api/listings/${encodeURIComponent(id)}/presentation`
      : null
  )
  const branding = resource.data?.branding
    ? { ...fallbackBranding, data: resource.data.branding, loading: false, error: '' }
    : fallbackBranding
  const requested = params.get('tab'),
    tab: Tab =
      requested === 'activity' || requested === 'media' || requested === 'sharing'
        ? requested
        : 'overview'
  const [dialog, setDialog] = useState<
      'more' | 'share' | 'calculator' | 'showing' | 'flyer' | null
    >(null),
    [activity, setActivity] = useState<'inquiries' | 'showings' | 'openhouses' | 'deals'>(
      'inquiries'
    )
  const from = (location.state as { from?: string } | null)?.from
  const back = from?.startsWith('/listings') || from?.startsWith('/inventory/mls') ? from : '/listings'
  if (resource.loading)
    return (
      <Layout title="Listing">
        <div className="listings-page">
          <div className="listing-skeleton" />
          <p role="status">Loading listing…</p>
        </div>
      </Layout>
    )
  if (!resource.data)
    return (
      <Layout title="Listing">
        <div className="listing-empty">
          <h2>Listing unavailable</h2>
          <p>{resource.error || 'This listing could not be found.'}</p>
          <button className="listing-text-button" onClick={resource.refresh}>
            Retry
          </button>
          <Link className="listing-text-button" to={back}>
            Back to listings
          </Link>
        </div>
      </Layout>
    )
  const listing = resource.data,
    manager = !!user && ['admin', 'broker'].includes(user.role),
    editable = can('listings', 'write') && canEditListing(listing, user)
  const setTab = (value: Tab) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.set('tab', value)
        return next
      },
      { replace: true }
    )
  return (
    <Layout title="Listing details">
      <div className="listings-page listing-details">
        <ListingShareReady listing={listing} />
        <div className="listing-detail-toolbar no-print">
          <Link className="listing-text-button" to={back}>
            ← Listings
          </Link>
          <div>
            {editable && listing.editUrl && (
              <a
                className="listing-primary"
                href={listing.editUrl}
                target="_blank"
                rel="noreferrer"
              >
                Edit listing
              </a>
            )}
            <button className="listing-text-button" onClick={() => setDialog('share')}>
              Share
            </button>
            <button className="listing-text-button" onClick={() => setDialog('more')}>
              More
            </button>
          </div>
        </div>
        <ListingHeading listing={listing} />
        <RelatedProjects kind="listing" id={listing.id}/>
        <ListingFacts listing={listing} />
        {resource.error && (
          <p role="alert" className="listing-notice">
            {resource.error}
            <button className="listing-text-button" onClick={resource.refresh}>
              Retry
            </button>
          </p>
        )}
        <nav className="listing-tabs no-print" aria-label="Listing sections">
          {(
            [
              ['overview', 'Overview'],
              ['activity', 'Activity'],
              ['media', 'Media & documents'],
              ['sharing', 'Sharing'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-current={tab === value ? 'page' : undefined}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </nav>
        <Suspense
          fallback={
            <p role="status" className="listing-secondary">
              Loading tools…
            </p>
          }
        >
          {tab === 'overview' && (
            <>
              <ListingGallery key={listing.id} listing={listing} />
              <div className="listing-detail-grid">
                <div>
                  {listingText(listing.description) && (
                    <section className="listing-section">
                      <h2>About the property</h2>
                      <p className="listing-description">{listingText(listing.description)}</p>
                    </section>
                  )}
                  <section className="listing-section">
                    <h2>Property details</h2>
                    <ListingFacts listing={listing} details />
                    {!listingPresentation(listing).sections.length && (
                      <p className="listing-secondary">
                        Additional details have not been provided.
                      </p>
                    )}
                  </section>
                  <ListingLocation listing={listing} />
                </div>
                <aside>
                  <ListingAgentCard listing={listing} shared={branding.data?.listingAgent} />
                  <section className="listing-section">
                    <h2>Listing record</h2>
                    <dl className="listing-record-facts">
                      <div>
                        <dt>Broker review</dt>
                        <dd>{formatListingStatus(listing.approval_status)}</dd>
                      </div>
                      <div>
                        <dt>Audience</dt>
                        <dd>{formatListingStatus(listing.publication_status)}</dd>
                      </div>
                      {listing.mlsNumber && (
                        <div>
                          <dt>MLS number</dt>
                          <dd>{listing.mlsNumber}</dd>
                        </div>
                      )}
                      {listing.updatedAt && (
                        <div>
                          <dt>Updated</dt>
                          <dd>{formatDate(listing.updatedAt)}</dd>
                        </div>
                      )}
                    </dl>
                  </section>
                </aside>
              </div>
            </>
          )}
          {tab === 'activity' && (
            <>
              <div className="listing-toolbar">
                <label>
                  View
                  <select
                    value={activity}
                    onChange={(event) => setActivity(event.target.value as typeof activity)}
                  >
                    <option value="inquiries">Inquiries</option>
                    <option value="showings">Showings</option>
                    <option value="openhouses">Open houses</option>
                    <option value="deals">Related deals</option>
                  </select>
                </label>
                {activity === 'showings' && can('crm', 'write') && (
                  <button className="listing-primary" onClick={() => setDialog('showing')}>
                    Log showing
                  </button>
                )}
              </div>
              {(activity === 'inquiries' || activity === 'showings') &&
                (can('crm', 'read') ? (
                  <Inquiries
                    key={activity}
                    listing={{ id: listing.id, address: listing.address }}
                    mode={activity}
                  />
                ) : (
                  <p className="listing-secondary">
                    Your role does not have access to CRM activity.
                  </p>
                ))}
              {activity === 'openhouses' && <OpenHouses listing={listing} />}{' '}
              {activity === 'deals' && <ListingDeals listing={listing} />}
            </>
          )}
          {tab === 'media' && (
            <>
              <ListingGallery key={`media-${listing.id}`} listing={listing} />
              <ListingPhotoDownloads key={listing.id} listing={listing} />
              <ListingFloorplans listing={listing} />
              <ListingTour listing={listing} />
              <section className="listing-section">
                <div className="listing-section-heading">
                  <h2>Documents</h2>
                  {listing.editUrl && (
                    <a
                      className="listing-text-button"
                      href={listing.editUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Inventory document vault
                    </a>
                  )}
                </div>
                {listing.documents?.length ? (
                  <ul className="listing-documents">
                    {listing.documents.map((document) => (
                      <li key={document.id}>
                        {document.originalFilename ||
                          document.original_filename ||
                          document.name ||
                          'Document'}
                        {document.category && <small>{document.category}</small>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="listing-secondary">
                    No documents have been attached to this listing.
                  </p>
                )}
              </section>
            </>
          )}
          {tab === 'sharing' && (
            <>
              <ListingPublicLink listing={listing} onShare={() => setDialog('share')} />
              {manager && <Routing key={listing.id} listingId={listing.id} onShare={() => setDialog('share')} />}
              <ListingReview key={listing.id} listing={listing} onChanged={resource.refresh} />
            </>
          )}
          {dialog === 'share' && <Share listing={listing} onClose={() => setDialog(null)} />}
          {dialog === 'calculator' && (
            <Calculator listing={listing} onClose={() => setDialog(null)} />
          )}
          {dialog === 'showing' && (
            <Showing
              listing={listing}
              agentName={user?.name}
              onClose={() => setDialog(null)}
              onViewHistory={() => {
                setDialog(null)
                setActivity('showings')
                setTab('activity')
              }}
            />
          )}
          {dialog === 'flyer' &&
            (branding.loading || branding.error ? (
              <ListingDialog title="Property flyer preview" wide onClose={() => setDialog(null)}>
                {branding.loading ? (
                  <p role="status">Loading flyer branding…</p>
                ) : (
                  <p role="alert">
                    {branding.error}
                    <button onClick={branding.refresh}>Retry</button>
                  </p>
                )}
              </ListingDialog>
            ) : (
              <Flyer listing={listing} branding={branding.data} onClose={() => setDialog(null)} />
            ))}
          {dialog === 'more' && (
            <ListingDialog title="Listing actions" onClose={() => setDialog(null)}>
              <div className="listing-action-list">
                {can('transactions', 'write') && (
                  <AddDeal
                    listing={{
                      id: listing.id,
                      address: listing.address,
                      price: listing.price || undefined,
                      propertyType: listing.propertyType,
                    }}
                  />
                )}
                {can('crm', 'write') && (
                  <button onClick={() => setDialog('showing')}>Log showing</button>
                )}
                {listingPresentation(listing).showAffordability && (
                  <button onClick={() => setDialog('calculator')}>Payment calculator</button>
                )}
                <button
                  onClick={() => {
                    setDialog('flyer')
                  }}
                >
                  Print property flyer
                </button>
                <button
                  onClick={() => {
                    setDialog(null)
                    setTab('sharing')
                  }}
                >
                  Sharing and public preview
                </button>
              </div>
            </ListingDialog>
          )}
        </Suspense>
      </div>
    </Layout>
  )
}
function ListingPublicLink({ listing, onShare }: { listing: ListingRecord; onShare: () => void }) {
  const links = useListingShareLinks(listing)
  const url = links.listingAgentURL
  return (
    <section className="listing-section">
      <h2>Share this listing</h2>
      <div className="listing-toolbar">
        <button className="listing-primary" onClick={onShare}>
          Share listing
        </button>
        {url && (
          <a className="listing-text-button" href={url} target="_blank" rel="noreferrer">
            Open visitor preview
          </a>
        )}
      </div>
      {links.loading && <p role="status">Preparing links…</p>}
      {links.error && <p role="alert" className="listing-notice">{links.error} <button className="listing-text-button" onClick={links.retry}>Retry preparing links</button></p>}
      <p className="listing-secondary">
        Choose the listing-agent link for the original agent or brokerage, or My branded link for
        inquiries to your own CRM. Email alerts are configured separately below.
      </p>
    </section>
  )
}
function ListingDeals({ listing }: { listing: ListingRecord }) {
  const { can } = useAuth()
  const resource = useListingResource<{ id: string; name: string; status: string }[]>(
    can('transactions', 'read')
      ? `/api/transactions?inventory_listing_id=${encodeURIComponent(listing.id)}`
      : null
  )
  return (
    <section className="listing-section">
      <h2>Related deals</h2>
      {resource.loading ? (
        <p role="status">Loading deals…</p>
      ) : resource.error ? (
        <p role="alert" className="listing-notice">
          {resource.error}
        </p>
      ) : resource.data?.length ? (
        <ul className="listing-documents">
          {resource.data.map((deal) => (
            <li key={deal.id}>
              <Link to={`/transactions/${deal.id}`}>{deal.name}</Link>
              <small>{formatListingStatus(deal.status)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="listing-secondary">No related deals are available in your scope.</p>
      )}
    </section>
  )
}
