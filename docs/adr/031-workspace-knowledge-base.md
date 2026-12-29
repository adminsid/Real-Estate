# ADR 031: Native Workspace Knowledge Base (Replacing Cabinet AI)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Owners:** Siddhartha Lama (CEO), Gobinda Lama (Broker of Record)

## Context

Prime America Real Estate's internal knowledge base (**Company Brain**) was originally authored locally via Cabinet AI (`~/.cabinet`), stored in Google Drive (`My Drive/cabinet/company-brain`), and deployed as a static Cloudflare Worker (`prime-america-kb.lama-4db.workers.dev`).

Cabinet AI has been deprecated and moved behind paid subscriptions. An audit of the legacy setup revealed:
1. `prime-america-kb` ran without `KB_SESSION_SECRET` configured (degraded cookie existence check), leaving Tier 3 financial, roster, and compliance docs exposed to cookie forgery.
2. `/api/sso/validate` no longer accepted `prime-america-kb` after SSO hardening.
3. The static hub had no server-side tier filtering, forcing Workspace navigation to hide the KB from salespersons and assistants (`ADMIN_BROKER_ONLY_IDS`), violating the KB's intended firm-wide role-personalized architecture.
4. `adminsid/Real-Estate` (RE Workspace) is a **public** GitHub repository, whereas `adminsid/company-brain` is **private**. Private brokerage documents must never be committed to `Real-Estate`.

## Decision

1. **Native Workspace KB (`/resources/kb` + `/api/kb/*`):** Host the Knowledge Base directly inside RE Workspace backed by tenant-scoped D1 tables (`085_workspace_kb.sql`: `kb_documents`, `kb_revisions`, `kb_questions`, `kb_access_logs`, `kb_freshness_runs`).
2. **Strict Server-Side Tier Enforcement (Fail-Closed):**
   - Authoritative role and maximum tier come strictly from the Workspace session (never a client-supplied `?role=` parameter).
   - Missing or invalid `access_tier` defaults to **Tier 3**.
   - `admin` and `broker` receive Tier 1–3 read access, full editing, archiving (with mandatory reason), governance health, and audit visibility.
   - `salesperson` and `assistant` receive **live** Tier 1–2 access only (`draft`, `archived`, and Tier 3 docs are excluded at the query layer and return `404` on direct slug fetch). Out-of-tier `[[wiki-links]]` are redacted server-side.
   - `vendor` and `partner` remain blocked (`403`) per `ROLE_MATRIX.md`.
   - Every Tier 3 view/download and every create/edit/archive/verify/sync/export action is recorded in `kb_access_logs`.
3. **Markdown Portability & Privacy Boundary ("Files over Databases"):**
   - The rescued Markdown source lives cleanly at `~/dev/company-brain` synced with the **private** `adminsid/company-brain` Git repository (Cabinet AI scaffolding removed).
   - Standalone Node CLI scripts (`kb-validate.mjs`, `kb-freshness.mjs`, `kb-sync.mjs`) provide two-way push/pull sync between Markdown files and `/api/kb/sync` + `/api/kb/export`.
   - Stewards can also download individual `.md` files with YAML frontmatter or export the full Markdown bundle from Workspace at any time.
4. **Automated Maintenance:** Workspace's `scheduled()` cron runs weekly freshness sweeps (`runScheduledKbMaintenance`) and notifies brokerage management of overdue reviews or open unanswered questions.
5. **Legacy Cutover:** `prime-america-kb.lama-4db.workers.dev` is replaced by a minimal `301` redirect to `https://workspace.primeamericany.com/resources/kb`, closing the live unsecured degraded-mode Worker.

## Consequences

- All internal brokerage staff (`admin`, `broker`, `salesperson`, `assistant`) gain safe, role-scoped access to Company Brain directly inside RE Workspace and global `⌘K` search with zero SSO hops.
- Private brokerage content remains strictly inside private `adminsid/company-brain` and private Cloudflare D1 `re-workspace-db`.
- No paid third-party KB or desktop AI wrapper is required to edit, audit, validate, or publish updates.
