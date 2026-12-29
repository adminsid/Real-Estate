import { describe, it, expect } from 'vitest'
import {
  DASHBOARD_PRESETS,
  DASHBOARD_WIDGET_CATALOG,
  defaultDashboardLayoutForRole,
  moveWidgetToTarget,
  normalizeDashboardLayout,
} from '@/domain/dashboard-preferences'
import {
  getWorkflowsForRole,
  REAL_ESTATE_WORKFLOWS,
} from '@/domain/real-estate-workflows'

describe('Real estate guided workflows & dashboard presets', () => {
  it('filters role-specific real estate workflows cleanly', () => {
    const agentWfs = getWorkflowsForRole('salesperson')
    const brokerWfs = getWorkflowsForRole('broker')

    expect(agentWfs.some((w) => w.id === 'launch-listing')).toBe(true)
    expect(agentWfs.some((w) => w.id === 'onboard-agent')).toBe(false)
    expect(brokerWfs.some((w) => w.id === 'onboard-agent')).toBe(true)
    expect(brokerWfs.length).toBe(REAL_ESTATE_WORKFLOWS.length)
  })

  it('builds valid normalized layouts for every 1-click dashboard preset', () => {
    const validIds = new Set(DASHBOARD_WIDGET_CATALOG.map((w) => w.id))
    for (const preset of DASHBOARD_PRESETS) {
      const built = preset.build()
      expect(built.kpis.length).toBeGreaterThanOrEqual(1)
      expect(built.kpis.length).toBeLessThanOrEqual(4)
      expect(built.widgets.length).toBe(DASHBOARD_WIDGET_CATALOG.length)
      expect(built.widgets.every((w) => validIds.has(w.id))).toBe(true)

      const normalized = normalizeDashboardLayout(built, 'broker')
      expect(normalized.kpis).toEqual(built.kpis)
      expect(normalized.widgets.map((w) => w.id)).toEqual(
        built.widgets.map((w) => w.id),
      )
    }
  })

  it('reorders widgets cleanly via drag-and-drop moveWidgetToTarget', () => {
    const defaults = defaultDashboardLayoutForRole('salesperson')
    const firstId = defaults.widgets[0].id
    const thirdId = defaults.widgets[2].id
    const moved = moveWidgetToTarget(defaults.widgets, firstId, thirdId)

    expect(moved).toHaveLength(defaults.widgets.length)
    expect(moved[2].id).toBe(firstId)
    expect(moveWidgetToTarget(defaults.widgets, firstId, firstId)).toBe(
      defaults.widgets,
    )
  })
})
