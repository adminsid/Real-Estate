import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, CircleHelp, LogOut, SlidersHorizontal, User2 } from 'lucide-react'
import clsx from 'clsx'
import { UserAvatar } from '@/components/common/UserAvatar'
import { useAuth } from '@/context/AuthContext'

export function AccountMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [isOpen, setIsOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setIsOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (!isOpen) return
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  if (!user) return null

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await logout()
      setIsOpen(false)
      navigate('/login')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? 'header-account-menu' : undefined}
        aria-label={`Account menu for ${user.name}`}
        title={user.name}
        className={clsx(
          'flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy',
          isOpen ? 'bg-gray-100' : 'hover:bg-gray-50',
        )}
      >
        <UserAvatar name={user.name} src={user.avatarUrl} className="h-8 w-8 text-xs ring-1 ring-gray-200" />
        <span className="hidden xl:block text-sm font-medium text-gray-700 truncate max-w-[120px]">
          {user.name}
        </span>
        <ChevronDown
          className={clsx('hidden sm:block h-3.5 w-3.5 text-gray-500 transition-transform', isOpen && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id="header-account-menu"
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 mt-2 w-64 rounded-2xl border border-gray-200 bg-white shadow-xl z-50 overflow-hidden"
        >
          {/* Identity header */}
          <div className="flex items-center gap-3 px-4 py-3.5 border-b border-gray-100 bg-gray-50/70">
            <UserAvatar name={user.name} src={user.avatarUrl} className="h-10 w-10 text-sm shrink-0 ring-1 ring-gray-200" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-gray-900 truncate">{user.name}</p>
              {user.email && <p className="text-xs text-gray-500 truncate">{user.email}</p>}
              <span className="inline-block mt-1 rounded-full bg-brand-navy/10 px-2 py-0.5 text-[10px] font-semibold capitalize text-brand-navy">
                {user.role}
              </span>
            </div>
          </div>

          {/* Account navigation */}
          <div className="py-1.5">
            <Link
              to="/settings?tab=profile"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition-colors"
            >
              <User2 className="h-4 w-4 text-gray-400" aria-hidden="true" />
              Profile &amp; Settings
            </Link>
            <Link
              to="/settings?tab=preferences"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition-colors"
            >
              <SlidersHorizontal className="h-4 w-4 text-gray-400" aria-hidden="true" />
              Preferences
            </Link>
            <Link
              to="/settings?tab=pilot"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-2.5 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition-colors"
            >
              <CircleHelp className="h-4 w-4 text-gray-400" aria-hidden="true" />
              Send Feedback
            </Link>
          </div>

          {/* Sign out */}
          <div className="border-t border-gray-100 py-1.5">
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="flex w-full items-center gap-2.5 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
