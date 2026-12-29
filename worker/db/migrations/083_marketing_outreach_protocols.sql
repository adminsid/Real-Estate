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

-- Per-user protocol preferences (e.g., preferred free browser LLM slug)
CREATE TABLE IF NOT EXISTS workspace_protocol_preferences (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  preferred_llm_slug TEXT NOT NULL DEFAULT 'llm_chatgpt',
  default_pace_cap INTEGER NOT NULL DEFAULT 100,
  default_cooldown_days INTEGER NOT NULL DEFAULT 7,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, tenant_id)
);

-- Track brokerage seed state per tenant (idempotent seeding without blocking deletions/edits)
CREATE TABLE IF NOT EXISTS workspace_protocol_seed_state (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  seed_version INTEGER NOT NULL DEFAULT 0,
  seeded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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
  subject_label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'ready', 'archived')),
  master_subject TEXT NOT NULL DEFAULT '',
  master_body TEXT NOT NULL DEFAULT '',
  variants_json TEXT NOT NULL DEFAULT '[]',
  primary_link_url TEXT,
  utm_campaign TEXT,
  link_preview_json TEXT,
  media_assets_json TEXT NOT NULL DEFAULT '[]',
  destination_versions_json TEXT NOT NULL DEFAULT '{}',
  compliance_json TEXT NOT NULL DEFAULT '{}',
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
  source_ref TEXT,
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
  exclusion_reason TEXT,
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
