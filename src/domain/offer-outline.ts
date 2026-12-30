import { isDateOnly } from './reporting-period'

export function parseDealOutline(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return { ...value }
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { ...parsed }
  } catch { /* Preserve legacy free-text outlines as notes. */ }
  return { notes: value }
}

/** An explicit sync copies offer facts while preserving unrelated outline edits. */
export function acceptedOfferDealPatch(offer: Record<string, unknown>, tx: {
  status?: string
  parties_involved?: unknown
  offer_accepted_date?: string | null
}, today: string) {
  const outline = parseDealOutline(tx.parties_involved)
  const text = (...keys: string[]) => {
    for (const key of keys) {
      const value = offer[key]
      if (typeof value === 'string' && value.trim()) return value
    }
  }
  const copyText = (target: string, ...sources: string[]) => {
    const value = text(...sources)
    if (value !== undefined) outline[target] = value.trim()
  }
  const money = (value: unknown) => {
    if (value === null || value === undefined || value === '') return undefined
    if (typeof value !== 'string' && typeof value !== 'number') return undefined
    if (typeof value === 'string' && !value.trim()) return undefined
    const amount = typeof value === 'string' ? Number(value.replace(/[$,]/g, '').trim()) : value
    return Number.isFinite(amount) && amount >= 0 ? amount : undefined
  }
  const copyMoney = (target: string, source: string) => {
    const amount = money(offer[source])
    if (amount !== undefined) outline[target] = String(amount)
  }
  const normalized = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : ''
  const clearChangedPerson = (prefix: string, name: string | undefined, fields: string[]) => {
    if (name && normalized(name) !== normalized(outline[`${prefix}Name`])) {
      for (const field of fields) outline[`${prefix}${field}`] = ''
    }
  }

  clearChangedPerson('buyer', text('purchaserName'), ['Address', 'Email', 'Phone'])
  clearChangedPerson('seller', text('sellerName'), ['Address', 'Email', 'Phone'])
  copyText('buyerName', 'purchaserName')
  copyText('buyerAddress', 'purchaserAddress')
  copyText('buyerEmail', 'purchaserEmail')
  copyText('buyerPhone', 'purchaserPhone')
  for (const field of ['Name', 'Address', 'Email', 'Phone']) copyText(`seller${field}`, `seller${field}`)

  for (const side of ['buyer', 'seller']) {
    const prefix = `${side}Attorney`
    const sources = (field: string) => side === 'buyer' ? [`${prefix}${field}`, `attorney${field}`] : [`${prefix}${field}`]
    clearChangedPerson(prefix, text(...sources('Name')), ['Firm', 'Address', 'Email', 'Phone', 'Fax', 'NetworkId'])
    for (const field of ['Name', 'Firm', 'Address', 'Email', 'Phone', 'Fax']) copyText(`${prefix}${field}`, ...sources(field))
  }
  clearChangedPerson('sellingAgent', text('buyerAgentName'), ['Cell', 'Email', 'Address', 'License'])
  clearChangedPerson('listingAgent', text('sellerAgentName'), ['Cell', 'Email', 'Address', 'License'])
  for (const [target, source] of [
    ['sellingAgentName', 'buyerAgentName'], ['listingAgentName', 'sellerAgentName'], ['listingAgentCell', 'sellerAgentTel'],
    ['loanOfficerName', 'loanOfficerName'], ['loanOfficerPhone', 'loanOfficerPhone'], ['loanOfficerEmail', 'loanOfficerEmail'],
    ['financeInstitute', 'loanOfficerCompany'], ['mortgageOfficerAddress', 'loanOfficerAddress'],
    ['closingTerms', 'closingDate'], ['contingencies', 'contingencies'], ['personalProperty', 'personalProperty'], ['possessionTerms', 'occupancyTerms'],
  ]) copyText(target, source)
  copyMoney('sellingPrice', 'purchasePrice')
  // Receipt on account is memo-only; cash on signing is the contract deposit.
  copyMoney('depositAmount', 'downPaymentAmount')
  copyMoney('mortgageAmount', 'mortgageAmount')
  copyMoney('cashAtClosing', 'cashOnClosing')
  if (money(offer.cashOnClosing) === undefined) {
    const price = money(offer.purchasePrice)
    const deposit = money(offer.downPaymentAmount)
    const mortgage = money(offer.mortgageAmount)
    if (price !== undefined && deposit !== undefined && mortgage !== undefined && price >= deposit + mortgage) {
      outline.cashAtClosing = String(price - deposit - mortgage)
    }
  }

  const dates: Record<string, string> = {}
  for (const [target, source] of [
    ['offer_date', 'offerDate'], ['pending_date', 'offerDate'], ['home_inspection_date', 'inspectionDate'], ['inspection_deadline', 'inspectionDeadline'],
    ['appraisal_date', 'appraisalDeadline'], ['possession_date', 'possessionDate'], ['escrow_date', 'escrowDate'],
  ]) if (isDateOnly(offer[source])) dates[target] = offer[source]
  const targetClosingDate = [offer.possessionDate, offer.closingDate].find(isDateOnly)
  if (targetClosingDate) {
    outline.targetClosingDate = targetClosingDate
    dates.target_close_date = targetClosingDate
  }
  if (isDateOnly(offer.mortgageContingencyDate)) outline.mortgageContingencyDate = offer.mortgageContingencyDate
  outline.sourceAcceptedOfferId = offer.id
  return {
    status: tx.status === 'lead' ? 'offer_received' : tx.status,
    offer_accepted_date: tx.offer_accepted_date || today,
    ...dates,
    parties_involved: JSON.stringify(outline),
  }
}
