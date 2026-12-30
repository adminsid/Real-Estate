# Marketing Campaigns, Channel Previews, and External Action Protocols — Phase 1 Plan

**Prime America Real Estate · December 28, 2026 · Draft for review**

**Status:** Planning document accompanying [ADR 030](adr/030-marketing-campaigns-previews-and-action-protocols.md). No database migration, Worker route, or UI change is applied by this plan until approved.

---

## 1. Objectives & Constraints

1. **Replace 6 hours of phone copy-paste immediately** with a resumable, tracked **Rapid-Send Runner** inside Workspace ($0/mo infrastructure, zero VPS/Docker, zero SaaS seat fees).
2. **Make the core reusable for all real-estate promotion, marketing, and advertising**:
   - Agent 1-to-1 outreach (500–1,000/day co-broke, sphere, open-house follow-up, buyer/seller updates).
   - Listing lifecycle marketing (Just Listed, Price Improvement, Open House, Back on Market, Just Sold).
   - Brokerage & brand promotion (market reports, neighborhood farming, recruiting, vendor/network introductions).
   - Social & paid-ad preparation (Instagram, Facebook, LinkedIn, Reels/Shorts, Meta/Google Ads Manager handoffs, Direct Mail QR cards).
3. **Zero Workers AI spend**: agents use their own free browser LLMs (ChatGPT, Claude, Gemini, Perplexity, etc.) through declarative **External Action Protocols** that never leak private client PII.
4. **First-class Channel Previews & Media Preflight**: preview link cards, thumbnails, video support, file sizes, SMS segment splits, and compliance disclosures *before* sending or publishing.
5. **Strict alignment with existing ADRs**:
   - Canonical `Person` + independent per-channel consent ([ADR 004](adr/004-cross-app-sources-link-to-canonical-crm-contacts.md), [ADR 006](adr/006-person-evidence-documents-events-and-consent.md)).
   - `Content Original` → `Destination Version` → published snapshot + R2 bounded derivatives ([ADR 017](adr/017-owned-property-tour-publication.md), [ADR 023](adr/023-inventory-collaboration-and-content-versions.md), [ADR 025](adr/025-inventory-owned-media-and-connected-property-websites.md)).
   - Brokerage ownership, `private` book isolation, no copied contact books, and honest `launched_at` vs. confirmed `sent_at` evidence ([ADR 029](adr/029-workspace-contacts.md)).

---

## 2. Proposed `CONTEXT.md` Glossary Additions (Apply on Approval)

> Keep `CONTEXT.md` pure domain vocabulary—no implementation details.

- **Campaign Pack**: A reusable marketing brief combining an optional Workspace subject (Listing, Open House, Tour, Brand Asset, or topic), master copy variants, master media references, a verified link preview, and channel-specific destination versions.
  _Avoid_: Email blast, SMS template, copied listing
- **Action Protocol**: A declarative, host-restricted handoff definition connecting Workspace context to an external communication channel or third-party tool (such as Canva, an agent's browser LLM, WhatsApp, or Ads Manager).
  _Avoid_: Hardcoded bookmark, server-side OAuth integration, AI backend
- **Channel Binding**: The standardized execution interface for a communication channel (`sms`, `whatsapp`, `email`, `call`, `social`, `mail`, `connect_feed`) supporting device handoff today and authorized server transports later without altering Campaign Packs or consent rules.
  _Avoid_: Carrier vendor, single-channel link helper
- **Outreach Run**: A resumable, tenant-scoped execution of one Campaign Pack against a frozen selection of eligible contacts on a single Channel Binding, recording launches, operator-confirmed sends, skips, opt-outs, and cooldowns without duplicating contact records.
  _Avoid_: Imported mailing list, automated blast receipt, delivery confirmation
- **Link Preview Snapshot**: A verified point-in-time capture of a shared URL's Open Graph title, description, thumbnail metadata, and publication eligibility used to validate how the link will render across channels.
  _Avoid_: Raw URL string, permanent media cache

---

## 3. External Action Protocol Specification (WAP v1)

Protocols reuse the `brokerage` vs. `personal` scoping model established in [082_workspace_bookmarks.sql](../worker/db/migrations/082_workspace_bookmarks.sql).

### 3.1 Handoff Modes

| Mode | Behavior | Typical External Services |
| :--- | :--- | :--- |
| `uri_template` | Substitutes validated variables into a safe URL template (RFC 6570-style encoding) and opens the target app/tab. | SMS (`sms:`), WhatsApp (`https://wa.me/`), Email (`mailto:`), ChatGPT (`https://chatgpt.com/?q=`), Claude (`https://claude.ai/new?q=`), Google Maps |
| `clipboard_open` | Renders structured copy or prompt to the clipboard, shows a non-blocking confirmation toast (*"Copied — paste into Canva"*), then opens the target URL. | Canva (`canvaLink` templates), Gemini, Meta Ads Manager, Google Ads, TransactionDesk, Instagram/LinkedIn desktop |
| `native_share` | Invokes `navigator.share({ title, text, url, files })` (when supported) or an optional Prime America Apple Shortcut (`shortcuts://run-shortcut`) to pass **image/flyer + caption** together into iMessage/WhatsApp/Mail. | Mobile iMessage/WhatsApp flyer+text drops, R2 branded cards |
| `server_binding` | Reserved for authorized server transports (Phase 3: Amazon SES, Telnyx A2P 10DLC, official Meta WhatsApp Cloud API, Connect Feed). Secrets never reach the browser. | Unattended bulk email, registered 10DLC SMS, Connect client updates |

### 3.2 Protocol Payload JSON Schema (`protocol_spec_json`)

```json
{
  "version": 1,
  "mode": "uri_template | clipboard_open | native_share | server_binding",
  "category": "channel | ai_assist | creative | advertising | transaction | research",
  "channelKey": "sms | whatsapp | email | call | social | ads | mail | null",
  "requiresContext": ["listing"],
  "piiPolicy": "forbid_client_pii | recipient_only",
  "urlTemplate": "https://chatgpt.com/?q={{prompt|urlencode}}",
  "clipboardTemplate": null,
  "promptTemplate": "Write 3 concise, friendly real-estate SMS variations from {{agent.name}} at {{tenant.name}} about {{listing.address}} ({{listing.price}}). Address the reader using the literal token {{first_name}}.",
  "allowedSchemes": ["https"],
  "allowedHosts": ["chatgpt.com", "chat.openai.com"],
  "iosSmsSeparator": "&",
  "androidSmsSeparator": "?"
}
```

### 3.3 Built-In Brokerage Seed Protocols

| Slug | Category | Mode | Target / Behavior | PII Policy |
| :--- | :--- | :--- | :--- | :--- |
| `channel_sms` | `channel` | `uri_template` | `sms:{{person.phone_e164}}{{sep}}body={{message\|urlencode}}` (OS-aware `?` vs `&` body separator; upgrades [contact-links.ts](../src/domain/contact-links.ts)) | `recipient_only` |
| `channel_whatsapp` | `channel` | `uri_template` | `https://wa.me/{{person.phone_digits}}?text={{message\|urlencode}}` (strict digits-only E.164, no `+`/spaces) | `recipient_only` |
| `channel_email` | `channel` | `uri_template` | `mailto:{{person.email}}?subject={{subject\|urlencode}}&body={{message\|urlencode}}` (single recipient enforced) | `recipient_only` |
| `channel_native_share` | `channel` | `native_share` | Passes rendered text + URL + optional R2 media file blob to iOS/Android Share Sheet (falls back to `clipboard_open`) | `recipient_only` |
| `llm_chatgpt` | `ai_assist` | `uri_template` | `https://chatgpt.com/?q={{prompt\|urlencode}}` (supports optional user Custom GPT URL) | `forbid_client_pii` |
| `llm_claude` | `ai_assist` | `uri_template` | `https://claude.ai/new?q={{prompt\|urlencode}}` | `forbid_client_pii` |
| `llm_gemini` | `ai_assist` | `clipboard_open` | Copies prompt + opens `https://gemini.google.com/app` | `forbid_client_pii` |
| `creative_canva` | `creative` | `clipboard_open` | Copies bound listing/open-house facts + opens `{{asset.canvaLink}}` (or `https://www.canva.com/`) | `forbid_client_pii` |
| `ads_meta_manager` | `advertising` | `clipboard_open` | Copies ad primary text + headline + UTM link + opens Meta Ads Manager | `forbid_client_pii` |
| `ads_google_manager` | `advertising` | `clipboard_open` | Copies ad headlines/descriptions + UTM link + opens Google Ads | `forbid_client_pii` |

### 3.4 Mandatory Security & PII Rules

1. **Zero Client PII in `ai_assist` / `creative` / `advertising` Protocols:** The protocol renderer physically strips `person.name`, `person.phone`, `person.email`, `person.address`, and `person.notes` whenever `piiPolicy === 'forbid_client_pii'`, replacing recipient references with literal merge tokens (`{{first_name}}`).
2. **Strict Scheme & Host Allowlist:** Reject `javascript:`, `data:`, `file:`, credentials in URLs, control characters, and hosts outside `allowedHosts` (except `sms:`, `tel:`, `mailto:` on explicit `channel` protocols).
3. **Single-Recipient Isolation:** Channel handoff URLs resolve exactly one recipient from the authorized run item; never concatenate comma-separated phone numbers or CC/BCC lists.

---

## 4. Multi-Channel Preview & Media Preflight Engine

### 4.1 Server-Side Link Inspector (`POST /api/outreach/preview-link`)

Runs inside the Gateway Worker with strict SSRF protection:
- Allows only `https://` (rejects private IPv4/IPv6 ranges, `localhost`, `.internal`, link-local, non-standard ports, redirect loops > 3 hops).
- Fetches at most **256 KB** of HTML with a **5 s** timeout, parses `<title>`, `og:title`, `og:description`, `og:image`, `og:image:width`, `og:image:height`, `og:video`, `twitter:card`, `canonical`.
- Performs a `HEAD` check (or bounded range check) on `og:image` to capture exact **Content-Type**, **byte size**, and (when declared or inspectable) **pixel dimensions**.
- **Prime America Internal Authority Check:** If the URL points to `forsale.tours`, `forrent.tours`, `openhouse.primeamericarealestate.com`, `primeamericany.com`, or `connect.primeamericany.com`, verifies publication status and confirms whether an active public snapshot exists (flags drafts, private/invite-only pages, or expired listing authority per [ADR 025](adr/025-inventory-owned-media-and-connected-property-websites.md)).
- Caches verified results in `link_preview_cache` for 15 minutes (with a manual **Refresh preview** button).

### 4.2 Channel Preflight Validation Rules (Deterministic Client + Server Linter)

| Channel | Link Card (`og:image`) | Text / Formatting | Image Attachments | Video Support | Special Warnings |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **iMessage** | Warn if `< 900 px` wide or `> 1 MB`; warn if URL is not at start or end of message | Unlimited practical length; preserves emojis/line breaks | JPEG/PNG/HEIC/WebP; warn `> 10 MB` | MP4/MOV; warn `> 25 MB` (suggest `forsale.tours` link) | Shows Apple `LPLinkMetadata` card mockup |
| **SMS / MMS** | Carrier SMS shows raw text unless RCS/iOS | **Live segment meter:** GSM-7 = 160 chars (153 concatenated); **UCS-2 (emoji / curly quotes) = 70 chars (67 concatenated)** with 1-click **"Clean smart quotes"** helper | **Warn > 600 KB**, **Error > 1 MB** (AT&T/Verizon MMS cutoff); optimal ≤ 800×800 JPEG | **Error > 1 MB** for carrier MMS → 1-click switch to **hosted tour/video link** | Flags Unicode/emoji segment explosion before send |
| **WhatsApp** | **Error if > 600 KB** or `< 300 px` or SVG/GIF (WhatsApp silently drops thumbnail); ideal **1200×630 JPEG < 300 KB** | Renders `*bold*`, `_italic_`, `~strike~`, URL preview toggle | Inline ≤ 5 MB (16 MB app) | Inline **MP4 (H.264/AAC) ≤ 16 MB**; if `16 MB – 100 MB`, advises **Send as Document** (uncompressed) or hosted link | Warns if targeting U.S. `+1` list about Meta official marketing template pause (for future Phase 3 API) |
| **Email** | Optional HTML preview card; uses subject + preheader | **Subject ≤ 50 chars**, **Preheader ≤ 90 chars** mobile cutoff preview; **Gmail clip warning > 102 KB HTML** | Inline images aim `< 50 KB` each; total attachments warn **> 10 MB** | **No raw `<video>` tag** → auto-generates **poster image + Play button** linked to hosted tour/YouTube/Vimeo | Checks `Reply-To` / brokerage signature / unsubscribe line |
| **Social & Ads** *(IG / FB / LinkedIn / Shorts)* | Card preview for FB/LinkedIn; link-in-bio/CTA note for IG | Shows exact **"See more…"** truncation fold line per platform | Aspect ratio check (`1:1`, `4:5`, `9:16`, `16:9`) | Codec (`H.264 MP4` + `AAC`) & placement duration check | **NY Advertising Checklist** (brokerage name, Fair Housing, licensed title reminder) |
| **Print / Mail** | QR code scan-target verification (must be public HTTPS) | Address completeness & dedupe check | High-res warning (`< 1500 px` for print) | Auto-generates QR code to `forsale.tours` video tour | Skips `mail`-restricted cards |

### 4.3 Master Asset → Channel Adaptation

An agent attaches **one master asset** (an Inventory R2 listing photo/video, a Brand Hub asset, a Canva export uploaded to `ASSETS_BUCKET`, or a hosted URL):
- For **Prime America R2 assets**, Workspace exposes bounded derivatives (e.g., `og_card` 1200×630 JPEG `< 300 KB`, `mms_safe` ≤ 800px `< 500 KB`, `email_poster` thumbnail with play overlay, and `original` download).
- For **external uploads** that exceed a channel ceiling (e.g., a 45 MB phone walkthrough video attached to an SMS or Email campaign), the preflight linter offers a **1-click remediation**: host in the Listing/Campaign R2 media kit or `forsale.tours` link and insert the verified preview card automatically.

---

## 5. Phase 1 D1 Schema (`worker/db/migrations/083_marketing_outreach_protocols.sql`)

Additive migration referencing existing `tenants(id)`, `users(id)`, `contacts(id)`, and `directory_cards(id)`. No existing tables are altered except optionally allowing `'whatsapp'` inside the existing JSON array `directory_cards.blocked` / `contacts.directory_blocked` (no schema change required because `blocked` is already a JSON array column).

```sql
-- Apply after 082_workspace_bookmarks.sql.
-- Additive schema for ADR 030: Action Protocols, Campaign Packs, Outreach Runs, and Link Preview Cache.
-- Never copy contact PII into run tables; store opaque IDs + revisions and recheck live CRM state.

-- 1. Declarative External Action Protocols (Canva, agent's browser LLM, Ads Manager, Channels)
CREATE TABLE IF NOT EXISTS workspace_action_protocols (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  scope TEXT NOT NULL CHECK(scope IN ('brokerage', 'personal')),
  owner_user_id TEXT REFERENCES users(id),
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK(category IN ('channel', 'ai_assist', 'creative', 'advertising', 'transaction', 'research')),
  mode TEXT NOT NULL CHECK(mode IN ('uri_template', 'clipboard_open', 'native_share', 'server_binding')),
  channel_key TEXT CHECK(channel_key IS NULL OR channel_key IN ('call', 'sms', 'whatsapp', 'email', 'social', 'ads', 'mail', 'connect_feed')),
  pii_policy TEXT NOT NULL DEFAULT 'forbid_client_pii' CHECK(pii_policy IN ('forbid_client_pii', 'recipient_only')),
  protocol_spec_json TEXT NOT NULL,
  role_visibility TEXT NOT NULL DEFAULT 'all' CHECK(role_visibility IN ('all', 'admin_broker')),
  is_default INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(scope != 'personal' OR owner_user_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_protocols_brokerage_slug
  ON workspace_action_protocols(tenant_id, slug) WHERE scope = 'brokerage';
CREATE UNIQUE INDEX IF NOT EXISTS idx_protocols_personal_slug
  ON workspace_action_protocols(tenant_id, owner_user_id, slug) WHERE scope = 'personal';
CREATE INDEX IF NOT EXISTS idx_protocols_lookup
  ON workspace_action_protocols(tenant_id, scope, category, is_active);

-- 2. Reusable Campaign Packs (Content Original + Destination Versions + Verified Previews)
CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  visibility TEXT NOT NULL DEFAULT 'personal' CHECK(visibility IN ('personal', 'brokerage')),
  title TEXT NOT NULL,
  campaign_type TEXT NOT NULL DEFAULT 'outreach'
    CHECK(campaign_type IN ('outreach', 'listing_promo', 'open_house', 'market_report', 'social', 'paid_ad', 'direct_mail', 'recruiting', 'other')),
  subject_type TEXT NOT NULL DEFAULT 'standalone'
    CHECK(subject_type IN ('standalone', 'listing', 'open_house', 'tour', 'brand_asset', 'deal')),
  subject_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'ready', 'archived')),
  -- Content Original
  master_subject TEXT NOT NULL DEFAULT '',
  master_body TEXT NOT NULL DEFAULT '',
  variants_json TEXT NOT NULL DEFAULT '[]',           -- JSON array of alternative body strings (e.g. pasted from agent's LLM)
  primary_link_url TEXT,
  utm_campaign TEXT,
  link_preview_json TEXT,                              -- Verified Link Preview Snapshot (og:title, og:image, bytes, dims, authority)
  media_assets_json TEXT NOT NULL DEFAULT '[]',        -- References to R2 keys / Inventory asset IDs / Brand Hub assets / Canva links
  -- Destination Versions (per-channel overrides & preflight results)
  destination_versions_json TEXT NOT NULL DEFAULT '{}',
  compliance_json TEXT NOT NULL DEFAULT '{}',          -- NY DOS / Fair Housing / brokerage disclosure checklist state
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_campaigns_tenant_owner
  ON marketing_campaigns(tenant_id, owner_user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_campaigns_subject
  ON marketing_campaigns(tenant_id, subject_type, subject_id) WHERE subject_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_campaigns_brokerage
  ON marketing_campaigns(tenant_id, visibility, status, updated_at DESC);

-- 3. Resumable Outreach Runs (Bound to one Campaign Pack + one Channel Binding + frozen audience)
CREATE TABLE IF NOT EXISTS outreach_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  campaign_id TEXT NOT NULL REFERENCES marketing_campaigns(id) ON DELETE RESTRICT,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  source_book TEXT NOT NULL CHECK(source_book IN ('business', 'prospect', 'private', 'crm_list')),
  source_ref TEXT,                                     -- Selection token, mailing list ID, or open house ID
  channel TEXT NOT NULL CHECK(channel IN ('sms', 'whatsapp', 'email', 'call', 'mail')),
  execution_mode TEXT NOT NULL DEFAULT 'handoff' CHECK(execution_mode IN ('handoff', 'transport')),
  cooldown_days INTEGER NOT NULL DEFAULT 7,
  daily_pace_cap INTEGER NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'completed', 'cancelled')),
  total_count INTEGER NOT NULL DEFAULT 0,
  eligible_count INTEGER NOT NULL DEFAULT 0,
  excluded_count INTEGER NOT NULL DEFAULT 0,
  launched_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  opted_out_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_runs_owner_status
  ON outreach_runs(tenant_id, owner_user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_runs_tenant_book
  ON outreach_runs(tenant_id, source_book, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_runs_campaign
  ON outreach_runs(tenant_id, campaign_id);

-- 4. Per-Recipient Run Items (Opaque references only — zero copied phone/email/name PII)
CREATE TABLE IF NOT EXISTS outreach_run_items (
  run_id TEXT NOT NULL REFERENCES outreach_runs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  card_id TEXT REFERENCES directory_cards(id) ON DELETE SET NULL,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  expected_revision INTEGER,
  variant_index INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK(state IN ('queued', 'launched', 'sent', 'skipped', 'opted_out', 'excluded')),
  exclusion_reason TEXT,                               -- missing_destination | restricted | cooldown | archived | deleted | scope_changed
  skip_reason TEXT,
  launched_at TEXT,
  confirmed_at TEXT,
  follow_up_date TEXT,
  crm_activity_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (run_id, position),
  CHECK(card_id IS NOT NULL OR contact_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_run_items_queue
  ON outreach_run_items(run_id, state, position);
CREATE INDEX IF NOT EXISTS idx_run_items_cooldown_contact
  ON outreach_run_items(tenant_id, contact_id, confirmed_at DESC) WHERE contact_id IS NOT NULL AND state = 'sent';
CREATE INDEX IF NOT EXISTS idx_run_items_cooldown_card
  ON outreach_run_items(tenant_id, card_id, confirmed_at DESC) WHERE card_id IS NOT NULL AND state = 'sent';

-- 5. Short-TTL Server-Side Link Preview Cache
CREATE TABLE IF NOT EXISTS link_preview_cache (
  url_hash TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  canonical_url TEXT NOT NULL,
  preview_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_link_preview_expiry ON link_preview_cache(expires_at);
```

---

## 6. Gateway & CRM API Contracts (Phase 1)

All endpoints require an active, direct (non-impersonating for `private` book) Workspace session verified at the gateway; `re-crm` continues to enforce tenant, role, active assignment, and assistant delegation checks.

### 6.1 Action Protocols
- `GET /api/protocols` — Returns active brokerage protocols (seeded on first read per tenant) + the signed-in user's personal protocols and preferred LLM slug.
- `POST /api/protocols` / `PATCH /api/protocols/:id` / `DELETE /api/protocols/:id` — Brokerage scope requires `admin` or `broker`; personal scope belongs to the signed-in user. Validates allowed schemes, hosts, and `piiPolicy`.

### 6.2 Campaign Packs & Link Preview
- `POST /api/outreach/preview-link` — SSRF-safe link & `og:image` preflight inspection; checks Prime America internal publication authority when matching brokerage domains.
- `GET /api/campaigns` / `POST /api/campaigns` / `GET /api/campaigns/:id` / `PATCH /api/campaigns/:id` — Create, clone, or edit Campaign Packs (supports binding `listing`, `open_house`, `tour`, `brand_asset`, or `standalone`).
- `POST /api/campaigns/:id/media` — Attaches an existing Inventory/Brand Hub asset reference or uploads a campaign flyer/video to tenant-scoped R2 (`ASSETS_BUCKET`) and returns exact MIME, byte size, dimensions, and channel-fit warnings.

### 6.3 Resumable Outreach Runs
- `POST /api/outreach/runs` — Accepts `{ campaignId, channel, sourceBook, selectionToken | cardIds | mailingListId, cooldownDays, dailyPaceCap }`:
  - Resolves candidate IDs via `env.CRM` using the actor's live scope.
  - Marks ineligible records as `excluded` with exact reason (`restricted`, `missing_destination`, `cooldown`, `archived`, `deleted`) rather than silently dropping them, so the agent sees *"500 selected → 462 ready, 21 on 7-day cooldown, 12 opted out, 5 missing phone"*.
  - Assigns variant indices round-robin across the Campaign Pack's `variants_json` so consecutive recipients receive varied phrasing.
- `GET /api/outreach/runs` — Lists active/paused/completed runs (management sees brokerage/prospect runs across the tenant; agents see their own; **`private` book runs are never visible to any other user, including brokers/admins**).
- `GET /api/outreach/runs/:id/next` — Fetches the next `queued` (or unconfirmed `launched`) item, **rechecking live `re-crm` state** (current assignment, phone/email, restrictions, archived/deleted, revision) and returning the freshly rendered personalized message + verified channel handoff link. If the contact became restricted or reassigned mid-run, transitions the item to `excluded` automatically and advances.
- `POST /api/outreach/runs/:id/items/:position/launch` — Records `launched_at` atomically (honest intent log; never counts as sent).
- `POST /api/outreach/runs/:id/items/:position/complete` — Operator submits `{ outcome: 'sent' | 'skipped' | 'opted_out', note?, followUpDate?, nextAction? }`:
  - `sent`: records `confirmed_at`, writes a `directory_events` entry and (for CRM-linked cards) a `contact_activities` entry, optionally updates `follow_up` / `next_action`.
  - `opted_out`: immediately appends the channel (`sms`, `whatsapp`, `email`, `call`, `mail`) to `directory_cards.blocked` (which triggers `contacts.directory_blocked` sync), logs the withdrawal event, and excludes the contact from all future runs on that channel.
- `POST /api/outreach/runs/:id/status` — Pause, resume, or cancel a run.

---

## 7. Phase 1 UI / Screen Blueprint

### Screen A: Campaign Studio & Multi-Channel Previewer (`/marketing/campaigns` & `/marketing/campaigns/:id`)

Two-column responsive workspace (stacked tabs on mobile):
- **Left Column — Compose & Bind:**
  1. **Subject Picker (optional):** Bind a canonical Listing, Open House, `forsale.tours` page, Brand Hub script/asset, or choose Standalone Topic.
  2. **Master Copy + Variants:** Primary message editor with merge-token chips (`{{first_name}}`, `{{listing.address}}`, `{{listing.price}}`, `{{listing.link}}`, `{{agent.name}}`) + **Add Variation** slots.
  3. **External Action Protocol Bar:**
     - **Draft / Polish in My LLM** (defaults to agent's chosen free browser LLM — ChatGPT / Claude / Gemini — copies/opens PII-safe prompt).
     - **Design in Canva** (`clipboard_open` with listing facts + Brand Hub `canvaLink`).
     - **More Protocols** (Meta Ads, Google Ads, custom brokerage/personal protocols).
  4. **Link & Media Tray:** Paste or pick URL (auto-triggers live OG inspection + optional UTM tagger) and attach image/video/PDF (shows exact bytes, resolution, and 1-click *"Convert heavy video to hosted link card"*).
  5. **Channel Overrides:** Optional per-channel tweaks for `SMS/iMessage`, `WhatsApp`, `Email`, `Social`, `Ads`, `Print` (inherits master by default, matching `Destination Version`).
- **Right Column — Live Channel Preview & Preflight Checklist:**
  - Switchable tabs: **iMessage** · **SMS / MMS** · **WhatsApp** · **Email** · **Social / Ads** · **Print QR**.
  - Renders realistic mobile/desktop mockups with a live sample contact (`Alex Sample`) showing the **exact link card image & title**, formatted text, and attached media.
  - **Preflight Status Strip (Green / Amber / Red):** Displays SMS segment count (GSM-7 vs. Unicode), `og:image` size vs. WhatsApp 600 KB / iMessage 900 px rules, MMS/email attachment limits, publication status, and NY advertising disclosure reminders.

### Screen B: Rapid-Send Runner (`/marketing/runs/:id` — launched from `/contacts` Bulk Toolbar or CRM Mailing Lists)

Entry point: New **"Start Outreach"** action in [BulkActions.tsx](../src/components/directory/BulkActions.tsx) (works on page selection or frozen **Select all matches** up to 1,000+ contacts) and on [CRMMailingLists.tsx](../src/pages/marketing/CRMMailingLists.tsx).
- **Pre-Run Summary Modal:** Pick Campaign Pack + Channel (`SMS`, `WhatsApp`, `Email`) + Cooldown (`7 days` default) + Batch Pace (`50` / `100` warning threshold). Shows live eligibility breakdown (`Ready`, `Cooldown`, `Restricted`, `Missing destination`) before starting.
- **Full-Focus Runner Card (Thumb-friendly on iPhone + Keyboard shortcuts on Desktop):**
  - Top bar: Run progress (`142 / 462`), today's send counter (with amber pacing alert past `daily_pace_cap`), **Pause** button, and compact **Preview Card** toggle.
  - Center card: Contact name, book/stage badge, assigned copy variant (editable for this one person before launch), rendered link preview chip, and media share button.
  - Bottom action bar:
    1. **Open in SMS / WhatsApp / Email (`Space`)** — Fires the verified Channel Binding URL (or `navigator.share` when attaching an image/flyer) and records `launched_at`.
    2. **Confirm Sent & Next (`Enter`)** — Enabled once launched (or explicitly clicked); logs CRM activity and advances immediately.
    3. **Skip (`S`)** — Moves on without logging contact.
    4. **Opt Out (`O`)** — One-tap channel block (with inline undo confirmation) that immediately writes to `re-crm` restrictions.
    5. **Set Follow-Up (`F`)** — Optional quick date (+2d / +7d / custom) pushed to `Today`.

### Screen C: Action Protocols Settings (`/settings` tab + Quick Picker)

- **My Preferences (all users):** Choose default free browser LLM (ChatGPT, Claude, Gemini, Perplexity, or Custom URL) and manage personal protocols.
- **Brokerage Protocols (admin / broker):** Manage tenant-wide Canva templates, Ads Manager handoffs, prompt templates, and allowed external domains.

---

## 8. Phased Rollout, Acceptance Tests & Release Safety

### Phases
- **Phase 1 (Core MVP — Zero New Infrastructure):**
  - Migration `083_marketing_outreach_protocols.sql`.
  - Channel Binding upgrade to [contact-links.ts](../src/domain/contact-links.ts) (`sms:` body handling, `wa.me`, `mailto:` subject/body, `navigator.share` fallback).
  - Server-side Link Preview Inspector (`POST /api/outreach/preview-link`) + deterministic channel preflight engine.
  - Campaign Studio + Multi-Channel Previewer + External Action Protocols (Canva + agent's browser LLM).
  - Resumable Rapid-Send Runner wired into `/contacts` Bulk Actions and CRM Mailing Lists.
- **Phase 2 (Brand Hub & Cross-App Packaging):**
  - One-click import of Brand Hub `Script`, `Asset.canvaLink`, and `BrandingCanvas` flyers into Campaign Packs.
  - Push Social Campaign Packs straight into Brand Hub's `SocialSubmission` approval queue and Connect client feed.
  - Optional signed Prime America **Apple Shortcut** companion for ultra-fast iPhone image+caption handoff.
- **Phase 3 (Optional Wholesale Server Transports):**
  - Plug **Amazon SES** (dedicated marketing subdomain) and **Telnyx A2P 10DLC** (aligning with [crm-calling-plan.md](crm-calling-plan.md)) into `server_binding` / `execution_mode = 'transport'` behind the exact same Campaign Packs, preflight checks, and closed-loop `STOP`/unsubscribe webhooks.

### Mandatory Acceptance & Security Tests Before Phase 1 Release

1. **Privacy & PII Isolation:**
   - Verify `forbid_client_pii` protocols (ChatGPT, Claude, Gemini, Canva, Ads Manager) can never interpolate `person.name`, `person.phone`, `person.email`, or `person.notes` into URLs or clipboard payloads.
   - Verify `private` book runs return `403/404` to every other user—including `admin`, `broker`, and delegated assistants—and reject impersonating sessions.
   - Verify an agent cannot start or advance a run against contacts outside their live assignment scope; revoking access or reassigning a contact mid-run excludes the next item automatically.
2. **Consent, Cooldown & Honest Evidence:**
   - Verify restricted channels (`sms`, `whatsapp`, `email`, `mail`), archived cards, and trashed cards are excluded both at run creation and immediately before `GET /next`.
   - Verify clicking **Opt Out (`O`)** writes immediately to `directory_cards.blocked` and syncs `contacts.directory_blocked`.
   - Verify `launch` records `launched_at` only and never increments `sent_count` or writes a completed CRM outreach activity until `complete(sent)` is explicitly confirmed.
   - Verify double clicks or browser refreshes never duplicate CRM activities (`crm_activity_id` idempotency check).
3. **Preview & Preflight Accuracy:**
   - SSRF suite blocks `http://`, `127.0.0.1`, `169.254.169.254`, `10.x`, `::1`, and redirect chains to private hosts.
   - Internal `forsale.tours` / unpublished listing URLs flag authority errors cleanly.
   - GSM-7 vs. UCS-2 segment counter accurately distinguishes 160-char plain SMS from 70-char emoji/smart-quote SMS.
   - WhatsApp preflight flags `og:image > 600 KB`, `< 300 px`, SVG/GIF, and MP4 `> 16 MB`.
   - Email preflight flags HTML `> 102 KB` and raw `<video>` tags.
4. **Release Gates (per [AGENTS.md](../AGENTS.md)):**
   - Full unmodified `npm test`, root + `workers/crm` `typecheck`, `npm run build`, dry-run Wrangler packages, staged D1 migration rehearsal on synthetic fixtures only, and additive rollback (disable feature flag/routes without dropping audit history).
