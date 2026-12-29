import {
  operationsConnections,
  type WorkspaceRead,
} from './operations-connections'
import {
  handleOperationsCommandCenter,
  mapAuditRow,
  mapUpdateRow,
} from './operations-command-center'
import {
  operationsTaskRoute,
  type OperationsWrite,
} from './operations-task-commands'
import { notifyProjectLive, openProjectLive } from './operations-live'
import { readOperationsBody as readBody } from './operations-body'
import {
  operationsManager,
  projectVisibility,
  projectAccess,
  projectCapabilities,
  projectRoster,
  projectAssignments,
} from './operations-access'
import { handleOperationsTeam } from './operations-team'
import { searchOperationsRecords } from './operations-records'
import { handleOperationsFiles } from './operations-files'
import {
  OPERATIONS_STAGE_OPTIONS,
  OPERATIONS_STATUS_OPTIONS,
  validateBoundedString,
  validateIsoDateString,
  validateOperationsTasks,
  validateOperationsComments,
  canAccessOperationsWorkspace,
  validateOperationsLinks,
  validateAssetReferences,
  taskFromInput,
  validateDetails,
} from './operations-validation'
import type { Env } from '../index'
import { requireAuth } from './auth'
import {
  taskAssetSnapshot,
  buildProcedure,
  emptyWorkflow,
  newTask,
  normalizeProjectHealth,
  normalizeProjectStage,
  type CommentKind,
  type ProjectTask,
  type ProjectWorkflow,
} from '../../src/domain/operations'
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
const ok = (data: unknown) => json({ success: true, data })
const err = (error: string, status = 400) =>
  json({ success: false, error }, status)

type OperationsProjectRow = {
  id: string
  owner_user_id: string | null
  created_by_user_id: string | null
  tenant_id: string
  name: string
  client_name: string | null
  property_address: string | null
  deal_id: string | null
  listing_id: string | null
  crm_contact_id: string | null
  owner: string | null
  signed_date: string | null
  current_stage: string | null
  status: string | null
  due_date: string | null
  completion: number | null
  workflow_json: string | null
  assets_json: string | null
  health?: string | null
  last_update_at?: string | null
  version: number | null
  created_at: string
  updated_at: string
}

type OperationsTaskRow = {
  id: string
  tenant_id: string
  project_id: string
  title: string
  owner: string | null
  due_date: string | null
  status: string | null
  details_json: string | null
  created_at: string
  updated_at: string
}

type OperationsCommentRow = {
  id: string
  tenant_id: string
  project_id: string
  task_id: string | null
  author: string
  author_user_id: string | null
  message: string
  created_at: string
  parent_comment_id?: string | null
  kind?: string | null
  resolved_at?: string | null
  resolved_by_user_id?: string | null
  resolution_comment_id?: string | null
}

type OperationsUpdateRow = {
  id: string
  project_id: string
  author_user_id: string | null
  author_name: string
  health: string
  summary: string
  metrics_json: string | null
  created_at: string
}

type OperationsAuditRow = {
  id: string
  project_id: string
  task_id: string | null
  actor_user_id: string | null
  actor_name: string
  event_type: string
  summary: string
  payload_json: string | null
  created_at: string
}

function normalizeOperationsAssets(
  raw: string | null,
): Array<Record<string, unknown>> {
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? (parsed as Array<Record<string, unknown>>)
      : []
  } catch {
    return []
  }
}

function projectFromRows(
  row: OperationsProjectRow,
  taskRows: OperationsTaskRow[],
  commentRows: OperationsCommentRow[],
  updateRows: OperationsUpdateRow[] = [],
  auditRows: OperationsAuditRow[] = [],
) {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id || '',
    createdByUserId: row.created_by_user_id || '',
    name: row.name,
    version: Number(row.version ?? 1),
    clientName: row.client_name || '',
    propertyAddress: row.property_address || '',
    dealId: row.deal_id || '',
    listingId: row.listing_id || '',
    crmContactId: row.crm_contact_id || '',
    owner: row.owner || 'Ops Team',
    signedDate: row.signed_date || '',
    currentStage: normalizeProjectStage(
      row.current_stage || 'Listing Agreement Signed',
    ),
    status: row.status || 'Active',
    dueDate: row.due_date || '',
    completion: Number(row.completion || 0),
    health: normalizeProjectHealth(row.health),
    lastUpdateAt: row.last_update_at || undefined,
    assets: normalizeOperationsAssets(row.assets_json),
    workflow: {
      ...emptyWorkflow(),
      ...JSON.parse(row.workflow_json || '{}'),
    } as ProjectWorkflow,
    tasks: taskRows.map((task) => ({
      ...newTask(),
      ...(JSON.parse(task.details_json || '{}') as Partial<ProjectTask>),
      id: task.id,
      title: task.title,
      owner: task.owner || 'Ops Team',
      dueDate: task.due_date || '',
      status: task.status || 'todo',
      phase: normalizeProjectStage(
        JSON.parse(task.details_json || '{}').phase || 'Marketing',
      ),
    })),
    comments: commentRows.map((comment) => ({
      id: comment.id,
      taskId: comment.task_id || '',
      author: comment.author,
      authorId: comment.author_user_id || undefined,
      message: comment.message,
      createdAt: comment.created_at,
      parentCommentId: comment.parent_comment_id || undefined,
      kind: (comment.kind as CommentKind) || 'comment',
      resolvedAt: comment.resolved_at || undefined,
      resolvedByUserId: comment.resolved_by_user_id || undefined,
      resolutionCommentId: comment.resolution_comment_id || undefined,
    })),
    updates: updateRows.map(mapUpdateRow),
    auditEvents: auditRows.map(mapAuditRow),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
export async function decorateProject(
  env: Env,
  session: { userId: string; tenantId: string; role: string },
  project: NonNullable<Awaited<ReturnType<typeof loadOperationsProject>>>,
) {
  const members = await env.DB.prepare(
    "SELECT m.user_id FROM operations_project_members m JOIN users u ON u.id=m.user_id AND u.tenant_id=m.tenant_id AND u.is_active=1 WHERE m.project_id=? AND m.tenant_id=? AND m.state='accepted'",
  )
    .bind(project.id, session.tenantId)
    .all<{ user_id: string }>()
  return {
    ...project,
    workflow: {
      ...project.workflow,
      collaboratorIds: members.results.map((member) => member.user_id),
    },
    capabilities: projectCapabilities(session, project.ownerUserId),
  }
}
export async function loadOperationsProject(
  env: Env,
  tenantId: string,
  projectId: string,
) {
  const [row, tasks, comments, updates, auditEvents] = await Promise.all([
    env.DB.prepare(
      'SELECT * FROM operations_projects WHERE id=? AND tenant_id=?',
    )
      .bind(projectId, tenantId)
      .first<OperationsProjectRow>(),
    env.DB.prepare(
      'SELECT * FROM operations_project_tasks WHERE project_id=? AND tenant_id=? ORDER BY due_date,created_at',
    )
      .bind(projectId, tenantId)
      .all<OperationsTaskRow>(),
    env.DB.prepare(
      'SELECT * FROM operations_project_comments WHERE project_id=? AND tenant_id=? ORDER BY created_at',
    )
      .bind(projectId, tenantId)
      .all<OperationsCommentRow>(),
    env.DB.prepare(
      'SELECT * FROM operations_project_updates WHERE project_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 50',
    )
      .bind(projectId, tenantId)
      .all<OperationsUpdateRow>(),
    env.DB.prepare(
      'SELECT * FROM operations_project_audit_events WHERE project_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 100',
    )
      .bind(projectId, tenantId)
      .all<OperationsAuditRow>(),
  ])
  return row
    ? projectFromRows(
        row,
        tasks.results,
        comments.results,
        updates.results,
        auditEvents.results,
      )
    : null
}

export async function handleOperations(
  request: Request,
  env: Env,
  read: WorkspaceRead = async () => new Response(null, { status: 503 }),
  internal: OperationsWrite = {},
) {
  const path = new URL(request.url).pathname
  const method = request.method
  const session =
    internal.actor || (await requireAuth(request, env.JWT_SECRET, env.DB))
  const actor = await env.DB.prepare(
    'SELECT * FROM users WHERE id=? AND tenant_id=?',
  )
    .bind(session.userId, session.tenantId)
    .first<{ name?: string }>()
  const author = actor?.name || session.userId
  const reviewer = operationsManager(session)

  if (!canAccessOperationsWorkspace(session.role)) {
    return err('No access to operations workspace', 403)
  }

  const liveMatch = path.match(/^\/api\/operations\/projects\/([\w-]+)\/live$/)
  if (liveMatch) return openProjectLive(request, env, session, liveMatch[1])
  const save = (
    id: string,
    body: Record<string, unknown>,
    options: OperationsWrite = {},
  ) =>
    handleOperations(
      new Request(
        new URL(
          `/api/operations/projects/${encodeURIComponent(id)}`,
          request.url,
        ),
        { method: 'PUT', headers: request.headers, body: JSON.stringify(body) },
      ),
      env,
      read,
      options,
    )
  const commandCenterResponse = await handleOperationsCommandCenter(
    request,
    env,
    session,
    author,
    (id) =>
      loadOperationsProject(env, session.tenantId, id) as Promise<
        import('../../src/domain/operations').ProjectRecord | null
      >,
    save,
  )
  if (commandCenterResponse) return commandCenterResponse
  const taskResponse = await operationsTaskRoute(
    request,
    env,
    session,
    (id) =>
      loadOperationsProject(env, session.tenantId, id) as Promise<
        import('../../src/domain/operations').ProjectRecord | null
      >,
    save,
  )
  if (taskResponse) return taskResponse
  const connections = await operationsConnections(request, env, session, read)
  if (connections) return connections
  const teamResponse = await handleOperationsTeam(request, env, session, author)
  if (teamResponse) return teamResponse

  if (path === '/api/operations/records' && method === 'GET')
    return searchOperationsRecords(request, env, session, read)

  if (path === '/api/operations/members' && method === 'GET') {
    const projectId =
      new URL(request.url).searchParams.get('projectId') || undefined
    if (projectId && !(await projectAccess(env, session, projectId)))
      return err('Project not found', 404)
    return ok(await projectRoster(env, session, projectId))
  }

  if (path === '/api/operations/projects' && method === 'GET') {
    // Bound the portfolio and load related rows in two queries, independent of project count.
    const page = Number(new URL(request.url).searchParams.get('page') || 0)
    if (!Number.isInteger(page) || page < 0) return err('Invalid page')
    const params = new URL(request.url).searchParams
    const visibility = projectVisibility(session)
    const owner = params.get('agentId') || ''
    const scope = params.get('scope') || 'all'
    if (!['all', 'mine', 'shared', 'unresolved'].includes(scope))
      return err('Invalid project scope')
    const conditions = ['tenant_id=?', visibility.sql]
    const args: (string | number)[] = [session.tenantId, ...visibility.args]
    if (owner) {
      conditions.push('owner_user_id=?')
      args.push(owner)
    }
    if (scope === 'mine') {
      conditions.push('owner_user_id=?')
      args.push(session.userId)
    }
    if (scope === 'shared') {
      conditions.push('(owner_user_id IS NULL OR owner_user_id!=?)')
      args.push(session.userId)
    }
    if (scope === 'unresolved') conditions.push('owner_user_id IS NULL')
    const rows = await env.DB.prepare(
      `SELECT * FROM operations_projects WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC,id LIMIT 100 OFFSET ?`,
    )
      .bind(...args, page * 100)
      .all<OperationsProjectRow>()
    const ids = rows.results.map((row) => row.id)
    if (!ids.length) return ok({ projects: [], hasMore: false })
    const placeholders = ids.map(() => '?').join(',')
    const [tasks, comments, memberships] = await Promise.all([
      env.DB.prepare(
        `SELECT * FROM operations_project_tasks WHERE tenant_id=? AND project_id IN (${placeholders}) ORDER BY due_date,created_at`,
      )
        .bind(session.tenantId, ...ids)
        .all<OperationsTaskRow>(),
      env.DB.prepare(
        `SELECT * FROM operations_project_comments WHERE tenant_id=? AND project_id IN (${placeholders}) ORDER BY created_at`,
      )
        .bind(session.tenantId, ...ids)
        .all<OperationsCommentRow>(),
      env.DB.prepare(
        `SELECT m.project_id,m.user_id FROM operations_project_members m JOIN users u ON u.id=m.user_id AND u.tenant_id=m.tenant_id AND u.is_active=1 WHERE m.tenant_id=? AND m.state='accepted' AND m.project_id IN (${placeholders})`,
      )
        .bind(session.tenantId, ...ids)
        .all<{ project_id: string; user_id: string }>(),
    ])
    return ok({
      projects: rows.results.map((row) => ({
        ...projectFromRows(
          row,
          tasks.results.filter((t) => t.project_id === row.id),
          comments.results.filter((c) => c.project_id === row.id),
        ),
        capabilities: projectCapabilities(session, row.owner_user_id),
        workflow: {
          ...emptyWorkflow(),
          ...JSON.parse(row.workflow_json || '{}'),
          collaboratorIds: memberships.results
            .filter((m) => m.project_id === row.id)
            .map((m) => m.user_id),
        },
      })),
      hasMore: rows.results.length === 100,
    })
  }

  if (path === '/api/operations/projects' && method === 'POST') {
    if (session.role === 'assistant')
      return err('Assistants can only join invited projects', 403)
    let body: Record<string, unknown>
    try {
      body = await readBody(request)
    } catch (error) {
      return err((error as Error).message)
    }
    if ((body.workflow as ProjectWorkflow | undefined)?.collaboratorIds?.length)
      return err('Use project invitations to add teammates')
    let ownerId =
      typeof body.ownerUserId === 'string' ? body.ownerUserId : session.userId
    if (!reviewer && ownerId !== session.userId)
      return err('Agents can only create their own projects', 403)
    if (
      reviewer &&
      body.ownerUserId === undefined &&
      body.owner &&
      body.owner !== author
    ) {
      const matches = await env.DB.prepare(
        "SELECT id FROM users WHERE tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson') AND name=?",
      )
        .bind(session.tenantId, String(body.owner))
        .all<{ id: string }>()
      if (matches.results.length !== 1)
        return err('Select the project lead from workspace users')
      ownerId = matches.results[0].id
    }
    const lead = await env.DB.prepare(
      "SELECT id,name FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role IN ('admin','broker','salesperson')",
    )
      .bind(ownerId, session.tenantId)
      .first<{ id: string; name: string }>()
    if (!lead) return err('Select an active project lead in this workspace')
    body.owner = lead.name || ownerId
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) {
      return err('Project name is required', 400)
    }

    if (name.length > 200)
      return err('Project name must be 200 characters or fewer', 400)

    const clientNameError = validateBoundedString(
      body.clientName,
      'clientName',
      200,
    )
    if (clientNameError) return err(clientNameError, 400)

    const propertyAddressError = validateBoundedString(
      body.propertyAddress,
      'propertyAddress',
      400,
    )
    if (propertyAddressError) return err(propertyAddressError, 400)

    const ownerError = validateBoundedString(body.owner, 'owner', 120)
    if (ownerError) return err(ownerError, 400)

    const signedDateError = validateIsoDateString(body.signedDate, 'signedDate')
    if (signedDateError) return err(signedDateError, 400)

    const dueDateError = validateIsoDateString(body.dueDate, 'dueDate')
    if (dueDateError) return err(dueDateError, 400)

    if (body.currentStage !== undefined) {
      if (
        typeof body.currentStage !== 'string' ||
        !OPERATIONS_STAGE_OPTIONS.has(body.currentStage)
      ) {
        return err(
          `currentStage must be one of: ${Array.from(OPERATIONS_STAGE_OPTIONS).join(', ')}`,
          400,
        )
      }
    }

    if (body.status !== undefined) {
      if (
        typeof body.status !== 'string' ||
        !OPERATIONS_STATUS_OPTIONS.has(body.status)
      ) {
        return err(
          `status must be one of: ${Array.from(OPERATIONS_STATUS_OPTIONS).join(', ')}`,
          400,
        )
      }
    }

    if (body.completion !== undefined) {
      if (
        typeof body.completion !== 'number' ||
        !Number.isFinite(body.completion)
      ) {
        return err('completion must be a number between 0 and 100', 400)
      }
      if (body.completion < 0 || body.completion > 100) {
        return err('completion must be between 0 and 100', 400)
      }
    }

    const extraError = validateDetails(body)
    if (extraError) return err(extraError)
    const tasksError = validateOperationsTasks(body.tasks)
    if (tasksError) return err(tasksError, 400)

    const commentsError = validateOperationsComments(body.comments)
    if (commentsError) return err(commentsError, 400)

    if (body.useTemplate === true) {
      if (!body.signedDate || body.agreementConfirmed !== true)
        return err(
          'Confirm the signed agreement and its date before starting the preset',
        )
      body.tasks = buildProcedure(
        'Marketing Plan',
        String(body.signedDate),
        String(body.owner || author),
        [],
        String((body.workflow as ProjectWorkflow)?.launchDate || ''),
        { ...emptyWorkflow(), ...(body.workflow as Partial<ProjectWorkflow>) },
      )
    }
    const assetReferenceError = validateAssetReferences(
      body.tasks,
      (body.assets || []) as Array<{ id: string }>,
    )
    if (assetReferenceError) return err(assetReferenceError)
    const assignmentError = await projectAssignments(
      env,
      session,
      '',
      ownerId,
      body.tasks,
    )
    if (assignmentError) return err(assignmentError)
    let projectId = crypto.randomUUID()
    if (body.creation_request_id !== undefined) {
      if (
        typeof body.creation_request_id !== 'string' ||
        !/^[\w-]{10,80}$/.test(body.creation_request_id)
      )
        return err('Invalid project creation request ID')
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(
          `${session.tenantId}:${session.userId}:${body.creation_request_id}`,
        ),
      )
      projectId =
        'project-' +
        Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join('')
      const previous = await loadOperationsProject(
        env,
        session.tenantId,
        projectId,
      )
      if (previous) {
        if (!(await projectAccess(env, session, projectId)))
          return err('This creation request has already been completed', 409)
        return json(
          {
            success: true,
            project: await decorateProject(env, session, previous),
          },
          200,
        )
      }
    }
    const now = new Date().toISOString()
    const clientName =
      typeof body.clientName === 'string' ? body.clientName.trim() : ''
    const propertyAddress =
      typeof body.propertyAddress === 'string'
        ? body.propertyAddress.trim()
        : ''
    const dealId = typeof body.dealId === 'string' ? body.dealId.trim() : ''
    const listingId =
      typeof body.listingId === 'string' ? body.listingId.trim() : ''
    const crmContactId =
      typeof body.crmContactId === 'string' ? body.crmContactId.trim() : ''
    const owner =
      typeof body.owner === 'string' ? body.owner.trim() : 'Ops Team'
    const signedDate =
      typeof body.signedDate === 'string' ? body.signedDate : ''
    const currentStage =
      typeof body.currentStage === 'string'
        ? normalizeProjectStage(body.currentStage)
        : 'Listing Agreement Signed'
    const status = typeof body.status === 'string' ? body.status : 'Active'
    const dueDate = typeof body.dueDate === 'string' ? body.dueDate : ''
    const completion = Number(
      typeof body.completion === 'number' ? body.completion : 0,
    )
    const assetsJson = JSON.stringify(
      Array.isArray(body.assets) ? body.assets : [],
    )
    const initialVersion = 1

    const linkValidationError = await validateOperationsLinks(
      { dealId, crmContactId, listingId },
      read,
    )
    if (linkValidationError) {
      return err(linkValidationError.message, linkValidationError.status)
    }

    const statements = [
      env.DB.prepare(
        `INSERT INTO operations_projects (
          id,tenant_id,name,client_name,property_address,deal_id,listing_id,crm_contact_id,owner,signed_date,
          current_stage,status,due_date,completion,assets_json,version,created_at,updated_at,workflow_json,owner_user_id,created_by_user_id
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        projectId,
        session.tenantId,
        name,
        clientName || null,
        propertyAddress || null,
        dealId || null,
        listingId || null,
        crmContactId || null,
        owner,
        signedDate || null,
        currentStage,
        status,
        dueDate || null,
        completion,
        assetsJson,
        initialVersion,
        now,
        now,
        JSON.stringify(body.workflow || emptyWorkflow()),
        ownerId,
        session.userId,
      ),
    ]
    for (const value of (body.tasks || []) as Array<Record<string, unknown>>) {
      const task = taskFromInput(value)
      task.approvedBy = ''
      task.approvedAt = ''
      if (task.status === 'approved')
        return err('Approve new deliverables after creation')
      if (['approved', 'done'].includes(task.status) && task.requiresApproval)
        return err('New review tasks must be approved after creation')
      statements.push(
        env.DB.prepare(
          `INSERT INTO operations_project_tasks
            (id,tenant_id,project_id,title,owner,due_date,status,created_at,updated_at,details_json) VALUES(?,?,?,?,?,?,?,?,?,?)`,
        ).bind(
          task.id,
          session.tenantId,
          projectId,
          task.title,
          task.owner,
          task.dueDate || null,
          task.status,
          now,
          now,
          JSON.stringify(task),
        ),
      )
    }
    for (const value of (body.comments || []) as Array<
      Record<string, unknown>
    >) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO operations_project_comments(id,tenant_id,project_id,author,message,created_at,task_id,author_user_id) VALUES(?,?,?,?,?,?,?,?)`,
        ).bind(
          crypto.randomUUID(),
          session.tenantId,
          projectId,
          author,
          String(value.message),
          now,
          null,
          session.userId,
        ),
      )
    }
    await env.DB.batch(statements)

    const project = await loadOperationsProject(
      env,
      session.tenantId,
      projectId,
    )
    return json(
      {
        success: true,
        project: project ? await decorateProject(env, session, project) : null,
      },
      201,
    )
  }

  const fileResponse = await handleOperationsFiles(request, env, session)
  if (fileResponse) return fileResponse

  const projectMatch = path.match(/^\/api\/operations\/projects\/([^/]+)$/)
  if (projectMatch) {
    const projectId = decodeURIComponent(projectMatch[1])
    const access = await projectAccess(env, session, projectId)
    if (!access) return err('Project not found', 404)
    const capabilities = projectCapabilities(session, access.owner_user_id)

    if (method === 'GET') {
      const project = await loadOperationsProject(
        env,
        session.tenantId,
        projectId,
      )
      if (!project) return err('Project not found', 404)
      return ok({ project: await decorateProject(env, session, project) })
    }

    if (method === 'DELETE') {
      if (!reviewer)
        return err('Only an admin or broker can delete a project', 403)
      let body: Record<string, unknown>
      try {
        body = await readBody(request)
      } catch {
        return err('Type delete to confirm project deletion')
      }
      if (body.confirmation !== 'delete')
        return err('Type delete to confirm project deletion')
      if (!Number.isInteger(body.version) || Number(body.version) < 1)
        return err('A current project version is required')
      const existing = await env.DB.prepare(
        'SELECT id FROM operations_projects WHERE id=? AND tenant_id=?',
      )
        .bind(projectId, session.tenantId)
        .first()
      if (!existing) return err('Project not found', 404)
      const result = await env.DB.prepare(
        'DELETE FROM operations_projects WHERE id = ? AND tenant_id = ? AND version = ?',
      )
        .bind(projectId, session.tenantId, body.version)
        .run()
      if (!result.meta.changes)
        return err('Project changed. Reload it before deleting.', 409)
      await notifyProjectLive(env, session.tenantId, projectId)
      return ok({ success: true, deleted: true })
    }

    if (method === 'PUT') {
      let body: Record<string, unknown>
      try {
        body = await readBody(request)
      } catch (error) {
        return err((error as Error).message)
      }
      const existing = await loadOperationsProject(
        env,
        session.tenantId,
        projectId,
      )
      if (!existing) return err('Project not found', 404)
      const earlyProblem = validateDetails(body)
      if (earlyProblem) return err(earlyProblem)
      if (
        body.ownerUserId !== undefined &&
        body.ownerUserId !== existing.ownerUserId
      )
        return err('Use management ownership transfer', 403)
      if (
        body.createdByUserId !== undefined &&
        body.createdByUserId !== existing.createdByUserId
      )
        return err('Project creator cannot be changed', 403)
      if (body.owner !== undefined && body.owner !== existing.owner)
        return err('Use management ownership transfer', 403)
      const currentMembers = (await decorateProject(env, session, existing))
        .workflow.collaboratorIds
      const suppliedMembers = (body.workflow as ProjectWorkflow | undefined)
        ?.collaboratorIds
      if (
        suppliedMembers &&
        JSON.stringify([...suppliedMembers].sort()) !==
          JSON.stringify([...currentMembers].sort())
      )
        return err('Use project invitations to change the team', 403)
      if (body.workflow) {
        const { collaboratorIds: _ignored, ...workflow } =
          body.workflow as ProjectWorkflow
        body.workflow = workflow
      }
      if (!capabilities.manage) {
        for (const key of [
          'name',
          'clientName',
          'propertyAddress',
          'dealId',
          'listingId',
          'crmContactId',
          'signedDate',
          'currentStage',
          'status',
          'dueDate',
          'completion',
          'workflow',
        ] as const) {
          let previous: unknown = existing[key]
          if (key === 'workflow') {
            const { collaboratorIds: _ignored, ...workflow } = existing.workflow
            previous = workflow
          }
          if (
            body[key] !== undefined &&
            JSON.stringify(body[key]) !== JSON.stringify(previous)
          )
            return err(
              'Only the lead or management can change project settings',
              403,
            )
        }
      }
      if (!Number.isInteger(body.version) || Number(body.version) < 1)
        return err(
          'version is required for updates and must be a positive integer',
        )
      if (body.version !== existing.version)
        return err('Project version mismatch. Refresh and retry.', 409)
      const problem =
        validateDetails(body) ||
        validateOperationsTasks(body.tasks) ||
        validateOperationsComments(body.comments)
      if (problem) return err(problem)
      for (const [key, max] of [
        ['name', 200],
        ['clientName', 200],
        ['propertyAddress', 400],
        ['owner', 120],
      ] as const) {
        const error = validateBoundedString(body[key], key, max, key !== 'name')
        if (error) return err(error)
      }
      if (
        body.name !== undefined &&
        (typeof body.name !== 'string' || !body.name.trim())
      )
        return err('Project name cannot be blank')
      for (const key of ['signedDate', 'dueDate']) {
        const error = validateIsoDateString(body[key], key)
        if (error) return err(error)
      }
      if (
        body.currentStage !== undefined &&
        !OPERATIONS_STAGE_OPTIONS.has(String(body.currentStage))
      )
        return err('currentStage is invalid')
      if (
        body.status !== undefined &&
        !OPERATIONS_STATUS_OPTIONS.has(String(body.status))
      )
        return err('status is invalid')
      if (
        body.completion !== undefined &&
        (typeof body.completion !== 'number' ||
          !Number.isFinite(body.completion) ||
          body.completion < 0 ||
          body.completion > 100)
      )
        return err('completion must be between 0 and 100')
      const links = {
        dealId:
          body.dealId !== existing.dealId
            ? (body.dealId as string | undefined)
            : undefined,
        listingId:
          body.listingId !== existing.listingId
            ? (body.listingId as string | undefined)
            : undefined,
        crmContactId:
          body.crmContactId !== existing.crmContactId
            ? (body.crmContactId as string | undefined)
            : undefined,
      }
      const linkError = await validateOperationsLinks(
        {
          ...links,
          ...(links.dealId || links.listingId
            ? {
                dealId: (body.dealId ?? existing.dealId) as string,
                listingId: (body.listingId ?? existing.listingId) as string,
              }
            : {}),
        },
        read,
      )
      if (linkError) return err(linkError.message, linkError.status)
      const assignmentError = await projectAssignments(
        env,
        session,
        projectId,
        access.owner_user_id,
        body.tasks,
        existing.tasks,
      )
      if (assignmentError) return err(assignmentError)
      const assetReferenceError = validateAssetReferences(
        body.tasks || existing.tasks,
        (body.assets || existing.assets) as Array<{ id: string }>,
      )
      if (assetReferenceError) return err(assetReferenceError)
      const tasks = Array.isArray(body.tasks)
        ? body.tasks.map(taskFromInput)
        : (existing.tasks as ProjectTask[])
      if (
        !reviewer &&
        existing.tasks.some(
          (old) => old.requiresApproval && !tasks.some((t) => t.id === old.id),
        )
      )
        return err(
          'Only management can remove a deliverable requiring approval',
          403,
        )
      for (const task of tasks) {
        const old = existing.tasks.find((t) => t.id === task.id)
        if (
          !capabilities.manage &&
          (task.requiresApproval !== (old?.requiresApproval || false) ||
            task.approverId !== (old?.approverId || ''))
        )
          return err(
            'Only the lead or management can change review requirements',
            403,
          )
        if (old?.requiresApproval && !task.requiresApproval && !reviewer)
          return err(
            'Only a broker or admin can remove a required approval',
            403,
          )
        if (
          !reviewer &&
          task.requiresApproval &&
          task.approverId !== (old?.approverId || '')
        ) {
          return err(
            'Only a broker or admin can assign a reviewer for required approval',
            403,
          )
        }
        // Approval is tied to the deliverable version, not a client-supplied stamp.
        const changed =
          old &&
          [
            'title',
            'description',
            'caption',
            'platform',
            'assetIds',
            'requiresApproval',
            'approverId',
          ].some(
            (key) =>
              JSON.stringify(task[key as keyof ProjectTask]) !==
              JSON.stringify(old[key as keyof typeof old]),
          )
        const assetChanged =
          old &&
          Array.isArray(body.assets) &&
          task.assetIds.some(
            (id) =>
              taskAssetSnapshot([id], existing.assets) !==
              taskAssetSnapshot([id], body.assets as unknown[]),
          )
        task.approvedBy = old?.approvedBy || ''
        task.approvedAt = old?.approvedAt || ''
        if (changed || assetChanged) {
          task.approvedBy = ''
          task.approvedAt = ''
          if (
            ['approved', 'done'].includes(task.status) &&
            task.requiresApproval
          )
            task.status = 'in_review'
        }
        if (
          task.status === 'approved' &&
          old?.status !== 'approved' &&
          old?.status !== 'done'
        ) {
          if (
            session.role === 'assistant' ||
            (!reviewer && task.approverId !== session.userId)
          )
            return err(
              'Only the assigned approver or broker can approve this task',
              403,
            )
          task.approvedBy = session.userId
          task.approvedAt = new Date().toISOString()
        }
        if (task.requiresApproval && task.status === 'done' && !task.approvedBy)
          return err('Review and approve this deliverable before completing it')
        if (
          ['approved', 'done'].includes(task.status) &&
          task.blockedBy &&
          tasks.some((t) => t.id === task.blockedBy && t.status !== 'done')
        )
          return err('Complete the blocking task first')
        if (
          task.publicationStatus !== 'planned' &&
          (!task.publishDate ||
            !task.schedulerUrl ||
            (task.requiresApproval && !task.approvedBy))
        )
          return err(
            'Publication requires an approved deliverable, date, and scheduling or published link',
          )
      }
      if (
        ((body.currentStage ?? existing.currentStage) === 'Completed' ||
          (body.status ?? existing.status) === 'Complete') &&
        !['withdrawn', 'expired', 'cancelled'].includes(
          String(
            (body.workflow as ProjectWorkflow | undefined)?.result ??
              existing.workflow.result,
          ),
        ) &&
        tasks.some((t) => t.status !== 'done')
      )
        return err('Complete all deliverables before completing the project')
      const fields: Record<string, string> = {
        name: 'name',
        clientName: 'client_name',
        propertyAddress: 'property_address',
        dealId: 'deal_id',
        listingId: 'listing_id',
        crmContactId: 'crm_contact_id',
        owner: 'owner',
        signedDate: 'signed_date',
        currentStage: 'current_stage',
        status: 'status',
        dueDate: 'due_date',
        completion: 'completion',
      }
      const updates: string[] = []
      const values: (string | number | null)[] = []
      for (const [key, column] of Object.entries(fields))
        if (body[key] !== undefined) {
          updates.push(`${column}=?`)
          values.push(body[key] as string | number | null)
        }
      if (body.assets !== undefined) {
        updates.push('assets_json=?')
        values.push(JSON.stringify(body.assets))
      }
      if (body.workflow !== undefined) {
        updates.push('workflow_json=?')
        values.push(JSON.stringify(body.workflow))
      }
      if (
        !updates.length &&
        body.tasks === undefined &&
        body.comments === undefined
      )
        return ok({ project: await decorateProject(env, session, existing) })
      const commandId = crypto.randomUUID()
      const guard =
        'EXISTS(SELECT 1 FROM operations_projects WHERE id=? AND tenant_id=? AND version=? AND last_command_id=?)'
      const guardArgs = [
        projectId,
        session.tenantId,
        existing.version + 1,
        commandId,
      ]
      const visibility = projectVisibility(session)
      const statements = [
        env.DB.prepare(
          `UPDATE operations_projects SET ${[...updates, "updated_at=datetime('now')", 'version=version+1', 'last_command_id=?'].join(',')} WHERE id=? AND tenant_id=? AND version=? AND ${visibility.sql} AND EXISTS(SELECT 1 FROM users WHERE id=? AND tenant_id=? AND is_active=1 AND role=?)`,
        ).bind(
          ...values,
          commandId,
          projectId,
          session.tenantId,
          existing.version,
          ...visibility.args,
          session.userId,
          session.tenantId,
          session.role,
        ),
      ]
      if (Array.isArray(body.tasks) || body.assets !== undefined) {
        if (!internal.taskId) {
          const ids = tasks.map((t) => t.id)
          statements.push(
            env.DB.prepare(
              `DELETE FROM operations_project_tasks WHERE project_id=? AND tenant_id=? AND ${ids.length ? 'id NOT IN (SELECT value FROM json_each(?)) AND ' : ''}${guard}`,
            ).bind(
              projectId,
              session.tenantId,
              ...(ids.length ? [JSON.stringify(ids)] : []),
              ...guardArgs,
            ),
          )
        } else if (!tasks.some((t) => t.id === internal.taskId)) {
          statements.push(
            env.DB.prepare(
              `DELETE FROM operations_project_tasks WHERE id=? AND project_id=? AND tenant_id=? AND ${guard}`,
            ).bind(internal.taskId, projectId, session.tenantId, ...guardArgs),
          )
        }
        for (const task of tasks.filter(
          (t) => !internal.taskId || t.id === internal.taskId,
        )) {
          const occupied = await env.DB.prepare(
            'SELECT project_id,tenant_id FROM operations_project_tasks WHERE id=?',
          )
            .bind(task.id)
            .first<{ project_id: string; tenant_id: string }>()
          if (
            occupied &&
            (occupied.project_id !== projectId ||
              occupied.tenant_id !== session.tenantId)
          )
            return err('Task ID is unavailable')
          statements.push(
            env.DB.prepare(
              `INSERT INTO operations_project_tasks(id,tenant_id,project_id,title,owner,due_date,status,created_at,updated_at,details_json)
            SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${guard}
            ON CONFLICT(id) DO UPDATE SET title=excluded.title,owner=excluded.owner,due_date=excluded.due_date,status=excluded.status,updated_at=excluded.updated_at,details_json=excluded.details_json WHERE operations_project_tasks.project_id=excluded.project_id AND operations_project_tasks.tenant_id=excluded.tenant_id`,
            ).bind(
              task.id,
              session.tenantId,
              projectId,
              task.title,
              task.owner,
              task.dueDate || null,
              task.status,
              new Date().toISOString(),
              new Date().toISOString(),
              JSON.stringify(task),
              ...guardArgs,
            ),
          )
        }
      }
      if (internal.textState) {
        const text = internal.textState
        statements.push(
          env.DB.prepare(
            `INSERT INTO operations_task_text(task_id,tenant_id,project_id,generation,state,updated_at) SELECT ?,?,?,?,?,? WHERE ${guard} ON CONFLICT(task_id) DO UPDATE SET generation=excluded.generation,state=excluded.state,updated_at=excluded.updated_at`,
          ).bind(
            text.taskId,
            session.tenantId,
            projectId,
            text.generation,
            text.state,
            new Date().toISOString(),
            ...guardArgs,
          ),
        )
      }
      for (const task of tasks) {
        const previous = existing.tasks.find((t) => t.id === task.id)
        if (previous && previous.status !== task.status) {
          const changeTime = new Date().toISOString()
          statements.push(
            env.DB.prepare(
              `INSERT INTO operations_project_comments(id,tenant_id,project_id,author,message,created_at,task_id,author_user_id,kind)
            SELECT ?,?,?,?,?,?,?,?,'system' WHERE ${guard}`,
            ).bind(
              crypto.randomUUID(),
              session.tenantId,
              projectId,
              author,
              `Work status changed from ${previous.status} to ${task.status}.`,
              changeTime,
              task.id,
              session.userId,
              ...guardArgs,
            ),
          )
          statements.push(
            env.DB.prepare(
              `INSERT INTO operations_project_audit_events(id,tenant_id,project_id,task_id,actor_user_id,actor_name,event_type,summary,payload_json,created_at)
               SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${guard}`,
            ).bind(
              crypto.randomUUID(),
              session.tenantId,
              projectId,
              task.id,
              session.userId,
              author,
              'task_status_changed',
              `Changed "${task.title}" from ${previous.status.replace(/_/g, ' ')} to ${task.status.replace(/_/g, ' ')}`,
              JSON.stringify({ from: previous.status, to: task.status }),
              changeTime,
              ...guardArgs,
            ),
          )
        }
      }
      for (const [key, label] of [
        ['listingId', 'Listing'],
        ['dealId', 'Deal'],
        ['crmContactId', 'Primary client'],
      ] as const) {
        if (body[key] !== undefined && body[key] !== existing[key]) {
          const changeTime = new Date().toISOString()
          const summary = `${label} connection ${body[key] ? (existing[key] ? 'replaced' : 'added') : 'removed'}.`
          statements.push(
            env.DB.prepare(
              `INSERT INTO operations_project_comments(id,tenant_id,project_id,author,author_user_id,message,created_at,kind) SELECT ?,?,?,?,?,?,?,'system' WHERE ${guard}`,
            ).bind(
              crypto.randomUUID(),
              session.tenantId,
              projectId,
              author,
              session.userId,
              summary,
              changeTime,
              ...guardArgs,
            ),
          )
          statements.push(
            env.DB.prepare(
              `INSERT INTO operations_project_audit_events(id,tenant_id,project_id,task_id,actor_user_id,actor_name,event_type,summary,payload_json,created_at)
               SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${guard}`,
            ).bind(
              crypto.randomUUID(),
              session.tenantId,
              projectId,
              null,
              session.userId,
              author,
              'connection_changed',
              summary,
              JSON.stringify({ field: key }),
              changeTime,
              ...guardArgs,
            ),
          )
        }
      }
      // Comments are append-only. Existing history and authors cannot be rewritten by a stale client.
      for (const value of (body.comments || []) as Array<
        Record<string, unknown>
      >) {
        if (existing.comments.some((c) => c.id === value.id)) continue
        const taskId = typeof value.taskId === 'string' ? value.taskId : ''
        if (taskId && !tasks.some((t) => t.id === taskId))
          return err('Comment task does not belong to this project')
        const rawKind = typeof value.kind === 'string' ? value.kind : 'comment'
        const commentKind = ['comment', 'change_request', 'update_reply'].includes(
          rawKind,
        )
          ? rawKind
          : 'comment'
        const parentCommentId =
          typeof value.parentCommentId === 'string' &&
          value.parentCommentId.trim()
            ? value.parentCommentId.trim()
            : null
        if (parentCommentId) {
          if (commentKind === 'update_reply') {
            const parentUpdate = await env.DB.prepare(
              'SELECT id FROM operations_project_updates WHERE id=? AND project_id=? AND tenant_id=?',
            )
              .bind(parentCommentId, projectId, session.tenantId)
              .first()
            if (!parentUpdate)
              return err('Parent update does not belong to this project')
          } else if (
            !existing.comments.some((c) => c.id === parentCommentId)
          ) {
            return err('Parent comment does not belong to this project')
          }
        }
        statements.push(
          env.DB.prepare(
            `INSERT INTO operations_project_comments(id,tenant_id,project_id,author,message,created_at,task_id,author_user_id,parent_comment_id,kind)
              SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${guard}`,
          ).bind(
            typeof value.id === 'string' && /^[\w-]{1,120}$/.test(value.id)
              ? value.id
              : crypto.randomUUID(),
            session.tenantId,
            projectId,
            author,
            String(value.message),
            new Date().toISOString(),
            taskId || null,
            session.userId,
            parentCommentId,
            commentKind,
            ...guardArgs,
          ),
        )
      }
      const results = await env.DB.batch(statements)
      if (results[0].meta.changes !== 1)
        return err('Project version mismatch. Refresh and retry.', 409)
      if (!internal.textState)
        await notifyProjectLive(env, session.tenantId, projectId)
      return ok({
        project: await decorateProject(
          env,
          session,
          (await loadOperationsProject(env, session.tenantId, projectId))!,
        ),
      })
    }
  }

  return err('Operations endpoint not found', 404)
}
