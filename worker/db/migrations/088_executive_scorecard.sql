-- ADR 033: CEO & Principal Executive Scorecard, Client Complaint SLA Log,
-- Quarterly NY Article 12-A Compliance Audit, Principal Decisions, and Frozen Snapshots.

CREATE TABLE IF NOT EXISTS executive_kpi_entries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  quarter_key TEXT NOT NULL,           -- e.g. '2026-Q4'
  kpi_key TEXT NOT NULL,               -- e.g. 'revenue_growth', 'net_profit_margin'
  actual_value REAL,
  target_value REAL,
  status_override TEXT CHECK(status_override IS NULL OR status_override IN ('on_track', 'at_risk', 'off_track')),
  owner_name TEXT,
  source_note TEXT,
  commentary TEXT,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, quarter_key, kpi_key)
);
CREATE INDEX IF NOT EXISTS idx_exec_kpi_quarter
  ON executive_kpi_entries(tenant_id, quarter_key);

CREATE TABLE IF NOT EXISTS executive_decisions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  quarter_key TEXT NOT NULL,
  title TEXT NOT NULL,
  context TEXT,
  owner_name TEXT NOT NULL DEFAULT 'CEO',
  due_date TEXT,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('high', 'normal')),
  status TEXT NOT NULL DEFAULT 'needs_decision'
    CHECK(status IN ('needs_decision', 'in_progress', 'decided', 'deferred')),
  resolution_note TEXT,
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  decided_at TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exec_decisions_quarter
  ON executive_decisions(tenant_id, quarter_key, status);

CREATE TABLE IF NOT EXISTS executive_complaints (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  quarter_key TEXT NOT NULL,
  client_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  owner_name TEXT NOT NULL DEFAULT 'CEO',
  opened_at TEXT NOT NULL,             -- ISO timestamp or YYYY-MM-DD
  resolved_at TEXT,
  within_sla INTEGER,                  -- 1 = resolved within 1 business day, 0 = breached, NULL = open
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved')),
  resolution_summary TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exec_complaints_quarter
  ON executive_complaints(tenant_id, quarter_key, status);

CREATE TABLE IF NOT EXISTS executive_audits (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  quarter_key TEXT NOT NULL,
  files_score INTEGER NOT NULL DEFAULT 0 CHECK(files_score BETWEEN 0 AND 25),
  files_notes TEXT,
  licensing_score INTEGER NOT NULL DEFAULT 0 CHECK(licensing_score BETWEEN 0 AND 25),
  licensing_notes TEXT,
  advertising_score INTEGER NOT NULL DEFAULT 0 CHECK(advertising_score BETWEEN 0 AND 25),
  advertising_notes TEXT,
  ledger_score INTEGER NOT NULL DEFAULT 0 CHECK(ledger_score BETWEEN 0 AND 25),
  ledger_notes TEXT,
  total_score INTEGER NOT NULL DEFAULT 0 CHECK(total_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'signed_off')),
  signed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  signed_by_name TEXT,
  signed_at TEXT,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, quarter_key)
);

CREATE TABLE IF NOT EXISTS executive_quarterly_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  quarter_key TEXT NOT NULL,
  snapshot_version INTEGER NOT NULL DEFAULT 1,
  executive_summary TEXT NOT NULL DEFAULT '',
  what_changed TEXT NOT NULL DEFAULT '',
  priorities_next_quarter TEXT NOT NULL DEFAULT '',
  kpi_definitions_json TEXT NOT NULL DEFAULT '{}',
  scorecard_json TEXT NOT NULL,
  locked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  locked_by_name TEXT NOT NULL DEFAULT 'Executive',
  locked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_exec_snapshots_tenant
  ON executive_quarterly_snapshots(tenant_id, quarter_key, snapshot_version DESC);
