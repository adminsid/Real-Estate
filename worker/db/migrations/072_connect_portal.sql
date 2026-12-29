CREATE TABLE connect_access (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  emailed_at INTEGER,
  accepted_at INTEGER,
  revoked_at INTEGER,
  revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  client_read INTEGER NOT NULL DEFAULT 0,
  agent_read INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, contact_id)
);
CREATE UNIQUE INDEX connect_access_email ON connect_access(tenant_id, email) WHERE revoked_at IS NULL;

CREATE TABLE connect_challenges (
  id TEXT PRIMARY KEY,
  access_id TEXT NOT NULL REFERENCES connect_access(id) ON UPDATE CASCADE ON DELETE CASCADE,
  code_digest TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  redeemed_by TEXT
);
CREATE INDEX connect_challenges_expiry ON connect_challenges(expires_at);

CREATE TABLE connect_handoffs (
  id TEXT PRIMARY KEY,
  state_digest TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  broker_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  audit_id TEXT REFERENCES impersonation_audit_log(id) ON DELETE CASCADE,
  contact_hint TEXT,
  expires_at INTEGER NOT NULL,
  session_until INTEGER NOT NULL,
  redeemed_by TEXT
);
CREATE INDEX connect_handoffs_expiry ON connect_handoffs(expires_at);

CREATE TABLE connect_sessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  access_id TEXT REFERENCES connect_access(id) ON UPDATE CASCADE ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  broker_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  audit_id TEXT REFERENCES impersonation_audit_log(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  CHECK ((access_id IS NULL) <> (user_id IS NULL))
);
CREATE INDEX connect_sessions_expiry ON connect_sessions(expires_at);

CREATE TABLE connect_rate_limits (
  id TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  until_at INTEGER NOT NULL
);
CREATE INDEX connect_rate_limits_expiry ON connect_rate_limits(until_at);

CREATE TABLE connect_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  author TEXT NOT NULL CHECK (author IN ('client','agent')),
  author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (tenant_id, contact_id) REFERENCES connect_access(tenant_id, contact_id) ON DELETE CASCADE,
  UNIQUE (tenant_id, contact_id, id)
);
CREATE INDEX connect_messages_thread ON connect_messages(tenant_id, contact_id, seq);

CREATE TABLE connect_saved_searches (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  query TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (tenant_id, contact_id) REFERENCES connect_access(tenant_id, contact_id) ON DELETE CASCADE,
  UNIQUE (tenant_id, contact_id, query)
);
CREATE INDEX connect_saved_searches_contact ON connect_saved_searches(tenant_id, contact_id, created_at);
