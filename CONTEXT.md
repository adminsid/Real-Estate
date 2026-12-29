# Prime America Real Estate — System Context & Architecture

## Domain Language

**Connect**:
The invited client's private brokerage portal at connect.primeamericany.com, including a relationship feed, shared properties, conversations, contact inputs, and authorized documents. Property browsing uses the standalone public Search site; professionals work primarily in Workspace, which owns canonical contacts and agent review of client proposals.
_Avoid_: Professional Workspace, separate CRM identity, automatic representation

**Connect Session**:
A role-specific signed-in browser credential. Client access uses the invited CRM person’s session; professional access uses a separate Workspace-authorized session and explicit agent routes. The two may coexist in one browser profile, and signing out of one does not end the other.
_Avoid_: Workspace session, automatic role switch, shared client/agent cookie

**Connect Home Feed**:
The client's ordered view of relevant property discoveries, shared agent updates, and published journey activity. Feed visibility and reading state are separate from the underlying business records and actions.
_Avoid_: Public social feed, client qualification score, source business record

**Seller Journey**:
The plan for one seller engagement, from preparation through post-closing follow-up. It can begin before a Listing or Transaction exists and remains connected to those records when they become available.
_Avoid_: Transaction stage, listing status

**Outcome**:
A concrete piece of work within a seller milestone, with optional responsibility and a due date. Hiding an Outcome does not complete it; marking it not applicable requires a reason.
_Avoid_: Offer acceptance evidence, automatic business event

**Operations Project**:
The shared execution plan for a signed client engagement, coordinating responsible people, deliverables, deadlines, assets, and review while linking to the engagement's Journey, Listing, and Transaction when available.
_Avoid_: Property, Listing status, duplicated Transaction

**Project Lead**:
The active Workspace user responsible for an Operations Project, identified by user ID independently of its creator. The lead manages settings and team invitations; management retains tenant oversight.
_Avoid_: Creator, display-name ownership, task assignee

**Project Contributor**:
A Workspace user who accepted a current project invitation and may collaborate on its deliverables, assets and comments. An assistant participates only this way and does not inherit a principal's portfolio or canonical-record permissions.
_Avoid_: Automatic collaborator checkbox, delegated CRM scope

**Connected Record**:
An existing Listing, CRM Person or Deal referenced by an Operations Project. The relationship identifies the engagement's records and does not share access to them or to the project.
_Avoid_: Copied client, project membership, automatic business event

**Project Presence**:
The temporary indication that an authorized person is viewing or working in a project, including the deliverable they are editing. It is separate from permanent team membership and recorded business Activity.
_Avoid_: Invitation acceptance, saved work, employee availability history

**Deliverable**:
A piece of team work within an Operations Project, with a responsible person, work state, and optional deadline, dependencies, assets, and approval requirement.
_Avoid_: Project Result, automatic business event

**Project Result**:
The final business disposition of an Operations Project, such as sold, leased, withdrawn, expired, or cancelled. It is distinct from completion of individual deliverables.
_Avoid_: Outcome, task completion percentage

**Related Contact**:
An existing CRM Person connected to another Person by a named relationship. The relationship describes the people and does not grant access to either person's records.
_Avoid_: Team member, delegated access

**Property**:
A stable, separately marketable real-world premises. Units in the same building are separate Properties; a later relisting of the same premises reuses the Property.
_Avoid_: Listing, project, address record

**Building**:
A physical structure that can contain several independently marketable Properties, such as condominium, cooperative, or rental units.
_Avoid_: Unit, Listing

**Listing**:
A time-bounded agreement and marketing record for one Property.
_Avoid_: Property, inventory project

**Property Identity**:
The tenant-scoped normalized parcel-and-unit key, or normalized address key when parcel data is unavailable, used to resolve a Property.
_Avoid_: Raw address, listing name

**Professional License**:
A stable, tenant-scoped credential record linked to a user by ID. License number, jurisdiction, and expiration are attributes of this record, not a substitute for user identity.
_Avoid_: Agent email, agent name

**Inquiry Attribution**:
The durable relationship connecting a CRM Contact to the Listing and submission that produced an inquiry. Replaying the same submission must reuse this relationship rather than create another Contact.
_Avoid_: Duplicated lead, source text only

**Person**:
A single human identity that may hold several CRM roles at once, including lead, open-house guest, buyer, seller, vendor, and agent.
_Avoid_: Separate contact per role

**Legal Name**:
The full name recorded on a CRM Person for formal documents. A saved Deal Outline records the party name used for that Deal.

**Business Event**:
A verified occurrence that permits a downstream workflow to begin, such as execution of a Listing agreement or acceptance of an offer. Creating or editing a draft is not a Business Event.
_Avoid_: Page view, draft save, inferred milestone

**Evidence Priority**:
The rule for resolving conflicting facts: a signed document is strongest, then an owner- or agent-confirmed value, then a public observation. Lower-priority evidence never silently overwrites higher-priority evidence.
_Avoid_: Latest value wins

**Document Scope**:
The durable business record a document belongs to: Property, Listing, or Transaction. Source organization, form type, required signatures, and signed versions are separate document attributes.
_Avoid_: Folder location, application name

**Communication Consent**:
A Person's explicit permission by channel—phone call, email, or text—with source, capture time, and withdrawal history. Contact information is not sold.
_Avoid_: One marketing boolean, implied consent

**Marketing Audience**:
A reusable set of Person IDs selected for a permitted communication purpose and channel. It references CRM Persons rather than copying their data.
_Avoid_: Spreadsheet export, duplicated contact list

**Network Connection**:
A professional relationship card owned by one Workspace user and optionally visible to the brokerage. The structured fields are the reusable record; an uploaded business-card image is supporting evidence, not the primary interface.
_Avoid_: CRM client, public marketplace listing, image-only business card

**Client Introduction**:
A private, tracked referral event connecting one canonical CRM Person, the sending Workspace user, and a Network Connection. Brokerage management may oversee introductions with explicit sender context.
_Avoid_: Referral exchange marketplace, duplicated client contact, unowned referral row

**Open House Attendance**:
A visitor's RSVP or sign-in relationship with one Open House Event. Attendance keeps its own consent and event facts while referencing the resulting CRM Contact.
_Avoid_: Contact, lead copy

**Transaction Stage**:
The operational position of a Deal: `lead`, `offer_received`, `contract_out`, `under_contract`, `board_package`, `closing_prep`, `closed`, or `fallen_through`. Archival is a separate retention state.
_Avoid_: Active, cancelled, archived status

**Commission Plan**:
An effective-dated agreement defining how an agent’s allocated portion of Prime America commission becomes compensation owed to that agent.
_Avoid_: Current split, browser setting

**Prime America Commission**:
The brokerage compensation owed to Prime America under the applicable agreements, after any outside brokerage allocation and before internal agent compensation.
_Avoid_: Unqualified gross commission, agent payout

**Financial Revision**:
A preserved version of a Deal’s prices, compensation agreements, funding sources, and agent allocation. Broker approval finalizes its compensation calculation without implying payment.
_Avoid_: Closing payment, mutable settlement total

**Company Contribution Cap**:
The maximum qualifying company split collected from an agent within the configured cap period. It does not limit agent earnings.
_Avoid_: Agent payout cap, per-deal ceiling

**Agent Account Charge**:
An amount owed by an agent for a service or expense, settled separately or explicitly offset against a commission payment under the agent’s agreement.
_Avoid_: Automatic commission deduction

**Commission Ledger Entry**:
An auditable monetary fact classified as earned compensation, payment, advance, adjustment, repayment, or chargeback. Earning and payment are separate events.
_Avoid_: Recalculated deal total, commission estimate

**Tax-Reportable Compensation**:
The posted taxable portion of payments made to a contractor during a tax year, supported by payment dates and W-9 readiness.
_Avoid_: Closed GCI, earned commission, projected commission

**Contact Lifecycle Stage**:
The CRM relationship phase: `inquiry`, `lead`, `active_client`, or `past_client`.
_Avoid_: Qualification, follow-up timing, archive state

**Deal Contact**:
A Person recorded through a Deal or participating in one, with a role in that transaction. Participation alone does not establish client representation or a new inbound lead.
_Avoid_: Automatically represented client, duplicate lead

**Qualification Status**:
The current evidence of client readiness: `unqualified`, `attempted_contact`, `engaged`, `qualified`, or `disqualified`.
_Avoid_: Overdue, needs follow-up, converted

**Contact Tag**:
A reusable label for segmenting CRM Contacts by an additional characteristic such as geography or campaign. Tags are independent of relationship phase, role, qualification, follow-up, and Deal Contact membership.
_Avoid_: Relationship stage, owner, mailing-list consent

**Saved CRM View**:
A user's named combination of CRM view, search, filters, and presentation preferences, evaluated against their current access whenever opened.
_Avoid_: Shared mailing list, copied contacts, access grant

**Listing Status**:
The RESO-oriented market lifecycle of a Listing. It is independent of review approval, publication visibility, and record archival.
_Avoid_: Approval status, publication status

**Approval Status**:
The broker review state of a Listing: `draft`, `pending_review`, `approved`, or `changes_required`.
_Avoid_: Public, active

**Publication Status**:
The Listing audience: `private`, `invite_only`, or `public`. Public feeds additionally require broker approval.
_Avoid_: Listing status, approval status

**Source Snapshot**:
A point-in-time copy from an owning application, stored with source system, source record ID, source version, synchronization time, and the copied payload.
_Avoid_: Canonical record, unversioned copy

**Agent Profile**:
The Workspace-owned canonical business profile for a user. Professional credential facts belong to Professional License; listing-specific presentation is an Inventory snapshot.
_Avoid_: Satellite login identity, copied event agent fields

**Tenant Brand Profile**:
The Workspace tenant's canonical name, logo, colors, contact information, addresses, and domains. Brand Hub assets and templates may reference it but do not redefine it.
_Avoid_: Creative asset, satellite branding copy

**Content Original**:
The default marketing headline, description, and media selection for a Listing, inherited by destination content unless explicitly customized.
_Avoid_: Separate Listing, historical revision

**Destination Version**:
A Listing's marketing presentation for one platform and named destination account. It inherits Content Original fields and stores explicit presentation overrides while sharing canonical Property and Listing facts.
_Avoid_: Duplicated Listing, connected OAuth account

**Published Content Snapshot**:
The exact destination content confirmed as published at a point in time, retained with its source fingerprint so later changes can be reviewed.
_Avoid_: Automatically published draft, Listing Status

**Listing Collaboration Session**:
The live presence and shared editing context for authorized people working on one Listing. Presence does not grant access or verify a business event.
_Avoid_: Project invitation, publication audience

**Campaign Pack**:
A reusable marketing brief combining an optional Workspace subject, master copy variants, media references, a verified link preview, and channel-specific destination versions.
_Avoid_: Email blast, SMS template, copied listing

**Action Protocol**:
A declarative, host-restricted handoff definition connecting Workspace context to an external communication channel or third-party tool such as Canva, an agent's browser LLM, WhatsApp, or Ads Manager.
_Avoid_: Hardcoded bookmark, server-side OAuth integration, AI backend

**Channel Binding**:
The standardized execution interface for a communication channel supporting device handoff today and authorized server transports later without altering Campaign Packs or consent rules.
_Avoid_: Carrier vendor, single-channel link helper

**Outreach Run**:
A resumable, tenant-scoped execution of one Campaign Pack against a frozen selection of eligible contacts on one Channel Binding, recording launches, operator-confirmed sends, skips, opt-outs, and cooldowns without duplicating contact records.
_Avoid_: Imported mailing list, automated blast receipt, delivery confirmation

**Link Preview Snapshot**:
A verified point-in-time capture of a shared URL's Open Graph title, description, thumbnail metadata, and publication eligibility used to preview how the link renders across channels.
_Avoid_: Raw URL string, permanent media cache

**Knowledge Base Document**:
A tenant-scoped Markdown operational, brokerage, compliance, or strategic record owned by a named steward with a review schedule, immutable revision history, and explicit Access Tier (`1`, `2`, or `3`). Private brokerage KB content is synced from private Markdown storage and is never committed to the public Workspace codebase.
_Avoid_: Unversioned wiki page, external SaaS lock-in, client-filtered confidential doc

**KB Access Tier**:
The server-enforced sensitivity classification of a Knowledge Base Document: Tier 1 (general internal facts), Tier 2 (brokerage & operations SOPs for agents, assistants, brokers, and admins), and Tier 3 (fail-closed default for legal, compliance, financials, commissions, and executive decisions — `admin` and `broker` only, with mandatory access logging).
_Avoid_: URL `?role=` override, admin-only hidden hub, client-side hiding

**Brokerage Office**:
A tenant-scoped physical or branch office (`hr_offices`) optionally linked to an NY DOS principal or branch office license number for multi-office roster synchronization and team grouping.
_Avoid_: Free-text office string, duplicated tenant record

**Brokerage Team**:
A named production group (`hr_teams`) within a tenant and optional office, led by a designated Team Leader (`users.id`) with explicit memberships (`hr_team_memberships`).
_Avoid_: Role string, ad-hoc user tag

**HR Member Profile**:
The tenant-scoped operational HR record (`hr_member_profiles`) extending a Workspace user with office/team placement, worker classification, Career Tier, Role Scorecard KB pointer, materialized NY DOS & SOP compliance readiness, and training/coaching rollups. Mandatory compliance is kept distinct from opt-in Coaching & Mentorship records.
_Avoid_: Mandatory 1099 employee review, duplicated SOP text in HR

**Recruiting Prospect**:
An external candidate or licensed agent tracked in `hr_recruiting_prospects` (sourced from NY DOS, `NYCEAcademy.com`, co-brokes, or referrals) before joining the brokerage. Prospects never enter `users` or CRM `contacts` until explicitly converted to a Workspace invitation and accepted.
_Avoid_: Unclaimed user row, CRM buyer/seller lead

**Executive Scorecard**:
The restricted CEO and Principal governance workspace (`/executive`, module `executive`) combining live operational KPIs from Deals, CRM, HR, Network, and Marketing with owner-submitted Finance/Audit actuals, Principal decision items, and immutable quarterly review snapshots.
_Avoid_: Agent-visible P&L, mutable historical board report, public compensation storage

## 1. Domain Vocabulary & Roles

- **Central Workspace (`re-workspace`)**: The core platform gateway and PWA (`workspace.primeamericany.com` / `app.primeamericarealestate.com`). Serves the web frontend, JWT auth, tenant resolution, HR/users, deals pipeline, and delegates to micro-services.
- **Identity Authority**: The service that owns canonical user identity, credentials, and session issuance. During migration the Central Workspace remains the active authority; `prime-america-auth` becomes the authority only after an explicit, reversible cutover.
- **Application Profile**: Business data associated with a canonical user inside an application, such as brokerage role, license information, preferences, or assignments. It references an identity but does not own login credentials.
- **Tenant Membership**: The relationship granting a canonical user a role within a brokerage tenant. A user identity alone never implies access to tenant data.
- **Legacy Workspace Session**: The transitional session issued by the Central Workspace before central-auth cutover. It must not be treated as a second permanent identity authority.
- **Roles**:
  - `admin` (Super Admin): Full access to HR, user management, system settings, all pipeline deals, and tenant config.
  - `broker` (Broker / Manager): Office-level oversight, compliance reviews, deal approvals, agent team tracking.
  - `agent` (Licensed Real Estate Agent): Personal pipeline, CRM leads, listing submissions, open house host tools.
  - `tc` (Transaction Coordinator): Manages documents, checklists, closing milestones, and compliance packets.
  - `compliance` (Compliance Officer): NY Article 12-A audits, fair housing compliance, file retention review.
- **Satellites**:
  - `Inventory / Listing Input` (`inventory.primeamericarealestate.com`): MLS listing data entry, canonical property data, and Listing Document Vault (replacing Google Drive).
  - `Open House Portal` (`openhouse.primeamericarealestate.com`): QR code sign-ins and lead capture for active listings.
  - `Brand & Marketing Hub` (`inside.primeamericarealestate.com`): Marketing collateral, company assets, and social templates.
  - `Corporate Site` (`primeamericarealestate.com`, service `prime-america-real-estate-corp`): Public company site built on Astro; distinct from the consumer site.
  - `Consumer Site` (`primeamericany.com`): Public consumer website for property discovery and connection; currently hosted with Placester. Consumer search remains part of this domain's role when the site is replaced.
- **Consumer Search** (`prime-property-search-staging`): Separate discovery service with dedicated D1 and private R2 storage. Its staging host uses synthetic listings and requires Cloudflare Access; it does not bind to the professional Workspace.
- **Listing Document Vault**: Structured, category-based property document and media repository hosted within Inventory Admin (R2 bucket storage + external streaming links + vendor upload tokens + public media kits). Replaces unstructured Google Drive workflows.

---

## 2. Architectural Decisions (ADRs)

- [`ADR 001: Central Auth`](docs/adr/001-central-better-auth-service.md)
- [`ADR 002: Inventory Document Vault (Replacing Google Drive)`](docs/adr/002-inventory-document-vault-replacing-drive.md)
- [`ADR 003: Inventory Owns Canonical Property Identity`](docs/adr/003-inventory-owns-canonical-property-identity.md)
- [`ADR 004: Cross-App Sources Link to Canonical CRM Contacts`](docs/adr/004-cross-app-sources-link-to-canonical-crm-contacts.md)
- [`ADR 005: Separate Business Statuses and Own Shared Profiles`](docs/adr/005-separate-statuses-and-own-shared-profiles.md)
- [`ADR 006: Person, Evidence, Documents, Events, and Consent`](docs/adr/006-person-evidence-documents-events-and-consent.md)
- [`ADR 007: Commission Ledger and Payment-Based Tax Reporting`](docs/adr/007-commission-ledger-and-tax-reporting.md)
- [`ADR 015: Private Cloudflare Search Staging`](docs/adr/015-private-cloudflare-search-staging.md)
- [`ADR 030: Reusable Marketing Campaigns, Channel Previews, and External Action Protocols`](docs/adr/030-marketing-campaigns-previews-and-action-protocols.md)
- [`ADR 031: Native Workspace Knowledge Base (Replacing Cabinet AI)`](docs/adr/031-workspace-knowledge-base.md)
- [`ADR 032: Scalable HR Hierarchy, Compliance Readiness, and NY DOS Recruiting Pipeline`](docs/adr/032-scalable-hr-teams-and-dos-prospecting.md)
- [`ADR 033: CEO & Principal Executive Scorecard and Quarterly Review Snapshots`](docs/adr/033-executive-scorecard-and-quarterly-reviews.md)

---

## 3. Reference Specifications

- **Role & Privilege Matrix**: See [`ROLE_MATRIX.md`](ROLE_MATRIX.md) for full role hierarchies, screen layouts, and action permissions.
- **Component & Feature Blueprint**: See [`COMPONENT_SPEC.md`](COMPONENT_SPEC.md) for button-by-button actions, RESO listing stages, search bar standards, and CRM ingestion rules.

## Workspace Contacts

[ADR 029](docs/adr/029-workspace-contacts.md) separates brokerage ownership, recorded creator and assigned agent. The tenant owns business records. A directory card can exist before a CRM relationship. Private cards and prospecting records stay outside the CRM pipeline until deliberate action. See the [pilot handoff](docs/contact-pilot-handoff.md).
