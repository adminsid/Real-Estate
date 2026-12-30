export interface DealAgent {
  id: string
  name: string
  email: string | null
  phone: string | null
  license: string | null
  address: string | null
  company: string | null
  source: 'Workspace' | 'Saved deal' | 'Network'
}
export type AgentTarget = 'sellingAgent' | 'listingAgent' | 'coSellingAgent' | 'coListingAgent'
export function dealAgentFields(target: AgentTarget, agent?: DealAgent) {
  return Object.fromEntries(
    Object.entries({
      Name: agent?.name,
      Email: agent?.email,
      Cell: agent?.phone,
      License: agent?.license,
      LicenseName: undefined,
      Address: agent?.address,
      Source: agent?.source,
      SourceId: agent?.id,
    }).map(([key, value]) => [target + key, value || ''])
  )
}
export function dedupeDealAgents(rows: DealAgent[]) {
  const result: DealAgent[] = []
  const normalize = (s: string | null) => (s || '').trim().toLowerCase()
  for (const row of rows) {
    if (!row.name?.trim() || !(row.email || row.phone || row.license)) continue
    if (row.source === 'Saved deal' && !/\S+\s+\S+/.test(row.name.trim())) continue
    const existing = result.find((a) =>
      row.license && a.license
        ? normalize(a.license) === normalize(row.license)
        : normalize(a.name) === normalize(row.name) &&
          !!row.email &&
          normalize(a.email) === normalize(row.email)
    )
    if (!existing) result.push({ ...row })
    else
      for (const key of ['email', 'phone', 'address', 'company'] as const) {
        if (!existing[key] && row[key]) existing[key] = row[key]
      }
  }
  return result.slice(0, 12)
}

/** A display-name correction keeps the selected person's imported facts. */
export function editDealAgentName<T extends Record<string, unknown>>(
  fields: T,
  target: AgentTarget,
  name: string
): T & Record<string, unknown> {
  return { ...fields, [target + 'Name']: name }
}
