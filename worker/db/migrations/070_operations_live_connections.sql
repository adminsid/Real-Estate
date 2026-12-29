-- Keep collaboration state separate from canonical task fields and approvals.
CREATE TABLE operations_task_text (
  task_id TEXT PRIMARY KEY REFERENCES operations_project_tasks(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  project_id TEXT NOT NULL REFERENCES operations_projects(id) ON DELETE CASCADE,
  generation TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_operations_related_listing ON operations_projects(tenant_id,listing_id);
CREATE INDEX idx_operations_related_deal ON operations_projects(tenant_id,deal_id);
CREATE INDEX idx_operations_related_contact ON operations_projects(tenant_id,crm_contact_id);
