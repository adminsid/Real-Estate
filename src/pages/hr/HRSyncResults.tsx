import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import type { RosterSyncResult, RosterReviewReason } from '@/domain/hr-roster-sync'

const reviewReasons: Record<RosterReviewReason, string> = {
  profile_changed: 'This profile changed while sync was running. Its latest details were kept; sync again to compare them.',
  missing_license: 'Add this person’s NY license number to their profile, then sync again.',
  other_state: 'The profile has a license from another state. NY sync left it unchanged.',
  not_found: 'This license is absent from the brokerage’s NY DOS roster. Verify the license and brokerage affiliation.',
  duplicate_license: 'Multiple Workspace profiles share this license number. Correct the duplicate before syncing again.',
  missing_expiration: 'NY DOS did not provide a valid expiration date. The saved date was kept.',
}
export function rosterDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }) : 'Not on file'
}
export function HRSyncResults({ result, onOpenPerson }: {
  result: RosterSyncResult
  onOpenPerson: (id: string) => void
}) {
  const { formatDate, formatDateTime } = useWorkspaceDateTime()
  const personLink = (person: { id: string; name: string; licenseNumber: string | null }) => (
    <div>
      <button className="hr-person-name" onClick={() => onOpenPerson(person.id)}>{person.name}</button>
      <p className="hr-secondary">License {person.licenseNumber || 'not on file'}</p>
    </div>
  )
  return (
    <div className="hr-sync-results">
      <div role="status">
        <h3>Roster sync complete</h3>
        <p className="hr-secondary">
          Compared {result.totalAgents} NY DOS license records for {result.businessName} with {result.workspaceUsers} Workspace profiles.
          {' '}Completed {formatDateTime(result.syncedAt, 'America/New_York')} ET.
        </p>
      </div>
      <dl className="hr-sync-summary">
        <div><dt>Profiles updated</dt><dd>{result.updatedUsers}</dd></div>
        <div><dt>Already up to date</dt><dd>{result.unchangedUsers}</dd></div>
        <div><dt>Need review</dt><dd>{result.reviewUsersList.length}</dd></div>
      </dl>
      {result.updatedUsers === 0 && <p className="hr-notice">No Workspace license details changed.</p>}
      {result.updatedUsersList.length > 0 && (
        <section aria-label="Updated profiles">
          <h3>Updated in Team &amp; HR ({result.updatedUsers})</h3>
          <p className="hr-secondary">Matched by license number. Select a name to open the updated profile.</p>
          <ul className="hr-sync-list">
            {result.updatedUsersList.map((person) => (
              <li key={person.id}>
                {personLink(person)}
                <div className="hr-sync-change">
                  <span className="hr-secondary">License expiration</span>
                  <p><span>{(formatDate(person.previousExpirationDate) || '—')}</span><span aria-label="changed to"> → </span><strong>{(formatDate(person.expirationDate) || '—')}</strong></p>
                  {person.previousState !== 'NY' && <p className="hr-secondary">License state: {person.previousState || 'Not on file'} → NY</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {result.reviewUsersList.length > 0 && (
        <section aria-label="Profiles needing review">
          <h3>Needs your review ({result.reviewUsersList.length})</h3>
          <p className="hr-secondary">These profiles were kept unchanged. Select a name to review its license details.</p>
          <ul className="hr-sync-list">
            {result.reviewUsersList.map((person) => (
              <li key={person.id}>{personLink(person)}<p className="hr-sync-reason">{reviewReasons[person.reason]}</p></li>
            ))}
          </ul>
        </section>
      )}
      {result.unchangedUsersList.length > 0 && (
        <details>
          <summary>Already up to date ({result.unchangedUsers})</summary>
          <ul className="hr-sync-list">
            {result.unchangedUsersList.map((person) => (
              <li key={person.id}>{personLink(person)}<p className="hr-secondary">Expires {(formatDate(person.expirationDate) || '—')}</p></li>
            ))}
          </ul>
        </details>
      )}
      {result.registryOnlyList.length > 0 && (
        <details>
          <summary>NY DOS records without a Workspace match ({result.registryOnlyList.length})</summary>
          <p className="hr-secondary">No profiles were created. Check existing members’ license numbers before adding anyone.</p>
          <ul className="hr-sync-list">
            {result.registryOnlyList.map((person) => (
              <li key={person.licenseNumber}>
                <div><strong>{person.name}</strong><p className="hr-secondary">License {person.licenseNumber}</p></div>
                <p className="hr-secondary">Expires {(formatDate(person.expirationDate) || '—')}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="hr-secondary">Sync updates license details only. Account access, roles, onboarding, and offboarding stay as they are. No team members were added or removed.</p>
    </div>
  )
}
