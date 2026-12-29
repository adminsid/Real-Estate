import { avatarUrl as resolveAvatarUrl } from '@/lib/avatar'
import { createContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import type { User, WorkspaceBranding } from '@/types'
import { DEFAULT_BRANDING } from '@/utils/constants'

// ── Types ────────────────────────────────────────────────────────────────────

export interface SignupData {
  name: string
  email: string
  password: string
  role: User['role']
  licenseNumber?: string
  companyName?: string
}

interface AuthContextValue {
  user: User | null
  branding: WorkspaceBranding
  isAuthenticated: boolean
  isLoading: boolean
  permissions: Record<string, boolean>
  impersonating: { impersonatedBy: string; logId: string } | null
  // Assistant delegation context
  isActingAsAssistant: boolean
  principal: User | null
  assistantAssignmentId: string | null
  can: (module: string, action: string) => boolean
  login: (email: string, password: string) => Promise<void>
  signup: (data: SignupData) => Promise<{ message: string }>
  logout: () => Promise<void>
  stopImpersonating: () => Promise<void>
  updateDateTimeFormats: (formats: Required<Pick<WorkspaceBranding, 'dateFormat' | 'timeFormat'>>) => Promise<void>
  updateBranding: (b: Partial<WorkspaceBranding>) => Promise<void>
  refreshUser: () => Promise<void>
  updateProfile: (
    profile: Partial<Pick<User, 'name' | 'title' | 'phone' | 'licenseNumber'>>
  ) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

// ── API helpers ───────────────────────────────────────────────────────────────

async function apiFetch(path: string, options?: RequestInit) {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  })
  const data = await res.json()
  if (!data.success) throw new Error(data.error ?? 'Request failed')
  return data
}

function normalizeUser(raw: any): User {
  const avatarRaw = raw?.avatar_url ?? raw?.avatarUrl
  const avatarUrl = resolveAvatarUrl(avatarRaw)

  return {
    id: raw.id,
    directoryEnabled: raw.directoryEnabled === true,
    hrDelegated: raw.hrDelegated === true,
    email: raw.email,
    name: raw.name,
    role: raw.role,
    licenseNumber: raw.license_number ?? raw.licenseNumber ?? undefined,
    licenseState: raw.license_state ?? raw.licenseState ?? undefined,
    license_expiration_date: raw.license_expiration_date ?? raw.licenseExpirationDate ?? null,
    tenantId: raw.tenant_id ?? raw.tenantId ?? undefined,
    avatarUrl,
    phone: raw.phone ?? undefined,
    title: raw.title ?? undefined,
    mfa_enabled: raw.mfa_enabled !== undefined ? Number(raw.mfa_enabled) : undefined,
    createdAt: raw.created_at ?? raw.createdAt ?? new Date().toISOString(),
  }
}

function mapTenantToBranding(tenant: any): WorkspaceBranding {
  return {
    companyName: tenant.name,
    logoUrl: tenant.logo_url ?? undefined,
    companyAddress: tenant.company_address ?? undefined,
    companyTelephone: tenant.company_telephone ?? undefined,
    companyFax: tenant.company_fax ?? undefined,
    primaryColor: tenant.primary_color ?? '#0F2040',
    accentColor: tenant.accent_color ?? '#C9A84C',
    tagline: tenant.tagline ?? 'Your Real Estate Command Center',
    websiteUrl: tenant.website_url ?? 'https://primeamericany.com',
    dashboardSettings: tenant.dashboard_settings ?? undefined,
    dateFormat: tenant.date_format ?? undefined,
    timeFormat: tenant.time_format ?? undefined,
    companyLicenseNumber: tenant.company_license_number ?? undefined,
    companyLicenseHolderName: tenant.company_license_holder_name ?? undefined,
    companyLicenseType: tenant.company_license_type ?? undefined,
    companyLicenseExpirationDate: tenant.company_license_expiration_date ?? null,
    companyLicenseSyncedAt: tenant.company_license_synced_at ?? null,
    companyAgentsData: tenant.company_agents_json ?? undefined,
    leadAppDomain: tenant.lead_app_domain ?? undefined,
    customWorkspaceDomain: tenant.custom_workspace_domain ?? undefined,
  }
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [permissions, setPermissions] = useState<Record<string, boolean>>({})
  const [impersonating, setImpersonating] = useState<{ impersonatedBy: string; logId: string } | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [branding, setBranding] = useState<WorkspaceBranding>(() => {
    try {
      const cached = localStorage.getItem('workspace_branding')
      if (cached) return { ...DEFAULT_BRANDING, ...JSON.parse(cached) }
    } catch {}
    return DEFAULT_BRANDING
  })
  // Assistant delegation state
  const [principal, setPrincipal] = useState<User | null>(null)
  const [assistantAssignmentId, setAssistantAssignmentId] = useState<string | null>(null)
  const [isActingAsAssistant, setIsActingAsAssistant] = useState(false)


  useEffect(() => {
    const faviconHref = branding.logoUrl || '/favicon.svg'
    const touchIconHref = branding.logoUrl || '/icons/icon-192.png'

    let faviconEl = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null
    if (!faviconEl) {
      faviconEl = document.createElement('link')
      faviconEl.rel = 'icon'
      document.head.appendChild(faviconEl)
    }
    faviconEl.href = faviconHref

    let appleTouchEl = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null
    if (!appleTouchEl) {
      appleTouchEl = document.createElement('link')
      appleTouchEl.rel = 'apple-touch-icon'
      document.head.appendChild(appleTouchEl)
    }
    appleTouchEl.href = touchIconHref
  }, [branding.logoUrl])

  // ── Permission check helper ──────────────────────────────────────────────
  const can = useCallback((module: string, action: string): boolean => {
    if (!user) return false
    if (user.role === 'admin') return true
    // Check wildcard
    if (permissions['*'] === true) return true
    // Explicit deny wins
    const key = `${module}:${action}`
    const val = permissions[key]
    return val === true
  }, [user, permissions])

  // ── Load session on mount ────────────────────────────────────────────────
  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch('/api/auth/me')
      const { user: u, permissions: p, impersonating: imp, tenant } = data.data
      const normalizedUser = normalizeUser(u)
      setUser(normalizedUser)
      setPermissions(p ?? {})
      setImpersonating(imp)
      if (tenant) {
        const brandObj = mapTenantToBranding(tenant)
        setBranding(brandObj)
        localStorage.setItem('workspace_branding', JSON.stringify(brandObj))
      }
      // If user is assistant, fetch principal info
      if (normalizedUser.role === 'assistant') {
        try {
          const principalData = await apiFetch('/api/auth/assistant-principal')
          if (principalData.success && principalData.data) {
            setPrincipal(normalizeUser(principalData.data.principal))
            setAssistantAssignmentId(principalData.data.assignmentId)
            setIsActingAsAssistant(true)
          } else {
            setPrincipal(null)
            setAssistantAssignmentId(null)
            setIsActingAsAssistant(false)
          }
        } catch {
          setPrincipal(null)
          setAssistantAssignmentId(null)
          setIsActingAsAssistant(false)
        }
      } else {
        setPrincipal(null)
        setAssistantAssignmentId(null)
        setIsActingAsAssistant(false)
      }
    } catch {
      setUser(null)
      setPermissions({})
      setImpersonating(null)
      setPrincipal(null)
      setAssistantAssignmentId(null)
      setIsActingAsAssistant(false)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => { refreshUser() }, [refreshUser])

  // ── Auth actions ─────────────────────────────────────────────────────────
  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true)
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      const normalizedUser = normalizeUser(data.data.user)
      setUser(normalizedUser)
      setPermissions(data.data.permissions ?? {})
      setImpersonating(null)
      // Apply tenant branding immediately on login — no refresh needed
      if (data.data.tenant) {
        const brandObj = mapTenantToBranding(data.data.tenant)
        setBranding(brandObj)
        localStorage.setItem('workspace_branding', JSON.stringify(brandObj))
      }
      // If assistant, fetch principal
      if (normalizedUser.role === 'assistant') {
        try {
          const principalData = await apiFetch('/api/auth/assistant-principal')
          if (principalData.success && principalData.data) {
            setPrincipal(normalizeUser(principalData.data.principal))
            setAssistantAssignmentId(principalData.data.assignmentId)
            setIsActingAsAssistant(true)
          }
        } catch {
          setIsActingAsAssistant(false)
        }
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  const signup = useCallback(async (signupData: SignupData): Promise<{ message: string }> => {
    setIsLoading(true)
    try {
      const data = await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(signupData),
      })
      return { message: data.message ?? 'Account created. Please verify your email.' }
    } finally {
      setIsLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    window.dispatchEvent(new Event('workspace-logout'))
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
    } catch (e) {
      console.warn('Logout API failed:', e)
    }
    setUser(null)
    setPermissions({})
    setImpersonating(null)
  }, [])

  const stopImpersonating = useCallback(async () => {
    await apiFetch('/api/hr/impersonate/stop', { method: 'POST' })
    await refreshUser()
  }, [refreshUser])

  const updateDateTimeFormats = useCallback(async (formats: Required<Pick<WorkspaceBranding, 'dateFormat' | 'timeFormat'>>) => {
    await apiFetch('/api/tenant/date-time-formats', {
      method: 'PUT',
      body: JSON.stringify(formats),
    })
    setBranding(previous => {
      const next = { ...previous, ...formats }
      try { localStorage.setItem('workspace_branding', JSON.stringify(next)) } catch { /* storage unavailable */ }
      return next
    })
  }, [])

  const updateBranding = useCallback(async (partial: Partial<WorkspaceBranding>) => {
    setBranding((prev) => {
      const nextObj = { ...prev, ...partial }
      localStorage.setItem('workspace_branding', JSON.stringify(nextObj))
      return nextObj
    })
    try {
      const data = await apiFetch('/api/tenant/branding', {
        method: 'PUT',
        body: JSON.stringify(partial),
      })
      if (data?.data?.tenant) {
        const next = mapTenantToBranding(data.data.tenant)
        setBranding(next)
        localStorage.setItem('workspace_branding', JSON.stringify(next))
      }
    } catch (e) {
      console.error('Failed to update branding settings:', e)
      throw e
    }
  }, [])

  const updateProfile = useCallback(async (

    partial: Partial<Pick<User, 'name' | 'title' | 'phone' | 'licenseNumber'>>

  ) => {

    await apiFetch('/api/auth/me', {

      method: 'PUT',

      body: JSON.stringify(partial),

    })


    setUser((current) => current ? { ...current, ...partial } : current)

  }, [])


  return (
    <AuthContext.Provider
      value={{
        user,
        branding,
        isAuthenticated: !!user,
        isLoading,
        permissions,
        impersonating,
        isActingAsAssistant,
        principal,
        assistantAssignmentId,
        can,
        login,
        signup,
        logout,
        stopImpersonating,
        updateBranding,
        updateDateTimeFormats,
        updateProfile,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export { useAuth } from '@/hooks/useAuth'
