import { useMemo } from 'react'
import { useAuth } from '@/context/AuthContext'
import {
  APP_MODULES,
  deduplicateAppModules,
  isSubitemVisible,
  resolveNavOverrides,
} from '@/utils/constants'
import type { AppModule } from '@/types'

interface RawCustomModule {
  id: string
  name: string
  description: string
  icon: string
  path: string
  externalUrl?: string
  status?: AppModule['status']
  category: string
  color?: string
  adminOnly?: boolean
  visibility?: 'all' | 'admin' | 'broker' | 'admin_broker'
}

function matchesOverrideRole(roleVisibility: string, userRole: string): boolean {
  if (userRole === 'admin' || roleVisibility === 'all') return true
  if (roleVisibility === 'admin_broker') return userRole === 'broker'
  return roleVisibility === userRole
}

export function useAllowedApps(): AppModule[] {
  const { user, branding, can } = useAuth()

  return useMemo(() => {
    if (!user) return []

    let customModules: RawCustomModule[] = []
    try {
      const parsed = JSON.parse(branding.dashboardSettings || '{}')
      if (Array.isArray(parsed.customModules)) {
        customModules = parsed.customModules
      }
    } catch {
      customModules = []
    }

    const overrides = resolveNavOverrides(branding.dashboardSettings)
    const overrideById = new Map(overrides.map((o) => [o.id, o]))

    // Apply admin label/active/order overrides to canonical APP_MODULES
    const builtIn: AppModule[] = APP_MODULES.map((m) => {
      const ov = overrideById.get(m.id)
      if (!ov) return m
      return {
        ...m,
        name: ov.label || m.name,
        path: ov.path || m.path,
        externalUrl: ov.externalUrl !== undefined ? ov.externalUrl : m.externalUrl,
      }
    }).filter((m) => {
      const ov = overrideById.get(m.id)
      if (ov) {
        if (!ov.active) return false
        if (!matchesOverrideRole(ov.roleVisibility, user.role)) return false
      }
      return isSubitemVisible(m.id, m.category, user, can)
    })

    // Include custom items added via Settings → Navigation Management
    const builtInIds = new Set(APP_MODULES.map((m) => m.id))
    const customFromOverrides: AppModule[] = overrides
      .filter(
        (ov) =>
          ov.active &&
          !builtInIds.has(ov.id) &&
          !['core', 'settings'].includes(ov.parentSection) &&
          matchesOverrideRole(ov.roleVisibility, user.role),
      )
      .map((ov) => ({
        id: ov.id,
        name: ov.label,
        description: 'Workspace tool',
        icon: ov.icon || 'Link',
        path: ov.path,
        externalUrl: ov.externalUrl,
        status: 'active' as const,
        category: (ov.parentSection === 'custom' ? 'operations' : ov.parentSection) as AppModule['category'],
        color: '#0F2040',
      }))

    const visibleCustom: AppModule[] = customModules
      .filter((m) => {
        const visibility = m.visibility || (m.adminOnly ? 'admin' : 'all')
        if (visibility === 'all') return true
        if (visibility === 'admin') return user.role === 'admin'
        if (visibility === 'broker') return user.role === 'broker'
        if (visibility === 'admin_broker') return user.role === 'admin' || user.role === 'broker'
        return true
      })
      .map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description || 'Workspace tool',
        icon: m.icon || 'AppWindow',
        path: m.path || '/',
        externalUrl: m.externalUrl,
        status: m.status || 'active',
        category: (m.category || 'operations') as AppModule['category'],
        color: m.color || '#0F2040',
      }))

    const combined = deduplicateAppModules([...builtIn, ...customFromOverrides, ...visibleCustom])
    return combined.sort((a, b) => {
      const oa = overrideById.get(a.id)?.sortOrder ?? 50
      const ob = overrideById.get(b.id)?.sortOrder ?? 50
      return oa - ob
    })
  }, [user, branding.dashboardSettings, can])
}
