CREATE TABLE listing_lead_email_routing (
 tenant_id TEXT NOT NULL, listing_id TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('brokerage','listing_agent','custom')),
 recipients_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(recipients_json)),
 updated_by TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT(datetime('now')),
 PRIMARY KEY(tenant_id,listing_id)
);
CREATE TABLE listing_lead_email_jobs (
 tenant_id TEXT NOT NULL, intake_id TEXT NOT NULL, recipient TEXT NOT NULL,
 content_json TEXT NOT NULL CHECK(json_valid(content_json)),
 status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
 error_code TEXT, next_attempt_at TEXT NOT NULL DEFAULT(datetime('now')),
 created_at TEXT NOT NULL DEFAULT(datetime('now')), updated_at TEXT NOT NULL DEFAULT(datetime('now')),
 PRIMARY KEY(tenant_id,intake_id,recipient),
 FOREIGN KEY(tenant_id,intake_id) REFERENCES listing_lead_intakes(tenant_id,id)
);
CREATE INDEX listing_lead_email_due ON listing_lead_email_jobs(status,next_attempt_at);
