-- Dedicated Read-Only NY DOS Active Real Estate License Mirror (DOS_DB / re-ny-dos-db)
-- Apply with: npx wrangler d1 execute re-ny-dos-db --remote --file=worker/db/dos-mirror/001_ny_dos_licenses.sql

CREATE TABLE IF NOT EXISTS ny_dos_licenses (
  seq INTEGER PRIMARY KEY,
  license_number TEXT UNIQUE NOT NULL,
  license_holder_name TEXT NOT NULL,
  license_type TEXT NOT NULL,
  business_name TEXT,
  business_address TEXT,
  business_city TEXT,
  business_state TEXT,
  business_zip TEXT,
  county TEXT,
  expiration_date TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  prev_business_name TEXT,
  moved_brokerage_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_dos_county_exp
  ON ny_dos_licenses(is_active, county COLLATE NOCASE, expiration_date);
CREATE INDEX IF NOT EXISTS idx_dos_zip_exp
  ON ny_dos_licenses(is_active, business_zip, expiration_date);
CREATE INDEX IF NOT EXISTS idx_dos_exp_type
  ON ny_dos_licenses(is_active, expiration_date, license_type);
CREATE INDEX IF NOT EXISTS idx_dos_business
  ON ny_dos_licenses(is_active, business_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_dos_new_license
  ON ny_dos_licenses(is_active, first_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_dos_moved
  ON ny_dos_licenses(is_active, moved_brokerage_at DESC)
  WHERE moved_brokerage_at IS NOT NULL;

CREATE VIRTUAL TABLE IF NOT EXISTS ny_dos_search USING fts5(
  license_holder_name, license_number, business_name, business_city, business_zip, county,
  prefix='2 3'
);

CREATE TRIGGER IF NOT EXISTS ny_dos_fts_insert AFTER INSERT ON ny_dos_licenses BEGIN
  INSERT INTO ny_dos_search(rowid, license_holder_name, license_number, business_name, business_city, business_zip, county)
  VALUES (NEW.seq, NEW.license_holder_name, NEW.license_number, COALESCE(NEW.business_name,''), COALESCE(NEW.business_city,''), COALESCE(NEW.business_zip,''), COALESCE(NEW.county,''));
END;

CREATE TRIGGER IF NOT EXISTS ny_dos_fts_update AFTER UPDATE OF license_holder_name, business_name, business_city, business_zip, county ON ny_dos_licenses BEGIN
  DELETE FROM ny_dos_search WHERE rowid = OLD.seq;
  INSERT INTO ny_dos_search(rowid, license_holder_name, license_number, business_name, business_city, business_zip, county)
  VALUES (NEW.seq, NEW.license_holder_name, NEW.license_number, COALESCE(NEW.business_name,''), COALESCE(NEW.business_city,''), COALESCE(NEW.business_zip,''), COALESCE(NEW.county,''));
END;

CREATE TABLE IF NOT EXISTS ny_dos_sync_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK(status IN ('running', 'succeeded', 'failed')),
  rows_processed INTEGER NOT NULL DEFAULT 0,
  new_licenses INTEGER NOT NULL DEFAULT 0,
  brokerage_moves INTEGER NOT NULL DEFAULT 0,
  error_message TEXT
);
