CREATE TABLE connect_listing_notes (
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  source TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  note TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 2000),
  revision TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, contact_id, owner_email, source, listing_id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES connect_access(tenant_id, contact_id) ON DELETE CASCADE
);
