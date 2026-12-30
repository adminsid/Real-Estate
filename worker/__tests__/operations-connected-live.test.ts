import { describe, it, expect, vi } from 'vitest'
import * as Y from 'yjs'
import handler from '../index'
import {
  setup,
  createSessionCookie,
  makeCtx,
  BASE_URL,
} from './helpers/operations'
import { OperationsRoom } from '../lib/operations-room'
import { encodeTextState, decodeTextState } from '../lib/operations-text'
import { newTask, type ProjectRecord } from '../../src/domain/operations'
async function fixture() {
  const f = setup([
    { id: 'admin', tenantId: 'tenant-a', role: 'admin' },
    { id: 'broker', tenantId: 'tenant-a', role: 'broker' },
    { id: 'gobinda', tenantId: 'tenant-a', role: 'salesperson' },
    { id: 'enisa', tenantId: 'tenant-a', role: 'salesperson' },
    { id: 'assistant', tenantId: 'tenant-a', role: 'assistant' },
    { id: 'other', tenantId: 'tenant-a', role: 'salesperson' },
    { id: 'foreign', tenantId: 'tenant-b', role: 'admin' },
  ])
  f.sqlite.exec("UPDATE users SET name=id,email=id||'@example.test'")
  const cookies = Object.fromEntries(
    await Promise.all(
      [
        'admin',
        'broker',
        'gobinda',
        'enisa',
        'assistant',
        'other',
        'foreign',
      ].map(async (id) => [
        id,
        await createSessionCookie(
          id,
          id === 'foreign' ? 'tenant-b' : 'tenant-a',
          id === 'admin' || id === 'foreign'
            ? 'admin'
            : id === 'broker'
              ? 'broker'
              : id === 'assistant'
                ? 'assistant'
                : 'salesperson',
        ),
      ]),
    ),
  )
  const call = (user: string, path: string, method = 'GET', body?: unknown) =>
    handler.fetch(
      new Request(BASE_URL + '/api/operations' + path, {
        method,
        headers: { Cookie: cookies[user], 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      f.env,
      makeCtx(),
    )
  const created = await call('admin', '/projects', 'POST', {
    name: 'Gobinda listing',
    ownerUserId: 'gobinda',
    tasks: [
      { ...newTask('MLS data'), id: 'task-a', ownerId: 'gobinda' },
      { ...newTask('Marketing'), id: 'task-b', ownerId: 'gobinda' },
    ],
  })
  expect(created.status).toBe(201)
  const project = (await created.json<any>()).project as ProjectRecord
  const get = async (user = 'admin') =>
    (await (await call(user, `/projects/${project.id}`)).json<any>()).data
      .project as ProjectRecord
  const join = async (user: string) => {
    expect(
      (
        await call('gobinda', `/projects/${project.id}/team/invite`, 'POST', {
          userId: user,
        })
      ).status,
    ).toBe(200)
    const inbox = (await (await call(user, '/invitations')).json<any>()).data
    expect(
      (
        await call(user, `/projects/${project.id}/team/accept`, 'POST', {
          revision: inbox[0].revision,
        })
      ).status,
    ).toBe(200)
  }
  const patch = (
    user: string,
    task: ProjectRecord['tasks'][number],
    changes: Record<string, unknown>,
    expectedAssets: unknown[] = [],
  ) =>
    call(user, `/projects/${project.id}/tasks/${task.id}`, 'PATCH', {
      changes,
      expected: task,
      expectedAssets,
    })
  return { ...f, cookies, call, project, get, join, patch }
}
describe('Connected Operations records', () => {
  it('exposes only permitted summaries, keeps invitations separate from canonical access, and scopes backlinks', async () => {
    const f = await fixture()
    try {
      f.sqlite.exec(
        "INSERT INTO contacts(id,tenant_id,is_active,assigned_to,first_name,last_name,email,phone) VALUES('client','tenant-a',1,'gobinda','Seller','Client','private@example.test','917-private'); INSERT INTO transactions(id,tenant_id,is_active,assigned_to,name,status) VALUES('deal','tenant-a',1,'gobinda','Seller Deal','under_contract')",
      )
      expect(
        (
          await f.call('admin', `/projects/${f.project.id}`, 'PUT', {
            version: 1,
            crmContactId: 'client',
            dealId: 'deal',
          })
        ).status,
      ).toBe(200)
      await f.join('enisa')
      await f.join('assistant')
      const owner = (
        await (
          await f.call('gobinda', `/projects/${f.project.id}/connections`)
        ).json<any>()
      ).data
      expect(owner).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'contact',
            label: 'Seller Client',
            state: 'linked',
          }),
          expect.objectContaining({
            kind: 'deal',
            label: 'Seller Deal',
            state: 'linked',
          }),
        ]),
      )
      expect(JSON.stringify(owner)).not.toContain('private@example.test')
      expect(JSON.stringify(owner)).not.toContain('917-private')
      for (const user of ['enisa', 'assistant']) {
        const connections = (
          await (
            await f.call(user, `/projects/${f.project.id}/connections`)
          ).json<any>()
        ).data
        expect(connections.find((r: any) => r.kind === 'contact')).toEqual({
          kind: 'contact',
          state: 'restricted',
        })
        expect(connections.find((r: any) => r.kind === 'deal')).toEqual({
          kind: 'deal',
          state: 'restricted',
        })
        expect(JSON.stringify(connections)).not.toContain('Seller Client')
        expect(
          (await f.call(user, '/related?type=contact&id=client')).status,
        ).toBe(404)
      }
      expect(
        (await f.call('other', `/projects/${f.project.id}/connections`)).status,
      ).toBe(404)
      expect(
        (await f.call('foreign', `/projects/${f.project.id}/connections`))
          .status,
      ).toBe(404)
      expect(
        (
          await (
            await f.call('gobinda', '/related?type=contact&id=client')
          ).json<any>()
        ).data.projects.map((p: any) => p.id),
      ).toEqual([f.project.id])
      // Canonical visibility alone does not disclose someone else's project.
      const hidden = await f.call('admin', '/projects', 'POST', {
        name: 'Hidden engagement',
        ownerUserId: 'other',
        crmContactId: 'client',
      })
      expect(hidden.status).toBe(201)
      expect(
        (
          await (
            await f.call('gobinda', '/related?type=contact&id=client')
          ).json<any>()
        ).data.projects,
      ).toHaveLength(1)
      expect(
        (await f.call('assistant', '/projects', 'POST', { name: 'Forbidden' }))
          .status,
      ).toBe(403)
    } finally {
      f.sqlite.close()
    }
  })
  it('uses canonical Deal team visibility for search/source/linking, confirms related records and rejects mismatches', async () => {
    const f = await fixture()
    f.env.INVENTORY_WORKER_URL = 'https://inventory.test'
    f.env.INTERNAL_API_SECRET = 'test-only'
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) =>
        Response.json({
          project: {
            id: new URL(String(input)).pathname.split('/').pop(),
            tenantId: 'tenant-a',
            address: '123 Main Street',
            name: '123 Main Street',
            data: {},
          },
        }),
      )
    try {
      f.sqlite.exec(
        "INSERT INTO contacts(id,tenant_id,is_active,assigned_to,first_name,last_name) VALUES('client','tenant-a',1,'gobinda','Seller','Client'); INSERT INTO transactions(id,tenant_id,is_active,assigned_to,name,status,inventory_listing_id) VALUES('shared','tenant-a',1,'enisa','Seller transaction','under_contract','listing-a'); INSERT INTO transaction_team VALUES('team','tenant-a','shared','gobinda','agent')",
      )
      const search = await f.call('gobinda', '/records?type=deal&q=Seller')
      expect(search.status).toBe(200)
      expect(
        (await search.json<any>()).data.records.map((r: any) => r.id),
      ).toEqual(['shared'])
      const original = f.env.TRANSACTIONS.fetch
      f.env.TRANSACTIONS.fetch = async (req: Request) => {
        const response = await original(req)
        const json = await response.json()
        if (response.ok && json.data.transaction)
          json.data.parties = [
            { contact_id: 'client', role: 'seller', is_primary: 1 },
          ]
        return Response.json(json, { status: response.status })
      }
      const source = await f.call('admin', '/source?type=deal&id=shared')
      expect(source.status).toBe(200)
      expect((await source.json<any>()).data.prefill).toMatchObject({
        dealId: 'shared',
        listingId: 'listing-a',
        crmContactId: 'client',
        clientName: 'Seller Client',
        ownerUserId: 'enisa',
      })
      expect(
        (
          await f.call('gobinda', `/projects/${f.project.id}`, 'PUT', {
            version: 1,
            dealId: 'shared',
            listingId: 'listing-b',
          })
        ).status,
      ).toBe(409)
      expect(
        (
          await f.call('gobinda', `/projects/${f.project.id}`, 'PUT', {
            version: 1,
            dealId: 'shared',
            listingId: 'listing-a',
          })
        ).status,
      ).toBe(200)
      f.sqlite.exec(
        "INSERT INTO user_permissions VALUES('gobinda','transactions','read',0)",
      )
      expect(
        (await f.call('gobinda', '/records?type=deal&q=Seller')).status,
      ).toBe(403)
      expect(
        (await f.call('gobinda', '/source?type=deal&id=shared')).status,
      ).toBe(404)
    } finally {
      fetchMock.mockRestore()
      f.sqlite.close()
    }
  })
  it('reuses creation commands and never guesses client/listing relationships or grants canonical access', async () => {
    const f = await fixture()
    try {
      f.sqlite.exec(
        "INSERT INTO transactions(id,tenant_id,is_active,assigned_to,name,status) VALUES('deal','tenant-a',1,'gobinda','Independent Deal','lead')",
      )
      const source = (
        await (await f.call('gobinda', '/source?type=deal&id=deal')).json<any>()
      ).data
      expect(source.prefill).toMatchObject({ dealId: 'deal' })
      expect(source.prefill.listingId).toBeUndefined()
      expect(source.prefill.crmContactId).toBeUndefined()
      const command = {
        name: 'From deal',
        dealId: 'deal',
        ownerUserId: 'gobinda',
        creation_request_id: crypto.randomUUID(),
      }
      const a = await f.call('admin', '/projects', 'POST', command),
        b = await f.call('admin', '/projects', 'POST', command)
      expect(a.status).toBe(201)
      expect(b.status).toBe(200)
      expect((await a.json<any>()).project.id).toBe(
        (await b.json<any>()).project.id,
      )
      expect(
        f.sqlite
          .prepare(
            "SELECT COUNT(*) n FROM operations_projects WHERE name='From deal'",
          )
          .get(),
      ).toEqual({ n: 1 })
      expect((await f.call('other', '/source?type=deal&id=deal')).status).toBe(
        404,
      )
    } finally {
      f.sqlite.close()
    }
  })
})
describe('Task-specific commands and review', () => {
  it('preserves unrelated work and shared text documents while retrying a concurrent project update', async () => {
    const f = await fixture()
    try {
      await f.join('enisa')
      const project = await f.get('enisa'),
        task = project.tasks.find((t) => t.id === 'task-a')!
      f.sqlite.exec(
        "UPDATE operations_project_tasks SET created_at='2000-01-01' WHERE id='task-a'; INSERT INTO operations_task_text VALUES('task-a','tenant-a','" +
          project.id +
          "','stable-generation','kept','2000-01-01')",
      )
      const batch = f.env.DB.batch.bind(f.env.DB)
      let collided = false
      f.env.DB.batch = async (statements: any[]) => {
        if (!collided) {
          collided = true
          f.sqlite
            .prepare(
              'UPDATE operations_projects SET version=version+1 WHERE id=?',
            )
            .run(project.id)
          f.sqlite.exec(
            "UPDATE operations_project_tasks SET title='Other user work' WHERE id='task-b'",
          )
        }
        return batch(statements)
      }
      const saved = await f.patch('enisa', task, { status: 'in_progress' })
      expect(saved.status).toBe(200)
      expect((await f.get()).tasks.find((t) => t.id === 'task-b')?.title).toBe(
        'Other user work',
      )
      expect(
        f.sqlite
          .prepare(
            "SELECT created_at FROM operations_project_tasks WHERE id='task-a'",
          )
          .get(),
      ).toEqual({ created_at: '2000-01-01' })
      expect(
        f.sqlite
          .prepare(
            "SELECT generation,state FROM operations_task_text WHERE task_id='task-a'",
          )
          .get(),
      ).toEqual({ generation: 'stable-generation', state: 'kept' })
      expect((await f.patch('enisa', task, { status: 'done' })).status).toBe(
        409,
      )
      expect(
        (
          await f.patch('enisa', (await f.get('enisa')).tasks[0], {
            approvedBy: 'enisa',
          })
        ).status,
      ).toBe(400)
    } finally {
      f.sqlite.close()
    }
  })
  it('rejects approval of replaced attachments while allowing unrelated task changes', async () => {
    const f = await fixture()
    try {
      const asset = {
        id: 'photo',
        name: 'Photo',
        kind: 'photo',
        url: 'https://example.test/original.jpg',
        tags: [],
        hero: false,
      }
      expect(
        (
          await f.call('admin', `/projects/${f.project.id}`, 'PUT', {
            version: 1,
            assets: [asset],
            tasks: f.project.tasks.map((t) =>
              t.id === 'task-a'
                ? {
                    ...t,
                    requiresApproval: true,
                    status: 'in_review',
                    assetIds: ['photo'],
                  }
                : t,
            ),
          })
        ).status,
      ).toBe(200)
      const reviewed = await f.get(),
        task = reviewed.tasks.find((t) => t.id === 'task-a')!
      expect(
        (
          await f.patch(
            'gobinda',
            reviewed.tasks.find((t) => t.id === 'task-b')!,
            { dueDate: '2026-11-12' },
          )
        ).status,
      ).toBe(200)
      expect(
        (await f.patch('admin', task, { status: 'approved' }, reviewed.assets))
          .status,
      ).toBe(200)
      const again = await f.get(),
        approved = again.tasks.find((t) => t.id === 'task-a')!
      expect(approved.approvedBy).toBe('admin')
      expect(
        (
          await f.call('gobinda', `/projects/${f.project.id}`, 'PUT', {
            version: again.version,
            assets: [{ ...asset, url: 'https://example.test/replacement.jpg' }],
          })
        ).status,
      ).toBe(200)
      const current = await f.get()
      expect(current.tasks.find((t) => t.id === 'task-a')).toMatchObject({
        status: 'in_review',
        approvedBy: '',
      })
      expect(
        (
          await f.patch(
            'admin',
            current.tasks.find((t) => t.id === 'task-a')!,
            { status: 'approved' },
            reviewed.assets,
          )
        ).status,
      ).toBe(409)
      expect(
        (
          await f.patch(
            'admin',
            current.tasks.find((t) => t.id === 'task-a')!,
            { status: 'approved' },
            current.assets,
          )
        ).status,
      ).toBe(200)
    } finally {
      f.sqlite.close()
    }
  })
  it('attributes append-only comments, deduplicates a retried command, and blocks revoked or cross-tenant task writes', async () => {
    const f = await fixture()
    try {
      await f.join('assistant')
      const command = {
        id: crypto.randomUUID(),
        message: 'Working on MLS',
        taskId: 'task-a',
        author: 'Forged',
      }
      expect(
        (
          await f.call(
            'assistant',
            `/projects/${f.project.id}/comments`,
            'POST',
            command,
          )
        ).status,
      ).toBe(200)
      expect(
        (
          await f.call(
            'assistant',
            `/projects/${f.project.id}/comments`,
            'POST',
            command,
          )
        ).status,
      ).toBe(200)
      const project = await f.get('assistant')
      expect(
        project.comments.filter((c) => c.message === command.message),
      ).toHaveLength(1)
      expect(project.comments.find((c) => c.id === command.id)).toMatchObject({
        author: 'assistant',
        authorId: 'assistant',
      })
      expect(
        (await f.patch('foreign', project.tasks[0], { title: 'Forbidden' }))
          .status,
      ).toBe(404)
      f.sqlite.exec(
        "UPDATE operations_project_members SET state='revoked' WHERE user_id='assistant'",
      )
      expect(
        (await f.patch('assistant', project.tasks[0], { title: 'Forbidden' }))
          .status,
      ).toBe(404)
    } finally {
      f.sqlite.close()
    }
  })
})
function roomFixture(f: Awaited<ReturnType<typeof fixture>>) {
  const sockets: any[] = []
  const state = {
    getWebSockets: () => sockets,
    storage: { setAlarm: vi.fn(async () => {}) },
  }
  const room = new OperationsRoom(state as never, f.env)
  function socket(userId: string, expiresAt = Date.now() + 60000) {
    let attachment = {
      id: crypto.randomUUID(),
      identity: { userId, tenantId: 'tenant-a', role: 'admin', expiresAt },
      projectId: f.project.id,
      seen: Date.now(),
      lastPresence: 0,
      window: Date.now(),
      messages: 0,
    }
    const sent: any[] = []
    const socket = {
      send: (value: string) => sent.push(JSON.parse(value)),
      close: vi.fn(),
      serializeAttachment: (value: any) => {
        attachment = value
      },
      deserializeAttachment: () => attachment,
    }
    sockets.push(socket)
    return { socket, sent, attachment }
  }
  const message = (socket: any, body: Record<string, unknown>) =>
    room.webSocketMessage(socket, JSON.stringify(body))
  return { room, socket, message, state }
}
describe('Private project live rooms', () => {
  it('uses server identity, scopes task presence and immediately stops broadcasts/writes after removal, deactivation or role change', async () => {
    const f = await fixture()
    try {
      await f.join('enisa')
      const r = roomFixture(f),
        enisa = r.socket('enisa'),
        admin = r.socket('admin')
      await r.message(enisa.socket, {
        type: 'presence',
        taskId: 'task-a',
        field: 'description',
        name: 'Forged Admin',
      })
      expect(
        admin.sent.at(-1).peers.find((p: any) => p.userId === 'enisa').name,
      ).toBe('enisa')
      expect(JSON.stringify(admin.sent)).not.toContain('Forged Admin')
      f.sqlite.exec(
        "UPDATE operations_project_members SET state='revoked' WHERE user_id='enisa'",
      )
      enisa.sent.length = 0
      await r.room.fetch(
        new Request('https://project-room/changed', { method: 'POST' }),
      )
      expect(enisa.socket.close).toHaveBeenCalledWith(
        1008,
        'Project access ended',
      )
      expect(enisa.sent).toEqual([])
      f.sqlite.exec("UPDATE users SET is_active=0 WHERE id='admin'")
      admin.sent.length = 0
      await r.room.alarm()
      expect(admin.socket.close).toHaveBeenCalledWith(
        1008,
        'Project access ended',
      )
      expect(admin.sent).toEqual([])
      const owner = r.socket('gobinda')
      f.sqlite.exec("UPDATE users SET role='assistant' WHERE id='gobinda'")
      await r.message(owner.socket, { type: 'presence' })
      expect(owner.socket.close).toHaveBeenCalledWith(
        1008,
        'Project access ended',
      )
    } finally {
      f.sqlite.close()
    }
  })
  it('merges simultaneous descriptions/captions, durably stores the document and invalidates approval atomically', async () => {
    const f = await fixture()
    try {
      await f.join('enisa')
      let project = await f.get()
      expect(
        (
          await f.call('admin', `/projects/${project.id}`, 'PUT', {
            version: project.version,
            tasks: project.tasks.map((t) =>
              t.id === 'task-a'
                ? { ...t, requiresApproval: true, status: 'in_review' }
                : t,
            ),
          })
        ).status,
      ).toBe(200)
      project = await f.get()
      expect(
        (
          await f.patch(
            'admin',
            project.tasks.find((t) => t.id === 'task-a')!,
            { status: 'approved' },
          )
        ).status,
      ).toBe(200)
      const r = roomFixture(f),
        a = r.socket('gobinda'),
        b = r.socket('enisa')
      await r.message(a.socket, {
        type: 'text-read',
        taskId: 'task-a',
        id: 'read-a',
      })
      await r.message(b.socket, {
        type: 'text-read',
        taskId: 'task-a',
        id: 'read-b',
      })
      const initial = a.sent.find((m) => m.type === 'text'),
        other = b.sent.find((m) => m.type === 'text')
      expect(initial.generation).toBe(other.generation)
      const alice = new Y.Doc(),
        bob = new Y.Doc()
      Y.applyUpdate(alice, decodeTextState(initial.state))
      Y.applyUpdate(bob, decodeTextState(other.state))
      alice.getText('description').insert(0, 'MLS facts verified. ')
      bob.getText('caption').insert(0, 'Marketing caption')
      await r.message(a.socket, {
        type: 'text-edit',
        taskId: 'task-a',
        id: 'edit-a',
        generation: initial.generation,
        update: encodeTextState(Y.encodeStateAsUpdate(alice)),
      })
      await r.message(b.socket, {
        type: 'text-edit',
        taskId: 'task-a',
        id: 'edit-b',
        generation: other.generation,
        update: encodeTextState(Y.encodeStateAsUpdate(bob)),
      })
      const saved = (await f.get()).tasks.find((t) => t.id === 'task-a')!
      expect(saved).toMatchObject({
        description: 'MLS facts verified. ',
        caption: 'Marketing caption',
        approvedBy: '',
        status: 'in_review',
      })
      const state = f.sqlite
        .prepare(
          "SELECT state FROM operations_task_text WHERE task_id='task-a'",
        )
        .get() as { state: string }
      const recovered = new Y.Doc()
      Y.applyUpdate(recovered, decodeTextState(state.state))
      expect(recovered.getText('description').toString()).toBe(
        saved.description,
      )
      expect(recovered.getText('caption').toString()).toBe(saved.caption)
      const evil = new Y.Doc()
      Y.applyUpdate(evil, decodeTextState(state.state))
      evil.getText('approvedBy').insert(0, 'enisa')
      await r.message(b.socket, {
        type: 'text-edit',
        taskId: 'task-a',
        id: 'evil',
        generation: initial.generation,
        update: encodeTextState(Y.encodeStateAsUpdate(evil)),
      })
      expect(b.sent.at(-1)).toMatchObject({ type: 'error', id: 'evil' })
      expect(
        (await f.get()).tasks.find((t) => t.id === 'task-a')?.approvedBy,
      ).toBe('')
      alice.destroy()
      bob.destroy()
      evil.destroy()
      recovered.destroy()
    } finally {
      f.sqlite.close()
    }
  })
  it('rejects stale shared text after an external edit and expires an established session before sending data', async () => {
    const f = await fixture()
    try {
      const r = roomFixture(f),
        a = r.socket('gobinda')
      await r.message(a.socket, {
        type: 'text-read',
        taskId: 'task-a',
        id: 'read',
      })
      const initial = a.sent.at(-1),
        doc = new Y.Doc()
      Y.applyUpdate(doc, decodeTextState(initial.state))
      doc.getText('description').insert(0, 'Local draft')
      const project = await f.get()
      expect(
        (
          await f.call('admin', `/projects/${project.id}`, 'PUT', {
            version: project.version,
            tasks: project.tasks.map((t) =>
              t.id === 'task-a'
                ? { ...t, description: 'External saved text' }
                : t,
            ),
          })
        ).status,
      ).toBe(200)
      await r.message(a.socket, {
        type: 'text-edit',
        id: 'stale',
        taskId: 'task-a',
        generation: initial.generation,
        update: encodeTextState(Y.encodeStateAsUpdate(doc)),
      })
      expect(a.sent.at(-1)).toMatchObject({ type: 'error', id: 'stale' })
      expect(
        (await f.get()).tasks.find((t) => t.id === 'task-a')?.description,
      ).toBe('External saved text')
      const expired = r.socket('gobinda', Date.now() - 1)
      await r.room.fetch(
        new Request('https://project-room/changed', { method: 'POST' }),
      )
      expect(expired.socket.close).toHaveBeenCalledWith(
        4001,
        'Reconnect to renew session',
      )
      expect(expired.sent).toEqual([])
      doc.destroy()
    } finally {
      f.sqlite.close()
    }
  })
  it('guards the WebSocket handshake against pending invites, foreign origins and forged actor headers', async () => {
    const f = await fixture()
    try {
      const fetch = vi.fn(async (req: Request) => {
        const actor = JSON.parse(req.headers.get('X-Project-Actor')!)
        expect(actor.userId).toBe('gobinda')
        return new Response('accepted')
      })
      f.env.OPERATIONS_LIVE = {
        idFromName: (id: string) => id,
        get: () => ({ fetch }),
      }
      const connect = (user: string, origin: string) =>
        handler.fetch(
          new Request(
            `${BASE_URL}/api/operations/projects/${f.project.id}/live`,
            {
              headers: {
                Cookie: f.cookies[user],
                Origin: origin,
                Upgrade: 'websocket',
                'X-Project-Actor': JSON.stringify({ userId: 'admin' }),
              },
            },
          ),
          f.env,
          makeCtx(),
        )
      expect((await connect('gobinda', BASE_URL)).status).toBe(200)
      expect((await connect('gobinda', 'https://attacker.test')).status).toBe(
        403,
      )
      expect((await connect('enisa', BASE_URL)).status).toBe(404)
      expect(fetch).toHaveBeenCalledTimes(1)
    } finally {
      f.sqlite.close()
    }
  })
})
