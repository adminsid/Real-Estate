import { describe, it, expect } from 'vitest'
import worker from '../index'
import { dealAccess } from '../deal-team'
import { sqliteD1 } from './helpers/sqlite'
function fixture() {
  const f = sqliteD1()
  f.sqlite
    .exec(`CREATE TABLE users(id TEXT PRIMARY KEY,tenant_id TEXT,name TEXT,email TEXT,license_number TEXT,role TEXT,is_active INTEGER);
 CREATE TABLE transactions(id TEXT PRIMARY KEY,tenant_id TEXT,assigned_to TEXT,is_active INTEGER,is_locked INTEGER,name TEXT DEFAULT 'Example Property',parties_involved TEXT,inventory_listing_id TEXT,commission_rate REAL,financial_price_label TEXT);
 CREATE TABLE transaction_team(id TEXT PRIMARY KEY,transaction_id TEXT,tenant_id TEXT,user_id TEXT,role TEXT);
 INSERT INTO users VALUES('owner','tenant','Owner','owner@example.test',NULL,'salesperson',1),('member','tenant','Member','member@example.test',NULL,'salesperson',1),('other','tenant','Other','other@example.test',NULL,'salesperson',1),('disabled','tenant','Disabled',NULL,NULL,'salesperson',0),('foreign','other','Foreign',NULL,NULL,'salesperson',1);
 INSERT INTO transactions(id,tenant_id,assigned_to,is_active,is_locked) VALUES('deal','tenant','owner',1,0);`)
  return f
}
async function call(
  db: D1Database,
  path: string,
  method = 'GET',
  body?: object,
  user = 'owner',
  role = 'salesperson'
) {
  return worker.fetch(
    new Request('https://test/api/transactions/deal' + path, {
      method,
      headers: {
        'X-User-Id': user,
        'X-Tenant-Id': 'tenant',
        'X-User-Role': role,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    { DB: db } as Parameters<typeof worker.fetch>[1]
  )
}
describe('deal sharing', () => {
  it('loads eligible members for the deal owner instead of relying on the unrelated directory', async () => {
    const f = fixture()
    try {
      const res = await call(f.db, '/team-candidates')
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.data.map((u: { id: string }) => u.id)).toEqual(['member', 'other'])
    } finally {
      f.sqlite.close()
    }
  })
  it('prevents an unrelated member from expanding deal access', async () => {
    const f = fixture()
    try {
      expect((await call(f.db, '/team', 'POST', { user_id: 'member' }, 'other')).status).toBe(404)
      expect(f.sqlite.prepare('SELECT COUNT(*) n FROM transaction_team').get()?.n).toBe(0)
    } finally {
      f.sqlite.close()
    }
  })
})

describe('collaboration permissions and print exports', () => {
  it('grants access when shared and revokes it when removed, without allowing resharing by collaborators', async () => {
    const f = fixture()
    try {
      expect((await call(f.db, '/team', 'POST', { user_id: 'member' })).status).toBe(200)
      expect((await call(f.db, '/export-pdf', 'GET', undefined, 'member')).status).toBe(200)
      expect((await call(f.db, '/team', 'POST', { user_id: 'other' }, 'member')).status).toBe(403)
      expect((await call(f.db, '/team/member', 'DELETE')).status).toBe(200)
      expect((await call(f.db, '/export-pdf', 'GET', undefined, 'member')).status).toBe(404)
    } finally {
      f.sqlite.close()
    }
  })
  it('rejects inactive, foreign, duplicate, owner, and over-limit assignments', async () => {
    const f = fixture()
    try {
      for (const user_id of ['disabled', 'foreign', 'owner'])
        expect((await call(f.db, '/team', 'POST', { user_id })).status).toBe(400)
      for (let i = 0; i < 4; i++) {
        f.sqlite
          .prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)')
          .run('extra' + i, 'tenant', 'Extra ' + i, null, null, 'salesperson', 1)
        expect((await call(f.db, '/team', 'POST', { user_id: 'extra' + i })).status).toBe(200)
      }
      expect((await call(f.db, '/team', 'POST', { user_id: 'extra0' })).status).toBe(409)
      expect((await call(f.db, '/team', 'POST', { user_id: 'member' })).status).toBe(409)
      expect(f.sqlite.prepare('SELECT COUNT(*) n FROM transaction_team').get()?.n).toBe(4)
      f.sqlite.exec('UPDATE transactions SET is_locked=1')
      expect((await call(f.db, '/team/extra0', 'DELETE')).status).toBe(403)
      expect((await call(f.db, '/team/extra0', 'DELETE', undefined, 'boss', 'broker')).status).toBe(
        200
      )
    } finally {
      f.sqlite.close()
    }
  })
  it('rechecks the limit atomically if another assignment arrives during the request', async () => {
    const f = fixture()
    try {
      for (let i = 0; i < 3; i++)
        f.sqlite
          .prepare("INSERT INTO transaction_team VALUES(?,'deal','tenant',?,'co-agent')")
          .run('seed' + i, 'seed-user' + i)
      const prepare = f.db.prepare.bind(f.db)
      f.db.prepare = (sql: string) => {
        if (sql.startsWith('INSERT INTO transaction_team'))
          f.sqlite.exec(
            "INSERT INTO transaction_team VALUES('race','deal','tenant','race-user','co-agent')"
          )
        return prepare(sql)
      }
      expect((await call(f.db, '/team', 'POST', { user_id: 'member' })).status).toBe(409)
      expect(f.sqlite.prepare('SELECT COUNT(*) n FROM transaction_team').get()?.n).toBe(4)
    } finally {
      f.sqlite.close()
    }
  })
  it('keeps assistants within principal-owned deals and prevents them from changing sharing', async () => {
    const f = fixture()
    try {
      const actor = {
        tenantId: 'tenant',
        userId: 'assistant',
        effectiveUserId: 'owner',
        role: 'assistant',
        isAssistant: true,
      }
      expect((await dealAccess(f.db, actor, 'deal'))?.canManageTeam).toBe(false)
      expect(await dealAccess(f.db, { ...actor, effectiveUserId: 'other' }, 'deal')).toBeNull()
    } finally {
      f.sqlite.close()
    }
  })
  it('defaults exports to client names only and supports explicit per-side contact inclusion', async () => {
    const f = fixture()
    try {
      f.sqlite
        .prepare('UPDATE transactions SET parties_involved=?')
        .run(
          JSON.stringify({
            buyerName: 'Buyer Person',
            buyerEmail: 'buyer-secret@example.test',
            buyerPhone: '9170001111',
            buyerAddress: 'Private Buyer Street',
            sellerName: 'Seller Person',
            sellerEmail: 'seller-secret@example.test',
            sellerPhone: '9170002222',
            notes: '<script>alert(1)</script>',
          })
        )
      const html = await (await call(f.db, '/export-pdf')).text()
      expect(html).toContain('Buyer Person')
      expect(html).toContain('Seller Person')
      expect(html).not.toContain('buyer-secret')
      expect(html).not.toContain('seller-secret')
      expect(html).not.toContain('917000')
      expect(html).not.toContain('Private Buyer Street')
      expect(html).not.toContain('<script>alert(1)</script>')
      const included = await (await call(f.db, '/export-pdf?include_buyer_contacts=1')).text()
      expect(included).toContain('buyer-secret@example.test')
      expect(included).toContain('9170001111')
      expect(included).not.toContain('seller-secret')
      expect(
        f.sqlite.prepare('SELECT parties_involved FROM transactions').get()?.parties_involved
      ).toContain('buyer-secret@example.test')
    } finally {
      f.sqlite.close()
    }
  })
})

it('preserves independent listing ownership without granting team-management rights', async () => {
  const f = fixture()
  try {
    f.sqlite.prepare("UPDATE transactions SET inventory_listing_id='listing'").run()
    const actor = {
      tenantId: 'tenant',
      userId: 'other',
      effectiveUserId: 'other',
      role: 'salesperson',
      isAssistant: false,
    }
    expect(await dealAccess(f.db, actor, 'deal', async () => false)).toBeNull()
    expect(
      (await dealAccess(f.db, actor, 'deal', async (id) => id === 'listing'))?.canManageTeam
    ).toBe(false)
  } finally {
    f.sqlite.close()
  }
})
it('escapes legacy commission and price labels in HTML exports and rejects nonnumeric creation input', async () => {
  const f = fixture()
  try {
    f.sqlite
      .prepare('UPDATE transactions SET commission_rate=?,financial_price_label=?')
      .run('<img src=x onerror=alert(1)>', '<script>alert(2)</script>')
    const html = await (await call(f.db, '/export-pdf')).text()
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('<script>alert(2)')
    expect(html).toContain('&lt;img')
    const res = await worker.fetch(
      new Request('https://test/api/transactions', {
        method: 'POST',
        headers: { 'X-User-Id': 'owner', 'X-Tenant-Id': 'tenant', 'X-User-Role': 'salesperson' },
        body: JSON.stringify({ name: 'New', commission_rate: '<img src=x onerror=alert(1)>' }),
      }),
      { DB: f.db } as Parameters<typeof worker.fetch>[1]
    )
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('commission rate')
  } finally {
    f.sqlite.close()
  }
})
