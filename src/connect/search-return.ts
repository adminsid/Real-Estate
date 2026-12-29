export function searchReturnTarget(query: string, searchOrigin: string | null, signedInHere: boolean, role: string): string | null {
  if (!signedInHere || role !== 'client' || !searchOrigin) return null
  const requested = new URLSearchParams(query).get('returnSearch')
  if (!requested) return null
  try {
    const target = new URL(requested)
    return target.origin === searchOrigin && !target.username && !target.password ? target.href : null
  } catch {
    return null
  }
}
