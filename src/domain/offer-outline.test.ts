import { describe, expect, it } from 'vitest'
import { acceptedOfferDealPatch, parseDealOutline } from './offer-outline'

describe('accepted offer to printable outline', () => {
  it('copies the fields actually saved by the offer form into the outline field names', () => {
    const offer = {
      id: 'offer-id', purchaserName: 'Buyer', purchaserAddress: '12 Buyer St', sellerName: 'Seller', sellerAddress: '34 Seller St',
      purchasePrice: 1000000, downPaymentAmount: 200000, depositReceiptAmount: 5000, mortgageAmount: 700000, cashOnClosing: 100000,
      buyerAttorneyName: 'Buyer Attorney', buyerAttorneyFirm: 'Buyer Law', buyerAttorneyPhone: '555-0100', buyerAttorneyEmail: 'buyer@example.com',
      sellerAttorneyName: 'Seller Attorney', sellerAttorneyFirm: 'Seller Law', sellerAttorneyAddress: '56 Office St',
      buyerAgentName: 'Buyer Agent', sellerAgentName: 'Listing Agent', sellerAgentTel: '555-0200',
      loanOfficerName: 'Loan Officer', loanOfficerCompany: 'Bank', loanOfficerPhone: '555-0300', loanOfficerEmail: 'loan@example.com',
      offerDate: '2026-10-12', possessionDate: '2026-12-01', closingDate: 'Within 45 days', contingencies: 'Inspection', personalProperty: 'Appliances', occupancyTerms: 'Vacant',
    }
    const patch = acceptedOfferDealPatch(offer, { status: 'lead', parties_involved: JSON.stringify({ notes: 'Keep notes', listingAgencyLicense: 'LICENSE', additionalBuyers: [{ name: 'Co-buyer' }] }) }, '2026-10-16')
    expect(patch).toMatchObject({ status: 'offer_received', offer_accepted_date: '2026-10-16', offer_date: '2026-10-12', target_close_date: '2026-12-01' })
    expect(JSON.parse(patch.parties_involved)).toMatchObject({
      buyerName: 'Buyer', buyerAddress: '12 Buyer St', sellerName: 'Seller', sellerAddress: '34 Seller St',
      sellingPrice: '1000000', depositAmount: '200000', mortgageAmount: '700000', cashAtClosing: '100000',
      buyerAttorneyName: 'Buyer Attorney', buyerAttorneyFirm: 'Buyer Law', buyerAttorneyEmail: 'buyer@example.com', buyerAttorneyPhone: '555-0100',
      sellerAttorneyName: 'Seller Attorney', sellerAttorneyFirm: 'Seller Law', sellerAttorneyAddress: '56 Office St',
      sellingAgentName: 'Buyer Agent', listingAgentName: 'Listing Agent', listingAgentCell: '555-0200',
      loanOfficerName: 'Loan Officer', financeInstitute: 'Bank', loanOfficerPhone: '555-0300', loanOfficerEmail: 'loan@example.com',
      targetClosingDate: '2026-12-01', closingTerms: 'Within 45 days', contingencies: 'Inspection', personalProperty: 'Appliances', possessionTerms: 'Vacant',
      notes: 'Keep notes', listingAgencyLicense: 'LICENSE', additionalBuyers: [{ name: 'Co-buyer' }], sourceAcceptedOfferId: 'offer-id',
    })
    expect(patch).not.toHaveProperty('price')
    expect(patch).not.toHaveProperty('actual_close_date')
  })

  it('supports older offers using attorneyName and related legacy field names', () => {
    const patch = acceptedOfferDealPatch({ attorneyName: 'Legacy Attorney', attorneyAddress: 'Office', attorneyEmail: 'law@example.com' }, { status: 'under_contract', parties_involved: { notes: 'Keep' }, offer_accepted_date: '2026-10-01' }, '2026-10-16')
    expect(JSON.parse(patch.parties_involved)).toMatchObject({ buyerAttorneyName: 'Legacy Attorney', buyerAttorneyAddress: 'Office', buyerAttorneyEmail: 'law@example.com', notes: 'Keep' })
    expect(patch).toMatchObject({ status: 'under_contract', offer_accepted_date: '2026-10-01' })
  })

  it('preserves manual details for the same person but clears stale details when the selected person changes', () => {
    const outline = { buyerName: 'Old Buyer', buyerEmail: 'old@example.com', buyerAttorneyName: 'Old Attorney', buyerAttorneyPhone: 'old-phone', buyerAttorneyNetworkId: 'old-id', sellerName: 'Same Seller', sellerPhone: 'keep-phone' }
    const result = JSON.parse(acceptedOfferDealPatch({ purchaserName: 'New Buyer', buyerAttorneyName: 'New Attorney', sellerName: 'Same Seller' }, { parties_involved: outline }, '2026-10-16').parties_involved)
    expect(result).toMatchObject({ buyerName: 'New Buyer', buyerEmail: '', buyerAttorneyName: 'New Attorney', buyerAttorneyPhone: '', buyerAttorneyNetworkId: '', sellerPhone: 'keep-phone' })
    expect(outline.buyerAttorneyNetworkId).toBe('old-id')
  })

  it('copies zero amounts, derives legacy cash at closing, and does not erase dates for empty or free-text values', () => {
    const patch = acceptedOfferDealPatch({ purchasePrice: '1,000,000', downPaymentAmount: 200000, mortgageAmount: 0, closingDate: 'Within 45 days', possessionDate: '', escrowDate: '' }, { parties_involved: { targetClosingDate: '2026-12-01' } }, '2026-10-16')
    expect(JSON.parse(patch.parties_involved)).toMatchObject({ sellingPrice: '1000000', depositAmount: '200000', mortgageAmount: '0', cashAtClosing: '800000', targetClosingDate: '2026-12-01' })
    expect(patch).not.toHaveProperty('target_close_date')
    expect(patch).not.toHaveProperty('escrow_date')
  })

  it('preserves legacy free-text notes and ignores invalid amounts', () => {
    expect(parseDealOutline('Legacy notes')).toEqual({ notes: 'Legacy notes' })
    expect(JSON.parse(acceptedOfferDealPatch({ purchasePrice: -5, mortgageAmount: 'invalid' }, { parties_involved: 'Legacy notes' }, '2026-10-16').parties_involved)).toEqual({ notes: 'Legacy notes' })
  })
})
