import type { ListingRecord } from './listing-types'
import { ListingImage } from './ListingImage'

export function ListingFloorplans({ listing }: { listing: ListingRecord }) {
  const plans = (listing.media || []).filter(media => media.role === 'floorplan')
  if (!plans.length) return null
  return <section className="listing-section">
    <h2>Floor plans</h2>
    {plans.map((plan, index) => <div key={plan.id || plan.mediaUrl}>
      {/image\//.test(plan.type || '') && <ListingImage src={plan.mediaUrl} alt={`Floor plan ${index + 1}`} loading="lazy" style={{ width: '100%', maxHeight: 600, objectFit: 'contain' }} />}
      <a className="listing-text-button" href={plan.mediaUrl} target="_blank" rel="noreferrer">Open floor plan {index + 1}{plan.type === 'application/pdf' ? ' (PDF)' : ''}</a>
    </div>)}
  </section>
}
