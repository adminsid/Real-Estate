-- ADR 032 Phase 2: Tenant Recruiting Pipeline & Invitation Conversion Bridge.
-- External recruiting prospects stay strictly isolated from users and CRM contacts
-- until explicitly converted to a Workspace invitation and accepted.

CREATE TABLE IF NOT EXISTS hr_recruiting_prospects (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  source TEXT NOT NULL DEFAULT 'ny_dos'
    CHECK(source IN ('ny_dos', 'nyceacademy', 'co_broke', 'referral', 'inbound', 'other')),
  source_detail TEXT,
  license_number TEXT,
  license_type TEXT,
  current_brokerage TEXT,
  business_city TEXT,
  business_zip TEXT,
  county TEXT,
  license_expiration_date TEXT,
  dos_snapshot_at TEXT,
  stage TEXT NOT NULL DEFAULT 'prospect'
    CHECK(stage IN ('prospect', 'contacted', 'discovery', 'interview', 'offer', 'invited', 'joined', 'archived')),
  target_role TEXT NOT NULL DEFAULT 'salesperson'
    CHECK(target_role IN ('salesperson', 'broker', 'assistant')),
  target_office_id TEXT REFERENCES hr_offices(id) ON DELETE SET NULL,
  target_team_id TEXT REFERENCES hr_teams(id) ON DELETE SET NULL,
  target_career_tier TEXT,
  assigned_recruiter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  next_follow_up_at TEXT,
  last_contacted_at TEXT,
  do_not_contact INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  invitation_id TEXT,
  converted_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hr_prospect_license
  ON hr_recruiting_prospects(tenant_id, license_number)
  WHERE license_number IS NOT NULL AND license_number != '';
CREATE INDEX IF NOT EXISTS idx_hr_prospect_stage
  ON hr_recruiting_prospects(tenant_id, stage, next_follow_up_at);
CREATE INDEX IF NOT EXISTS idx_hr_prospect_recruiter
  ON hr_recruiting_prospects(tenant_id, assigned_recruiter_id, stage);
CREATE INDEX IF NOT EXISTS idx_hr_prospect_exp
  ON hr_recruiting_prospects(tenant_id, license_expiration_date);

CREATE TABLE IF NOT EXISTS hr_recruiting_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  prospect_id TEXT NOT NULL REFERENCES hr_recruiting_prospects(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  event_type TEXT NOT NULL
    CHECK(event_type IN ('created', 'stage_changed', 'outreach_logged', 'nyceacademy_invite', 'note', 'workspace_invited', 'joined', 'archived')),
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hr_rec_events
  ON hr_recruiting_events(tenant_id, prospect_id, created_at DESC);

-- Carry recruiting metadata across Workspace invitations so accepting an invite
-- automatically hydrates hr_member_profiles and launches onboarding.
ALTER TABLE invitations ADD COLUMN prospect_id TEXT;
ALTER TABLE invitations ADD COLUMN target_office_id TEXT;
ALTER TABLE invitations ADD COLUMN target_team_id TEXT;
ALTER TABLE invitations ADD COLUMN target_career_tier TEXT;
ALTER TABLE invitations ADD COLUMN license_number TEXT;
ALTER TABLE invitations ADD COLUMN license_type TEXT;
ALTER TABLE invitations ADD COLUMN license_expiration_date TEXT;
