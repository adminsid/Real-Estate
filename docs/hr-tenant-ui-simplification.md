# HR and Tenant Management simplification

Team & HR owns the brokerage roster, shared onboarding/offboarding records, invitations and compensation workflows. Tenant Management owns administrative access, permission exceptions, organizations, impersonation audit and system status. Both use the same Workspace users and invitation endpoints.

## Navigation and daily work

- HR: People, Workflows, Invitations, Compensation. People and Workflows use 20-row server pagination. Search, filters, selected workflow and page live in the URL.
- Tenant Management: Access, Organizations, Audit, System. Access switches between users and the shared invitation screen. A single Manage button replaces the account action icon strip.
- Read-only HR profiles expose Overview, Workflow and Compensation. Profile edits are explicit. License fields, completed checklist steps, legacy settings and uncommon account actions are disclosed when needed.
- Native dialogs keep keyboard focus inside the active task. Narrow content panels use cards with reachable View/Manage actions.
- Workspace access, email verification and last sign-in are separate facts. Completing an offboarding checklist step records confirmation; it does not revoke access or perform the external task.
- The permissions editor shows the actual saved grant/deny model. The old Own/All toggle never had backend persistence; this change does not introduce new data visibility rules. Role and module policies continue to determine record visibility.
- Permission drafts survive failed background refreshes. Changed remote permissions preserve the draft and require an explicit discard/reload before saving. Close/tab changes warn about unsaved edits.
- Organizations show authentic empty and failure states rather than fabricated fallback records.

## Loading

Directory rows and matching counts execute concurrently with identical tenant-scoped filters. Workflow progress is loaded for the visible people or focused profile. Focused workflow reads retain editor attribution. Compact profile reads defer permission resolution until Permissions opens; the default full profile API contract remains available.

Recent HR resources use a bounded, 30-second memory cache scoped by tenant, user, role and permissions. Mutations invalidate resources and prevent older responses from repopulating the cache. Expired views revalidate on focus while retaining their content. Search is debounced 200 ms and outdated requests are aborted. Financial tools, audit, organizations and system views load on demand. The compensation area obtains the full agent directory only when opened because its existing financial tools require all agent choices.

## Verification

Controlled Chromium checks use synthetic people and 150 ms API delay. In Vite development Strict Mode, initial HR requests changed from 8 requests across directory/workflows/invitations/commission to 2 directory requests (the development effect replay). Production does not replay that effect. Six typed search characters previously made 6 requests; the new screen makes 1. A cached People return measured 24 ms in this harness. These are controlled UI measurements, not production latency guarantees.

Desktop checks cover 1024, 1280 and 1440 widths; mobile checks cover 390 pixels. Checks include pagination/search reset, profile save, onboarding/offboarding, shared invitations, permission save and draft conflicts, account access updates, audit/system navigation, organization errors, linked HR-to-compensation navigation, and role boundaries. Real SQLite HTTP tests verify filtered totals, cross-tenant exclusion, credential stripping, workflow filters, editor names, audit records beyond 50, and the corrected broker welcome-email target guard.

No database schema migration or identity-provider cutover is required.
