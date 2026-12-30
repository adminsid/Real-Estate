CREATE TABLE IF NOT EXISTS hr_agent_workflows (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workflow TEXT NOT NULL CHECK(workflow IN ('onboarding', 'offboarding')),
  revision INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  steps_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT,
  updated_by TEXT,
  PRIMARY KEY (tenant_id, user_id, workflow)
);
