import { describe, it, expect } from 'vitest'
import {
  buildHrOnboardingProgress,
  buildRoleGettingStartedSteps,
  type UserOnboardingState,
} from '../../src/domain/onboarding'
import { handleUserOnboarding } from '../lib/user-onboarding'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'

describe('Role-aware onboarding domain & API', () => {
  it('generates distinct role-aware checklists and computes HR onboarding progress', () => {
    const baseSignals = {
      hasAvatar: false,
      hasPhone: true,
      hasContacts: false,
      hasBookmarks: true,
      hasProjects: false,
      hasAcceptedProjects: false,
      pendingInvitations: 2,
      pendingReviews: 3,
      hasNetwork: true,
      customizedDashboard: false,
      activeTeamCount: 4,
    }

    const agentSteps = buildRoleGettingStartedSteps({
      role: 'salesperson',
      dismissed: false,
      completedSteps: ['customize'],
      dismissedTips: [],
      signals: baseSignals,
      hrOnboarding: null,
    })
    expect(agentSteps.map((s) => s.id)).toEqual([
      'profile',
      'contacts',
      'bookmarks',
      'projects',
      'customize',
    ])
    expect(agentSteps.find((s) => s.id === 'profile')?.autoCompleted).toBe(true)
    expect(agentSteps.find((s) => s.id === 'bookmarks')?.completed).toBe(true)
    expect(agentSteps.find((s) => s.id === 'customize')?.completed).toBe(true)
    expect(agentSteps.find((s) => s.id === 'contacts')?.completed).toBe(false)

    const assistantSteps = buildRoleGettingStartedSteps({
      role: 'assistant',
      dismissed: false,
      completedSteps: [],
      dismissedTips: [],
      signals: baseSignals,
      hrOnboarding: null,
    })
    expect(assistantSteps.map((s) => s.id)).toEqual([
      'profile',
      'invitations',
      'my_tasks',
      'bookmarks',
    ])
    expect(assistantSteps[1].title).toContain('(2)')

    const brokerSteps = buildRoleGettingStartedSteps({
      role: 'broker',
      dismissed: false,
      completedSteps: [],
      dismissedTips: [],
      signals: baseSignals,
      hrOnboarding: null,
    })
    expect(brokerSteps.map((s) => s.id)).toEqual([
      'profile',
      'team',
      'reviews',
      'network',
      'customize',
    ])
    expect(brokerSteps.find((s) => s.id === 'team')?.autoCompleted).toBe(true)
    expect(brokerSteps.find((s) => s.id === 'reviews')?.title).toContain('(3)')

    const hr = buildHrOnboardingProgress({
      status: 'in_progress',
      started_at: '2026-10-01T12:00:00Z',
      steps_json: JSON.stringify({
        license: { completedAt: '2026-10-01T12:00:00Z', completedBy: 'broker-1', source: 'manual' },
        w9: { completedAt: '2026-10-02T12:00:00Z', completedBy: 'broker-1', source: 'manual' },
      }),
    })
    expect(hr).toMatchObject({
      status: 'in_progress',
      completedCount: 2,
      totalCount: 9,
      percentage: 22,
    })
    expect(hr?.remainingSteps).toHaveLength(7)
  })

  it('reads live workspace signals, HR onboarding progress, and persists updates without clobbering existing display_prefs', async () => {
    const { sqlite, db } = sqliteD1()
    try {
      sqlite.exec(`
        CREATE TABLE users(
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          role TEXT NOT NULL,
          name TEXT,
          avatar_url TEXT,
          phone TEXT,
          is_active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE user_settings(
          user_id TEXT PRIMARY KEY,
          display_prefs TEXT DEFAULT '{}',
          updated_at TEXT
        );
        CREATE TABLE hr_agent_workflows(
          tenant_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          workflow TEXT NOT NULL,
          status TEXT,
          started_at TEXT,
          steps_json TEXT
        );
        CREATE TABLE directory_cards(
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          created_by TEXT,
          assigned_to TEXT,
          archived INTEGER DEFAULT 0
        );
        CREATE TABLE workspace_bookmarks(
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          owner_user_id TEXT,
          scope TEXT NOT NULL
        );
        CREATE TABLE operations_projects(
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL,
          owner_user_id TEXT,
          status TEXT DEFAULT 'Active'
        );
        CREATE TABLE operations_project_members(
          tenant_id TEXT NOT NULL,
          project_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          state TEXT NOT NULL,
          expires_at TEXT
        );
        CREATE TABLE network_connections(
          id TEXT PRIMARY KEY,
          tenant_id TEXT NOT NULL
        );
      `)

      sqlite
        .prepare(
          "INSERT INTO users(id, tenant_id, role, name, phone, is_active) VALUES ('agent-1', 'tenant-a', 'salesperson', 'Alex Agent', '555-1234', 1)",
        )
        .run()
      sqlite
        .prepare(
          'INSERT INTO user_settings(user_id, display_prefs) VALUES (?, ?)',
        )
        .run(
          'agent-1',
          JSON.stringify({
            quickLinks: [{ id: 'ql-1', label: 'OneKey', url: 'https://onekeymls.com' }],
            pinnedApps: ['crm', 'deals'],
          }),
        )
      sqlite
        .prepare(
          "INSERT INTO hr_agent_workflows(tenant_id, user_id, workflow, status, started_at, steps_json) VALUES ('tenant-a', 'agent-1', 'onboarding', 'in_progress', '2026-10-01T00:00:00Z', ?)",
        )
        .run(JSON.stringify({ email: { completedAt: '2026-10-01T00:00:00Z' } }))
      sqlite
        .prepare(
          "INSERT INTO directory_cards(id, tenant_id, created_by, assigned_to, archived) VALUES ('card-1', 'tenant-a', 'agent-1', 'agent-1', 0)",
        )
        .run()

      const env = { DB: db } as any
      const session = { userId: 'agent-1', tenantId: 'tenant-a', role: 'salesperson' } as any

      const getRes = await handleUserOnboarding(
        new Request('https://workspace.primeamericany.com/api/user/onboarding'),
        env,
        session,
      )
      expect(getRes.status).toBe(200)
      const initial = ((await getRes.json()) as { data: UserOnboardingState }).data
      expect(initial.dismissed).toBe(false)
      expect(initial.signals).toMatchObject({
        hasPhone: true,
        hasContacts: true,
        hasBookmarks: false,
        customizedDashboard: true,
      })
      expect(initial.hrOnboarding).toMatchObject({
        status: 'in_progress',
        completedCount: 1,
        totalCount: 9,
      })

      // Update onboarding state: dismiss tip, complete step, dismiss card
      const putRes = await handleUserOnboarding(
        new Request('https://workspace.primeamericany.com/api/user/onboarding', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dismissed: true,
            completeStep: 'projects',
            dismissTip: 'projects_hub_v2',
          }),
        }),
        env,
        session,
      )
      expect(putRes.status).toBe(200)

      // Confirm existing display_prefs keys were preserved intact
      const storedRow = sqlite
        .prepare('SELECT display_prefs FROM user_settings WHERE user_id = ?')
        .get('agent-1') as { display_prefs: string }
      const parsedPrefs = JSON.parse(storedRow.display_prefs)
      expect(parsedPrefs.quickLinks).toHaveLength(1)
      expect(parsedPrefs.pinnedApps).toEqual(['crm', 'deals'])
      expect(parsedPrefs.onboarding).toEqual({
        dismissed: true,
        completedSteps: ['projects'],
        dismissedTips: ['projects_hub_v2'],
      })

      // Full resetOnboarding clears manual completedSteps + re-shows checklist; resetTips clears dismissedTips
      const fullResetRes = await handleUserOnboarding(
        new Request('https://workspace.primeamericany.com/api/user/onboarding', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resetOnboarding: true, resetTips: true }),
        }),
        env,
        session,
      )
      expect(fullResetRes.status).toBe(200)
      const fullResetBody = (await fullResetRes.json()) as {
        data: {
          dismissed: boolean
          completedSteps: string[]
          dismissedTips: string[]
        }
      }
      expect(fullResetBody.data).toEqual({
        dismissed: false,
        completedSteps: [],
        dismissedTips: [],
      })

      // Existing quickLinks & pinnedApps are still untouched
      const afterResetRow = sqlite
        .prepare('SELECT display_prefs FROM user_settings WHERE user_id = ?')
        .get('agent-1') as { display_prefs: string }
      const afterResetPrefs = JSON.parse(afterResetRow.display_prefs)
      expect(afterResetPrefs.quickLinks).toHaveLength(1)
      expect(afterResetPrefs.pinnedApps).toEqual(['crm', 'deals'])
    } finally {
      sqlite.close()
    }
  })
})
