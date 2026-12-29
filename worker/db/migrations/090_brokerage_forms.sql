-- Brokerage Forms & Proposals (BFI, Bill of Sale, Buyer Pre-Qualification, Property Management Proposals)
-- Migrated from standalone papm-proposals KV worker into Workspace D1 with tenant isolation and RBAC.

CREATE TABLE IF NOT EXISTS brokerage_forms (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  form_type TEXT NOT NULL CHECK(form_type IN ('bfi', 'bill_of_sale', 'prequal', 'proposal')),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'final', 'published', 'archived')),
  slug TEXT UNIQUE,
  is_published INTEGER NOT NULL DEFAULT 0,
  linked_form_id TEXT,
  linked_deal_id TEXT,
  linked_contact_id TEXT,
  linked_listing_id TEXT,
  visibility TEXT NOT NULL DEFAULT 'brokerage' CHECK(visibility IN ('private', 'brokerage')),
  data_json TEXT NOT NULL,
  summary_json TEXT,
  created_by TEXT NOT NULL,
  updated_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_brokerage_forms_tenant_type
  ON brokerage_forms(tenant_id, form_type, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_brokerage_forms_slug
  ON brokerage_forms(slug);

CREATE INDEX IF NOT EXISTS idx_brokerage_forms_creator
  ON brokerage_forms(tenant_id, created_by, updated_at DESC);

CREATE TABLE IF NOT EXISTS proposal_responses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  form_id TEXT NOT NULL REFERENCES brokerage_forms(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  selected_tier TEXT NOT NULL,
  fee_structure TEXT,
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL,
  client_phone TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_proposal_responses_form
  ON proposal_responses(form_id, created_at DESC);
