# Operations project access and team invitations

Status: implemented and deployed October 9, 2026, following authorization on October 8. The access decision is recorded in ADR 016.

## Intended behavior

Projects belong to one responsible agent and an explicitly invited team. Admins and brokers retain oversight of every project in their brokerage tenant. Ownership refers to the responsible agent, including when an admin or broker creates the project on that agent's behalf. The creator and owner are recorded separately.

For agents, “their projects” means projects they lead plus projects whose team invitation they have accepted. The interface distinguishes these as My projects and Shared with me. An invitation grants access only to its project. Assistants never inherit a principal agent's entire Operations portfolio.

| Workspace role | Project visibility | Create project | Organize/filter | Team management |
| --- | --- | --- | --- | --- |
| Admin | All projects in their tenant | Own or on behalf of an agent | All agents; group/filter by project lead | Invite/remove members, transfer ownership, delete |
| Broker | All projects in their tenant | Own or on behalf of an agent | All agents; group/filter by project lead | Invite/remove members, transfer ownership, delete |
| Agent / salesperson | Projects they lead and accepted team invitations | Own projects only | My projects; Shared with me; status/search | Invite/remove members on projects they lead |
| Assistant | Accepted team invitations only | Never | Invited projects; assigned work | Cannot invite, transfer ownership, or create/delete projects |

All visibility above is tenant-scoped. Admin is not a cross-tenant permission. Workspace roles outside these four receive no Operations access unless a later policy explicitly grants it.

Within a project, use two team responsibilities: lead and contributor. Admin/broker oversight is implicit and does not require an invitation. An accepted contributor can collaborate on deliverables, shared assets and tags, and comments. Project settings, phase changes, linked-record changes and team administration remain with the lead or management. Existing broker/admin approval authority remains; assistants cannot become required reviewers or grant approvals. A separately assigned agent reviewer still needs accepted project access. Project deletion remains admin/broker-only.

Example: an admin creates the current listing project for Gobinda Lama. Gobinda is the responsible agent; the admin remains the creator. Gobinda or management invites Enisa Pjetrovic and an assistant. After acceptance, both can work in the project. Another agent cannot see its card, tasks, discussion or uploaded agreement. Admins and brokers can find it under Gobinda's agent filter.

## Findings in the current implementation

- `worker/lib/operations.ts` lists projects using `tenant_id` only. Detail and update handling likewise lacks project ownership/membership authorization.
- `worker/lib/operations-files.ts` verifies the project tenant before reading/uploading an R2 object; it does not verify the requesting user's project access.
- `operations_projects.owner` is a display-name string. It cannot reliably support ownership, same-name users, name changes, or creation on behalf of an agent.
- `workflow.collaboratorIds` provides visual team selection, not permission enforcement, invitation acceptance or revocation. Task assignment also does not establish access.
- The member roster/assignment validation excludes assistants. Navigation excludes their Projects entry, while the Operations route itself uses a general authenticated route.
- `/api/operations/records` searches CRM contacts and Deals across a tenant. Scoping project cards alone would leave this additional discovery path open.
- The project editor sends a whole-project PUT. A contributor could forge owner, membership, approval or settings fields unless the server checks the allowed changes.

## 1. Establish ownership and membership

Add `owner_user_id` and `created_by_user_id` to projects, keeping existing names as display/history data. For new projects:

- Salespersons create with their own user ID as owner; reject attempts to name another owner.
- Admins/brokers use a workspace-user selector to create on behalf of an agent. Validate that the owner is active and belongs to the same tenant.
- Reject manual project creation by assistants at the API.
- Agreement-driven kickoff resolves the responsible agent from authoritative linked ownership. The verifier/creator does not automatically become the project owner, particularly when acting on behalf of someone else. If ownership cannot be resolved, require management resolution rather than guessing.

Add a normalized `operations_project_members` table with tenant, project, user, invitation state, inviter, invitation/acceptance/revocation timestamps, expiry and invitation revision. Use a unique project/user membership and indexes for tenant/user/state queries. Represent pending, accepted, declined, revoked and expired invitations explicitly; the project owner is stored on the project and must never be removable through a member operation.

New membership comes only through dedicated invitation actions. Stop accepting `workflow.collaboratorIds` as an access grant through project PUT. Assignees must be accepted project members or management. Choosing an assignee outside the team prompts an invitation and cannot silently bypass acceptance.

Record invitations, acceptance, removal and ownership transfer in server-attributed Activity. Preserve the actor independently of the new owner/member. Keep membership changes separate from ordinary deliverable edits so a stale project editor cannot restore revoked access.

## 2. Enforce one project access policy on the server

Put ownership, accepted membership and management oversight in one Operations access module. Its interface supplies allowed actions and applies the same visibility predicate to project queries. Return capabilities with each project for consistent controls in the frontend; the server remains authoritative.

Protect all paths:

- Portfolio list, agent filters, counts, pagination, work/review queues and exports.
- Direct project detail, whole-project updates, comments, deliverables and procedure application.
- File upload/download before reading or writing R2; use private `no-store` responses so browser caches do not bypass a later revocation on a new request.
- Team lookup, invitations, acceptance/decline, removal and owner transfer.
- Record search/detail/linking, including requests forged outside the UI.

For lists, filter authorized projects in SQL before pagination or loading their tasks/comments. Agent-filter parameters may narrow authorized results but never broaden them. For inaccessible direct IDs, use a consistent not-found response without disclosing the project.

Check protected changes in project PUT: contributors cannot change ownership, team membership, settings, phase, linked IDs or review authority by submitting a larger JSON object. Preserve optimistic concurrency and guard writes against current access so a revoked member cannot win an in-flight save. Invitation acceptance must atomically check recipient, active user/tenant, current pending state, expiry and revision; an earlier invitation cannot be replayed after revocation/reinvitation.

Scope team member selectors to accepted members plus authorized management. Offer a minimal same-tenant candidate directory only to users allowed to invite. Enable assistants as contributors without depending on broad principal delegation.

A project invitation does not grant access to all CRM contacts, Inventory records or Deals. Record pickers must honor each owning module's permissions and agent scope. Linked project snapshots may be visible within the invited project, but opening the full canonical record still uses that module's existing access rules. An assistant's project invitation does not create a CRM/Transactions assistant assignment.

## 3. Build the agent and team experience

- Admin/broker Projects: All agents dropdown with avatars, optional grouping by responsible agent, and an ownership-review queue for unresolved legacy projects. Counts and task queues follow the selected filter.
- Agent Projects: My projects and Shared with me. Creation preselects the signed-in agent, with no arbitrary owner-name field.
- Assistant Projects: Invited projects and My assigned work, with no create action. A pending invitation appears in an invitation inbox but exposes no deliverables, comments, links or files before acceptance.
- Project Team panel: lead, accepted teammates and pending invitations with clear states. Authorized users can invite, cancel pending invitations or remove contributors. The recipient can accept, decline or leave. Ownership transfer requires management and an active eligible replacement; it does not silently retain the previous owner's access.
- Keep the existing avatars, comments, deliverables, assets and phases. Invitations make their collaboration permissions explicit.
- Use in-app invitations/notifications initially. External email and inviting people who are not already workspace members are separate scope.

## 4. Migrate existing projects safely

Produce a management-reviewable ownership report before enforcement. Resolve legacy ownership from an exact, unique active tenant user match and authoritative linked ownership when they agree. Do not assign a project to the admin who happened to create it, or treat task assignees as owners. Ambiguous/conflicting/unmatched projects remain visible to management only until resolved.

For the current Gobinda/Enisa project, explicitly confirm Gobinda as lead and invite Enisa; do not assume the creator is the lead. Preserve IDs, tasks, approvals, dates, comments, assets and linked records.

Treat legacy collaborator selections and task assignments as team candidates for management review, not automatic accepted memberships: the old tenant-wide editor allowed other users to change that JSON. Issue explicit invitations after validation. Produce a report of assignees who will need invitations so their work is not silently stranded.

Apply additive schema changes and backfill before enabling the access policy. Deploy scoped backend queries and role-aware UI together. Enable assistant invitation access only after every project/file/write path is guarded. Retire name-based ownership and JSON-based access grants. Do not use tenant-wide access as a fallback when migration data is incomplete.

## 5. Verify and release

Required behavior coverage:

- Same-tenant admin/broker oversight and agent filtering; all roles rejected across tenants.
- Owner access, unrelated-agent denial, pending-invite denial and accepted co-agent access.
- Assistant acceptance and task collaboration; manual creation denied even with a forged owner/body.
- Revocation immediately blocks subsequent detail/file/write/export requests, including stale/in-flight saves.
- Invitation replay, expiry, cancellation, self-invitation, foreign recipients, disabled users and forged membership changes.
- Contributor updates cannot transfer ownership, change settings/links, change review authority or restore revoked teammates.
- Unauthorized IDs, assignee selections, record searches, cached file paths and pagination/counts do not expose unrelated projects.
- On-behalf creation and verified-agreement kickoff use the responsible agent; duplicate kickoff preserves existing ownership and team.
- Legacy unresolved ownership remains management-only; migration preserves project data and approval stamps.
- Concurrent team/work updates preserve existing conflict handling and cannot overwrite a newer membership decision.

Browser verification uses separate admin, broker, two-agent and assistant fixtures, including Gobinda/Enisa's team flow, desktop/mobile filters, invitation acceptance and removal. Run `npm test`, `npm run typecheck`, `npm run build`, and Wrangler dry run before applying the reviewed migration and deploying. Perform production smoke checks for list/detail/file denial and correct team access.

During implementation, record the project-access decision in a proposed ADR, update `CONTEXT.md`, `ROLE_MATRIX.md` and the Operations workflow documentation, then mark the ADR accepted once implemented. Keep this project invitation model explicit relative to ADR 010's separate Journey/assistant delegation rules.

## Delivery sequence and completion criteria

1. Ownership schema, creation rules and reviewed legacy backfill.
2. Central authorization, scoped lists/details/files/search and protected writes, with behavior tests.
3. Project invitation actions, acceptance/revocation and contributor collaboration, with behavior tests.
4. Agent organization/filtering and assistant/team interface, followed by browser verification.
5. Required checks, reviewed migration, coordinated deployment and production access smoke checks.

Complete when an unrelated agent cannot discover or access the project through any Operations path, Gobinda and accepted invitees can collaborate, assistants cannot create projects, and admins/brokers can oversee and filter their tenant's full portfolio. This is one coordinated access-control release; an isolated frontend filter is not sufficient.
