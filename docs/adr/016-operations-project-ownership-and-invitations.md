# ADR 016: Scope Operations projects by responsible owner and accepted invitations

Status: Accepted, October 8, 2026.

An Operations Project has a stable responsible owner (`owner_user_id`), separate from its creator (`created_by_user_id`). Admins and brokers oversee every project in their tenant. Salespersons access projects they own and projects whose invitation they accepted. Assistants access accepted invitations only and cannot create or lead a project. No user inherits a principal's Operations portfolio through CRM or Transaction delegation.

The lead manages project settings, phases, canonical links and invitations. Accepted contributors work on deliverables, assets, tags and append-only comments. Required approvals retain the existing management/assigned-reviewer rule; assistants cannot approve or become reviewers. Only management transfers ownership or deletes projects. Transfer removes the previous owner's implicit access and clears explicit memberships for both affected leads; access can subsequently be restored by an explicit invitation.

Normalized project memberships record pending, accepted, declined and revoked states, expiry, invitation revision and actor. Pending invitations disclose only their invitation metadata. Acceptance guards the current recipient's active role/tenant, database current time, state and revision atomically. Expired invitations can be reissued; old revisions cannot be replayed. Revocation remains available for disabled or role-changed members. Every team mutation bumps the project version and records activity, so stale whole-project writes cannot restore membership.

One visibility predicate protects SQL lists before pagination, detail, roster, writes and private file access. Unrelated or foreign project IDs return 404. Contributor PUT validation protects ownership, creator, settings, workflow, links and review authority. Version claims guard current visibility, and dependent writes share one D1 batch guarded by the winning command. Files use private/no-store responses and recheck upload access after reading the body. An authorized download already in progress cannot be recalled.

Project invitations do not grant CRM, Inventory or Deal permissions. Record search and new links honor module permissions and agent ownership. Assistant invitations do not create delegated canonical-record access. The owning module still authorizes opening a linked record.

Migration 064 preserves existing project data and backfills only exact unique active eligible name matches without a conflicting direct or listing-linked Deal owner. Ambiguous or unmatched ownership stays management-only. Historical creators remain unknown instead of being inferred from a linked record. Old collaborator JSON and task assignments are review candidates, never automatic access grants. Agreement kickoff resolves the responsible owner from an unambiguous active listing-linked Deal; its verifier is only the creator. Missing ownership does not stop the agreement clock, but requires management resolution.

This policy is separate from ADR 010: Seller Journey assistant membership continues to require its own delegation rules. The Operations Team panel and invitation inbox govern project collaboration only.
