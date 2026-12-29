# Operations project workflow

Operations is the team's execution view for an engagement. Journey retains the seller engagement plan; CRM owns people, Inventory owns property/listing facts and the document vault, and Transactions owns deal stages and contractual dates.

## Team experience

Workspace navigation groups Projects, Deals and CMA under Operations. Deals and CMA keep their `/transactions/pipeline` and `/transactions/cma` routes and existing transaction access checks; Projects opens an invitation-scoped view for assistants without granting Deal or CMA permissions. The sidebar carries forward the old Deals group's expansion preference to Operations.

- Projects provides searchable project cards, current phase, actual task completion, next deliverable, overdue work, a personal work queue, and a review queue.
- A project opens to the next deliverables, MLS requirements and its own current-week agenda. Deliverables, Calendar, Assets, and Activity are views within that project. There is no separate portfolio calendar.
- Inventory's evidence-backed agreement verification automatically creates an active, linked Operations project. Repeating the same verification reuses the project and preserves customized work. The signing date uses New York time; the initial launch target is signing plus seven days and should be confirmed in project settings. Manually created projects require a signed date and human confirmation. The first-week procedure generates 12 preparation deliverables, five MLS deliverables and 21 content placeholders. Publication dates anchor to target launch; creation deadlines anchor to signing.
- Under Contract and Closing procedures are applied with confirmed contract/closing dates. Reapplying a procedure adds only missing preset items. Existing customized work is preserved.
- Tasks have one responsible workspace user, instructions, deadline, phase, blocker, attached assets, and optional reviewer. Dependencies cannot contain cycles.
- Work states are To do, In progress, In review, Changes requested, Approved, and Done. Required approval can be granted by the assigned reviewer or a broker/admin. Changing reviewed content or asset versions invalidates approval. Brokers/admins control required reviewers.
- The calendar supports week/month views, clickable work and publication items, and dragging dates. Tasks with dependents open the editor so users can review affected work. Date inputs provide the equivalent action on mobile.
- Assets accept HTTPS links and JPEG/PNG/WebP/PDF/MP4 uploads up to 20 MB. Large media and canonical property documents remain in Inventory's vault. Project files require current project ownership, accepted membership or management oversight; responses are private/no-store.
- Content placeholders store platform, caption, assets, creation deadline, publication date, scheduling link, and planned/scheduled/published state. CSV export supports transfer to the selected social scheduler.
- Comments are append-only, server-attributed to the authenticated user, and may belong to a task. Work-status changes are preserved in Activity.
- Project results include sold, leased, withdrawn, expired, and cancelled. Progress reflects completed deliverables; phase changes do not add arbitrary progress.
- Admins/brokers may delete a project in Project settings after typing the exact word `delete`. The API enforces role, tenant, confirmation and current version. Deletion removes its tasks/comments; linked CRM, Inventory and Deal records are preserved.

## MLS launch requirements

Each project shows the five OneKey requirements and links to their official guidance. New marketing presets include five MLS deliverables; existing projects can add only the missing items. Inventory completion and MLS drafting now start on signing day, ahead of the week-long marketing preparation.

- [Mandatory entry (Rule 302)](https://support.onekeymls.com/hc/en-us/articles/37010139901204-Rules-and-Procedures-Violation-Overview): use the Listing Date, with the next calendar day's midnight deadline in New York time. A later date requires an explicit provision in the agreement.
- [Clear Cooperation](https://support.onekeymls.com/hc/en-us/articles/35177831768596-2-27-25-From-the-Desk-of-the-CEO-Ensuring-Fair-Housing-and-Equitable-Access-with-Compliance-to-Clear-Cooperation): record the confirmed one-business-day deadline when public marketing begins. The broker confirms the business-day calendar and applicable exceptions; a planned launch does not confirm actual public marketing.
- [Front exterior photo](https://support.onekeymls.com/hc/en-us/articles/43263101370388-Photograph-Required-for-All-Listings): recording the actual MLS entry timestamp displays an exact 24-hour deadline, including across daylight-saving changes. Applicable business listings and written seller instructions are documented in the deliverable.
- [Data accuracy](https://support.onekeymls.com/hc/en-us/articles/43272204762388-Substantially-Complete-and-Accurate-Information): verify address, tax ID, facts and required fields against official records before submission.
- [Original Listing Date (Rule 310.5)](https://support.onekeymls.com/hc/en-us/articles/43263287640596-Original-Listing-Date-Retained): track the retained date and evidence for re-lists by the same broker in the same property class before original/extended expiration. A withdrawn/cancelled property off market for at least 60 days may qualify for a new signed agreement and date.

MLS dates are recorded in Project settings. Updating them recalculates open MLS deliverable deadlines; completed work remains in history. These records track team confirmation; there is no direct MLS submission or verification integration.

## Access and integrity

Operations uses stable owner IDs and accepted project invitations (ADR 016). Admins/brokers see all tenant projects and filter/group by lead; Ownership review shows unresolved projects. Salespersons choose My projects or Shared with me. Assistants see accepted invitations and assigned work, with no creation or review controls. Contributors cannot change settings, phase, links or review authority. Pending invitations appear in an inbox with Accept/Decline and expire after seven days. Team management supports invite, cancellation, removal and leaving; management alone transfers the lead.

New assignees must be active accepted members, the lead or management. Historical unchanged assignments remain in the work record while management arranges invitations. Reviewer choices exclude assistants. Existing required-review deliverables cannot be deleted or stripped of required review by a non-management user. Project linking uses the actor's canonical module read permissions and agent scope; an invitation does not expand those permissions.

Project updates use an optimistic version with a unique command ID. The version claim and all task/comment writes run in one D1 batch; dependent writes are guarded by the winning command. A conflict returns HTTP 409, leaves the other person's work intact, and preserves the local editing form until the user reloads/retries.

The portfolio endpoint returns pages of 100 projects and loads associated tasks/comments in two queries per page rather than per project. The frontend loads remaining pages as needed.

## External integration boundaries

The listing detail page no longer includes the manual business-event verification panel. The backend verification endpoint still starts a project for an evidence-backed executed agreement; retries cannot duplicate the project or agenda. Projects can also be created manually with a signed date and human confirmation. Direct e-signature-provider ingestion is not configured. A signature-provider webhook must validate its evidence and tenant identity before recording the verified business event.

Automatic social publication is not configured. Planned dates are not a posting service. Users schedule approved work in their external scheduler and save the link; Scheduled and Published are explicit user-confirmed states. No credentials or invented publishing-success states are used.

Asset-creation links open the existing Brand Hub and Inventory tools. Operations coordinates and reviews deliverables rather than duplicating their creative editors or canonical vault.

## Release and verification

Apply Operations migrations `042_operations_projects.sql`, `061_operations_workflow.sql`, `063_operations_comment_authors.sql`, and `064_operations_project_access.sql` in order. Existing projects retain IDs, tasks, and comments; added workflow/detail fields default to empty objects. Deploy the gateway and built frontend together after `npm test`, `npm run typecheck`, `npm run build`, and a Wrangler dry run.

Regression coverage includes invalid calendar dates, local calendar-day keys, template date anchors and idempotent application, concurrent writes, approval forgery, review invalidation, append-only comments, unsafe URLs, cross-tenant links, and cyclic dependencies. Browser QA uses fictitious client fixtures.

The October 5, 2026 release passed 55 Vitest suites (408 tests), the repository typecheck and production build, scoped frontend ESLint, and Wrangler's bundle dry run. Agreement coverage includes gateway kickoff, New York date boundaries, duplicate verification preserving customized tasks, tenant/role rejection, unavailable property metadata, and explicit recovery after database failure. Desktop browser QA confirmed task editing and saving; mobile QA confirmed the project layout at 390 px without page overflow. Production smoke checks cover the Operations page and assets, health endpoint, authentication rejection, and required database columns.

The follow-up sprint passed 56 suites (417 tests), typecheck, build, scoped Operations lint and the Wrangler dry run. Added coverage verifies deletion role/tenant/confirmation/version checks and cascading task/comment removal while linked records survive; MLS deadline anchors, timestamp validation and the exact 24-hour clock across DST are also covered. Browser fixtures confirmed removal of portfolio calendar/intro copy, sidebar Feedback placement, project MLS deadlines and typed deletion gating.

## Project collaboration and linked records

The phase strip uses Pre-Listing Due Diligence, Listing Agreement Signed, Marketing, Under Contract, Closed, and Completed. Signed manual and evidence-created projects start at Listing Agreement Signed. Existing Marketing Plan and Launch phases display as Marketing; existing Closing preparation displays as Under Contract. Legacy procedure keys are retained to avoid duplicating customized deliverables. Closing preparation tasks belong to Under Contract and confirmed closing/follow-up tasks to Closed.

Lead/management project settings searches accessible active CRM contacts and Deals, and Inventory listings by name/address, with module permissions and agent ownership enforced. Inline creation uses each owning application's API; selecting a record is staged until project settings are saved. The creation button creates a real canonical record immediately, even if the settings dialog is subsequently cancelled. No linking action verifies a business event.

Selected collaborators are active workspace users, independently of deliverable assignees and reviewers. Profile photos and initials identify project collaborators, task assignees, comment authors and Deal chat participants. New comments store the authenticated user ID while existing author text is preserved for history. Legacy comments use a profile photo only when their name uniquely matches a current member.

Deliverable details keeps assignment, work status and deadline prominent. Instructions, dependencies/review, files and publication details expand independently. Project assets include a generic Link type for Drive references and other HTTPS resources; editable comma-separated tags are normalized and support search and filtering. Tags organize assets and do not change their document scope or canonical ownership.


## Ownership migration and agreement kickoff

Creation records the responsible owner separately from the creator. Agents cannot nominate another owner; assistants cannot create. The management lead selector creates on behalf of an active eligible Workspace user. Agreement kickoff takes ownership from an unambiguous linked Deal; it leaves ownership unresolved if no trustworthy responsible user is available. The verifier remains the creator and never becomes the lead merely by verifying.

Migration 064 preserves project work and accepts only unique eligible legacy name matches without conflicting direct/listing-linked Deal ownership. Unresolved projects remain management-only. Legacy collaborators and task assignments do not automatically grant membership. The production ownership review is in `docs/operations-project-ownership-report.md`.


## Project access release — October 9, 2026

Migration 064 was applied and Worker version `e3cc7f96-960d-4d5c-aa76-52ad1b4f7ab0` deployed with the built frontend. Validation passed: 60 Vitest suites / 463 tests; repository typecheck; changed Operations Worker module typecheck; production build; scoped Operations ESLint; Wrangler dry run; separate security review. Browser fixtures covered admin/broker agent filters, on-behalf creation, owner invitations, co-agent/assistant acceptance and work, contributor controls, removal, and desktop/mobile views. Existing record search/create/link, simplified deliverable saves, and asset tag edit/filter checks also passed.

Production smoke checks returned HTTP 200 for the page and current frontend bundle, and HTTP 401 without a session for project lists/details, invitations, roster and file routes. Remote verification confirmed migration 064, Gobinda's owner ID, no unresolved projects, and Enisa's pending invitation with zero accessible projects before acceptance. No external email is sent; Enisa uses the Projects invitation inbox.


## Connected records and live collaboration — November 5, 2026

See ADR 024 and `docs/operations-connected-live-release.md`. Projects retain three primary references, with a visible card and focused management dialog. Authenticated Listing/Deal/CRM pages show only related projects available in the viewer's scope; Listing and Deal pages can start a project with accessible source references. Record links retain canonical module permissions and do not expand the project invitation. Additional people remain in Deal Contacts.

Online avatars identify current viewers separately from permanent teammates. Deliverable work, comments and saved updates appear live. Task-specific commands protect competing field changes while allowing unrelated work. Descriptions and captions merge simultaneous text edits; carets appear only inside their editor on desktop. Approval remains explicit and compares the reviewed content and attachments. Reconnecting feedback preserves drafts in the open page; browser closure is not an offline save.
