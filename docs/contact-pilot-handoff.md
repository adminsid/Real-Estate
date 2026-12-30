# Workspace Contacts • December 27, 2026

**Current rollout decision** — The user approved the full Workspace release, including Network Companies and the deal board, with Address book enabled for everyone at Prime America who already has CRM access. This supersedes the individual pilot list. The new setting is `DIRECTORY_TENANT_ID = "tenant_primeamerica"`. It does not change CRM grants or permit cross-tenant access. No personal CSV or live contact import is part of the release.

**Calling is in planning only.** The user requested a rollback of the delegated calling implementation and a full plan before any new development. The attempted calling release stopped before sign-in. The local code, tests, provider adapter, migration and release steps for that feature were removed. The last verified release at review was the source filter (081). No provider was selected. Read the [CRM calling plan](crm-calling-plan.md) and await explicit approval of scope before implementing or deploying calling. Do not follow earlier activation instructions.

**Communication shortcuts** — Implemented locally. Verify a new release receipt after the source filter deployment before treating these controls as live.

**Source filter** — The Mac applied `081_directory_source.sql` and verified build `25e94529-e4a7-4ffb-87ca-2b7de9a64712` at 10:46 a.m. New York time on December 27, 2026. The private receipt is under `.scratch/contact-pilot/releases/release-vjGUmW/`.

**Bulk actions** — Verified live at 10:21 a.m. New York time on December 27, 2026. The Mac completed the release checks, applied only `080_directory_bulk_actions.sql` and verified production build `de27fc79-fe3a-4dbd-a643-626d1f8d6001`. The private status receipt is under `.scratch/contact-pilot/releases/release-iAZZOD/`.

**Original directory release** — On December 27, 2026 at 9:57 a.m. New York time, the launcher verified build `b77ea726-d39e-40b2-b4fd-4ac1e0e80a51` at [Workspace](https://workspace.primeamericany.com/contacts). Both Workers have new versions. No repeat deployment is needed for this release. The local receipt `.scratch/contact-pilot/releases/release-Kg1tD5/status.json` contains the recovery bookmark and deployment details. Keep that file private.

Check the newest local `.scratch/contact-pilot/releases/release-*/status.json` before retrying any future release. Only `stage: verified` without `failedAt` confirms that the launcher saw a new production build and healthy endpoint. Do not start concurrent releases. Read AGENTS.md, CONTEXT.md, ROLE_MATRIX.md and ADRs 004, 006, 020, 022 and [029](adr/029-workspace-contacts.md).

## What the user decided

- The initial design and synthetic preview were based on Principal Broker Gobinda Lama. He wants personal visibility into each agent's work. He focuses on exclusive sellers. Buyers may fall out of mind when they do not follow up. Include a way to find missing next steps as well as dated follow-ups.
- His phone and Google contacts sync today. He saves a name from his iPhone or Gmail. He rarely uses Google Contacts or notes and keeps no separate notebook or spreadsheet. The office sometimes adds labels. Make name-only capture possible. Do not assume an unlabeled person is a prospect, buyer or seller.
- The office sometimes finds the email and uses TransactionDesk for two disclosures before a first appointment. Show who recorded a request, sending or signing for each form. Never infer completion from an app launch. The CRM guide should explain Today, all five Contacts views, Inquiries and Showings.
- Workspace must stand independently of Google while remaining compatible. Simplify calling, texting, emailing, postal mailing, tracking and navigation at large volumes. Separate private cards, business records and property prospecting. Review a mixed phone book before saving records into a particular book.
- Prime America retains business records, including agent-sourced contacts. An agent leaving loses access. The brokerage keeps the records, assignments and history. Management can reassign. Personal records stay separate. Keep the exact boundary between personal and brokerage data under review before moving real data.
- The user authorized implementation, testing, the full deployment and a collaboration record. Earlier discovery-only instructions were superseded. Gemini was conditional. No other model was given the project or contact data. Do not put real CSVs, names of clients, secrets or production exports in fixtures, prompts, commits or issues.

## Files and parallel work

The base was `f0faf0e` on `codex/workspace-audit-search-staging`. Many files had changes before this pilot, including untracked CRM components. The current working tree is the source for collaboration. A new worktree at HEAD alone will miss dependencies. Do not stage or reset the entire checkout. Coordinate a reviewed snapshot first, then split work. No new dependency or package lock changes were needed.

| Area | Files or folders | Coordination |
| --- | --- | --- |
| Decisions | `CONTEXT.md`, `ROLE_MATRIX.md`, `docs/adr/029-workspace-contacts.md`, this handoff | Keep policy and implementation status separate |
| Persistence and CRM | `worker/db/migrations/078_workspace_directory.sql`, `worker/db/migrations/080_directory_bulk_actions.sql`, `worker/db/migrations/081_directory_source.sql`, `workers/crm/directory-batch.ts`, `workers/crm/directory.ts`, `workers/crm/index.ts` | Keep deployed migration files immutable. One migration and release coordinator |
| Gateway and identity | `worker/index.ts`, `src/context/AuthContext.tsx`, `src/types/index.ts` | Coordinate gateway edits. Review the offline contact change with `src/pages/offline/OfflineNotes.tsx` |
| Workspace | `src/components/directory/`, `src/domain/directory-import.ts`, `src/routes.tsx`, `src/components/layout/Sidebar.tsx` | Offline preview is historical. The live bulk toolbar requires the D1 endpoints. |
| Legacy CRM | `src/pages/marketing/CRM.tsx`, `CRMContactDetail.tsx`, `CRMMailingLists.tsx` and `src/components/marketing/` files `CRMContactDrawer.tsx`, `CRMContactForm.tsx`, `CRMContactsList.tsx`, `crm-types.ts` | Preserve existing tag, relationship and inquiry behavior |
| Verification | `scripts/contact-pilot/`, `src/domain/directory-import.test.ts`, `worker/__tests__/directory-access.test.ts`, `workers/crm/__tests__/` files `directory.test.ts`, `workspace-views.test.ts`, `tags.test.ts`, `sourced-contact.test.ts` | Synthetic fixtures only. Raw test logs and generated preview are local under `.scratch/contact-pilot/` |

## Operating model

- `/contacts` is a separate address book in the Workspace layout with CRM links. It appears for active direct sessions in the configured tenant with CRM read access. Assistants also require an active delegation with contacts scope. The gateway checks active sessions, live role, permissions and assistant delegation, rejects impersonating sessions for the directory and exports, and replaces untrusted identity headers. Both login and session refresh expose the effective visibility flag. The CRM binding is private. Never expose it directly to clients.
- `GET /api/contacts/directory?book=business` lists 40 cards with keyset paging by name and ID. Other books are `private` and `prospect`. Search uses FTS5 word prefixes, including normalized primary numbers. Filter by source, agent, overdue/due, missing plan, favorites, active sellers, pending disclosures, missing or inactive assignee, mailing address, Archived, Trash and unlinked cards. `/history` returns the last 60 directory events. Earlier directory events remain stored. Use the linked CRM page for earlier CRM activity, inquiries and deals.
- `POST` subpaths include `/create`, `/edit`, `/check`, `/import`, `/favorite`, `/follow`, `/log`, `/promote`, `/assign`, `/transfer`, `/archive`, `/labels`. The UI checks names, primary phone and email before importing up to 15 records per request, then rechecks at insert. Possible matches are withheld. Review does not establish identity. No auto-merge or auto-lead creation. Unlinked cards stay outside CRM. Prospect promotion moves the card to Brokerage. Personal copy creates a new business card with name, restrictions and only explicitly selected primary fields.
- CRM remains authoritative for common fields on linked business cards. The migration backfills existing records and uses insert/update triggers with stable IDs. New direct CRM and directory entries capture creators. Legacy or external writers without an attributable creator remain unknown. Dates, activity and assignment are synchronized on linked records. Each form status is an operator statement. The app never contacts TransactionDesk or the office. The user still calls or emails separately.
- Broker and admin oversight covers business and prospect records in the same tenant. Non-management sees assignments only. Private cards belong to the signed-in person, including when the viewer is a broker. HR deactivation keeps records. Current membership checks deny a deactivated account on the next request. Review Needs reassignment and transfer the selection in transactions of up to 40 records each. Hard deletion is guarded for retained records. New offline preparation no longer includes CRM contacts. Previously saved copies on devices cannot be recalled here.
- Management with CRM export permission can print selected labels across batches or use CRM CSV export up to 2,000 records. Both log record IDs and actor. Label generation suppresses restricted, missing and repeated addresses within the selection. CRM mailing-list exports honor channel restrictions and reject empty selections. General management CSV includes a restrictions column. This does not grant marketing consent.

## Preview and smoke test

Run `node scripts/contact-pilot/build.mjs` on Node 22+ with project dependencies installed. Open `.scratch/contact-pilot/Gobinda-Contacts.html` locally. The file embeds the production directory component and a synthetic in-memory transport. Its initial UI is pre-rendered, interactive data resets on reload, outbound app launches and network access are disabled, and the import button uses a sample CSV. No login or actual account data is in this file.

1. Inspect Avery Sample under Pending disclosures. Log one signed form and check that the other remains pending. Log both signed and confirm the contact leaves that view.
2. Choose Missing next step, select Agent A, schedule a call and review its history. Check that a blocked text button is disabled. Choose Due or overdue for an active seller.
3. Filter Needs reassignment. Check the former agent's contact, transfer it to an active agent, clear the filter and inspect attribution.
4. Select Avery Sample and Casey Sample. Review one mailing label for the shared address. No physical mailing is initiated.
5. Open Import, check the sample, review duplicates, select ready rows and import. Confirm unlinked records are outside CRM. Start a CRM relationship only after choosing role and stage.
6. Compare Personal and Prospecting. Copy selected personal facts and check that the personal history did not transfer. Use Guide to review the CRM sections.

## Remaining work and release sequence

1. **Access and rollout** — The gateway checks the exact tenant and active membership. Users sign back in or refresh their session to see the new menu. Test direct broker, salesperson and delegated assistant accounts. Verify an unrelated agent cannot see another agent’s business contact. Confirm that a personal record cannot be found by another user or while impersonating. To turn off directory access, remove the tenant setting in the production configuration and ensure it is also removed from any retained Worker variables. The older pilot list is ignored.
2. **Release coordinator** — From a network-enabled Mac with local loopback available, use `npm run deploy:workspace` at the repository root or `scripts/Deploy-Workspace.command`. The launcher uses local Wrangler and will request interactive Cloudflare sign-in when needed. Never paste login links, codes, tokens or cookies into a chat. Use `npm run release:check` for preflight without production writes. Both commands verify the configured shared D1 target and tenant, run the full unmodified test suite, both type checks, build, inspect the deployment history and prepare both Worker packages. The production command saves a D1 recovery bookmark, applies only missing changes from 069, 077, 078, 079, 080 and 081 with ledger entries if the ledger exists, checks the CRM projection and search index, then deploys the CRM Worker before the gateway. It checks new deployment IDs, the exact build ID from `/api/app-release` and production health. Review automatic changes in `scripts/contact-pilot/release.mjs` and `release-schema.mjs` if the release scope changes. Partial migrations or deployments with split traffic stop the release. There is no automatic rollback. If the first Worker deploys but the second fails, check the recorded versions and database first. Preserve all new business records. Never restore a production database just to undo a Worker release.
3. **Intake and navigation** — Verify a sanitized sample of actual Google headers, group formatting, secondary values and address formats. The current importer handles ordinary UTF-8 Google CSV and text vCards up to 5 MB. Secondary values are flattened into additional details. No photos, arbitrary custom fields, full vCard round trip, duplicate resolution UI, batch rollback or resumable background import yet. Test real devices, keyboard navigation and physical label pagination. Confirm the personal data policy before importing.
4. **Integrations** — Device links launch call, SMS and email apps. The pilot logs outcomes manually. It provides no phone provisioning, mail transport, delivery telemetry, call capture, signing integration, bidirectional Google sync or native iOS/CardDAV sync. Resolve consent, approved device controls, deletion conflicts and offboarding before any external sync. No code should treat imported labels as permissions.
5. **Scale and retention** — Add concurrent D1 load testing, request limits, long-running intake and export jobs, richer structured property ownership, provenance, household and organization links. Confirm actual plan limits. Test cached sessions after reactivation, assistant reassignment, old offline data, existing client caches and retention of external communication records. Revoking online access does not prevent manual copying. Review records and export policy with the brokerage. Proposed p95 budgets of 300 ms search, 500 ms profile and 1 s list with 100 concurrent users remain test goals.
6. **Parallel assignments** — An intake engineer can focus on `src/domain/directory-import.ts` and fixtures. A UI reviewer can test label printing and narrow screens in the standalone preview. A data engineer can benchmark migration staging using `scripts/contact-pilot/benchmark.mjs`. Coordinate changes to shared contracts, `worker/index.ts`, `workers/crm/index.ts` and migrations through one integrator. Record actual results and blockers here. No GitHub ticket, push or secret sharing occurred.


## Historical local verification before deployment

Local results on December 27, 2026. No remote changes were made. The environment restricts network access and loopback listening. Wrangler reported an expired authentication token and failed to refresh it.

| Check | Result |
| --- | --- |
| `node scripts/contact-pilot/build.mjs` | Creates the offline HTML and checks server-rendered controls, independent disclosure state, simulated reassignment and direct focus. Browser automation did not permit opening local files. Visual QA is still needed. |
| `node_modules/.bin/vitest run worker/__tests__/directory-access.test.ts workers/crm/__tests__ src/domain/directory-import.test.ts` | 60 passed across 7 files. Includes Worker calls against real in-memory SQLite and signed synthetic gateway sessions. |
| `npm test` | 970 passed, 6 skipped. The existing `worker/__tests__/mls-grid-consumer.test.ts` HTTP suite failed to initialize on `listen EPERM 127.0.0.1`. An isolated scratch copy using the same request handlers in memory passed 16 tests, including the six without a TCP listener. The real socket test is still a release gate. |
| `npm run typecheck` and `npm run build` | Both passed after the final direct-contact navigation change. |
| `node_modules/.bin/tsc --strict --skipLibCheck --noEmit --lib ES2022,DOM,DOM.Iterable --types @cloudflare/workers-types --target ES2022 --module ESNext --moduleResolution bundler workers/crm/index.ts` | Passed. Checked separately because the root typecheck covers `src`. |
| `npx wrangler deploy --config workers/crm/wrangler.toml --dry-run` and `npx wrangler deploy --dry-run` | Both passed. Local packaging only. No migration or account activation. |

### Scale probe

Run `node scripts/contact-pilot/benchmark.mjs 100000` and repeat with `1000000`. The script constructs synthetic cards in memory, runs the directory handler with the SQLite D1 adapter, discards one warm-up, and records the 29th sorted response time from 30 sequential samples. It measures serialization and database access on this machine. It excludes network, production D1 limits, browser rendering, concurrency, real data distributions and migration backfill cost. Do not treat it as an SLA.

| p95 in ms | 100,000 | 1,000,000 |
| --- | ---: | ---: |
| First page | 1.12 | 1.03 |
| Next page | 0.65 | 0.65 |
| Phone prefix | 6.67 | 58.01 |
| Email prefix | 1.61 | 1.62 |
| Common word | 12.28 | 130.69 |
| Missing plan | 0.67 | 0.48 |
| Check 15 primary identities | 0.49 | 0.58 |

An earlier duplicate query took about 341 ms for 15 new rows at 100k. Indexed name, email and phone branches reduced that cost. The tests exercise same-book, visible primary fields only. Similar names and shared addresses still require review. Final navigation work also adds a scoped `focus` lookup so creating a person beyond the first page opens the exact record.

## Superseded pilot deployment attempts • December 27, 2026

These entries record the earlier single-account decision. The full rollout approval at the top supersedes the earlier isolation and enrollment instructions.

The user requested deployment. No changes reached Cloudflare. This attempt failed DNS resolution for `api.cloudflare.com` during both the identity and deployment checks. A read-only remote D1 schema query returned a fetch failure. Current authentication, the D1 migration ledger, broker ID and pilot enrollment remain unverified. Do not infer that the earlier authentication error is still current.

- The production build, both type checks and all 60 focused tests passed. The full run had 983 passing tests and six skipped. The existing MLS HTTP suite failed at startup with `listen EPERM 127.0.0.1`. All 16 handler tests passed separately in memory. Rerun the original suite on a runner with loopback access.
- The CRM Worker and the top-level gateway packaged successfully with Wrangler dry runs. The gateway uses the top-level environment, selected explicitly with `--env=""`. Both reference `re-workspace-db`. No remote mutation, secret update, migration or production deployment was attempted with the checks failing.
- The checkout has changed since the original pilot run. Comparing the two local dry-run source maps showed the same CRM sources and changes in `worker/index.ts`, `src/domain/network-companies.ts` and `worker/lib/network-companies.ts` for the gateway. The UI now also routes to Network Companies and migration 079 is present. These local comparisons cannot establish the production baseline. Coordinate with the owner of that change and isolate the pilot before deploying. Do not assume that applying 079 or deploying the entire working tree is part of the contact pilot.
- Local logs remain under `.scratch/contact-pilot/release-check/`. Resume the release sequence above on a network-enabled runner. Verify the remote schema and the approved stable broker ID before enrollment.

### Second retry • December 27, 2026

After the renewed deployment request, the Cloudflare hostname still failed DNS resolution. Wrangler could not verify the current account, and the remote read-only D1 schema check failed. The full suite again returned 983 passing tests and six skipped when the MLS server could not listen on loopback. The 60 focused tests, 16 in-memory handler checks, app and CRM type checks, production build, CRM dry run and explicit top-level gateway dry run passed. The gateway still includes Network Companies alongside the pilot. No remote writes were made.

Use a runner with Cloudflare API access and local loopback support. First verify Wrangler identity and run the unmodified suite. Compare the actual deployed versions and database schema with the intended pilot before deploying either Worker. The latest local logs are in `.scratch/contact-pilot/release-retry/`.



### Full brokerage release checks • December 27, 2026

The new access and release tests run alongside the directory and CRM suites. The focused run passed all 73 tests, including cross-tenant denial, live permission changes, assistant revocation, SQLite migration replay and partial-release handling. App and CRM type checks, production build and both Worker dry runs passed. The gateway package includes the Prime America tenant setting. The sandbox suite returned 996 passing tests with six skipped because the MLS server could not bind loopback. The launcher keeps this check mandatory on the Mac. The sandbox could not obtain a Cloudflare device authorization code. Its logs are in `.scratch/contact-pilot/deployment/`. Check the live launcher receipt separately. The fixture checks are not production evidence.

### Verified production deployment • December 27, 2026

The Mac completed the required unmodified `npm test`, application and CRM type checks, production build and both Worker dry runs. The launcher verified the Cloudflare target and tenant, recorded a D1 recovery point and applied only `078_workspace_directory.sql`. Schema inspection, contact links, assignments and index counts passed. Cloudflare reported a new version for each of `re-crm` and `re-workspace`. Production health and the exact application build matched at 14:57:48 UTC. The database checks cover the existing CRM population. Gobinda’s Google Contacts CSV has not been imported. Identity-specific live acceptance checks are separate from deployment verification.

A read-only production check in the CEO’s signed-in Chrome session confirmed the Address book navigation item, Brokerage, Personal and Prospecting sections, search, Guide, Import and New contact on `/contacts`. No contact was created or edited. The principal broker, salesperson and delegated assistant sessions were not used for this check.

## Bulk actions • December 27, 2026

The approved toolbar adds page selection, all filtered results, labels, reassignment, archive, restore, recoverable delete, permanent deletion with management confirmation, reviewed two-card merges, postal mailing lists, printable labels and permissioned CSV. No live deletion, merge, export, label creation or other user-record operation is authorized by the deployment itself.

- The entry point is `src/components/directory/BulkActions.tsx`. `bulk.ts` handles progress, cancellation, CSV quoting and cross-batch address deduplication. Select a page or individual contacts, then use **Select all matches** for every page of that search. Page changes clear manual checkmarks. A frozen selection uses a separate server token and has a one-hour lifetime. Clearing the selection returns to paging.
- `POST /api/contacts/directory/selection` uses the same book, agent, search, list and view filters as the directory. It saves IDs and revisions under the tenant and actor. Expired snapshots are rejected and pruned on the next snapshot. `/batch/{action}` rechecks current scope and revisions. The gateway derives a trusted action header only after permission checks. CRM rejects untrusted actions. Each batch of at most 40 commits independently. On cancellation or interruption, review completed batches before retrying. There is no cross-batch rollback.
- Migration 080 separates Trash from Archived, including pre-existing inactive CRM records. Updates to CRM active state are synchronized by triggers. Recover preserves the prior archive flag. The Trash screen prevents editing and contacting deleted cards. Permanent removal needs a direct manager session, individual selection and typed confirmation. It removes eligible cards and their directory history, leaving a minimal audit receipt. CRM links, merges and channel restrictions protect against permanent deletion. Agent offboarding never deletes records.
- Merge requires two active contacts in the same book with the same assignment. Retain the CRM-linked card if only one is linked. The keeper gets missing contact details, combined labels and the union of restrictions. The other record and its history remain in Trash. Recovering it leaves the keeper's changes intact. Existing transactions and CRM history keep their original identifiers.
- New postal lists live under **Mailing lists** in the Address Book and are scoped to the creator and book. Membership is filtered for access and postal restrictions on read. Lists can include unlinked cards without creating leads. CRM mailing lists remain separate. Printing or downloading does not send anything. CSV omits blocked channels, including phone numbers restricted for calling or texting, and guards formula-like fields.
- Verification uses synthetic SQLite and signed-session tests, including 85 matched contacts, a late insertion, stale revisions, cross-tenant isolation, private books, export restrictions, archive and recovery, deduplication and permanent deletion. The sandbox passed 49 focused tests. The client-to-gateway test moved 83 synthetic CRM records to Trash in stages, interrupted access after the first 40, verified that permission revocation stopped the next batch, restored permission, completed the action and recovered all 83. Two unmatched records remained active and the test counted 166 events. The full local run passed 1,011 tests with six blocked by the sandbox loopback restriction. The launcher must complete the full suite on the network-enabled Mac.

## Source filter • December 27, 2026

The user asked to find contacts by source. The **All sources** dropdown reads distinct recorded origins across the current address book and assignment. It follows the active, archived or deleted state and can be combined with keyword search, agent, mailing list and view filters. **No source** matches null, empty and whitespace-only values. The filter uses the card's stored source, so it cannot distinguish individual uploads from the same source or infer how a phone contact originated. The migration adds lookup indexes without editing contact values.

`GET /api/contacts/directory/sources` returns only source labels within the authenticated user’s scope. For the directory and `POST /api/contacts/directory/selection`, omit `source` for all, send `source=` for missing values or provide the original value for an exact comparison after trimming and SQLite NOCASE normalization. The React page shares a query object between pagination and selection, and clears checkmarks on source change. New contacts, a book switch and opening a newly created mailing list reset the filter.

The 52 focused tests passed, including a two-page combined source, agent and keyword selection that archived only the 45 matching synthetic records. The source filter also passes the standalone preview check. Both type checks, the production build and the two Wrangler dry runs passed. In the sandbox, 1,014 tests passed and the six MLS HTTP tests could not start because loopback was blocked. The Mac launcher runs the complete suite before deployment.

Local benchmark on synthetic, in-memory SQLite with Worker serialization, 30 measured samples per operation. With 100,000 cards, the 95th percentile for distinct sources was 6.85 ms and the first filtered page took 0.58 ms. With 1,000,000 cards these were 65.08 ms and 0.59 ms. The source and agent combination took 0.58 ms at 1,000,000. Network latency and live D1 performance are outside this measurement. Logs are under `.scratch/contact-pilot/source-filter/`.

## Gobinda’s communication workflow • December 27, 2026

The request is to make it easy to call, text and email from CRM, with a possible future connection to Gobinda’s existing number. The carrier was subsequently identified as Spectrum Mobile. No change to the line, mailbox, number transfer or automatic capture was requested.

- `src/domain/contact-links.ts` constructs single-recipient phone, messaging and email links for both the Address Book and CRM. The feature works without a Google integration. It validates the destination and applies the individual channel restrictions. A blocked call can still allow a permitted text and vice versa. Archived, inactive and deleted records have no contact shortcuts. The links do not grant consent to contact anyone.
- `src/components/marketing/CRMContactLinks.tsx` supplies the actions on Today and Contacts, the quick view and full contact profile. On an iPhone, check the outgoing line and sending account in the device app. The CRM has no authority over the sender. The device and apps handle replies. The most recent shortcut in the current screen can suggest the activity type for the same contact. The user must review and save an outcome. Opening or cancelling an app never records contact or changes follow-up status.
- This release adds no phone provisioning, inbox, carrier connection, messaging service, call recording, automated sending, conversation import, email service or database migration. Before adding a shared inbox, confirm whether the current number is mobile, business VoIP or both, identify the service, and verify inbound and outbound support for the same number. Keep private communications separate from brokerage records.
- Verify the current release using `scripts/contact-pilot/release.mjs`. For this change 48 focused tests, both type checks, standalone preview build, production build and both Worker dry runs passed. The sandbox had 1,029 passing tests and six MLS HTTP tests blocked at local server startup. No live contact, call, message or email was used. Test real-device handling only with a controlled recipient. Check the line, sender and destination and cancel before sending or calling.
