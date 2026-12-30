-- Workspace Bookmarks Library (scales to thousands of URLs per tenant)
-- Supports Brokerage-curated library + Personal synced bookmarks + per-user stars/Dashboard pins

CREATE TABLE IF NOT EXISTS workspace_bookmarks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('brokerage', 'personal')),
  owner_user_id TEXT,
  url TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  domain TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  collection TEXT NOT NULL DEFAULT 'general',
  resource_type TEXT NOT NULL DEFAULT 'portal',
  tags_json TEXT NOT NULL DEFAULT '[]',
  role_visibility TEXT NOT NULL DEFAULT 'all' CHECK(role_visibility IN ('all', 'admin_broker')),
  click_count INTEGER NOT NULL DEFAULT 0,
  last_clicked_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_scope
  ON workspace_bookmarks(tenant_id, scope, owner_user_id, collection);

CREATE INDEX IF NOT EXISTS idx_bookmarks_domain
  ON workspace_bookmarks(tenant_id, domain);

CREATE INDEX IF NOT EXISTS idx_bookmarks_canonical
  ON workspace_bookmarks(tenant_id, scope, owner_user_id, canonical_url);

CREATE INDEX IF NOT EXISTS idx_bookmarks_clicks
  ON workspace_bookmarks(tenant_id, click_count DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS workspace_bookmark_stars (
  user_id TEXT NOT NULL,
  bookmark_id TEXT NOT NULL REFERENCES workspace_bookmarks(id) ON DELETE CASCADE,
  pinned_to_dashboard INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, bookmark_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmark_stars_user
  ON workspace_bookmark_stars(user_id, pinned_to_dashboard);

CREATE TABLE IF NOT EXISTS workspace_bookmark_seed_state (
  tenant_id TEXT PRIMARY KEY,
  seed_version INTEGER NOT NULL DEFAULT 0,
  seeded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
