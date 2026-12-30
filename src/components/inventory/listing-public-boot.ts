interface Boot {
  endpoint: string
  route: string
  createdAt: number
  data: unknown
  consumed?: boolean
}
let boot: Boot | undefined
export function readListingBoot<T>(endpoint: string): T | undefined {
  if (!boot) {
    const element = document.getElementById('listing-public-data')
    if (!element) return undefined
    try {
      boot = JSON.parse(element.textContent || '') as Boot
    } catch {
      return undefined
    }
  }
  if (
    boot.consumed ||
    boot.endpoint !== endpoint ||
    boot.route !== location.pathname + location.search ||
    Date.now() - boot.createdAt > 30000 ||
    boot.createdAt > Date.now() + 1000
  )
    return undefined
  return boot.data as T
}
export function consumeListingBoot() {
  if (boot) boot.consumed = true
}
