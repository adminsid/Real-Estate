import {setup,createSessionCookie,makeCtx,request,update,BASE_URL} from './helpers/operations'
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import handler from '../index'
import { startOperationsAgreement } from '../lib/operations-agreements'

describe('Verified agreement Operations kickoff', () => {
  const event = {
    id: 'verified-agreement-1',
    tenant_id: 'tenant-a',
    listing_id: 'listing-1',
    event_type: 'agreement_executed',
    occurred_at: '2026-10-05T01:30:00.000Z',
    evidence_document_id: 'document-1',
  }
  const actor = { userId: 'admin-a', tenantId: 'tenant-a', role: 'admin' }

  it('starts an active project and dated agenda through the Inventory gateway, with idempotent retries', async () => {
    const { sqlite, env } = setup()
    env.INVENTORY_WORKER_URL = 'https://inventory.example.test'
    env.INTERNAL_API_SECRET = 'internal-test-only'
    const cookie = await createSessionCookie(
      actor.userId,
      actor.tenantId,
      actor.role,
    )
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) =>
        Response.json(
          String(input).endsWith('/business-events')
            ? { event }
            : {
                project: {
                  id: 'listing-1',
                  tenantId: 'tenant-a',
                  address: '123 Main Street',
                },
              },
        ),
      )
    const submit = () =>
      handler.fetch(
        new Request(`${BASE_URL}/api/listings/listing-1/business-events`, {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventType: 'agreement_executed' }),
        }),
        env,
        makeCtx(),
      )
    try {
      const response = await submit()
      expect(response.status).toBe(200)
      const result = (await response.json()) as {
        operationsProject: { id: string }
      }
      const project = sqlite
        .prepare('SELECT * FROM operations_projects WHERE id=?')
        .get(result.operationsProject.id) as any
      expect(project).toMatchObject({
        listing_id: 'listing-1',
        name: '123 Main Street',
        signed_date: '2026-10-04',
        due_date: '2026-10-11',
        status: 'Active',
      })
      expect(
        sqlite
          .prepare('SELECT count(*) count FROM operations_project_tasks')
          .get(),
      ).toEqual({ count: 38 })
      sqlite
        .prepare(
          "UPDATE operations_project_tasks SET title='Customized deliverable' WHERE id=(SELECT id FROM operations_project_tasks LIMIT 1)",
        )
        .run()
      expect((await submit()).status).toBe(200)
      expect(
        sqlite.prepare('SELECT count(*) count FROM operations_projects').get(),
      ).toEqual({ count: 1 })
      expect(
        sqlite
          .prepare('SELECT count(*) count FROM operations_project_tasks')
          .get(),
      ).toEqual({ count: 38 })
      expect(
        sqlite
          .prepare(
            "SELECT count(*) count FROM operations_project_tasks WHERE title='Customized deliverable'",
          )
          .get(),
      ).toEqual({ count: 1 })
      expect(
        sqlite
          .prepare('SELECT count(*) count FROM operations_project_comments')
          .get(),
      ).toEqual({ count: 1 })
    } finally {
      fetchMock.mockRestore()
      sqlite.close()
    }
  })

  it('rejects events for another tenant or listing and unverified roles before writing', async () => {
    const { sqlite, env } = setup()
    try {
      for (const [value, listingId, user] of [
        [{ ...event, tenant_id: 'tenant-b' }, 'listing-1', actor],
        [event, 'listing-2', actor],
        [event, 'listing-1', { ...actor, role: 'salesperson' }],
        [{ ...event, occurred_at: 'invalid' }, 'listing-1', actor],
      ] as const) {
        await expect(
          startOperationsAgreement(env, value, listingId, user, {}),
        ).rejects.toThrow('Invalid verified agreement')
      }
      expect(
        sqlite.prepare('SELECT count(*) count FROM operations_projects').get(),
      ).toEqual({ count: 0 })
    } finally {
      sqlite.close()
    }
  })

  it('reports a saved agreement clearly when kickoff fails and completes it on retry', async () => {
    const { sqlite, env } = setup()
    env.INVENTORY_WORKER_URL = 'https://inventory.example.test'
    const cookie = await createSessionCookie(
      actor.userId,
      actor.tenantId,
      actor.role,
    )
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) =>
        Response.json(
          String(input).endsWith('/business-events') ? { event } : {},
        ),
      )
    const batchMock = vi
      .spyOn(env.DB, 'batch')
      .mockRejectedValueOnce(new Error('Database unavailable'))
    const logMock = vi.spyOn(console, 'error').mockImplementation(() => {})
    const submit = () =>
      handler.fetch(
        new Request(`${BASE_URL}/api/listings/listing-1/business-events`, {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: '{}',
        }),
        env,
        makeCtx(),
      )
    try {
      const failed = await submit()
      expect(failed.status).toBe(503)
      expect(await failed.json()).toMatchObject({
        event,
        error: expect.stringContaining('Agreement verified'),
      })
      expect(
        sqlite.prepare('SELECT count(*) count FROM operations_projects').get(),
      ).toEqual({ count: 0 })
      expect((await submit()).status).toBe(200)
      expect(
        sqlite.prepare('SELECT count(*) count FROM operations_projects').get(),
      ).toEqual({ count: 1 })
    } finally {
      fetchMock.mockRestore()
      batchMock.mockRestore()
      logMock.mockRestore()
      sqlite.close()
    }
  })

  it('does not start projects for accepted offers or rejected Inventory events', async () => {
    const { sqlite, env } = setup()
    env.INVENTORY_WORKER_URL = 'https://inventory.example.test'
    const cookie = await createSessionCookie(
      actor.userId,
      actor.tenantId,
      actor.role,
    )
    const fetchMock = vi.spyOn(globalThis, 'fetch')
    try {
      for (const [status, value] of [
        [200, { ...event, event_type: 'offer_accepted' }],
        [400, event],
      ] as const) {
        fetchMock.mockResolvedValueOnce(
          Response.json({ event: value }, { status }),
        )
        const response = await handler.fetch(
          new Request(`${BASE_URL}/api/listings/listing-1/business-events`, {
            method: 'POST',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: '{}',
          }),
          env,
          makeCtx(),
        )
        expect(response.status).toBe(status)
      }
      expect(
        sqlite.prepare('SELECT count(*) count FROM operations_projects').get(),
      ).toEqual({ count: 0 })
    } finally {
      fetchMock.mockRestore()
      sqlite.close()
    }
  })

  it('keeps the agreement clock running when Inventory metadata is unavailable', async () => {
    const { sqlite, env } = setup()
    env.INVENTORY_WORKER_URL = 'https://inventory.example.test'
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('offline'))
    try {
      const project = await startOperationsAgreement(
        env,
        event,
        'listing-1',
        actor,
        {},
      )
      expect(project.id).toBe('agreement-verified-agreement-1')
      expect(
        sqlite
          .prepare('SELECT listing_id,signed_date FROM operations_projects')
          .get(),
      ).toEqual({ listing_id: 'listing-1', signed_date: '2026-10-04' })
    } finally {
      fetchMock.mockRestore()
      sqlite.close()
    }
  })
})

describe('Operations projects API', () => {
  it('restricts deletion to admin/broker with an exact confirmation and current version, within their tenant', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'broker-a', tenantId: 'tenant-a', role: 'broker' },
      { id: 'agent-a', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'admin-b', tenantId: 'tenant-b', role: 'admin' },
    ])
    sqlite.exec(`INSERT INTO operations_projects(id,tenant_id,name,version,crm_contact_id,deal_id) VALUES('delete-project','tenant-a','Delete fixture',4,'contact-1','deal-1');
      UPDATE operations_projects SET owner_user_id='agent-a' WHERE id='delete-project';
      INSERT INTO operations_project_tasks(id,tenant_id,project_id,title) VALUES('delete-task','tenant-a','delete-project','Task');
      INSERT INTO operations_project_comments(id,tenant_id,project_id,author,message) VALUES('delete-comment','tenant-a','delete-project','Broker','Note');
      INSERT INTO contacts(id,tenant_id,is_active) VALUES('contact-1','tenant-a',1);
      INSERT INTO transactions(id,tenant_id,is_active) VALUES('deal-1','tenant-a',1);`)
    async function remove(
      userId: string,
      tenantId: string,
      role: string,
      body: unknown,
    ) {
      return handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects/delete-project`, {
          method: 'DELETE',
          headers: {
            Cookie: await createSessionCookie(userId, tenantId, role),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
        env,
        makeCtx(),
      )
    }
    try {
      expect(
        (
          await remove('agent-a', 'tenant-a', 'salesperson', {
            confirmation: 'delete',
            version: 4,
          })
        ).status,
      ).toBe(403)
      for (const confirmation of ['', 'DELETE', ' delete', true]) {
        expect(
          (
            await remove('admin-a', 'tenant-a', 'admin', {
              confirmation,
              version: 4,
            })
          ).status,
        ).toBe(400)
      }
      expect(
        (
          await remove('admin-b', 'tenant-b', 'admin', {
            confirmation: 'delete',
            version: 4,
          })
        ).status,
      ).toBe(404)
      expect(
        (
          await remove('broker-a', 'tenant-a', 'broker', {
            confirmation: 'delete',
            version: 3,
          })
        ).status,
      ).toBe(409)
      expect(
        sqlite.prepare('SELECT count(*) count FROM operations_projects').get(),
      ).toEqual({ count: 1 })
      expect(
        (
          await remove('broker-a', 'tenant-a', 'broker', {
            confirmation: 'delete',
            version: 4,
          })
        ).status,
      ).toBe(200)
      expect(
        sqlite
          .prepare('SELECT count(*) count FROM operations_project_tasks')
          .get(),
      ).toEqual({ count: 0 })
      expect(
        sqlite
          .prepare('SELECT count(*) count FROM operations_project_comments')
          .get(),
      ).toEqual({ count: 0 })
      expect(
        sqlite.prepare('SELECT count(*) count FROM contacts').get(),
      ).toEqual({ count: 1 })
      expect(
        sqlite.prepare('SELECT count(*) count FROM transactions').get(),
      ).toEqual({ count: 1 })
    } finally {
      sqlite.close()
    }
  })

  it('persists MLS dates and rejects an ambiguous MLS entry timestamp', async () => {
    const { sqlite, env } = setup()
    const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
    const create = (workflow: unknown) =>
      handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'MLS project', workflow }),
        }),
        env,
        makeCtx(),
      )
    try {
      expect((await create({ mlsEnteredAt: '2026-10-05T12:00' })).status).toBe(
        400,
      )
      const workflow = {
        mlsListingDate: '2026-10-05',
        mlsEnteredAt: '2026-10-06T12:00:00Z',
        clearCooperationDueDate: '2026-10-07',
        originalListingDate: '2026-09-01',
      }
      const response = await create(workflow)
      expect(response.status).toBe(201)
      expect(((await response.json()) as any).project.workflow).toMatchObject(
        workflow,
      )
    } finally {
      sqlite.close()
    }
  })

  it('creates, reads, updates, and deletes an operations project', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      sqlite
        .prepare(
          'INSERT INTO transactions(id, tenant_id, is_active) VALUES (?, ?, 1)',
        )
        .run('deal-123', 'tenant-a')

      const createResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Northside Launch',
            clientName: 'River Holdings',
            propertyAddress: '123 Main Street, New York, NY',
            dealId: 'deal-123',
            tasks: [
              { id: 'task-1', title: 'Upload hero photos', status: 'todo' },
            ],
            comments: [
              {
                id: 'comment-1',
                author: 'Ops Lead',
                message: 'Kickoff complete',
              },
            ],
          }),
        }),
        env,
        makeCtx(),
      )

      expect(createResponse.status).toBe(201)
      const createdJson = await createResponse.json<any>()
      expect(createdJson.success).toBe(true)
      expect(createdJson.project.name).toBe('Northside Launch')
      expect(createdJson.project.tasks).toHaveLength(1)
      const projectId = createdJson.project.id as string

      const getResponse = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            headers: { Cookie: cookie },
          },
        ),
        env,
        makeCtx(),
      )
      expect(getResponse.status).toBe(200)
      const getJson = await getResponse.json<any>()
      expect(getJson.success).toBe(true)
      expect(getJson.data.project.id).toBe(projectId)
      expect(getJson.data.project.tasks).toHaveLength(1)

      const updateResponse = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            method: 'PUT',
            headers: {
              Cookie: cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              version: 1,
              currentStage: 'Closing',
              status: 'Active',
              completion: 85,
              tasks: [
                {
                  id: 'task-2',
                  title: 'Send final statement',
                  status: 'in_progress',
                },
              ],
              comments: [
                {
                  id: 'comment-2',
                  author: 'Ops Lead',
                  message: 'Legal review pending',
                },
              ],
            }),
          },
        ),
        env,
        makeCtx(),
      )

      expect(updateResponse.status).toBe(200)
      const updateJson = await updateResponse.json<any>()
      expect(updateJson.success).toBe(true)
      expect(updateJson.data.project.currentStage).toBe('Under Contract')
      expect(updateJson.data.project.completion).toBe(85)
      expect(updateJson.data.project.tasks).toHaveLength(1)
      expect(updateJson.data.project.tasks[0].title).toBe(
        'Send final statement',
      )

      const listResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          headers: { Cookie: cookie },
        }),
        env,
        makeCtx(),
      )

      expect(listResponse.status).toBe(200)
      const listJson = await listResponse.json<any>()
      expect(listJson.success).toBe(true)
      expect(listJson.data.projects).toHaveLength(1)
      expect(listJson.data.projects[0].id).toBe(projectId)

      const deleteResponse = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            method: 'DELETE',
            headers: { Cookie: cookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              confirmation: 'delete',
              version: listJson.data.projects[0].version,
            }),
          },
        ),
        env,
        makeCtx(),
      )
      expect(deleteResponse.status).toBe(200)

      const afterDelete = sqlite
        .prepare(
          'SELECT COUNT(*) as total FROM operations_projects WHERE id = ?',
        )
        .get(projectId) as { total: number }
      expect(afterDelete.total).toBe(0)
    } finally {
      sqlite.close()
    }
  })

  it('returns 400 when creating a project without a name', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const response = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ propertyAddress: 'Missing Name Ave' }),
        }),
        env,
        makeCtx(),
      )

      expect(response.status).toBe(400)
      const payload = await response.json<any>()
      expect(payload.success).toBe(false)
      expect(payload.error).toContain('Project name is required')
    } finally {
      sqlite.close()
    }
  })

  it('enforces tenant isolation on project read and list', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'admin-b', tenantId: 'tenant-b', role: 'admin' },
    ])

    try {
      const cookieA = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const cookieB = await createSessionCookie('admin-b', 'tenant-b', 'admin')

      const createResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookieA,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Tenant A Private Project',
            propertyAddress: 'One Tenant Way',
          }),
        }),
        env,
        makeCtx(),
      )
      expect(createResponse.status).toBe(201)
      const created = await createResponse.json<any>()
      const projectId = created.project.id as string

      const listB = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          headers: { Cookie: cookieB },
        }),
        env,
        makeCtx(),
      )
      expect(listB.status).toBe(200)
      const listBJson = await listB.json<any>()
      expect(listBJson.data.projects).toHaveLength(0)

      const getB = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            headers: { Cookie: cookieB },
          },
        ),
        env,
        makeCtx(),
      )
      expect(getB.status).toBe(404)
      const getBJson = await getB.json<any>()
      expect(getBJson.success).toBe(false)
      expect(getBJson.error).toContain('Project not found')
    } finally {
      sqlite.close()
    }
  })

  it('rejects stale project versions during updates', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      sqlite
        .prepare(
          'INSERT INTO transactions(id, tenant_id, is_active) VALUES (?, ?, 1)',
        )
        .run('deal-123', 'tenant-a')

      const createResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Versioned project',
            dealId: 'deal-123',
          }),
        }),
        env,
        makeCtx(),
      )

      expect(createResponse.status).toBe(201)
      const createdJson = await createResponse.json<any>()
      const projectId = createdJson.project.id as string
      const initialVersion = createdJson.project.version as number
      expect(initialVersion).toBe(1)

      const firstUpdate = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            method: 'PUT',
            headers: {
              Cookie: cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              version: initialVersion,
              currentStage: 'Launch',
            }),
          },
        ),
        env,
        makeCtx(),
      )
      expect(firstUpdate.status).toBe(200)
      const firstUpdated = await firstUpdate.json<any>()
      expect(firstUpdated.data.project.version).toBe(2)

      const staleUpdate = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            method: 'PUT',
            headers: {
              Cookie: cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              version: initialVersion,
              currentStage: 'Closing',
            }),
          },
        ),
        env,
        makeCtx(),
      )

      expect(staleUpdate.status).toBe(409)
      const stalePayload = await staleUpdate.json<any>()
      expect(stalePayload.success).toBe(false)
      expect(stalePayload.error).toContain('version')
    } finally {
      sqlite.close()
    }
  })

  it('rejects invalid stage values on create', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const response = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Invalid Stage Example',
            currentStage: 'Invalid Stage',
          }),
        }),
        env,
        makeCtx(),
      )

      expect(response.status).toBe(400)
      const payload = await response.json<any>()
      expect(payload.success).toBe(false)
      expect(payload.error).toContain('currentStage must be one of')
    } finally {
      sqlite.close()
    }
  })

  it('rejects missing linked deal and contact references', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')

      const dealResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Deal validation',
            dealId: 'missing-deal',
          }),
        }),
        env,
        makeCtx(),
      )

      expect(dealResponse.status).toBe(404)
      const dealPayload = await dealResponse.json<any>()
      expect(dealPayload.error).toContain(
        'deal record is unavailable or outside your access',
      )

      const contactResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Contact validation',
            crmContactId: 'missing-contact',
          }),
        }),
        env,
        makeCtx(),
      )

      expect(contactResponse.status).toBe(404)
      const contactPayload = await contactResponse.json<any>()
      expect(contactPayload.error).toContain(
        'contact record is unavailable or outside your access',
      )
    } finally {
      sqlite.close()
    }
  })

  it('rejects malformed listingId values', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const response = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Listing format check',
            listingId: '../unsafe',
          }),
        }),
        env,
        makeCtx(),
      )

      expect(response.status).toBe(400)
      const payload = await response.json<any>()
      expect(payload.error).toContain('listingId is invalid')
    } finally {
      sqlite.close()
    }
  })

  it('denies operations access for unauthorized roles', async () => {
    const { sqlite, env } = setup([
      { id: 'vendor-a', tenantId: 'tenant-a', role: 'vendor' },
    ])

    try {
      const vendorCookie = await createSessionCookie(
        'vendor-a',
        'tenant-a',
        'vendor',
      )
      const response = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          headers: { Cookie: vendorCookie },
        }),
        env,
        makeCtx(),
      )

      expect(response.status).toBe(403)
      const payload = await response.json<any>()
      expect(payload.success).toBe(false)
      expect(payload.error).toContain('No access to operations workspace')
    } finally {
      sqlite.close()
    }
  })

  it('does not bump version on no-op updates', async () => {
    const { sqlite, env } = setup()

    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')

      const createResponse = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'No-op update project',
          }),
        }),
        env,
        makeCtx(),
      )

      expect(createResponse.status).toBe(201)
      const createdJson = await createResponse.json<any>()
      const projectId = createdJson.project.id as string
      const version = createdJson.project.version as number
      expect(version).toBe(1)

      const noopUpdate = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/projects/${encodeURIComponent(projectId)}`,
          {
            method: 'PUT',
            headers: {
              Cookie: cookie,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ version }),
          },
        ),
        env,
        makeCtx(),
      )

      expect(noopUpdate.status).toBe(200)
      const noopPayload = await noopUpdate.json<any>()
      expect(noopPayload.success).toBe(true)
      expect(noopPayload.data.project.version).toBe(version)
    } finally {
      sqlite.close()
    }
  })
})

describe('Operations collaboration safeguards', () => {
  it('creates a complete signed-agreement preset and preserves its metadata', async () => {
    const { sqlite, env } = setup()
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const response = await request(env, cookie, '/projects', {
        name: 'Condo launch',
        signedDate: '2026-10-05',
        useTemplate: true,
        agreementConfirmed: true,
        workflow: {
          launchDate: '2026-10-12',
          agreementReference: 'Signed listing agreement',
        },
      })
      expect(response.status).toBe(201)
      const { project } = await response.json<any>()
      expect(project.tasks).toHaveLength(38)
      expect(
        project.tasks.filter((t: any) => t.presetKey.startsWith('content:')),
      ).toHaveLength(21)
      expect(project.workflow.agreementReference).toBe(
        'Signed listing agreement',
      )
      const result = await update(env, cookie, project.id, {
        version: 1,
        tasks: project.tasks.map((t: any) => ({ ...t, owner: 'Maria' })),
      })
      expect(result.status).toBe(200)
      const saved = await result.json<any>()
      expect(
        saved.data.project.tasks.find(
          (t: any) => t.presetKey === 'content:v1:0',
        ).publishDate,
      ).toBe('2026-10-12')
    } finally {
      sqlite.close()
    }
  })
  it('requires a signed confirmation before activating a preset', async () => {
    const { sqlite, env } = setup()
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      expect(
        (
          await request(env, cookie, '/projects', {
            name: 'Draft',
            useTemplate: true,
            signedDate: '2026-10-05',
          })
        ).status,
      ).toBe(400)
      expect(
        sqlite.prepare('SELECT count(*) AS n FROM operations_projects').get()
          ?.n,
      ).toBe(0)
    } finally {
      sqlite.close()
    }
  })
  it('allows one concurrent writer and preserves the winning tasks', async () => {
    const { sqlite, env } = setup()
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const created = await request(env, cookie, '/projects', {
        name: 'Shared project',
      })
      const { project } = await created.json<any>()
      const responses = await Promise.all([
        update(env, cookie, project.id, {
          version: 1,
          tasks: [{ id: 'a', title: 'Writer A', status: 'todo' }],
        }),
        update(env, cookie, project.id, {
          version: 1,
          tasks: [{ id: 'b', title: 'Writer B', status: 'todo' }],
        }),
      ])
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409])
      const saved = await (
        await request(env, cookie, `/projects/${project.id}`)
      ).json<any>()
      expect(saved.data.project.version).toBe(2)
      expect(saved.data.project.tasks).toHaveLength(1)
    } finally {
      sqlite.close()
    }
  })
  it('protects approvals and resets approval when content changes', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'agent-a', tenantId: 'tenant-a', role: 'salesperson' },
    ])
    try {
      const admin = await createSessionCookie('admin-a', 'tenant-a', 'admin'),
        agent = await createSessionCookie('agent-a', 'tenant-a', 'salesperson')
      const created = await request(env, admin, '/projects', {
        name: 'Review project',
        ownerUserId: 'agent-a',
        tasks: [
          {
            id: 'review',
            title: 'Listing copy',
            status: 'in_review',
            requiresApproval: true,
          },
        ],
      })
      const { project } = await created.json<any>()
      const task = project.tasks[0]
      const forbidden = await update(env, agent, project.id, {
        version: 1,
        tasks: [{ ...task, status: 'approved', approvedBy: 'agent-a' }],
      })
      expect(forbidden.status).toBe(403)
      const unapproved = await update(env, agent, project.id, {
        version: 1,
        tasks: [{ ...task, status: 'done', approvedBy: 'admin-a' }],
      })
      expect(unapproved.status).toBe(400)
      const approved = await update(env, admin, project.id, {
        version: 1,
        tasks: [{ ...task, status: 'approved' }],
      })
      expect(approved.status).toBe(200)
      const saved = await approved.json<any>()
      expect(saved.data.project.tasks[0].approvedBy).toBe('admin-a')
      const edited = await update(env, agent, project.id, {
        version: 2,
        tasks: [{ ...saved.data.project.tasks[0], caption: 'Changed content' }],
      })
      expect(edited.status).toBe(200)
      const changed = await edited.json<any>()
      expect(changed.data.project.tasks[0]).toMatchObject({
        status: 'in_review',
        approvedBy: '',
      })
    } finally {
      sqlite.close()
    }
  })
  it('keeps append-only comments with the authenticated author', async () => {
    const { sqlite, env } = setup()
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const { project } = await (
        await request(env, cookie, '/projects', {
          name: 'Comments',
          comments: [{ message: 'Original note', author: 'Forged author' }],
        })
      ).json<any>()
      expect(project.comments[0].author).toBe('admin-a')
      expect(project.comments[0].authorId).toBe('admin-a')
      const changed = await update(env, cookie, project.id, {
        version: 1,
        comments: [
          { ...project.comments[0], message: 'Rewrite history' },
          { id: 'new', author: 'Another forgery', message: 'New note' },
        ],
      })
      expect(changed.status).toBe(200)
      const saved = await changed.json<any>()
      expect(saved.data.project.comments.map((c: any) => c.message)).toEqual([
        'Original note',
        'New note',
      ])
      expect(saved.data.project.comments[1].author).toBe('admin-a')
      expect(saved.data.project.comments[1].authorId).toBe('admin-a')
    } finally {
      sqlite.close()
    }
  })
  it('rejects unsafe assets and cyclic dependencies before any mutation', async () => {
    const { sqlite, env } = setup()
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const { project } = await (
        await request(env, cookie, '/projects', { name: 'Safety' })
      ).json<any>()
      expect(
        (
          await update(env, cookie, project.id, {
            version: 1,
            assets: [
              {
                id: 'asset',
                name: 'Unsafe',
                kind: 'photo',
                url: 'javascript:alert(1)',
              },
            ],
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await update(env, cookie, project.id, {
            version: 1,
            tasks: [
              { id: 'a', title: 'A', blockedBy: 'b' },
              { id: 'b', title: 'B', blockedBy: 'a' },
            ],
          })
        ).status,
      ).toBe(400)
      expect(
        sqlite
          .prepare('SELECT version FROM operations_projects WHERE id=?')
          .get(project.id)?.version,
      ).toBe(1)
    } finally {
      sqlite.close()
    }
  })
})

describe('Operations asset storage', () => {
  it('uploads and serves a private project file and denies another tenant', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'admin-b', tenantId: 'tenant-b', role: 'admin' },
    ])
    const files = new Map<string, Uint8Array>()
    env.ASSETS_BUCKET = {
      put: async (key: string, value: Uint8Array) => {
        files.set(key, value)
      },
      get: async (key: string) =>
        files.has(key)
          ? {
              body: new Blob([files.get(key)!]).stream(),
              httpMetadata: { contentType: 'image/png' },
            }
          : null,
    }
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const create = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects`, {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Private assets' }),
        }),
        env,
        makeCtx(),
      )
      const { project } = await create.json<any>()
      const upload = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects/${project.id}/files`, {
          method: 'POST',
          headers: {
            Cookie: cookie,
            'Content-Type': 'image/png',
            'X-File-Name': 'Condo.png',
          },
          body: new Uint8Array([137, 80, 78, 71]),
        }),
        env,
        makeCtx(),
      )
      expect(upload.status).toBe(200)
      const { data } = await upload.json<any>()
      expect(data.asset.name).toBe('Condo.png')
      expect(files.size).toBe(1)
      const file = await handler.fetch(
        new Request(BASE_URL + data.asset.url, { headers: { Cookie: cookie } }),
        env,
        makeCtx(),
      )
      expect(file.status).toBe(200)
      expect(file.headers.get('Cache-Control')).toContain('private')
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(
        new Uint8Array([137, 80, 78, 71]),
      )
      const otherCookie = await createSessionCookie(
        'admin-b',
        'tenant-b',
        'admin',
      )
      const denied = await handler.fetch(
        new Request(BASE_URL + data.asset.url, {
          headers: { Cookie: otherCookie },
        }),
        env,
        makeCtx(),
      )
      expect(denied.status).toBe(404)
      const badType = await handler.fetch(
        new Request(`${BASE_URL}/api/operations/projects/${project.id}/files`, {
          method: 'POST',
          headers: { Cookie: cookie, 'Content-Type': 'text/html' },
          body: '<script>example</script>',
        }),
        env,
        makeCtx(),
      )
      expect(badType.status).toBe(400)
      expect(files.size).toBe(1)
    } finally {
      sqlite.close()
    }
  })
})

describe('Operations collaboration and linked record search', () => {
  it('searches full client names and excludes other tenants and inactive records', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'admin-b', tenantId: 'tenant-b', role: 'admin' },
    ])
    try {
      sqlite.exec(
        "INSERT INTO contacts(id,tenant_id,is_active,first_name,last_name,email) VALUES('mine','tenant-a',1,'Enisa','Pjetrovic','enisa@example.test'),('other','tenant-b',1,'Enisa','Pjetrovic','private@example.test'),('inactive','tenant-a',0,'Enisa','Pjetrovic','old@example.test')",
      )
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const response = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/records?type=contact&q=Enisa%20Pjetrovic`,
          { headers: { Cookie: cookie } },
        ),
        env,
        makeCtx(),
      )
      expect(response.status).toBe(200)
      expect(
        (await response.json<any>()).data.records.map(
          (record: any) => record.id,
        ),
      ).toEqual(['mine'])
      const foreign = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/records?type=contact&id=other`,
          { headers: { Cookie: cookie } },
        ),
        env,
        makeCtx(),
      )
      expect((await foreign.json<any>()).data.records).toEqual([])
    } finally {
      sqlite.close()
    }
  })
  it('resolves the Inventory listing bundle and sends tenant identity', async () => {
    const { sqlite, env } = setup()
    env.INVENTORY_WORKER_URL = 'https://inventory.example.test'
    env.INTERNAL_API_SECRET = 'internal-test'
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        project: {
          id: 'listing-1',
          tenantId: 'tenant-a',
          name: 'Condo',
          address:'123 Main Street',city:'New York',data:{streetNumber:'123',streetName:'Main Street',city:'New York'},
        },
      }),
    )
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const response = await handler.fetch(
        new Request(
          `${BASE_URL}/api/operations/records?type=listing&id=listing-1`,
          { headers: { Cookie: cookie } },
        ),
        env,
        makeCtx(),
      )
      expect(response.status).toBe(200)
      expect((await response.json<any>()).data.records).toEqual([
        { id: 'listing-1', label: '123 Main Street', detail: 'New York' },
      ])
      expect(fetchMock).toHaveBeenCalledWith(
        'https://inventory.example.test/api/listings/listing-1?connection=1',
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-Tenant-Id': 'tenant-a',
            'X-User-Id': 'admin-a',
          }),
        }),
      )
    } finally {
      fetchMock.mockRestore()
      sqlite.close()
    }
  })
  it('preserves link assets and tags while rejecting direct team mutations', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'agent-a', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'agent-b', tenantId: 'tenant-b', role: 'salesperson' },
    ])
    try {
      const cookie = await createSessionCookie('admin-a', 'tenant-a', 'admin')
      const { project } = await (
        await request(env, cookie, '/projects', {
          name: 'Signed listing',
          currentStage: 'Listing Agreement Signed',
          assets: [
            {
              id: 'agreement',
              name: 'Signed agreement',
              kind: 'link',
              url: 'https://drive.google.com/file/d/example/view',
              tags: ['agreement', 'signed'],
              hero: false,
            },
          ],
        })
      ).json<any>()
      expect(project.currentStage).toBe('Listing Agreement Signed')
      expect(project.assets[0].tags).toEqual(['agreement', 'signed'])
      expect(project.workflow.collaboratorIds).toEqual([])
      const wrongTenant = await update(env, cookie, project.id, {
        version: 1,
        workflow: { collaboratorIds: ['agent-b'] },
      })
      expect(wrongTenant.status).toBe(403)
      const badTags = await update(env, cookie, project.id, {
        version: 1,
        assets: [{ ...project.assets[0], tags: [42] }],
      })
      expect(badTags.status).toBe(400)
      const saved = await update(env, cookie, project.id, {
        version: 1,
        currentStage: 'Closed',
        assets: [{ ...project.assets[0], tags: ['agreement', 'mls'] }],
      })
      expect(saved.status).toBe(200)
      const next = (await saved.json<any>()).data.project
      expect(next.currentStage).toBe('Closed')
      expect(next.assets[0].tags).toEqual(['agreement', 'mls'])
    } finally {
      sqlite.close()
    }
  })
})

describe('Operations project ownership and invitation boundaries', () => {
  async function fixture() {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'broker-a', tenantId: 'tenant-a', role: 'broker' },
      { id: 'gobinda', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'enisa', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'unrelated', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'assistant', tenantId: 'tenant-a', role: 'assistant' },
      { id: 'foreign', tenantId: 'tenant-b', role: 'admin' },
    ])
    sqlite.exec(
      "UPDATE users SET name=id; UPDATE users SET name='Gobinda Lama' WHERE id='gobinda'; UPDATE users SET name='Enisa Pjetrovic' WHERE id='enisa'",
    )
    const cookies = Object.fromEntries(
      await Promise.all(
        [
          'admin-a',
          'broker-a',
          'gobinda',
          'enisa',
          'unrelated',
          'assistant',
          'foreign',
        ].map(async (id) => [
          id,
          await createSessionCookie(
            id,
            id === 'foreign' ? 'tenant-b' : 'tenant-a',
            id === 'foreign' || id === 'admin-a'
              ? 'admin'
              : id === 'broker-a'
                ? 'broker'
                : id === 'assistant'
                  ? 'assistant'
                  : 'salesperson',
          ),
        ]),
      ),
    )
    const call = (user: string, path: string, body?: unknown) =>
      request(env, cookies[user], path, body)
    const create = await call('admin-a', '/projects', {
      name: 'Gobinda listing',
      ownerUserId: 'gobinda',
      tasks: [{ id: 'mls', title: 'MLS checklist', ownerId: 'gobinda' }],
    })
    expect(create.status).toBe(201)
    const { project } = await create.json<any>()
    const get = async (user: string) =>
      (await call(user, `/projects/${project.id}`)).json<any>()
    const team = (user: string, action: string, body: unknown) =>
      call(user, `/projects/${project.id}/team/${action}`, body)
    const invite = async (user: string) => {
      expect((await team('gobinda', 'invite', { userId: user })).status).toBe(
        200,
      )
      const inbox = (await (await call(user, '/invitations')).json<any>()).data
      expect(inbox).toHaveLength(1)
      return inbox[0].revision as number
    }
    return { sqlite, env, cookies, call, project, get, team, invite }
  }
  it('separates owner and creator, scopes lists before pagination and prevents forged owner creation', async () => {
    const f = await fixture()
    try {
      expect(f.project).toMatchObject({
        ownerUserId: 'gobinda',
        createdByUserId: 'admin-a',
        owner: 'Gobinda Lama',
      })
      for (const user of ['admin-a', 'broker-a', 'gobinda'])
        expect((await f.call(user, `/projects/${f.project.id}`)).status).toBe(
          200,
        )
      for (const user of ['enisa', 'unrelated', 'assistant', 'foreign']) {
        expect((await f.call(user, `/projects/${f.project.id}`)).status).toBe(
          404,
        )
        const list = await (
          await f.call(user, '/projects?agentId=gobinda')
        ).json<any>()
        expect(list.data).toEqual({ projects: [], hasMore: false })
        expect(
          (await f.call(user, `/members?projectId=${f.project.id}`)).status,
        ).toBe(404)
        expect(
          (await f.call(user, `/projects/${f.project.id}/team`)).status,
        ).toBe(404)
      }
      expect(
        (
          await f.call('unrelated', '/projects', {
            name: 'Forged',
            ownerUserId: 'gobinda',
          })
        ).status,
      ).toBe(403)
      expect(
        (
          await f.call('assistant', '/projects', {
            name: 'Forged',
            ownerUserId: 'assistant',
          })
        ).status,
      ).toBe(403)
      expect(
        (
          await f.call('admin-a', '/projects', {
            name: 'Invalid',
            ownerUserId: 'assistant',
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await f.call('admin-a', '/projects', {
            name: 'Invalid',
            ownerUserId: 'foreign',
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await f.call('gobinda', '/projects', {
            name: 'Forged',
            workflow: { collaboratorIds: ['unrelated'] },
          })
        ).status,
      ).toBe(400)
      // More than a page of unrelated data never consumes an owner's first page.
      for (let i = 0; i < 101; i++)
        f.sqlite
          .prepare(
            "INSERT INTO operations_projects(id,tenant_id,name,owner_user_id) VALUES(?,'tenant-a','Unrelated','unrelated')",
          )
          .run('other-' + i)
      const mine = (await (await f.call('gobinda', '/projects')).json<any>())
        .data
      expect(mine.projects.map((p: any) => p.id)).toEqual([f.project.id])
      expect(mine.hasMore).toBe(false)
      const broker = (
        await (
          await f.call('broker-a', '/projects?agentId=gobinda')
        ).json<any>()
      ).data
      expect(broker.projects).toHaveLength(1)
      f.sqlite.exec(
        "INSERT INTO operations_projects(id,tenant_id,name) VALUES('unresolved','tenant-a','Ownership review')",
      )
      expect(
        (
          await (
            await f.call('gobinda', '/projects?scope=unresolved')
          ).json<any>()
        ).data.projects,
      ).toEqual([])
      expect(
        (
          await (
            await f.call('admin-a', '/projects?scope=unresolved')
          ).json<any>()
        ).data.projects.map((p: any) => p.id),
      ).toEqual(['unresolved'])
    } finally {
      f.sqlite.close()
    }
  })
  it('requires invitation acceptance, preserves collaboration and denies contributor settings or membership tampering', async () => {
    const f = await fixture()
    try {
      const revision = await f.invite('enisa')
      expect((await f.call('enisa', `/projects/${f.project.id}`)).status).toBe(
        404,
      )
      expect((await f.team('unrelated', 'accept', { revision })).status).toBe(
        409,
      )
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(200)
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(409)
      const shared = (await f.get('enisa')).data.project
      expect(shared.capabilities.manage).toBe(false)
      expect(shared.workflow.collaboratorIds).toEqual(['enisa'])
      expect(
        (await (await f.call('enisa', '/projects?scope=mine')).json<any>()).data
          .projects,
      ).toEqual([])
      expect(
        (await (await f.call('enisa', '/projects?scope=shared')).json<any>())
          .data.projects,
      ).toHaveLength(1)
      for (const changes of [
        { ownerUserId: 'enisa' },
        { createdByUserId: 'enisa' },
        { owner: 'Enisa' },
        { currentStage: 'Marketing' },
        { name: 'Changed' },
        { completion: 100 },
        { crmContactId: 'private' },
        { workflow: { ...shared.workflow, collaboratorIds: ['unrelated'] } },
        { workflow: { ...shared.workflow, launchDate: '2026-12-01' } },
      ])
        expect(
          (
            await update(f.env, f.cookies.enisa, f.project.id, {
              ...shared,
              ...changes,
            })
          ).status,
        ).toBe(403)
      expect(
        (await f.team('enisa', 'invite', { userId: 'assistant' })).status,
      ).toBe(403)
      const saved = await update(f.env, f.cookies.enisa, f.project.id, {
        ...shared,
        tasks: [
          {
            ...shared.tasks[0],
            status: 'in_progress',
            ownerId: 'enisa',
            owner: 'Enisa Pjetrovic',
          },
        ],
        comments: [
          ...shared.comments,
          { message: 'Working together', author: 'Forged' },
        ],
      })
      expect(saved.status).toBe(200)
      const next = (await saved.json<any>()).data.project
      expect(next.tasks[0].ownerId).toBe('enisa')
      expect(next.comments.at(-1)).toMatchObject({
        author: 'Enisa Pjetrovic',
        authorId: 'enisa',
      })
      expect(
        (
          await update(f.env, f.cookies.enisa, f.project.id, {
            version: next.version,
            tasks: [{ ...next.tasks[0], approverId: 'enisa' }],
          })
        ).status,
      ).toBe(403)
      expect(
        (
          await update(f.env, f.cookies.gobinda, f.project.id, {
            version: next.version,
            tasks: [{ ...next.tasks[0], ownerId: 'unrelated' }],
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await f.call(
            'enisa',
            `/records?projectId=${f.project.id}&type=contact&q=Seller`,
          )
        ).status,
      ).toBe(403)
    } finally {
      f.sqlite.close()
    }
  })
  it('enables invited assistants to work and upload without creation, portfolio inheritance or approval authority', async () => {
    const f = await fixture()
    const files = new Map<string, Uint8Array>()
    f.env.ASSETS_BUCKET = {
      put: vi.fn(async (key: string, body: Uint8Array) => {
        files.set(key, body)
      }),
      get: vi.fn(async (key: string) =>
        files.has(key) ? { body: new Blob([files.get(key)!]).stream() } : null,
      ),
    }
    try {
      const revision = await f.invite('assistant')
      expect((await f.team('assistant', 'accept', { revision })).status).toBe(
        200,
      )
      const project = (await f.get('assistant')).data.project
      expect(project.capabilities).toMatchObject({
        manage: false,
        approve: false,
        delete: false,
      })
      const roster = (
        await (
          await f.call('assistant', `/members?projectId=${f.project.id}`)
        ).json<any>()
      ).data
      expect(roster.map((u: any) => u.id).sort()).toEqual([
        'admin-a',
        'assistant',
        'broker-a',
        'gobinda',
      ])
      expect(
        (await (await f.call('assistant', '/members')).json<any>()).data,
      ).toEqual([])
      expect(
        (await f.call('assistant', '/records?type=contact&q=Seller')).status,
      ).toBe(403)
      const tasks = [
        { ...project.tasks[0], ownerId: 'assistant', status: 'in_progress' },
      ]
      expect(
        (
          await update(f.env, f.cookies.assistant, project.id, {
            ...project,
            tasks,
          })
        ).status,
      ).toBe(200)
      let current = (await f.get('admin-a')).data.project
      expect(
        (
          await update(f.env, f.cookies['admin-a'], project.id, {
            version: current.version,
            tasks: [
              {
                ...current.tasks[0],
                requiresApproval: true,
                approverId: 'assistant',
              },
            ],
          })
        ).status,
      ).toBe(400)
      expect(
        (
          await update(f.env, f.cookies['admin-a'], project.id, {
            version: current.version,
            tasks: [{ ...current.tasks[0], requiresApproval: true }],
          })
        ).status,
      ).toBe(200)
      current = (await f.get('assistant')).data.project
      expect(
        (
          await update(f.env, f.cookies.assistant, project.id, {
            version: current.version,
            tasks: [{ ...current.tasks[0], status: 'approved' }],
          })
        ).status,
      ).toBe(403)
      const upload = (cookie: string) =>
        handler.fetch(
          new Request(
            `${BASE_URL}/api/operations/projects/${project.id}/files`,
            {
              method: 'POST',
              headers: { Cookie: cookie, 'Content-Type': 'application/pdf' },
              body: new Uint8Array([1, 2, 3]),
            },
          ),
          f.env,
          makeCtx(),
        )
      const uploaded = await upload(f.cookies.assistant)
      expect(uploaded.status).toBe(200)
      const url = (await uploaded.json<any>()).data.asset.url
      const file = (cookie: string) =>
        handler.fetch(
          new Request(BASE_URL + url, { headers: { Cookie: cookie } }),
          f.env,
          makeCtx(),
        )
      expect(
        (await file(f.cookies.assistant)).headers.get('Cache-Control'),
      ).toBe('private, no-store')
      expect((await file(f.cookies.unrelated)).status).toBe(404)
      expect((await upload(f.cookies.unrelated)).status).toBe(404)
      expect(f.env.ASSETS_BUCKET.get).toHaveBeenCalledTimes(1)
      const member = (
        await (
          await f.call('gobinda', `/projects/${project.id}/team`)
        ).json<any>()
      ).data.members.find((m: any) => m.id === 'assistant')
      expect(
        (
          await f.team('gobinda', 'remove', {
            userId: 'assistant',
            revision: member.revision,
          })
        ).status,
      ).toBe(200)
      expect((await file(f.cookies.assistant)).status).toBe(404)
      expect((await upload(f.cookies.assistant)).status).toBe(404)
      expect(
        (await update(f.env, f.cookies.assistant, project.id, current)).status,
      ).toBe(404)
      expect((await f.call('assistant', '/projects')).status).toBe(200)
      expect(
        (await (await f.call('assistant', '/projects')).json<any>()).data
          .projects,
      ).toEqual([])
    } finally {
      f.sqlite.close()
    }
  })
  it('handles expired, cancelled, declined and reissued invitations without replay or disabled-member access', async () => {
    const f = await fixture()
    try {
      const revision = await f.invite('enisa')
      expect(
        (await f.team('gobinda', 'invite', { userId: 'enisa' })).status,
      ).toBe(409)
      f.sqlite.exec(
        "UPDATE operations_project_members SET expires_at='2020-01-01T00:00:00Z' WHERE user_id='enisa'",
      )
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(409)
      expect(
        (await (await f.call('enisa', '/invitations')).json<any>()).data,
      ).toEqual([])
      const reissued = await f.invite('enisa')
      expect(reissued).toBeGreaterThan(revision)
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(409)
      expect(
        (await f.team('enisa', 'decline', { revision: reissued })).status,
      ).toBe(200)
      expect((await f.call('enisa', `/projects/${f.project.id}`)).status).toBe(
        404,
      )
      const latest = await f.invite('enisa')
      expect(
        (
          await f.team('gobinda', 'remove', {
            userId: 'enisa',
            revision: latest,
          })
        ).status,
      ).toBe(200)
      expect(
        (await f.team('enisa', 'accept', { revision: latest })).status,
      ).toBe(409)
      const accepted = await f.invite('enisa')
      expect(
        (await f.team('enisa', 'accept', { revision: accepted })).status,
      ).toBe(200)
      f.sqlite.exec("UPDATE users SET is_active=0 WHERE id='enisa'")
      expect((await f.call('enisa', `/projects/${f.project.id}`)).status).toBe(
        401,
      )
      expect(
        (await f.team('enisa', 'accept', { revision: accepted })).status,
      ).toBe(401)
      expect(
        (
          await f.team('gobinda', 'remove', {
            userId: 'enisa',
            revision: accepted + 1,
          })
        ).status,
      ).toBe(200)
      f.sqlite.exec("UPDATE users SET is_active=1 WHERE id='enisa'")
      expect((await f.call('enisa', `/projects/${f.project.id}`)).status).toBe(
        404,
      )
      expect(
        (await f.team('gobinda', 'invite', { userId: 'foreign' })).status,
      ).toBe(400)
      expect(
        (await f.team('gobinda', 'invite', { userId: 'gobinda' })).status,
      ).toBe(400)
    } finally {
      f.sqlite.close()
    }
  })
  it('checks current recipient eligibility and expiry atomically at acceptance', async () => {
    const f = await fixture()
    try {
      const revision = await f.invite('enisa')
      const batch = f.env.DB.batch.bind(f.env.DB)
      f.env.DB.batch = async (statements: unknown[]) => {
        f.sqlite.exec("UPDATE users SET is_active=0 WHERE id='enisa'")
        return batch(statements)
      }
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(409)
      expect(
        f.sqlite
          .prepare(
            "SELECT state FROM operations_project_members WHERE user_id='enisa'",
          )
          .get(),
      ).toEqual({ state: 'pending' })
      f.sqlite.exec("UPDATE users SET is_active=1 WHERE id='enisa'")
      f.env.DB.batch = async (statements: unknown[]) => {
        f.sqlite.exec(
          "UPDATE operations_project_members SET expires_at='2020-01-01T00:00:00Z' WHERE user_id='enisa'",
        )
        return batch(statements)
      }
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(409)
      expect(
        f.sqlite
          .prepare(
            "SELECT state FROM operations_project_members WHERE user_id='enisa'",
          )
          .get(),
      ).toEqual({ state: 'pending' })
    } finally {
      f.sqlite.close()
    }
  })
  it('cannot transfer ownership to a recipient whose role becomes assistant during the request', async () => {
    const f = await fixture()
    try {
      const batch = f.env.DB.batch.bind(f.env.DB)
      f.env.DB.batch = async (statements: unknown[]) => {
        f.sqlite.exec("UPDATE users SET role='assistant' WHERE id='enisa'")
        return batch(statements)
      }
      expect(
        (await f.team('broker-a', 'transfer', { userId: 'enisa' })).status,
      ).toBe(409)
      expect(
        f.sqlite
          .prepare('SELECT owner_user_id FROM operations_projects WHERE id=?')
          .get(f.project.id),
      ).toEqual({ owner_user_id: 'gobinda' })
    } finally {
      f.sqlite.close()
    }
  })
  it('allows management ownership transfer, removes implicit previous access and guards stale team/work saves', async () => {
    const f = await fixture()
    try {
      const old = (await f.get('gobinda')).data.project
      const revision = await f.invite('enisa')
      expect(
        (
          await update(f.env, f.cookies.gobinda, old.id, {
            version: old.version,
            tasks: old.tasks,
          })
        ).status,
      ).toBe(409)
      expect((await f.team('enisa', 'accept', { revision })).status).toBe(200)
      expect(
        (await f.team('gobinda', 'transfer', { userId: 'enisa' })).status,
      ).toBe(403)
      expect(
        (await f.team('broker-a', 'transfer', { userId: 'assistant' })).status,
      ).toBe(400)
      expect(
        (await f.team('broker-a', 'transfer', { userId: 'enisa' })).status,
      ).toBe(200)
      expect((await f.call('gobinda', `/projects/${old.id}`)).status).toBe(404)
      const transferred = (await f.get('enisa')).data.project
      expect(transferred).toMatchObject({
        ownerUserId: 'enisa',
        createdByUserId: 'admin-a',
        owner: 'Enisa Pjetrovic',
      })
      expect(transferred.capabilities.manage).toBe(true)
      expect(transferred.workflow.collaboratorIds).toEqual([])
      expect((await f.team('enisa', 'leave', {})).status).toBe(400)
      const again = await f.team('enisa', 'invite', { userId: 'gobinda' })
      expect(again.status).toBe(200)
      const pending = (
        await (await f.call('gobinda', '/invitations')).json<any>()
      ).data[0]
      expect(
        (await f.team('gobinda', 'accept', { revision: pending.revision }))
          .status,
      ).toBe(200)
      const member = (
        await (await f.call('enisa', `/projects/${old.id}/team`)).json<any>()
      ).data.members.find((m: any) => m.id === 'gobinda')
      expect(
        (await f.team('gobinda', 'leave', { revision: member.revision }))
          .status,
      ).toBe(200)
      expect((await f.call('gobinda', `/projects/${old.id}`)).status).toBe(404)
    } finally {
      f.sqlite.close()
    }
  })
  it('prevents revocation during an in-flight save or upload from writing work or files', async () => {
    const f = await fixture()
    try {
      const revision = await f.invite('enisa')
      await f.team('enisa', 'accept', { revision })
      const current = (await f.get('enisa')).data.project
      const batch = f.env.DB.batch.bind(f.env.DB)
      let revoked = false
      f.env.DB.batch = async (statements: any[]) => {
        if (!revoked) {
          revoked = true
          f.sqlite.exec(
            `UPDATE operations_project_members SET state='revoked',revision=revision+1 WHERE user_id='enisa'; UPDATE operations_projects SET version=version+1 WHERE id='${f.project.id}'`,
          )
        }
        return batch(statements)
      }
      expect(
        (
          await update(f.env, f.cookies.enisa, current.id, {
            version: current.version,
            tasks: [{ ...current.tasks[0], title: 'Forbidden write' }],
            comments: [{ message: 'Forbidden comment' }],
          })
        ).status,
      ).toBe(409)
      expect(
        f.sqlite
          .prepare("SELECT title FROM operations_project_tasks WHERE id='mls'")
          .get(),
      ).toEqual({ title: 'MLS checklist' })
      expect(
        f.sqlite
          .prepare(
            "SELECT count(*) n FROM operations_project_comments WHERE message='Forbidden comment'",
          )
          .get(),
      ).toEqual({ n: 0 })
      f.env.DB.batch = batch
      f.sqlite.exec(
        "UPDATE operations_project_members SET state='accepted' WHERE user_id='enisa'",
      )
      f.env.ASSETS_BUCKET = { put: vi.fn(), get: vi.fn() }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array([1]))
          controller.close()
        },
      })
      const req = new Request(
        `${BASE_URL}/api/operations/projects/${current.id}/files`,
        {
          method: 'POST',
          headers: {
            Cookie: f.cookies.enisa,
            'Content-Type': 'application/pdf',
          },
          body: stream,
          duplex: 'half',
        } as RequestInit,
      )
      const reader = req.body!.getReader.bind(req.body)
      vi.spyOn(req.body!, 'getReader').mockImplementation(() => {
        const r = reader()
        return {
          ...r,
          read: async () => {
            f.sqlite.exec(
              "UPDATE operations_project_members SET state='revoked' WHERE user_id='enisa'",
            )
            return r.read()
          },
          cancel: () => r.cancel(),
        } as any
      })
      expect((await handler.fetch(req, f.env, makeCtx())).status).toBe(404)
      expect(f.env.ASSETS_BUCKET.put).not.toHaveBeenCalled()
    } finally {
      f.sqlite.close()
    }
  })
  it('keeps canonical CRM, Deal and Inventory permissions independent of project invitations', async () => {
    const f = await fixture()
    try {
      f.sqlite.exec(
        "INSERT INTO contacts(id,tenant_id,is_active,assigned_to,first_name,last_name) VALUES('own','tenant-a',1,'gobinda','Seller','Own'),('private','tenant-a',1,'unrelated','Seller','Other'); INSERT INTO transactions(id,tenant_id,is_active,assigned_to,name) VALUES('own-deal','tenant-a',1,'gobinda','Seller Own'),('private-deal','tenant-a',1,'unrelated','Seller Other')",
      )
      for (const type of ['contact', 'deal']) {
        const own = type === 'contact' ? 'own' : 'own-deal',
          other = type === 'contact' ? 'private' : 'private-deal'
        expect(
          (
            await (
              await f.call('gobinda', `/records?type=${type}&q=Seller`)
            ).json<any>()
          ).data.records.map((r: any) => r.id),
        ).toEqual([own])
        expect(
          (
            await (
              await f.call('gobinda', `/records?type=${type}&id=${other}`)
            ).json<any>()
          ).data.records,
        ).toEqual([])
      }
      const project = (await f.get('gobinda')).data.project
      expect(
        (
          await update(f.env, f.cookies.gobinda, project.id, {
            version: project.version,
            crmContactId: 'private',
          })
        ).status,
      ).toBe(404)
      f.sqlite.exec(
        "INSERT INTO user_permissions VALUES('gobinda','crm','read',0)",
      )
      expect(
        (await f.call('gobinda', '/records?type=contact&q=Seller')).status,
      ).toBe(403)
      expect(
        (
          await update(f.env, f.cookies.gobinda, project.id, {
            version: project.version,
            crmContactId: 'own',
          })
        ).status,
      ).toBe(403)
      f.env.INVENTORY_WORKER_URL = 'https://inventory.test'
      f.env.INTERNAL_API_SECRET = 'test'
      const fetchMock=vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({error:'Forbidden'},{status:403}))
      try {
        expect(
          (
            await (
              await f.call('gobinda', '/records?type=listing&id=listing')
            ).json<any>()
          ).data.records,
        ).toEqual([])
        // Refresh Response for the second body read.
        fetchMock.mockResolvedValue(Response.json({error:'Forbidden'},{status:403}))
        expect(
          (
            await update(f.env, f.cookies.gobinda, project.id, {
              version: project.version,
              listingId: 'listing',
            })
          ).status,
        ).toBe(404)
      } finally {
        fetchMock.mockRestore()
      }
    } finally {
      f.sqlite.close()
    }
  })
})

describe('Operations access migration and agreement ownership', () => {
  it('backfills only unique eligible names without conflicting Deal ownership while preserving work and untrusted collaborator JSON', () => {
    const { sqlite } = setup(
      [
        { id: 'agent-a', tenantId: 'tenant-a', role: 'salesperson' },
        { id: 'agent-b', tenantId: 'tenant-a', role: 'salesperson' },
        { id: 'duplicate-a', tenantId: 'tenant-a', role: 'salesperson' },
        { id: 'duplicate-b', tenantId: 'tenant-a', role: 'broker' },
        { id: 'assistant', tenantId: 'tenant-a', role: 'assistant' },
        { id: 'inactive', tenantId: 'tenant-a', role: 'salesperson' },
      ],
      (db) => {
        db.exec(`UPDATE users SET name=id; UPDATE users SET name='Gobinda Lama' WHERE id='agent-a'; UPDATE users SET name='Same Name' WHERE id LIKE 'duplicate-%'; UPDATE users SET is_active=0 WHERE id='inactive';
        INSERT INTO transactions(id,tenant_id,is_active,assigned_to) VALUES('conflict-deal','tenant-a',1,'agent-b');
        INSERT INTO operations_projects(id,tenant_id,name,owner,workflow_json,deal_id) VALUES
        ('unique','tenant-a','Preserved listing',' Gobinda Lama ','{"collaboratorIds":["agent-b"]}',NULL),
        ('duplicate','tenant-a','Duplicate','Same Name','{}',NULL),
        ('unknown','tenant-a','Unknown','Missing','{}',NULL),
        ('assistant','tenant-a','Assistant','assistant','{}',NULL),
        ('inactive','tenant-a','Inactive','inactive','{}',NULL),
        ('conflict','tenant-a','Conflict','Gobinda Lama','{}','conflict-deal'),('listing-conflict','tenant-a','Listing conflict','Gobinda Lama','{}',NULL);
        UPDATE operations_projects SET listing_id='linked-listing' WHERE id='listing-conflict';
        INSERT INTO transactions(id,tenant_id,is_active,assigned_to,inventory_listing_id) VALUES('listing-deal','tenant-a',1,'agent-b','linked-listing');
        INSERT INTO operations_project_tasks(id,tenant_id,project_id,title,details_json) VALUES('legacy-task','tenant-a','unique','Preserved task','{"approvedBy":"agent-a"}');`)
      },
    )
    try {
      expect(
        sqlite
          .prepare(
            'SELECT id,owner_user_id FROM operations_projects WHERE owner_user_id IS NOT NULL',
          )
          .all(),
      ).toEqual([{ id: 'unique', owner_user_id: 'agent-a' }])
      expect(
        sqlite
          .prepare(
            "SELECT name,owner,workflow_json,created_by_user_id FROM operations_projects WHERE id='unique'",
          )
          .get(),
      ).toMatchObject({
        name: 'Preserved listing',
        owner: ' Gobinda Lama ',
        workflow_json: '{"collaboratorIds":["agent-b"]}',
        created_by_user_id: null,
      })
      expect(
        sqlite
          .prepare(
            "SELECT title,details_json FROM operations_project_tasks WHERE id='legacy-task'",
          )
          .get(),
      ).toEqual({
        title: 'Preserved task',
        details_json: '{"approvedBy":"agent-a"}',
      })
      expect(
        sqlite
          .prepare('SELECT count(*) n FROM operations_project_members')
          .get(),
      ).toEqual({ n: 0 })
    } finally {
      sqlite.close()
    }
  })
  it('uses responsible linked Deal ownership, preserves it on replay and leaves unmatched agreement ownership for management review', async () => {
    const { sqlite, env } = setup([
      { id: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
      { id: 'gobinda', tenantId: 'tenant-a', role: 'salesperson' },
    ])
    sqlite.exec(
      "UPDATE users SET name='Gobinda Lama' WHERE id='gobinda'; INSERT INTO transactions(id,tenant_id,is_active,assigned_to,inventory_listing_id) VALUES('deal','tenant-a',1,'gobinda','listing')",
    )
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Metadata offline'))
    const event = {
      id: 'responsible-owner',
      tenant_id: 'tenant-a',
      listing_id: 'listing',
      event_type: 'agreement_executed',
      occurred_at: '2026-10-05T14:00:00Z',
      evidence_document_id: 'signed-document',
    }
    try {
      const created = await startOperationsAgreement(
        env,
        event,
        'listing',
        { userId: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
        {},
      )
      expect(
        sqlite
          .prepare(
            'SELECT owner_user_id,created_by_user_id,owner FROM operations_projects WHERE id=?',
          )
          .get(created.id),
      ).toEqual({
        owner_user_id: 'gobinda',
        created_by_user_id: 'admin-a',
        owner: 'Gobinda Lama',
      })
      expect(
        JSON.parse(
          (
            sqlite
              .prepare(
                'SELECT details_json FROM operations_project_tasks WHERE project_id=? LIMIT 1',
              )
              .get(created.id) as any
          ).details_json,
        ).ownerId,
      ).toBe('gobinda')
      expect(
        (
          await startOperationsAgreement(
            env,
            event,
            'listing',
            { userId: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
            {},
          )
        ).created,
      ).toBe(false)
      const unmatched = await startOperationsAgreement(
        env,
        { ...event, id: 'unmatched', listing_id: 'other' },
        'other',
        { userId: 'admin-a', tenantId: 'tenant-a', role: 'admin' },
        {},
      )
      expect(
        sqlite
          .prepare(
            'SELECT owner_user_id,created_by_user_id FROM operations_projects WHERE id=?',
          )
          .get(unmatched.id),
      ).toEqual({ owner_user_id: null, created_by_user_id: 'admin-a' })
    } finally {
      fetchMock.mockRestore()
      sqlite.close()
    }
  })
})
