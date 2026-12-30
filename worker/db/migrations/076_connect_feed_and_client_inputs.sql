CREATE TABLE connect_feed_posts (
 id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,actor_key TEXT NOT NULL,
 author_name TEXT NOT NULL,author_kind TEXT NOT NULL,body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 visibility TEXT NOT NULL CHECK(visibility IN ('private','relationship')),created_at INTEGER NOT NULL,
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE INDEX connect_feed_posts_contact ON connect_feed_posts(tenant_id,contact_id,created_at DESC);
CREATE TABLE connect_feed_comments (
 id TEXT NOT NULL,tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,card_id TEXT NOT NULL,actor_key TEXT NOT NULL,
 author_name TEXT NOT NULL,body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),created_at INTEGER NOT NULL,
 PRIMARY KEY(tenant_id,contact_id,id),
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE INDEX connect_feed_comments_card ON connect_feed_comments(tenant_id,contact_id,card_id,created_at);
CREATE TABLE connect_feed_likes (
 tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,card_id TEXT NOT NULL,actor_key TEXT NOT NULL,created_at INTEGER NOT NULL,
 PRIMARY KEY(tenant_id,contact_id,card_id,actor_key),
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE TABLE connect_feed_preferences (
 tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,card_id TEXT NOT NULL,actor_key TEXT NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(tenant_id,contact_id,card_id,actor_key),
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE TABLE connect_feed_observations (
 tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,reference TEXT NOT NULL,snapshot TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(tenant_id,contact_id,reference),
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE TABLE connect_feed_events (
 id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,reference TEXT NOT NULL,revision INTEGER NOT NULL,
 title TEXT NOT NULL,detail TEXT NOT NULL,created_at INTEGER NOT NULL,
 UNIQUE(tenant_id,contact_id,reference,revision),
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE INDEX connect_feed_events_contact ON connect_feed_events(tenant_id,contact_id,created_at DESC);
CREATE TABLE connect_client_inputs (
 id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,contact_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('profile','offer')),
 payload TEXT NOT NULL CHECK(json_valid(payload)),status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','reviewed','synced')),
 created_at INTEGER NOT NULL,reviewed_at INTEGER,reviewed_by TEXT REFERENCES users(id),
 FOREIGN KEY(tenant_id,contact_id) REFERENCES connect_access(tenant_id,contact_id) ON DELETE CASCADE
);
CREATE INDEX connect_client_inputs_contact ON connect_client_inputs(tenant_id,contact_id,status,created_at DESC);
