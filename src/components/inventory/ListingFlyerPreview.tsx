import { useState } from 'react'
import { ListingDialog } from './ListingDialog'
import { listingFlyerHTML, printListing } from './listing-print'
import type { ListingBranding, ListingRecord } from './listing-types'
export function ListingFlyerPreview({
  listing,
  branding,
  onClose,
}: {
  listing: ListingRecord
  branding?: ListingBranding | null
  onClose: () => void
}) {
  const [error, setError] = useState('')
  return (
    <ListingDialog title="Property flyer preview" wide onClose={onClose}>
      {error && (
        <p role="alert" className="listing-notice">
          {error}
        </p>
      )}
      <button
        className="listing-primary"
        onClick={() => {
          try {
            printListing(listing, branding)
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Unable to print.')
          }
        }}
      >
        Print / Save PDF
      </button>
      <iframe
        className="listing-flyer-preview"
        title="Property flyer preview"
        sandbox="allow-same-origin"
        srcDoc={listingFlyerHTML(listing, branding)}
      />
    </ListingDialog>
  )
}
