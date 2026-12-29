import type { Env } from '../index'
import type { AuthSession } from './auth'
import {
  dateOnly,
  isMlsTask,
  isOverdue,
  isSystemComment,
  newTask,
  normalizeProjectHealth,
  normalizeProjectStage,
  projectHeroPhoto,
  shiftDate,
  taskAssetSnapshot,
  taskBlocker,
  type CommentKind,
  type InboxItem,
  type MyWorkItem,
  type ProjectAsset,
  type ProjectAuditEvent,
  type ProjectComment,
  type ProjectHealth,
  type ProjectInvitation,
  type ProjectRecord,
  type ProjectStage,
  type ProjectStatus,
  type ProjectSummary,
  type ProjectTask,
  type ProjectUpdate,
  type PulseUpdateItem,
  type ReviewQueueItem,
  type StaleProjectItem,
  type TaskStatus,
} from '../../src/domain/operations'
import {
  operationsManager,
  projectAccess,
  projectAssignments,
  projectCapabilities,
  projectVisibility,
} from './operations-access'
import { readOperationsBody } from './operations-body'
import { notifyProjectLive } from './operations-live'
import type { ProjectLoad, ProjectSave } from './operations-task-commands'
import {
  OPERATIONS_STAGE_OPTIONS,
  validateIsoDateString,
} from './operations-validation'

const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
const ok = (data: unknown) => json({ success: true, data })
const err = (error: string, status = 400) =>
  json({ success: false, error }, status)

const VALID_HEALTH = new Set<ProjectHealth>([
  'on_track',
  'needs_attention',
  'behind',
])
const VALID_TASK_STATUS = new Set<TaskStatus>([
  'todo',
  'in_progress',
  'in_review',
  'changes_required',
  'approved',
  'done',
])
const REVIEW_FIELDS = [
  'title',
  'description',
  'caption',
  'platform',
  'assetIds',
  'requiresApproval',
  'approverId',
] as const

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

function todayNy(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function parseJsonObject<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback
  } catch {
    return fallback
  }
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function parseTaskRow(row: {
  id: string
  title: string
  owner: string | null
  due_date: string | null
  status: string | null
  details_json: string | null
}): ProjectTask {
  const details = parseJsonObject<Partial<ProjectTask>>(row.details_json, {})
  return {
    ...newTask(),
    ...details,
    id: row.id,
    title: row.title,
    owner: row.owner || details.owner || 'Ops Team',
    dueDate: row.due_date || '',
    status: (row.status as TaskStatus) || 'todo',
    phase: normalizeProjectStage(details.phase || 'Marketing'),
  }
}

export function mapUpdateRow(row: {
  id: string
  project_id: string
  author_user_id: string | null
  author_name: string
  health: string
  summary: string
  metrics_json: string | null
  created_at: string
}): ProjectUpdate {
  const metrics = parseJsonObject(row.metrics_json, {
    doneTasks: 0,
    totalTasks: 0,
    overdueCount: 0,
    reviewCount: 0,
    currentStage: 'Listing Agreement Signed' as ProjectStage,
  })
  return {
    id: row.id,
    projectId: row.project_id,
    authorUserId: row.author_user_id || undefined,
    authorName: row.author_name,
    health: normalizeProjectHealth(row.health),
    summary: row.summary,
    metrics: {
      doneTasks: Number(metrics.doneTasks || 0),
      totalTasks: Number(metrics.totalTasks || 0),
      overdueCount: Number(metrics.overdueCount || 0),
      reviewCount: Number(metrics.reviewCount || 0),
      currentStage: normalizeProjectStage(
        metrics.currentStage || 'Listing Agreement Signed',
      ),
    },
    createdAt: row.created_at,
  }
}

export function mapAuditRow(row: {
  id: string
  project_id: string
  task_id: string | null
  actor_user_id: string | null
  actor_name: string
  event_type: string
  summary: string
  payload_json: string | null
  created_at: string
}): ProjectAuditEvent {
  return {
    id: row.id,
    projectId: row.project_id,
    taskId: row.task_id || undefined,
    actorUserId: row.actor_user_id || undefined,
    actorName: row.actor_name,
    eventType: row.event_type,
    summary: row.summary,
    payload: parseJsonObject<Record<string, unknown>>(row.payload_json, {}),
    createdAt: row.created_at,
  }
}

export async function recordAuditEvent(
  env: Env,
  params: {
    tenantId: string
    projectId: string
    taskId?: string | null
    actorUserId: string
    actorName: string
    eventType: string
    summary: string
    payload?: Record<string, unknown>
  },
) {
  await env.DB.prepare(
    `INSERT INTO operations_project_audit_events(id,tenant_id,project_id,task_id,actor_user_id,actor_name,event_type,summary,payload_json,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
  )
    .bind(
      crypto.randomUUID(),
      params.tenantId,
      params.projectId,
      params.taskId || null,
      params.actorUserId,
      params.actorName,
      params.eventType,
      params.summary,
      JSON.stringify(params.payload || {}),
      new Date().toISOString(),
    )
    .run()
}

type VisibleProjectRow = {
  id: string
  name: string
  client_name: string | null
  property_address: string | null
  deal_id: string | null
  listing_id: string | null
  crm_contact_id: string | null
  owner: string | null
  owner_user_id: string | null
  signed_date: string | null
  current_stage: string | null
  status: string | null
  due_date: string | null
  completion: number | null
  assets_json: string | null
  health: string | null
  last_update_at: string | null
  version: number | null
  updated_at: string
  created_at: string
}

type RawTaskWithProject = {
  id: string
  project_id: string
  title: string
  owner: string | null
  due_date: string | null
  status: string | null
  details_json: string | null
  updated_at: string
}

const STALE_UPDATE_DAYS = 7

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return null
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000))
}

function isProjectActive(status: string | null | undefined): boolean {
  return !['Complete', 'Paused'].includes(status || 'Active')
}

export async function handleOperationsCommandCenter(
  request: Request,
  env: Env,
  session: AuthSession,
  author: string,
  load: ProjectLoad,
  save: ProjectSave,
): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method
  const reviewer = operationsManager(session)

  // 1. High-volume portfolio summary endpoint: GET /api/operations/projects?view=summary
  if (
    path === '/api/operations/projects' &&
    method === 'GET' &&
    url.searchParams.get('view') === 'summary'
  ) {
    const params = url.searchParams
    const scope = params.get('scope') || 'all'
    if (!['all', 'mine', 'shared', 'unresolved'].includes(scope))
      return err('Invalid project scope')
    const agentId = params.get('agentId') || ''
    const statusFilter = params.get('status') || 'active'
    const stageFilter = params.get('stage') || ''
    const healthFilter = params.get('health') || ''
    const q = (params.get('q') || '').trim().toLowerCase()
    const sort = params.get('sort') || 'risk'
    const limit = Math.min(
      200,
      Math.max(1, Number(params.get('limit') || 50) || 50),
    )
    const offset = Math.max(0, Number(params.get('offset') || 0) || 0)

    const visibility = projectVisibility(session, 'p')
    const conds = ['p.tenant_id=?', visibility.sql]
    const args: (string | number)[] = [session.tenantId, ...visibility.args]
    if (agentId) {
      conds.push('p.owner_user_id=?')
      args.push(agentId)
    }
    if (scope === 'mine') {
      conds.push('p.owner_user_id=?')
      args.push(session.userId)
    }
    if (scope === 'shared') {
      conds.push('(p.owner_user_id IS NULL OR p.owner_user_id!=?)')
      args.push(session.userId)
    }
    if (scope === 'unresolved') {
      conds.push('p.owner_user_id IS NULL')
    }
    const whereSql = conds.join(' AND ')
    const nowIso = new Date().toISOString()

    const [projectRows, taskRows, updateRows, memberCountRows] =
      await Promise.all([
        env.DB.prepare(
          `SELECT p.id,p.name,p.client_name,p.property_address,p.deal_id,p.listing_id,p.crm_contact_id,
                  p.owner,p.owner_user_id,p.signed_date,p.current_stage,p.status,p.due_date,p.completion,
                  p.assets_json,p.health,p.last_update_at,p.version,p.updated_at,p.created_at
           FROM operations_projects p
           WHERE ${whereSql}
           ORDER BY p.updated_at DESC, p.id`,
        )
          .bind(...args)
          .all<VisibleProjectRow>(),
        env.DB.prepare(
          `SELECT t.id,t.project_id,t.title,t.owner,t.due_date,t.status,t.details_json,t.updated_at
           FROM operations_project_tasks t
           JOIN operations_projects p ON p.id=t.project_id AND p.tenant_id=t.tenant_id
           WHERE ${whereSql}
           ORDER BY t.due_date, t.created_at`,
        )
          .bind(...args)
          .all<RawTaskWithProject>(),
        env.DB.prepare(
          `SELECT u.*
           FROM operations_project_updates u
           JOIN (
             SELECT project_id, MAX(created_at) AS max_at
             FROM operations_project_updates
             WHERE tenant_id=?
             GROUP BY project_id
           ) latest ON latest.project_id=u.project_id AND latest.max_at=u.created_at
           WHERE u.tenant_id=?`,
        )
          .bind(session.tenantId, session.tenantId)
          .all<{
            id: string
            project_id: string
            author_user_id: string | null
            author_name: string
            health: string
            summary: string
            metrics_json: string | null
            created_at: string
          }>(),
        env.DB.prepare(
          `SELECT m.project_id,
                  SUM(CASE WHEN m.state='accepted' THEN 1 ELSE 0 END) AS accepted_count,
                  SUM(CASE WHEN m.state='pending' AND m.expires_at > ? THEN 1 ELSE 0 END) AS pending_count
           FROM operations_project_members m
           WHERE m.tenant_id=?
           GROUP BY m.project_id`,
        )
          .bind(nowIso, session.tenantId)
          .all<{
            project_id: string
            accepted_count: number
            pending_count: number
          }>(),
      ])

    const tasksByProject = new Map<string, ProjectTask[]>()
    for (const row of taskRows.results) {
      const list = tasksByProject.get(row.project_id) || []
      list.push(parseTaskRow(row))
      tasksByProject.set(row.project_id, list)
    }

    const latestUpdateByProject = new Map<string, ProjectUpdate>()
    for (const row of updateRows.results) {
      latestUpdateByProject.set(row.project_id, mapUpdateRow(row))
    }

    const memberCounts = new Map<
      string,
      { accepted: number; pending: number }
    >()
    for (const row of memberCountRows.results) {
      memberCounts.set(row.project_id, {
        accepted: Number(row.accepted_count || 0),
        pending: Number(row.pending_count || 0),
      })
    }

    const today = todayNy()
    const mlsSoonLimit = shiftDate(today, 2)

    let activeProjects = 0
    let needsAttention = 0
    let overdueTasks = 0
    let waitingReview = 0
    let dueToday = 0
    let returnedToMe = 0
    let unresolvedOwnerCount = 0
    let staleCount = 0

    const summaries: ProjectSummary[] = projectRows.results.map((row) => {
      const tasks = tasksByProject.get(row.id) || []
      const assets = parseJsonArray<ProjectAsset>(row.assets_json)
      const totalTasks = tasks.length
      const doneTasks = tasks.filter((t) => t.status === 'done').length
      const openTasks = tasks.filter((t) => t.status !== 'done')
      const overdueCount = openTasks.filter((t) => isOverdue(t, today)).length
      const reviewCount = openTasks.filter((t) => t.status === 'in_review').length
      const changesRequestedCount = openTasks.filter(
        (t) => t.status === 'changes_required',
      ).length
      const blockedCount = openTasks.filter((t) => !!taskBlocker(t, tasks)).length
      const mlsOpen = openTasks.filter((t) => isMlsTask(t))
      const mlsOverdueCount = mlsOpen.filter((t) => isOverdue(t, today)).length
      const mlsUrgentCount = mlsOpen.filter(
        (t) => !!t.dueDate && dateOnly(t.dueDate) <= mlsSoonLimit,
      ).length

      const nextOpen = [...openTasks].sort((a, b) =>
        (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
      )[0]
      const latestUpdate = latestUpdateByProject.get(row.id) || null
      const lastUpdateAt = latestUpdate?.createdAt || row.last_update_at || null
      const ageDays = daysSince(lastUpdateAt)
      const active = isProjectActive(row.status)
      const isStaleUpdate =
        active && (ageDays === null || ageDays >= STALE_UPDATE_DAYS)
      const explicitHealth = normalizeProjectHealth(
        latestUpdate?.health || row.health,
      )
      const effectiveHealth: ProjectHealth =
        explicitHealth !== 'on_track'
          ? explicitHealth
          : mlsOverdueCount > 0
            ? 'behind'
            : overdueCount > 0 || changesRequestedCount > 0
              ? 'needs_attention'
              : 'on_track'

      if (!row.owner_user_id) unresolvedOwnerCount++
      if (active) {
        activeProjects++
        if (effectiveHealth !== 'on_track') needsAttention++
        if (isStaleUpdate) staleCount++
        overdueTasks += overdueCount
        for (const t of openTasks) {
          if (
            t.status === 'in_review' &&
            session.role !== 'assistant' &&
            (reviewer || t.approverId === session.userId)
          ) {
            waitingReview++
          }
          const assignedToMe =
            t.ownerId === session.userId || (!t.ownerId && t.owner === author)
          if (assignedToMe && dateOnly(t.dueDate) === today) dueToday++
          if (assignedToMe && t.status === 'changes_required') returnedToMe++
        }
      }

      const teamCounts = memberCounts.get(row.id) || { accepted: 0, pending: 0 }
      const completion = totalTasks
        ? Math.round((doneTasks / totalTasks) * 100)
        : Number(row.completion || 0)

      return {
        id: row.id,
        name: row.name,
        propertyAddress: row.property_address || '',
        clientName: row.client_name || '',
        owner: row.owner || '',
        ownerUserId: row.owner_user_id || '',
        status: (row.status as ProjectStatus) || 'Active',
        currentStage: normalizeProjectStage(
          row.current_stage || 'Listing Agreement Signed',
        ),
        health: effectiveHealth,
        lastUpdateAt,
        isStaleUpdate,
        signedDate: row.signed_date || '',
        dueDate: row.due_date || '',
        completion,
        listingId: row.listing_id || '',
        dealId: row.deal_id || '',
        crmContactId: row.crm_contact_id || '',
        heroPhotoUrl: projectHeroPhoto(assets),
        totalTasks,
        doneTasks,
        openTasks: openTasks.length,
        overdueCount,
        reviewCount,
        changesRequestedCount,
        blockedCount,
        mlsUrgentCount,
        mlsOverdueCount,
        acceptedTeamCount: teamCounts.accepted,
        pendingInvitesCount: teamCounts.pending,
        nextTask: nextOpen
          ? {
              id: nextOpen.id,
              title: nextOpen.title,
              dueDate: nextOpen.dueDate,
              status: nextOpen.status,
              owner: nextOpen.owner,
            }
          : null,
        latestUpdate,
        updatedAt: row.updated_at,
        capabilities: projectCapabilities(session, row.owner_user_id),
      }
    })

    const filtered = summaries.filter((p) => {
      if (statusFilter === 'active' && p.status === 'Complete') return false
      if (
        statusFilter !== 'active' &&
        statusFilter !== 'all' &&
        p.status !== statusFilter
      )
        return false
      if (stageFilter && p.currentStage !== stageFilter) return false
      if (healthFilter === 'needs_attention') {
        if (p.health === 'on_track' && p.overdueCount === 0 && p.reviewCount === 0)
          return false
      } else if (healthFilter === 'mls_soon') {
        if (p.mlsUrgentCount === 0) return false
      } else if (healthFilter === 'stale') {
        if (!p.isStaleUpdate) return false
      } else if (healthFilter === 'behind' || healthFilter === 'on_track') {
        if (p.health !== healthFilter) return false
      }
      if (q) {
        const hay =
          `${p.name} ${p.propertyAddress} ${p.clientName} ${p.owner} ${p.currentStage}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    const healthRank = (h: ProjectHealth) =>
      h === 'behind' ? 0 : h === 'needs_attention' ? 1 : 2

    filtered.sort((a, b) => {
      if (sort === 'name') {
        return (a.propertyAddress || a.name).localeCompare(
          b.propertyAddress || b.name,
        )
      }
      if (sort === 'due') {
        return (a.dueDate || '9999').localeCompare(b.dueDate || '9999')
      }
      if (sort === 'updated') {
        return b.updatedAt.localeCompare(a.updatedAt)
      }
      // Default 'risk': Behind -> MLS overdue -> overdue -> waiting review -> updated_at
      return (
        healthRank(a.health) - healthRank(b.health) ||
        b.mlsOverdueCount - a.mlsOverdueCount ||
        b.overdueCount - a.overdueCount ||
        b.reviewCount - a.reviewCount ||
        b.updatedAt.localeCompare(a.updatedAt)
      )
    })

    const pageSlice = filtered.slice(offset, offset + limit)
    return ok({
      projects: pageSlice,
      total: filtered.length,
      hasMore: offset + pageSlice.length < filtered.length,
      nextOffset: offset + pageSlice.length,
      stats: {
        activeProjects,
        needsAttention,
        overdueTasks,
        waitingReview,
        dueToday,
        returnedToMe,
        unresolvedOwnerCount,
        staleCount,
      },
    })
  }

  // 2. Quick Review Queue: GET /api/operations/review-queue
  if (path === '/api/operations/review-queue' && method === 'GET') {
    if (session.role === 'assistant') return ok({ items: [] })
    const visibility = projectVisibility(session, 'p')
    const [taskRows, commentRows] = await Promise.all([
      env.DB.prepare(
        `SELECT t.id,t.project_id,t.title,t.owner,t.due_date,t.status,t.details_json,t.updated_at,
                p.name AS project_name,p.property_address,p.client_name,p.owner AS project_owner,
                p.version AS project_version,p.assets_json AS project_assets_json
         FROM operations_project_tasks t
         JOIN operations_projects p ON p.id=t.project_id AND p.tenant_id=t.tenant_id
         WHERE p.tenant_id=? AND ${visibility.sql}
           AND p.status NOT IN ('Complete','Paused')
           AND t.status='in_review'
         ORDER BY t.due_date, t.updated_at ASC`,
      )
        .bind(session.tenantId, ...visibility.args)
        .all<
          RawTaskWithProject & {
            project_name: string
            property_address: string | null
            client_name: string | null
            project_owner: string | null
            project_version: number
            project_assets_json: string | null
          }
        >(),
      env.DB.prepare(
        `SELECT c.*
         FROM operations_project_comments c
         JOIN operations_projects p ON p.id=c.project_id AND p.tenant_id=c.tenant_id
         WHERE p.tenant_id=? AND ${visibility.sql} AND c.task_id IS NOT NULL
         ORDER BY c.created_at ASC`,
      )
        .bind(session.tenantId, ...visibility.args)
        .all<{
          id: string
          project_id: string
          task_id: string | null
          author: string
          author_user_id: string | null
          message: string
          created_at: string
          parent_comment_id: string | null
          kind: string | null
          resolved_at: string | null
          resolved_by_user_id: string | null
          resolution_comment_id: string | null
        }>(),
    ])

    const commentsByTask = new Map<string, ProjectComment[]>()
    for (const c of commentRows.results) {
      if (!c.task_id) continue
      const mapped: ProjectComment = {
        id: c.id,
        taskId: c.task_id,
        author: c.author,
        authorId: c.author_user_id || undefined,
        message: c.message,
        createdAt: c.created_at,
        parentCommentId: c.parent_comment_id || undefined,
        kind: (c.kind as CommentKind) || 'comment',
        resolvedAt: c.resolved_at || undefined,
        resolvedByUserId: c.resolved_by_user_id || undefined,
        resolutionCommentId: c.resolution_comment_id || undefined,
      }
      if (isSystemComment(mapped)) continue
      const key = `${c.project_id}:${c.task_id}`
      const list = commentsByTask.get(key) || []
      list.push(mapped)
      commentsByTask.set(key, list)
    }

    const today = todayNy()
    const items: ReviewQueueItem[] = []
    for (const row of taskRows.results) {
      const task = parseTaskRow(row)
      if (!reviewer && task.approverId !== session.userId) continue
      const comments = commentsByTask.get(`${row.project_id}:${task.id}`) || []
      items.push({
        projectId: row.project_id,
        projectName: row.project_name,
        propertyAddress: row.property_address || '',
        clientName: row.client_name || '',
        projectOwner: row.project_owner || '',
        projectVersion: Number(row.project_version || 1),
        projectAssets: parseJsonArray<ProjectAsset>(row.project_assets_json),
        task,
        waitingSince: row.updated_at,
        isMls: isMlsTask(task),
        isOverdue: isOverdue(task, today),
        comments,
        unresolvedChanges: comments.filter(
          (c) => c.kind === 'change_request' && !c.resolvedAt,
        ).length,
      })
    }

    items.sort(
      (a, b) =>
        Number(b.isMls) - Number(a.isMls) ||
        Number(b.isOverdue) - Number(a.isOverdue) ||
        (a.task.dueDate || '9999').localeCompare(b.task.dueDate || '9999') ||
        a.waitingSince.localeCompare(b.waitingSince),
    )

    return ok({ items })
  }

  // 3. My Tasks (pre-bucketed): GET /api/operations/my-work
  if (path === '/api/operations/my-work' && method === 'GET') {
    const visibility = projectVisibility(session, 'p')
    const taskRows = await env.DB.prepare(
      `SELECT t.id,t.project_id,t.title,t.owner,t.due_date,t.status,t.details_json,t.updated_at,
              p.name AS project_name,p.property_address,p.current_stage,p.health
       FROM operations_project_tasks t
       JOIN operations_projects p ON p.id=t.project_id AND p.tenant_id=t.tenant_id
       WHERE p.tenant_id=? AND ${visibility.sql}
         AND p.status NOT IN ('Complete','Paused')
       ORDER BY t.due_date, t.created_at`,
    )
      .bind(session.tenantId, ...visibility.args)
      .all<
        RawTaskWithProject & {
          project_name: string
          property_address: string | null
          current_stage: string | null
          health: string | null
        }
      >()

    const tasksByProject = new Map<string, ProjectTask[]>()
    for (const row of taskRows.results) {
      const list = tasksByProject.get(row.project_id) || []
      list.push(parseTaskRow(row))
      tasksByProject.set(row.project_id, list)
    }

    const today = todayNy()
    const weekEnd = shiftDate(today, 7)
    const items: MyWorkItem[] = []

    for (const row of taskRows.results) {
      const task = parseTaskRow(row)
      if (task.status === 'done') continue
      const assignedToMe =
        task.ownerId === session.userId || (!task.ownerId && task.owner === author)
      if (!assignedToMe) continue
      const due = dateOnly(task.dueDate)
      let bucket: MyWorkItem['bucket'] = 'later'
      if (task.status === 'changes_required') bucket = 'returned'
      else if (due && due < today) bucket = 'overdue'
      else if (due === today) bucket = 'today'
      else if (due && due <= weekEnd) bucket = 'week'

      const projectTasks = tasksByProject.get(row.project_id) || []
      const blockerTitle = taskBlocker(task, projectTasks)
      items.push({
        projectId: row.project_id,
        projectName: row.project_name,
        propertyAddress: row.property_address || '',
        projectStage: normalizeProjectStage(
          row.current_stage || 'Listing Agreement Signed',
        ),
        projectHealth: normalizeProjectHealth(row.health),
        task,
        bucket,
        isBlocked: !!blockerTitle,
        blockerTitle,
      })
    }

    const bucketOrder: Record<MyWorkItem['bucket'], number> = {
      returned: 0,
      overdue: 1,
      today: 2,
      week: 3,
      later: 4,
    }
    items.sort(
      (a, b) =>
        bucketOrder[a.bucket] - bucketOrder[b.bucket] ||
        (a.task.dueDate || '9999').localeCompare(b.task.dueDate || '9999'),
    )
    return ok({ items })
  }

  // 4. Latest Updates / Pulse feed: GET /api/operations/pulse
  if (path === '/api/operations/pulse' && method === 'GET') {
    const visibility = projectVisibility(session, 'p')
    const [updateRows, replyRows, activeRows] = await Promise.all([
      env.DB.prepare(
        `SELECT u.*, p.name AS project_name, p.property_address, p.current_stage, p.owner AS project_owner, p.assets_json
         FROM operations_project_updates u
         JOIN operations_projects p ON p.id=u.project_id AND p.tenant_id=u.tenant_id
         WHERE p.tenant_id=? AND ${visibility.sql}
         ORDER BY u.created_at DESC
         LIMIT 40`,
      )
        .bind(session.tenantId, ...visibility.args)
        .all<{
          id: string
          project_id: string
          author_user_id: string | null
          author_name: string
          health: string
          summary: string
          metrics_json: string | null
          created_at: string
          project_name: string
          property_address: string | null
          current_stage: string | null
          project_owner: string | null
          assets_json: string | null
        }>(),
      env.DB.prepare(
        `SELECT c.*
         FROM operations_project_comments c
         JOIN operations_projects p ON p.id=c.project_id AND p.tenant_id=c.tenant_id
         WHERE p.tenant_id=? AND ${visibility.sql} AND c.kind='update_reply'
         ORDER BY c.created_at ASC`,
      )
        .bind(session.tenantId, ...visibility.args)
        .all<{
          id: string
          project_id: string
          task_id: string | null
          author: string
          author_user_id: string | null
          message: string
          created_at: string
          parent_comment_id: string | null
          kind: string | null
        }>(),
      env.DB.prepare(
        `SELECT p.id, p.name, p.property_address, p.owner, p.current_stage, p.last_update_at
         FROM operations_projects p
         WHERE p.tenant_id=? AND ${visibility.sql} AND p.status NOT IN ('Complete','Paused')
         ORDER BY p.last_update_at ASC, p.updated_at ASC`,
      )
        .bind(session.tenantId, ...visibility.args)
        .all<{
          id: string
          name: string
          property_address: string | null
          owner: string | null
          current_stage: string | null
          last_update_at: string | null
        }>(),
    ])

    const repliesByUpdate = new Map<string, ProjectComment[]>()
    for (const r of replyRows.results) {
      if (!r.parent_comment_id) continue
      const list = repliesByUpdate.get(r.parent_comment_id) || []
      list.push({
        id: r.id,
        author: r.author,
        authorId: r.author_user_id || undefined,
        message: r.message,
        createdAt: r.created_at,
        parentCommentId: r.parent_comment_id,
        kind: 'update_reply',
      })
      repliesByUpdate.set(r.parent_comment_id, list)
    }

    const updates: PulseUpdateItem[] = updateRows.results.map((row) => ({
      ...mapUpdateRow(row),
      projectName: row.project_name,
      propertyAddress: row.property_address || '',
      projectStage: normalizeProjectStage(
        row.current_stage || 'Listing Agreement Signed',
      ),
      projectOwner: row.project_owner || '',
      heroPhotoUrl: projectHeroPhoto(
        parseJsonArray<ProjectAsset>(row.assets_json),
      ),
      replies: repliesByUpdate.get(row.id) || [],
    }))

    const staleProjects: StaleProjectItem[] = []
    for (const p of activeRows.results) {
      const days = daysSince(p.last_update_at)
      if (days === null || days >= STALE_UPDATE_DAYS) {
        staleProjects.push({
          id: p.id,
          name: p.name,
          propertyAddress: p.property_address || '',
          owner: p.owner || '',
          currentStage: normalizeProjectStage(
            p.current_stage || 'Listing Agreement Signed',
          ),
          lastUpdateAt: p.last_update_at,
          daysSinceUpdate: days,
        })
      }
    }

    return ok({ updates, staleProjects })
  }

  // 5. High-Signal Action Inbox: GET /api/operations/inbox
  if (path === '/api/operations/inbox' && method === 'GET') {
    const visibility = projectVisibility(session, 'p')
    const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString()

    const [taskRows, inviteRows, alertUpdates] = await Promise.all([
      env.DB.prepare(
        `SELECT t.id,t.project_id,t.title,t.owner,t.due_date,t.status,t.details_json,t.updated_at,
                p.name AS project_name,p.property_address
         FROM operations_project_tasks t
         JOIN operations_projects p ON p.id=t.project_id AND p.tenant_id=t.tenant_id
         WHERE p.tenant_id=? AND ${visibility.sql}
           AND p.status NOT IN ('Complete','Paused')
           AND t.status IN ('in_review','changes_required')
         ORDER BY t.updated_at DESC`,
      )
        .bind(session.tenantId, ...visibility.args)
        .all<
          RawTaskWithProject & {
            project_name: string
            property_address: string | null
          }
        >(),
      env.DB.prepare(
        `SELECT m.project_id AS projectId,p.name AS projectName,u.name AS invitedBy,m.revision,m.expires_at AS expiresAt,m.invited_at AS invitedAt,p.property_address
         FROM operations_project_members m
         JOIN operations_projects p ON p.id=m.project_id AND p.tenant_id=m.tenant_id
         LEFT JOIN users u ON u.id=m.invited_by AND u.tenant_id=m.tenant_id
         WHERE m.tenant_id=? AND m.user_id=? AND m.state='pending'
           AND m.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
         ORDER BY m.invited_at DESC`,
      )
        .bind(session.tenantId, session.userId)
        .all<
          ProjectInvitation & {
            invitedAt: string
            property_address: string | null
          }
        >(),
      env.DB.prepare(
        `SELECT u.*, p.name AS project_name, p.property_address
         FROM operations_project_updates u
         JOIN operations_projects p ON p.id=u.project_id AND p.tenant_id=u.tenant_id
         WHERE p.tenant_id=? AND ${visibility.sql}
           AND u.health IN ('needs_attention','behind')
           AND u.created_at >= ?
         ORDER BY u.created_at DESC
         LIMIT 20`,
      )
        .bind(session.tenantId, ...visibility.args, cutoff)
        .all<{
          id: string
          project_id: string
          author_name: string
          health: string
          summary: string
          created_at: string
          project_name: string
          property_address: string | null
        }>(),
    ])

    const items: InboxItem[] = []

    for (const inv of inviteRows.results) {
      items.push({
        id: `invite:${inv.projectId}:${inv.revision}`,
        kind: 'invitation',
        projectId: inv.projectId,
        projectName: inv.projectName,
        propertyAddress: inv.property_address || '',
        title: `You're invited to ${inv.property_address || inv.projectName}`,
        subtitle: `Invited by ${inv.invitedBy || 'a teammate'}`,
        actorName: inv.invitedBy || 'Teammate',
        createdAt: inv.invitedAt || new Date().toISOString(),
        urgent: true,
        invitation: {
          projectId: inv.projectId,
          projectName: inv.projectName,
          invitedBy: inv.invitedBy,
          expiresAt: inv.expiresAt,
          revision: inv.revision,
        },
      })
    }

    for (const row of taskRows.results) {
      const task = parseTaskRow(row)
      if (
        task.status === 'changes_required' &&
        (task.ownerId === session.userId || (!task.ownerId && task.owner === author))
      ) {
        items.push({
          id: `returned:${row.project_id}:${task.id}`,
          kind: 'returned',
          projectId: row.project_id,
          projectName: row.project_name,
          propertyAddress: row.property_address || '',
          taskId: task.id,
          title: task.title,
          subtitle: 'Sent back for changes',
          actorName: task.owner || author,
          createdAt: row.updated_at,
          urgent: true,
        })
      } else if (
        task.status === 'in_review' &&
        session.role !== 'assistant' &&
        (reviewer || task.approverId === session.userId)
      ) {
        items.push({
          id: `review:${row.project_id}:${task.id}`,
          kind: 'review',
          projectId: row.project_id,
          projectName: row.project_name,
          propertyAddress: row.property_address || '',
          taskId: task.id,
          title: task.title,
          subtitle: `Waiting for your approval · ${task.owner || 'Unassigned'}`,
          actorName: task.owner || 'Team',
          createdAt: row.updated_at,
          urgent: isMlsTask(task),
        })
      }
    }

    for (const u of alertUpdates.results) {
      const health = normalizeProjectHealth(u.health)
      items.push({
        id: `update:${u.id}`,
        kind: 'alert_update',
        projectId: u.project_id,
        projectName: u.project_name,
        propertyAddress: u.property_address || '',
        title: u.summary,
        subtitle:
          health === 'behind' ? 'Marked Behind' : 'Marked Needs attention',
        actorName: u.author_name,
        createdAt: u.created_at,
        urgent: health === 'behind',
        health,
      })
    }

    items.sort(
      (a, b) =>
        Number(b.urgent) - Number(a.urgent) ||
        b.createdAt.localeCompare(a.createdAt),
    )

    return ok({ items })
  }

  // 6. Project Updates: GET / POST /api/operations/projects/:id/updates
  const updatesMatch = path.match(
    /^\/api\/operations\/projects\/([\w-]+)\/updates$/,
  )
  if (updatesMatch) {
    const projectId = decodeURIComponent(updatesMatch[1])
    const access = await projectAccess(env, session, projectId)
    if (!access) return err('Project not found', 404)

    if (method === 'GET') {
      const [updatesRes, auditRes] = await Promise.all([
        env.DB.prepare(
          'SELECT * FROM operations_project_updates WHERE project_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 50',
        )
          .bind(projectId, session.tenantId)
          .all<{
            id: string
            project_id: string
            author_user_id: string | null
            author_name: string
            health: string
            summary: string
            metrics_json: string | null
            created_at: string
          }>(),
        env.DB.prepare(
          'SELECT * FROM operations_project_audit_events WHERE project_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 100',
        )
          .bind(projectId, session.tenantId)
          .all<{
            id: string
            project_id: string
            task_id: string | null
            actor_user_id: string | null
            actor_name: string
            event_type: string
            summary: string
            payload_json: string | null
            created_at: string
          }>(),
      ])
      return ok({
        updates: updatesRes.results.map(mapUpdateRow),
        auditEvents: auditRes.results.map(mapAuditRow),
      })
    }

    if (method === 'POST') {
      let body: Record<string, unknown>
      try {
        body = await readOperationsBody(request)
      } catch (e) {
        return err((e as Error).message)
      }
      const health = String(body.health || 'on_track') as ProjectHealth
      if (!VALID_HEALTH.has(health))
        return err('Status must be On track, Needs attention, or Behind')
      const summary =
        typeof body.summary === 'string' ? body.summary.trim() : ''
      if (!summary) return err('Write a short update message first')
      if (summary.length > 2000)
        return err('Update message must be 2,000 characters or fewer')

      const project = await load(projectId)
      if (!project) return err('Project not found', 404)
      const today = todayNy()
      const metrics = {
        doneTasks: project.tasks.filter((t) => t.status === 'done').length,
        totalTasks: project.tasks.length,
        overdueCount: project.tasks.filter((t) => isOverdue(t, today)).length,
        reviewCount: project.tasks.filter((t) => t.status === 'in_review')
          .length,
        currentStage: project.currentStage,
      }
      const updateId = crypto.randomUUID()
      const now = new Date().toISOString()
      const healthLabel =
        health === 'on_track'
          ? 'On track'
          : health === 'needs_attention'
            ? 'Needs attention'
            : 'Behind'

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO operations_project_updates(id,tenant_id,project_id,author_user_id,author_name,health,summary,metrics_json,created_at)
           VALUES(?,?,?,?,?,?,?,?,?)`,
        ).bind(
          updateId,
          session.tenantId,
          projectId,
          session.userId,
          author,
          health,
          summary,
          JSON.stringify(metrics),
          now,
        ),
        env.DB.prepare(
          `UPDATE operations_projects SET health=?, last_update_at=?, updated_at=? WHERE id=? AND tenant_id=?`,
        ).bind(health, now, now, projectId, session.tenantId),
        env.DB.prepare(
          `INSERT INTO operations_project_audit_events(id,tenant_id,project_id,task_id,actor_user_id,actor_name,event_type,summary,payload_json,created_at)
           VALUES(?,?,?,?,?,?,?,?,?,?)`,
        ).bind(
          crypto.randomUUID(),
          session.tenantId,
          projectId,
          null,
          session.userId,
          author,
          'project_update',
          `Posted status update (${healthLabel}): ${summary.slice(0, 120)}`,
          JSON.stringify({ updateId, health }),
          now,
        ),
      ])

      await notifyProjectLive(env, session.tenantId, projectId)
      return json(
        {
          success: true,
          data: {
            update: {
              id: updateId,
              projectId,
              authorUserId: session.userId,
              authorName: author,
              health,
              summary,
              metrics,
              createdAt: now,
            } satisfies ProjectUpdate,
          },
        },
        201,
      )
    }
    return err('Method not allowed', 405)
  }

  // 7. Resolve / Reopen Comment Thread: PATCH /api/operations/projects/:id/comments/:commentId
  const commentResolveMatch = path.match(
    /^\/api\/operations\/projects\/([\w-]+)\/comments\/([\w:-]+)$/,
  )
  if (commentResolveMatch && method === 'PATCH') {
    const projectId = decodeURIComponent(commentResolveMatch[1])
    const commentId = decodeURIComponent(commentResolveMatch[2])
    if (!(await projectAccess(env, session, projectId)))
      return err('Project not found', 404)
    let body: Record<string, unknown>
    try {
      body = await readOperationsBody(request)
    } catch (e) {
      return err((e as Error).message)
    }
    const existing = await env.DB.prepare(
      'SELECT id, task_id, resolved_at FROM operations_project_comments WHERE id=? AND project_id=? AND tenant_id=?',
    )
      .bind(commentId, projectId, session.tenantId)
      .first<{
        id: string
        task_id: string | null
        resolved_at: string | null
      }>()
    if (!existing) return err('Comment not found', 404)
    const resolved = Boolean(body.resolved)
    const now = new Date().toISOString()
    const resolutionCommentId =
      typeof body.resolutionCommentId === 'string'
        ? body.resolutionCommentId
        : null

    await env.DB.batch([
      env.DB.prepare(
        `UPDATE operations_project_comments
         SET resolved_at=?, resolved_by_user_id=?, resolution_comment_id=?
         WHERE id=? AND project_id=? AND tenant_id=?`,
      ).bind(
        resolved ? now : null,
        resolved ? session.userId : null,
        resolved ? resolutionCommentId : null,
        commentId,
        projectId,
        session.tenantId,
      ),
      env.DB.prepare(
        `INSERT INTO operations_project_audit_events(id,tenant_id,project_id,task_id,actor_user_id,actor_name,event_type,summary,payload_json,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
      ).bind(
        crypto.randomUUID(),
        session.tenantId,
        projectId,
        existing.task_id,
        session.userId,
        author,
        resolved ? 'thread_resolved' : 'thread_reopened',
        resolved ? 'Marked note thread resolved' : 'Reopened note thread',
        JSON.stringify({ commentId }),
        now,
      ),
    ])
    await notifyProjectLive(env, session.tenantId, projectId)
    const project = await load(projectId)
    return ok({ project })
  }

  // 8. Bulk Task Patch: PATCH /api/operations/projects/:id/tasks/bulk
  const bulkMatch = path.match(
    /^\/api\/operations\/projects\/([\w-]+)\/tasks\/bulk$/,
  )
  if (bulkMatch && method === 'PATCH') {
    const projectId = decodeURIComponent(bulkMatch[1])
    const access = await projectAccess(env, session, projectId)
    if (!access) return err('Project not found', 404)

    let body: Record<string, unknown>
    try {
      body = await readOperationsBody(request)
    } catch (e) {
      return err((e as Error).message)
    }
    const taskIds = Array.isArray(body.taskIds)
      ? body.taskIds.filter((id): id is string => typeof id === 'string' && !!id)
      : []
    const uniqueIds = [...new Set(taskIds)]
    if (!uniqueIds.length) return err('Select at least one task')
    if (uniqueIds.length > 100)
      return err('Update at most 100 tasks at one time')

    const patch = body.patch
    if (!patch || typeof patch !== 'object' || Array.isArray(patch))
      return err('Changes to apply are required')
    const p = patch as Record<string, unknown>
    const allowedKeys = new Set(['status', 'ownerId', 'owner', 'dueDate', 'phase'])
    if (Object.keys(p).some((k) => !allowedKeys.has(k)))
      return err('Unsupported field in bulk update')
    if (!Object.keys(p).length) return err('Choose at least one change to apply')

    if (p.status !== undefined && !VALID_TASK_STATUS.has(p.status as TaskStatus))
      return err('Invalid task status')
    if (p.dueDate !== undefined) {
      const dateErr = validateIsoDateString(p.dueDate, 'dueDate')
      if (dateErr) return err(dateErr)
    }
    if (p.phase !== undefined && !OPERATIONS_STAGE_OPTIONS.has(String(p.phase)))
      return err('Invalid project stage')

    let resolvedOwnerName: string | undefined
    if (p.ownerId !== undefined) {
      const ownerId = String(p.ownerId || '')
      if (ownerId) {
        const userRow = await env.DB.prepare(
          'SELECT id,name FROM users WHERE id=? AND tenant_id=? AND is_active=1',
        )
          .bind(ownerId, session.tenantId)
          .first<{ id: string; name: string }>()
        if (!userRow) return err('Select an active teammate in this workspace')
        resolvedOwnerName = userRow.name || ownerId
      } else {
        resolvedOwnerName = ''
      }
    }

    for (let attempt = 0; attempt < 4; attempt++) {
      const project = await load(projectId)
      if (!project) return err('Project not found', 404)
      const idSet = new Set(uniqueIds)
      const matched = project.tasks.filter((t) => idSet.has(t.id))
      if (matched.length !== uniqueIds.length)
        return err('One or more selected tasks were removed. Refresh and retry.', 409)

      const updatedTasks = project.tasks.map((t) => {
        if (!idSet.has(t.id)) return t
        const next: ProjectTask = { ...t }
        if (p.status !== undefined) next.status = p.status as TaskStatus
        if (p.ownerId !== undefined) {
          next.ownerId = String(p.ownerId || '')
          next.owner =
            resolvedOwnerName !== undefined
              ? resolvedOwnerName
              : String(p.owner || '')
        } else if (p.owner !== undefined) {
          next.owner = String(p.owner || '')
        }
        if (p.dueDate !== undefined) next.dueDate = String(p.dueDate || '')
        if (p.phase !== undefined)
          next.phase = normalizeProjectStage(String(p.phase))
        return next
      })

      const assignErr = await projectAssignments(
        env,
        session,
        projectId,
        access.owner_user_id,
        updatedTasks,
        project.tasks,
      )
      if (assignErr) return err(assignErr)

      const response = await save(
        projectId,
        { version: project.version, tasks: updatedTasks },
        { actor: session },
      )
      if (response.status === 409) continue
      if (response.ok) {
        const parts: string[] = []
        if (p.status !== undefined) parts.push(`status → ${p.status}`)
        if (p.ownerId !== undefined)
          parts.push(`assigned to ${resolvedOwnerName || 'Unassigned'}`)
        if (p.dueDate !== undefined)
          parts.push(`due date → ${p.dueDate || 'cleared'}`)
        if (p.phase !== undefined) parts.push(`stage → ${p.phase}`)
        await recordAuditEvent(env, {
          tenantId: session.tenantId,
          projectId,
          actorUserId: session.userId,
          actorName: author,
          eventType: 'tasks_bulk_updated',
          summary: `Updated ${uniqueIds.length} task${uniqueIds.length === 1 ? '' : 's'} (${parts.join(', ')})`,
          payload: { taskIds: uniqueIds, patch: p },
        })
        const refreshed = await load(projectId)
        if (refreshed) {
          const payload = (await response.json()) as {
            data?: { project?: ProjectRecord }
          }
          return ok({
            project: {
              ...(payload.data?.project || refreshed),
              auditEvents: refreshed.auditEvents,
            },
          })
        }
      }
      return response
    }
    return err('The project is busy. Please retry your bulk update.', 409)
  }

  // 9. Atomic Review Decision: POST /api/operations/projects/:id/tasks/:taskId/decision
  const decisionMatch = path.match(
    /^\/api\/operations\/projects\/([\w-]+)\/tasks\/([\w:-]+)\/decision$/,
  )
  if (decisionMatch && method === 'POST') {
    const projectId = decodeURIComponent(decisionMatch[1])
    const taskId = decodeURIComponent(decisionMatch[2])
    if (!(await projectAccess(env, session, projectId)))
      return err('Project not found', 404)
    if (session.role === 'assistant')
      return err('Assistants cannot approve or send back tasks for review', 403)

    let body: Record<string, unknown>
    try {
      body = await readOperationsBody(request)
    } catch (e) {
      return err((e as Error).message)
    }
    const decision = String(body.decision || '')
    if (decision !== 'approve' && decision !== 'send_back')
      return err('Decision must be approve or send_back')

    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (decision === 'send_back' && reason.length < 3)
      return err('Please write a short reason when sending a task back')
    if (reason.length > 2000)
      return err('Reason must be 2,000 characters or fewer')

    const expected = body.expected as Record<string, unknown> | undefined
    const expectedAssets = body.expectedAssets as ProjectAsset[] | undefined

    for (let attempt = 0; attempt < 4; attempt++) {
      const project = await load(projectId)
      if (!project) return err('Project not found', 404)
      const old = project.tasks.find((t) => t.id === taskId)
      if (!old) return err('Task not found', 404)
      if (!reviewer && old.approverId !== session.userId)
        return err(
          'Only the assigned reviewer or a broker/admin can review this task',
          403,
        )

      if (decision === 'approve') {
        if (
          expected &&
          REVIEW_FIELDS.some(
            (key) => !same(old[key], expected[key]),
          )
        ) {
          return err(
            'This task was edited while you were reviewing it. Refresh to check the latest changes before approving.',
            409,
          )
        }
        if (
          Array.isArray(expectedAssets) &&
          taskAssetSnapshot(old.assetIds, expectedAssets) !==
            taskAssetSnapshot(old.assetIds, project.assets)
        ) {
          return err(
            'An attached file changed while you were reviewing. Refresh to check the latest file before approving.',
            409,
          )
        }
      }

      const nextStatus: TaskStatus =
        decision === 'approve' ? 'approved' : 'changes_required'
      const updatedTasks = project.tasks.map((t) =>
        t.id === taskId ? { ...t, status: nextStatus } : t,
      )
      const commentId = crypto.randomUUID()
      const commentsPayload =
        decision === 'send_back'
          ? [
              {
                id: commentId,
                taskId,
                message: reason,
                kind: 'change_request',
              },
            ]
          : reason
            ? [
                {
                  id: commentId,
                  taskId,
                  message: reason,
                  kind: 'comment',
                },
              ]
            : undefined

      const response = await save(
        projectId,
        {
          version: project.version,
          tasks: updatedTasks,
          ...(commentsPayload ? { comments: commentsPayload } : {}),
        },
        { actor: session, taskId },
      )
      if (response.status === 409) continue
      if (response.ok) {
        await recordAuditEvent(env, {
          tenantId: session.tenantId,
          projectId,
          taskId,
          actorUserId: session.userId,
          actorName: author,
          eventType:
            decision === 'approve' ? 'task_approved' : 'task_changes_requested',
          summary:
            decision === 'approve'
              ? `Approved "${old.title}"`
              : `Sent back "${old.title}": ${reason.slice(0, 140)}`,
          payload: { decision, reason: reason || undefined },
        })
        const refreshed = await load(projectId)
        if (refreshed) {
          const payload = (await response.json()) as {
            data?: { project?: ProjectRecord }
          }
          return ok({
            project: {
              ...(payload.data?.project || refreshed),
              auditEvents: refreshed.auditEvents,
            },
          })
        }
      }
      return response
    }
    return err('The project is busy. Please retry your review decision.', 409)
  }

  return null
}
