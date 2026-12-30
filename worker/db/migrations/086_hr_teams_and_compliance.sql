-- ADR 032 Phase 1: Scalable HR Hierarchy (Offices & Teams), Compliance Readiness,
-- Opt-In Training/Coaching Records, Materialized Workflow Status, and FTS5 Search.
-- Purely additive migration preserving existing users and hr_agent_workflows rows.

CREATE TABLE IF NOT EXISTS hr_offices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  code TEXT,
  dos_license_number TEXT,
  address_line1 TEXT,
  city TEXT,
  state TEXT NOT NULL DEFAULT 'NY',
  zip TEXT,
  county TEXT,
  manager_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_offices_tenant
  ON hr_offices(tenant_id, is_active, name COLLATE NOCASE);
CREATE UNIQUE INDEX IF NOT EXISTS idx_hr_offices_dos
  ON hr_offices(tenant_id, dos_license_number)
  WHERE dos_license_number IS NOT NULL AND dos_license_number != '';

CREATE TABLE IF NOT EXISTS hr_teams (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  office_id TEXT REFERENCES hr_offices(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  team_leader_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  default_career_tier TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_hr_teams_tenant
  ON hr_teams(tenant_id, status, office_id, name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS hr_team_memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  team_id TEXT NOT NULL REFERENCES hr_teams(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  membership_role TEXT NOT NULL DEFAULT 'agent'
    CHECK(membership_role IN ('team_leader', 'co_lead', 'agent', 'assistant')),
  is_primary INTEGER NOT NULL DEFAULT 1,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  left_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_hr_tm_team
  ON hr_team_memberships(tenant_id, team_id, left_at);
CREATE INDEX IF NOT EXISTS idx_hr_tm_user
  ON hr_team_memberships(tenant_id, user_id, left_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_hr_tm_active_primary
  ON hr_team_memberships(tenant_id, user_id)
  WHERE left_at IS NULL AND is_primary = 1;

CREATE TABLE IF NOT EXISTS hr_member_profiles (
  seq INTEGER PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  office_id TEXT REFERENCES hr_offices(id) ON DELETE SET NULL,
  primary_team_id TEXT REFERENCES hr_teams(id) ON DELETE SET NULL,
  worker_classification TEXT NOT NULL DEFAULT '1099_contractor'
    CHECK(worker_classification IN ('1099_contractor', 'w2_employee', 'va_contractor', 'volunteer')),
  career_tier TEXT
    CHECK(career_tier IS NULL OR career_tier IN ('new_licensee', 'team_leader', 'expert_agent', 'pro', 'elite', 'staff')),
  role_kb_slug TEXT,
  dos_status TEXT NOT NULL DEFAULT 'untracked'
    CHECK(dos_status IN ('verified', 'expiring_soon', 'expired', 'missing_from_dos', 'license_mismatch', 'untracked')),
  dos_license_type TEXT,
  dos_last_synced_at TEXT,
  sop_revision_ack TEXT,
  sop_acknowledged_at TEXT,
  w9_status TEXT NOT NULL DEFAULT 'missing' CHECK(w9_status IN ('missing', 'on_file', 'verified')),
  ica_status TEXT NOT NULL DEFAULT 'missing' CHECK(ica_status IN ('missing', 'signed')),
  media_release_status TEXT NOT NULL DEFAULT 'missing' CHECK(media_release_status IN ('missing', 'signed')),
  onboarding_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK(onboarding_status IN ('not_started', 'in_progress', 'complete')),
  onboarding_started_at TEXT,
  onboarding_completed_at TEXT,
  offboarding_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK(offboarding_status IN ('not_started', 'in_progress', 'complete')),
  training_year_completed INTEGER,
  training_hours_ytd REAL NOT NULL DEFAULT 0,
  last_coaching_at TEXT,
  next_coaching_due TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_hr_prof_org
  ON hr_member_profiles(tenant_id, office_id, primary_team_id);
CREATE INDEX IF NOT EXISTS idx_hr_prof_dos
  ON hr_member_profiles(tenant_id, dos_status);
CREATE INDEX IF NOT EXISTS idx_hr_prof_sop
  ON hr_member_profiles(tenant_id, sop_revision_ack);
CREATE INDEX IF NOT EXISTS idx_hr_prof_onboard
  ON hr_member_profiles(tenant_id, onboarding_status, onboarding_started_at);
CREATE INDEX IF NOT EXISTS idx_hr_prof_offboard
  ON hr_member_profiles(tenant_id, offboarding_status);
CREATE INDEX IF NOT EXISTS idx_hr_prof_training
  ON hr_member_profiles(tenant_id, training_year_completed);
CREATE INDEX IF NOT EXISTS idx_hr_prof_tier
  ON hr_member_profiles(tenant_id, career_tier);

CREATE TABLE IF NOT EXISTS hr_training_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK(source IN ('nyceacademy', 'ny_dos_ce', 'brokerage_workshop', 'other')),
  title TEXT NOT NULL,
  hours REAL NOT NULL DEFAULT 0,
  completed_at TEXT NOT NULL,
  certificate_ref TEXT,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_training_user
  ON hr_training_records(tenant_id, user_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_hr_training_year
  ON hr_training_records(tenant_id, completed_at);

CREATE TABLE IF NOT EXISTS hr_coaching_notes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coach_user_id TEXT NOT NULL REFERENCES users(id),
  session_date TEXT NOT NULL,
  program TEXT NOT NULL DEFAULT 'one_on_one'
    CHECK(program IN ('mentorship_30_60_90', 'quarterly_goal', 'tier_review', 'one_on_one')),
  goals_summary TEXT NOT NULL,
  action_items TEXT,
  next_check_in_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_coaching_user
  ON hr_coaching_notes(tenant_id, user_id, session_date DESC);

-- Materialize workflow counts & status to remove hardcoded json_each(...)=5 checks.
ALTER TABLE hr_agent_workflows ADD COLUMN completed_steps INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hr_agent_workflows ADD COLUMN total_steps INTEGER NOT NULL DEFAULT 9;
ALTER TABLE hr_agent_workflows ADD COLUMN status TEXT NOT NULL DEFAULT 'not_started'
  CHECK(status IN ('not_started', 'in_progress', 'complete'));

UPDATE hr_agent_workflows
SET
  completed_steps = COALESCE((SELECT COUNT(*) FROM json_each(hr_agent_workflows.steps_json)), 0),
  total_steps = CASE WHEN workflow = 'onboarding' THEN 9 ELSE 5 END,
  status = CASE
    WHEN COALESCE((SELECT COUNT(*) FROM json_each(hr_agent_workflows.steps_json)), 0) >= (CASE WHEN workflow = 'onboarding' THEN 9 ELSE 5 END) THEN 'complete'
    WHEN started_at IS NOT NULL THEN 'in_progress'
    ELSE 'not_started'
  END;

-- Full-text search index keyed by hr_member_profiles.seq
CREATE VIRTUAL TABLE IF NOT EXISTS hr_people_search USING fts5(
  name, email, phone, license_number, title, office_name, team_name,
  prefix='2 3'
);

-- Seed initial primary office for every existing tenant from tenant metadata
INSERT OR IGNORE INTO hr_offices (
  id, tenant_id, name, code, dos_license_number, address_line1, city, state, zip, county, is_primary, is_active
)
SELECT
  'off_hq_' || t.id,
  t.id,
  CASE WHEN t.id = 'tenant_primeamerica' THEN 'Middle Village HQ' ELSE 'Main Office' END,
  'HQ',
  NULLIF(TRIM(COALESCE(t.company_license_number, '')), ''),
  COALESCE(NULLIF(TRIM(COALESCE(t.company_address, '')), ''), CASE WHEN t.id = 'tenant_primeamerica' THEN '6123 Fresh Pond Rd' ELSE NULL END),
  CASE WHEN t.id = 'tenant_primeamerica' THEN 'Middle Village' ELSE NULL END,
  'NY',
  CASE WHEN t.id = 'tenant_primeamerica' THEN '11379' ELSE NULL END,
  CASE WHEN t.id = 'tenant_primeamerica' THEN 'Queens' ELSE NULL END,
  1,
  1
FROM tenants t;

-- Backfill hr_member_profiles for all existing users
INSERT OR IGNORE INTO hr_member_profiles (
  tenant_id, user_id, office_id, worker_classification, role_kb_slug,
  dos_status, onboarding_status, onboarding_started_at, offboarding_status
)
SELECT
  u.tenant_id,
  u.id,
  (SELECT o.id FROM hr_offices o WHERE o.tenant_id = u.tenant_id AND o.is_primary = 1 LIMIT 1),
  CASE
    WHEN u.role IN ('assistant') THEN 'va_contractor'
    WHEN u.role IN ('admin') THEN 'w2_employee'
    ELSE '1099_contractor'
  END,
  CASE u.role
    WHEN 'broker' THEN 'people/roles/broker-of-record'
    WHEN 'salesperson' THEN 'people/roles/licensed-agent'
    WHEN 'assistant' THEN 'people/roles/office-admin'
    WHEN 'admin' THEN 'people/roles/ceo'
    ELSE NULL
  END,
  CASE
    WHEN COALESCE(TRIM(u.license_number), '') = '' THEN 'untracked'
    WHEN u.license_expiration_date IS NOT NULL AND u.license_expiration_date < date('now') THEN 'expired'
    WHEN u.license_expiration_date IS NOT NULL AND u.license_expiration_date <= date('now', '+60 days') THEN 'expiring_soon'
    WHEN u.license_expiration_date IS NOT NULL THEN 'verified'
    ELSE 'untracked'
  END,
  COALESCE((SELECT w.status FROM hr_agent_workflows w WHERE w.tenant_id = u.tenant_id AND w.user_id = u.id AND w.workflow = 'onboarding'), 'not_started'),
  (SELECT w.started_at FROM hr_agent_workflows w WHERE w.tenant_id = u.tenant_id AND w.user_id = u.id AND w.workflow = 'onboarding'),
  COALESCE((SELECT w.status FROM hr_agent_workflows w WHERE w.tenant_id = u.tenant_id AND w.user_id = u.id AND w.workflow = 'offboarding'), 'not_started')
FROM users u;

-- Populate FTS5 index from backfilled profiles
INSERT INTO hr_people_search(rowid, name, email, phone, license_number, title, office_name, team_name)
SELECT
  p.seq,
  COALESCE(u.name, ''),
  COALESCE(u.email, ''),
  COALESCE(u.phone, ''),
  COALESCE(u.license_number, ''),
  COALESCE(u.title, ''),
  COALESCE(o.name, ''),
  COALESCE(tm.name, '')
FROM hr_member_profiles p
JOIN users u ON u.id = p.user_id AND u.tenant_id = p.tenant_id
LEFT JOIN hr_offices o ON o.id = p.office_id
LEFT JOIN hr_teams tm ON tm.id = p.primary_team_id;
