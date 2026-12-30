import { DurableObject } from 'cloudflare:workers'
import * as Y from 'yjs'
import type { Env } from '../index'
import {
  currentProjectActor,
  type ProjectLiveIdentity,
} from './operations-live'
import { loadOperationsProject, handleOperations } from './operations'
import { saveTaskCommand } from './operations-task-commands'
import { loadTaskText, applyTaskText, encodeTextState } from './operations-text'
import type { ProjectRecord } from '../../src/domain/operations'
interface Peer {
  id: string
  identity: ProjectLiveIdentity
  projectId: string
  seen: number
  taskId?: string
  field?: 'description' | 'caption' | 'task'
  selection?: { anchor: string; head: string }
  lastPresence: number
  window: number
  messages: number
  closed?: boolean
}
export class OperationsRoom extends DurableObject<Env> {
  private queue: Promise<unknown> = Promise.resolve()
  private serial<T>(action: () => Promise<T>) {
    const result = this.queue.then(action)
    this.queue = result.catch(() => {})
    return result
  }
  private async recipients() {
    const recipients = []
    for (const socket of this.ctx.getWebSockets()) {
      const peer = socket.deserializeAttachment() as Peer
      if (peer.closed) continue
      if (peer.identity.expiresAt <= Date.now()) {
        socket.close(4001, 'Reconnect to renew session')
        continue
      }
      const current = await currentProjectActor(
        this.env,
        peer.identity,
        peer.projectId,
      )
      if (!current) {
        socket.close(1008, 'Project access ended')
        continue
      }
      recipients.push({ socket, peer, current })
    }
    return recipients
  }
  private async broadcast(message: unknown) {
    for (const { socket } of await this.recipients())
      try {
        socket.send(JSON.stringify(message))
      } catch {
        socket.close(1011, 'Reconnect')
      }
  }
  private async presence() {
    const recipients = await this.recipients()
    const peers = recipients
      .filter(({ peer }) => Date.now() - peer.seen < 90000)
      .map(({ peer, current }) => ({
        id: peer.id,
        userId: peer.identity.userId,
        name: current.name,
        avatarUrl: current.avatarUrl,
        taskId: peer.taskId,
        field: peer.field,
        selection: peer.selection,
      }))
    for (const { socket } of recipients)
      try {
        socket.send(JSON.stringify({ type: 'presence', peers }))
      } catch {
        socket.close(1011, 'Reconnect')
      }
  }
  async fetch(request: Request): Promise<Response> {
    return this.serial(async () => {
      if (
        request.method === 'POST' &&
        new URL(request.url).pathname === '/changed'
      ) {
        await this.broadcast({ type: 'changed' })
        await this.presence()
        return new Response(null, { status: 204 })
      }
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
        return new Response(null, { status: 426 })
      let identity: ProjectLiveIdentity
      try {
        identity = JSON.parse(request.headers.get('X-Project-Actor') || 'null')
      } catch {
        return new Response(null, { status: 403 })
      }
      const projectId = request.headers.get('X-Project-Id') || ''
      if (
        !identity ||
        identity.tenantId !== request.headers.get('X-Tenant-Id') ||
        !Number.isFinite(identity.expiresAt) ||
        identity.expiresAt <= Date.now() ||
        !(await currentProjectActor(this.env, identity, projectId))
      )
        return new Response(null, { status: 403 })
      if (this.ctx.getWebSockets().length >= 16)
        return new Response('Project room is full', { status: 429 })
      const pair = new WebSocketPair(),
        peer: Peer = {
          id: crypto.randomUUID(),
          identity,
          projectId,
          seen: Date.now(),
          lastPresence: 0,
          window: Date.now(),
          messages: 0,
        }
      pair[1].serializeAttachment(peer)
      this.ctx.acceptWebSocket(pair[1])
      pair[1].send(JSON.stringify({ type: 'hello', id: peer.id }))
      await this.presence()
      await this.ctx.storage.setAlarm(Date.now() + 15000)
      return new Response(null, { status: 101, webSocket: pair[0] })
    })
  }
  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    return this.serial(async () => {
      const peer = socket.deserializeAttachment() as Peer
      let command: Record<string, unknown> = {}
      try {
        if (typeof message !== 'string' || message.length > 280000) {
          socket.close(1009, 'Message too large')
          return
        }
        command = JSON.parse(message)
        if (!command || typeof command !== 'object' || Array.isArray(command))
          throw new Error('Invalid project message')
        if (peer.identity.expiresAt <= Date.now()) {
          socket.close(4001, 'Reconnect to renew session')
          return
        }
        if (Date.now() - peer.window > 10000) {
          peer.window = Date.now()
          peer.messages = 0
        }
        if (++peer.messages > 100) {
          socket.close(1008, 'Too many project updates')
          return
        }
        if (command.type === 'presence' && Date.now() - peer.lastPresence < 450)
          return
        const current = await currentProjectActor(
          this.env,
          peer.identity,
          peer.projectId,
        )
        if (!current) {
          socket.close(1008, 'Project access ended')
          return
        }
        peer.seen = Date.now()
        socket.serializeAttachment(peer)
        if (command.type === 'presence') {
          const taskId = command.taskId
          if (
            taskId !== undefined &&
            taskId !== null &&
            (typeof taskId !== 'string' ||
              !/^[A-Za-z0-9:_-]{1,120}$/.test(taskId))
          )
            throw new Error('Invalid deliverable presence')
          if (
            taskId &&
            !(await this.env.DB.prepare(
              'SELECT id FROM operations_project_tasks WHERE id=? AND tenant_id=? AND project_id=?',
            )
              .bind(taskId, peer.identity.tenantId, peer.projectId)
              .first())
          )
            throw new Error('Deliverable unavailable')
          peer.taskId = taskId ? String(taskId) : undefined
          peer.field = ['description', 'caption', 'task'].includes(
            String(command.field),
          )
            ? (command.field as Peer['field'])
            : undefined
          const selection = command.selection as
            | { anchor?: unknown; head?: unknown }
            | undefined
          peer.selection =
            selection &&
            typeof selection.anchor === 'string' &&
            typeof selection.head === 'string' &&
            selection.anchor.length < 1024 &&
            selection.head.length < 1024
              ? { anchor: selection.anchor, head: selection.head }
              : undefined
          peer.lastPresence = Date.now()
          socket.serializeAttachment(peer)
          await this.presence()
          return
        }
        if (
          !['text-read', 'text-edit'].includes(String(command.type)) ||
          typeof command.taskId !== 'string' ||
          !/^[A-Za-z0-9:_-]{1,120}$/.test(command.taskId) ||
          typeof command.id !== 'string' ||
          !/^[\w-]{1,100}$/.test(command.id)
        )
          throw new Error('Invalid shared-text command')
        for (let attempt = 0; attempt < 4; attempt++) {
          const project = (await loadOperationsProject(
            this.env,
            peer.identity.tenantId,
            peer.projectId,
          )) as ProjectRecord | null
          const task = project?.tasks.find((task) => task.id === command.taskId)
          if (!task)
            throw new Error('Deliverable was removed. Your draft is retained.')
          const { doc, generation } = await loadTaskText(
            this.env,
            peer.identity.tenantId,
            peer.projectId,
            task,
          )
          try {
            if (command.type === 'text-read') {
              socket.send(
                JSON.stringify({
                  type: 'text',
                  id: command.id,
                  taskId: task.id,
                  generation,
                  state: encodeTextState(Y.encodeStateAsUpdate(doc)),
                  task,
                  version: project!.version,
                }),
              )
              return
            }
            if (command.generation !== generation)
              throw new Error(
                'The saved text changed outside this session. Your draft is retained; reconnect and review.',
              )
            const { changes, state } = applyTaskText(doc, command.update)
            const response = await saveTaskCommand(
              this.env,
              current.actor,
              peer.projectId,
              task.id,
              changes,
              task as unknown as Record<string, unknown>,
              (id) =>
                loadOperationsProject(
                  this.env,
                  peer.identity.tenantId,
                  id,
                ) as Promise<ProjectRecord | null>,
              (id, body, options) =>
                handleOperations(
                  new Request(
                    `https://workspace.internal/api/operations/projects/${id}`,
                    { method: 'PUT', body: JSON.stringify(body) },
                  ),
                  this.env,
                  undefined,
                  options,
                ),
              { taskId: task.id, generation, state },
            )
            if (response.status === 409) continue
            const result = (await response.json()) as {
              error?: string
              data?: { project: ProjectRecord }
            }
            if (!response.ok)
              throw new Error(result.error || 'Shared text could not be saved')
            const saved = result.data?.project.tasks.find(
              (value) => value.id === task.id,
            )
            await this.broadcast({
              type: 'text',
              id: command.id,
              editor: peer.id,
              taskId: task.id,
              generation,
              state,
              task: saved,
              version: result.data?.project.version,
            })
            await this.broadcast({ type: 'changed' })
            return
          } finally {
            doc.destroy()
          }
        }
        throw new Error(
          'The deliverable is busy. Your draft is retained; retry.',
        )
      } catch (error) {
        socket.send(
          JSON.stringify({
            type: 'error',
            id: command.id,
            taskId: command.taskId,
            error:
              error instanceof Error ? error.message : 'Project update failed',
          }),
        )
      }
    })
  }
  async alarm() {
    await this.serial(async () => {
      await this.presence()
      if (this.ctx.getWebSockets().length)
        await this.ctx.storage.setAlarm(Date.now() + 15000)
    })
  }
  async webSocketClose(socket: WebSocket) {
    const peer = socket.deserializeAttachment() as Peer
    peer.closed = true
    socket.serializeAttachment(peer)
    await this.serial(() => this.presence())
  }
  async webSocketError(socket: WebSocket) {
    socket.close(1011, 'Reconnect')
  }
}
