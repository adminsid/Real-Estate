-- Apply after 083_marketing_outreach_protocols.sql.
-- Opt-in public shareable media cards (/m/:token) so SMS, WhatsApp, and Email links
-- display rich Open Graph thumbnails and full image/video playback without login walls,
-- with immediate revocation when disabled or when the parent campaign is archived.

CREATE TABLE IF NOT EXISTS campaign_public_media (
  token TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  campaign_id TEXT NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  media_kind TEXT NOT NULL CHECK(media_kind IN ('image', 'video', 'pdf', 'other')),
  mime_type TEXT NOT NULL,
  byte_size INTEGER,
  width INTEGER,
  height INTEGER,
  agent_name TEXT NOT NULL DEFAULT '',
  agent_phone TEXT NOT NULL DEFAULT '',
  brokerage_name TEXT NOT NULL DEFAULT 'Prime America Real Estate',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_public_media_asset
  ON campaign_public_media(tenant_id, campaign_id, asset_id);

CREATE INDEX IF NOT EXISTS idx_campaign_public_media_active
  ON campaign_public_media(token, is_active);
