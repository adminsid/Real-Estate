import { describe, it, expect } from 'vitest'
import {
  APP_GUIDE_MAP,
  CATEGORY_WORKFLOWS,
  findGuideForPath,
} from '@/domain/app-guides'
import {
  APP_MODULES,
  WORKSPACE_CATEGORIES,
} from '@/utils/constants/navigation'

describe('Workspace App Guides & Category Workflows contract', () => {
  it('provides a complete plain-English guide for every app in APP_MODULES', () => {
    for (const mod of APP_MODULES) {
      const guide = APP_GUIDE_MAP[mod.id]
      expect(guide, `Missing guide for app "${mod.id}" (${mod.name})`).toBeTruthy()
      expect(guide.summary.trim().length).toBeGreaterThan(10)
      expect(guide.steps.length).toBeGreaterThanOrEqual(2)
      expect(guide.tips.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('defines a category workflow strip for every canonical workspace category', () => {
    for (const cat of WORKSPACE_CATEGORIES) {
      const wf = CATEGORY_WORKFLOWS[cat.id]
      expect(wf, `Missing workflow for category "${cat.id}"`).toBeTruthy()
      expect(wf.steps.length).toBeGreaterThanOrEqual(3)
      for (const step of wf.steps) {
        expect(
          APP_GUIDE_MAP[step.appId],
          `Workflow step "${step.appId}" must exist in APP_GUIDE_MAP`,
        ).toBeTruthy()
      }
    }
  })

  it('resolves contextual guides accurately from active routes', () => {
    expect(findGuideForPath('/').appId).toBe('dashboard')
    expect(findGuideForPath('/operations').appId).toBe('operations-projects')
    expect(findGuideForPath('/operations/projects/abc-123').appId).toBe(
      'operations-projects',
    )
    expect(findGuideForPath('/transactions/cma').appId).toBe('cma')
    expect(findGuideForPath('/transactions/pipeline').appId).toBe('deals')
    expect(findGuideForPath('/contacts').appId).toBe('contacts-directory')
    expect(findGuideForPath('/marketing/crm').appId).toBe('crm')
    expect(findGuideForPath('/resources/bookmarks').appId).toBe('bookmarks')
    expect(findGuideForPath('/settings').appId).toBe('settings')
    expect(findGuideForPath('/workspace/operations').appId).toBe('cma')
  })
})
