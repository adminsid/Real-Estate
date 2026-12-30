-- Workspace Knowledge Base (Company Brain)
-- Native multi-tenant Knowledge Base with strict Tier 1/2/3 access control,
-- immutable revision history, unanswered questions log, Tier 3 access audit trail,
-- and automated freshness sweeps. Private KB content is synced per-tenant (never seeded in public code).

CREATE TABLE IF NOT EXISTS kb_documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  source_path TEXT NOT NULL,
  space TEXT NOT NULL DEFAULT 'knowledge',
  title TEXT NOT NULL,
  content_md TEXT NOT NULL DEFAULT '',
  summary_md TEXT,
  owner_name TEXT NOT NULL DEFAULT 'Unassigned',
  owner_user_id TEXT,
  access_tier INTEGER NOT NULL DEFAULT 3 CHECK(access_tier IN (1, 2, 3)),
  audience_roles_json TEXT NOT NULL DEFAULT '["admin","broker"]',
  tags_json TEXT NOT NULL DEFAULT '[]',
  related_slugs_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'live', 'archived')),
  archive_reason TEXT,
  review_by TEXT,
  last_verified_at TEXT,
  source_modified_at TEXT,
  content_hash TEXT,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  views_30d INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_kb_docs_tenant_tier_status
  ON kb_documents(tenant_id, access_tier, status, space);

CREATE INDEX IF NOT EXISTS idx_kb_docs_tenant_space
  ON kb_documents(tenant_id, space, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_kb_docs_tenant_review
  ON kb_documents(tenant_id, status, review_by);

CREATE TABLE IF NOT EXISTS kb_revisions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  document_id TEXT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL,
  summary_md TEXT,
  frontmatter_json TEXT NOT NULL DEFAULT '{}',
  change_note TEXT NOT NULL DEFAULT '',
  editor_user_id TEXT,
  editor_name TEXT NOT NULL DEFAULT 'System',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_kb_revisions_doc
  ON kb_revisions(tenant_id, document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS kb_questions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  question TEXT NOT NULL,
  space TEXT NOT NULL DEFAULT 'general',
  category TEXT NOT NULL DEFAULT 'Other',
  ask_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'answered', 'gap', 'archived')),
  answered_doc_slug TEXT,
  answer_note TEXT,
  asked_by_user_id TEXT,
  asked_by_role TEXT,
  resolved_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_kb_questions_tenant_status
  ON kb_questions(tenant_id, status, ask_count DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS kb_access_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  document_id TEXT,
  slug TEXT NOT NULL,
  access_tier INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL DEFAULT '',
  user_role TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('view', 'download', 'create', 'edit', 'archive', 'restore', 'verify', 'export', 'sync')),
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_kb_access_logs_tenant
  ON kb_access_logs(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_kb_access_logs_tier
  ON kb_access_logs(tenant_id, access_tier, created_at DESC);

CREATE TABLE IF NOT EXISTS kb_freshness_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  total_docs INTEGER NOT NULL DEFAULT 0,
  live_docs INTEGER NOT NULL DEFAULT 0,
  draft_docs INTEGER NOT NULL DEFAULT 0,
  stale_docs INTEGER NOT NULL DEFAULT 0,
  overdue_docs INTEGER NOT NULL DEFAULT 0,
  open_questions INTEGER NOT NULL DEFAULT 0,
  broken_links INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  triggered_by TEXT NOT NULL DEFAULT 'cron',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_kb_freshness_runs_tenant
  ON kb_freshness_runs(tenant_id, created_at DESC);
