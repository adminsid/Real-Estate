# High-Volume Operational Command Center, Task Organization, Delegation, and Team Conversation UI/UX Research & Specification

Checked December 29, 2026. Primary-source research grounded exclusively in official product documentation, engineering/design method specifications, first-party help centers, Nielsen Norman Group (NN/g) UX research, and W3C WAI-ARIA Authoring Practices Guide (APG) standards. Maps verified operational patterns directly onto Prime America Real Estate's Operations workspace (`/operations` and `/operations/projects/:id`), honoring canonical domain invariants in [CONTEXT.md](../../CONTEXT.md) and existing Worker/D1 contracts.

---

## Executive Summary: Five Non-Negotiable Laws for High-Volume Operations

1. **Separate Human-Interpreted Health from Automated Task Counts (One-Page Command Center):** At 50–200+ active projects, raw task completion percentages mislead brokers because uncreated work, regulatory blockers, and unknown risks do not register in percent-complete bars ([Basecamp Shape Up, Ch. 13](https://basecamp.com/shapeup/3.4-chapter-13)). High-volume teams unify oversight on a single Command Center table/list combining **structured Project Health Updates** (`On track`, `At risk`, `Off track`, plus automated `Update missing` staleness detection) with **live operational roll-ups** (overdue, waiting for review, blocked) and hover/keyboard **Peek Previews** so leaders assess 30+ engagements in minutes without opening individual project pages ([Linear Updates](https://linear.app/docs/initiative-and-project-updates), [Linear Initiatives](https://linear.app/docs/initiatives), [Asana Portfolio Progress & Reporting](https://help.asana.com/s/article/portfolio-progress-and-reporting)).
2. **Dense Scannable Tables Beat Card Grids at Operational Scale:** Card grids excel for casual visual browsing of heterogeneous items, but force spatial reorientation between every item and degrade side-by-side comparison, ranking, and bulk manipulation ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/), [NN/g Cards Component](https://www.nngroup.com/articles/cards-component/)). Desktop Command Centers and 35–50+ deliverable project lists MUST default to compact, grouped tabular/list views with frozen primary columns, sticky group headers, progressive disclosure capped at **two levels**, and optional layout switching (`List` / `Board` / `Calendar` / `Cards`) ([Linear Display Options](https://linear.app/docs/display-options), [NN/g Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)).
3. **Single-Owner Accountability + Three-Tier Brokerage Compliance Governance:** Every project has one Project Lead and every deliverable has one human Owner—never shared ownership—while contributors collaborate without diluting accountability ([Linear Method](https://linear.app/method/introduction), [Linear Assigning Issues](https://linear.app/docs/assigning-issues), [Asana Task Types](https://help.asana.com/s/article/different-types-of-tasks)). In real estate operations, software automates rule-based checklists, deadlines, and review queue routing; assistants/TCs prepare and check completeness; and licensed brokers/approvers render **Approve** vs. **Request Changes (with required contextual reason)** decisions in a dedicated sequential **Quick Audit** queue backed by immutable logs and content-snapshot verification ([SkySlope Transaction Automation & Supervision](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/), [Dotloop Brokerage Review](https://support.dotloop.com/s/article/2-0-Reviewing-documents-before-the-brokerage), [Asana Approvals](https://help.asana.com/s/article/approvals)).
4. **Enforce a Strict Three-Lane Communication Architecture (Zero Chat Spam):** Unstructured group chat creates ASAP inflation, mental fatigue, drive-by pile-ons, and buried decisions ([Basecamp: Group Chat Problems](https://basecamp.com/guides/group-chat-problems)). High-signal operational tools isolate **(1) Project Status Broadcasts** (executive health & milestones), **(2) Deliverable Feedback Threads** (resolvable, task-anchored discussions), and **(3) System Audit Trail** (debounced automated state/compliance events), governed by zero self-notifications, thread-scoped `@mention` subscriptions, and a prioritized triage Inbox ([Linear Comments](https://linear.app/docs/comment-on-issues), [Linear Notifications](https://linear.app/docs/notifications), [Asana Communicating in Asana](https://help.asana.com/s/article/communicating-in-asana), [Slack Threads](https://slack.com/help/articles/115000769927-Use-threads-to-organize-discussions)).
5. **Design for `<100ms` Direct Manipulation, Nonmodal Inspection, and Full Keyboard/WAI-ARIA Ergonomics:** Users experience direct control only below **0.1s (100ms)** and maintain uninterrupted flow only below **1.0s** ([NN/g Response Time Limits](https://www.nngroup.com/articles/response-times-3-important-limits/)). High-volume speed combines summary-first server payloads (metadata scan + late enrichment), optimistic inline mutations for high-frequency fields (status, owner, due date), nonmodal side drawers that preserve list context, contextual multi-select bulk toolbars, keyboard accelerators (`Cmd/Ctrl+K`, `J`/`K`, `X`, `A`, `F`, `Space`), and strict WAI-ARIA APG compliance ([Linear Delta Sync Read Path](https://linear.app/now/rebuilding-delta-sync-read-path), [NN/g Heuristic #7](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/), [W3C WAI-ARIA APG Grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/)).

---

## Part I — Primary-Source Research Across the Five Operational Pillars

### Pillar 1: Command Center & Portfolio Status Updates (High-Volume Oversight)

**Core Question:** How do high-volume teams make **one page** the single daily source of truth for brokers, leads, and assistants without forcing them to click into 30–200 individual projects?

#### 1.1 Structured Health Signals + Automatic Progress Diffs + Staleness Detection (Linear)
- **Three-state health taxonomy paired with narrative:** Linear separates a project's *lifecycle status* (e.g., Planned, In Progress, Paused, Completed) from its *health indicator*: **On track** (green), **At risk** (yellow), or **Off track** (red), paired with a concise rich-text narrative explaining progress, challenges, and next steps ([Linear Project Status](https://linear.app/docs/project-status), [Linear Updates](https://linear.app/docs/initiative-and-project-updates)).
- **Automatic progress diffs prevent manual busywork:** Every Linear project update automatically attaches a concise diff of what changed since the prior update (target date shifts, lead reassignments, milestone progress, and overall completion deltas—automatically surfaced once overall progress changes by more than **2%**) ([Linear Updates](https://linear.app/docs/initiative-and-project-updates)).
- **Proactive staleness detection (`Update Missing`):** When update cadences (daily/weekly/biweekly) are enabled, leads receive scheduled reminders with automated follow-up nudges **1 working day** and **2 working days** after a missed update. Visually, a slightly overdue project displays a **dashed outline** around its health icon; once an `On track` project exceeds **1 reminder cycle + 3 days** without an update, its icon turns gray and its state flips to **Update Missing** ([Linear Updates](https://linear.app/docs/initiative-and-project-updates)).
- **Roll-up inspection without navigation:** On workspace-level Initiatives and Project Views, color-coded health indicators roll up automatically; clicking a health badge reveals the latest update inline, and **silent reading + emoji triage** (e.g., `✋` for question, `▶️` for demo) replaces sprawling status meetings ([Linear Initiatives](https://linear.app/docs/initiatives), [Linear Updates](https://linear.app/docs/initiative-and-project-updates)).
- **Dynamic Views vs. Curated Initiatives:** Linear draws an explicit boundary between **Project Views** (auto-collected dynamically via saved filter rules such as *"At Risk Projects"* or *"Projects by Lead"*) and **Initiatives** (manually curated portfolios tied to a strategic goal) ([Linear Custom Views](https://linear.app/docs/custom-views), [Linear Initiatives](https://linear.app/docs/initiatives)).

#### 1.2 Portfolios, Status Blocks, and Drill-Down Operational Dashboards (Asana)
- **Portfolio-level single-screen oversight:** Asana Portfolios group active projects into one centralized table displaying real-time completion progress, owners, custom fields, dates, and the latest status badge (`On track`, `At risk`, `Off track`, `On hold`, `Complete`, `Dropped`) ([Asana Portfolio Progress & Reporting](https://help.asana.com/s/article/portfolio-progress-and-reporting)).
- **Block-based status updates combining metrics + narrative:** Status updates in Asana combine structured narrative blocks with live drag-and-drop highlight metrics (completed milestones, overdue items, upcoming deadlines) so stakeholders see verified numbers alongside human context ([Asana Project Progress & Status Updates](https://help.asana.com/s/article/project-progress-and-status-updates)).
- **Interactive chart drill-down:** Asana Portfolio Dashboards auto-refresh on load and allow leaders to click any chart segment or KPI bar to drill straight into the underlying projects or tasks requiring immediate action ([Asana Portfolio Dashboards](https://help.asana.com/s/article/portfolio-dashboards)).

#### 1.3 "Status Without Asking" & Uncertainty Visibility (Basecamp / Shape Up)
- **Why task counts lie to managers:** Basecamp's *Shape Up* demonstrates two fatal flaws with relying solely on task completion percentages: (1) **discovered work** means to-do lists actually *grow* as teams investigate problems, making a "0 open tasks" phase look done when QA or due diligence has not yet uncovered rework; and (2) **estimates hide uncertainty** (a 4-hour known routine task is categorically different from a 4-hour unknown task that might take 3 days) ([Basecamp Shape Up, Ch. 13](https://basecamp.com/shapeup/3.4-chapter-13)).
- **Human-generated progress + second-order movement snapshots:** Basecamp Hill Charts separate work into **uphill** (figuring out unknowns/blockers) and **downhill** (clear execution) at the *scope/list* level rather than micro-task level. Crucially, saving historical snapshots allows managers to inspect **movement over time**—a dot stuck uphill for days acts as a non-judgmental raised hand (*"something needs senior help here"*) without forcing awkward nagging ([Basecamp Shape Up, Ch. 13](https://basecamp.com/shapeup/3.4-chapter-13), [Basecamp Hill Charts](https://basecamp.com/hill-charts)).
- **Portfolio overlap visibility & scheduled async check-ins:** Basecamp's **Lineup** plots projects across start/end dates to expose scheduling collisions at a glance, while **Automatic Check-ins** prompt teams on a recurring cadence and collect responses in one place instead of holding live status meetings ([Basecamp Features](https://basecamp.com/features)).

#### 1.4 Operational Dashboard Perceptual Rules (NN/g)
- **Operational vs. Analytical Dashboards:** Operational dashboards support time-sensitive monitoring and immediate intervention by surfacing unacceptable deviations within seconds—like a car dashboard—rather than encouraging slow exploratory BI ([NN/g Dashboards & Preattentive Processing](https://www.nngroup.com/articles/dashboards-preattentive/)).
- **Preattentive encoding rules:** Human perception accurately judges **length** (horizontal/vertical bars, linear progress strips) and **2D position** (timelines, line charts) preattentively, whereas **area and angle** (pie charts, donut rings, speedometer gauges) are slow and inaccurate to compare. **Color** excels for categorical alerts (health/overdue states), never quantitative magnitude—and because roughly **4.5% of the population (~8% of men)** experience colorblindness, every color indicator MUST pair with a distinct icon/shape and text label ([NN/g Dashboards & Preattentive Processing](https://www.nngroup.com/articles/dashboards-preattentive/)).

| Oversight Dimension | Linear Pattern | Asana Pattern | Basecamp / Shape Up Pattern | Synthesized Operational Standard |
| --- | --- | --- | --- | --- |
| **Health Signal** | `On track` / `At risk` / `Off track` + `Update missing` | `On track` / `At risk` / `Off track` / `On hold` / `Complete` / `Dropped` | Uphill (unknowns) vs. Downhill (execution) | Separate **Lifecycle Status** (`Active`/`Paused`/`Delayed`/`Complete`) from **Health Pulse** (`On track`/`At risk`/`Off track`/`Update missing`), dual-encoded with icon + color + label |
| **Auto-Context** | Auto-diff of progress (>2%), target date, lead, milestones | Live metric highlight blocks embedded in status narrative | Snapshot timeline comparing scope motion over time | Auto-attach completion delta, overdue delta, and pending review count to every Project Update |
| **Staleness / Cadence** | Scheduled reminders + 1d/2d nudges; dashed outline -> gray `Update Missing` after cycle + 3d | Manual or rule-prompted status update cadence | Automatic Check-ins on recurring schedule | Flag active projects with no update in >7 days (dashed outline at day 7, `Update missing` badge at day 10) |
| **Zero-Navigation Inspection** | Click health badge inline or press `Space` (Peek Preview) | Portfolio table row + Dashboard click-to-drill-down | Lineup timeline + Hill Chart snapshots | Dense portfolio table + `Space` Peek preview + slide-out **Live Pulse Feed** reading all latest updates sequentially |

---

### Pillar 2: Task Organization at Scale (30–50+ Deliverables/Project, 50–200+ Active Projects)

**Core Question:** How should a workspace structure 35–50 deliverables per listing/deal (MLS compliance rules, pre-listing prep, 21 marketing items, closing checklist) across 50–200 active projects without overwhelming flat lists?

#### 2.1 Grouping, Sub-Grouping, Closest-to-Done Ordering, and Display Options (Linear)
- **Decouple Filters from Display Properties:** Linear separates **Filters** (`F` — which items appear) from **Display Options** (`Shift+V` — layout, grouping, ordering, and which metadata columns render on each row) ([Linear Display Options](https://linear.app/docs/display-options), [Linear Filters](https://linear.app/docs/filters)). Admins/leads can **Set as default** for the team while letting any user apply personal overrides and **Reset to default** ([Linear Display Options](https://linear.app/docs/display-options)).
- **Sticky grouped lists + collapsible headers + drag-to-mutate:** List views group by status, assignee, milestone/phase, priority, or label with **sticky group headers** while scrolling, item-count badges per group, quick collapse (`t` shortcut or chevron), and **drag-and-drop across groups** that mutates the grouped attribute automatically ([Linear Display Options](https://linear.app/docs/display-options), [Linear Custom Views](https://linear.app/docs/custom-views)).
- **Closest-to-done status ordering:** When sorting a list view by status, Linear orders items **from closest-to-done toward farthest-to-done** (e.g., `In Review` -> `In Progress` -> `To Do`), pushing completed/canceled items to the bottom so active bottlenecks surface first without scrolling through backlogs ([Linear Display Options](https://linear.app/docs/display-options)).
- **Milestones & Sub-Issues to crush list bloat:**
  - **Project Milestones** segment lifecycle stages with target dates, completion percentages, and a yellow focus indicator on the next incomplete milestone; clicking a milestone filters the project list instantly ([Linear Project Milestones](https://linear.app/docs/project-milestones)).
  - **Parent & Sub-Issues** collapse multi-step deliverables (or repeatable batches) under one parent row, inheriting team/project/priority, with a display toggle to show or hide nested sub-issues ([Linear Parent & Sub-Issues](https://linear.app/docs/parent-and-sub-issues), [Linear Display Options](https://linear.app/docs/display-options)).
- **Contextual Project-Attached Views & URL-Synced Filters:** Projects support custom filtered tabs directly beside the main `Issues`/`Deliverables` tab (e.g., *"Assigned to Me"*, *"Standup / Active"*, *"Compliance"*) ([Linear Projects](https://linear.app/docs/projects)). Applied filters serialize into the browser URL for instant deep-linking, support `AND`/`OR` operators (`is`, `is not`, `is either of`, `before`/`after`), and support timezone-preserving relative calendar-day tokens (`Today`, `Yesterday`) that roll forward automatically ([Linear Filters](https://linear.app/docs/filters), [Linear Custom Views](https://linear.app/docs/custom-views)).
- **Multi-Select & Bulk Action Speed:** Highlighting via `↑`/`↓` or `J`/`K`, selecting with `X`, extending with `Shift+↑`/`↓` or `Shift+Click`, or selecting all filtered rows with `Cmd/Ctrl+A` reveals a contextual **bottom bulk action toolbar** and unlocks `Cmd/Ctrl+K` batch commands across all selected items (`Esc` clears) ([Linear Issues](https://linear.app/docs/creating-issues)).

#### 2.2 Sections, Auto-Promoting Personal Queues, Multi-Views, and Dependency Shifting (Asana)
- **Collapsible Sections across List, Board, Calendar, and Timeline:** Asana structures project checklists into collapsible sections (`Tab+N` in List view) that map 1:1 to Kanban columns in Board view, while sharing the same underlying tasks with Calendar and Timeline views ([Asana My Tasks](https://help.asana.com/s/article/how-to-use-my-tasks), [Asana Views in My Tasks](https://help.asana.com/s/article/views-in-my-tasks), [Asana Create Projects](https://help.asana.com/s/article/create-projects-in-asana)).
- **Personal Time-Horizon Auto-Promotion (`My Tasks`):** Instead of dumping every assigned task from 40 projects into one chronological wall, Asana organizes `My Tasks` into horizon sections (`Recently Assigned`, `Do Today`, `Do Next Week`, `Do Later`) backed by **due-date auto-promotion rules** (trigger: *Due date is approaching* or *Task is overdue* -> move to `Today` / `Upcoming`) ([Asana My Tasks](https://help.asana.com/s/article/how-to-use-my-tasks), [Asana Rules in My Tasks](https://help.asana.com/s/article/rules-in-my-tasks)).
- **Dependency Auto-Shifting Policies:** When an upstream deliverable's due date shifts, Asana lets projects explicitly choose whether dependent downstream dates **maintain buffer**, **consume buffer**, or **ignore** shifts—preventing silent schedule cascades or tedious manual re-dating ([Asana Auto-Shifting Dates for Dependent Tasks](https://help.asana.com/s/article/auto-shifting-dates-for-dependent-tasks)).
- **Multi-Select Bulk Editing:** Users hold `Shift` or `Cmd/Ctrl` to select up to dozens of tasks in List/Board/Workload views and batch-edit assignees, due dates, sections, or custom fields from a floating bottom toolbar ([Asana Task Actions](https://help.asana.com/s/article/task-actions)).

#### 2.3 Progressive Disclosure Limits & Table-First Information Architecture (NN/g)
- **Strict 2-Level Progressive Disclosure Cap:** NN/g empirical research establishes that progressive disclosure improves learnability, efficiency, and error rates by showing core frequent controls up front (Level 1) and deferring specialized fields on demand (Level 2)—**but exceeding two disclosure levels causes users to get lost** ([NN/g Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)). Every expansion control must carry strong *information scent* (explicit label + count, e.g., `Content & Publication · Instagram · Scheduled`, never generic collapsed accordions hiding required fields).
- **Tables for Find/Compare/Edit/Act:** NN/g defines four core tabular tasks—*find criteria-matching records, compare across rows/columns, view/edit/add a single row, and act on single/bulk records*—and specifies placing a **human-readable identifier in column 1**, ordering adjacent columns by task priority, freezing headers and column 1, and clearly signaling active filters ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/)).

---

### Pillar 3: Delegation, Handoffs, & Broker Approvals (Multi-Role Brokerage Operations)

**Core Question:** How do high-volume multi-role teams enforce clear single-owner accountability, fast delegation/reassignment, safe invitation handoffs, and zero-friction broker compliance approval queues?

#### 3.1 Single-Owner Accountability & Workload Balancing (Linear + Asana)
- **One Human Owner, Multiple Collaborators:** Both Linear and Asana strictly enforce **one assignee per task/issue** and **one project lead per project** so accountability is never diffused; additional participants join as collaborators/members ([Linear Method](https://linear.app/method/introduction), [Linear Projects](https://linear.app/docs/projects), [Linear Assigning Issues](https://linear.app/docs/assigning-issues), [Asana Task Types](https://help.asana.com/s/article/different-types-of-tasks)).
- **Zero-Friction Assignment & Delegation Accelerators:** In Linear, users reassign inline by clicking an avatar in any row/card, pressing `A` (assign picker) or `I` (assign to self) while hovering/focused, or multi-selecting with `X` for bulk reassignment—while private-team permission boundaries strictly limit the picker to authorized active members (excluding suspended/unauthorized users) ([Linear Assigning Issues](https://linear.app/docs/assigning-issues)).
- **Capacity-Aware Bulk Rebalancing:** Because every task has a single assignee, Asana's Workload view aggregates load per individual and allows managers to `Cmd/Ctrl`-select multiple tasks and drag-and-drop them onto another teammate to rebalance bottlenecks in seconds ([Asana Portfolio & Universal Workload](https://help.asana.com/s/article/portfolio-workload-and-universal-workload)).

#### 3.2 Dedicated Intake & Triage Queue Semantics (Linear Triage)
- **Quarantine Unreviewed Inbound Work:** Linear's Triage view separates incoming unreviewed items from active execution queues and equips reviewers with single-keystroke dispositions: `1` (Accept), `2` (Decline—explicitly prompting for an explanatory comment), `3`/`MM` (Duplicate/Merge), and `H` (Snooze until date or new activity) ([Linear Triage](https://linear.app/docs/triage)).
- **Rotating / Rule-Based Assignment Responsibility:** Triage Responsibility skips inactive or out-of-office reviewers and displays clearly *who is currently monitoring the queue* so submitters know where their request landed ([Linear Triage](https://linear.app/docs/triage)).

#### 3.3 Explicit Approval Decisions & Rework Loops (Asana Approvals)
- **Three-outcome approval state machine:** Asana's Approval task type presents three unmistakable, color-and-icon-coded actions directly in the header: **Approve** (green), **Request changes** (orange), and **Reject** (red) ([Asana Approvals](https://help.asana.com/s/article/approvals)).
- **Known Pitfall to Avoid (Closing Without Rework Routing):** Asana's documentation explicitly highlights two real-world approval traps: (1) anyone with edit access can complete a standard approval unless permissions lock approval actions to authorized reviewers, and (2) clicking *Request changes* marks the approval step finished, requiring an automated rule to reassign and reopen the work back to the creator so rework never falls through the cracks ([Asana Approvals](https://help.asana.com/s/article/approvals)). Prime America's state machine (`in_review` -> `approved` OR `in_review` -> `changes_required` keeping the deliverable open and assigned to the owner) avoids Asana's auto-close pitfall natively—provided the UI surfaces explicit **Approve** and **Request Changes** buttons rather than burying them inside a generic status dropdown.

#### 3.4 Real Estate Brokerage Compliance Governance & Quick Audit Queues (SkySlope, Dotloop, Brokermint)
- **Strict Legal/Operational Three-Tier Boundary (SkySlope):** Real estate license statutes make the managing broker legally accountable for file supervision and statutory review clocks (e.g., 5–10 business days in several states, multi-year retention logs). SkySlope codifies what belongs to each tier ([SkySlope Transaction Automation & Supervision](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/)):
  1. **Software automates** rule-based work: checklist creation by transaction type, MLS/data autofill, deadline reminders, routing new submissions into the auditor's review queue, flagging missing elements, and logging every decision immutably.
  2. **Unlicensed Assistant / TC prepares & verifies completeness** as directed by a licensee—organizing files, chasing signatures/assets, checking completeness—but **never** makes legal compliance accept/reject decisions or approves commission disbursement.
  3. **Licensed Broker / Designated Reviewer decides**—explicitly accepting or rejecting each submitted item within review SLA clocks with documented audit proof.
- **Sequential Quick Audit Mode with Mandatory Rejection Reasons (SkySlope & Dotloop):**
  - Instead of forcing brokers to open a project, hunt through 48 tasks, click a drawer, change a dropdown, close, navigate back, and repeat, brokerage platforms centralize all pending submissions into a sequential **Docs to Review / Quick Audit** queue where the reviewer views the submitted artifact side-by-side with checklist requirements, clicks **Accept/Approve** or **Return/Reject**, and immediately advances to the next pending item ([SkySlope Transaction Automation & Supervision](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/), [Dotloop Brokerage Review](https://support.dotloop.com/s/article/2-0-Reviewing-documents-before-the-brokerage)).
  - **Mandatory Contextual Feedback on Return:** Returning/rejecting an item prompts or requires an explanatory note attached directly to the rejected item (e.g., Dotloop's contextual notes/sticky notes on the exact document; SkySlope's incomplete comment emailed to the agent), creating a tight fix-and-resubmit loop ([Dotloop Brokerage Review](https://support.dotloop.com/s/article/2-0-Reviewing-documents-before-the-brokerage), [Dotloop Submit for Review](https://support.dotloop.com/s/article/2-0-Submit-for-Review)).
  - **Batch Folder Submission & Multi-Tiered Escalation:** Dotloop skips already-approved items on resubmission and supports two-tier review (Team Admin / TC pre-check with notes -> escalate to Managing Broker compliance) alongside reusable stage-driven Loop/Checklist Templates ([Dotloop Loop Templates](https://support.dotloop.com/s/article/Loop-Templates), [Dotloop Submit for Review](https://support.dotloop.com/s/article/2-0-Submit-for-Review), [Brokermint Transaction Management](https://brokermint.com/real-estate-transaction-management/)).

---

### Pillar 4: Contextual Conversations & Activity Without Noise

**Core Question:** How do we separate executive **Project-level Status Broadcasts** from granular **Task-level Feedback Threads** and **System Audit Trails** so every conversation stays contextual and discoverable from the Command Center without becoming noisy chat spam?

#### 4.1 Why Persistent Group Chat Fails Operational Teams (Basecamp)
Basecamp's longitudinal operational study (*Group Chat: The Best Way to Totally Stress Out Your Team*) documents nine structural failure modes when real-time chat becomes the primary coordination channel ([Basecamp: Group Chat Problems](https://basecamp.com/guides/group-chat-problems)):
1. **All-day unscheduled meetings** causing severe visual switchbacking and mental fatigue.
2. **ASAP inflation:** Real-time feeds train teams to treat routine requests as urgent interruptions, devaluing genuine emergencies.
3. **Conveyor-belt FOMO & implied consensus:** Decisions scroll out of sight; teammates who were offline or with clients are falsely assumed to have consented.
4. **Line-at-a-time fragmented thinking & drive-by pile-ons:** Complex operational decisions splinter across dozens of half-thoughts and derail into 6-person tangents.
5. **Over-informing everyone in real time:** Piping automated status ticks and minor edits into group streams trains users to mute everything—causing them to miss critical alerts.

#### 4.2 Channel Segregation Across Three Distinct Lanes (Asana + Basecamp + Linear + Slack)
Every leading high-volume tool enforces strict structural boundaries between communication types:

| Communication Lane | Primary Purpose | Linear Mechanism | Asana Mechanism | Basecamp Mechanism | Audience & Notification Scope |
| --- | --- | --- | --- | --- | --- |
| **Lane 1: Project Status Broadcasts** | Executive/broker visibility on health, wins, delays, next steps | **Project Updates** (`On track`/`At risk`/`Off track` + auto-diff + comments) ([Linear Updates](https://linear.app/docs/initiative-and-project-updates)) | **Status Updates** (Progress tab, structured narrative + live metrics) ([Asana Status Updates](https://help.asana.com/s/article/project-progress-and-status-updates)) | **Hill Chart Updates** + **Automatic Check-ins** + **Message Board** ([Basecamp Hill Charts](https://basecamp.com/hill-charts), [Basecamp Features](https://basecamp.com/features)) | Broad (Broker, Lead, Stakeholders); surfaced directly on Command Center |
| **Lane 2: Deliverable Feedback Threads** | Fixing a flyer caption, MLS photo compliance, missing addendum | **Issue Comments + Nested Threads + Resolve/Pin Resolution + Inline Comments** ([Linear Comments](https://linear.app/docs/comment-on-issues)) | **Task Comments** anchored strictly to one task ([Asana Communicating](https://help.asana.com/s/article/communicating-in-asana)) | **To-Do Item Comments** anchored to one item ([Basecamp Features](https://basecamp.com/features)) | Narrow (Owner, Approver, explicit `@mentions` only); collapsed/resolved once fixed |
| **Lane 3: System Audit Trail** | Compliance proof: approvals, rejections, date/owner/stage changes | **Activity Stream** with **3-minute creation debounce** suppressing setup churn ([Linear Issues](https://linear.app/docs/creating-issues)) | **Task Story / Audit History** separated from Messages & Status Updates ([Asana Communicating](https://help.asana.com/s/article/communicating-in-asana)) | Project Activity timeline ([Basecamp Features](https://basecamp.com/features)) | Pull-based audit inspection; hidden/collapsed by default inside conversational views unless toggled |

#### 4.3 Concrete Noise-Suppression Mechanics
- **Thread Containment + Explicit Escalation:** Slack's thread model keeps detailed sub-topic feedback collapsed under a parent item and requires an explicit opt-in checkbox (*"Also send to channel"*) to broadcast a thread reply upward; users only receive alerts for threads they started, replied to, or were `@mentioned` in, and review all active threads in one unread-first **Threads** view ([Slack Help: Threads](https://slack.com/help/articles/115000769927-Use-threads-to-organize-discussions)).
- **Scoped Subscriptions & Zero Self-Notifications:** Linear never notifies users of their own actions, automatically subscribes an `@mentioned` user **only to that comment thread** (not the whole issue/project), and supports **Resolving Threads** while pinning the specific reply that resolved the question ([Linear Notifications](https://linear.app/docs/notifications), [Linear Comments](https://linear.app/docs/comment-on-issues)).
- **Creation Grace Window (3-Minute Debounce):** Linear suppresses activity-log entries for edits made within the **first 3 minutes** of creating a task, eliminating noisy setup churn (e.g., typing a title, then picking an owner and due date 20 seconds later) ([Linear Issues](https://linear.app/docs/creating-issues)).
- **Inbox (Triage) vs. My Work (Execution) + Granular Channel Controls:** Both Asana and Linear separate **Inbox** (inbound alerts with a **Priority tab**, snooze `H`, mark-read `U`, clear-read `Shift+Backspace`, and aggressive archiving) from **My Tasks / My Issues** (owned work to execute) ([Asana Inbox](https://help.asana.com/s/article/inbox), [Linear Inbox](https://linear.app/docs/inbox)). Asana lets members configure per-project notifications independently for *Status Updates*, *Messages*, and *Tasks Added*, while Linear delays email digests based on urgency and suppresses emails altogether if the user already read the alert in-app ([Asana Communicating](https://help.asana.com/s/article/communicating-in-asana), [Linear Notifications](https://linear.app/docs/notifications)).

---

### Pillar 5: High-Volume Speed & Operational Ergonomics

**Core Question:** What concrete latency targets, editing surfaces, keyboard ergonomics, scaling/pagination architectures, and WAI-ARIA contracts make an operations console feel effortless across 100–500 projects?

#### 5.1 Human Perceptual Response-Time Budgets (NN/g) & Optimistic Sync Architecture (Linear)
- **Three immutable perceptual thresholds (Jakob Nielsen, 1993 / reaffirmed for web apps 2014):**
  - **`<= 0.1s` (100ms) — Direct Manipulation:** Users feel they are directly manipulating data rather than asking a computer to do it. Required for row hover/selection, inline status/checkbox toggles, client-side filtering/sorting, and opening preloaded tabs/peeks ([NN/g Response Time Limits](https://www.nngroup.com/articles/response-times-3-important-limits/)).
  - **`<= 1.0s` (1,000ms) — Uninterrupted Flow:** Users notice a brief pause but keep their train of thought without needing a progress bar. Ceiling for server-backed search queries, switching projects, loading full task details, and committing server saves ([NN/g Response Time Limits](https://www.nngroup.com/articles/response-times-3-important-limits/)).
  - **`> 10s` — Attention Loss:** Users switch tasks and must reorient upon return; requires a percent-done bar and cancellation control. Note also NN/g's **display inertia** rule: flashing transient progress bars for 0.2s–2s actions adds visual stress and should be avoided in favor of quiet status indicators ([NN/g Response Time Limits](https://www.nngroup.com/articles/response-times-3-important-limits/)).
- **Local-First Optimistic Mutations & Two-Stage Read Scaling (Linear Engineering):**
  - Linear achieves instantaneous (`<50–100ms`) feel by mutating client state locally first (optimistic write) and syncing deltas asynchronously over WebSockets rather than blocking the UI on CRUD spinners ([Linear Sync Engine](https://linear.app/now/scaling-the-linear-sync-engine), [Linear Delta Sync Read Path](https://linear.app/now/rebuilding-delta-sync-read-path)).
  - At scale, Linear rebuilt its read path around a **two-stage pipeline: compact metadata scan first, late payload enrichment second**—filtering access permissions, subscriptions, and IDs over lightweight metadata *before* fetching heavy JSON blobs—keeping p95/p99 tail latency flat as workspace volume grows ([Linear Delta Sync Read Path](https://linear.app/now/rebuilding-delta-sync-read-path)).
- **Visual Hierarchy & Perceptually Uniform Contrast (Linear UI Redesign):** Linear uses an **inverted L-shape** global chrome (left navigation + top context/filter/display header framing the main dense work surface), and generates light/dark/high-contrast themes in the **LCH color space** so semantic status indicators (green/yellow/red) exhibit uniform perceptual lightness and accessible contrast ([Linear UI Redesign Part II](https://linear.app/now/how-we-redesigned-the-linear-ui)).

#### 5.2 Inline Editing vs. Nonmodal Side Drawer vs. Modal Dialog (NN/g)
NN/g's empirical enterprise table research establishes clear rules for where edits belong ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/)):
- **Inline Cell Editing:** Ideal for narrow, frequent, single-field edits (status pill, single owner picker, due date) where visual feedback clearly distinguishes edit mode to prevent accidental changes.
- **Nonmodal Side Drawer (Preferred for Deep Inspection/Editing):** Opens alongside the table/list so users can still see adjacent rows—critical because testing shows operators routinely reference neighboring rows (e.g., comparing deadlines across consecutive deliverables or matching captions) to *recognize rather than recall* valid values ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/)).
- **Modal Dialog (Reserve Strictly for Creation / Destructive / Interruption Flows):** Obscures the table and blocks background interaction; reserve for *New Project*, *Confirm Project Deletion*, or *Ownership Transfer*, never routine deliverable edits ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/)).
- **Responsive Small-Viewport Fallback:** On narrow/mobile screens where multi-column tables break, NN/g recommends freezing the primary identifier column, hiding lower-priority columns with explicit indicators, or switching cleanly to a vertical card/list view ([NN/g Mobile Tables](https://www.nngroup.com/articles/mobile-tables/)).

#### 5.3 Keyboard Accelerators & Discoverability (NN/g Heuristic #7 + Linear)
- **Dual-Speed Ergonomics (Novices + Experts):** NN/g Heuristic #7 (*Flexibility and Efficiency of Use*) dictates providing clear, clickable menus for occasional users alongside unobtrusive **accelerators** (keyboard shortcuts, bulk action bars, command palette) for daily power users—surfaced right next to menu labels and inside hover tooltips so novices learn them passively without clutter ([NN/g Flexibility & Efficiency](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/)).
- **Role-Based Defaults Over Heavy Customization:** NN/g warns that most users never manually customize complex layouts; **role-based sensible defaults** plus **persisted last-used session preferences** (remembering sort/group choices) deliver far higher adoption than blank-slate customization ([NN/g Flexibility & Efficiency](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/)).
- **Universal Command Menu (`Cmd/Ctrl+K`) + Help Overlay (`?`):** Linear's context-aware `Cmd/Ctrl+K` palette dynamically ranks commands for the focused/selected records, while `?` opens an in-app keyboard shortcut reference ([Linear Command Menu](https://linear.app/changelog/2019-12-18-new-command-menu), [Linear Keyboard Shortcuts Help](https://linear.app/changelog/2021-03-25-keyboard-shortcuts-help)).

#### 5.4 W3C WAI-ARIA Authoring Practices Guide (APG) Accessibility Contracts
Dense operational UIs break assistive technologies if keyboard focus and ARIA semantics are improvised. Five W3C APG patterns govern Prime America's Operations components:

| Component | W3C APG Pattern | Required Roles & Attributes | Mandatory Keyboard Contract |
| --- | --- | --- | --- |
| **Portfolio & Deliverables Table** | [Data Grid Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) | `role="grid"`, `role="row"`, `role="columnheader"`, `role="gridcell"`, `aria-sort`, `aria-rowcount`, `aria-colcount` (for virtualized sets) | Composite widget = **1 page tab stop**; `Arrow` keys navigate cells; `Home`/`End` row bounds; `Ctrl+Home`/`Ctrl+End` grid bounds; `PageUp`/`PageDown` viewport scroll; `Shift+Space` selects row; `Ctrl+A` selects all; `Enter`/`F2` enters cell edit mode, `Esc` exits back to navigation mode |
| **Workspace & Project View Tabs** | [Tabs Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) | `role="tablist"`, `role="tab"` (`aria-selected`, `aria-controls`), `role="tabpanel"` (`aria-labelledby`) | `Tab` enters active tab then moves to panel; `Left`/`Right` arrows cycle horizontal tabs (do NOT hijack `Up`/`Down`); **auto-activate on focus ONLY if preloaded with zero latency**, otherwise require `Enter`/`Space` |
| **Modals vs. Nonmodal Drawers** | [Dialog (Modal) Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Modals: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`. **Critical rule:** set `aria-modal="true"` ONLY when background is truly inert and obscured; nonmodal drawers MUST omit `aria-modal="true"` so screen reader users can reach the table | Modal traps `Tab`/`Shift+Tab`, closes on `Esc`, restores focus to invoking trigger (or logical next row if trigger was removed); destructive dialogs place initial focus on least destructive action (`Cancel`) |
| **Collapsible Phase Groups & Detail Accordions** | [Disclosure Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) | Trigger has `role="button"` (native `<button>`), `aria-expanded="true|false"`, `aria-controls` | `Enter` and `Space` toggle visibility; visual chevron rotates right (collapsed) -> down (expanded) |
| **Inline Owner Picker, Filter Builder & `Cmd+K` Palette** | [Combobox Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) | `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`, popup `role="listbox"` | `Down`/`Up` moves active suggestion; typing filters suggestions; `Enter` commits selection; **`Esc` dismisses popup WITHOUT mutating the previous value** |

---

## Part II — Gap Analysis: Prime America's Current Operations Implementation vs. Primary-Source Standards

An inspection of the existing codebase (`src/pages/operations/Operations.tsx`, `src/pages/operations/ProjectTools.tsx`, `src/pages/operations/ProjectTeam.tsx`, `src/pages/operations/operations-api.ts`, `src/domain/operations.ts`, `worker/lib/operations.ts`, `worker/lib/operations-access.ts`, and `worker/lib/operations-task-commands.ts`) reveals strong domain foundations alongside specific high-volume UX bottlenecks:

### Existing Strengths to Preserve (Do Not Regress)
- **Strict domain boundaries ([CONTEXT.md](../../CONTEXT.md)):** Single `ownerUserId` Project Lead, explicit invitation-acceptance gate for assistants (`operations_project_members.state = 'accepted'`), non-copying Connected Records (`dealId`, `listingId`, `crmContactId`), and separation of `ProjectResult` from task completion percentage.
- **Compliance-grade review snapshot integrity ([worker/lib/operations-task-commands.ts](../../worker/lib/operations-task-commands.ts)):** Server-side `taskAssetSnapshot` and `reviewFields` verification guarantees a broker cannot approve content or assets that changed during review, with 4-attempt optimistic retry on unrelated concurrent edits.
- **Live project room infrastructure ([src/pages/operations/useProjectLive.ts](../../src/pages/operations/useProjectLive.ts), [worker/lib/operations-room.ts](../../worker/lib/operations-room.ts)):** Durable Object WebSocket presence, live task refresh, and shared collaborative text (`SharedTaskText`) already exist per project.

### High-Volume Gaps Identified Against the Five Pillars

| Pillar | Current Implementation Bottleneck | Primary-Source Standard Gap |
| --- | --- | --- |
| **1. Command Center & Portfolio Updates** | `/operations` renders a card grid (`ops-project-grid`) showing only stage, address, client, owner, `%` bar, and 1 "next deliverable". No Project Health indicator (`On track`/`At risk`/`Off track`), no structured Project Updates, no staleness detection, and no portfolio pulse feed. | Forces brokers to open 30+ individual projects to understand actual risk ([Linear Updates](https://linear.app/docs/initiative-and-project-updates), [Basecamp Shape Up, Ch. 13](https://basecamp.com/shapeup/3.4-chapter-13)). Card grids impair comparison and scanning at 50–200 projects ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/)). |
| **2. Task Organization at Scale** | Standard listing template generates **38–48 deliverables** (12 Marketing Plan + 5 OneKey MLS rules + 21 `CONTENT_TOPICS` posts + 5 Under Contract + 5 Closing) rendered as **one flat ungrouped list** (`ops-task-list`) with a single phase dropdown. The 21 social posts visually drown out urgent OneKey MLS Rule 302 (24h) compliance deadlines. | Missing phase/scope grouping with collapsible headers, closest-to-done ordering, collapsible/nested sub-groups for the 21-day content plan, contextual view tabs, multi-facet URL filters, and `My Work` time-horizon auto-promotion ([Linear Display Options](https://linear.app/docs/display-options), [Asana My Tasks Rules](https://help.asana.com/s/article/rules-in-my-tasks)). |
| **3. Delegation & Broker Approvals** | Clicking an item in `Review queue` navigates away to `/operations/projects/:id?task=:id`, opens `TaskDrawer`, and requires changing a `<select>` dropdown + hitting `Save deliverable` (6+ clicks per review, zero structured "Request Changes" reason prompt). Assigning an uninvited teammate fails only after submit (`400` from `projectAssignments()`). Zero bulk reassignment. | Violates SkySlope/Dotloop sequential **Quick Audit** queue UX and mandatory rejection reason discipline ([SkySlope](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/), [Dotloop Brokerage Review](https://support.dotloop.com/s/article/2-0-Reviewing-documents-before-the-brokerage)) and Asana/Linear single-click/bulk delegation patterns ([Linear Assigning Issues](https://linear.app/docs/assigning-issues)). |
| **4. Contextual Conversations** | `project.comments` mixes project-wide notes and task-specific feedback (`taskId`) into one flat chronological stream in the `Activity` tab. No threaded replies, no thread resolution, no Project Status Broadcasts, no system audit trail view, and no Operations Inbox/unread prioritization. | Mixes executive updates with granular caption tweaks without thread containment or resolution states ([Linear Comments](https://linear.app/docs/comment-on-issues), [Asana Communicating](https://help.asana.com/s/article/communicating-in-asana), [Basecamp Group Chat](https://basecamp.com/guides/group-chat-problems)). |
| **5. Speed & Ergonomics** | `loadProjects()` loops over **all** `GET /api/operations/projects?page=N` pages sequentially, downloading **every task and comment row for every project** before rendering (e.g., 200 projects ≈ 9,600 task payloads on initial load). Every single field change (even status or due date) requires opening a modal-styled `TaskDrawer` (`aria-modal="true"` blocking background reference) and waiting for a blocking `busy` save lock. Zero keyboard shortcuts, zero `Cmd+K`, zero virtualization. | Violates NN/g `0.1s`/`1.0s` budgets ([NN/g Response Times](https://www.nngroup.com/articles/response-times-3-important-limits/)), Linear's metadata-first + late-enrichment pattern ([Linear Delta Sync](https://linear.app/now/rebuilding-delta-sync-read-path)), NN/g's nonmodal drawer guidance ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/)), and W3C APG Grid/Tabs/Combobox keyboard standards ([W3C APG Grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/)). |

---

## Part III — Concrete Operational UI/UX Specification for Prime America Operations

### 1. Information Architecture & Inverted-L Command Shell

Adopt Linear's inverted-L visual architecture ([Linear UI Redesign Part II](https://linear.app/now/how-we-redesigned-the-linear-ui)): compact left workspace navigation + slim sticky top context/filter/display bar framing the primary high-density operational canvas, with optional right-hand nonmodal drawers (`Live Pulse`, `Task Inspector`, `Quick Audit Preview`) that never destroy scroll position or hide sibling rows.

```mermaid
flowchart TB
    Shell["/operations Command Center Shell (Inverted-L Chrome)"]
    Shell --> TopBar["Sticky Header: Role-Default View Tabs · Global Filter Bar (F) · Display Options (Shift+V) · Cmd+K · + New Project"]
    Shell --> KPIStrip["Clickable Operational KPI Strip: Active · At Risk / Off Track · Overdue · Waiting Review · Due Today"]

    TopBar --> V1["Portfolio Table (Default) / Board / Cards / Timeline"]
    TopBar --> V2["Review Queue (Split-Pane Quick Audit Workbench)"]
    TopBar --> V3["My Work (Auto-Promoted Horizon Sections)"]
    TopBar --> V4["Operations Inbox (Priority Mentions, Approvals, Invitations)"]

    V1 -->|"Space (Peek)"| Peek["Inline Project Health & Latest Update Popover"]
    V1 -->|"Live Pulse toggle"| Pulse["Right Nonmodal Drawer: Portfolio Status Broadcast Feed"]
    V1 -->|"Click Row / Enter"| WarRoom["/operations/projects/:id — Project War Room"]

    WarRoom --> WRHeader["Sticky Header: Stage Stepper · Health Pulse + Post Update · Lead/Team · Connected Records · Live Presence"]
    WarRoom --> WRTabs["Tabs: Overview · Deliverables (Grouped Grid) · Calendar · Assets · Activity (3-Lane Filter)"]
    WRTabs -->|"Click Deliverable"| Drawer["Nonmodal Task Drawer (Level-2 Detail + Shared Text + Deliverable Threads)"]
    WRTabs -->|"Multi-Select (X / Shift)"| BulkBar["Floating Bottom Bulk Action Bar (Status · Owner · Due Date · Phase)"]
```

---

### 2. `/operations` Command Center Specification

#### 2.1 Role-Based Default Landing Views (NN/g Heuristic #7)
Rather than forcing users to configure filters on arrival, `/operations` applies role-aware defaults while letting any user switch tabs or save custom views (`Option/Alt+V`) ([NN/g Flexibility & Efficiency](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/), [Linear Custom Views](https://linear.app/docs/custom-views)):
- **`broker` / `admin`:** Lands on `Portfolio` table sorted by **Attention Priority** (`Off track` -> `At risk` -> `Update missing` -> highest overdue count -> soonest next deadline), with a persistent unread badge on `Review Queue` and a 1-click **Live Pulse** drawer toggle.
- **`salesperson` (Agent):** Lands on `My Projects` (`scope=mine`) with immediate tab toggles for `Shared with Me`, `My Work`, and `Review Queue` (if designated `approverId` on any task).
- **`tc` (Transaction Coordinator):** Lands on `Active Portfolio` grouped by `Current Stage` (`Under Contract` and `Listing Agreement Signed` expanded first) with quick filter presets for `MLS Compliance` and `Closing Prep`.
- **`assistant`:** Lands on `My Work` (if accepted projects exist) with a top banner strictly surfacing pending **Project Invitations** (Accept / Decline with inviter name and 7-day expiry countdown), preserving the invitation-before-access boundary ([CONTEXT.md](../../CONTEXT.md), [worker/lib/operations-access.ts](../../worker/lib/operations-access.ts)).

#### 2.2 Operational KPI Strip (Preattentive Exception Bar)
Replace passive static stat boxes with **5 compact, clickable filter-trigger counters** styled with linear bar accents and dual-encoded icons (no pie/donut gauges) ([NN/g Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/)):
1. **Active Projects** (total non-complete projects in current scope)
2. **At Risk / Off Track** (amber triangle / red octagon + count — clicking filters table to `health IN (at_risk, off_track, update_missing)`)
3. **Overdue Deliverables** (count of non-done tasks past `today` — clicking jumps to filtered overdue work)
4. **Waiting for Review** (count of `in_review` items user can approve — clicking opens `Review Queue`)
5. **Due Today** (count of user's own deliverables due today — clicking opens `My Work` scrolled to `Due Today`)

#### 2.3 Dense Portfolio Table (Default Desktop View, `Cmd+B` Switches to Board/Cards)
Optimized for scanning **50–200+ active engagements** in 15–20 visible rows per viewport (`44px` compact row height, sticky `<thead>`, frozen Column 1) ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/), [Linear Display Options](https://linear.app/docs/display-options)):

| Col | Column Name | Content & Visual Encoding | Inline Interaction |
| --- | --- | --- | --- |
| 1 *(Frozen)* | **Property / Engagement** | Human-readable `propertyAddress` (bold) + `clientName` muted sub-line + subtle Connected Record icons (Listing / Deal / Contact linked) | Click/Enter opens War Room; `Space` opens **Peek Preview** of latest Health Update & top 3 blockers without navigating |
| 2 | **Health Pulse** | Dual-encoded pill: Green circle `On track`, Amber triangle `At risk`, Red octagon `Off track`, Dashed outline `Update due`, Gray ring `Update missing` + relative age (`2d ago`) | Click opens inline popover showing the full latest Project Update + 1-click `Post update` (for lead/management) or `Comment` |
| 3 | **Stage** | Compact stage badge (`Pre-Listing` -> `Signed` -> `Marketing` -> `Under Contract` -> `Closed`) | Inline stage combobox for authorized `capabilities.manage` users |
| 4 | **Lead & Team** | Single Project Lead avatar + name + `+N` contributor count (amber dot if pending invitation unaccepted) | Click lead filters by lead; hover shows accepted vs. pending team roster |
| 5 | **Progress** | Slim horizontal linear progress bar (`length` preattentive encoding) + `done/total` ratio (e.g., `24/48`) | Hover displays per-phase completion breakdown |
| 6 | **Exceptions** | Only non-zero pills render (visual silence when healthy): red `3 overdue`, blue `2 review`, amber `1 blocked`, purple `MLS 24h` (when Rule 302 or photo deadline is within 24h) | Clicking `2 review` opens Review Queue pre-filtered to that project; clicking `3 overdue` opens War Room Deliverables pre-filtered to `Overdue` |
| 7 | **Next Critical Deliverable** | Title of earliest open non-content compliance/milestone deliverable + date (red if overdue) | Click opens nonmodal `TaskDrawer` directly from Command Center without full page reload |

- **Grouping & Display Options (`Shift+V`):** Group portfolio by `Health Pulse`, `Stage`, `Project Lead`, `Status`, or `None`. Management can click `Set as default` for brokerage-wide defaults.
- **Filter Bar (`F`) & Saved Custom Views (`Option+V`):** Composable chips serialized in URL query params (e.g., `/operations?health=at_risk,off_track&stage=Marketing&lead=usr_123`). Built-in brokerage presets: `Needs Broker Attention`, `MLS 24h Deadlines`, `Missing Weekly Update`, `Ownership Review` (`ownerUserId IS NULL`), `Closing This Month`.
- **Responsive Mobile (`<768px`):** Automatically shifts to condensed single-column vertical cards preserving Health Pulse, Property Address, Stage, Exceptions pills, and Next Deliverable ([NN/g Mobile Tables](https://www.nngroup.com/articles/mobile-tables/)).

#### 2.4 Right-Hand "Live Portfolio Pulse" Drawer (The 3-Minute Morning Broker Read)
Accessible via a `Live Pulse` toggle button in the `/operations` header (or `G` then `P`):
- Displays a reverse-chronological stream of the **most recent Project Status Broadcasts** across all active projects in the current filter scope (pinned `Off track` and `At risk` updates first, followed by `On track` and a collapsed section of `Update Missing` projects with a 1-click **"Nudge Lead"** button).
- Each entry displays: Health badge, Property/Project link, Lead avatar, timestamp, human narrative, **auto-attached progress diff** (`+6 deliverables completed · 1 overdue resolved · Launch date unchanged`), and inline comment/acknowledge emoji reactions (`👍 Seen`, `✋ Question`, `🚨 Escalate`).
- Eliminates the need for brokers to open 30 separate projects every morning ([Linear Updates](https://linear.app/docs/initiative-and-project-updates), [Basecamp Shape Up, Ch. 13](https://basecamp.com/shapeup/3.4-chapter-13)).

#### 2.5 Broker Quick Audit Review Queue (`/operations?view=review`)
Replaces the current bare list that forces 6-click round trips into project pages with a SkySlope/Dotloop-inspired **Split-Pane Quick Audit Workbench** ([SkySlope](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/), [Dotloop Brokerage Review](https://support.dotloop.com/s/article/2-0-Reviewing-documents-before-the-brokerage), [Asana Approvals](https://help.asana.com/s/article/approvals)):
- **Left Pane (35% width, keyboard-navigable with `J`/`K`):** Compact list of all `in_review` deliverables across accessible projects, sorted by **urgency** (`MLS compliance` -> `overdue` -> `oldest waiting time in review`), displaying deliverable title, property address, submitter, wait-time SLA badge (e.g., `Waiting 18h`), and quick filters by Project, Agent, or Category (`MLS Compliance`, `Marketing / Social`, `Transaction / Closing`).
- **Right Pane (65% width, Snapshot-Locked Preview):** Renders EVERYTHING needed to approve without leaving the queue:
  1. Breadcrumb (`Property Address › Phase › Deliverable`) + Owner + Due/Publish Dates + Connected Listing/Deal deep link.
  2. Full instructions / description + **Caption & Platform preview** (for social/marketing items) + **Inline Asset Previewer** (thumbnails/PDF/image lightbox for `task.assetIds`, explicitly stamped with the `expectedAssets` snapshot hash verified by `saveTaskCommand`).
  3. Existing deliverable feedback thread (showing prior rejection reasons and agent resubmission replies).
  4. **Sticky Decision Footer:**
     - **`Approve` (`A`)** — green primary button; submits `status: 'approved'` with verified `expectedAssets` snapshot, logs immutable approval audit entry, shows subtle `Approved · Next item loaded` toast, and **auto-advances** to the next queued item.
     - **`Request Changes` (`R`)** — amber button; expands an inline **required reason composer** with 1-click brokerage quick-chips (`Missing signature/date`, `Fair Housing / compliance edit`, `Wrong asset attached`, `Caption/fact mismatch`, `MLS rule discrepancy`) + free-text detail. Submitting atomically sets `status: 'changes_required'`, creates an **unresolved deliverable feedback thread** with the exact reason, notifies the deliverable owner in Inbox, and auto-advances.
     - **`Snooze / Skip` (`H` / `N`)** — skips to next item without deciding.
  - **Mid-Review Edit Protection:** If the underlying task or an attached asset mutates live via WebSocket while open in Quick Audit, disable `Approve` immediately and display an amber banner (`Deliverable updated during review — click to reload latest snapshot`), matching `worker/lib/operations-task-commands.ts`.
  - **Role Enforcement:** Strictly unavailable to `assistant` role (`capabilities.approve === false`), honoring license supervision rules ([SkySlope](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/), [worker/lib/operations-access.ts](../../worker/lib/operations-access.ts)).

#### 2.6 My Work Personal Execution Queue (`/operations?view=mine`)
Models Asana's `My Tasks` horizon auto-promotion ([Asana My Tasks](https://help.asana.com/s/article/how-to-use-my-tasks), [Asana Rules in My Tasks](https://help.asana.com/s/article/rules-in-my-tasks)):
- Automatically groups all open deliverables where `ownerId === currentUser.id` into 5 collapsible time-horizon sections (zero manual sorting required):
  1. **`Changes Requested`** (highest urgency — pinned at top so returned broker rejections are fixed first!)
  2. **`Overdue`** (sorted oldest-due first)
  3. **`Due Today`** (calendar-day boundary in workspace timezone)
  4. **`Due This Week`** (next 7 calendar days)
  5. **`Upcoming & Unscheduled`** (collapsed by default if >15 items, showing count badge)
- Inline 1-click status transitions (`To do` -> `In progress` -> `Submit for review` when `requiresApproval`, or `Done` when not), inline due-date rescheduling, and nonmodal `TaskDrawer` inspection.

---

### 3. `/operations/projects/:id` Project War Room Specification

#### 3.1 Compact War Room Header & Overview Tab
- **Sticky Header (2 clean rows max):**
  - Row 1: Breadcrumb (`Operations / 123 Main St, Apt 4B`), **Health Pulse pill** (`On track` / `At risk` / `Off track` / `Update missing`) + **`Post Update`** button, Lifecycle Stage pill, `+ Add deliverable` (`C`), and `Settings` (`Cmd+,`).
  - Row 2: Compact **Phase Stepper** (showing per-phase completion mini-counts, e.g., `Listing Signed 5/5 ✓` · `Marketing 14/33` · `Under Contract 0/5`), Project Lead + accepted Contributors + pending invitations badge (`1 pending` -> opens `ProjectTeam`), Connected Records chips (`Listing`, `Deal`, `CRM Contact`), and live `LiveProjectPresence` avatars.
- **Overview Tab (Executive Project Brief + Latest Update):**
  - **Latest Project Status Broadcast card** at top (health indicator, narrative, auto-diff, timestamp, inline reply, `Post new update` button).
  - **OneKey MLS Compliance Strip** (always elevated when any `mls:v1:*` task is incomplete, showing explicit countdown timers for Rule 302 entry and 24-hour photo upload).
  - **Needs Attention panel** (`Changes Requested` + `In Review` + `Overdue` + `Blocked`) + **Up Next (Next 6 non-blocked deliverables)**.

#### 3.2 Organizing 38–50+ Deliverables Without Overwhelm (`Deliverables` Tab)
Directly solves Prime America's core density problem (5 MLS rules + 12 Marketing Plan + 21 `CONTENT_TOPICS` social posts + 5 Under Contract + 5 Closing = **48 tasks**):

1. **Contextual Project-Attached Quick Tabs** (rendered cleanly inside the `Deliverables` sub-toolbar, inspired by [Linear Projects](https://linear.app/docs/projects)):
   - `All Open` *(default — hides completed phases/items behind a toggle to keep active count tight)*
   - `MLS Compliance` *(filters `presetKey.startsWith('mls:')`)*
   - `21-Day Content Plan` *(specialized content table showing Platform, Publish Date, Caption snippet, Asset count, Approval state, Publication status, Scheduler Link + CSV Export)*
   - `Waiting Review` *(filters `status IN ('in_review', 'changes_required')`)*
   - `My Deliverables` *(filters `ownerId === currentUser.id`)*
   - `All (incl. Done)`
2. **Default Grouping & Content Plan Folding (2-Level Progressive Disclosure Cap):**
   - Default view groups deliverables by **Phase / Workstream Scope** with sticky headers (`Pre-Listing Due Diligence`, `Listing Agreement Signed — MLS & Launch Compliance`, `Marketing Core Setup`, `21-Day Content Plan`, `Under Contract`, `Closed`) ([Linear Display Options](https://linear.app/docs/display-options), [NN/g Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)).
   - **Smart Default Folding:**
     - Any phase where `done === total` auto-collapses to a single green summary strip (`Listing Agreement Signed · 5/5 complete ✓`, expandable via click or `t`).
     - In `All Open`, the **21-Day Content Plan** (`content:v1:*`) renders as a **single collapsible scope group** displaying an aggregate summary pill (`21-Day Content Plan · 4 approved · 3 in review · 14 planned · Next publish: Jan 4`)—keeping the default War Room view to ~12–18 high-priority operational rows while making all 21 posts 1 click away (or full-width inside the dedicated `21-Day Content Plan` sub-tab).
   - **Closest-to-Done Default Ordering within Each Group:** Orders rows `Changes Requested` -> `In Review` -> `In Progress` -> `To Do` -> `Approved` -> `Done` (then by earliest `dueDate`), ensuring bottlenecks and ready-to-approve items never hide beneath unstarted tasks ([Linear Display Options](https://linear.app/docs/display-options)).
3. **Dense Deliverable Row Anatomy (Inline Level-1 Controls):**
   - Each row (`40px` height) provides **direct inline controls** without opening a drawer:
     - Checkbox (revealed on hover/focus or `X` shortcut) for multi-select
     - **Status icon/pill** (click opens compact inline status combobox; respects `requiresApproval` and `capabilities.approve` so non-approvers transition to `In review` rather than `Approved`)
     - **Title** + inline micro-badges (`Blocked by [X]`, `📎 2`, `💬 3` with unread dot, live peer avatar if someone is actively editing)
     - **Owner avatar + name** (click or `A` opens inline **Invitation-Aware Owner Combobox**)
     - **Due Date** (click opens inline date picker; red text + icon if overdue)
     - **Approval / Quick Action slot** (shows inline `Review` button for approvers on `in_review` rows, or `Submit` on `in_progress` approval-required rows)
4. **Floating Bottom Bulk Action Bar:**
   - Selecting `>= 1` rows via `X`, `Shift+Click`, or group-header `Select all` mounts a high-contrast floating bar anchored at bottom center: `[ 6 selected ]  [ Status ▾ ]  [ Assign Owner ▾ ]  [ Set Due Date ▾ ]  [ Move Phase ▾ ]  [ Clear (Esc) ]` ([Linear Issues](https://linear.app/docs/creating-issues), [Asana Task Actions](https://help.asana.com/s/article/task-actions)).
   - Includes explicit **Undo toast (8 seconds)** after bulk mutations to prevent catastrophic multi-row errors ([NN/g Bulk Actions / Flexibility](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/)).
5. **Nonmodal `TaskDrawer` (Level-2 Detail Surface):**
   - Slides over the right `480px–540px` without dimming or blocking the list behind it (omitting `aria-modal="true"` on desktop; falling back to modal sheet on `<768px`) so users can click row-to-row (`J`/`K`) while keeping the inspector open to compare captions, dates, and dependencies ([NN/g Data Tables](https://www.nngroup.com/articles/data-tables/), [W3C APG Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)).
   - **Never nest Level-3 accordions:** Keep primary fields (`Title`, `Status`, `Owner`, `Due Date`, `Approver`, `Instructions` shared editor, `Attached Assets`) visible cleanly inside two clear drawer tabs (`Details` | `Feedback & Audit`) rather than burying instructions, review controls, assets, and content captions inside 4 collapsed `<details>` disclosures ([NN/g Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/)).

#### 3.3 Delegation & Invitation-Aware Handoff UX
Directly bridges Prime America's strict backend guardrail (`"Invite this person to the project and wait for acceptance before assigning work"` in [worker/lib/operations-access.ts](../../worker/lib/operations-access.ts)):
- **Segmented Inline Owner Combobox (`A`):**
  - **Section 1 — Project Team (Ready to Assign):** Project Lead, accepted Contributors, and Tenant Managers (`admin`/`broker`). Selecting assigns immediately with optimistic `<100ms` update.
  - **Section 2 — Pending Invitation (Awaiting Acceptance):** Shows invited teammates with a muted `Invited · expires in 5d` badge (non-assignable until accepted, with tooltip explaining why + `Resend / Copy link` shortcut for managers).
  - **Section 3 — Invite Workspace Teammate (`capabilities.manage` only):** Allows searching an eligible uninvited agent/assistant right inside the picker and clicking **`Send project invitation`** without leaving the task list.
- **Bulk Handoff Wizard (Assistant / TC Onboarding):** When an assistant accepts a project invitation (or a manager transfers ownership), surface a 1-click contextual banner in the War Room: *"Maya Chen joined the project — Reassign Marketing / Content Plan deliverables to Maya?"* pre-selecting unassigned or lead-owned marketing tasks for 1-click batch delegation.
- **Dependency Date Shift Prompt (Asana Pattern):** When moving a predecessor task's due date (in List or Calendar drag-and-drop) that has `dependents.length > 0`, show a compact non-blocking popover offering **Shift N dependent dates by +X days** vs. **Keep dependent dates unchanged** instead of silently refusing drag-and-drop ([Asana Auto-Shifting Dates](https://help.asana.com/s/article/auto-shifting-dates-for-dependent-tasks)).

---

### 4. Three-Lane Contextual Conversation & Activity Specification

Eliminate noise by structurally separating **Broadcasts**, **Threads**, and **Audit Logs** across both D1 schema and UI surfaces ([Linear Updates](https://linear.app/docs/initiative-and-project-updates), [Linear Comments](https://linear.app/docs/comment-on-issues), [Asana Communicating](https://help.asana.com/s/article/communicating-in-asana), [Basecamp Group Chat](https://basecamp.com/guides/group-chat-problems)):

| Lane | Storage Entity (Proposed Extension) | Where Users Author It | Where Users Read It | Notification & Resolution Behavior |
| --- | --- | --- | --- | --- |
| **1. Project Status Broadcasts** | `operations_project_updates` (`id`, `project_id`, `author_user_id`, `health`: `on_track\|at_risk\|off_track`, `summary_md`, `metrics_diff_json`, `created_at`) | War Room `Post Update` CTA or Command Center Health popover | Command Center **Health Pulse column**, **Peek (`Space`)**, **Live Pulse Drawer**, War Room `Overview`, and `Activity` (`Updates` filter) | Notifies Project Lead, Brokers/Admins subscribed to portfolio updates, and accepted Contributors; supports threaded replies & emoji acknowledgments; resets project staleness clock |
| **2. Deliverable Feedback Threads** | `operations_project_comments` extended with `parent_comment_id`, `kind` (`comment\|change_request\|update_reply`), `resolved_at`, `resolved_by_user_id`, `resolution_comment_id` | Nonmodal `TaskDrawer` (`Feedback` tab) & Quick Audit `Request Changes` action | Directly on the deliverable (`💬 N` badge with unresolved dot), inside Quick Audit preview, and in `Activity` (`Discussions` filter) | Auto-subscribes deliverable owner + approver + thread participants + `@mentioned` user (**thread-only**, never whole project); **Resolve thread** collapses discussion and pins the resolution reply; `Request Changes` opens an unresolved thread automatically |
| **3. System Audit Trail** | `operations_project_audit_events` (`id`, `project_id`, `task_id`, `actor_user_id`, `event_type`, `payload_json`, `created_at`) | Automatic server-side emission inside `saveTaskCommand`, team handlers, and approval handlers | `Activity` tab (`Audit Log` filter — **collapsed/separate from conversation by default**), and deliverable `History` sub-view | **Zero push/Inbox noise** for routine edits; applies **3-minute creation debounce** for non-compliance task setup edits (never debounces `approved`, `changes_required`, lead transfers, or invitation events to preserve full brokerage compliance proof) |

#### Notification & Operations Inbox Governance
- **Dedicated Operations Inbox (`/operations?view=inbox` or `G` then `I`):** Displays a **Priority** tab (`Changes Requested`, `Waiting on My Approval`, `Direct @mentions`, `Pending Project Invitations`, `Off Track Project Updates`) separated from **All Activity**, with `J`/`K` navigation, `U` read/unread, `H` snooze, and `Shift+Backspace` clear-read ([Linear Inbox](https://linear.app/docs/inbox)).
- **Hard Anti-Spam Invariants:**
  1. **Zero self-notifications** ([Linear Notifications](https://linear.app/docs/notifications)).
  2. **Per-project notification mute/granularity** (independent toggles for *Status Updates*, *Deliverable Mentions*, and *Task Additions*) ([Asana Communicating](https://help.asana.com/s/article/communicating-in-asana)).
  3. **In-app read suppresses email digest** (avoiding duplicate inbox/email spam) ([Linear Notifications](https://linear.app/docs/notifications)).

---

### 5. Speed, Scaling, Keyboard, and WAI-ARIA Accessibility Specification

#### 5.1 Concrete Latency & Click-Count Targets

| High-Volume Brokerage Workflow | Current UX (Baseline) | Target UX (Specified) | Target Latency (NN/g / Linear) |
| --- | --- | --- | --- |
| **Morning broker scan of 50 active listings** | Open 30+ project pages manually (~60+ clicks, >5 min) | Scan Portfolio Table + toggle **Live Pulse** drawer + `Space` Peek (1–2 clicks, <2 min) | Initial Command Center render **`<= 400ms` p95** (`<1.0s` flow budget) |
| **Broker approves 10 pending deliverables** | ~60 clicks across 10 full page navigations + drawer saves | Open Quick Audit (`view=review`), inspect preview, press `A` × 10 (**10 keystrokes / 11 clicks**) | UI advance **`<= 80ms`** optimistic; server snapshot commit **`<= 300ms`** |
| **Broker requests changes with reason** | Open drawer -> select dropdown -> Save -> scroll to comment -> type -> Post (6+ clicks, 2 requests) | Press `R` in Quick Audit -> click quick-chip + detail -> `Cmd+Enter` (**2 clicks, 1 atomic request**) | Atomic commit **`<= 300ms`**, auto-advance **`<= 80ms`** |
| **Change deliverable status or owner** | Click row -> open drawer -> edit dropdown -> click Save -> close drawer (4–5 clicks) | Inline cell click or hover + `A` / status click (**1–2 clicks or 1 keystroke**) | Optimistic row update **`<= 50ms`** (`<0.1s` direct manipulation) |
| **Reassign 15 marketing tasks to assistant** | Open 15 drawers sequentially (~60 clicks) | Filter `21-Day Content Plan` -> `Cmd+A` -> Bulk bar `Assign Owner` (**3 clicks**) | Optimistic batch update **`<= 100ms`**, 1 batch API call **`<= 400ms`** |
| **Filter deliverables by owner + overdue** | Not possible (single phase select only) | Press `F` -> type owner + `overdue` (**<3 seconds**, URL-shareable) | Client-side filter **`<= 30ms`** |

#### 5.2 Backend Scaling & Pagination Architecture (100–500 Active Projects)
Replace the current eager full-hydration loop (`loadProjects()` downloading all tasks and comments for every project across sequential pages) with a **metadata-first, late-enrichment** architecture modeled on [Linear Delta Sync Read Path](https://linear.app/now/rebuilding-delta-sync-read-path):

1. **Summary-First Portfolio Endpoint (`GET /api/operations/projects?view=summary&limit=50&cursor=...`):**
   - Returns **50 lightweight project summaries per cursor page** using SQL aggregation in Cloudflare D1 (`COUNT(*)` total, `SUM(status='done')`, `SUM(overdue)`, `SUM(status='in_review')`, `SUM(status='changes_required')`, `next_critical_task` JSON, and `latest_update` join) — **zero full `tasks[]` or `comments[]` arrays on initial `/operations` load** (reducing payload size by ~90–95% at 200+ projects).
   - Dedicated server-side indexed endpoints for cross-project queues:
     - `GET /api/operations/review-queue?limit=50&cursor=...` (returns only `in_review` deliverables with attached asset snapshots and project headers)
     - `GET /api/operations/my-work?limit=100` (returns only current user's open deliverables pre-bucketed by horizon)
     - `GET /api/operations/pulse?limit=50&cursor=...` (returns latest Project Status Broadcasts + staleness flags)
   - Dedicated **Batch Task Mutation Endpoint** (`PATCH /api/operations/projects/:id/tasks/bulk`) validating `projectAssignments()` and `reviewFields` atomically in one round-trip, broadcasting a single Durable Object delta to connected War Room peers.
2. **Client-Side Virtualization & Optimistic State:**
   - Virtualize Portfolio Table rows (`@tanstack/react-virtual` or lightweight fixed-height `44px` windowing) once visible rows exceed **50**, setting `aria-rowcount` on `role="grid"` and `aria-rowindex` on rendered rows so 500 projects scroll at 60fps without DOM bloat ([W3C APG Grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/)).
   - Apply optimistic updates immediately on inline status/owner/date mutations (`<50ms`), reconciling against the server response version and rolling back with an actionable inline banner if HTTP `409` conflict occurs (leveraging existing `saveTaskCommand` conflict checks).

#### 5.3 Complete Keyboard Shortcut & Command Menu (`Cmd/Ctrl+K`) Contract
Every shortcut is shown inline in menus/tooltips and documented in a `?` shortcuts modal ([NN/g Heuristic #7](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/), [Linear Keyboard Shortcuts](https://linear.app/changelog/2021-03-25-keyboard-shortcuts-help)). Single-letter shortcuts automatically ignore keystrokes while focus is inside `<input>`, `<textarea>`, `<select>`, or `contenteditable`.

| Context | Shortcut | Action |
| --- | --- | --- |
| **Global** | `Cmd/Ctrl + K` | Open context-aware Command Menu (jump to any project, run bulk actions, switch views, post update) |
| **Global** | `/` | Focus search input |
| **Global** | `?` | Open Keyboard Shortcuts reference dialog |
| **Navigation** | `G` then `O` / `R` / `M` / `I` / `P` | Go to Operations Portfolio / Review Queue / My Work / Inbox / Live Pulse |
| **Lists & Grids** | `J` / `K` or `↓` / `↑` | Move focus/highlight down / up |
| **Lists & Grids** | `X` / `Shift + Click` / `Cmd+A` / `Esc` | Toggle row selection / range select / select all visible / clear selection |
| **Lists & Grids** | `Space` | Toggle **Peek Preview** (project latest update or deliverable summary) |
| **Lists & Grids** | `F` | Open filter bar |
| **Lists & Grids** | `Shift + V` / `Cmd + B` | Open Display Options / Toggle List vs. Board/Cards layout |
| **Lists & Grids** | `t` | Collapse or expand focused phase/scope group header |
| **Deliverables** | `C` | Create new deliverable in current project/phase |
| **Deliverables** | `A` / `I` | Open inline Owner combobox / Assign focused deliverable to self |
| **Quick Audit** | `A` / `R` / `H` | **Approve** (snapshot-verified) / **Request Changes** (focuses required reason) / **Skip-Snooze** |
| **Composers** | `Cmd/Ctrl + Enter` | Submit comment, status update, or change-request reason |

#### 5.4 WAI-ARIA & Inclusive Accessibility Acceptance Criteria
- **Colorblind-Safe Dual Encoding:** Every Health Pulse (`On track`, `At risk`, `Off track`, `Update missing`) and Task Status (`In review`, `Changes requested`, `Approved`, `Overdue`) MUST pair hue with a distinct geometric icon shape and visible text label (verified in LCH contrast ratios `>= 4.5:1` for text and `>= 3:1` for UI icons) ([NN/g Dashboards](https://www.nngroup.com/articles/dashboards-preattentive/), [Linear UI Redesign Part II](https://linear.app/now/how-we-redesigned-the-linear-ui)).
- **Grid Keyboard & Screen Reader Contract:** Portfolio and Deliverable tables implement W3C APG `role="grid"` with roving `tabindex` (single page tab stop), explicit `Enter`/`Esc` separation between navigation mode and inline cell edit mode, and `aria-live="polite"` announcements for optimistic saves, bulk actions, and Quick Audit auto-advances ([W3C APG Grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/)).
- **Drawer vs. Modal Separation:** Desktop `TaskDrawer` and `Live Pulse` render as **nonmodal panels** (`role="complementary"` or `role="region"` with `aria-label`, NO `aria-modal="true"`), allowing keyboard/screen-reader users to reference sibling table rows; true modal workflows (`NewProjectModal`, `ProjectSettings`, `ProjectTeam`, destructive confirmations) enforce strict `role="dialog"`, `aria-modal="true"`, focus trap, `Esc` close, and focus restoration to the invoking control ([W3C APG Dialog Modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)).
- **Combobox & Disclosure Compliance:** All inline owner/stage/filter pickers and `Cmd+K` follow the W3C APG Combobox contract (`Esc` cancels without overwriting the prior value); all phase group headers follow the Disclosure contract (`<button aria-expanded aria-controls>`) ([W3C APG Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/), [W3C APG Disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)).
- **Tab Latency Rule:** Project War Room tabs (`Overview`, `Deliverables`, `Calendar`, `Assets`, `Activity`) use manual activation (`Space`/`Enter`) for any tab requiring fresh network fetches, and automatic activation on arrow keys only when tab data is preloaded in memory ([W3C APG Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)).

---

## Part IV — Verified Primary Sources Index

### Linear (Official Docs, Method & Engineering)
- [Updates – Linear Docs](https://linear.app/docs/initiative-and-project-updates)
- [Projects – Linear Docs](https://linear.app/docs/projects)
- [Initiatives – Linear Docs](https://linear.app/docs/initiatives)
- [Project Status – Linear Docs](https://linear.app/docs/project-status)
- [Project Milestones – Linear Docs](https://linear.app/docs/project-milestones)
- [Display Options – Linear Docs](https://linear.app/docs/display-options)
- [Filters – Linear Docs](https://linear.app/docs/filters)
- [Custom Views – Linear Docs](https://linear.app/docs/custom-views)
- [Issues (Creation, Selection, Bulk Actions & Drafts) – Linear Docs](https://linear.app/docs/creating-issues)
- [Parent and Sub-Issues – Linear Docs](https://linear.app/docs/parent-and-sub-issues)
- [Assign and Delegate Issues – Linear Docs](https://linear.app/docs/assigning-issues)
- [Triage – Linear Docs](https://linear.app/docs/triage)
- [Comments and Reactions – Linear Docs](https://linear.app/docs/comment-on-issues)
- [Inbox – Linear Docs](https://linear.app/docs/inbox)
- [Notifications – Linear Docs](https://linear.app/docs/notifications)
- [Principles & Practices – Linear Method](https://linear.app/method/introduction)
- [Scope Projects Down – Linear Method](https://linear.app/method/scope-projects)
- [Rebuilding Linear's Delta Sync Read Path – Linear Engineering](https://linear.app/now/rebuilding-delta-sync-read-path)
- [Scaling the Linear Sync Engine – Linear Engineering](https://linear.app/now/scaling-the-linear-sync-engine)
- [How We Redesigned the Linear UI (Part II) – Linear Design/Engineering](https://linear.app/now/how-we-redesigned-the-linear-ui)
- [New Command Menu – Linear Changelog](https://linear.app/changelog/2019-12-18-new-command-menu)
- [Keyboard Shortcuts Help – Linear Changelog](https://linear.app/changelog/2021-03-25-keyboard-shortcuts-help)

### Asana (Official Help Center)
- [Portfolio Progress and Reporting – Asana Help Center](https://help.asana.com/s/article/portfolio-progress-and-reporting)
- [Portfolio Dashboards – Asana Help Center](https://help.asana.com/s/article/portfolio-dashboards)
- [Project Progress and Status Updates – Asana Help Center](https://help.asana.com/s/article/project-progress-and-status-updates)
- [Create Projects in Asana – Asana Help Center](https://help.asana.com/s/article/create-projects-in-asana)
- [How to Use My Tasks – Asana Help Center](https://help.asana.com/s/article/how-to-use-my-tasks)
- [Views in My Tasks – Asana Help Center](https://help.asana.com/s/article/views-in-my-tasks)
- [Rules in My Tasks – Asana Help Center](https://help.asana.com/s/article/rules-in-my-tasks)
- [Auto-Shifting Dates for Dependent Tasks – Asana Help Center](https://help.asana.com/s/article/auto-shifting-dates-for-dependent-tasks)
- [Task Actions (Multi-Select & Bulk Edits) – Asana Help Center](https://help.asana.com/s/article/task-actions)
- [Approvals – Asana Help Center](https://help.asana.com/s/article/approvals)
- [Different Types of Tasks (Single-Assignee Policy) – Asana Help Center](https://help.asana.com/s/article/different-types-of-tasks)
- [Portfolio Workload and Universal Workload – Asana Help Center](https://help.asana.com/s/article/portfolio-workload-and-universal-workload)
- [Communicating in Asana – Asana Help Center](https://help.asana.com/s/article/communicating-in-asana)
- [Messages – Asana Help Center](https://help.asana.com/s/article/messages)
- [Inbox – Asana Help Center](https://help.asana.com/s/article/inbox)

### Basecamp / 37signals & Slack (Official Guides & Help Centers)
- [Shape Up, Chapter 13: Show Progress – Basecamp](https://basecamp.com/shapeup/3.4-chapter-13)
- [Hill Charts: See Where Projects Really Stand – Basecamp](https://basecamp.com/hill-charts)
- [Group Chat: The Best Way to Totally Stress Out Your Team – Basecamp](https://basecamp.com/guides/group-chat-problems)
- [Basecamp Features Overview – Basecamp](https://basecamp.com/features)
- [Use Threads to Organize Discussions – Slack Help Center](https://slack.com/help/articles/115000769927-Use-threads-to-organize-discussions)

### Real Estate Brokerage Operations (First-Party Platform Documentation)
- [Real Estate Transaction Automation & Broker Supervision – SkySlope](https://skyslope.com/general/how-automation-is-reshaping-transaction-management-for-brokers-a-look-inside-skyslopes-cutting-edge-tools/)
- [Loop Templates – Dotloop Support](https://support.dotloop.com/s/article/Loop-Templates)
- [Submit for Review – Dotloop Support](https://support.dotloop.com/s/article/2-0-Submit-for-Review)
- [Reviewing Documents Before the Brokerage – Dotloop Support](https://support.dotloop.com/s/article/2-0-Reviewing-documents-before-the-brokerage)
- [Real Estate Transaction Management – Brokermint (BoldTrail BackOffice)](https://brokermint.com/real-estate-transaction-management/)

### Nielsen Norman Group & W3C WAI-ARIA Standards
- [Response Times: The 3 Important Limits – Nielsen Norman Group](https://www.nngroup.com/articles/response-times-3-important-limits/)
- [Progressive Disclosure – Nielsen Norman Group](https://www.nngroup.com/articles/progressive-disclosure/)
- [Data Tables: Four Major User Tasks – Nielsen Norman Group](https://www.nngroup.com/articles/data-tables/)
- [Mobile Tables: Comparisons and Other Data Tables – Nielsen Norman Group](https://www.nngroup.com/articles/mobile-tables/)
- [Cards: UI-Component Definition – Nielsen Norman Group](https://www.nngroup.com/articles/cards-component/)
- [Dashboards: Making Charts and Graphs Easier to Understand – Nielsen Norman Group](https://www.nngroup.com/articles/dashboards-preattentive/)
- [Flexibility and Efficiency of Use (Heuristic #7) – Nielsen Norman Group](https://www.nngroup.com/articles/flexibility-efficiency-heuristic/)
- [Grid (Interactive Tabular Data and Layout Containers) Pattern – W3C WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/grid/)
- [Tabs Pattern – W3C WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
- [Dialog (Modal) Pattern – W3C WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
- [Disclosure (Show/Hide) Pattern – W3C WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/)
- [Combobox Pattern – W3C WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
