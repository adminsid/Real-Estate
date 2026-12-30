> Updated December 3, 2026: [ADR 027](adr/027-standalone-search-and-workspace-connect-inputs.md) supersedes the unified-origin/native Search direction below. Search now uses its independent public hostname and original layout. Connect remains the client portal; Workspace is the main agent surface. This release adds a shared client feed in Workspace CRM, canonical contact edits, offer inputs for professional review, feed visibility/comments/likes, persistent hiding, and observed saved-search/property change cards. Original PDFs remain linked in the viewer. Multiple journeys, published milestones, client uploads, e-signing, legacy save migration, and background/email alerts remain future work.

# Connect next update plan

Planning baseline: December 2, 2026. Revised after the user's decision to use Connect around Search and make Connect Home a dynamically updated feed. The product direction is accepted; the implementation below is planned, not newly deployed.

December 3 implementation update: the first native Search/feed release is documented in [the release report](connect-native-search-feed-release.md). It includes account saves, explicit shared searches/properties, professional follow-up metrics, and original reference PDFs. The user directed that documents remain original PDFs in a viewer for now; approved masters and signing configuration are unsettled. The later journey, appointment, alert, document-request/upload, and signing workflows below remain staged roadmap items rather than claims about deployed behavior.

## Product direction

Connect is the signed-in client relationship layer around Prime America Search. Visitors discover properties; invited clients continue that same experience with an assigned agent, shared properties, messages, a journey, and documents. Workspace remains the professional control center and authority for CRM people, assignments, roles, and business records. Search continues to supply eligible listings and discovery. The next update should establish one coherent consumer experience from browsing through client collaboration.

Proposed signed-in navigation: **Home · Search · Saved · Messages · My plan · Documents**. Home is the personal feed; Search opens the full search/map experience; Saved contains account searches and the shared shortlist. My plan contains agreed actions, viewings, and published journey milestones. Documents becomes available when the secure document increment ships. On mobile, use **Home · Search · Saved · Messages · More**, with My plan, Documents, journey switching, and account controls under More. The listing view offers inline collaboration actions and retains an obvious return to the previous results or feed position.

Agents enter through Workspace. Add a **Connect** tab to the CRM person and an assigned-client attention queue on the Workspace dashboard. The agent's Connect portfolio remains another entry into those same relationships.

## Shared Search experience and client account layer

The target architecture replaces Connect's iframe search with a native search and listing flow. Use one set of supported filters, result/listing presentations, map behavior, listing eligibility rules, and source data for the visitor and signed-in experiences. Connect adds account persistence and relationship actions around those capabilities. Do not build a second search engine, fork its filter semantics, or copy the MLS replica into Workspace.

Search already exposes search, count, suggestion, listing, media, and update-checkpoint capabilities. Its current browser interface also assumes a full page and global document state, while Connect is React. Extract reusable presentation modules with explicit mount/unmount behavior and scoped styles, or shared components where appropriate. Share filter parsing and URL state. This is a deliberate interface refactor, not an iframe reposition or a direct import of the current global page script.

The owning Search service keeps feed ingestion, eligible listing projection, media permissions, freshness, and source attribution. Workspace keeps identity, assignments, conversations, and business records. The consumer gateway supplies the native interface and narrow, authorized server-to-server Search calls. Define and test the service contract and caller authorization before enabling it; do not forward owner credentials or disable preview Access checks to make client requests work. Private preview and the eventual visitor deployment require separately appropriate eligibility checks.

Use one browser origin for the eventual unified consumer surface, with consistent navigation and session behavior. The actual public hostname, gateway deployment shape, path allocation, redirects, and public release remain implementation/rollout decisions. Keep public listing pages server-rendered with stable canonical identities. Private Home, Saved, Messages, plans, documents, and personalized responses remain non-indexable and privately cached or no-store as appropriate. Never leak client state into public listing caches or metadata. The existing private Connect hostname can remain the controlled validation entry while this is built.

Desired continuity: visitor chooses filters → views map/results → opens a listing → signs in through the approved invitation flow → returns to the same listing or results → chooses which local saves to retain in their account → shares a property with their assigned agent. Preserve filters, supported map position, sorting, result position, and browser Back/Forward across these transitions. Validate local return routes and preserve an unsent draft without leaking it into URLs. A client can browse without saving; signing in does not silently publish searches or personal notes.

Public browsing does not create a client relationship. Invitation-based Connect access continues; open public account registration, automatic agent assignment, and representation are separate decisions. Where a single origin later hosts both public and private routes, use the existing account authority and appropriately scoped cookies rather than broadening cookies across every subdomain.

See [ADR 026](adr/026-connect-as-account-layer-around-search.md) for the accepted direction and its trade-offs. The iframe is a transitional pilot adapter, not the target for the next product increment.

## Baseline: implemented versus proposed

| Area | Evidence as of this plan | Next change |
| --- | --- | --- |
| Access | Private invitation, Workspace staff handoff, remembered client sign-in, and Client access settings/session manager deployed; some end-to-end pilot acceptance remains open | Finish controlled client and supervised-agent acceptance before broadening the pilot |
| Messaging | Two-way text conversation and unread counts implemented | Property cards, durable shared property references, and actionable viewing requests |
| Searches | Embedded Search and client-account saved filters implemented; controlled live client acceptance remains pending | Shared native search/listing interface, browse-to-sign-in continuity, account saving, legacy browser-save migration, and explicit agent sharing |
| Listing actions | Connect worktree has private listing notes and actions that prefill a message draft with address and URL; not verified deployed here | Reconcile this work before building rich sharing; preserve private note visibility |
| Agent visibility | Portfolio, invitation state, and conversations implemented; saved-search API currently accepts client actors only | Authorized shared-search reads, attention queue, and meaningful activity timeline |
| Documents/signing | Existing professional Deal document handling; no verified client document portal or integrated signing flow | Broker-approved forms library, client document requests, and a separately validated signing integration |
| Home/feed | Welcome, agent identity, saved searches, and messages; no unified dynamic Home feed | Personal feed combining relevant discovery, agent collaboration, confirmed journey updates, and pinned actions |

Use the current integrated Workspace checkout for Workspace changes. Reconcile the Connect worktree's listing changes without replacing unrelated newer Workspace work. Do not infer that a feature in a worktree has shipped. Keep Search's private Access and listing eligibility controls intact; framing alone does not authorize a client to access Search.

## People, access, and journeys

**Client** in the access settings means a CRM person with an active Connect invitation. **Session** means a signed-in browser/profile/device for that client. Workspace professional sessions have their own policy. Invitation acceptance does not itself establish legal representation, an executed engagement, or a transaction.

The current dashboard uses one CRM contact type as a goal label. The next model should allow several explicit journeys for the same person, with one selected as their current context. Keep CRM lifecycle, qualification, professional permission, agency relationship, and journey progress separate.

| Client role or purpose | Meaning in Connect | Useful client dashboard content |
| --- | --- | --- |
| Buyer | Seeking to acquire a property | Search criteria, shared shortlist, viewings, financing/document actions, offers and closing milestones |
| Seller | Preparing or offering a property for sale | Existing seller journey, preparation actions, published marketing progress, showings, offers, and closing milestones |
| Landlord | Offering a property for lease | Listing preparation, inquiries, confirmed showings, application workflow, and lease milestones |
| Tenant | Seeking or taking a lease | Rental search, viewings, requested application documents, lease and move-in actions |
| Investor | Investment purpose that can accompany buying, selling, or being a landlord | Strategy and property comparisons; sourced financial inputs with assumptions clearly identified |

A person can sell their home and buy an investment property without a second login or duplicate CRM contact. Investor is a purpose, not an extra permission level. A tenant and landlord associated with one property do not gain access to each other's portal or financial files. Related contacts, co-buyers, and company representatives need explicit invitations and document permissions; relationship links alone grant no access.

Reuse existing seller journeys and canonical Listing Inquiry/Showing records. A request to view a property is not a confirmed appointment. A page view, checklist tick, or shared listing does not create an offer, transaction, representation agreement, or completed milestone. Client-facing progress is an explicitly published projection of professional records, excluding internal notes, commissions, other parties' private information, and brokerage-only tasks.

## Sharing listings: chat plus a shared shortlist

Both client and assigned agent should be able to select **Share with my agent/client**, add a comment, and send a property card in Messages. Show the address, permitted photo, current permitted price/status, sender, and an Open property action. Resolve listings by source and listing ID rather than trusting arbitrary client-supplied display data.

The same reference can be added to a durable shared shortlist under Saved and surfaced as an update on Home. Suggested, shortlisted, viewing requested, viewed, and passed are relationship decisions, separate from MLS status. Show who changed the decision and when. Chat is the conversation; the shortlist is where both people can find and compare the properties later. Sharing does not automatically mark a property as shortlisted or book a viewing.

Support **Ask a question**, **Request a viewing**, and **Share feedback** from a listing and its chat card. A request gathers availability and waits for the agent to confirm an appointment. Reuse a canonical showing when one exists, avoiding a second calendar or duplicate inquiry. Calendar and deadline displays follow Workspace's local time conventions.

Keep **My notes** private to their author. Publishing a selected comment is an explicit action. Do not silently import or expose personal notes in the agent timeline. Repeated references should reuse the same property context. If inventory is no longer available, show that state and preserve the discussion; retain listing data/media only as permitted by the source rules.

## Search continuity and bringing existing saves into the account

The normal unified experience should preserve the client's current search through sign-in without an import workflow. Anonymous search state stays in the same consumer surface; the client explicitly chooses **Save to my account** for a search. Account saves then work across devices after sign-in. Keep **Share this search with my agent** separate and private by default. The assigned agent can propose a shared search without silently overwriting the client's criteria.

For earlier saves on existing separate origins, provide a migration path:

1. Offer **Bring earlier searches into my account** under Saved and during onboarding only when relevant.
2. Open the approved Prime America Search origin that owns those browser saves. Show saved searches and, separately, recent searches the client may select. Do not collect general browser history.
3. Transfer only selected, validated filters and labels through a short-lived, account-bound handoff. Validate exact origins, source/window, payload size, allowed fields, and return routes. Use a top-level flow rather than depending on iframe storage.
4. Show a review of what will be saved and who can see it; importing does not grant agent access by itself.
5. Deduplicate equivalent searches, report unsupported filters or account limits, and acknowledge persisted results before changing any browser-local copy. Retries must not create duplicates.
6. On shared devices or account changes, do not automatically attach another person's local saves. Keep sign-out/account-switch cleanup separate from the client's intentional local browsing choice.

The existing Search and Connect deployments use separate origins, so the target architecture does not make those old saves automatically readable. Saves from another origin, browser profile, or device require that source browser to participate. Importing arbitrary third-party saved searches is outside this increment. Provide a **Paste a Prime America search link** fallback. Import filters, not stale result snapshots. Keep personal notes and browser shortlists out of the first migration unless their visibility and mapping are designed explicitly.

The current browser and Connect sanitizers and limits differ. Establish one supported filter contract and equivalence rule for native Search, account saves, Home matching, and migration so a successful save cannot silently lose important criteria. Carry notification preferences independently; saving, importing, or opening Home does not subscribe someone to email or marketing.

Saved-search alerts follow reliable saving/sharing. Proposed initial options are Off, Daily, or Weekly, with per-search unsubscribe, confirmed new/changed listing rules, deduplication, and links back to Connect. Validate recipient eligibility and Search access before dispatch. The earlier handoff calls for alerts, but they are not currently implemented.

## Agent visibility and follow-up

Workspace → CRM → Person → Connect should show invitation status, assigned agent, selected journey, explicitly shared searches, shared shortlist, viewings, conversation, document requests, and the published client plan. Provide a link into the relationship's Connect view with the actual professional identity visible.

The assigned-client queue should prioritize facts that need work: client waiting for reply, unhandled viewing request, overdue agreed action, returned document needing review, and signature request awaiting follow-up. Display the last meaningful client activity with its type and time, rather than an unexplained engagement score.

Record minimal client activity events: search saved/imported/shared, property shared or shortlisted, viewing requested/confirmed/completed, message sent/replied, document requested/uploaded/reviewed, and disclosure sent/signed. Events need a stable ID, tenant, person, journey/context where relevant, actual actor, source record, and timestamp. Preserve distinction between client activity and agent or broker activity. These analytics/feed events do not independently establish the Business Events required to create a transaction or advance a confirmed business outcome.

The session manager's last-seen value is access administration, not a complete activity history or evidence of purchase readiness. Passive polling, background tabs, staff view-as, and repeated events must not inflate client engagement. Explain activity visibility to clients; do not log keystrokes, private note text, full browser history, or financial document contents into analytics.

Every read/write enforces current assignment, invitation, tenant, and scoped professional access on the server. Broker supervision stays visibly attributed and read-only. Reassignment/revocation invalidates access, including cached document or search views; direct file IDs and URLs never bypass these checks.

## Disclosures, PDFs, and e-signing

Proposed agent destination: **Workspace → Forms & Disclosures**. Also expose **Prepare disclosure** from the CRM person, journey, or Deal. This is a new approved catalog, not an existing verified Connect feature and not the Brand Hub marketing-template library.

Drive discovery found files named Agency Disclosure for Buyer and Seller, Agency Disclosure for Tenant, several generic copies, and completed client disclosure packets. Metadata alone does not establish that any is a current, blank, brokerage-approved master. Do not promote a signed client file or an old copy into a reusable template. Broker approval, source, revision, jurisdiction, effective dates, and retirement history belong to each approved form version.

Official starting references verified for this plan:

- [NYS buyer/seller agency disclosure PDF](https://dos.ny.gov/system/files/documents/2023/09/dos-1736-f-disclosure-form-for-buyer-and-seller_09.2021.pdf).
- [NYS landlord/tenant agency disclosure PDF](https://dos.ny.gov/landlord-and-tenant-disclosure-form-english).
- [NYS housing and anti-discrimination disclosure PDF](https://dos.ny.gov/housinganti-discrimination-form).

These are examples for the broker-approved catalog, not a complete legal requirements matrix. Applicability depends on jurisdiction, property/transaction facts, representation, and timing. Use broker-approved rules and an explicit review step; selecting Buyer or Investor is insufficient. Keep an agency-disclosure acknowledgment separate from an executed representation agreement.

Proposed flow: select person/journey → choose approved form version → prefill canonical brokerage, licensee, client, and applicable property facts → review agency choices and recipients → preview → send for signature → show status in Connect Documents → retain the completed PDF and signature evidence against the authorized business record. Never guess dual-agency choices. Allow recorded delivery/acknowledgment exceptions through a broker-reviewed workflow rather than fabricating a signature or automatic compliance pass.

The earlier product decision preferred revisiting OpenSign after the portal pilot; provider/API entitlement remains unconfirmed. This plan does not reselect a vendor or assume an integration exists. Launch signing only after that dependency, verified callback handling, correct signer authentication, duplicate/replayed event handling, decline/expiry/cancellation states, and document retention have been validated.

## Client document uploads

Proposed client destination: **Connect → Documents**, with **Requested**, **For signature**, **Shared with me**, and **Completed** views. An agent creates a request with a purpose, required recipient, permitted viewers, due date, and linked journey/business record. The client opens the request, sees who can access it, uploads from phone or computer, and gets a receipt. Uploading means submitted; agent review determines accepted or needs replacement.

Reuse Workspace Deal document records and required-document tasks when a Deal exists. Pre-Deal requests need an explicitly modeled authorized journey/engagement context; define how a later Property/Listing/Transaction link preserves ownership and history. Do not create a dummy Deal just to upload a file. This extension needs a documented domain decision during implementation.

Add client-specific authorized upload/download handlers; do not simply expose the generic staff document API. Enforce private storage, safe names, verified file types and size limits, upload completion validation, malware scanning/quarantine before sharing, access auditing, document versioning, and brokerage-defined retention. File contents and permanent public URLs do not belong in chat. Chat may link to a request the recipient is authorized to open.

For income, bank, identity, and loan documents, decide the permitted audience before enabling the request category. Offer lender-direct submission where appropriate instead of collecting files the brokerage does not need. Do not grant every journey participant access to another participant's financial documents. The deprecated Inventory Listing Vault ADR is not an active product requirement and should not be revived for this work.

## Dynamic Home feed

Home should feel like a useful feed that changes with the client's search and relationship. It combines discovery and actual progress while keeping responsibilities easy to find. It is personal to the signed-in client and selected journey; another client's activity is never public feed content.

At the top, show a compact journey switcher, Search entry, and **Needs your attention** area containing the highest-priority agreed action and upcoming confirmed appointment. A deadline must remain accessible even when newer property cards arrive. Below, show the feed with **For you**, **Properties**, and **Your journey** filters. Saved remains the durable place for all account searches and shared properties; My plan remains the complete checklist.

| Feed card | Source and reason shown | Main action |
| --- | --- | --- |
| New matches | Currently eligible listings matching an explicitly saved search; “Matches your Astoria 2-bedroom search” | View matches, save a property, or share with agent |
| Price/status change | Verified source change on a saved/shared property; show what changed and when | Open current listing or message agent |
| Agent recommendation | Property intentionally shared by the assigned agent, with their comment and actual authorship | View, shortlist, ask a question, or request a viewing |
| Agent update | Client-visible update or grouped conversation preview, linked to the original thread | Open conversation; opening Home does not mark messages read |
| Viewing update | Requested, confirmed, rescheduled, or canceled appointment from the owning workflow | Respond to request or open appointment |
| Journey progress | Published milestone, agreed task, or completed outcome supported by its owning record | Open My plan or complete the specific action |
| Document/signature request | Authorized request status and due date, introduced only when its workflow ships | Open the protected request; do not include sensitive document contents |

Use explicit preferences and business facts for relevance. Recommended ordering is: pinned attention items, then recent agent/appointment/journey updates, interleaved with relevant property discoveries. Order deterministically within groups using event time and a stable ID. Show a reason and timestamp; provide an optional Latest ordering. Group a batch of matches or a conversation update instead of emitting a card for every listing, message poll, or ingestion pass. Offer Hide on informational cards and search preference controls; hiding a card never completes a task, deletes a conversation, or unsubscribes an alert.

An illustrative buyer feed after the workflows ship:

1. **Needs your attention:** confirm the agent's proposed viewing time.
2. **Agent recommendation:** a property and a note explaining why the agent shared it.
3. **New matches:** three eligible properties matching the client's saved search.
4. **Saved property update:** a verified price change with the current listing link.
5. **Your journey:** a requested document, showing its purpose and permitted recipient.

These examples are design content, not live client facts. For a client with no saved search or updates, show a concise welcome, start/resume Search, contact their assigned agent, and create their first agreed plan. Do not fill empty space with fabricated activity, irrelevant urgency, or other clients' results. Avoid generic market commentary or an AI-written market feed in the first release; curated guidance can be added later with ownership and source dates.

### Dynamic behavior and data boundaries

Start with a server-composed, paginated feed and a lightweight revision check while Home is visible. A proposed first cadence is 30 seconds, with refresh on return to the foreground and after the client's own action. Use bounded requests, conditional/revision-based reads, cancellation, and backoff; skip background polling. Search has an existing checkpoint watcher that can inform this design, but it is not a complete account-feed service. Introduce push only if measured latency or load requires it.

After the user's own action, update the relevant card without waiting for the next poll. When external items arrive, show **New updates** and preserve the current reading/scroll position until the client chooses to display them. Refresh existing actionable status safely, including canceled appointments or revoked requests, without reordering the whole feed. Show a last-checked indicator; on connectivity failure retain only appropriately cached, still-authorized content with a stale state and retry. Auth/permission failures clear protected content and return to the appropriate access flow. Do not present browser polling as instantaneous MLS updates; freshness depends on the source's latest verified checkpoint.

Compose feed entries from canonical references and minimal event metadata, not a second mutable copy of every listing, appointment, message, or file. Persist stable event identities and explicit per-client state such as seen, hidden, and dismissed where needed. Resolve current access and permitted display data on reads. Use a snapshot/cursor for stable Load more pagination, deduplication across refreshes, and race-safe changes when a search or journey switches. Bound match groups and requests instead of rescanning all listings on each person's refresh.

For property updates, distinguish newly matched since the last verified baseline from newly listed. Initial feed imports/backfills must not label old inventory “just listed.” Price-drop cards require comparable prior and current eligible prices; an ingestion timestamp alone is not proof of a price drop. Define source checkpoint/event identity and relisting behavior. Recheck removals and listing permissions before showing cards/media; keep an unavailable reference only where source rules allow. An open-house announcement and a private confirmed viewing remain different event types.

Authorization applies before grouping, counts, cursors, or cards are returned. Respect each client's journey and document permissions. Exclude internal CRM notes, other parties' information, private personal notes, unpublished seller work, and financial document contents. A private search can power its owner's matches without becoming visible to the assigned agent. The agent sees explicit shared actions and the agreed activity notice, not a copy of every personal feed impression. Feed refresh/viewing does not reset inactivity or inflate client activity; genuine interaction follows the existing activity policy. Feed seen/hidden state is separate from message-read acknowledgments, signature completion, tasks, and email preferences.

## Role-aware dashboards and metrics

Buyer/tenant Home feeds emphasize matches, agent recommendations, decisions, and viewings. Seller/landlord feeds emphasize their own property, client-visible preparation/marketing updates, showings, and offer/application progress; browsing unrelated properties is not their default feed. Investor views follow the selected buying/selling/leasing journey and add comparisons only when sourced inputs and assumptions exist. Multiple-journey clients can switch context, with an explicitly selected All journeys view later if it remains understandable. Applications, offers, viewings, and closed outcomes use their owning business records rather than manual counters in Connect. Show confirmed events and clear empty states instead of an invented readiness score or unsupported progress percentage.

Workspace should start with four actionable counts: **Clients awaiting reply · Viewing requests · Overdue client actions · Documents awaiting review**. Each count opens the exact filtered records. Add a small trend panel after event definitions are reliable.

| KPI | Definition and source | Important boundary |
| --- | --- | --- |
| Invitation activation | Invitations first accepted within 7 days ÷ successfully sent invitations in a cohort with a full 7-day observation window | Sender acceptance is not proof of inbox delivery; separate failed sends, revoked grants, and test records |
| Active clients, 7 days | Distinct invited CRM people with at least one meaningful authenticated client action in the last 7 days | Not sessions, passive polls, staff actions, or duplicate events |
| Clients awaiting reply | Distinct conversations with an unresolved client message after the latest professional response | Unread is not the same as unanswered; reopening a thread does not resolve it |
| First response time | Median elapsed time from first unanswered client message to the next professional response | Show pending age separately; any business-hours version needs an explicit office calendar |
| Viewing requests pending | Requests without a confirmed appointment, decline, or cancellation | An open-house listing or message draft is not a confirmed viewing |
| Client actions overdue | Incomplete client-visible actions with a passed due date | Exclude hidden/internal actions and not-applicable items with recorded reasons |
| Documents awaiting review | Submitted document requests still awaiting professional review | File receipt is separate from acceptance/completeness |
| Signature completion | Fully completed signature requests ÷ sent requests in a defined cohort; also show pending age and declined/expired/voided counts | Available only after signing integration; not a blanket legal compliance score |

Use tenant-local date boundaries, explicit period and numerator/denominator labels, permission-filtered drilldowns, and a visible data freshness time. Use “No data yet” when instrumentation does not exist. Introduce tour/offer/closing conversion only when canonical outcomes and cohort definitions are trustworthy. Do not infer qualification from protected traits, financial-file contents, or browsing intensity.

For the feed itself, monitor freshness-check failures, duplicate-card rate, and actionable-card completion against owning workflow records. If visible-card engagement is later instrumented, count actual visible presentations and explicit actions rather than fetches, exclude staff/test sessions, deduplicate events, and define the observation window. Feed clicks are a product-use measure, not client qualification or evidence of a transaction outcome. Do not optimize Home for time spent or endless scrolling.

## Delivery sequence and acceptance

**Increment 1A — Native Search inside one consumer experience.** Complete the applicable private pilot acceptance and define the narrow authorized Search service contract. Extract the shared native results/map/listing flow, add Connect account navigation/actions, preserve browse-to-sign-in state and Back/Forward, and reconcile existing listing-note work. Use the private pilot entry until hostname/public release decisions are ready. Make selected local-to-account saving the normal path; support legacy cross-origin migration as a compatibility path.

Acceptance: browse and filter without an iframe, pan the map, open a listing, sign in, and return to the same context; Back/Forward and mobile navigation remain correct. Account-save a selected search and reopen it on a second device. Verify supported filters and listing eligibility match the existing Search service, private notes remain private, canonical public pages remain valid, and authorized clients can access the intended Search data without disabling owner-only preview controls. Test blocked local storage, shared-device account switching, unsupported legacy filters, command retries, cross-client isolation, reassignment/revocation, and read-only supervision. Avoid unnecessary map reloads and duplicate Search requests during shell navigation; include appropriate accessibility and performance checks.

**Increment 1B — Feed Home and shared property workflow.** Introduce the personal Home feed, pinned next actions, journey context, property cards/shared shortlist, explicit search sharing, Workspace Connect tab, attention queue, and minimum event definitions. Start Home with verified saved-search match groups, explicit agent shares, conversation updates, and supported appointment states. Use canonical showings when confirming viewing requests. Add published tasks/milestones only when a real source and client visibility exist. Suppress document/signature cards until those workflows ship.

Acceptance: an agent's share appears once on the correct client's Home and opens the native listing; a saved-search change produces a correctly labeled match group; a client can share back, request and confirm a viewing without duplicate records, and see the correct agent queue. New updates do not jump the reading position. Refresh, Load more, hiding informational cards, offline/retry, journey switching, and repeated delivery preserve stable entries. A feed preview does not mark a message read or complete a task. Verify source removals, backfilled inventory, genuine price changes, canceled appointments, filtered counts, and private-note/document isolation. With no data, show useful setup actions. Confirm role-aware seller/landlord content and exclude passive refreshes from session extension and engagement metrics.

**Increment 2 — Documents and approved forms.** Establish the master catalog and applicability review, create scoped document requests, safe client uploads, professional review, and client document status. Add document/action KPI cards. Then add saved-search notifications with recipient controls once Search eligibility and preference handling are verified.

Acceptance: send the correct version to the correct client, upload and replace a requested file, review it in the owning Workspace context, deny another client's direct file access, and verify quarantine, revoked access, audit history, and retained versions. Validate pre-Deal scope and the later Deal link without broadening file access.

**Increment 3 — E-signing and deeper journey progress.** Validate provider entitlement and integrate the first agency disclosure flow. Surface completed evidence, reminders, and signature KPIs. Extend confirmed tour, offer, application, and closing milestones through existing business records as each workflow is ready.

Acceptance: agent reviews a prefilled approved form; the intended signer completes it; verified provider evidence produces one completed artifact; duplicate/out-of-order callbacks cannot corrupt state; decline, expiry, and voiding are visible. Broker supervision cannot send or alter a request. Completed files remain private and attached to the correct record.

Implementation must pass the repository's unit/integration tests, typecheck, production build, and applicable Worker dry runs before a private rollout. Validate controlled desktop/mobile flows and real permissions. Do not deploy the old worktree's Workspace snapshot over the current integrated app. Public Search release and bulk client onboarding remain separate rollout decisions.

## Inputs to settle during implementation

- Broker-approved master forms and requirements matrix, including jurisdiction and form maintenance owner.
- Allowed document categories, recipient visibility, lender-direct choices, and retention policy.
- Published client journey milestones and which existing internal tasks are appropriate to share.
- Saved-search sharing explanation and alert cadence/consent copy.
- Final unified consumer origin, route ownership, cookie scope, and canonical/redirect plan before public routing changes; native shared presentation can be validated privately first.

These inputs do not block building the shared property workflow. They do block sending legal documents or accepting sensitive files under an undefined audience or policy.

## Evidence used

- `docs/connect-portal-pilot.md` and `docs/connect-client-access.md`: private pilot/deployment evidence and access boundaries.
- `src/connect/main.tsx`, `src/connect/Conversation.tsx`, `worker/lib/connect/portal.ts`: current dashboard, messages, and saved-search authorization.
- Connect worktree `src/connect/ListingActions.tsx` and `src/connect/PropertySearch.tsx`: current private-note and message-draft work, not verified deployed.
- `scripts/mls-grid/saved-searches.mjs`: browser storage, filter validation, recent searches, and deduplication.
- Connect worktree `scripts/mls-grid/app.mjs`, `search-map.mjs`, and Search service routes: reusable capabilities plus page-global presentation assumptions that require extraction for the native experience.
- Connect worktree `scripts/mls-grid/search-updates.mjs`: existing foreground checkpoint watcher, not an implemented client Home feed.
- `src/components/transactions/TransactionDocumentsTab.tsx` and `src/components/documents/DocumentUploader.tsx`: existing professional document surfaces.
- ADRs 006, 009, 010, and current Workspace ADR 020: people, evidence, consent, inquiries/showings, seller journeys, and deal-party boundaries. ADR 002 is explicitly reverted despite stale glossary references.
- Connected Google Drive metadata searches for “agency” and “disclosure”: existing PDFs found, content/currency/approval not established; no files moved or shared.
- Official NYS DOS form sources linked above, checked December 2, 2026.
- [ADR 026](adr/026-connect-as-account-layer-around-search.md): accepted Search/Connect direction and Home-feed boundaries; implementation is pending.
