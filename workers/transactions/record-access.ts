/** Same listing-agent visibility used by the Deal portfolio and direct record reads. */
export async function agentListingIds(env:{INVENTORY_WORKER_URL:string;INTERNAL_API_SECRET?:string},actor:{userId:string;tenantId:string;role:string},effectiveUserId:string) {
  const response=await fetch(`${env.INVENTORY_WORKER_URL}/api/projects`,{headers:{Authorization:`Bearer ${env.INTERNAL_API_SECRET}`,'X-User-Id':actor.userId,'X-Tenant-Id':actor.tenantId,'X-User-Role':actor.role},signal:AbortSignal.timeout(10000)})
  if(!response.ok)throw new Error('Inventory ownership unavailable')
  const data=await response.json() as {listings?:Record<string,unknown>[];projects?:Record<string,unknown>[];entries?:Record<string,unknown>[]}
  return new Set((data.listings||data.projects||data.entries||[]).filter(listing=>{
    const facts=(listing.data||listing) as Record<string,unknown>
    return listing.createdBy===effectiveUserId || facts.listAgentUserId===effectiveUserId
  }).map(listing=>String(listing.id)))
}
