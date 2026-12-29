-- Ownership and explicit project invitations. Display names/history stay intact.
ALTER TABLE operations_projects ADD COLUMN owner_user_id TEXT REFERENCES users(id);
ALTER TABLE operations_projects ADD COLUMN created_by_user_id TEXT REFERENCES users(id);
CREATE INDEX idx_operations_project_owner ON operations_projects(tenant_id, owner_user_id);
CREATE TABLE operations_project_members (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  project_id TEXT NOT NULL REFERENCES operations_projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL CHECK(state IN ('pending','accepted','declined','revoked')),
  invited_by TEXT NOT NULL REFERENCES users(id),
  invited_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(project_id,user_id)
);
CREATE INDEX idx_operations_member_access ON operations_project_members(tenant_id,user_id,state,project_id);
-- Only unambiguous active display-name matches without conflicting Deal ownership.
-- Unresolved projects remain available to management for explicit resolution.
UPDATE operations_projects AS p SET owner_user_id=(
  SELECT u.id FROM users u WHERE u.tenant_id=p.tenant_id AND u.is_active=1
    AND u.role IN ('admin','broker','salesperson') AND lower(trim(u.name))=lower(trim(p.owner))
) WHERE (SELECT COUNT(*) FROM users u WHERE u.tenant_id=p.tenant_id AND u.is_active=1
    AND u.role IN ('admin','broker','salesperson') AND lower(trim(u.name))=lower(trim(p.owner)))=1
  AND NOT EXISTS(SELECT 1 FROM transactions t WHERE (t.id=p.deal_id OR (p.listing_id IS NOT NULL AND p.listing_id!='' AND t.inventory_listing_id=p.listing_id)) AND t.tenant_id=p.tenant_id
    AND t.assigned_to IS NOT NULL AND t.assigned_to!='' AND t.assigned_to!=(SELECT u.id FROM users u
      WHERE u.tenant_id=p.tenant_id AND u.is_active=1 AND u.role IN ('admin','broker','salesperson')
      AND lower(trim(u.name))=lower(trim(p.owner))));
