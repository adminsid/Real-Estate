# ADR 033: CEO & Principal Executive Scorecard and Quarterly Review Snapshots

- **Status:** Accepted
- **Date:** 2026-12-29
- **Owners:** Siddhartha Lama (CEO), Gobinda Lama (Broker of Record / Principal)
- **Builds on:** ADR 007 (Commission Ledger), ADR 031 (Native Workspace KB), ADR 032 (Scalable HR & Compliance Readiness)

## Context

Executive governance between the CEO and Principal requires quarterly performance, financial, compliance, and strategic reviews across measurable targets (Financial Growth, Market Share & Client Acquisition, Operational Efficiency, Client Experience, Team Performance, Business Development, and Regulatory Compliance).

Operational records already exist across RE Workspace (`transactions`, `contacts`, `hr_member_profiles`, `network_connections`, `marketing_campaigns`), while Finance-approved P&L actuals, MLS market share, client satisfaction surveys, complaint resolutions, and quarterly NY Article 12-A compliance audits require structured owner input and sign-off. Reporting directly off mutable live tables without freezing quarterly reviews would cause historical quarterly reports to drift retroactively whenever deals or CRM contacts are edited later.

## Decisions

1. **Dedicated Executive Permission (`executive` module):**
   - Add `'executive'` to `worker/lib/permissions.ts` (`admin` wildcard; `broker` default `['read', 'write', 'export']`; denied by default for `salesperson`, `assistant`, `vendor`, and `partner`).
   - Per-user `user_permissions` overrides allow restricting executive reporting to the CEO and Principal independently of general admin or broker approvals.
   - Executive compensation terms and signed appointment letters remain in restricted Tier 3 / offline company records and are never hardcoded in the public repository.
2. **Hybrid Live + Owner-Submitted KPI Architecture (`088_executive_scorecard.sql`):**
   - **Auto-computed live feeds:**
     - *Transaction On-Time Completion (95% target):* Closed `transactions` in the quarter comparing `actual_close_date <= target_close_date`.
     - *New Clients Acquired (90/quarter target):* Active CRM `contacts` entering `active_client`/`past_client` or created as clients in the quarter.
     - *Annual Agent Professional Development (50% target):* `hr_member_profiles.training_year_completed` for active agents/brokers.
     - *Key Employee Retention (99% target):* Active non-offboarded team/staff retention rate in `users`/`hr_member_profiles`.
     - *Strategic Partnerships (12/year target):* `network_connections` added during the calendar year.
     - *Marketing Campaigns Launched (1/quarter target):* Non-draft `marketing_campaigns` created/launched during the quarter.
     - *Complaint Resolution SLA (≤1 business day):* Computed automatically from `executive_complaints` (opened vs. resolved business days).
     - *Quarterly Compliance Audit Score (100% target):* Computed automatically from `executive_audits` (4 × 25-point NY Article 12-A buckets: Transaction Files, Licensing & NY DOS Roster, Advertising & Fair Housing, Commission & Ledger), surfaced alongside live HR compliance signals.
   - **Owner-submitted monthly/quarterly actuals (`executive_kpi_entries`):**
     - *Annual Revenue Growth (25%)*, *Net Profit Margin (15%)*, *Operating Cost Reduction (5%)* (Finance-approved actuals, shown beside live closed Deals GCI cross-check).
     - *Market Share Growth (25%)* (MLS market report) and *Client Satisfaction Score (99%)* (post-closing surveys).
   - Every KPI supports an optional owner override, commentary, and agreed metric definition notes.
3. **Immutable Quarterly Review Snapshots (`executive_quarterly_snapshots`):**
   - Locking a quarterly review persists a dated, versioned JSON snapshot of all KPIs, audit scores, complaints, Principal decisions, executive narrative, and metric definitions so past quarterly reports never mutate.
4. **Principal Decisions Strip (`executive_decisions`):**
   - Decisions requiring Principal sign-off surface at the top of `/executive` with owner, due date, and resolution history.

## Consequences

- The CEO and Principal share one calm, boardroom-ready view at `/executive` (under Brokerage & HR in Workspace navigation) with zero external BI cost.
- Print-ready styles allow exporting any locked quarterly review pack as a clean PDF directly from the browser.
