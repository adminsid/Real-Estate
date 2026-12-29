import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import type {
  OperationsMember,
  ProjectRecord,
  ProjectTeamMember,
} from '@/domain/operations'
import { operationsRequest } from './operations-api'
import { MemberIdentity } from './MemberIdentity'
import { useOperationsDialog } from './useOperationsDialog'

type Team = {
  members: ProjectTeamMember[]
  candidates: OperationsMember[]
  canManage: boolean
  canTransfer: boolean
}
export function ProjectTeam({
  project,
  onClose,
  onChanged,
}: {
  project: ProjectRecord
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const { user } = useAuth()
  const [team, setTeam] = useState<Team | null>(null)
  const [inviteId, setInviteId] = useState(''),
    [leadId, setLeadId] = useState('')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const dialog = useOperationsDialog(onClose, busy)
  const path = `/projects/${encodeURIComponent(project.id)}/team`
  useEffect(() => {
    const controller = new AbortController()
    void operationsRequest<Team>(path, { signal: controller.signal })
      .then(setTeam)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [path])
  async function action(command: string, userId: string, revision?: number) {
    setBusy(true)
    setError('')
    try {
      await operationsRequest(`${path}/${command}`, {
        method: 'POST',
        body: JSON.stringify({ userId, revision }),
      })
      // Close before reloading so ownership transfer/leave cannot retain an editable stale project.
      onClose()
      await onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const candidates =
    team?.candidates.filter(
      (m) =>
        m.id !== project.ownerUserId &&
        !team.members.some(
          (member) =>
            member.id === m.id &&
            ['accepted', 'pending'].includes(member.state),
        ),
    ) || []
  return (
    <div className="ops-overlay">
      <section
        className="ops-modal"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="team-title"
      >
        <div className="ops-section-heading">
          <h2 id="team-title">Project team</h2>
          <button aria-label="Close team" disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <p className="ops-hint">
          Teammates can work on deliverables, assets and comments after
          accepting an invitation. The lead manages project settings. Admins and
          brokers have oversight.
        </p>
        <div className="ops-team-row">
          <MemberIdentity
            id={project.ownerUserId}
            name={project.owner || 'Ownership review required'}
            members={team?.candidates}
          />
          <span className="ops-pill">Project lead</span>
        </div>
        {!team && !error && <p role="status">Loading team…</p>}
        {team?.members
          .filter((m) => !['declined', 'revoked'].includes(m.state))
          .map((m) => (
            <div className="ops-team-row" key={m.id}>
              <MemberIdentity id={m.id} name={m.name} members={team.members} />
              <span className="ops-pill">
                {m.state === 'accepted'
                  ? 'Contributor'
                  : m.state === 'pending'
                    ? 'Invitation pending'
                    : 'Invitation expired'}
              </span>
              {(team.canManage ||
                (m.id === user?.id && m.state === 'accepted')) && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(
                      team.canManage ? 'remove' : 'leave',
                      m.id,
                      m.revision,
                    )
                  }
                >
                  {m.id === user?.id && !team.canManage
                    ? 'Leave project'
                    : m.state === 'accepted'
                      ? 'Remove'
                      : 'Cancel invitation'}
                </button>
              )}
            </div>
          ))}
        {team?.canManage && (
          <fieldset disabled={busy}>
            <label>
              Invite teammate
              <select
                aria-label="Invite teammate"
                value={inviteId}
                onChange={(e) => setInviteId(e.target.value)}
              >
                <option value="">Select workspace member</option>
                {candidates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {m.role === 'salesperson' ? 'Agent' : m.role}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="ops-primary"
              disabled={!inviteId}
              onClick={() => void action('invite', inviteId)}
            >
              Send invitation
            </button>
            <p className="ops-hint">
              Invitations expire after seven days. Assistants join only through
              an accepted invitation.
            </p>
          </fieldset>
        )}
        {team?.canTransfer && (
          <details className="ops-detail-group">
            <summary>Change project lead</summary>
            <fieldset disabled={busy}>
              <label>
                New lead
                <select
                  aria-label="New lead"
                  value={leadId}
                  onChange={(e) => setLeadId(e.target.value)}
                >
                  <option value="">Select responsible agent</option>
                  {team.candidates
                    .filter(
                      (m) =>
                        m.role !== 'assistant' && m.id !== project.ownerUserId,
                    )
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
              <p className="ops-hint">
                The previous lead loses project access unless separately
                invited. Existing deliverables and assignments stay intact.
              </p>
              <button
                disabled={!leadId}
                onClick={() => void action('transfer', leadId)}
              >
                Assign new lead
              </button>
            </fieldset>
          </details>
        )}
        {error && (
          <p className="ops-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  )
}
