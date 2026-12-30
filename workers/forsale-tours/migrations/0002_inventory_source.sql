-- A listing has one website draft; concurrent create/import requests cannot fork it.
CREATE UNIQUE INDEX IF NOT EXISTS tours_inventory_source
ON tours(json_extract(draft_json, '$.sourceListingId'))
WHERE json_extract(draft_json, '$.sourceListingId') IS NOT NULL
AND json_extract(draft_json, '$.sourceListingId') != '';
