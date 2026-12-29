# Inventory collaboration and destination content implementation plan

Requested November 3, 2026. Inventory (`listing-input`) owns this release; Workspace owns domain documentation and continues to consume confirmed listing invalidations.

## Acceptance and delivery scope

1. Dashboard opens Active on a fresh visit. Active, Draft, Total are keyboard-accessible filters, followed by informational Avg Completion. Counts describe all accessible listings and stay stable while filtering. Selection, dropdown, URL, result count, empty-state shortcuts, and return navigation agree.
2. Each listing has a tenant-scoped live room. Authenticated editors and valid scoped edit links can see named/color-coded presence, field focus, text selection, and anchored mouse pointers. View-only/public links never join an editor room. Identity comes from the verified session or an explicitly labeled shared-link guest.
3. Listing text uses Yjs for simultaneous character-level edits. Other fields use small validated patches with expected field values. Different fields merge; competing scalar changes return a visible conflict with local work retained. Status, approval, access, and publication commands remain explicit.
4. Accepted changes are saved durably before acknowledgment. Reconnect rehydrates saved state and preserves pending work. Whole-form REST autosave uses field baselines so it cannot overwrite unrelated changes. Durable state and canonical listing updates share a D1 transaction. Existing Workspace/public invalidation remains content-free.
5. Publishing gains Original and destination/account versions. Supported destination labels include the existing portals plus Facebook, Instagram, LinkedIn, YouTube, and Google Business Profile. The account label is an identity within the content workflow, not evidence of an OAuth connection.
6. A version stores only customized headline, caption/description, hashtags, selected media order, cover, and presentation settings. Missing overrides inherit Original; explicit empty overrides clear content. Each field can reset independently. Facts remain canonical. Media references must belong to the listing.
7. Preview, character counts, copy text, and JSON export work without third-party account access. A manually confirmed published snapshot records the exact content and source fingerprint. Later source or content edits flag it for review. Saving a draft never posts content externally.
8. Live collaboration applies to canonical listing inputs. Version writes use optimistic revision checks and live invalidation so collaborators cannot silently overwrite each other's versions. Comments/activity remain available; field/version-targeted threads and rich crop tooling are a follow-up UX enhancement, not implied by a destination label.

## Architecture and implementation sequence

- Record domain terms and ADR: Content Original, Destination Version, Published Content Snapshot, Listing Collaboration Session.
- Add additive D1 tables for content versions and collaboration document state. Keep the existing media bucket and existing records intact.
- Bundle Yjs browser modules locally. Use a native hibernating Durable Object for the authenticated listing room, schema validation, controlled persistence, and ephemeral presence; reuse Yjs rather than implementing text conflict resolution. PartyServer remains an alternative transport wrapper if needed later.
- Add content version authorization, validation, inheritance, revision checks, published snapshot comparison, and export API.
- Wire accessible dashboard filters and Publishing editor. Bind collaborative form inputs without replacing the focused DOM control; map cursor coordinates to field-relative positions for responsive layouts.
- Add substantive tests for concurrent edits, stale writes, authorization/tenant isolation, inheritance and explicit clears, media ownership, source-change review, and browser workflows.
- Run `npm test`, `npm run typecheck`, and production build in Inventory and Workspace. Inspect deployment output, apply only the additive migration, deploy Inventory with Wrangler, and smoke-test authenticated and unauthenticated paths. Preserve unrelated working-tree changes.

## External publishing integration research

Direct publishing requires a documented API, OAuth scopes/account entitlement, and often app review for each provider. Account login alone does not establish API permission. Research and implement adapters separately after selecting actual destination accounts. Export/copy and publication tracking are the first deployment's supported delivery paths. No credentials belong in source files, chat, exported content, or cursor payloads.

## Verification and rollback

Use two independent browser sessions to verify presence, different-field edits, same-text convergence, reconnect, and conflict recovery. Verify desktop/mobile positioning and keyboard interaction. Retain the previous Worker version as the reference for rollback. A rollback release must preserve the new Durable Object class export, namespace, and migration history while disabling its editor entrypoints; do not delete the new class or its tables to revert the UI. If existing unrelated failures prevent required checks, record the exact failing check and resolve before deployment. Record actual commands, test counts, deployed version, and any remaining limitations in the release section below.

## Release evidence

Implemented in `/Users/siddharthalama/dev/listing-input`.

- Inventory automated suite: 20 files, 136 passing tests. `npm run typecheck` and `npm run build` pass, including the separately typed browser bundle.
- Workspace baseline: 102 test files, 800 passing tests. Workspace typecheck and production build pass; only its domain/plan documentation changes belong to this release.
- Two independent browser sessions passed named live presence, concurrent character edits without duplicated seed text, competing scalar-write rejection, saved-text recovery after reconnect, destination caption independence, reset to Original, and Active-first stable dashboard counts. The final run used a synthetic listing in a disposable local database.
- The new bindings were generated with `wrangler types`; production dry run succeeds (approximately 1.65 MiB / 330 KiB gzip Worker bundle; 104 KiB collaboration browser bundle).
- Applied `migrations/015_inventory_collaboration_content.sql` to production: three additive queries, no existing listing/media records changed.
- Prior production version: `88752a23-94f9-4a9a-a42f-d6924f15b311`.
- Review covered correctness, architecture, security, readability and performance. Resolved shared-text seeding, atomic save, stale scalar/clear writes, revision conflicts, unauthorized cross-tenant/origin access, revoked editor subscriptions, missing media, and stale publication-source checks.
- Deployed Inventory Worker version: `196bcf1c-7927-445c-800b-ada8171bf51f` at `https://inventory.primeamericarealestate.com`.
- Production smoke checks: dashboard and private content API redirect unauthenticated requests (302); main and collaboration scripts return 200. The production main script contains the Active-first/card-filter implementation. Authenticated editing was verified in the isolated two-browser runtime, without creating synthetic production listings.
- Mobile layout checked at 390 × 844: page scroll width remains 390 pixels, with stacked content editor/preview and horizontally scrolling version tabs.
- Cleanup found and corrected a redundant WebSocket close reply; received reserved close codes are no longer echoed, and already-disconnected sockets are handled safely.
- `git diff --check` passes. Existing unrelated working-tree changes were preserved. No Workspace Worker was deployed.

### Explicit follow-up scope

Direct external publishing, OAuth account connections, platform-specific delivery validation, advanced image cropping, and field/version-targeted comment threads are staged follow-ups. This release supports collaborative canonical listing inputs; destination-version edits are revision checked and refreshed live rather than character-level merged. A platform/account label does not claim an authenticated connection. Existing general activity/chat remains available.


## Remaining implementation phases

### Connected account delivery

The user confirmed that no API/app access is currently available. This phase therefore requires provider-supported account authorization/setup before external posting can be enabled.

1. Inventory the actual destination accounts with the user and confirm whether each provider permits direct publishing, requires an approved integration, or supports manual/feed delivery only. Research official API documentation and the user's available account permissions; ordinary account login is not an API grant.
2. Add a connected-account record with immutable external account ID, tenant ownership, grant state, expiration, and supported capabilities. Use the provider's OAuth flow; encrypt stored refresh/access tokens with a Worker secret. Never collect platform passwords in Inventory.
3. Build a provider adapter around validation, preparation, delivery, and delivery-status reconciliation. Validate the version against the current provider's verified text/media constraints. Keep content previews clearly distinguished from native platform previews.
4. Queue delivery of an immutable content snapshot with an idempotency key. Record provider receipts, retry only safe failures, surface expired permissions, and offer reconnection. A successful save/export must never be recorded as successful external delivery.
5. Exercise provider-supported test accounts or unpublished drafts before enabling an explicit Publish action for real company accounts. Add integration-specific tests, observability, deployment, and rollback evidence.

### Richer content collaboration and media

- Extend text collaboration into destination captions with version-scoped permissions and durable snapshots. The deployed revision checks currently preserve competing edits for manual review.
- Add field/version-targeted comment threads linked to immutable version/field identifiers, retaining the existing general activity/chat.
- Add per-destination aspect ratio and focal-point overrides referencing original media, then export derived images without altering the source file. Verify destination image/video requirements through official docs before enforcing them.
- Add a Needs Attention dashboard view only after defining its actionable states with the team; Avg Completion remains informational in this release.
