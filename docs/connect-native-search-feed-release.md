> Superseded for Search navigation by [the standalone Search and Workspace release](connect-standalone-search-workspace-release.md), December 3, 2026. This document records the preceding deployment.

# Connect native Search and Home feed release

December 3, 2026. The user approved the Connect-around-Search direction, dynamic Home, implementation, and deployment. They subsequently kept signing deferred and requested the original documents linked in a PDF viewer while approved masters/provider details are settled.

## Delivered in this release

- Search and listing detail pages are served directly on the private Connect origin using the shared Search renderer, browser modules, filter contract, map, eligible listing projection, and media service. There is no Search iframe. Desktop Search uses a Connect navigation rail; mobile navigation and the Search dock remain available.
- A named private `ConnectSearch` service entrypoint connects the authenticated Workspace gateway to Search. Every Connect Search/data/media request checks current client or professional access. The default preview handler still requires Cloudflare Access. The gateway constructs clean service requests instead of forwarding session cookies, owner credentials, or untrusted caller headers. Operator/admin/inquiry routes are excluded from this capability.
- Home displays current matches for up to three account searches, up to six recent professional messages, and up to eight recent saved/shared properties. It uses stable card IDs, deterministic ordering, source references, bounded pagination, foreground checks approximately every 30 seconds, backoff, and a New updates prompt. Passive checks do not extend client sessions or acknowledge messages. Seller/landlord For you views suppress general search-match groups.
- Saved searches persist to the client account; clients can explicitly share or make a search private. Property hearts save to the account. The Saved page distinguishes personal saves from shared properties and supports paging. Private listing notes retain their existing per-account protection.
- A client can share a canonical property card in Messages. The assigned professional can recommend a property from the client page with a comment. Unique command IDs prevent duplicate share messages on retries. Every displayed card checks current listing availability. Unavailable listing references do not expose stale facts or images.
- Listing questions/viewing actions open an editable draft addressed to the assigned agent. They do not send automatically or create a confirmed appointment.
- The professional Home includes connected-client and pending-invitation counts, plus a follow-up queue based on which party sent the last message. Shared searches/properties are visible on the client page; private saves and private note text are excluded.
- Documents provides three unmodified public NYS DOS reference PDFs in a browser viewer with original source links. Copies and retrieval/hash metadata are in `src/connect/reference-docs/`; the build verifies PDF signatures and packages them with Connect. The authenticated viewer streams those known assets. This is a reference catalog, not a broker-approved template library or an e-signature request system.

Original-reference sources are maintained in `src/domain/connect-reference-forms.ts` and `src/connect/reference-docs/sources.json`. Runtime viewing does not depend on the external source accepting a server fetch. Chrome's built-in viewer was visually verified; browsers without PDF rendering can use the original source links.

## Schema and deployment

Applied only `075_connect_shared_properties.sql` to `re-workspace-db`: a tenant/contact-scoped property table, nullable message property references, and explicit saved-search sharing timestamp. Existing records and migrations were retained. The remote ledger already included 073 and 074. The old Workspace code remains compatible with the additive schema if a code rollback is necessary.

Pre-release versions:

- Workspace: `bdf84d62-07cf-4cf7-a8c7-264d82adbfd3`.
- Private Search preview: `2935a6a2-3d48-47f5-bdbf-7a1cc0349f33`.

Initial rollout:

- Search: `1a32ff60-487b-4a3c-bc49-008ebaf9aa00`.
- Workspace/Connect: `bda6d19e-b0b8-473b-bb31-2abb4d999b2e`.

The verified follow-up uses the shared address formatter for component-based MLS addresses and the API's complete `matchedTotal` rather than its 2,500-result browsing cap.

Final deployed versions:

- Search: `39908dae-0249-4289-b8dd-3334829b6012`.
- Workspace/Connect: `3c3faa33-9c11-467b-b325-897dbed9b208`.

Both remain on the existing private pilot hostnames; no DNS or public Search release setting changed.

## Validation

- Full Workspace suite: **937 tests passed**. Full Search/Connect checkout suite: **706 tests passed**. Workspace typecheck/build, both Search typechecks, Search production asset build, and both Worker deployment dry runs passed.
- Synthetic local browser flow verified Home → native Search/map → listing → account save → private note → shared card → viewing-message draft. The 390-pixel Home and Search views had no horizontal overflow; Search contained zero iframes.
- Live normal Workspace handoff identified Siddhartha Lama. His Connect Home returned real professional metrics and a follow-up row for the approved disposable pilot contact.
- Live authenticated Search rendered eligible listings, photos, attribution, and native Connect navigation on `connect.primeamericany.com`; DOM inspection showed `data-connect-native=true`, zero iframes, and no horizontal overflow.
- The existing operator-controlled Connect Pilot Test client session was reused normally. Reload showed the new Home. Saving a search through native Search returned Saved to Connect. After the correction, its Home showed the complete 5,272-match count, formatted component addresses, and three loaded listing images (natural widths 640/480/480 pixels).
- Live original PDF viewing was verified in the approved professional's Chrome profile. No signature was requested, no client financial documents were uploaded, and no client message/email was sent during release verification. The sole live client-data write was a saved NYC search on the approved disposable pilot contact.

Anonymous post-deploy checks: Connect shell 200; native Search 302 to sign-in; feed and original-PDF APIs 401; separate Search preview 302 to Access; Workspace and its existing app alias 200. The synthetic local server was stopped and its browser tabs closed after verification.

## Remaining planned increments

This release delivers the native Search/feed foundation and initial collaboration. The roadmap still includes multiple explicit journey contexts, published client tasks/milestones, persisted feed preferences, richer shortlist decisions, canonical viewing-request/appointment workflows, automatic migration of saves from legacy browser origins, saved-search email alerts, secure client-specific document requests/uploads, and e-signing after approved masters and provider entitlement are settled. Do not label those workflows implemented or expose fabricated counters/progress for them. See [the plan](connect-next-update-plan.md).

Public Search launch, final unified public hostname/canonical migration, bulk client invitations, representation changes, and brokerage access-policy changes were not part of this private release.
