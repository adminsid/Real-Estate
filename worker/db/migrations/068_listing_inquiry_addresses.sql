-- Restore missing property labels from the email snapshot saved with each intake.
-- Do not change an existing property label, contact details, consent, or ownership.
UPDATE listing_inquiries
SET listing_address = (
  SELECT json_extract(j.content_json,'$.property')
  FROM listing_lead_intakes l
  JOIN listing_lead_email_jobs j ON j.tenant_id=l.tenant_id AND j.intake_id=l.id
  WHERE l.tenant_id=listing_inquiries.tenant_id
    AND l.contact_id=listing_inquiries.contact_id
    AND l.listing_id=listing_inquiries.listing_id
    AND NULLIF(trim(json_extract(j.content_json,'$.property')),'') IS NOT NULL
  ORDER BY l.created_at,j.created_at,j.recipient LIMIT 1
)
WHERE NULLIF(trim(listing_address),'') IS NULL
  AND EXISTS (
    SELECT 1 FROM listing_lead_intakes l
    JOIN listing_lead_email_jobs j ON j.tenant_id=l.tenant_id AND j.intake_id=l.id
    WHERE l.tenant_id=listing_inquiries.tenant_id
      AND l.contact_id=listing_inquiries.contact_id
      AND l.listing_id=listing_inquiries.listing_id
      AND NULLIF(trim(json_extract(j.content_json,'$.property')),'') IS NOT NULL
  );
