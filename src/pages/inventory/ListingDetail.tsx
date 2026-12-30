import { isPublicListingView } from '@/domain/listingRoutes'
import { lazy, Suspense } from 'react'
import { useAuth } from '@/context/AuthContext'
import { useLocation } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
const PublicListing = lazy(() =>
  import('./PublicListing').then((module) => ({ default: module.PublicListingPage }))
)
const WorkspaceListing = lazy(() =>
  import('./WorkspaceListing').then((module) => ({ default: module.WorkspaceListingPage }))
)
export function ListingDetailPage() {
  const { user, isLoading } = useAuth(),
    location = useLocation()
  const publicURL = isPublicListingView(location.pathname, location.search)
  if (isLoading && !publicURL)
    return (
      <Layout title="Listing">
        <p className="p-6" role="status">
          Loading listing…
        </p>
      </Layout>
    )
  return (
    <Suspense
      fallback={
        <p className="p-6" role="status">
          Loading listing…
        </p>
      }
    >
      {publicURL || !user ? <PublicListing /> : <WorkspaceListing />}
    </Suspense>
  )
}
