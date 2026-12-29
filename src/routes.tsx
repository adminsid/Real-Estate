import { getSafeRedirectUrl } from './lib/login-redirect'
import { OfflineNotesPage } from '@/pages/offline/OfflineNotes'
import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { LoginPage } from '@/components/auth/LoginPage'
import { SignupPage } from '@/components/auth/SignupPage'
import { VerifyEmailPage } from '@/components/auth/VerifyEmailPage'
import { ResetPasswordPage } from '@/components/auth/ResetPasswordPage'
import { AcceptInvitePage } from '@/components/auth/AcceptInvitePage'
import { ForgotPasswordPage } from '@/components/auth/ForgotPasswordPage'
import { DashboardPage } from '@/pages/dashboard/Dashboard'
const NextPage = lazy(() => import('@/pages/next/Next').then(module => ({ default: module.NextPage })))
import { NEW_LISTING_PATH } from '@/domain/listingDraft'
import { TransactionsPage } from '@/pages/transactions/Transactions'
import { TransactionDetailPage } from '@/pages/transactions/TransactionDetail'
import { CMAPage } from '@/pages/transactions/CMA'
const MLSPage = lazy(() => import('@/pages/inventory/MLS').then(module => ({default:module.MLSPage})))
import { DirectorTerminal } from '@/pages/marketing/DirectorTerminal'
import { AdminDirectorSettings } from '@/pages/admin/AdminDirectorSettings'
const DirectoryPage = lazy(() => import('@/components/directory/DirectoryPage'))
const BookmarksPage = lazy(() => import('@/pages/resources/Bookmarks').then(module => ({ default: module.BookmarksPage })))
const KnowledgeBasePage = lazy(() => import('@/pages/resources/KnowledgeBase').then(module => ({ default: module.KnowledgeBasePage })))
const CRMPage = lazy(() => import('@/pages/marketing/CRM').then(module => ({ default: module.CRMPage })))
const CRMContactDetailPage = lazy(() => import('@/pages/marketing/CRMContactDetail').then(module => ({ default: module.CRMContactDetailPage })))
const CampaignStudioPage = lazy(() => import('@/pages/marketing/CampaignStudio').then(module => ({ default: module.CampaignStudioPage })))
const OutreachRunnerPage = lazy(() => import('@/pages/marketing/OutreachRunner').then(module => ({ default: module.OutreachRunnerPage })))
import { CRMMailingListsPage } from '@/pages/marketing/CRMMailingLists'
import { LearningPage } from '@/pages/learning/Learning'
import { OpenHousesPage } from '@/pages/marketing/OpenHouses'
import { NetworkPage } from '@/pages/network/Network'
import { NetworkContactDetailPage } from '@/pages/network/NetworkContactDetail'
import { NetworkCompanyDetailPage } from '@/pages/network/NetworkCompanyDetail'
import { OperationsPage, OperationsProjectDetailPage } from '@/pages/operations/Operations'
import { SettingsPage } from '@/pages/settings/Settings'
const HRPage = lazy(() => import('@/pages/hr/HR').then(module => ({ default: module.HRPage })))
const ExecutiveScorecardPage = lazy(() => import('@/pages/executive/ExecutiveScorecard').then(module => ({ default: module.ExecutiveScorecardPage })))
const UserManagementPage = lazy(() => import('@/pages/hr/UserManagement').then(module => ({ default: module.UserManagementPage })))
const ListingDetailPage = lazy(() => import('@/pages/inventory/ListingDetail').then(module => ({default:module.ListingDetailPage})))
import { InventoryReportingPage } from '@/pages/inventory/InventoryReporting'
import { FormFillerPage } from '@/pages/tools/FormFiller'
const FormsVaultPage = lazy(() => import('@/pages/forms/FormsVault').then(module => ({ default: module.FormsVaultPage })))
const BfiFormPage = lazy(() => import('@/pages/forms/BfiForm').then(module => ({ default: module.BfiFormPage })))
const BillOfSalePage = lazy(() => import('@/pages/forms/BillOfSaleForm').then(module => ({ default: module.BillOfSalePage })))
const PrequalPage = lazy(() => import('@/pages/forms/PrequalForm').then(module => ({ default: module.PrequalPage })))
const ProposalStudioPage = lazy(() => import('@/pages/forms/ProposalStudio').then(module => ({ default: module.ProposalStudioPage })))
const PublicProposalPage = lazy(() => import('@/pages/forms/PublicProposalPage').then(module => ({ default: module.PublicProposalPage })))
import { AppsHubPage } from '@/pages/apps/AppsHub'
import { CategoryHubPage } from '@/pages/apps/CategoryHub'
import { TransactionDeskPage } from '@/pages/transactions/TransactionDesk'
import {
  BrokerCoursePage,
} from '@/pages/misc/UnderConstruction'
import { Layout } from '@/components/layout/Layout'
import AppIframeShell from '@/components/AppIframeShell'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-brand-navy flex items-center justify-center">
        <div className="h-10 w-10 border-4 border-brand-gold/30 border-t-brand-gold rounded-full animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}

function LoginRouteWrapper() {
  const { isAuthenticated } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (isAuthenticated) {
      const params = new URLSearchParams(location.search)
      const redirectUrl = params.get('redirect')
      const safeUrl = getSafeRedirectUrl(redirectUrl)

      if (safeUrl) {
        window.location.replace(safeUrl)
      } else {
        navigate('/', { replace: true })
      }
    }
  }, [isAuthenticated, location.search, navigate])

  if (isAuthenticated) {
    return (
      <div className="min-h-screen bg-brand-navy flex items-center justify-center">
        <div className="h-10 w-10 border-4 border-brand-gold/30 border-t-brand-gold rounded-full animate-spin" />
      </div>
    )
  }

  return <LoginPage />
}

function RedirectPreservingSearch({ to, addListingTarget }: { to: string; addListingTarget?: string }) {
  const location = useLocation()
  if (addListingTarget && new URLSearchParams(location.search).get('action') === 'add-listing') {
    return <Navigate to={addListingTarget} replace />
  }
  return <Navigate to={`${to}${location.search}`} replace />
}

export function AppRoutes() {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-brand-navy flex items-center justify-center">
        <div className="h-10 w-10 border-4 border-brand-gold/30 border-t-brand-gold rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <Routes>
      <Route path="/offline" element={<OfflineNotesPage />} />
      {/* ── Public auth pages ────────────────────────────────────────── */}
      <Route path="/login" element={<LoginRouteWrapper />} />
      <Route path="/signup" element={isAuthenticated ? <Navigate to="/" replace /> : <SignupPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/forgot-password" element={isAuthenticated ? <Navigate to="/" replace /> : <ForgotPasswordPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/login/:slug" element={<LoginRouteWrapper />} />
      <Route path="/unauthorized" element={
        <div className="min-h-screen bg-brand-navy flex items-center justify-center px-4">
          <div className="text-center">
            <div className="text-brand-gold text-6xl font-bold mb-4">403</div>
            <h1 className="text-2xl font-bold text-white mb-2">Access Denied</h1>
            <p className="text-white/60 mb-6">You don't have permission to access this resource.</p>
            <a href="/" className="inline-flex items-center gap-2 bg-brand-gold text-brand-navy font-semibold px-6 py-3 rounded-xl hover:opacity-90 transition-opacity">
              Return to Workspace
            </a>
          </div>
        </div>
      } />

      {/* ── Index: landing/login when logged out, dashboard when logged in ── */}
      <Route path="/" element={isAuthenticated ? <DashboardPage /> : <LoginPage />} />

      {/* ── Protected workspace routes ─────────────────────────────── */}
      <Route path="/workspace/:categoryId" element={<ProtectedRoute><CategoryHubPage /></ProtectedRoute>} />
      <Route path="/operations" element={<ProtectedRoute><OperationsPage /></ProtectedRoute>} />
      <Route path="/operations/calendar" element={<Navigate to="/operations" replace />} />
      <Route path="/operations/projects/:id" element={<ProtectedRoute><OperationsProjectDetailPage /></ProtectedRoute>} />

      <Route path="/transactions" element={<ProtectedRoute><RedirectPreservingSearch to="/transactions/pipeline" /></ProtectedRoute>} />
      <Route path="/transactions/pipeline" element={<ProtectedRoute><TransactionsPage /></ProtectedRoute>} />
      <Route path="/transactions/:id" element={<ProtectedRoute><TransactionDetailPage /></ProtectedRoute>} />
      <Route path="/transactions/cma" element={<ProtectedRoute><CMAPage /></ProtectedRoute>} />
      <Route path="/transactions/desk" element={<ProtectedRoute><TransactionDeskPage /></ProtectedRoute>} />

      <Route path="/listings" element={<ProtectedRoute><Suspense fallback={<Layout title="Listings"><p className="p-6" role="status">Loading listings…</p></Layout>}><MLSPage /></Suspense></ProtectedRoute>} />
      <Route path="/inventory" element={<ProtectedRoute><RedirectPreservingSearch to="/listings" addListingTarget={NEW_LISTING_PATH} /></ProtectedRoute>} />
      <Route path="/inventory/mls" element={<ProtectedRoute><RedirectPreservingSearch to="/listings" addListingTarget={NEW_LISTING_PATH} /></ProtectedRoute>} />
      <Route path="/inventory/reporting" element={<ProtectedRoute><InventoryReportingPage /></ProtectedRoute>} />
      <Route path="/inventory/listings/:id/:slug?" element={<Suspense fallback={<p className="p-6" role="status">Loading property…</p>}><ListingDetailPage /></Suspense>} />
      <Route path="/public/listings/:id/:slug?" element={<Suspense fallback={<p className="p-6" role="status">Loading property…</p>}><ListingDetailPage /></Suspense>} />
      <Route path="/p/:id" element={<Suspense fallback={<p className="p-6" role="status">Loading property…</p>}><ListingDetailPage /></Suspense>} />
      <Route path="/s/:code" element={<Suspense fallback={<p className="p-6" role="status">Loading property…</p>}><ListingDetailPage /></Suspense>} />

      <Route path="/marketing" element={<ProtectedRoute><CategoryHubPage forcedCategoryId="marketing" /></ProtectedRoute>} />
      <Route path="/contacts" element={<ProtectedRoute><Suspense fallback={<Layout title="Address book"><p role="status">Loading contacts…</p></Layout>}><DirectoryPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/crm" element={<ProtectedRoute><Suspense fallback={<Layout title="CRM"><div className="h-1 rounded bg-blue-100" role="status" aria-label="Loading CRM" /></Layout>}><CRMPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/crm/lists" element={<ProtectedRoute><CRMMailingListsPage /></ProtectedRoute>} />
      <Route path="/marketing/crm/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="CRM"><div className="h-1 rounded bg-blue-100" role="status" aria-label="Loading contact" /></Layout>}><CRMContactDetailPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/openhouse" element={<Navigate to="/marketing/openhouses" replace />} />
      <Route path="/marketing/openhouses" element={<ProtectedRoute><OpenHousesPage /></ProtectedRoute>} />
      <Route path="/marketing/campaigns" element={<ProtectedRoute><Suspense fallback={<Layout title="Campaign Studio"><p className="p-6" role="status">Loading Campaign Studio…</p></Layout>}><CampaignStudioPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/campaigns/new" element={<ProtectedRoute><Suspense fallback={<Layout title="Campaign Studio"><p className="p-6" role="status">Loading Campaign Studio…</p></Layout>}><CampaignStudioPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/campaigns/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="Campaign Studio"><p className="p-6" role="status">Loading Campaign Studio…</p></Layout>}><CampaignStudioPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/runs" element={<ProtectedRoute><Suspense fallback={<Layout title="Outreach Runs"><p className="p-6" role="status">Loading Outreach Runs…</p></Layout>}><OutreachRunnerPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/runs/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="Rapid-Send Runner"><p className="p-6" role="status">Loading Runner…</p></Layout>}><OutreachRunnerPage /></Suspense></ProtectedRoute>} />
      <Route path="/marketing/brand-marketing-hub" element={<ProtectedRoute><Navigate to="/apps?category=marketing" replace /></ProtectedRoute>} />
      <Route path="/marketing/director" element={<ProtectedRoute><DirectorTerminal /></ProtectedRoute>} />

      {/* DIRECTOR.EXE Admin */}
      <Route path="/admin/director" element={<ProtectedRoute><AdminDirectorSettings /></ProtectedRoute>} />

      <Route path="/resources/bookmarks" element={<ProtectedRoute><Suspense fallback={<Layout title="Bookmarks"><p className="p-6" role="status">Loading bookmarks…</p></Layout>}><BookmarksPage /></Suspense></ProtectedRoute>} />
      <Route path="/resources/kb/*" element={<ProtectedRoute><Suspense fallback={<Layout title="Knowledge Base"><p className="p-6" role="status">Loading Knowledge Base…</p></Layout>}><KnowledgeBasePage /></Suspense></ProtectedRoute>} />
      <Route path="/bookmarks" element={<Navigate to="/resources/bookmarks" replace />} />
      <Route path="/kb" element={<Navigate to="/resources/kb" replace />} />
      <Route path="/learning/kb" element={<Navigate to="/resources/kb" replace />} />
      <Route path="/learning" element={<ProtectedRoute><CategoryHubPage forcedCategoryId="learning" /></ProtectedRoute>} />
      <Route path="/learning/academy" element={<ProtectedRoute><LearningPage /></ProtectedRoute>} />
      <Route path="/learning/license-law" element={<ProtectedRoute><LearningPage /></ProtectedRoute>} />
      <Route path="/learning/broker" element={<ProtectedRoute><BrokerCoursePage /></ProtectedRoute>} />

      <Route path="/network" element={<ProtectedRoute><NetworkPage /></ProtectedRoute>} />
      <Route path="/network/companies/:slug" element={<ProtectedRoute><NetworkCompanyDetailPage /></ProtectedRoute>} />
      <Route path="/network/:id" element={<ProtectedRoute><NetworkContactDetailPage /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
      <Route path="/hr" element={<ProtectedRoute><Suspense fallback={<Layout title="Team & HR"><p className="p-6" role="status">Loading people…</p></Layout>}><HRPage /></Suspense></ProtectedRoute>} />
      <Route path="/executive" element={<ProtectedRoute><Suspense fallback={<Layout title="Executive Scorecard"><p className="p-6" role="status">Loading executive scorecard…</p></Layout>}><ExecutiveScorecardPage /></Suspense></ProtectedRoute>} />
      <Route path="/user-management" element={<ProtectedRoute><Suspense fallback={<Layout title="Tenant Management"><p className="p-6" role="status">Loading administration…</p></Layout>}><UserManagementPage /></Suspense></ProtectedRoute>} />
      <Route path="/tools/form-filler" element={<ProtectedRoute><FormFillerPage /></ProtectedRoute>} />
      <Route path="/forms" element={<ProtectedRoute><Suspense fallback={<Layout title="Forms & Proposals"><p className="p-6" role="status">Loading forms vault…</p></Layout>}><FormsVaultPage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/bfi" element={<ProtectedRoute><Suspense fallback={<Layout title="NY BFI Form"><p className="p-6" role="status">Loading BFI…</p></Layout>}><BfiFormPage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/bfi/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="NY BFI Form"><p className="p-6" role="status">Loading BFI…</p></Layout>}><BfiFormPage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/bill-of-sale" element={<ProtectedRoute><Suspense fallback={<Layout title="Bill of Sale"><p className="p-6" role="status">Loading Bill of Sale…</p></Layout>}><BillOfSalePage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/bill-of-sale/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="Bill of Sale"><p className="p-6" role="status">Loading Bill of Sale…</p></Layout>}><BillOfSalePage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/prequal" element={<ProtectedRoute><Suspense fallback={<Layout title="Buyer Pre-Qualification"><p className="p-6" role="status">Loading Pre-Qualification…</p></Layout>}><PrequalPage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/prequal/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="Buyer Pre-Qualification"><p className="p-6" role="status">Loading Pre-Qualification…</p></Layout>}><PrequalPage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/proposals/new" element={<ProtectedRoute><Suspense fallback={<Layout title="Proposal Studio"><p className="p-6" role="status">Loading Proposal Studio…</p></Layout>}><ProposalStudioPage /></Suspense></ProtectedRoute>} />
      <Route path="/forms/proposals/:id" element={<ProtectedRoute><Suspense fallback={<Layout title="Proposal Studio"><p className="p-6" role="status">Loading Proposal Studio…</p></Layout>}><ProposalStudioPage /></Suspense></ProtectedRoute>} />
      <Route path="/proposal/:slug" element={<Suspense fallback={<div className="min-h-screen bg-[#061121] flex items-center justify-center"><div className="h-10 w-10 border-4 border-[#C5A059]/30 border-t-[#C5A059] rounded-full animate-spin" /></div>}><PublicProposalPage /></Suspense>} />
      <Route path="/apps" element={<ProtectedRoute><AppsHubPage /></ProtectedRoute>} />
      <Route path="/apps/:appId" element={<ProtectedRoute><AppIframeShell /></ProtectedRoute>} />

      <Route path="/next" element={<ProtectedRoute><Suspense fallback={<p>Loading Next…</p>}><NextPage /></Suspense></ProtectedRoute>} />
      <Route path="/next/:id" element={<ProtectedRoute><Suspense fallback={<p>Loading Next…</p>}><NextPage /></Suspense></ProtectedRoute>} />
      {/* 404 fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
