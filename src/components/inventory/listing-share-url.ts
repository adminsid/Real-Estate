import { useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { getListingStreet } from '@/domain/listingDisplay'
import { listingRequest } from './listing-resource'
import { ListingCache } from './listing-cache'
import type { ListingRecord, ListingSharePaths } from './listing-types'
const cache = new ListingCache<ListingSharePaths>(5 * 60 * 1000)
export function useListingShareLinks(listing: ListingRecord) {
  const { branding, user, permissions, principal, assistantAssignmentId } = useAuth()
  const scope = JSON.stringify([
    user?.tenantId,
    user?.id,
    user?.role,
    permissions,
    principal?.id,
    assistantAssignmentId,
  ])
  const key = JSON.stringify([
    listing.id,
    listing.updatedAt,
    listing.publication_status,
    listing.approval_status,
    listing.status,
    listing.isArchived,
    listing.inviteOnlyToken,
  ])
  const stateKey = scope + key
  const cached = cache.read(scope, key)
  const [result, setResult] = useState<{ key: string; paths?: ListingSharePaths; error?: string }>({
    key: stateKey,
    paths: cached,
  })
  const [attempt, setAttempt] = useState(0)
  let origin = window.location.origin
  if (branding.leadAppDomain) {
    try {
      const candidate = new URL(
        /^https?:\/\//i.test(branding.leadAppDomain)
          ? branding.leadAppDomain
          : `https://${branding.leadAppDomain}`
      )
      if (candidate.protocol === 'https:') origin = candidate.origin
    } catch {}
  }
  useEffect(() => {
    let active = true
    if (!user) return
    const loader = () =>
      listing.sharePaths
        ? Promise.resolve(listing.sharePaths)
        : listingRequest<ListingSharePaths>(
            `/api/listings/${encodeURIComponent(listing.id)}/share-links`,
            { method: 'POST' }
          )
    void cache
      .load(scope, key, loader)
      .then((paths) => {
        if (active) setResult({ key: stateKey, paths })
      })
      .catch((reason) => {
        if (active)
          setResult({
            key: stateKey,
            error: reason instanceof Error ? reason.message : 'Unable to create share links.',
          })
      })
    return () => {
      active = false
    }
  }, [scope, key, attempt])
  const current = result.key === stateKey ? result : { paths: cached, error: '' }
  const paths = current.paths || cached
  return {
    listingAgentURL: paths ? new URL(paths.listingAgentPath, origin).href : '',
    sharedAgentURL: paths?.sharedAgentPath ? new URL(paths.sharedAgentPath, origin).href : '',
    loading: !paths && !current.error,
    error: current.error || '',
    retry: () => {
      cache.clear()
      setResult({ key: stateKey })
      setAttempt((value) => value + 1)
    },
  }
}
/** Warm sharing while the listing is being read, before the user opens the dialog. */
export function ListingShareReady({ listing }: { listing: ListingRecord }) {
  useListingShareLinks(listing)
  return null
}
export function useListingShareURL(listing: ListingRecord) {
  return useListingShareLinks(listing).listingAgentURL
}
export function buildListingShareURL(listing: ListingRecord, origin: string, userId?: string) {
  const query = new URLSearchParams()
  if (userId) query.set('sharedBy', userId)
  if (listing.publication_status === 'invite_only' && listing.inviteOnlyToken)
    query.set('inviteToken', listing.inviteOnlyToken)
  const url = new URL(
    `/public/listings/${encodeURIComponent(listing.id)}/${getListingStreet(listing)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}`,
    origin
  )
  url.search = query.toString()
  return url.href
}
