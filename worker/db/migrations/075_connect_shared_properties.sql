CREATE TABLE connect_properties (
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  source TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  saved INTEGER NOT NULL DEFAULT 0 CHECK(saved IN (0,1)),
  shared_at INTEGER,
  observed_price REAL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(tenant_id,contact_id,source,listing_id),
  FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE INDEX connect_properties_feed ON connect_properties(tenant_id,contact_id,updated_at DESC);
ALTER TABLE connect_messages ADD COLUMN property_source TEXT;
ALTER TABLE connect_messages ADD COLUMN property_id TEXT;
ALTER TABLE connect_saved_searches ADD COLUMN shared_at INTEGER;
