# ADR 032: Scalable HR Hierarchy, Compliance Readiness, and NY DOS Recruiting Pipeline

- **Status:** Accepted
- **Date:** 2026-12-29
- **Owners:** Siddhartha Lama (CEO), Gobinda Lama (Broker of Record)
- **Builds on:** ADR 005 (Separate Business Statuses), ADR 006 (Person/Consent), ADR 019 (Shared HR Workflows), ADR 031 (Native Workspace Knowledge Base)

## Context

RE Workspace's initial HR module (`worker/lib/hr-directory.ts`, `worker/lib/hr-workflows.ts`, `worker/lib/roster-sync.ts`, `src/pages/hr/`) was structured for a single-office, flat ~25-agent roster. Scaling to **1,000+ agents and multiple teams/offices** surfaced five structural gaps:

1. No `hr_offices` (NY DOS principal/branch offices) or `hr_teams` (Team Leaders, co-leads, agents, assistants) hierarchy.
2. `hrDirectoryQuery` relied on `LIKE '%q%'` scans, `OFFSET` pagination, and a hardcoded `json_each(w.steps_json) = 5` check.
3. `syncCompanyLicenseDataFromNY` only queried a single company license, failed at 5,000 rows, truncated the JSON snapshot at 1,000 agents, and did not track per-agent NY DOS drift status.
4. No structured compliance fields (SOP revision acknowledgement, W-9/ICA/Media Release status), annual training/CE tracking (`NYCEAcademy.com`), or legally separated opt-in Coaching & Mentorship logs.
5. `HRInvitations` had no pre-invite recruiting funnel and no way to prospect from the ~120k-row NY DOS active license database (`data.ny.gov/resource/yg7h-zjbf.json`).

## Decisions

1. **Keep the 4-Tab HR Shell:** Upgrade the existing `People`, `Workflows`, `Recruiting & Invitations` (formerly `Invitations`), and `Compensation` tabs rather than introducing tab sprawl or a separate Forms tab.
2. **Strict Identity Boundary (Prospects ≠ Users ≠ CRM Clients):**
   - External recruiting prospects live in `hr_recruiting_prospects` (keyed uniquely by `(tenant_id, license_number)` when licensed) and never pollute `users` or CRM `contacts`.
   - Conversion happens only through an explicit `POST /api/hr/recruiting/:id/invite` action; when accepted, the new user's `hr_member_profiles` row is automatically hydrated with target office, team, career tier, and license, and their onboarding workflow starts automatically.
3. **1099-Safe Separation of Mandatory Compliance vs. Opt-In Coaching:**
   - Mandatory brokerage compliance (NY DOS status, SOP revision acknowledgement, W-9, ICA, Media Release) lives on `hr_member_profiles`.
   - Opt-in Coaching & Mentorship (`NYCEAcademy.com` courses, 30-60-90 mentorship, quarterly business goals, tier reviews) lives in dedicated `hr_training_records` and `hr_coaching_notes` tables.
4. **Policies Live in KB (`/resources/kb`), HR Stores References:**
   - Role Scorecards and SOPs remain in private `company-brain` synced to `/resources/kb` (ADR 031). HR stores `role_kb_slug` and `sop_revision_ack` pointers only.
5. **Scale-Ready D1 Query Architecture (Migration `086`):**
   - Add `hr_offices` (seeding each existing tenant's primary office from `tenants`, with `6123 Fresh Pond Rd, Middle Village, NY 11379` for `tenant_primeamerica`), `hr_teams`, `hr_team_memberships`, and `hr_member_profiles`.
   - Materialize exception-filter columns (`office_id`, `primary_team_id`, `dos_status`, `onboarding_status`, `offboarding_status`, `sop_revision_ack`, `training_year_completed`) and index them for O(log N) queries across 5,000+ agents.
   - Add `hr_people_search` FTS5 (`prefix='2 3'`) and materialize `completed_steps`, `total_steps`, `status` on `hr_agent_workflows` (eliminating the hardcoded `= 5` bug).
   - Expand `HR_STEPS.onboarding` to 9 SOP Rev 2.0 steps while preserving all 5 original step IDs.
   - Upgrade `syncCompanyLicenseDataFromNY` to support multi-office NY DOS licenses, paginated Socrata fetching (no 1,000-row truncation cap), and automated `dos_status` updates.
6. **Dedicated NY DOS Mirror (`DOS_DB`) + Recruiting Pipeline (Migration `087`):**
   - Support a dedicated read-only D1 database (`DOS_DB` / `re-ny-dos-db`, schema in `worker/db/dos-mirror/001_ny_dos_licenses.sql` + sync script `scripts/sync-ny-dos-mirror.mjs`) storing the ~100k+ active NY DOS licenses with FTS5 and change tracking (`first_seen_at` for newly licensed agents, `prev_business_name`/`moved_brokerage_at` for recent brokerage switches).
   - Transparently fall back to live filtered Socrata queries when `DOS_DB` is not yet bound or populated.
   - Persist tenant recruiting activity in `hr_recruiting_prospects` and `hr_recruiting_events`, respecting `do_not_contact` flags.
   - Automate weekly statewide mirror refreshes via `.github/workflows/sync-ny-dos-mirror.yml` (`cron: '0 4 * * 0'` plus manual `workflow_dispatch`).
7. **Phase 3 — Scoped Delegated HR RBAC & Bulk Operations (No Schema Migration Required):**
   - Resolve a typed `HRScope` (`worker/lib/hr-scope.ts`, exposed at `GET /api/hr/scope` and surfaced via `hrDelegated` in `/api/auth/me`) layered on existing `hr_offices`, `hr_teams`, `hr_team_memberships`, and `user_permissions` (`hr.recruiting`, `hr.compliance`):
     - `full` (`admin`/`broker` with `hr:read`): full brokerage access including Compensation, Org Admin, Account Admin, and Impersonation.
     - `compliance` (`hr.compliance:read/write`): brokerage-wide roster, compliance updates, bulk SOP acknowledgements, onboarding, and NY DOS roster sync; blocked from Compensation, Org Admin, and Account Admin.
     - `recruiter` (`hr.recruiting:read/write`): NY DOS mirror search, recruiting pipeline, workspace invitations (below `broker` role), and workflow visibility; blocked from Compensation, Org Admin, and Account Admin.
     - `branch_manager` (`hr_offices.manager_user_id`): office-scoped roster, workflows, coaching, office-scoped recruiting pipeline, and bulk team assignment within managed office(s); blocked from other offices, Compensation, and Account Admin.
     - `team_leader` (`hr_teams.team_leader_id` or active `team_leader`/`co_lead` membership): team-scoped roster, workflows, training, and opt-in coaching notes; blocked from other teams, Recruiting, Compensation, Org Admin, and Account Admin.
   - Provide `POST /api/hr/users/bulk` (`assign_office`, `assign_team`, `ack_sop`, `start_onboarding`) enforcing per-action permissions and per-user scope validation across up to 200 members per call, plus RFC 4180 CSV export with spreadsheet formula-injection neutralization (`buildHrRosterCsv` / `formatHrCsvCell`).

## Consequences

- HR scales cleanly from 25 to 1,000s of agents across multiple branches and teams with exception-first filtering (`Expiring ≤60d`, `DOS Drift`, `Missing SOP`, `Stuck Onboarding`, `Recruiting Follow-ups`).
- Existing minimal-schema unit tests (`hr-directory`, `hr-workflows`, `roster-sync`) remain backwards-compatible because extended tables are queried safely and gracefully when present.
- Delegated managers (Team Leaders, Branch Managers, Recruiters, Compliance Officers) operate inside strict least-privilege boundaries while keeping Compensation, 1099/tax records, impersonation, and account administration strictly locked to `admin`/`broker`.
