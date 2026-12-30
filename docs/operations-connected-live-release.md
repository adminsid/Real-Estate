# Operations connected records and live collaboration

Authorized November 5, 2026. Deployed November 5, 2026 after final release verification.

## Delivered behavior

- Connected-records card near the project header: named Listing, primary client and Deal, with permitted Open actions and explicit restricted/unavailable/empty states.
- Focused Manage connections dialog for lead/management; three existing references are retained. Deal remains optional. Connection changes produce server-attributed Activity without copying private canonical details.
- Related projects on authenticated Listing, Deal and CRM detail pages; queries respect both source-record and project access. Listing/Deal Start project carries accessible source references into the confirmation form.
- Source creation reuses existing client/Listing relationships when unambiguous and permitted, keeps missing connections empty, validates Deal/Listing consistency, confirms the responsible lead and reuses a creation command on retry.
- Canonical record search/read uses the owning gateway permissions. Deal team and independent Inventory-listing grants are kept consistent with direct access. On-behalf contact/Deal creation is management-only and validates the active tenant owner; Listing creation identifies the selected responsible listing agent.
- Private project rooms provide online avatars, deliverable editing indicators, saved-update hints and explicit connection/save feedback. Accepted assistants can collaborate only in their invited projects. Revocation/account/role changes end existing live access.
- Task-specific saves retain unrelated work, detect competing field changes and protect approval against replaced attachments. Existing task timestamps and shared documents survive ordinary project saves.
- Shared descriptions/captions support simultaneous edits and relative carets within their editor. Drafts remain on the open page during disconnect. Stale generations require copying/reviewing the local draft rather than silently replacing saved text.

## Verification

Focused backend tests cover canonical delegation, restricted summaries, scoped backlinks, shared Deal visibility, source consistency, idempotent creation, concurrent task commands, attachment-review conflicts, append-only comment retries, real Yjs merges and D1 document persistence, invalid shared fields, current live-session permissions, session expiry and WebSocket origin/identity checks.

The complete workspace test suite passes 851 tests across 106 files. Frontend typecheck, changed Worker module typecheck (using current Workers runtime types), scoped ESLint, production build and Wrangler deployment dry run pass. The independent code review identified an attachment-review snapshot gap; it was corrected and covered by a regression test. The final follow-up reviewer was unavailable due to its account usage limit; the release owner completed the remaining review.

Two actual Chrome sessions against an isolated local Wrangler/D1/OperationsRoom backend passed unrelated simultaneous task saves, shared-description/caption convergence, named editor carets, live comments, durable reload, offline draft retention and reconnect, accepted-assistant controls, mobile layout and immediate established-session revocation. All fixture users/projects were fictional and local. Connection-card and source-form browser checks used stubbed canonical-service responses and real project/auth handling; backend tests cover the actual canonical permission delegation. Production authenticated multi-user behavior is not claimed from these local tests.

Logs and screenshots: `/tmp/operations-release/` (local verification artifacts).

The authorized concurrent Deal release includes preserved imported agent facts during display-name edits, buyer/seller print privacy, guarded Deal Sharing and a print layout without trailing blank pages. Its owner froze those changes for the combined final build and coordinated Transactions/CRM/gateway deployment. Its separate browser/PDF validation is recorded in that chat.

## Deployment

Apply only additive migration `070_operations_live_connections.sql`; it creates shared-text storage and reference indexes without rewriting project work. Deploy the reviewed Transactions/CRM workers and gateway/frontend together. The new `OperationsRoom` binding has the appended `operations-live-v1` Durable Object migration. Retain existing Worker migrations/bindings and unrelated workspace work.

Production smoke checks passed for the current UI bundle, authenticated-route rejection without a session, schema/migration state and Worker deployment versions. Local multi-user browser tests use fictional users and isolated D1 data; they do not require changing production projects or creating live test accounts.

### Production deployment evidence — November 5, 2026

- Migration `070_operations_live_connections.sql` applied successfully; table and all three related-record indexes verified. Existing project/task counts were unchanged. Earlier CRM schema prerequisites already existed and were not reapplied.
- CRM: `885a1e80-c73a-432d-99a1-8e878c761d89`.
- Transactions: `fa94d3f3-331d-427f-a890-128c35b88c51`.
- Workspace: `c6c1ed04-12d8-4d78-8c8c-040d9dff32f8`; Worker startup 5 ms; both ListingEvents and OperationsRoom bindings retained.
- Release frontend entry: `index-BHsglNOM.js`. Production HTML and static bundle checks plus unauthenticated Operations endpoint rejection are recorded in `/tmp/operations-release/production-smoke.json`.
- The production build retains existing large-chunk warnings; Yjs is isolated in the lazy shared-editor chunk.

Independent coordinated Deal smoke also passed across workspace.primeamericany.com, prime.searchtolive.com and app.primeamericarealestate.com: deployed privacy/sharing assets match the build and protected team/print endpoints reject unauthenticated spoofed-user requests. Evidence: `/tmp/deal-outline-fixes/production-smoke.log`.
