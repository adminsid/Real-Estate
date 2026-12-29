# Connect client/professional session isolation

December 3, 2026. Fixes the reported same-browser conflict. See ADR 028.

## Diagnosis and behavior

A deterministic integration test exercised real client code verification followed by Workspace professional handoff using one browser cookie jar. Before the fix, the second client-session read returned kind agent instead of client. Both sign-ins wrote the same cookie. Changing only the handoff cookie made that reproduction pass, confirming the cause.

The existing client cookie is retained. Professional access now has its own host-only Secure HttpOnly cookie and explicit /connect/agent/ pages plus /connect/agent/api/ APIs. Stored role, tenant, current professional permissions, assignment, expiry, and supervision are rechecked. Client routes never silently use professional credentials; Search’s cross-origin account bridge resolves only the client. Professional navigation, protected photos, and PDF frames keep their namespace. Old client-detail agent bookmarks redirect to the professional path.

Client verification preserves professional access, and each sign-out revokes only its own role. Professional responses never clear the client cookie, including legacy logout, avoiding a race with a concurrent client sign-in. Valid legacy professional sessions can migrate to the professional cookie without extending expiry. A client token already replaced before this release cannot be recovered from the stored one-way hash and must be restored through ordinary invited-client sign-in.

No schema, client-duration policy, professional permissions, or Workspace authentication changes.

## Validation

The original red test reported expected client, received agent. The expanded integration suite now passes all 31 tests, covering concurrent roles, re-verification, both sign-out directions, Search with both credentials, mismatched-role cookies, legacy migration/logout, foreign-origin professional API rejection, and role-specific media.

Full Workspace suite: 116 files / 944 tests passed. Full Search/Connect worktree suite: 91 files / 713 tests passed; its 31-test Connect suite was repeated successfully after the final legacy-logout correction. Both frontend typechecks passed, the full Workspace/Connect production build passed, and the intended Wrangler dry run passed. No diagnostic logging was introduced.

Synthetic Chrome verification in one browser profile exercised a client tab plus a Workspace handoff to a separate agent tab. Reloading either retained its role. Agent Home navigation and PDF URLs used the professional namespace. Signing out of agent access retained the client; signing out of client access retained the agent. Temporary synthetic tabs were closed.

## Deployment

Integrated Workspace/Connect version: 31b5f186-a814-4a33-b999-a8b234413e07.
Public Search remains on c954ba53-f9b5-4492-afb0-c76cc2628f96; its account bridge uses the corrected client-only API. Private Search preview remains unchanged. No migration is required.

Live verification reused the authorized Workspace session to complete handoff into /connect/agent/clients/con_4c1832b06e8e. The professional page showed Siddhartha Lama and Agent access · Workspace; its two protected property photos loaded through /connect/agent/media/. The same browser’s client route stayed at Client access sign-in rather than switching into the professional portal. There was no active client session in that profile at this point; production coexistence with two active roles was not recreated by emailing another code. Full two-active-role behavior and both logout directions were verified with the synthetic browser fixture and integration tests. No client messages, posts, offers, contact edits, or invitation emails were sent during live verification. The synthetic server was stopped.
