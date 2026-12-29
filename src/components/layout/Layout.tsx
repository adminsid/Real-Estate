import { useCallback, useEffect } from 'react'
import clsx from 'clsx'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { QuickGuideDrawer } from './QuickGuideDrawer'
import { ImpersonationBanner } from '@/components/ImpersonationBanner'
import { PrimeViewPanel } from '@/components/prime-view'
import { useAuth } from '@/context/AuthContext'
import { useWorkspace } from '@/context/WorkspaceContext'

interface LayoutProps {
  children: React.ReactNode
  title?: string
}

export function Layout({ children, title }: LayoutProps) {
  const { sidebarOpen, sidebarCollapsed, setSidebarOpen, primeView } = useWorkspace()
  const { user } = useAuth()
  const closeSidebar = useCallback(() => setSidebarOpen(false), [setSidebarOpen])

  // Close sidebar on small screens when route changes
  useEffect(() => {
    const handler = () => {
      if (window.innerWidth < 1024) setSidebarOpen(false)
    }
    window.addEventListener('popstate', handler)
    return () => window.removeEventListener('popstate', handler)
  }, [setSidebarOpen])

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-gray-50 print:h-auto print:overflow-visible print:bg-white">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-brand-navy focus:text-white focus:px-4 focus:py-2.5 focus:rounded-xl focus:font-bold focus:shadow-lg focus:border focus:border-brand-gold print:hidden"
      >
        Skip to main content
      </a>
      <div className="print:hidden">
        <ImpersonationBanner />
      </div>
      <div className="flex flex-1 overflow-hidden min-h-0 relative print:block print:overflow-visible">
        {/* ── Sidebar overlay (mobile) ────────────────────────────────── */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden print:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ── Sidebar ──────────────────────────────────────────────── */}
        <div
          className={clsx(
            'fixed lg:static inset-y-0 left-0 z-50 w-64 flex-shrink-0 transition-all duration-250 print:hidden',
            sidebarOpen ? 'visible translate-x-0' : 'invisible -translate-x-full lg:visible lg:translate-x-0',
            sidebarCollapsed ? 'lg:w-20' : 'lg:w-64',
            'lg:flex lg:flex-col',
          )}
        >
          <Sidebar collapsed={sidebarCollapsed} onClose={closeSidebar} />
        </div>

        {/* ── Main area ──────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0 print:block print:overflow-visible">
          <div className="print:hidden">
            <Header title={title} />
          </div>
          <main id="main-content" className="flex-1 overflow-y-auto print:overflow-visible" tabIndex={-1}>
            <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 print:max-w-none print:p-0">{children}</div>
          </main>
        </div>
      </div>

      {/* ── Contextual Quick Guide Drawer ────────────────────────────── */}
      {user && <QuickGuideDrawer />}

      {/* ── Prime View Panel ─────────────────────────────────────────── */}
      {user && (
        <PrimeViewPanel
          isOpen={primeView.isOpen}
          onClose={primeView.closePrimeView}
          userRole={user.role}
          userId={user.id}
        />
      )}
    </div>
  )
}
