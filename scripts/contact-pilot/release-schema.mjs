// Only deploy additive changes for this release. Never guess a production baseline from git.
import { readFileSync } from 'node:fs'

const migrations = [
  '069_crm_tags_and_saved_views.sql',
  '077_contact_legal_name.sql',
  '078_workspace_directory.sql',
  '079_network_companies.sql',
  '080_directory_bulk_actions.sql',
  '081_directory_source.sql',
].map((name) => {
  const sql = readFileSync(new URL('../../worker/db/migrations/' + name, import.meta.url), 'utf8')
  const objects = [
    ...sql.matchAll(
      /^CREATE (?:UNIQUE |VIRTUAL )?(TABLE|INDEX|TRIGGER) (?:IF NOT EXISTS )?(\w+)/gim,
    ),
  ].map(([, kind, id]) => kind.toLowerCase() + ':' + id)
  const columns = [...sql.matchAll(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/gim)].map(
    ([, table, column]) => table + ':' + column,
  )
  return { name, sql, parts: [...objects, ...columns] }
})

export const catalogQuery = `SELECT type || ':' || name AS part FROM sqlite_master
 WHERE type IN ('table','index','trigger')
 UNION ALL SELECT 'contacts:' || name FROM pragma_table_info('contacts')
 UNION ALL SELECT 'directory_cards:' || name FROM pragma_table_info('directory_cards')
 UNION ALL SELECT 'network_companies:' || name FROM pragma_table_info('network_companies')`

export const recordCheck = `SELECT
 (SELECT count(*) FROM contacts c LEFT JOIN directory_cards d ON d.crm_id=c.id AND d.tenant_id=c.tenant_id
 WHERE d.id IS NULL OR d.book<>'business' OR d.assigned_to IS NOT c.assigned_to) AS mismatches,
 (SELECT count(*) FROM directory_cards) AS cards,
 (SELECT count(*) FROM directory_search) AS indexed`

const required = [
  'table:users',
  'table:tenants',
  'table:contacts',
  'table:contact_activities',
  'table:user_permissions',
  'table:assistant_assignments',
  'table:listing_inquiries',
  'contacts:next_follow_up_date',
  'contacts:next_action',
  'contacts:is_archived',
  'contacts:lifecycle_stage',
  'contacts:normalized_phone',
  'contacts:qualification_status',
]

export function migrationPlan(parts, ledger = []) {
  const seen = new Set(parts)
  const missing = required.filter((item) => !seen.has(item))
  if (missing.length)
    throw Error('Production is missing earlier CRM prerequisites. Review ' + missing.join(', '))
  const pending = []
  for (const { name, parts: expected, sql } of migrations) {
    const absent = expected.filter((part) => !seen.has(part))
    if (!expected.length) throw Error('Cannot verify ' + name)
    const sameNumber = ledger.find((item) => item.startsWith(name.slice(0, 4)) && item !== name)
    if (sameNumber) throw Error('Migration number is already in use by ' + sameNumber)
    if (absent.length === 0) {
      // An older draft may use the same table names with different fields.
      const check = name.startsWith('078')
        ? [
            'directory_cards:revision',
            'directory_cards:agency_disclosure',
            'directory_cards:discrimination_disclosure',
            'directory_cards:blocked',
            'directory_cards:crm_id',
          ]
        : name.startsWith('079')
          ? [
              'network_companies:slug',
              'network_companies:normalized_name',
              'network_companies:manual_fields_json',
              'network_companies:enrichment_status',
            ]
          : []
      if (check.some((v) => !seen.has(v)))
        throw Error('Unexpected columns for ' + name + '. Check the deployed schema.')
      continue
    }
    if (absent.length !== expected.length || ledger.includes(name))
      throw Error('Partial or inconsistent migration ' + name + '. Missing ' + absent.join(', '))
    pending.push({ name, sql })
  }
  const ledgerActive = seen.has('table:d1_migrations')
  return {
    names: pending.map((p) => p.name),
    sql: pending
      .map(
        ({ name, sql }) =>
          sql.trim() +
          (ledgerActive ? "\nINSERT INTO d1_migrations(name) VALUES ('" + name + "');" : ''),
      )
      .join('\n\n'),
  }
}

export function checkProjection([check]) {
  if (
    !check ||
    check.mismatches !== 0 ||
    typeof check.cards !== 'number' ||
    check.cards !== check.indexed
  )
    throw Error('The contact projection does not match CRM. Stop before deploying Workers.')
}
