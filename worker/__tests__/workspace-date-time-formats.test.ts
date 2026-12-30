import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { sqliteD1 } from '../../workers/transactions/__tests__/helpers/sqlite'
import handler from '../index'
import { signJWT } from '../lib/crypto'

it('saves formats for the signed-in workspace and exposes only the display preferences to connected apps', async () => {
  const { db, sqlite } = sqliteD1()
  try {
    sqlite.exec(`
      CREATE TABLE tenants(id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE users(id TEXT PRIMARY KEY, tenant_id TEXT, role TEXT, is_active INTEGER);
      INSERT INTO tenants VALUES ('workspace-a', 'Workspace A'), ('workspace-b', 'Workspace B');
      INSERT INTO users VALUES ('broker-a', 'workspace-a', 'broker', 1), ('agent-a', 'workspace-a', 'salesperson', 1);
    `)
    sqlite.exec(readFileSync('worker/db/migrations/071_workspace_date_time_formats.sql', 'utf8'))
    const secret = 'workspace-date-time-tests-at-least-32-characters'
    const env = { DB: db, JWT_SECRET: secret } as Parameters<typeof handler.fetch>[1]
    const context = { waitUntil() {} } as ExecutionContext
    const origin = 'https://workspace.primeamericany.com'

    async function save(userId: string, role: string, dateFormat: string, timeFormat: string) {
      const token = await signJWT({ userId, role, tenantId: 'workspace-a' }, secret)
      return handler.fetch(new Request(origin + '/api/tenant/date-time-formats', {
        method: 'PUT',
        headers: { Cookie: 're_session=' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateFormat, timeFormat, tenantId: 'workspace-b' }),
      }), env, context)
    }

    const getFormats = (tenantId: string) => handler.fetch(
      new Request(origin + '/api/public/workspace-date-time/' + tenantId), env, context,
    ).then(response => response.json())

    expect((await save('agent-a', 'salesperson', 'MM-DD-YYYY', '24-hour')).status).toBe(403)
    expect((await save('broker-a', 'broker', 'unsupported', '24-hour')).status).toBe(400)
    expect((await save('broker-a', 'broker', 'MM-DD-YYYY', '24-hour')).status).toBe(200)
    expect(await getFormats('workspace-a')).toEqual({
      success: true, data: { dateFormat: 'MM-DD-YYYY', timeFormat: '24-hour' },
    })
    expect(await getFormats('workspace-b')).toEqual({
      success: true, data: { dateFormat: 'MM/DD/YYYY', timeFormat: '12-hour' },
    })
  } finally {
    sqlite.close()
  }
})
