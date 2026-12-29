import type { D1Database } from '@cloudflare/workers-types'
import type { AuthSession } from './auth'
import { can, roleAtLeast } from './permissions'
import type { HRScope } from '../../src/domain/hr-org'

export function emptyHRScope(): HRScope {
  return {
    kind: 'none',
    label: 'No HR Access',
    canReadPeople: false,
    canWriteProfile: false,
    canWriteCompliance: false,
    canWriteCoaching: false,
    canManageOrg: false,
    canReadWorkflows: false,
    canWriteWorkflows: false,
    canReadRecruiting: false,
    canWriteRecruiting: false,
    canInvite: false,
    canReadCompensation: false,
    canBulkEdit: false,
    canSyncRoster: false,
    managedOfficeIds: [],
    managedTeamIds: [],
  }
}

async function loadManagedOrgIds(
  db: D1Database,
  tenantId: string,
  userId: string
): Promise<{ managedOfficeIds: string[]; managedTeamIds: string[] }> {
  try {
    const [offices, ledTeams, memberTeams] = await Promise.all([
      db
        .prepare('SELECT id FROM hr_offices WHERE tenant_id = ? AND manager_user_id = ? AND is_active = 1')
        .bind(tenantId, userId)
        .all<{ id: string }>()
        .catch(() => ({ results: [] })),
      db
        .prepare("SELECT id FROM hr_teams WHERE tenant_id = ? AND team_leader_id = ? AND status = 'active'")
        .bind(tenantId, userId)
        .all<{ id: string }>()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT team_id AS id FROM hr_team_memberships
           WHERE tenant_id = ? AND user_id = ? AND membership_role IN ('team_leader', 'co_lead') AND left_at IS NULL`
        )
        .bind(tenantId, userId)
        .all<{ id: string }>()
        .catch(() => ({ results: [] })),
    ])
    const officeSet = new Set((offices.results || []).map((r) => r.id).filter(Boolean))
    const teamSet = new Set([
      ...(ledTeams.results || []).map((r) => r.id).filter(Boolean),
      ...(memberTeams.results || []).map((r) => r.id).filter(Boolean),
    ])
    return {
      managedOfficeIds: Array.from(officeSet),
      managedTeamIds: Array.from(teamSet),
    }
  } catch {
    return { managedOfficeIds: [], managedTeamIds: [] }
  }
}

export async function resolveHRScope(db: D1Database, session: AuthSession): Promise<HRScope> {
  // 1. Full brokerage HR access (admin or broker with hr:read)
  if (roleAtLeast(session.role, 'broker') && (await can(session.userId, session.role, 'hr', 'read', db))) {
    const canWrite = await can(session.userId, session.role, 'hr', 'write', db)
    return {
      kind: 'full',
      label: session.role === 'admin' ? 'Brokerage Admin' : 'Broker of Record',
      canReadPeople: true,
      canWriteProfile: canWrite,
      canWriteCompliance: canWrite,
      canWriteCoaching: canWrite,
      canManageOrg: canWrite,
      canReadWorkflows: true,
      canWriteWorkflows: canWrite,
      canReadRecruiting: true,
      canWriteRecruiting: canWrite,
      canInvite: canWrite,
      canReadCompensation: true,
      canBulkEdit: canWrite,
      canSyncRoster: canWrite,
      managedOfficeIds: [],
      managedTeamIds: [],
    }
  }

  // Only internal brokerage staff (salesperson / assistant) can hold delegated HR scopes
  if (!['salesperson', 'assistant'].includes(session.role)) {
    return emptyHRScope()
  }

  const [canRecruitRead, canRecruitWrite, canComplianceRead, canComplianceWrite, org] =
    await Promise.all([
      can(session.userId, session.role, 'hr.recruiting', 'read', db),
      can(session.userId, session.role, 'hr.recruiting', 'write', db),
      can(session.userId, session.role, 'hr.compliance', 'read', db),
      can(session.userId, session.role, 'hr.compliance', 'write', db),
      loadManagedOrgIds(db, session.tenantId, session.userId),
    ])

  const isBranchMgr = org.managedOfficeIds.length > 0
  const isTeamLead = org.managedTeamIds.length > 0

  if (!canRecruitRead && !canComplianceRead && !isBranchMgr && !isTeamLead) {
    return emptyHRScope()
  }

  // Brokerage-wide delegated Compliance Officer or Recruiter takes top precedence over narrower scopes
  const brokerageWidePeople = canComplianceRead || canRecruitRead
  const kind: HRScope['kind'] = canComplianceRead
    ? 'compliance'
    : canRecruitRead
      ? 'recruiter'
      : isBranchMgr
        ? 'branch_manager'
        : 'team_leader'

  const label =
    kind === 'compliance'
      ? 'Compliance Officer (Brokerage)'
      : kind === 'recruiter'
        ? 'Recruiter (Recruiting & Onboarding)'
        : kind === 'branch_manager'
          ? 'Branch Manager (Office-Scoped)'
          : 'Team Leader (Team-Scoped)'

  return {
    kind,
    label,
    canReadPeople: brokerageWidePeople || isBranchMgr || isTeamLead,
    canWriteProfile: false,
    canWriteCompliance: canComplianceWrite,
    canWriteCoaching: isBranchMgr || isTeamLead,
    canManageOrg: false,
    canReadWorkflows: brokerageWidePeople || isBranchMgr || isTeamLead,
    canWriteWorkflows: canComplianceWrite || canRecruitWrite || isBranchMgr || isTeamLead,
    canReadRecruiting: canRecruitRead || isBranchMgr,
    canWriteRecruiting: canRecruitWrite || isBranchMgr,
    canInvite: canRecruitWrite,
    canReadCompensation: false,
    canBulkEdit: canComplianceWrite || isBranchMgr,
    canSyncRoster: canComplianceWrite,
    managedOfficeIds: brokerageWidePeople ? [] : org.managedOfficeIds,
    managedTeamIds: brokerageWidePeople || isBranchMgr ? [] : org.managedTeamIds,
  }
}

/** Lightweight check used by /api/auth/me to decide whether Team & HR appears in navigation. */
export async function hasDelegatedHrAccess(
  db: D1Database,
  user: { id: string; tenant_id: string; role: string },
  permissions: Record<string, boolean>
): Promise<boolean> {
  if (['admin', 'broker'].includes(user.role)) return true
  if (
    permissions['hr:read'] ||
    permissions['hr.recruiting:read'] ||
    permissions['hr.compliance:read']
  ) {
    return true
  }
  if (!['salesperson', 'assistant'].includes(user.role)) return false
  const org = await loadManagedOrgIds(db, user.tenant_id, user.id)
  return org.managedOfficeIds.length > 0 || org.managedTeamIds.length > 0
}

/** Build a SQL filter restricting hr_member_profiles alias `p` to a scoped manager's offices/teams. */
export function hrScopePeopleFilter(
  scope: HRScope | undefined,
  alias = 'p'
): { clause: string | null; params: string[] } {
  if (!scope || scope.kind === 'full' || scope.kind === 'compliance' || scope.kind === 'recruiter') {
    return { clause: null, params: [] }
  }
  if (scope.kind === 'branch_manager' && scope.managedOfficeIds.length) {
    const placeholders = scope.managedOfficeIds.map(() => '?').join(',')
    return { clause: `${alias}.office_id IN (${placeholders})`, params: [...scope.managedOfficeIds] }
  }
  if (scope.kind === 'team_leader' && scope.managedTeamIds.length) {
    const placeholders = scope.managedTeamIds.map(() => '?').join(',')
    return {
      clause: `${alias}.primary_team_id IN (${placeholders})`,
      params: [...scope.managedTeamIds],
    }
  }
  return { clause: '1 = 0', params: [] }
}

/** Verify whether `targetUserId` falls within the actor's HRScope. */
export async function canAccessUserInScope(
  db: D1Database,
  tenantId: string,
  targetUserId: string,
  scope: HRScope
): Promise<boolean> {
  if (scope.kind === 'none') return false
  if (scope.kind === 'full' || scope.kind === 'compliance' || scope.kind === 'recruiter') {
    return true
  }
  const profile = await db
    .prepare('SELECT office_id, primary_team_id FROM hr_member_profiles WHERE tenant_id = ? AND user_id = ?')
    .bind(tenantId, targetUserId)
    .first<{ office_id: string | null; primary_team_id: string | null }>()
    .catch(() => null)
  if (!profile) return false
  if (scope.kind === 'branch_manager') {
    return Boolean(profile.office_id && scope.managedOfficeIds.includes(profile.office_id))
  }
  if (scope.kind === 'team_leader') {
    return Boolean(profile.primary_team_id && scope.managedTeamIds.includes(profile.primary_team_id))
  }
  return false
}
