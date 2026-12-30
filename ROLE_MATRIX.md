# Prime America Real Estate — Role & Privilege Matrix

This document defines the exact access controls, visible sections, operational dashboards, and button permissions for all user roles across the platform.

---

## 1. Role Hierarchy Overview

```mermaid
graph TD
    ADMIN["1. Super Admin (Full Platform)"] --> BROKER["2. Managing Broker (Brokerage Oversight)"]
    BROKER --> AGENT["3. Licensed Salesperson (Agent Pipeline & Leads)"]
    AGENT --> ASSISTANT["4. Assistant / TC (Transaction Coordination)"]
    ASSISTANT --> VENDOR["5. Vendor (Direct Referrals)"]
    VENDOR --> PARTNER["6. Partner (Inventory View)"]
```

---

## 2. Detailed Role Feature Breakdown

### A. Super Admin (`admin`)
- **Primary Goal**: Complete platform governance, tenant configuration, compliance oversight, and technical health.
- **Top Metrics**: Active Users, Total Brokerage Deals, Active MLS Listings, CRM Contacts.
- **Accessible Pages**: Full access to all routes (`/transactions`, `/inventory`, `/marketing`, `/learning`, `/hr`, `/user-management`, `/settings`, `/tools/form-filler`).
- **Exclusive Actions**:
  - Tenant Organization & Domain Configuration.
  - User Impersonation for troubleshooting.
  - Database permission overrides per user.
  - System Health monitoring and log audit.

### B. Managing Broker (`broker`)
- **Primary Goal**: Brokerage deal supervision, agent performance tracking, license compliance, and commission authorization.
- **Top Metrics**: Active Deals, Under Contract, Closings (14 Days), Projected Brokerage Commission Volume.
- **Accessible Pages**: `/transactions`, `/inventory`, `/marketing`, `/learning`, `/hr` (roster view), `/settings`.
- **Key Actions**:
  - Roster sync with NY Department of State licensing database.
  - Stage-gate approvals on locked transactions.
  - Deal reassignment across agents.
  - 1099 tax commission summaries per agent.

### C. Licensed Salesperson / Agent (`salesperson`)
- **Primary Goal**: Personal business pipeline, lead conversion, listing promotion, and closing coordination.
- **Top Metrics**: Personal Active Listings, CRM Leads, Active Deals, Network Referrals, Est. Commission.
- **Accessible Pages**: `/transactions`, `/inventory/mls`, `/marketing/crm`, `/marketing/openhouses`, `/marketing/brand-marketing-hub`, `/learning`, `/network`, `/settings`.
- **Key Actions**:
  - Drag-and-drop Deals Pipeline cards.
  - Filter listings by "My Listings" vs "All Brokerage Listings".
  - One-click launch to `inventory.primeamericarealestate.com` for new listing drafts.
  - One-click SSO redirect to `openhouse.primeamericarealestate.com` to host open house sessions.
  - Convert CRM contacts directly into pipeline deal cards.

### D. Assistant / Transaction Coordinator (`assistant`)
- **Primary Goal**: Milestone tracking, document intake, inspection and appraisal scheduling, and closing preparation on behalf of assigned agents.
- **Top Metrics**: Assigned Active Deals, Due Today Tasks, Delegated Contacts, Needs Attention Milestones.
- **Key Actions**:
  - Upload compliance documents and tick off stage-gate checklists.
  - Update closing dates, inspection deadlines, and title milestone notes.
  - Log communication notes in CRM.

### E. Vendor / Partner (`vendor` / `partner`)
- **Primary Goal**: External service provider integration (e.g., home inspectors, mortgage loan officers, title attorneys).
- **Accessible Pages**: `/network`, `/settings` (Vendor) / `/inventory/mls` (Partner).
- **Key Actions**: View referral contact details, update status of assigned inspection/appraisal jobs.

---

## 3. UI Navigation Visibility Table

| Module / Page | Route | Admin | Broker | Salesperson | Assistant | Vendor | Partner |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Dashboard** | `/` | ✅ (Admin View) | ✅ (Broker View) | ✅ (Agent View) | ✅ (Assistant View) | ✅ | ✅ |
| **Operations Projects** | `/operations` | ✅ (Tenant, agent filters) | ✅ (Tenant, agent filters) | ✅ (Owned + accepted invitations) | ✅ (Accepted invitations only) | ❌ | ❌ |
| **Deals Pipeline** | `/transactions/pipeline` | ✅ (All Deals) | ✅ (Brokerage) | ✅ (Personal) | ✅ (Assigned) | ❌ | ❌ |
| **CMA Valuations** | `/transactions/cma` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| **MLS Listings** | `/inventory/mls` | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ |
| **CRM Leads** | `/marketing/crm` | ✅ | ✅ | ✅ | ✅ (Assigned) | ❌ | ❌ |
| **Open Houses** | `/marketing/openhouses` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Brand Hub** | `/marketing/brand-marketing-hub` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Learning & NY 12-A** | `/learning` | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Knowledge Base (Company Brain)** | `/resources/kb` | ✅ (Tier 1–3, Steward, Audit) | ✅ (Tier 1–3, Steward, Audit) | ✅ (Live Tier 1–2) | ✅ (Live Tier 1–2) | ❌ | ❌ |
| **HR & Agent Roster** | `/hr` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Tenant Management** | `/user-management` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Settings & Profile** | `/settings` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |


## Operations project responsibilities

Project lead and contributor are project responsibilities, independent of Workspace role. Admins/brokers create on behalf of an active eligible lead and oversee their tenant. Salespersons create only their own projects. Assistants cannot create or lead projects, including through forged API requests.

Leads and management change settings, phases and links, invite/remove teammates and review ownership. Accepted contributors collaborate on deliverables, shared assets/tags and comments. Management alone transfers ownership or deletes projects. Required approval authority remains with management or the assigned eligible reviewer; assistants cannot approve. Pending invitations grant no project detail or file access. Team removal immediately blocks subsequent project/file/write requests and prevents stale saves from restoring access.

Operations invitation access does not grant CRM, Inventory, Transactions or Journey delegation. Those modules retain their own permissions. See ADR 016 and `docs/operations-workflow.md`.

### Contact ownership and departure

Under [ADR 029](docs/adr/029-workspace-contacts.md), broker and admin oversee tenant business contacts, salespeople work assigned records and assistants require active principal delegation. Private address books are personal. Deactivation ends access, preserves brokerage history and leaves business records available for broker reassignment. Business exports require management approval and export permission.

Address book availability follows CRM read permissions for the configured Prime America tenant. It does not require individual enrollment. Impersonated sessions cannot use the address book. An assistant needs an active contacts delegation and never sees personal cards. Writing and management export use separate CRM permissions.

| Address Book action | Required CRM access within the current book and assignment |
| --- | --- |
| Label, archive, restore from Archived, create postal list | Read and write |
| Reassign business or prospect cards | Broker or admin with read and write |
| Delete to Trash, recover, merge two active contacts | Read, write and delete, excluding assistants |
| Permanently delete eligible individual cards from Trash | Broker or admin with read, write and delete plus typed confirmation |
| Export CSV or print labels | Broker or admin with read and export, excluding Personal |

Management has no access to another user’s Personal book. A merge or reassignment cannot move a private contact into a brokerage book. Every batch rechecks current access.

### Knowledge Base access tiers and stewardship

Under [ADR 031](docs/adr/031-workspace-knowledge-base.md), the native Knowledge Base (`/resources/kb`) derives role scope strictly from the signed-in Workspace session and fails closed to Tier 3 when an access tier is unspecified.

| KB Capability | Admin | Broker | Salesperson | Assistant | Vendor / Partner |
| --- | :---: | :---: | :---: | :---: | :---: |
| Read live Tier 1–2 docs & log unanswered questions | ✅ | ✅ | ✅ | ✅ | ❌ |
| Read Tier 3 docs (finance, compliance, decisions, commissions) | ✅ (audited) | ✅ (audited) | ❌ (404 / redacted links) | ❌ (404 / redacted links) | ❌ |
| View drafts, edit docs, mark reviewed, restore revisions | ✅ | ✅ | Only with `learning:write` (Tier 1–2) | Only with `learning:write` (Tier 1–2) | ❌ |
| Archive / restore docs, view Governance Health & Tier 3 Audit Log, export Markdown | ✅ | ✅ | ❌ | ❌ | ❌ |
