-- Stable public aliases and revocable invitation capabilities. Never reassign an alias.
CREATE TABLE IF NOT EXISTS listing_public_links (
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('p','s')),
  code TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  agent_id TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL CHECK (audience IN ('public','invite_only')),
  invite_token TEXT NOT NULL DEFAULT '',
  identity_key TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (tenant_id, kind, code),
  UNIQUE (tenant_id, identity_key)
);
CREATE INDEX IF NOT EXISTS idx_listing_public_links_listing ON listing_public_links(tenant_id,listing_id);
