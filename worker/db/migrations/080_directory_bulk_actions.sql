-- Preserve CRM IDs and the prior archive flag when moving records to Trash.
ALTER TABLE directory_cards ADD COLUMN deleted_at TEXT;
ALTER TABLE directory_cards ADD COLUMN merged_into TEXT REFERENCES directory_cards(id);
CREATE INDEX directory_trash ON directory_cards(tenant_id,book,deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX directory_merged ON directory_cards(merged_into) WHERE merged_into IS NOT NULL;
UPDATE directory_cards SET deleted_at=updated_at
 WHERE crm_id IN (SELECT id FROM contacts WHERE is_active=0);
CREATE TRIGGER directory_crm_trash AFTER UPDATE OF is_active ON contacts
 WHEN NEW.is_active<>OLD.is_active BEGIN
 UPDATE directory_cards SET deleted_at=CASE WHEN NEW.is_active=0 THEN datetime('now') END,
   merged_into=CASE WHEN NEW.is_active=0 THEN merged_into END
 WHERE crm_id=NEW.id AND tenant_id=NEW.tenant_id;
END;
CREATE TRIGGER directory_crm_inactive AFTER INSERT ON directory_cards WHEN NEW.crm_id IS NOT NULL AND EXISTS(SELECT 1 FROM contacts WHERE id=NEW.crm_id AND is_active=0) BEGIN
 UPDATE directory_cards SET deleted_at=datetime('now') WHERE id=NEW.id AND tenant_id=NEW.tenant_id;
END;

-- Match sets contain opaque keys and revisions only. Never copy contact details into them.
CREATE TABLE directory_selection (
 token TEXT NOT NULL, tenant_id TEXT NOT NULL, actor_id TEXT NOT NULL, book TEXT NOT NULL,
 card_id TEXT NOT NULL, revision INTEGER NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY(token,card_id)
) WITHOUT ROWID;
CREATE INDEX directory_selection_expiry ON directory_selection(expires);
CREATE TABLE directory_lists (
 id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id),actor_id TEXT NOT NULL REFERENCES users(id),
 book TEXT NOT NULL,name TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX directory_list_owner ON directory_lists(tenant_id,actor_id,book);
CREATE TABLE directory_list_members (
 list_id TEXT NOT NULL REFERENCES directory_lists(id) ON DELETE CASCADE,
 card_id TEXT NOT NULL REFERENCES directory_cards(id) ON DELETE CASCADE,
 PRIMARY KEY(list_id,card_id)
) WITHOUT ROWID;
CREATE INDEX directory_membership ON directory_list_members(card_id);
CREATE TABLE directory_purges (
 card_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES users(id),
 book TEXT NOT NULL,deleted_at TEXT NOT NULL,purged_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER directory_index_remove AFTER DELETE ON directory_cards BEGIN
 DELETE FROM directory_search WHERE rowid=OLD.seq;
END;
