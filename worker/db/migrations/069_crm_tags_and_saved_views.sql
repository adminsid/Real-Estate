-- Indexed tag assignments, with legacy JSON kept compatible for all CRM writers.
CREATE TABLE crm_tags (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(tenant_id, normalized_name),
  UNIQUE(tenant_id, id)
);
CREATE TABLE crm_contact_tags (
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL,
  PRIMARY KEY(tenant_id, contact_id, tag_id),
  FOREIGN KEY(tenant_id, tag_id) REFERENCES crm_tags(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX idx_crm_contact_tags_filter ON crm_contact_tags(tenant_id, tag_id, contact_id);
CREATE TABLE crm_saved_views (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  filters_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_crm_saved_views_owner_name ON crm_saved_views(tenant_id, user_id, name COLLATE NOCASE);

-- Malformed legacy JSON is left untouched, never discarded by this migration.
INSERT OR IGNORE INTO crm_tags(tenant_id, name, normalized_name)
  SELECT c.tenant_id, trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')), lower(trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')))
  FROM contacts c, json_each(CASE WHEN json_valid(c.tags) AND json_type(c.tags) = 'array' THEN c.tags ELSE '[]' END) j
  WHERE j.type = 'text' AND trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) <> '' ORDER BY c.id, j.key;
INSERT OR IGNORE INTO crm_contact_tags(tenant_id, contact_id, tag_id)
  SELECT c.tenant_id, c.id, t.id
  FROM contacts c, json_each(CASE WHEN json_valid(c.tags) AND json_type(c.tags) = 'array' THEN c.tags ELSE '[]' END) j
  JOIN crm_tags t ON t.tenant_id = c.tenant_id AND t.normalized_name = lower(trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')))
  WHERE j.type = 'text';

-- Triggers cover imports, source integrations, and older deployed writers too.
CREATE TRIGGER crm_contact_tags_insert AFTER INSERT ON contacts BEGIN
  INSERT OR IGNORE INTO crm_tags(tenant_id, name, normalized_name)
    SELECT NEW.tenant_id, trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')), lower(trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))) FROM json_each(CASE WHEN json_valid(NEW.tags) AND json_type(NEW.tags) = 'array' THEN NEW.tags ELSE '[]' END) j
    WHERE j.type = 'text' AND trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) <> '';
  INSERT OR IGNORE INTO crm_contact_tags(tenant_id, contact_id, tag_id)
    SELECT NEW.tenant_id, NEW.id, t.id FROM json_each(CASE WHEN json_valid(NEW.tags) AND json_type(NEW.tags) = 'array' THEN NEW.tags ELSE '[]' END) j
    JOIN crm_tags t ON t.tenant_id = NEW.tenant_id AND t.normalized_name = lower(trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')))
    WHERE j.type = 'text';
END;
CREATE TRIGGER crm_contact_tags_update AFTER UPDATE OF tags, tenant_id ON contacts BEGIN
  DELETE FROM crm_contact_tags WHERE tenant_id = OLD.tenant_id AND contact_id = OLD.id;
  INSERT OR IGNORE INTO crm_tags(tenant_id, name, normalized_name)
    SELECT NEW.tenant_id, trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')), lower(trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '))) FROM json_each(CASE WHEN json_valid(NEW.tags) AND json_type(NEW.tags) = 'array' THEN NEW.tags ELSE '[]' END) j
    WHERE j.type = 'text' AND trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) <> '';
  INSERT OR IGNORE INTO crm_contact_tags(tenant_id, contact_id, tag_id)
    SELECT NEW.tenant_id, NEW.id, t.id FROM json_each(CASE WHEN json_valid(NEW.tags) AND json_type(NEW.tags) = 'array' THEN NEW.tags ELSE '[]' END) j
    JOIN crm_tags t ON t.tenant_id = NEW.tenant_id AND t.normalized_name = lower(trim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(j.value, char(9), ' '), char(10), ' '), char(11), ' '), char(12), ' '), char(13), ' '), char(160), ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')))
    WHERE j.type = 'text';
END;
CREATE TRIGGER crm_contact_tags_delete AFTER DELETE ON contacts BEGIN
  DELETE FROM crm_contact_tags WHERE tenant_id = OLD.tenant_id AND contact_id = OLD.id;
END;
