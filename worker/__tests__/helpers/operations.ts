import { readFileSync } from 'node:fs'
import handler from '../../index'
import { signJWT } from '../../lib/crypto'
import { sqliteD1 } from '../../../workers/transactions/__tests__/helpers/sqlite'
export const TEST_JWT_SECRET = 'test-jwt-secret-min-32-bytes-long-for-hs256!!!'
export const BASE_URL = 'https://workspace.primeamericany.com'

export type SeedUser = { id: string; tenantId: string; role: string }

export async function createSessionCookie(
  userId: string,
  tenantId: string,
  role: string,
): Promise<string> {
  const jwt = await signJWT({ userId, tenantId, role }, TEST_JWT_SECRET)
  return `re_session=${encodeURIComponent(jwt)}`
}

export function makeCtx(): ExecutionContext {
  return {
    waitUntil: async () => {},
    passThroughOnException: () => {},
  } as unknown as ExecutionContext
}

export function setup(
  users: SeedUser[] = [{ id: 'admin-a', tenantId: 'tenant-a', role: 'admin' }],
  beforeAccessMigration?: (
    sqlite: ReturnType<typeof sqliteD1>['sqlite'],
  ) => void,
) {
  const { sqlite, db } = sqliteD1()

  sqlite.exec(`
    CREATE TABLE tenants(id TEXT PRIMARY KEY);
    CREATE TABLE users(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      role TEXT NOT NULL,
      name TEXT,
      email TEXT,
      avatar_url TEXT,
      professional_license_id TEXT,
      is_active INTEGER NOT NULL
    );
    CREATE TABLE transactions(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      is_active INTEGER NOT NULL,
      assigned_to TEXT,
      inventory_listing_id TEXT,
      is_locked INTEGER DEFAULT 0,parties_involved TEXT,
      name TEXT, status TEXT
    );
    CREATE TABLE transaction_team(id TEXT PRIMARY KEY,tenant_id TEXT,transaction_id TEXT,user_id TEXT,role TEXT);
    CREATE TABLE assistant_assignments(id TEXT,tenant_id TEXT,assistant_id TEXT,principal_id TEXT,status TEXT,expires_at TEXT,can_access_transactions INTEGER,can_access_contacts INTEGER);
    CREATE TABLE user_permissions(user_id TEXT,module TEXT,action TEXT,granted INTEGER);
    CREATE TABLE contacts(
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      is_active INTEGER NOT NULL,
      assigned_to TEXT,
      first_name TEXT, last_name TEXT, email TEXT, phone TEXT
    );
  `)

  const tenantIds = [...new Set(users.map((user) => user.tenantId))]
  for (const tenantId of tenantIds) {
    sqlite.prepare('INSERT INTO tenants(id) VALUES (?)').run(tenantId)
  }

  for (const user of users) {
    sqlite
      .prepare(
        'INSERT INTO users(id, tenant_id, role, is_active) VALUES (?, ?, ?, 1)',
      )
      .run(user.id, user.tenantId, user.role)
  }

  sqlite.exec(
    readFileSync('worker/db/migrations/042_operations_projects.sql', 'utf8'),
  )
  sqlite.exec(
    readFileSync('worker/db/migrations/061_operations_workflow.sql', 'utf8'),
  )

  sqlite.exec(
    readFileSync(
      'worker/db/migrations/063_operations_comment_authors.sql',
      'utf8',
    ),
  )

  beforeAccessMigration?.(sqlite)
  sqlite.exec(
    readFileSync(
      'worker/db/migrations/064_operations_project_access.sql',
      'utf8',
    ),
  )
  sqlite.exec(
    readFileSync(
      'worker/db/migrations/070_operations_live_connections.sql',
      'utf8',
    ),
  )
  sqlite.exec(
    readFileSync(
      'worker/db/migrations/089_operations_command_center.sql',
      'utf8',
    ),
  )
  const env = {
    DB: db,
    JWT_SECRET: TEST_JWT_SECRET,
  } as any

  const canonical = async (request: Request) => {
    const url = new URL(request.url),
      kind = url.pathname.startsWith('/api/contacts') ? 'contact' : 'deal'
    const actor = request.headers.get('X-User-Id') || '',
      tenant = request.headers.get('X-Tenant-Id') || '',
      role = request.headers.get('X-User-Role') || ''
    const effective =
      role === 'assistant'
        ? request.headers.get('X-Internal-Principal-Id') || ''
        : actor
    const manager = ['admin', 'broker'].includes(role),
      table = kind === 'contact' ? 'contacts' : 'transactions'
    const id = url.pathname.split('/')[3]
    const rows = sqlite
      .prepare(
        `SELECT * FROM ${table} WHERE tenant_id=? AND is_active=1 AND (?=1 OR assigned_to=?${kind === 'deal' && role !== 'assistant' ? ' OR EXISTS(SELECT 1 FROM transaction_team team WHERE team.transaction_id=transactions.id AND team.tenant_id=transactions.tenant_id AND team.user_id=?)' : ''})${id ? ' AND id=?' : ''}`,
      )
      .all(
        tenant,
        manager ? 1 : 0,
        effective,
        ...(kind === 'deal' && role !== 'assistant' ? [actor] : []),
        ...(id ? [decodeURIComponent(id)] : []),
      )
    if (id && !rows.length)
      return Response.json(
        { success: false, error: 'Not found' },
        { status: 404 },
      )
    return Response.json({
      success: true,
      data: id
        ? kind === 'contact'
          ? { contact: rows[0] }
          : { transaction: rows[0], parties: [] }
        : kind === 'contact'
          ? { contacts: rows }
          : rows,
    })
  }
  env.CRM = { fetch: canonical }
  env.TRANSACTIONS = { fetch: canonical }
  return { sqlite, env }
}

export async function request(
  env: any,
  cookie: string,
  path: string,
  body?: unknown,
) {
  return handler.fetch(
    new Request(`${BASE_URL}/api/operations${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
    makeCtx(),
  )
}
export async function update(
  env: any,
  cookie: string,
  id: string,
  body: unknown,
) {
  return handler.fetch(
    new Request(`${BASE_URL}/api/operations/projects/${id}`, {
      method: 'PUT',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env,
    makeCtx(),
  )
}
