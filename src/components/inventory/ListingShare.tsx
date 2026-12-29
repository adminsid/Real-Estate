import { ListingQRCode } from './ListingQRCode'
import { useListingShareLinks } from './listing-share-url'
import { copyListingEmail, listingEmailContent } from './listing-email'
import { useListingResource } from './listing-resource'
import { useAuth } from '@/context/AuthContext'
import { useState } from 'react'
import { ListingDialog } from './ListingDialog'
import { getListingStreet } from '@/domain/listingDisplay'
import type { ListingRecord } from './listing-types'
export function ListingShare({
  listing,
  onClose,
}: {
  listing: ListingRecord
  onClose: () => void
}) {
  const links = useListingShareLinks(listing)
  const { user } = useAuth()
  const [identity, setIdentity] = useState<'listing' | 'shared'>('listing')
  const url = identity === 'shared' ? links.sharedAgentURL : links.listingAgentURL
  const [tab, setTab] = useState<'link' | 'email' | 'qr'>('link'),
    [message, setMessage] = useState('')
  const brand = useListingResource<import('./listing-types').ListingBranding>(
    listing.branding ? null : `/api/listings/${encodeURIComponent(listing.id)}/presentation`
  )
  const presenter = useListingResource<import('./listing-types').PublicAgent>(
    tab === 'email' && identity === 'shared' && user?.id
      ? `/api/public/agents/${encodeURIComponent(user.id)}`
      : null,
    true
  )
  const branding = listing.branding || brand.data
  async function copyEmail() {
    try {
      const mode = await copyListingEmail(
        listingEmailContent(
          listing,
          url,
          branding
            ? {
                ...branding,
                presentingAgent:
                  identity === 'shared'
                    ? presenter.data || {
                        id: user?.id || '',
                        name: user?.name,
                        email: user?.email,
                        phone: user?.phone,
                        avatarUrl: user?.avatarUrl,
                      }
                    : null,
              }
            : undefined
        )
      )
      setMessage(
        mode === 'rich'
          ? 'Email layout copied. Paste into your email message.'
          : 'Property text and link copied. Rich formatting is unavailable in this browser.'
      )
    } catch {
      setMessage('Unable to copy. Check clipboard permissions and try again.')
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('Link copied.')
    } catch {
      setMessage('Copy the link from the field below.')
    }
  }
  return (
    <ListingDialog title="Share listing" onClose={onClose}>
      <div className="listing-form">
        <label>
          Public view
          <select
            value={identity}
            onChange={(event) => {
              setIdentity(event.target.value as 'listing' | 'shared')
              setMessage('')
            }}
          >
            <option value="listing">Listing agent link</option>
            {links.sharedAgentURL && <option value="shared">My branded link</option>}
          </select>
        </label>
        <p className="listing-secondary">
          {identity === 'listing'
            ? branding?.listingAgent
              ? `Contacts are saved in ${branding.listingAgent.name || 'the listing agent'}’s CRM.`
              : 'Contacts are saved for brokerage follow-up because the displayed listing agent has no linked Workspace profile.'
            : 'Shows you as the presenting agent and saves new contacts in your CRM. Original listing attribution stays visible.'}
        </p>
        <p className="listing-secondary">Email alerts use this listing’s saved email recipients. Choosing a sharing link does not change those recipients.</p>
      </div>
      {links.loading && <p role="status">Preparing share links…</p>}
      {links.error && (
        <p role="alert" className="listing-notice">
          {links.error} <button onClick={links.retry}>Retry</button>
        </p>
      )}
      {url && (
        <>
          <div className="listing-tabs" role="tablist" aria-label="Share format">
            {(['link', 'email', 'qr'] as const).map((value) => (
              <button
                role="tab"
                aria-selected={tab === value}
                key={value}
                onClick={() => setTab(value)}
              >
                {value === 'link' ? 'Link' : value === 'email' ? 'Email' : 'QR code'}
              </button>
            ))}
          </div>
          <div className="listing-form">
            {tab === 'link' ? (
              <>
                <label>
                  Public or invitation link
                  <input value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
                </label>
                <button className="listing-primary" onClick={copy}>
                  Copy link
                </button>
                <a className="listing-text-button" href={url} target="_blank" rel="noreferrer">
                  Open public preview
                </a>
                {typeof navigator.share === 'function' && (
                  <button
                    className="listing-text-button"
                    onClick={() => {
                      void navigator
                        .share({ title: getListingStreet(listing), url })
                        .catch(() => {})
                    }}
                  >
                    Share using device
                  </button>
                )}
              </>
            ) : tab === 'email' ? (
              <>
                <p>Send the property link using your email app.</p>
                <button
                  className="listing-text-button"
                  onClick={() => {
                    void copyEmail()
                  }}
                >
                  Copy email layout
                </button>
                <a
                  className="listing-primary"
                  href={`mailto:?subject=${encodeURIComponent(getListingStreet(listing))}&body=${encodeURIComponent(`${getListingStreet(listing)}\n\n${url}`)}`}
                >
                  Compose email
                </a>
              </>
            ) : (
              <ListingQRCode url={url} address={getListingStreet(listing)} />
            )}
            {message && (
              <p role="status" className="listing-secondary">
                {message}
              </p>
            )}
            <p className="listing-secondary">
              Public access requires broker approval and a public audience. Invitation links require
              a valid invitation token.
            </p>
          </div>
        </>
      )}
    </ListingDialog>
  )
}
