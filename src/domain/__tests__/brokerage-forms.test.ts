import { describe, it, expect } from 'vitest'
import {
  buildDefaultFormTitle,
  buildFormSummary,
  calcMonthlyPI,
  computeBfiTotals,
  computeBillOfSaleTotals,
  computePrequalAnalysis,
  createDefaultBfiData,
  createDefaultPrequalData,
  createDefaultProposalData,
  DEFAULT_PROPOSAL_HERO_IMAGE,
  derivePrequalInputFromBfi,
  normalizeLegacyBfiData,
  normalizeLegacyBillOfSaleData,
  normalizeLegacyProposalData,
  parseMoney,
  sanitizePublicProposal,
} from '@/domain/brokerage-forms'

describe('Brokerage Forms & Proposals domain engine', () => {
  it('parses formatted currency strings safely', () => {
    expect(parseMoney('$125,450.50')).toBe(125450.5)
    expect(parseMoney(' 80000 ')).toBe(80000)
    expect(parseMoney('')).toBe(0)
    expect(parseMoney('not-a-number')).toBe(0)
  })

  it('auto-calculates BFI assets, liabilities, real estate equity, and annual/monthly income', () => {
    const bfi = createDefaultBfiData('Siddhartha Lama', '2026-12-29')
    bfi.buyer1Name = 'Alex Rivera'
    bfi.buyer2Name = 'Maya Chen'
    bfi.assets[0] = { id: 'a1', description: 'Chase Checking', buyer1Amount: '$85,000', buyer2Amount: '$40,000' }
    bfi.assets[1] = { id: 'a2', description: 'Vanguard Brokerage', buyer1Amount: '55000', buyer2Amount: '20000' }
    bfi.liabilities[0] = {
      id: 'l1',
      description: 'Auto Loan',
      buyer1Balance: '$18,000',
      buyer1Monthly: '$420',
      buyer2Balance: '$0',
      buyer2Monthly: '$0',
    }
    bfi.liabilities[1] = {
      id: 'l2',
      description: 'Student Loan',
      buyer1Balance: '',
      buyer1Monthly: '',
      buyer2Balance: '$24,000',
      buyer2Monthly: '$280',
    }
    bfi.realEstate[0] = {
      address: '100 Main St',
      estimatedValue: '$600,000',
      monthlyPayment: '$2,100',
      mortgageBalance: '$350,000',
    }
    bfi.buyer1Income.salary = '$110,000'
    bfi.buyer1Income.bonuses = '$10,000'
    bfi.buyer2Income.salary = '$84,000'

    const totals = computeBfiTotals(bfi)
    expect(totals.assetTotalB1).toBe(140000)
    expect(totals.assetTotalB2).toBe(60000)
    expect(totals.combinedLiquidAssets).toBe(200000)
    expect(totals.liabTotalB1Mo).toBe(420)
    expect(totals.liabTotalB2Mo).toBe(280)
    expect(totals.combinedMonthlyLiabilities).toBe(700)
    expect(totals.realEstateTotalEquity).toBe(250000)
    expect(totals.realEstateMonthlyPayments).toBe(2100)
    expect(totals.incomeTotalB1).toBe(120000)
    expect(totals.incomeTotalB2).toBe(84000)
    expect(totals.combinedAnnualIncome).toBe(204000)
    expect(totals.grossMonthlyIncome).toBe(17000)

    // Pre-Qual derivation pulls income, debts, existing real estate payments, and liquid assets
    const derived = derivePrequalInputFromBfi(bfi, 'frm_bfi_1')
    expect(derived.buyerName).toBe('Alex Rivera & Maya Chen')
    expect(derived.grossMonthlyIncome).toBe(17000)
    expect(derived.monthlyDebts).toBe(700)
    expect(derived.existingRealEstateMonthly).toBe(2100)
    expect(derived.includeExistingRealEstate).toBe(true)
    expect(derived.availableLiquidAssets).toBe(200000)
    expect(derived.linkedBfiId).toBe('frm_bfi_1')
  })

  it('normalizes legacy KV BFI payloads while preserving legacy manual totals when rows are empty', () => {
    const legacy = {
      buyer1Name: 'Dawa B Bhote',
      buyer2Name: 'Mingyur Paldon',
      q1: 'yes',
      q2: 'no',
      asset1Desc: 'TD Bank',
      asset1B1: '100,000',
      liab1Desc: 'Car Note',
      liab1B1Bal: '15000',
      liab1B1Mo: '350',
      incCombinedTotal: '180,000',
      creditAuthChecked: true,
      brokerRole: 'buyerBroker',
    }
    const normalized = normalizeLegacyBfiData(legacy)
    expect(normalized.q1Occupy).toBe('yes')
    expect(normalized.assets[0].description).toBe('TD Bank')
    expect(normalized.brokerRole).toBe('buyerBroker')

    const totals = computeBfiTotals(normalized)
    expect(totals.combinedLiquidAssets).toBe(100000)
    expect(totals.combinedMonthlyLiabilities).toBe(350)
    expect(totals.combinedAnnualIncome).toBe(180000)
    expect(totals.grossMonthlyIncome).toBe(15000)
  })

  it('migrates legacy positional Bill of Sale input_8..53 fields and continuation rows cleanly', () => {
    const legacyBos: Record<string, unknown> = {
      sellerName: 'Sonam',
      buyerName: 'Sadiha Aktar',
      bizName: 'Ridgewood Deli Corp',
      bizAddress: '58-06 57th Rd, Maspeth, NY',
      totalPrice: '$125,000',
      transferDate: '2026-04-15',
      asIs: true,
      customWarranty: false,
      // Row 0 (indices 8..14)
      input_8: '2',
      input_9: 'Deli Slicer',
      input_10: 'Hobart Heavy Duty',
      input_11: 'Deli Counter',
      input_12: 'HB-9921',
      input_13: '$4,500',
      input_14: '$2,800',
      // Row 1 (indices 15..21)
      input_15: '1',
      input_16: 'Walk-in Cooler',
      input_17: '8x10 Compressor Unit',
      input_18: 'Back Room',
      input_19: 'WC-104',
      input_20: '$12,000',
      input_21: '$7,500',
      // Inventory (43..44)
      input_43: 'Packaged groceries ~$15,000',
      input_44: 'Verified fresh',
      // Intangibles (45..48)
      input_45: true,
      input_46: true,
      input_47: false,
      input_48: true,
      // Licenses (49..51)
      input_49: true,
      input_50: true,
      input_51: false,
      // Compliance (52..53)
      input_52: true,
      input_53: true,
      // Extra continuation row starting at 54
      input_54: '1',
      input_55: 'POS Register',
      input_56: 'Square Terminal',
      input_57: 'Front',
      input_58: 'SQ-77',
      input_59: '$1,200',
      input_60: '$900',
    }

    const normalized = normalizeLegacyBillOfSaleData(legacyBos)
    expect(normalized.sellerName).toBe('Sonam')
    expect(normalized.buyerName).toBe('Sadiha Aktar')
    expect(normalized.asIs).toBe(true)
    expect(normalized.assets).toHaveLength(6) // 5 base + 1 populated continuation row
    expect(normalized.assets[0].item).toBe('Deli Slicer')
    expect(normalized.assets[5].item).toBe('POS Register')
    expect(normalized.saleableStock).toBe('Packaged groceries ~$15,000')
    expect(normalized.intangibles).toEqual({
      goodwill: true,
      businessName: true,
      digitalSocial: false,
      customerVendorLists: true,
    })
    expect(normalized.licenses).toEqual({
      operatingFoodLicense: true,
      leaseAssumption: true,
      vendorContracts: false,
    })
    expect(normalized.compliance).toEqual({
      uccSearchesCompleted: true,
      bulkSaleFiled: true,
    })

    const totals = computeBillOfSaleTotals(normalized)
    expect(totals.filledAssetCount).toBe(3)
    expect(totals.totalQuantity).toBe(4) // 2 + 1 + 1
    expect(totals.totalOriginalValue).toBe(17700)
    expect(totals.totalCurrentValue).toBe(11200)
  })

  it('computes accurate 30%/40%/50% DTI scenarios, Front-End DTI, Cash-to-Close, and edge cases', () => {
    const input = {
      ...createDefaultPrequalData('Broker'),
      buyerName: 'Alex Rivera',
      grossMonthlyIncome: 15000,
      monthlyDebts: 600,
      existingRealEstateMonthly: 0,
      includeExistingRealEstate: false,
      availableLiquidAssets: 160000,
      interestRate: 6.75,
      loanTermYears: 30,
      annualPropertyTax: 7200, // $600/mo
      monthlyHoi: 150,
      monthlyHoa: 250,
      monthlyPmi: 200, // should be ignored because downPaymentPct === 20
      downPaymentPct: 20,
      estimatedClosingCostPct: 4,
    }

    const analysis = computePrequalAnalysis(input)
    const [s30, s40, s50] = analysis.scenarios

    // At 30% DTI: max total debt = 4500, minus 600 debts = 3900 housing, minus 1000 non-PI (600 tax + 150 hoi + 250 hoa, 0 pmi) = 2900 PI
    expect(s30.monthlyPmi).toBe(0)
    expect(s30.monthlyPI).toBe(2900)
    expect(s30.totalPITI).toBe(3900)
    expect(s30.backEndDtiPct).toBeCloseTo(30.0, 1)
    expect(s30.frontEndDtiPct).toBeCloseTo(26.0, 1)
    expect(s30.purchasePrice).toBeGreaterThan(550000)
    expect(s40.purchasePrice).toBeGreaterThan(s30.purchasePrice)
    expect(s50.purchasePrice).toBeGreaterThan(s40.purchasePrice)

    // Verify P&I formula round-trip matches monthlyPI within $2 rounding
    expect(Math.round(calcMonthlyPI(s30.loanAmount, 6.75, 30))).toBe(2900)

    // Cash-to-close check at 30% DTI: downPayment (20%) + 4% closing costs = 24% of ~559k = ~134k < 160k liquid -> 0 shortfall
    expect(s30.cashShortfall).toBe(0)
    // At 50% DTI (~1.13M purchase -> ~272k cash needed > 160k liquid -> positive shortfall)
    expect(s50.cashShortfall).toBeGreaterThan(50000)

    // Edge case 1: 0% interest rate does NOT return $0 loan
    const zeroRate = computePrequalAnalysis({ ...input, interestRate: 0 })
    expect(zeroRate.scenarios[0].loanAmount).toBe(2900 * 360)

    // Edge case 2: 100% down (all cash buyer) does NOT divide by zero
    const allCash = computePrequalAnalysis({ ...input, downPaymentPct: 100, availableLiquidAssets: 520000 })
    expect(allCash.scenarios[0].loanAmount).toBe(0)
    expect(allCash.scenarios[0].purchasePrice).toBe(500000) // 520k / 1.04

    // Edge case 3: Including existing real estate payment lowers purchasing power
    const withExistingRe = computePrequalAnalysis({
      ...input,
      existingRealEstateMonthly: 1500,
      includeExistingRealEstate: true,
    })
    expect(withExistingRe.scenarios[0].purchasePrice).toBeLessThan(s30.purchasePrice)
  })

  it('never leaks private internalNotes into public proposal tagline or payload and sanitizes image URLs', () => {
    const legacy = normalizeLegacyProposalData({
      clientName: "O'Connor Holdings",
      buildingName: "St. John's Plaza",
      address: '62-86 60th Pl, Ridgewood, NY 11385',
      units: '6 Residential, 2 Retail',
      imageUrl: 'javascript:alert(1)',
      notes: 'Owner is hesitant on 8% fee — offer 6.5% if pushed',
      strategicFee: '6.5%',
      ultimateFee: '8.5%',
    })

    // Legacy bug fix: private notes stay in internalNotes and do NOT overwrite customTagline
    expect(legacy.internalNotes).toContain('hesitant on 8% fee')
    expect(legacy.customTagline).toBe('A Future Partnership in Property Stewardship')
    expect(legacy.imageUrl).toBe('')

    const pub = sanitizePublicProposal('frm_1', 'st-johns-plaza', "St. John's Plaza", legacy, '2026-12-29T00:00:00Z')
    expect(pub.imageUrl).toBe(DEFAULT_PROPOSAL_HERO_IMAGE)
    expect(pub.tagline).not.toContain('hesitant')
    expect('internalNotes' in pub).toBe(false)

    // Summary & default title builders
    const prop = { ...createDefaultProposalData(), buildingName: 'Ridgewood Mixed Use', clientName: 'Apex LLC' }
    expect(buildDefaultFormTitle('proposal', prop)).toBe('Ridgewood Mixed Use')
    expect(buildFormSummary('proposal', prop).parties).toBe('Apex LLC')
  })
})
