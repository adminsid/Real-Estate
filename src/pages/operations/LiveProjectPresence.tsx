import type { ProjectLive } from './useProjectLive'
import { MemberIdentity } from './MemberIdentity'
export function LiveProjectPresence({
  live,
  saving,
}: {
  live: ProjectLive
  saving: boolean
}) {
  const peers = [
    ...new Map(live.peers.map((peer) => [peer.userId, peer])).values(),
  ]
  return (
    <div className="ops-live-presence">
      <span className={`ops-live-dot ${live.state}`} aria-hidden="true" />
      <span role="status">
        {live.state === 'denied'
          ? 'Access changed'
          : live.state !== 'connected'
            ? 'Reconnecting…'
            : saving
              ? 'Saving…'
              : 'Live · Saved'}
      </span>
      {peers.length > 0 && (
        <>
          <small>Online now</small>
          {peers.map((peer) => (
            <MemberIdentity
              key={peer.userId}
              id={peer.userId}
              name={peer.name}
              members={peers.map((p) => ({
                id: p.userId,
                name: p.name,
                avatarUrl: p.avatarUrl,
                role: '',
              }))}
              compact
            />
          ))}
        </>
      )}
    </div>
  )
}
