import type {
  CommentKind,
  InboxItem,
  MyWorkItem,
  OperationsMember,
  PortfolioSummaryResponse,
  ProjectAsset,
  ProjectHealth,
  ProjectRecord,
  ProjectStage,
  ProjectTask,
  ProjectUpdate,
  PulseResponse,
  ReviewQueueItem,
  TaskStatus,
} from '@/domain/operations'
import {
  emptyWorkflow,
  newTask,
  normalizeProjectHealth,
  normalizeProjectStage,
} from '@/domain/operations'

export class OperationsError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

export async function operationsRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`/api/operations${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  const json = await response.json().catch(() => null)
  if (!response.ok || !json?.success)
    throw new OperationsError(
      json?.error || `Request failed (${response.status})`,
      response.status,
    )
  return (json.data || json) as T
}

export function normalizeProject(project: ProjectRecord): ProjectRecord {
  return {
    ...project,
    currentStage: normalizeProjectStage(project.currentStage),
    health: normalizeProjectHealth(project.health),
    workflow: { ...emptyWorkflow(), ...project.workflow },
    assets: (project.assets || []).map((asset) => ({
      ...asset,
      tags: asset.tags || [],
    })),
    comments: project.comments || [],
    updates: project.updates || [],
    auditEvents: project.auditEvents || [],
    tasks: (project.tasks || []).map((task) => ({
      ...newTask(),
      ...task,
      phase: normalizeProjectStage(task.phase),
    })),
  }
}

export async function loadProjects(
  filters: { agentId?: string; scope?: string } = {},
) {
  const query = new URLSearchParams()
  if (filters.agentId) query.set('agentId', filters.agentId)
  if (filters.scope) query.set('scope', filters.scope)
  const projects: ProjectRecord[] = []
  for (let page = 0; ; page++) {
    const result = await operationsRequest<{
      projects: ProjectRecord[]
      hasMore: boolean
    }>(`/projects?page=${page}&${query}`)
    projects.push(...result.projects.map(normalizeProject))
    if (!result.hasMore) return projects
  }
}

export interface ProjectSummaryFilters {
  scope?: string
  agentId?: string
  status?: string
  stage?: string
  health?: string
  q?: string
  sort?: 'risk' | 'updated' | 'due' | 'name'
  limit?: number
  offset?: number
}

export async function loadProjectSummaries(
  filters: ProjectSummaryFilters = {},
): Promise<PortfolioSummaryResponse> {
  const query = new URLSearchParams({ view: 'summary' })
  if (filters.scope) query.set('scope', filters.scope)
  if (filters.agentId) query.set('agentId', filters.agentId)
  if (filters.status) query.set('status', filters.status)
  if (filters.stage) query.set('stage', filters.stage)
  if (filters.health) query.set('health', filters.health)
  if (filters.q) query.set('q', filters.q)
  if (filters.sort) query.set('sort', filters.sort)
  if (filters.limit !== undefined) query.set('limit', String(filters.limit))
  if (filters.offset !== undefined) query.set('offset', String(filters.offset))
  return operationsRequest<PortfolioSummaryResponse>(`/projects?${query}`)
}

export async function loadReviewQueue(): Promise<ReviewQueueItem[]> {
  const result = await operationsRequest<{ items: ReviewQueueItem[] }>(
    '/review-queue',
  )
  return result.items || []
}

export async function loadMyWork(): Promise<MyWorkItem[]> {
  const result = await operationsRequest<{ items: MyWorkItem[] }>('/my-work')
  return result.items || []
}

export async function loadPulse(): Promise<PulseResponse> {
  return operationsRequest<PulseResponse>('/pulse')
}

export async function loadInbox(): Promise<InboxItem[]> {
  const result = await operationsRequest<{ items: InboxItem[] }>('/inbox')
  return result.items || []
}

export async function postProjectUpdate(
  projectId: string,
  health: ProjectHealth,
  summary: string,
): Promise<ProjectUpdate> {
  const result = await operationsRequest<{ update: ProjectUpdate }>(
    `/projects/${encodeURIComponent(projectId)}/updates`,
    {
      method: 'POST',
      body: JSON.stringify({ health, summary }),
    },
  )
  return result.update
}

export async function decideTaskReview(
  projectId: string,
  taskId: string,
  decision: 'approve' | 'send_back',
  expected: ProjectTask,
  expectedAssets: ProjectAsset[],
  reason = '',
): Promise<ProjectRecord> {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/decision`,
    {
      method: 'POST',
      body: JSON.stringify({
        decision,
        reason,
        expected,
        expectedAssets,
      }),
    },
  )
  return normalizeProject(result.project)
}

export async function bulkUpdateTasks(
  projectId: string,
  taskIds: string[],
  patch: {
    status?: TaskStatus
    ownerId?: string
    owner?: string
    dueDate?: string
    phase?: ProjectStage
  },
): Promise<ProjectRecord> {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(projectId)}/tasks/bulk`,
    {
      method: 'PATCH',
      body: JSON.stringify({ taskIds, patch }),
    },
  )
  return normalizeProject(result.project)
}

export async function toggleCommentResolved(
  projectId: string,
  commentId: string,
  resolved: boolean,
): Promise<ProjectRecord> {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(projectId)}/comments/${encodeURIComponent(commentId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ resolved }),
    },
  )
  return normalizeProject(result.project)
}

export async function loadProject(id: string) {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(id)}`,
  )
  return normalizeProject(result.project)
}

export async function saveProject(project: ProjectRecord) {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(project.id)}`,
    { method: 'PUT', body: JSON.stringify(project) },
  )
  return normalizeProject(result.project)
}

export async function deleteProject(
  project: ProjectRecord,
  confirmation: string,
) {
  return operationsRequest(`/projects/${encodeURIComponent(project.id)}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmation, version: project.version }),
  })
}

export const loadMembers = (projectId?: string) =>
  operationsRequest<OperationsMember[]>(
    `/members${projectId ? '?projectId=' + encodeURIComponent(projectId) : ''}`,
  )

export async function uploadAsset(projectId: string, file: File) {
  if (file.size > 20 * 1024 * 1024)
    throw new Error(
      'Files must be 20 MB or smaller. Link larger videos from the listing vault.',
    )
  const result = await operationsRequest<{ asset: ProjectAsset }>(
    `/projects/${projectId}/files`,
    {
      method: 'POST',
      headers: {
        'Content-Type': file.type,
        'X-File-Name': file.name.replace(/[^\x20-\x7E]/g, '_'),
      },
      body: file,
    },
  )
  return result.asset
}

export function downloadContentPlan(project: ProjectRecord) {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
  const rows = [
    [
      'Title',
      'Platform',
      'Due date',
      'Post date',
      'Caption',
      'Status',
      'Posting status',
      'File links',
      'Post link',
    ],
    ...project.tasks
      .filter((t) => t.presetKey.startsWith('content:') || t.platform)
      .map((t: ProjectTask) => [
        t.title,
        t.platform,
        t.dueDate,
        t.publishDate,
        t.caption,
        t.status,
        t.publicationStatus,
        project.assets
          .filter((a) => t.assetIds.includes(a.id))
          .map((a) => a.url)
          .join(' '),
        t.schedulerUrl,
      ]),
  ]
  const url = URL.createObjectURL(
    new Blob(
      [
        '\uFEFF' +
          rows
            .map((row) =>
              row
                .map((v) => escape(/^[=+\-@]/.test(v) ? `'${v}` : v))
                .join(','),
            )
            .join('\r\n'),
      ],
      { type: 'text/csv;charset=utf-8' },
    ),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `${project.id}-social-plan.csv`
  link.click()
  URL.revokeObjectURL(url)
}

const taskFields = [
  'title',
  'owner',
  'ownerId',
  'dueDate',
  'status',
  'phase',
  'description',
  'caption',
  'approverId',
  'requiresApproval',
  'blockedBy',
  'assetIds',
  'presetKey',
  'platform',
  'publishDate',
  'publicationStatus',
  'schedulerUrl',
] as const

export async function saveTask(
  projectId: string,
  task: ProjectTask,
  expected: ProjectTask | null,
  sharedFields: string[] = [],
  expectedAssets: ProjectAsset[] = [],
) {
  const changes: Record<string, unknown> = {}
  for (const key of taskFields)
    if (
      !sharedFields.includes(key) &&
      (!expected || JSON.stringify(task[key]) !== JSON.stringify(expected[key]))
    )
      changes[key] = task[key]
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(projectId)}/tasks${expected ? '/' + encodeURIComponent(task.id) : ''}`,
    {
      method: expected ? 'PATCH' : 'POST',
      body: JSON.stringify({
        taskId: task.id,
        changes,
        expected,
        expectedAssets,
      }),
    },
  )
  return normalizeProject(result.project)
}

export async function removeTask(projectId: string, task: ProjectTask) {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(task.id)}`,
    { method: 'DELETE', body: JSON.stringify({ expected: task }) },
  )
  return normalizeProject(result.project)
}

export async function appendComment(
  projectId: string,
  message: string,
  taskId = '',
  options?: { parentCommentId?: string; kind?: CommentKind },
) {
  const result = await operationsRequest<{ project: ProjectRecord }>(
    `/projects/${encodeURIComponent(projectId)}/comments`,
    {
      method: 'POST',
      body: JSON.stringify({
        id: crypto.randomUUID(),
        message,
        taskId,
        ...(options?.parentCommentId
          ? { parentCommentId: options.parentCommentId }
          : {}),
        ...(options?.kind ? { kind: options.kind } : {}),
      }),
    },
  )
  return normalizeProject(result.project)
}
