CREATE TABLE connect_client_policies (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  code_lifetime INTEGER NOT NULL CHECK (code_lifetime IN (300,600,900,1800,3600,43200)),
  inactivity INTEGER NOT NULL CHECK (inactivity IN (0,900,3600,86400,604800,2592000)),
  session_lifetime INTEGER NOT NULL CHECK (session_lifetime IN (43200,86400,604800,2592000,7776000,15552000)),
  session_limit INTEGER NOT NULL CHECK (session_limit IN (0,2,5,10)),
  expire_on_resend INTEGER NOT NULL CHECK (expire_on_resend IN (0,1)),
  version INTEGER NOT NULL,
  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at INTEGER NOT NULL
);

ALTER TABLE connect_sessions ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE connect_sessions ADD COLUMN last_seen_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE connect_sessions ADD COLUMN device TEXT NOT NULL DEFAULT 'Existing device';
ALTER TABLE connect_sessions ADD COLUMN remembered INTEGER NOT NULL DEFAULT 1 CHECK (remembered IN (0,1));
UPDATE connect_sessions SET created_at=MAX(0,expires_at-604800),last_seen_at=MAX(0,expires_at-604800)
  WHERE access_id IS NOT NULL;
CREATE INDEX connect_sessions_client ON connect_sessions(tenant_id,access_id,created_at);

ALTER TABLE connect_challenges ADD COLUMN browser_id TEXT;
ALTER TABLE connect_challenges ADD COLUMN delivered_at INTEGER;
UPDATE connect_challenges SET browser_id=id,delivered_at=MAX(0,expires_at-600);
CREATE INDEX connect_challenges_browser ON connect_challenges(browser_id,expires_at);

CREATE TABLE connect_client_access_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('policy_updated','session_ended','client_sessions_ended')),
  contact_id TEXT,
  created_at INTEGER NOT NULL
);
