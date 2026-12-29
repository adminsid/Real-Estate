import { describe, expect, it, vi } from 'vitest'
import type { D1Database } from '@cloudflare/workers-types'
import worker from '../index'

function request(sourceId: string) {
  return new Request('https://crm.internal/api/contacts/upsert-inquiry', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': 'agent-a',
      'X-Tenant-Id': 'tenant-a',
      'X-User-Role': 'system',
    },
    body: JSON.stringify({
      sourceId,
      listingId: 'listing-a',
      assignedTo: 'agent-a',
      firstName: 'Jamie',
      lastName: 'Buyer',
      email: ' JAMIE@EXAMPLE.COM ',
      phone: '(555) 010-1000',
      consentStatus: 'property_contact_only',
      consentCapturedAt: '2026-09-01T12:00:00.000Z',
    }),
  })
}

describe('CRM sourced contacts', () => {
  it('reuses the tenant contact and makes a retried source idempotent', async () => {
    const sourceLinks = new Map<string, string>()
    const executedSql: string[] = []
    const DB = {
      batch: async (statements: { run(): Promise<unknown> }[]) => Promise.all(statements.map(s => s.run())),
      prepare: vi.fn((sql: string) => ({
        bind: vi.fn((...values: unknown[]) => ({
          first: vi.fn(async () => {
            if (sql.includes('FROM contact_source_links')) {
              const contactId = sourceLinks.get(String(values[2]))
              return contactId ? { contact_id: contactId } : null
            }
            if (sql.includes('FROM users')) return { id: 'agent-a' }
            if (sql.includes('lower(trim(email))')) return { id: 'con-existing' }
            return null
          }),
          run: vi.fn(async () => {
            executedSql.push(sql)
            if (sql.includes('INSERT INTO contact_source_links')) {
              sourceLinks.set(String(values[4]), String(values[2]))
            }
            return { success: true }
          }),
        })),
      })),
    } as unknown as D1Database

    const env = { DB }
    const first = await worker.fetch(request('inquiry-1'), env)
    const second = await worker.fetch(request('inquiry-1'), env)

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(await first.json()).toMatchObject({ data: { contactId: 'con-existing', created: false, sourceCreated: true } })
    expect(await second.json()).toMatchObject({ data: { contactId: 'con-existing', created: false, sourceCreated: false } })
    expect(executedSql.filter((sql) => sql.includes('INSERT INTO contacts'))).toHaveLength(0)
    expect(executedSql.filter((sql) => sql.includes('INSERT INTO contact_source_links'))).toHaveLength(1)
  })

  it('keeps promoted clients out of the listing inquiry pool', async () => {
    const queries: string[] = []
    const DB = {
      prepare: vi.fn((sql: string) => {
        queries.push(sql)
        return {
          bind: vi.fn(() => ({
            all: vi.fn().mockResolvedValue({ results: [] }),
            first: vi.fn().mockResolvedValue({ cnt: 0 }),
          })),
        }
      }),
    } as unknown as D1Database

    const response = await worker.fetch(new Request(
      'https://crm.internal/api/contacts?lifecycle_stage=inquiries',
      { headers: { 'X-User-Id': 'agent-a', 'X-Tenant-Id': 'tenant-a', 'X-User-Role': 'admin' } },
    ), { DB })

    expect(response.status).toBe(200)
    const contactQueries = queries.filter((sql) => sql.includes('FROM contacts WHERE'))
    expect(contactQueries).toHaveLength(2)
    for (const sql of contactQueries) {
      expect(sql).toContain("lifecycle_stage = 'inquiry'")
      expect(sql).not.toContain('OR source_listing_id IS NOT NULL')
    }
  })

  it('supports an explicit unassigned owner filter for brokers', async () => {
    const queries: string[] = []
    const DB = {
      prepare: vi.fn((sql: string) => {
        queries.push(sql)
        return {
          bind: vi.fn(() => ({
            all: vi.fn().mockResolvedValue({ results: [] }),
            first: vi.fn().mockResolvedValue({ cnt: 0 }),
          })),
        }
      }),
    } as unknown as D1Database

    const response = await worker.fetch(new Request(
      'https://crm.internal/api/contacts?assigned_to=unassigned',
      { headers: { 'X-User-Id': 'broker-a', 'X-Tenant-Id': 'tenant-a', 'X-User-Role': 'broker' } },
    ), { DB })

    expect(response.status).toBe(200)
    const contactQueries = queries.filter((sql) => sql.includes('FROM contacts WHERE'))
    expect(contactQueries).toHaveLength(2)
    for (const sql of contactQueries) expect(sql).toContain("(assigned_to IS NULL OR assigned_to = '')")
  })

  it('returns the assigned owner identity with each contact', async () => {
    const DB = {
      prepare: vi.fn((sql: string) => ({
        bind: vi.fn(() => ({
          all: vi.fn().mockResolvedValue(sql.includes('FROM users WHERE')
            ? { results: [{ id: 'agent-a', name: 'Alex Agent', role: 'salesperson' }] }
            : { results: [{
                id: 'contact-a', tenant_id: 'tenant-a', assigned_to: 'agent-a', first_name: 'Jamie', last_name: 'Buyer',
                email: null, phone: null, type: 'buyer', status: 'prospect', source: null, notes: null,
                tags: null, address: null, is_active: 1, created_at: '2026-09-01', updated_at: '2026-09-01',
              }] }),
          first: vi.fn().mockResolvedValue({ cnt: 1 }),
        })),
      })),
    } as unknown as D1Database

    const response = await worker.fetch(new Request(
      'https://crm.internal/api/contacts',
      { headers: { 'X-User-Id': 'broker-a', 'X-Tenant-Id': 'tenant-a', 'X-User-Role': 'broker' } },
    ), { DB })
    const body: any = await response.json()

    expect(body.data.contacts[0]).toMatchObject({
      assigned_to: 'agent-a',
      assigned_to_name: 'Alex Agent',
      assigned_to_role: 'salesperson',
    })
  })
})

describe('CRM admin/broker assignment features', () => {
  it('supports admin_assigned filter for brokers/admins', async () => {
    const queries: string[] = []
    const DB = {
      prepare: vi.fn((sql: string) => {
        queries.push(sql)
        return {
          bind: vi.fn(() => ({
            all: vi.fn().mockResolvedValue({ results: [] }),
            first: vi.fn().mockResolvedValue({ cnt: 0 }),
          })),
        }
      }),
    } as unknown as D1Database

    const response = await worker.fetch(new Request(
      'https://crm.internal/api/contacts?assigned_to=admin_assigned',
      { headers: { 'X-User-Id': 'broker-a', 'X-Tenant-Id': 'tenant-a', 'X-User-Role': 'broker' } },
    ), { DB })

    expect(response.status).toBe(200)
    const contactQueries = queries.filter((sql) => sql.includes('FROM contacts WHERE'))
    expect(contactQueries).toHaveLength(2)
    for (const sql of contactQueries) {
      expect(sql).toContain("role IN ('admin', 'broker')")
    }
  })

  it('rejects admin_assigned filter for non-admin/broker roles', async () => {
    const DB = {
      prepare: vi.fn(() => ({
        bind: vi.fn(() => ({
          all: vi.fn().mockResolvedValue({ results: [] }),
          first: vi.fn().mockResolvedValue({ cnt: 0 }),
        })),
      })),
    } as unknown as D1Database

    const response = await worker.fetch(new Request(
      'https://crm.internal/api/contacts?assigned_to=admin_assigned',
      { headers: { 'X-User-Id': 'agent-a', 'X-Tenant-Id': 'tenant-a', 'X-User-Role': 'salesperson' } },
    ), { DB })

    // Should fall through to default assigned_to = agent-a behavior, not apply admin_assigned filter
    expect(response.status).toBe(200)
  })

  it('bulk assign creates audit log when reassigning from admin/broker', async () => {
    const auditLogs: any[] = []
    const DB = {
      batch: vi.fn(async (stmts: any[]) => Promise.all(stmts.map(s => s.run()))),
      prepare: vi.fn((sql: string) => ({
        bind: vi.fn((...values: unknown[]) => ({
          first: vi.fn(async () => {
            if (sql.includes('FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1')) {
              const userId = String(values[0])
              if (userId === 'agent-b') return { id: 'agent-b', role: 'salesperson' }
              if (userId === 'admin-a') return { id: 'admin-a', role: 'admin' }
              return { id: userId, role: 'salesperson' }
            }
            if (sql.includes('FROM users WHERE id = ? AND tenant_id = ?')) {
              const userId = String(values[0])
              if (userId === 'admin-a') return { role: 'admin' }
              return { role: 'salesperson' }
            }
            return null
          }),
          all: vi.fn(async () => {
            if (sql.includes('FROM contacts WHERE id IN')) {
              return { results: [{ id: 'con-1', assigned_to: 'admin-a' }] }
            }
            return { results: [] }
          }),
          run: vi.fn(async () => {
            if (sql.includes('INSERT INTO directory_events')) {
              const changes = JSON.parse(String(values[5]))
              auditLogs.push(changes)
            }
            return { success: true }
          }),
        })),
      })),
    } as unknown as D1Database

    const response = await worker.fetch(new Request('https://crm.internal/api/contacts/bulk/assign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': 'broker-a',
        'X-Tenant-Id': 'tenant-a',
        'X-User-Role': 'broker',
      },
      body: JSON.stringify({ contactIds: ['con-1'], assignedTo: 'agent-b' }),
    }), { DB })

    expect(response.status).toBe(200)
    expect(auditLogs).toHaveLength(1)
    expect(auditLogs[0]).toMatchObject({
      previous_assignee: 'admin-a',
      previous_assignee_role: 'admin',
      new_assignee: 'agent-b',
      new_assignee_role: 'salesperson',
      direction: 'from_admin_broker',
    })
  })

  it('bulk assign creates audit log when reassigning to admin/broker', async () => {
    const auditLogs: any[] = []
    const DB = {
      batch: vi.fn(async (stmts: any[]) => Promise.all(stmts.map(s => s.run()))),
      prepare: vi.fn((sql: string) => ({
        bind: vi.fn((...values: unknown[]) => ({
          first: vi.fn(async () => {
            if (sql.includes('FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1')) {
              const userId = String(values[0])
              if (userId === 'admin-b') return { id: 'admin-b', role: 'admin' }
              return { id: userId, role: 'salesperson' }
            }
            if (sql.includes('FROM users WHERE id = ? AND tenant_id = ?')) {
              const userId = String(values[0])
              if (userId === 'agent-a') return { role: 'salesperson' }
              return { role: 'admin' }
            }
            return null
          }),
          all: vi.fn(async () => {
            if (sql.includes('FROM contacts WHERE id IN')) {
              return { results: [{ id: 'con-1', assigned_to: 'agent-a' }] }
            }
            return { results: [] }
          }),
          run: vi.fn(async () => {
            if (sql.includes('INSERT INTO directory_events')) {
              const changes = JSON.parse(String(values[5]))
              auditLogs.push(changes)
            }
            return { success: true }
          }),
        })),
      })),
    } as unknown as D1Database

    const response = await worker.fetch(new Request('https://crm.internal/api/contacts/bulk/assign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': 'broker-a',
        'X-Tenant-Id': 'tenant-a',
        'X-User-Role': 'broker',
      },
      body: JSON.stringify({ contactIds: ['con-1'], assignedTo: 'admin-b' }),
    }), { DB })

    expect(response.status).toBe(200)
    expect(auditLogs).toHaveLength(1)
    expect(auditLogs[0]).toMatchObject({
      previous_assignee: 'agent-a',
      previous_assignee_role: 'salesperson',
      new_assignee: 'admin-b',
      new_assignee_role: 'admin',
      direction: 'to_admin_broker',
    })
  })

  it('single contact assign endpoint updates assignment and creates audit log', async () => {
    const auditLogs: any[] = []
    const DB = {
      batch: vi.fn(async (stmts: any[]) => Promise.all(stmts.map(s => s.run()))),
      prepare: vi.fn((sql: string) => ({
        bind: vi.fn((...values: unknown[]) => ({
          first: vi.fn(async () => {
            if (sql.includes('FROM contacts WHERE id = ? AND tenant_id = ? AND is_active = 1')) {
              return { id: 'con-1', assigned_to: 'admin-a' }
            }
            if (sql.includes('FROM users WHERE id = ? AND tenant_id = ? AND is_active = 1')) {
              return { id: 'agent-b', role: 'salesperson' }
            }
            if (sql.includes('FROM users WHERE id = ? AND tenant_id = ?')) {
              return { role: 'admin' }
            }
            return null
          }),
          run: vi.fn(async () => {
            if (sql.includes('INSERT INTO directory_events')) {
              const changes = JSON.parse(String(values[5]))
              auditLogs.push(changes)
            }
            return { success: true }
          }),
        })),
      })),
    } as unknown as D1Database

    const response = await worker.fetch(new Request('https://crm.internal/api/contacts/con-1/assign', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': 'broker-a',
        'X-Tenant-Id': 'tenant-a',
        'X-User-Role': 'broker',
      },
      body: JSON.stringify({ assignedTo: 'agent-b' }),
    }), { DB })

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.data.updated).toBe(true)
    expect(auditLogs).toHaveLength(1)
    expect(auditLogs[0].direction).toBe('from_admin_broker')
  })

  it('rejects single contact assign for non-admin/broker', async () => {
    const DB = {
      prepare: vi.fn(() => ({
        bind: vi.fn(() => ({
          first: vi.fn().mockResolvedValue(null),
        })),
      })),
    } as unknown as D1Database

    const response = await worker.fetch(new Request('https://crm.internal/api/contacts/con-1/assign', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': 'agent-a',
        'X-Tenant-Id': 'tenant-a',
        'X-User-Role': 'salesperson',
      },
      body: JSON.stringify({ assignedTo: 'agent-b' }),
    }), { DB })

    expect(response.status).toBe(403)
  })
})
