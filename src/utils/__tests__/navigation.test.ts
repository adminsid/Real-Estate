import { describe, it, expect } from 'vitest'
import {
  APP_MODULES,
  DEFAULT_NAV_ITEMS,
  NAV_CATEGORIES,
  WORKSPACE_CATEGORIES,
  isCategoryVisible,
  isSubitemVisible,
  resolveNavOverrides,
} from '../constants/navigation'

describe('Navigation Constants & Roles Test Suite', () => {
  describe('APP_MODULES integrity', () => {
    it('has unique IDs for every module', () => {
      const ids = APP_MODULES.map((m) => m.id)
      const uniqueIds = new Set(ids)
      expect(ids.length).toBe(uniqueIds.size)
    })

    it('has valid categories for all modules', () => {
      const allowedCategories = ['clients', 'transactions', 'inventory', 'marketing', 'learning', 'hr', 'operations']
      for (const mod of APP_MODULES) {
        expect(allowedCategories).toContain(mod.category)
        expect(mod.name).toBeTruthy()
        expect(mod.path).toBeTruthy()
      }
    })

    it('contains brand-marketing-hub with correct external url', () => {
      const brandHub = APP_MODULES.find((m) => m.id === 'brand-marketing-hub')
      expect(brandHub).toBeDefined()
      expect(brandHub?.externalUrl).toBe('/api/sso/redirect?app=brand-hub&return_to=%2Fdashboard')
    })
  })

  describe('NAV_CATEGORIES integrity', () => {
    it('has unique category IDs', () => {
      const catIds = NAV_CATEGORIES.map((c) => c.id)
      expect(new Set(catIds).size).toBe(catIds.length)
    })

    it('every category has a label, icon, and path', () => {
      for (const cat of NAV_CATEGORIES) {
        expect(cat.id).toBeTruthy()
        expect(cat.label).toBeTruthy()
        expect(cat.icon).toBeTruthy()
        expect(cat.path).toBeTruthy()
      }
    })
  })

  describe('Role Visibility: isCategoryVisible & isSubitemVisible', () => {
    const mockCanAllowAll = () => true
    const mockCanDenyAll = () => false

    it('returns false when user is null', () => {
      expect(isCategoryVisible(NAV_CATEGORIES[0], null, mockCanAllowAll)).toBe(false)
      expect(isSubitemVisible('deals', 'transactions', null, mockCanAllowAll)).toBe(false)
    })

    it('admin user can view all categories and subitems unconditionally', () => {
      const adminUser = { id: 'u1', name: 'Admin', role: 'admin' }
      for (const cat of NAV_CATEGORIES) {
        expect(isCategoryVisible(cat, adminUser, mockCanDenyAll)).toBe(true)
        for (const child of cat.children || []) {
          expect(isSubitemVisible(child.id, cat.id, adminUser, mockCanDenyAll)).toBe(true)
        }
      }
    })

    it('shows operations for authenticated users without a custom permission', () => {
      const user = { id: 'u3', name: 'Operator', role: 'salesperson' }
      const operationsCat = NAV_CATEGORIES.find((c) => c.id === 'operations')
      expect(operationsCat).toBeDefined()
      expect(isCategoryVisible(operationsCat!, user, () => false)).toBe(true)
      expect(isSubitemVisible('operations-projects', 'operations', user, () => false)).toBe(true)
    })

    it('preserves transaction access checks after moving Deals and CMA under Operations', () => {
      const salesperson = { id: 'salesperson', role: 'salesperson' }
      expect(isSubitemVisible('operations-projects', 'operations', salesperson, () => false)).toBe(true)
      for (const childId of ['deals', 'cma']) {
        expect(isSubitemVisible(childId, 'operations', salesperson, () => false)).toBe(false)
        expect(isSubitemVisible(childId, 'operations', salesperson, (module, action) => module === 'transactions' && action === 'read')).toBe(true)
      }
    })

    it('keeps assigned assistants able to find transaction tools with invitation-scoped Projects navigation', () => {
      const assistant = { id: 'assistant', role: 'assistant' }
      const canReadTransactions = (module: string, action: string) => module === 'transactions' && action === 'read'
      const operations = NAV_CATEGORIES.find(cat => cat.id === 'operations')!
      expect(isCategoryVisible(operations, assistant, canReadTransactions)).toBe(true)
      expect(isSubitemVisible('operations-projects', 'operations', assistant, canReadTransactions)).toBe(true)
      expect(isSubitemVisible('deals', 'operations', assistant, canReadTransactions)).toBe(true)
      expect(isCategoryVisible(operations, assistant, () => false)).toBe(true)
    })

    it('hides satellite admin apps from salesperson role while allowing native Knowledge Base for internal staff', () => {
      const agentUser = { id: 'u2', name: 'Agent', role: 'salesperson' }
      const assistantUser = { id: 'u4', name: 'Assistant', role: 'assistant' }
      const vendorUser = { id: 'u5', name: 'Vendor', role: 'vendor' }
      expect(isSubitemVisible('inventory-admin', 'inventory', agentUser, mockCanAllowAll)).toBe(false)
      expect(isSubitemVisible('openhouse-admin', 'marketing', agentUser, mockCanAllowAll)).toBe(false)
      expect(isSubitemVisible('prime-america-kb', 'learning', agentUser, mockCanAllowAll)).toBe(true)
      expect(isSubitemVisible('prime-america-kb', 'learning', assistantUser, mockCanAllowAll)).toBe(true)
      expect(isSubitemVisible('prime-america-kb', 'learning', vendorUser, mockCanAllowAll)).toBe(false)

      const hrCat = NAV_CATEGORIES.find((c) => c.id === 'hr')!
      expect(isCategoryVisible(hrCat, agentUser, mockCanDenyAll)).toBe(false)
    })

    it('evaluates permissions for standard agent / salesperson', () => {
      const agentUser = { id: 'u2', name: 'Agent', role: 'salesperson' }

      // When can('transactions', 'read') is true
      const canCustom = (mod: string, action: string) => {
        if (mod === 'transactions' && action === 'read') return true
        if (mod === 'crm' && action === 'read') return false
        if (mod === 'marketing' && action === 'read') return true
        return false
      }

      const opsCat = NAV_CATEGORIES.find((c) => c.id === 'operations')!
      expect(isCategoryVisible(opsCat, agentUser, canCustom)).toBe(true)
      expect(isSubitemVisible('deals', 'operations', agentUser, canCustom)).toBe(true)

      const resourcesCat = NAV_CATEGORIES.find((c) => c.id === 'learning')!
      expect(isCategoryVisible(resourcesCat, agentUser, canCustom)).toBe(true)
      expect(isSubitemVisible('bookmarks', 'learning', agentUser, canCustom)).toBe(true)

      // CRM subitem should be hidden if crm:read is denied
      expect(isSubitemVisible('crm', 'clients', agentUser, canCustom)).toBe(false)

      // Open house subitem is visible when marketing:read is allowed
      expect(isSubitemVisible('openhouse-list', 'marketing', agentUser, canCustom)).toBe(true)

      // Key Center is visible to all authenticated users
      const keyCenter = APP_MODULES.find((m) => m.id === 'key-center')
      expect(keyCenter).toBeDefined()
      expect(keyCenter?.externalUrl).toBe('https://keys.primeamericany.com/')
      expect(isSubitemVisible('key-center', 'inventory', agentUser, () => false)).toBe(true)

      // Academy points to NYCEAcademy.com
      const academy = APP_MODULES.find((m) => m.id === 'academy')
      expect(academy).toBeDefined()
      expect(academy?.name).toBe('NYCE Academy')
      expect(academy?.externalUrl).toBe('https://nyceacademy.com/')
    })

    it('keeps WORKSPACE_CATEGORIES, APP_MODULES, NAV_CATEGORIES, and DEFAULT_NAV_ITEMS strictly consistent', () => {
      const catIds = new Set(WORKSPACE_CATEGORIES.map((c) => c.id))
      expect(NAV_CATEGORIES.map((c) => c.id)).toEqual(WORKSPACE_CATEGORIES.map((c) => c.id))
      for (const cat of NAV_CATEGORIES) {
        expect(cat.path).toBe(`/workspace/${cat.id}`)
      }
      const navIds = new Set(DEFAULT_NAV_ITEMS.map((n) => n.id))
      for (const mod of APP_MODULES) {
        expect(catIds.has(mod.category as any)).toBe(true)
        expect(navIds.has(mod.id)).toBe(true)
        const cat = NAV_CATEGORIES.find((c) => c.id === mod.category)!
        expect(cat.children?.some((ch) => ch.id === mod.id)).toBe(true)
      }

      // Merging older saved navOverrides preserves custom labels while exposing newly added Key Center & Campaigns,
      // upgrading legacy CE Shop Academy overrides to NYCEAcademy.com, and migrating legacy external KB overrides to native /resources/kb
      const merged = resolveNavOverrides(
        JSON.stringify({
          navOverrides: [
            { id: 'mls', label: 'My Listings', path: '/inventory/mls', icon: 'Map', parentSection: 'inventory', sortOrder: 20, active: true, roleVisibility: 'all' },
            { id: 'academy', label: 'Academy', path: '/learning/academy', externalUrl: 'https://primeamerica.theceshop.com/real-estate/', icon: 'GraduationCap', parentSection: 'learning', sortOrder: 30, active: true, roleVisibility: 'all' },
            { id: 'prime-america-kb', label: 'Prime America KB', path: '/learning/kb', externalUrl: 'https://prime-america-kb.lama-4db.workers.dev/hub/', icon: 'BookOpen', parentSection: 'learning', sortOrder: 31, active: true, roleVisibility: 'admin_broker' },
          ],
        }),
      )
      expect(merged.find((i) => i.id === 'mls')?.label).toBe('My Listings')
      expect(merged.find((i) => i.id === 'academy')?.label).toBe('NYCE Academy')
      expect(merged.find((i) => i.id === 'academy')?.externalUrl).toBe('https://nyceacademy.com/')
      expect(merged.find((i) => i.id === 'prime-america-kb')?.path).toBe('/resources/kb')
      expect(merged.find((i) => i.id === 'prime-america-kb')?.externalUrl).toBeUndefined()
      expect(merged.find((i) => i.id === 'prime-america-kb')?.roleVisibility).toBe('all')
      expect(merged.some((i) => i.id === 'key-center')).toBe(true)
      expect(merged.some((i) => i.id === 'campaigns')).toBe(true)
    })
  })
})
