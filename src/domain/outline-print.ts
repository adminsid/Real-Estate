export interface ClientPrintDetails {
  buyer: boolean
  seller: boolean
}
export const DEFAULT_CLIENT_PRINT_DETAILS: ClientPrintDetails = { buyer: false, seller: false }
export function clientPrintDetails(value?: Partial<ClientPrintDetails>): ClientPrintDetails {
  return { buyer: value?.buyer === true, seller: value?.seller === true }
}
/** Return a print-only projection; confidential fields are absent, never CSS-hidden. */
export function printableOutline(
  outline: Record<string, unknown>,
  options?: Partial<ClientPrintDetails>
): Record<string, unknown> {
  const result = { ...outline },
    include = clientPrintDetails(options)
  for (const side of ['buyer', 'seller'] as const) {
    if (include[side]) continue
    for (const field of ['Email', 'Phone', 'Address']) delete result[side + field]
    for (const key of [side === 'buyer' ? 'additionalBuyers' : 'additionalSellers', side + 's']) {
      const parties = result[key]
      if (Array.isArray(parties))
        result[key] = parties.map((party) =>
          party && typeof party === 'object' ? { name: party.name } : {}
        )
    }
  }
  return result
}
