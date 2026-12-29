import { describe, expect, it } from 'vitest'
import {
  DASHBOARD_KPI_CATALOG,
  DASHBOARD_WIDGET_CATALOG,
  defaultDashboardLayoutForRole,
  defaultPinnedAppsForRole,
  isKpiAllowedForUser,
  isWidgetAllowedForUser,
  normalizeDashboardLayout,
  normalizePinnedApps,
  reorderWidgets,
} from '../dashboard-preferences'

describe('dashboard-preferences domain', () => {
  it('seeds role-specific default layouts with valid widget and KPI IDs', () => {
    const validWidgetIds = new Set(DASHBOARD_WIDGET_CATALOG.map((w) => w.id))
    const validKpiIds = new Set(DASHBOARD_KPI_CATALOG.map((k) => k.id))

    for (const role of ['admin', 'broker', 'salesperson', 'assistant', undefined]) {
      const layout = defaultDashboardLayoutForRole(role)
      expect(layout.kpis.length).toBe(4)
      for (const kpi of layout.kpis) expect(validKpiIds.has(kpi)).toBe(true)

      expect(layout.widgets.length).toBe(DASHBOARD_WIDGET_CATALOG.length)
      for (const widget of layout.widgets) expect(validWidgetIds.has(widget.id)).toBe(true)
    }

    const adminLayout = defaultDashboardLayoutForRole('admin')
    const salespersonLayout = defaultDashboardLayoutForRole('salesperson')
    expect(adminLayout.kpis).toContain('active_users')
    expect(salespersonLayout.kpis).not.toContain('active_users')
    expect(defaultPinnedAppsForRole('broker')).toContain('hr-roster')
    expect(defaultPinnedAppsForRole('salesperson')).not.toContain('hr-roster')
  })

  it('normalizes corrupt, partial, and duplicate layout inputs safely', () => {
    const normalized = normalizeDashboardLayout(
      {
        kpis: ['active_deals', 'active_deals', 'invalid_kpi', 'closing_soon', 'active_listings', 'crm_contacts', 'network_contacts'],
        widgets: [
          { id: 'kpi_strip', visible: true, span: 'half' }, // allowHalf: false -> forced full
          { id: 'kpi_strip', visible: false, span: 'full' }, // duplicate -> ignored
          { id: 'unknown_widget', visible: true, span: 'half' }, // invalid -> ignored
          { id: 'upcoming_closings', visible: false, span: 'full' },
        ],
      },
      'salesperson',
    )

    expect(normalized.kpis).toEqual(['active_deals', 'closing_soon', 'active_listings', 'crm_contacts'])
    expect(normalized.widgets.length).toBe(DASHBOARD_WIDGET_CATALOG.length)
    expect(normalized.widgets[0]).toEqual({ id: 'kpi_strip', visible: true, span: 'full' })
    expect(normalized.widgets[1]).toEqual({ id: 'upcoming_closings', visible: false, span: 'full' })
  })

  it('falls back to role defaults for invalid layout or pinnedApps inputs', () => {
    expect(normalizeDashboardLayout(null, 'broker')).toEqual(defaultDashboardLayoutForRole('broker'))
    expect(normalizeDashboardLayout('bad', 'admin')).toEqual(defaultDashboardLayoutForRole('admin'))
    expect(normalizePinnedApps(null, 'salesperson')).toEqual(defaultPinnedAppsForRole('salesperson'))
  })

  it('deduplicates, trims, and caps pinnedApps at 24 while allowing empty array', () => {
    expect(normalizePinnedApps([], 'salesperson')).toEqual([])
    expect(normalizePinnedApps([' crm ', 'deals', 'crm', '', 42 as unknown as string], 'salesperson')).toEqual([
      'crm',
      'deals',
    ])
    const thirty = Array.from({ length: 30 }, (_, i) => `app-${i}`)
    expect(normalizePinnedApps(thirty, 'admin').length).toBe(24)
  })

  it('enforces module and role permissions for widgets and KPIs', () => {
    const denyAll = () => false
    const allowCrmOnly = (mod: string, action: string) => mod === 'crm' && action === 'read'

    const crmWidget = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === 'crm_followups')!
    const listingsWidget = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === 'active_listings')!
    const pinnedWidget = DASHBOARD_WIDGET_CATALOG.find((w) => w.id === 'pinned_apps')!
    const usersKpi = DASHBOARD_KPI_CATALOG.find((k) => k.id === 'active_users')!

    expect(isWidgetAllowedForUser(pinnedWidget, 'vendor', denyAll)).toBe(true)
    expect(isWidgetAllowedForUser(crmWidget, 'salesperson', allowCrmOnly)).toBe(true)
    expect(isWidgetAllowedForUser(listingsWidget, 'salesperson', allowCrmOnly)).toBe(false)
    expect(isWidgetAllowedForUser(listingsWidget, 'admin', denyAll)).toBe(true)

    expect(isKpiAllowedForUser(usersKpi, 'admin', denyAll)).toBe(true)
    expect(isKpiAllowedForUser(usersKpi, 'broker', denyAll)).toBe(true)
    expect(isKpiAllowedForUser(usersKpi, 'salesperson', () => true)).toBe(false)
  })

  it('reorders widgets cleanly and ignores out-of-bounds moves', () => {
    const base = defaultDashboardLayoutForRole('salesperson').widgets
    const firstId = base[0].id
    const secondId = base[1].id

    // Moving first item up is a no-op
    expect(reorderWidgets(base, firstId, 'up')).toEqual(base)

    // Moving second item up swaps positions 0 and 1
    const movedUp = reorderWidgets(base, secondId, 'up')
    expect(movedUp[0].id).toBe(secondId)
    expect(movedUp[1].id).toBe(firstId)

    // Moving back down restores order
    const movedBack = reorderWidgets(movedUp, secondId, 'down')
    expect(movedBack[0].id).toBe(firstId)
    expect(movedBack[1].id).toBe(secondId)
  })
})
