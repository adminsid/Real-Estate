-- Network Companies directory & hybrid open-web enrichment cache
CREATE TABLE IF NOT EXISTS network_companies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  domain TEXT,
  website TEXT,
  description TEXT,
  industry TEXT,
  phone TEXT,
  address TEXT,
  headquarters TEXT,
  logo_url TEXT,
  notes TEXT,
  is_preferred INTEGER NOT NULL DEFAULT 0,
  enrichment_source TEXT,
  enrichment_status TEXT,
  enriched_at TEXT,
  manual_fields_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_network_companies_tenant_norm
  ON network_companies (tenant_id, normalized_name);
