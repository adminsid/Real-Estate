ALTER TABLE tenants ADD COLUMN date_format TEXT NOT NULL DEFAULT 'MM/DD/YYYY'
  CHECK (date_format IN ('MM/DD/YYYY', 'MM-DD-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'MMM D, YYYY'));

ALTER TABLE tenants ADD COLUMN time_format TEXT NOT NULL DEFAULT '12-hour'
  CHECK (time_format IN ('12-hour', '24-hour'));
