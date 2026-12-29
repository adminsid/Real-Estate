-- Match the /sources grouping and the contact list's keyset ordering.
-- Keep original source values intact, including legacy empty or missing fields.
CREATE INDEX directory_source ON directory_cards(
  tenant_id,book,archived,trim(coalesce(source,''),char(9,10,13,32)) COLLATE NOCASE,name COLLATE NOCASE,id
) WHERE deleted_at IS NULL;
CREATE INDEX directory_assigned_source ON directory_cards(
  tenant_id,book,assigned_to,archived,trim(coalesce(source,''),char(9,10,13,32)) COLLATE NOCASE,name COLLATE NOCASE,id
) WHERE deleted_at IS NULL;
