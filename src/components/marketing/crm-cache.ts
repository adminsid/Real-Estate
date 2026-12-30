const entries = new Map<string, { data: unknown; expires: number }>()
let activeScope = ''
let revision = 0
const TTL = 45_000
export const CRM_CHANGED = 'crm-data-changed'

export function readCRMCache<T>(scope: string, url: string, now = Date.now()): T | undefined {
  if (scope !== activeScope) {
    entries.clear()
    activeScope = scope
    revision++
  }
  const key = `${scope}:${url}`
  const entry = entries.get(key)
  if (entry && entry.expires > now) return entry.data as T
  entries.delete(key)
  return undefined
}
export function writeCRMCache(scope: string, url: string, data: unknown, now = Date.now()) {
  if (scope !== activeScope) return
  const key = `${scope}:${url}`
  entries.delete(key)
  if (entries.size >= 24) entries.delete(entries.keys().next().value!)
  entries.set(key, { data, expires: now + TTL })
}
export function invalidateCRM(scope: string) {
  if (scope === activeScope) {
    entries.clear()
    revision++
  }
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(CRM_CHANGED, { detail: scope }))
}
export const crmCacheRevision = (scope: string) => (scope === activeScope ? revision : -1)
