-- Apply after 077. Never create CRM leads from address book imports.
ALTER TABLE contacts ADD COLUMN directory_blocked TEXT NOT NULL DEFAULT '[]';
ALTER TABLE contacts ADD COLUMN directory_created_by TEXT REFERENCES users(id);
CREATE TABLE directory_cards (
  seq INTEGER PRIMARY KEY,
  id TEXT UNIQUE NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  book TEXT NOT NULL CHECK(book IN ('private','business','prospect')),
  assigned_to TEXT REFERENCES users(id),
  created_by TEXT REFERENCES users(id),
  crm_id TEXT UNIQUE REFERENCES contacts(id) ON DELETE RESTRICT,
  digits TEXT GENERATED ALWAYS AS (replace(replace(replace(replace(replace(replace(phone,' ',''),'-',''),'(',''),')',''),'+',''),'.','')) VIRTUAL,
  name TEXT NOT NULL, phone TEXT, email TEXT, address TEXT, tags TEXT,
  organization TEXT, household TEXT, properties TEXT, extra TEXT, source TEXT,
  blocked TEXT NOT NULL DEFAULT '[]',
  stage TEXT, kind TEXT, follow_up TEXT, next_action TEXT,
  agency_disclosure TEXT CHECK(agency_disclosure IN ('requested','sent','signed')),
  discrimination_disclosure TEXT CHECK(discrimination_disclosure IN ('requested','sent','signed')),
  archived INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(book='business' OR crm_id IS NULL),
  CHECK(book!='private' OR (assigned_to IS NOT NULL AND assigned_to=created_by))
);
CREATE INDEX directory_list ON directory_cards(tenant_id,book,archived,name COLLATE NOCASE,id);
CREATE INDEX directory_assigned ON directory_cards(tenant_id,book,assigned_to,archived,name COLLATE NOCASE,id);
CREATE INDEX directory_follow ON directory_cards(tenant_id,book,archived,follow_up);
CREATE INDEX directory_pending_disclosures ON directory_cards(tenant_id,book,archived,name COLLATE NOCASE,id)
 WHERE agency_disclosure IN ('requested','sent') OR discrimination_disclosure IN ('requested','sent');
CREATE INDEX directory_creator ON directory_cards(tenant_id,created_by);
CREATE INDEX directory_name ON directory_cards(tenant_id,book,name COLLATE NOCASE);
CREATE INDEX directory_email ON directory_cards(tenant_id,book,lower(email));
CREATE INDEX directory_phone ON directory_cards(tenant_id,book,digits);
CREATE TABLE directory_favorites (
  user_id TEXT NOT NULL REFERENCES users(id),
  card_id TEXT NOT NULL REFERENCES directory_cards(id),
  PRIMARY KEY(user_id,card_id)
);
CREATE TABLE directory_events (
  seq INTEGER PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  card_id TEXT NOT NULL REFERENCES directory_cards(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX directory_history ON directory_events(tenant_id,card_id,seq DESC);
CREATE INDEX directory_actor ON directory_events(tenant_id,actor_id);
CREATE TABLE directory_exports (
  id INTEGER PRIMARY KEY, tenant_id TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL, record_ids TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Keep shared CRM fields authoritative in contacts, including writes by existing services.
CREATE TRIGGER directory_restrictions AFTER UPDATE OF blocked,crm_id ON directory_cards
 WHEN NEW.crm_id IS NOT NULL BEGIN
 UPDATE contacts SET directory_blocked=NEW.blocked WHERE tenant_id=NEW.tenant_id AND id=NEW.crm_id;
END;
CREATE TRIGGER directory_crm_insert AFTER INSERT ON contacts BEGIN
  INSERT INTO directory_cards(id,tenant_id,book,assigned_to,created_by,crm_id,name,phone,email,address,tags,source,
    stage,kind,follow_up,next_action,archived,created_at,updated_at)
  VALUES(NEW.id,NEW.tenant_id,'business',NEW.assigned_to,NEW.directory_created_by,NEW.id,trim(NEW.first_name||' '||NEW.last_name),
    NEW.phone,NEW.email,NEW.address,NEW.tags,NEW.source,NEW.lifecycle_stage,NEW.type,NEW.next_follow_up_date,
    NEW.next_action,CASE WHEN NEW.is_active=0 OR NEW.is_archived=1 THEN 1 ELSE 0 END,NEW.created_at,NEW.updated_at)
  ON CONFLICT(id) DO UPDATE SET crm_id=NEW.id,stage=NEW.lifecycle_stage,kind=NEW.type,
    revision=revision+1,updated_at=NEW.updated_at
    WHERE directory_cards.tenant_id=NEW.tenant_id AND directory_cards.book='business'
      AND directory_cards.crm_id IS NULL AND directory_cards.assigned_to IS NEW.assigned_to;
  SELECT CASE WHEN changes()=0 THEN RAISE(ABORT,'Invalid directory link') END;
END;
CREATE TRIGGER directory_crm_update AFTER UPDATE OF first_name,last_name,phone,email,address,tags,source,
    assigned_to,lifecycle_stage,type,next_follow_up_date,next_action,is_active,is_archived ON contacts BEGIN
  UPDATE directory_cards SET assigned_to=NEW.assigned_to,name=trim(NEW.first_name||' '||NEW.last_name),
    phone=NEW.phone,email=NEW.email,address=NEW.address,tags=NEW.tags,source=NEW.source,
    stage=NEW.lifecycle_stage,kind=NEW.type,follow_up=NEW.next_follow_up_date,next_action=NEW.next_action,
    archived=CASE WHEN NEW.is_active=0 OR NEW.is_archived=1 THEN 1 ELSE 0 END,
    revision=revision+1,updated_at=NEW.updated_at WHERE crm_id=NEW.id AND tenant_id=NEW.tenant_id;
END;

CREATE VIRTUAL TABLE directory_search USING fts5(name,phone,email,address,tags,organization,household,properties,extra,digits,prefix='2 3');
CREATE TRIGGER directory_index_insert AFTER INSERT ON directory_cards BEGIN
 INSERT INTO directory_search(rowid,name,phone,email,address,tags,organization,household,properties,extra,digits)
 VALUES(NEW.seq,NEW.name,NEW.phone,NEW.email,NEW.address,NEW.tags,NEW.organization,NEW.household,NEW.properties,NEW.extra,
 replace(replace(replace(replace(replace(replace(NEW.phone,' ',''),'-',''),'(',''),')',''),'+',''),'.',''));
END;
CREATE TRIGGER directory_index_update AFTER UPDATE OF name,phone,email,address,tags,organization,household,properties,extra ON directory_cards BEGIN
 DELETE FROM directory_search WHERE rowid=OLD.seq;
 INSERT INTO directory_search(rowid,name,phone,email,address,tags,organization,household,properties,extra,digits)
 VALUES(NEW.seq,NEW.name,NEW.phone,NEW.email,NEW.address,NEW.tags,NEW.organization,NEW.household,NEW.properties,NEW.extra,
 replace(replace(replace(replace(replace(replace(NEW.phone,' ',''),'-',''),'(',''),')',''),'+',''),'.',''));
END;
INSERT INTO directory_cards(id,tenant_id,book,assigned_to,crm_id,name,phone,email,address,tags,source,
 stage,kind,follow_up,next_action,archived,created_at,updated_at)
 SELECT id,tenant_id,'business',assigned_to,id,trim(first_name||' '||last_name),phone,email,address,tags,source,
 lifecycle_stage,type,next_follow_up_date,next_action,CASE WHEN is_active=0 OR is_archived=1 THEN 1 ELSE 0 END,
 created_at,updated_at FROM contacts;
