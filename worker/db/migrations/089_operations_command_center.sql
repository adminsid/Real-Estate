-- RE Workspace — Operations Projects Command Center (updates, threaded notes, audit history, health)

CREATE TABLE IF NOT EXISTS operations_project_updates (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  project_id TEXT NOT NULL REFERENCES operations_projects(id) ON DELETE CASCADE,
  author_user_id TEXT,
  author_name TEXT NOT NULL,
  health TEXT NOT NULL DEFAULT 'on_track',
  summary TEXT NOT NULL,
  metrics_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ops_updates_tenant_project_created
  ON operations_project_updates(tenant_id, project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_updates_tenant_created
  ON operations_project_updates(tenant_id, created_at DESC);

ALTER TABLE operations_project_comments ADD COLUMN parent_comment_id TEXT;
ALTER TABLE operations_project_comments ADD COLUMN kind TEXT NOT NULL DEFAULT 'comment';
ALTER TABLE operations_project_comments ADD COLUMN resolved_at TEXT;
ALTER TABLE operations_project_comments ADD COLUMN resolved_by_user_id TEXT;
ALTER TABLE operations_project_comments ADD COLUMN resolution_comment_id TEXT;

CREATE INDEX IF NOT EXISTS idx_ops_comments_task
  ON operations_project_comments(tenant_id, project_id, task_id);

CREATE TABLE IF NOT EXISTS operations_project_audit_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  project_id TEXT NOT NULL REFERENCES operations_projects(id) ON DELETE CASCADE,
  task_id TEXT,
  actor_user_id TEXT,
  actor_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ops_audit_project_created
  ON operations_project_audit_events(tenant_id, project_id, created_at DESC);

ALTER TABLE operations_projects ADD COLUMN health TEXT NOT NULL DEFAULT 'on_track';
ALTER TABLE operations_projects ADD COLUMN last_update_at TEXT;

CREATE INDEX IF NOT EXISTS idx_ops_projects_tenant_health
  ON operations_projects(tenant_id, status, health);
