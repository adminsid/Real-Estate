import { describe, it, expect } from 'vitest'
import handler from '../index'
import {
  BASE_URL,
  createSessionCookie,
  makeCtx,
  setup,
} from './helpers/operations'

async function api(
  env: any,
  cookie: string,
  path: string,
  method = 'GET',
  body?: unknown,
) {
  return handler.fetch(
    new Request(`${BASE_URL}/api/operations${path}`, {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    env,
    makeCtx(),
  )
}

describe('Operations Projects Command Center APIs', () => {
  it('returns high-volume paginated summaries, updates/pulse, review queue decisions, my-work buckets, inbox, threaded resolution, and bulk task updates', async () => {
    const { sqlite, env } = setup([
      { id: 'broker-1', tenantId: 'tenant-a', role: 'broker' },
      { id: 'agent-1', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'agent-2', tenantId: 'tenant-a', role: 'salesperson' },
      { id: 'assistant-1', tenantId: 'tenant-a', role: 'assistant' },
      { id: 'other-broker', tenantId: 'tenant-b', role: 'broker' },
    ])
    sqlite.exec(`
      UPDATE users SET name='Broker One' WHERE id='broker-1';
      UPDATE users SET name='Agent One' WHERE id='agent-1';
      UPDATE users SET name='Agent Two' WHERE id='agent-2';
      UPDATE users SET name='Assistant One' WHERE id='assistant-1';
      UPDATE users SET name='Other Broker' WHERE id='other-broker';
    `)

    const brokerCookie = await createSessionCookie('broker-1', 'tenant-a', 'broker')
    const agentCookie = await createSessionCookie('agent-1', 'tenant-a', 'salesperson')
    const assistantCookie = await createSessionCookie('assistant-1', 'tenant-a', 'assistant')
    const otherCookie = await createSessionCookie('other-broker', 'tenant-b', 'broker')

    try {
      // 1. Create a project owned by agent-1 with an MLS review task, an overdue task, and a normal task
      const createdRes = await api(env, brokerCookie, '/projects', 'POST', {
        name: '311 St Nicholas Ave',
        propertyAddress: '311 St Nicholas Ave, Apt 3H',
        clientName: 'Jane Seller',
        ownerUserId: 'agent-1',
        signedDate: '2026-10-01',
        dueDate: '2026-10-20',
        assets: [
          {
            id: 'asset-photo-1',
            name: 'Front Exterior.jpg',
            kind: 'photo',
            url: 'https://example.com/front.jpg',
            hero: true,
          },
        ],
        tasks: [
          {
            id: 'task-mls-review',
            title: 'Verify listing data before submission',
            owner: 'Agent One',
            ownerId: 'agent-1',
            dueDate: '2020-01-10',
            status: 'in_review',
            phase: 'Listing Agreement Signed',
            presetKey: 'mls:v1:data',
            requiresApproval: true,
            assetIds: ['asset-photo-1'],
          },
          {
            id: 'task-copy-review',
            title: 'Approve listing description',
            owner: 'Agent One',
            ownerId: 'agent-1',
            dueDate: '2099-06-01',
            status: 'in_review',
            phase: 'Marketing',
            requiresApproval: true,
            assetIds: ['asset-photo-1'],
          },
          {
            id: 'task-prep-1',
            title: 'Book staging walk-through',
            owner: 'Agent One',
            ownerId: 'agent-1',
            dueDate: '2099-07-01',
            status: 'todo',
            phase: 'Marketing',
          },
        ],
      })
      expect(createdRes.status).toBe(201)
      const created = (await createdRes.json()) as any
      const projectId = created.project.id as string

      // 2. Summary endpoint returns aggregated metrics + hero photo without full task blobs
      const summaryRes = await api(
        env,
        brokerCookie,
        '/projects?view=summary&limit=10&offset=0',
      )
      expect(summaryRes.status).toBe(200)
      const summaryData = ((await summaryRes.json()) as any).data
      expect(summaryData.projects).toHaveLength(1)
      expect(summaryData.projects[0]).toMatchObject({
        id: projectId,
        heroPhotoUrl: 'https://example.com/front.jpg',
        totalTasks: 3,
        doneTasks: 0,
        overdueCount: 1,
        reviewCount: 2,
        mlsOverdueCount: 1,
        health: 'behind',
        isStaleUpdate: true,
      })
      expect(summaryData.stats).toMatchObject({
        activeProjects: 1,
        overdueTasks: 1,
        waitingReview: 2,
        staleCount: 1,
      })

      // Cross-tenant isolation on summary
      const otherSummaryRes = await api(
        env,
        otherCookie,
        '/projects?view=summary',
      )
      const otherSummary = ((await otherSummaryRes.json()) as any).data
      expect(otherSummary.projects).toHaveLength(0)

      // 3. Post a Project Update and verify Pulse + stale list clears
      const updateRes = await api(
        env,
        agentCookie,
        `/projects/${projectId}/updates`,
        'POST',
        {
          health: 'needs_attention',
          summary: 'Photos uploaded; waiting on broker sign-off for MLS copy.',
        },
      )
      expect(updateRes.status).toBe(201)
      const postedUpdate = ((await updateRes.json()) as any).data.update
      expect(postedUpdate).toMatchObject({
        health: 'needs_attention',
        authorName: 'Agent One',
      })

      const pulseRes = await api(env, brokerCookie, '/pulse')
      expect(pulseRes.status).toBe(200)
      const pulse = ((await pulseRes.json()) as any).data
      expect(pulse.updates).toHaveLength(1)
      expect(pulse.updates[0].id).toBe(postedUpdate.id)
      expect(pulse.staleProjects).toHaveLength(0)

      // Reply to update
      const replyRes = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/comments`,
        'POST',
        {
          id: 'update-reply-1',
          message: 'Reviewing right now!',
          parentCommentId: postedUpdate.id,
          kind: 'update_reply',
        },
      )
      expect(replyRes.status).toBe(200)
      const pulseAfterReply = ((await (await api(env, brokerCookie, '/pulse')).json()) as any).data
      expect(pulseAfterReply.updates[0].replies).toHaveLength(1)
      expect(pulseAfterReply.updates[0].replies[0].message).toBe('Reviewing right now!')

      // 4. Review queue sorts MLS/overdue first and blocks assistants
      const assistantQueue = ((await (await api(env, assistantCookie, '/review-queue')).json()) as any).data
      expect(assistantQueue.items).toHaveLength(0)

      const queueRes = await api(env, brokerCookie, '/review-queue')
      expect(queueRes.status).toBe(200)
      const queue = ((await queueRes.json()) as any).data.items
      expect(queue).toHaveLength(2)
      expect(queue[0].task.id).toBe('task-mls-review')
      expect(queue[0].isMls).toBe(true)
      expect(queue[0].isOverdue).toBe(true)

      // Mid-review asset conflict guard rejects approval with 409 if asset snapshot mismatches
      const conflictApprove = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/tasks/task-mls-review/decision`,
        'POST',
        {
          decision: 'approve',
          expected: queue[0].task,
          expectedAssets: [
            {
              id: 'asset-photo-1',
              name: 'TAMPERED.jpg',
              kind: 'photo',
              url: 'https://example.com/other.jpg',
              hero: true,
            },
          ],
        },
      )
      expect(conflictApprove.status).toBe(409)

      // Valid approval succeeds atomically
      const okApprove = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/tasks/task-mls-review/decision`,
        'POST',
        {
          decision: 'approve',
          expected: queue[0].task,
          expectedAssets: queue[0].projectAssets,
        },
      )
      expect(okApprove.status).toBe(200)
      const approvedProject = ((await okApprove.json()) as any).data.project
      expect(
        approvedProject.tasks.find((t: any) => t.id === 'task-mls-review')
          .status,
      ).toBe('approved')

      // Send back requires a reason
      const badSendBack = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/tasks/task-copy-review/decision`,
        'POST',
        {
          decision: 'send_back',
          reason: '',
          expected: queue[1].task,
        },
      )
      expect(badSendBack.status).toBe(400)

      // Valid send back moves status to changes_required + appends a change_request thread
      const goodSendBack = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/tasks/task-copy-review/decision`,
        'POST',
        {
          decision: 'send_back',
          reason: 'Please verify the tax figure against public records.',
          expected: queue[1].task,
        },
      )
      expect(goodSendBack.status).toBe(200)
      const afterSendBack = ((await goodSendBack.json()) as any).data.project
      expect(
        afterSendBack.tasks.find((t: any) => t.id === 'task-copy-review')
          .status,
      ).toBe('changes_required')
      const changeReqComment = afterSendBack.comments.find(
        (c: any) => c.kind === 'change_request',
      )
      expect(changeReqComment).toBeTruthy()

      // Resolve the change_request thread via PATCH /comments/:commentId
      const resolveRes = await api(
        env,
        agentCookie,
        `/projects/${projectId}/comments/${changeReqComment.id}`,
        'PATCH',
        { resolved: true },
      )
      expect(resolveRes.status).toBe(200)
      const resolvedProj = ((await resolveRes.json()) as any).data.project
      const resolvedComment = resolvedProj.comments.find(
        (c: any) => c.id === changeReqComment.id,
      )
      expect(resolvedComment.resolvedAt).toBeTruthy()

      // 5. My Tasks pre-buckets returned tasks first
      const myWorkRes = await api(env, agentCookie, '/my-work')
      expect(myWorkRes.status).toBe(200)
      const myWork = ((await myWorkRes.json()) as any).data.items
      expect(myWork[0]).toMatchObject({
        bucket: 'returned',
        task: expect.objectContaining({ id: 'task-copy-review' }),
      })

      // 6. Inbox surfaces returned tasks and needs_attention updates for agent-1
      const inboxRes = await api(env, agentCookie, '/inbox')
      expect(inboxRes.status).toBe(200)
      const inbox = ((await inboxRes.json()) as any).data.items
      expect(inbox.some((i: any) => i.kind === 'returned')).toBe(true)
      expect(inbox.some((i: any) => i.kind === 'alert_update')).toBe(true)

      // 7. Bulk task patch enforces invitation rules for uninvited users
      const badBulk = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/tasks/bulk`,
        'PATCH',
        {
          taskIds: ['task-prep-1'],
          patch: { ownerId: 'agent-2' },
        },
      )
      expect(badBulk.status).toBe(400)
      expect(((await badBulk.json()) as any).error).toContain('Invite this person')

      // Valid bulk update updates due date + status + writes audit event
      const goodBulk = await api(
        env,
        brokerCookie,
        `/projects/${projectId}/tasks/bulk`,
        'PATCH',
        {
          taskIds: ['task-prep-1'],
          patch: { status: 'in_progress', dueDate: '2099-08-15' },
        },
      )
      expect(goodBulk.status).toBe(200)
      const bulkProject = ((await goodBulk.json()) as any).data.project
      expect(
        bulkProject.tasks.find((t: any) => t.id === 'task-prep-1'),
      ).toMatchObject({
        status: 'in_progress',
        dueDate: '2099-08-15',
      })
      expect(
        bulkProject.auditEvents.some(
          (e: any) => e.eventType === 'tasks_bulk_updated',
        ),
      ).toBe(true)
    } finally {
      sqlite.close()
    }
  })
})
