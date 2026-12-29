CREATE TABLE tours (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, draft_json TEXT NOT NULL,
 published_json TEXT, published_slug TEXT UNIQUE, revision INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 published_at TEXT
);
CREATE INDEX tours_owner ON tours(owner_id);
CREATE TABLE assets (
 id TEXT PRIMARY KEY, tour_id TEXT NOT NULL REFERENCES tours(id),
 object_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mime TEXT NOT NULL,
 size INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX assets_tour ON assets(tour_id);
CREATE TABLE inquiries (
 id TEXT PRIMARY KEY, tour_id TEXT NOT NULL REFERENCES tours(id),
 name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '',
 message TEXT NOT NULL, consent INTEGER NOT NULL CHECK(consent=1),
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','read')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX inquiries_tour ON inquiries(tour_id, created_at);
