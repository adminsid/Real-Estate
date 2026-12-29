/**
 * dashboard-preferences.test.ts
 * Tests GET and PUT /api/user/dashboard-preferences cross-device persistence
 * while preserving existing user_settings.display_prefs keys (e.g. quickLinks).
 */
import { describe, it, expect } from 'vitest'
import handler from '../index'
import { signJWT } from '../lib/crypto'

const TEST_JWT_SECRET = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'

async function createSessionCookie(userId: string, tenantId: string, role: string): Promise<string> {
  const jwt = await signJWT({ userId, tenantId, role }, TEST_JWT_SECRET)
  return `re_session=${encodeURIComponent(jwt)}`
}

function makeStatefulEnv(initialPrefs: Record<string, string> = {}) {
  const settingsStore = new Map<string, string>(Object.entries(initialPrefs))

  return {
    settingsStore,
    env: {
      __STATIC_CONTENT: {},
      DB: {
        prepare: (query: string) => ({
          bind: (...params: any[]) => ({
            first: async () => {
              if (query.includes('SELECT role FROM users WHERE id=? AND tenant_id=? AND is_active=1')) {
                return { role: 'salesperson' }
              }
              if (query.includes('SELECT display_prefs FROM user_settings WHERE user_id = ?')) {
                const raw = settingsStore.get(String(params[0]))
                return raw !== undefined ? { display_prefs: raw } : null
              }
              return null
            },
            all: async () => ({ results: [] }),
            run: async () => {
              if (query.includes('INSERT INTO user_settings')) {
                settingsStore.set(String(params[0]), String(params[1]))
              }
              return {}
            },
          }),
        }),
      } as unknown as any,
      EMAIL_TOKENS_KV: {
        get: async () => null,
        put: async () => {},
        delete: async () => {},
      } as unknown as any,
      EMAIL: { send: async () => {} },
      JWT_SECRET: TEST_JWT_SECRET,
      INTERNAL_API_SECRET: 'test-internal-secret',
      APP_NAME: 'Test',
      APP_ENV: 'test',
      APP_BASE_URL: 'https://workspace.primeamericany.com',
      FROM_EMAIL: 'test@example.com',
      CRM: {} as any,
      TRANSACTIONS: {} as any,
      ASSETS_BUCKET: {} as any,
      ANALYTICS: {} as any,
    },
  }
}

function makeCtx(): ExecutionContext {
  return {
    waitUntil: async () => {},
    passThroughOnException: () => {},
  } as unknown as ExecutionContext
}

describe('/api/user/dashboard-preferences', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const { env } = makeStatefulEnv()
    const res = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/user/dashboard-preferences'),
      env,
      makeCtx(),
    )
    expect(res.status).toBe(401)
  })

  it('persists dashboardLayout and pinnedApps while preserving existing quickLinks', async () => {
    const { env, settingsStore } = makeStatefulEnv({
      u1: JSON.stringify({
        quickLinks: [{ id: 'ql1', label: 'MLS', url: 'https://mls.example.com', icon: 'Globe' }],
      }),
    })
    const cookie = await createSessionCookie('u1', 't1', 'salesperson')

    const putRes = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/user/dashboard-preferences', {
        method: 'PUT',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dashboardLayout: {
            kpis: ['active_deals', 'closing_soon'],
            widgets: [{ id: 'kpi_strip', visible: true, span: 'full' }],
          },
          pinnedApps: [' crm ', 'deals', 'crm', ''],
        }),
      }),
      env,
      makeCtx(),
    )

    expect(putRes.status).toBe(200)
    const putBody = await putRes.json()
    expect(putBody.success).toBe(true)
    expect(putBody.data.pinnedApps).toEqual(['crm', 'deals'])
    expect(putBody.data.dashboardLayout.kpis).toEqual(['active_deals', 'closing_soon'])

    // Existing quickLinks key must still be intact in user_settings.display_prefs
    const stored = JSON.parse(settingsStore.get('u1') || '{}')
    expect(stored.quickLinks).toHaveLength(1)
    expect(stored.quickLinks[0].id).toBe('ql1')

    // Subsequent GET returns persisted state (simulating another device)
    const getRes = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/user/dashboard-preferences', {
        headers: { Cookie: cookie },
      }),
      env,
      makeCtx(),
    )
    expect(getRes.status).toBe(200)
    const getBody = await getRes.json()
    expect(getBody.data.pinnedApps).toEqual(['crm', 'deals'])
    expect(getBody.data.dashboardLayout.kpis).toEqual(['active_deals', 'closing_soon'])
  })

  it('clears dashboardLayout when reset with null without wiping pinnedApps', async () => {
    const { env } = makeStatefulEnv({
      u1: JSON.stringify({
        dashboardLayout: { kpis: ['active_deals'], widgets: [] },
        pinnedApps: ['crm', 'mls'],
      }),
    })
    const cookie = await createSessionCookie('u1', 't1', 'salesperson')

    const putRes = await handler.fetch(
      new Request('https://workspace.primeamericany.com/api/user/dashboard-preferences', {
        method: 'PUT',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dashboardLayout: null }),
      }),
      env,
      makeCtx(),
    )

    expect(putRes.status).toBe(200)
    const body = await putRes.json()
    expect(body.data.dashboardLayout).toBeNull()
    expect(body.data.pinnedApps).toEqual(['crm', 'mls'])
  })
})
