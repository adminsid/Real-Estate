export type BrokerageFormType = 'bfi' | 'bill_of_sale' | 'prequal' | 'proposal'
export type BrokerageFormStatus = 'draft' | 'final' | 'published' | 'archived'
export type BrokerageFormVisibility = 'private' | 'brokerage'

export interface BrokerageFormTypeMeta {
  type: BrokerageFormType
  label: string
  shortLabel: string
  description: string
  badgeClass: string
  newRoute: string
  editRoutePrefix: string
}

export const BROKERAGE_FORM_TYPES: Record<BrokerageFormType, BrokerageFormTypeMeta> = {
  bfi: {
    type: 'bfi',
    label: "Buyer's Financial Information (BFI)",
    shortLabel: 'NY BFI',
    description: 'New York buyer financial statement covering assets, liabilities, employment, income, and credit authorization.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    newRoute: '/forms/bfi',
    editRoutePrefix: '/forms/bfi/',
  },
  prequal: {
    type: 'prequal',
    label: 'Buyer Pre-Qualification Analysis',
    shortLabel: 'Pre-Qual',
    description: '30% / 40% / 50% DTI purchasing power calculator with cash-to-close check and print-ready summary.',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    newRoute: '/forms/prequal',
    editRoutePrefix: '/forms/prequal/',
  },
  bill_of_sale: {
    type: 'bill_of_sale',
    label: 'Bill of Sale — Schedule of Assets',
    shortLabel: 'Bill of Sale',
    description: 'Business & asset transfer Bill of Sale with Exhibit A asset schedule, intangibles, licenses, and NY bulk sale compliance.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    newRoute: '/forms/bill-of-sale',
    editRoutePrefix: '/forms/bill-of-sale/',
  },
  proposal: {
    type: 'proposal',
    label: 'Property Management Proposal',
    shortLabel: 'PAPM Proposal',
    description: 'Interactive 3-tier Prime America Property Management proposal with publishable client link and response capture.',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    newRoute: '/forms/proposals/new',
    editRoutePrefix: '/forms/proposals/',
  },
}

// ── Money Parsing & Formatting ──────────────────────────────────────────────

export function parseMoney(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }
  if (typeof value !== 'string') return 0
  const cleaned = value.replace(/[$,\s]/g, '').trim()
  if (!cleaned) return 0
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : 0
}

export function formatCurrency(amount: number, opts?: { decimals?: number }): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const decimals = opts?.decimals ?? 0
  const absFormatted = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  return safe < 0 ? `-$${absFormatted}` : `$${absFormatted}`
}

export function sanitizeHttpUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return ''
  } catch {
    return ''
  }
}

export function generateProposalSlug(buildingName: string): string {
  const base = (buildingName || 'property-proposal')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 48) || 'property-proposal'
  const suffix = Math.random().toString(36).slice(2, 6)
  return `${base}-${suffix}`
}

// ── 1. BFI (Buyer's Financial Information) ──────────────────────────────────

export type YesNoValue = '' | 'yes' | 'no'
export type BrokerRoleValue = '' | 'sellerBroker' | 'buyerBroker' | 'dualAgent'

export interface BfiAssetRow {
  id: string
  description: string
  buyer1Amount: string
  buyer2Amount: string
}

export interface BfiLiabilityRow {
  id: string
  description: string
  buyer1Balance: string
  buyer1Monthly: string
  buyer2Balance: string
  buyer2Monthly: string
}

export interface BfiRealEstateOwned {
  address: string
  estimatedValue: string
  monthlyPayment: string
  mortgageBalance: string
}

export interface BfiEmployment {
  currentEmployer: string
  currentAddress: string
  currentOccupation: string
  currentYears: string
  priorEmployer: string
  priorAddress: string
  priorOccupation: string
  priorYears: string
}

export interface BfiIncome {
  salary: string
  overtime: string
  bonuses: string
  commissions: string
  dividends: string
  interest: string
  otherAmount: string
}

export interface BfiFormData {
  buyer1Name: string
  buyer1Address: string
  buyer1Phone: string
  buyer1Email: string
  buyer2Name: string
  buyer2Address: string
  buyer2Phone: string
  buyer2Email: string
  q1Occupy: YesNoValue
  q2CreditEvents: YesNoValue
  q2Explain: string
  q3OtherSource: YesNoValue
  q3Explain: string
  q4SupportOrder: YesNoValue
  q4Explain: string
  q5Arrearages: YesNoValue
  q5Explain: string
  assets: BfiAssetRow[]
  liabilities: BfiLiabilityRow[]
  realEstate: [BfiRealEstateOwned, BfiRealEstateOwned]
  buyer1Employment: BfiEmployment
  buyer2Employment: BfiEmployment
  buyer1Income: BfiIncome
  buyer2Income: BfiIncome
  otherIncomeDescription: string
  additionalInfo: string
  creditAuthChecked: boolean
  brokerName: string
  brokerRole: BrokerRoleValue
  buyer1SigName: string
  buyer1SigDate: string
  buyer2SigName: string
  buyer2SigDate: string
  preparedBy: string
  licenseNum: string
  datePrepared: string
  // Optional manual override preservation for legacy imports where rows were blank
  legacyAssetTotalB1?: string
  legacyAssetTotalB2?: string
  legacyLiabTotalB1Bal?: string
  legacyLiabTotalB1Mo?: string
  legacyLiabTotalB2Bal?: string
  legacyLiabTotalB2Mo?: string
  legacyIncTotalB1?: string
  legacyIncTotalB2?: string
  legacyIncCombinedTotal?: string
}

export interface BfiTotals {
  assetTotalB1: number
  assetTotalB2: number
  combinedLiquidAssets: number
  liabTotalB1Bal: number
  liabTotalB1Mo: number
  liabTotalB2Bal: number
  liabTotalB2Mo: number
  combinedLiabilityBalance: number
  combinedMonthlyLiabilities: number
  realEstateTotalValue: number
  realEstateTotalMortgage: number
  realEstateTotalEquity: number
  realEstateMonthlyPayments: number
  incomeTotalB1: number
  incomeTotalB2: number
  combinedAnnualIncome: number
  grossMonthlyIncome: number
}

function emptyEmployment(): BfiEmployment {
  return {
    currentEmployer: '',
    currentAddress: '',
    currentOccupation: '',
    currentYears: '',
    priorEmployer: '',
    priorAddress: '',
    priorOccupation: '',
    priorYears: '',
  }
}

function emptyIncome(): BfiIncome {
  return {
    salary: '',
    overtime: '',
    bonuses: '',
    commissions: '',
    dividends: '',
    interest: '',
    otherAmount: '',
  }
}

function emptyRealEstate(): BfiRealEstateOwned {
  return {
    address: '',
    estimatedValue: '',
    monthlyPayment: '',
    mortgageBalance: '',
  }
}

export function createDefaultBfiData(preparedBy = '', todayIso?: string): BfiFormData {
  const datePrepared = todayIso || new Date().toISOString().slice(0, 10)
  return {
    buyer1Name: '',
    buyer1Address: '',
    buyer1Phone: '',
    buyer1Email: '',
    buyer2Name: '',
    buyer2Address: '',
    buyer2Phone: '',
    buyer2Email: '',
    q1Occupy: '',
    q2CreditEvents: '',
    q2Explain: '',
    q3OtherSource: '',
    q3Explain: '',
    q4SupportOrder: '',
    q4Explain: '',
    q5Arrearages: '',
    q5Explain: '',
    assets: Array.from({ length: 5 }, (_, i) => ({
      id: `asset-${i + 1}`,
      description: '',
      buyer1Amount: '',
      buyer2Amount: '',
    })),
    liabilities: Array.from({ length: 5 }, (_, i) => ({
      id: `liab-${i + 1}`,
      description: '',
      buyer1Balance: '',
      buyer1Monthly: '',
      buyer2Balance: '',
      buyer2Monthly: '',
    })),
    realEstate: [emptyRealEstate(), emptyRealEstate()],
    buyer1Employment: emptyEmployment(),
    buyer2Employment: emptyEmployment(),
    buyer1Income: emptyIncome(),
    buyer2Income: emptyIncome(),
    otherIncomeDescription: '',
    additionalInfo: '',
    creditAuthChecked: false,
    brokerName: 'Prime America Real Estate, Inc.',
    brokerRole: '',
    buyer1SigName: '',
    buyer1SigDate: '',
    buyer2SigName: '',
    buyer2SigDate: '',
    preparedBy,
    licenseNum: '',
    datePrepared,
  }
}

export function computeBfiTotals(data: BfiFormData): BfiTotals {
  const rowAssetB1 = data.assets.reduce((sum, r) => sum + Math.max(0, parseMoney(r.buyer1Amount)), 0)
  const rowAssetB2 = data.assets.reduce((sum, r) => sum + Math.max(0, parseMoney(r.buyer2Amount)), 0)
  const assetTotalB1 = rowAssetB1 > 0 ? rowAssetB1 : Math.max(0, parseMoney(data.legacyAssetTotalB1))
  const assetTotalB2 = rowAssetB2 > 0 ? rowAssetB2 : Math.max(0, parseMoney(data.legacyAssetTotalB2))

  const rowLiabB1Bal = data.liabilities.reduce((sum, r) => sum + Math.max(0, parseMoney(r.buyer1Balance)), 0)
  const rowLiabB1Mo = data.liabilities.reduce((sum, r) => sum + Math.max(0, parseMoney(r.buyer1Monthly)), 0)
  const rowLiabB2Bal = data.liabilities.reduce((sum, r) => sum + Math.max(0, parseMoney(r.buyer2Balance)), 0)
  const rowLiabB2Mo = data.liabilities.reduce((sum, r) => sum + Math.max(0, parseMoney(r.buyer2Monthly)), 0)

  const liabTotalB1Bal = rowLiabB1Bal > 0 ? rowLiabB1Bal : Math.max(0, parseMoney(data.legacyLiabTotalB1Bal))
  const liabTotalB1Mo = rowLiabB1Mo > 0 ? rowLiabB1Mo : Math.max(0, parseMoney(data.legacyLiabTotalB1Mo))
  const liabTotalB2Bal = rowLiabB2Bal > 0 ? rowLiabB2Bal : Math.max(0, parseMoney(data.legacyLiabTotalB2Bal))
  const liabTotalB2Mo = rowLiabB2Mo > 0 ? rowLiabB2Mo : Math.max(0, parseMoney(data.legacyLiabTotalB2Mo))

  const realEstateTotalValue = data.realEstate.reduce((sum, p) => sum + Math.max(0, parseMoney(p.estimatedValue)), 0)
  const realEstateTotalMortgage = data.realEstate.reduce((sum, p) => sum + Math.max(0, parseMoney(p.mortgageBalance)), 0)
  const realEstateMonthlyPayments = data.realEstate.reduce((sum, p) => sum + Math.max(0, parseMoney(p.monthlyPayment)), 0)

  const sumIncome = (inc: BfiIncome) =>
    Math.max(0, parseMoney(inc.salary)) +
    Math.max(0, parseMoney(inc.overtime)) +
    Math.max(0, parseMoney(inc.bonuses)) +
    Math.max(0, parseMoney(inc.commissions)) +
    Math.max(0, parseMoney(inc.dividends)) +
    Math.max(0, parseMoney(inc.interest)) +
    Math.max(0, parseMoney(inc.otherAmount))

  const rowIncB1 = sumIncome(data.buyer1Income)
  const rowIncB2 = sumIncome(data.buyer2Income)
  const incomeTotalB1 = rowIncB1 > 0 ? rowIncB1 : Math.max(0, parseMoney(data.legacyIncTotalB1))
  const incomeTotalB2 = rowIncB2 > 0 ? rowIncB2 : Math.max(0, parseMoney(data.legacyIncTotalB2))
  const summedAnnual = incomeTotalB1 + incomeTotalB2
  const combinedAnnualIncome =
    summedAnnual > 0 ? summedAnnual : Math.max(0, parseMoney(data.legacyIncCombinedTotal))

  return {
    assetTotalB1,
    assetTotalB2,
    combinedLiquidAssets: assetTotalB1 + assetTotalB2,
    liabTotalB1Bal,
    liabTotalB1Mo,
    liabTotalB2Bal,
    liabTotalB2Mo,
    combinedLiabilityBalance: liabTotalB1Bal + liabTotalB2Bal,
    combinedMonthlyLiabilities: liabTotalB1Mo + liabTotalB2Mo,
    realEstateTotalValue,
    realEstateTotalMortgage,
    realEstateTotalEquity: realEstateTotalValue - realEstateTotalMortgage,
    realEstateMonthlyPayments,
    incomeTotalB1,
    incomeTotalB2,
    combinedAnnualIncome,
    grossMonthlyIncome: combinedAnnualIncome / 12,
  }
}

export function normalizeLegacyBfiData(raw: Record<string, unknown>): BfiFormData {
  // Already in normalized format
  if (Array.isArray(raw.assets) && Array.isArray(raw.liabilities) && raw.buyer1Income) {
    const base = createDefaultBfiData()
    return {
      ...base,
      ...(raw as Partial<BfiFormData>),
      assets: (raw.assets as BfiAssetRow[]).length ? (raw.assets as BfiAssetRow[]) : base.assets,
      liabilities: (raw.liabilities as BfiLiabilityRow[]).length
        ? (raw.liabilities as BfiLiabilityRow[])
        : base.liabilities,
      realEstate: Array.isArray(raw.realEstate) && raw.realEstate.length === 2
        ? (raw.realEstate as [BfiRealEstateOwned, BfiRealEstateOwned])
        : base.realEstate,
      buyer1Employment: { ...base.buyer1Employment, ...(raw.buyer1Employment as Partial<BfiEmployment>) },
      buyer2Employment: { ...base.buyer2Employment, ...(raw.buyer2Employment as Partial<BfiEmployment>) },
      buyer1Income: { ...base.buyer1Income, ...(raw.buyer1Income as Partial<BfiIncome>) },
      buyer2Income: { ...base.buyer2Income, ...(raw.buyer2Income as Partial<BfiIncome>) },
    }
  }

  const str = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '')
  const yesNo = (key: string): YesNoValue => {
    const v = str(key).toLowerCase()
    return v === 'yes' || v === 'no' ? v : ''
  }
  const roleVal = str('brokerRole')
  const brokerRole: BrokerRoleValue =
    roleVal === 'sellerBroker' || roleVal === 'buyerBroker' || roleVal === 'dualAgent' ? roleVal : ''

  const assets: BfiAssetRow[] = [1, 2, 3, 4, 5].map((i) => ({
    id: `asset-${i}`,
    description: str(`asset${i}Desc`),
    buyer1Amount: str(`asset${i}B1`),
    buyer2Amount: str(`asset${i}B2`),
  }))

  const liabilities: BfiLiabilityRow[] = [1, 2, 3, 4, 5].map((i) => ({
    id: `liab-${i}`,
    description: str(`liab${i}Desc`),
    buyer1Balance: str(`liab${i}B1Bal`),
    buyer1Monthly: str(`liab${i}B1Mo`),
    buyer2Balance: str(`liab${i}B2Bal`),
    buyer2Monthly: str(`liab${i}B2Mo`),
  }))

  return {
    buyer1Name: str('buyer1Name'),
    buyer1Address: str('buyer1Address'),
    buyer1Phone: str('buyer1Phone'),
    buyer1Email: str('buyer1Email'),
    buyer2Name: str('buyer2Name'),
    buyer2Address: str('buyer2Address'),
    buyer2Phone: str('buyer2Phone'),
    buyer2Email: str('buyer2Email'),
    q1Occupy: yesNo('q1'),
    q2CreditEvents: yesNo('q2'),
    q2Explain: str('q2Explain'),
    q3OtherSource: yesNo('q3'),
    q3Explain: str('q3Explain'),
    q4SupportOrder: yesNo('q4'),
    q4Explain: str('q4Explain'),
    q5Arrearages: yesNo('q5'),
    q5Explain: str('q5Explain'),
    assets,
    liabilities,
    realEstate: [
      {
        address: str('re1Address'),
        estimatedValue: str('re1Value'),
        monthlyPayment: str('re1MoPayment'),
        mortgageBalance: str('re1MortBal'),
      },
      {
        address: str('re2Address'),
        estimatedValue: str('re2Value'),
        monthlyPayment: str('re2MoPayment'),
        mortgageBalance: str('re2MortBal'),
      },
    ],
    buyer1Employment: {
      currentEmployer: str('b1Employer'),
      currentAddress: str('b1EmpAddress'),
      currentOccupation: str('b1Occupation'),
      currentYears: str('b1YearsJob'),
      priorEmployer: str('b1PriorEmployer'),
      priorAddress: str('b1PriorAddress'),
      priorOccupation: str('b1PriorOccupation'),
      priorYears: str('b1PriorYears'),
    },
    buyer2Employment: {
      currentEmployer: str('b2Employer'),
      currentAddress: str('b2EmpAddress'),
      currentOccupation: str('b2Occupation'),
      currentYears: str('b2YearsJob'),
      priorEmployer: str('b2PriorEmployer'),
      priorAddress: str('b2PriorAddress'),
      priorOccupation: str('b2PriorOccupation'),
      priorYears: str('b2PriorYears'),
    },
    buyer1Income: {
      salary: str('inc1B1Salary'),
      overtime: str('inc1B1OT'),
      bonuses: str('inc1B1Bonus'),
      commissions: str('inc1B1Comm'),
      dividends: str('inc1B1Div'),
      interest: str('inc1B1Int'),
      otherAmount: str('inc1B1Other'),
    },
    buyer2Income: {
      salary: str('inc1B2Salary'),
      overtime: str('inc1B2OT'),
      bonuses: str('inc1B2Bonus'),
      commissions: str('inc1B2Comm'),
      dividends: str('inc1B2Div'),
      interest: str('inc1B2Int'),
      otherAmount: str('inc1B2Other'),
    },
    otherIncomeDescription: str('inc1B1OtherDesc'),
    additionalInfo: str('additionalInfo'),
    creditAuthChecked: Boolean(raw.creditAuthChecked),
    brokerName: str('brokerName') || 'Prime America Real Estate, Inc.',
    brokerRole,
    buyer1SigName: str('buyer1SigName'),
    buyer1SigDate: str('buyer1SigDate'),
    buyer2SigName: str('buyer2SigName'),
    buyer2SigDate: str('buyer2SigDate'),
    preparedBy: str('preparedBy'),
    licenseNum: str('licenseNum'),
    datePrepared: str('datePrepared') || new Date().toISOString().slice(0, 10),
    legacyAssetTotalB1: str('assetTotalB1') || undefined,
    legacyAssetTotalB2: str('assetTotalB2') || undefined,
    legacyLiabTotalB1Bal: str('liabTotalB1Bal') || undefined,
    legacyLiabTotalB1Mo: str('liabTotalB1Mo') || undefined,
    legacyLiabTotalB2Bal: str('liabTotalB2Bal') || undefined,
    legacyLiabTotalB2Mo: str('liabTotalB2Mo') || undefined,
    legacyIncTotalB1: str('incTotalB1') || undefined,
    legacyIncTotalB2: str('incTotalB2') || undefined,
    legacyIncCombinedTotal: str('incCombinedTotal') || undefined,
  }
}

// ── 2. Bill of Sale — Schedule of Assets ────────────────────────────────────

export interface BillOfSaleAssetRow {
  id: string
  qty: string
  item: string
  description: string
  location: string
  serialNumber: string
  originalValue: string
  currentValue: string
}

export interface BillOfSaleFormData {
  sellerName: string
  buyerName: string
  bizName: string
  bizAddress: string
  totalPrice: string
  transferDate: string
  asIs: boolean
  customWarranty: boolean
  assets: BillOfSaleAssetRow[]
  saleableStock: string
  perishablesInfo: string
  intangibles: {
    goodwill: boolean
    businessName: boolean
    digitalSocial: boolean
    customerVendorLists: boolean
  }
  licenses: {
    operatingFoodLicense: boolean
    leaseAssumption: boolean
    vendorContracts: boolean
  }
  compliance: {
    uccSearchesCompleted: boolean
    bulkSaleFiled: boolean
  }
  additionalNotes: string
}

export interface BillOfSaleTotals {
  filledAssetCount: number
  totalQuantity: number
  totalOriginalValue: number
  totalCurrentValue: number
}

export function createDefaultBillOfSaleData(): BillOfSaleFormData {
  return {
    sellerName: '',
    buyerName: '',
    bizName: '',
    bizAddress: '',
    totalPrice: '',
    transferDate: '',
    asIs: true,
    customWarranty: false,
    assets: Array.from({ length: 5 }, (_, i) => ({
      id: `bos-asset-${i + 1}`,
      qty: i === 0 ? '1' : '',
      item: '',
      description: '',
      location: '',
      serialNumber: '',
      originalValue: '',
      currentValue: '',
    })),
    saleableStock: '',
    perishablesInfo: '',
    intangibles: {
      goodwill: false,
      businessName: false,
      digitalSocial: false,
      customerVendorLists: false,
    },
    licenses: {
      operatingFoodLicense: false,
      leaseAssumption: false,
      vendorContracts: false,
    },
    compliance: {
      uccSearchesCompleted: false,
      bulkSaleFiled: false,
    },
    additionalNotes: '',
  }
}

export function computeBillOfSaleTotals(data: BillOfSaleFormData): BillOfSaleTotals {
  let filledAssetCount = 0
  let totalQuantity = 0
  let totalOriginalValue = 0
  let totalCurrentValue = 0

  for (const row of data.assets) {
    const hasContent =
      row.item.trim() ||
      row.description.trim() ||
      row.serialNumber.trim() ||
      parseMoney(row.originalValue) > 0 ||
      parseMoney(row.currentValue) > 0
    if (hasContent) {
      filledAssetCount += 1
      const qty = parseFloat(row.qty)
      totalQuantity += Number.isFinite(qty) && qty > 0 ? qty : 1
    }
    totalOriginalValue += Math.max(0, parseMoney(row.originalValue))
    totalCurrentValue += Math.max(0, parseMoney(row.currentValue))
  }

  return {
    filledAssetCount,
    totalQuantity,
    totalOriginalValue,
    totalCurrentValue,
  }
}

export function normalizeLegacyBillOfSaleData(raw: Record<string, unknown>): BillOfSaleFormData {
  // Already normalized
  if (Array.isArray(raw.assets) && raw.intangibles && raw.licenses && raw.compliance) {
    const base = createDefaultBillOfSaleData()
    return {
      ...base,
      ...(raw as Partial<BillOfSaleFormData>),
      assets: (raw.assets as BillOfSaleAssetRow[]).length ? (raw.assets as BillOfSaleAssetRow[]) : base.assets,
      intangibles: { ...base.intangibles, ...(raw.intangibles as Partial<BillOfSaleFormData['intangibles']>) },
      licenses: { ...base.licenses, ...(raw.licenses as Partial<BillOfSaleFormData['licenses']>) },
      compliance: { ...base.compliance, ...(raw.compliance as Partial<BillOfSaleFormData['compliance']>) },
    }
  }

  const str = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '')
  const bool = (key: string) => Boolean(raw[key])

  // Exact positional mapping from legacy billOfSale.js:
  // 0..7 named fields, 8..42 = 5 base asset rows (7 cols each),
  // 43..44 = inventory, 45..48 = intangibles, 49..51 = licenses, 52..53 = compliance,
  // 54+ = supplemental Exhibit A continuation rows (7 cols each).
  const assets: BillOfSaleAssetRow[] = []
  for (let rowIdx = 0; rowIdx < 5; rowIdx++) {
    const base = 8 + rowIdx * 7
    assets.push({
      id: `bos-asset-${rowIdx + 1}`,
      qty: str(`input_${base}`),
      item: str(`input_${base + 1}`),
      description: str(`input_${base + 2}`),
      location: str(`input_${base + 3}`),
      serialNumber: str(`input_${base + 4}`),
      originalValue: str(`input_${base + 5}`),
      currentValue: str(`input_${base + 6}`),
    })
  }

  // Extract any extra continuation rows (indices >= 54) that contain values
  const maxIdx = Object.keys(raw)
    .filter((k) => k.startsWith('input_'))
    .reduce((max, k) => {
      const n = Number(k.slice(6))
      return Number.isFinite(n) && n > max ? n : max
    }, 53)

  for (let base = 54; base <= maxIdx; base += 7) {
    const row: BillOfSaleAssetRow = {
      id: `bos-asset-ext-${base}`,
      qty: str(`input_${base}`),
      item: str(`input_${base + 1}`),
      description: str(`input_${base + 2}`),
      location: str(`input_${base + 3}`),
      serialNumber: str(`input_${base + 4}`),
      originalValue: str(`input_${base + 5}`),
      currentValue: str(`input_${base + 6}`),
    }
    if (
      row.qty ||
      row.item ||
      row.description ||
      row.location ||
      row.serialNumber ||
      row.originalValue ||
      row.currentValue
    ) {
      assets.push(row)
    }
  }

  return {
    sellerName: str('sellerName'),
    buyerName: str('buyerName'),
    bizName: str('bizName'),
    bizAddress: str('bizAddress'),
    totalPrice: str('totalPrice'),
    transferDate: str('transferDate'),
    asIs: bool('asIs'),
    customWarranty: bool('customWarranty'),
    assets,
    saleableStock: str('input_43'),
    perishablesInfo: str('input_44'),
    intangibles: {
      goodwill: bool('input_45'),
      businessName: bool('input_46'),
      digitalSocial: bool('input_47'),
      customerVendorLists: bool('input_48'),
    },
    licenses: {
      operatingFoodLicense: bool('input_49'),
      leaseAssumption: bool('input_50'),
      vendorContracts: bool('input_51'),
    },
    compliance: {
      uccSearchesCompleted: bool('input_52'),
      bulkSaleFiled: bool('input_53'),
    },
    additionalNotes: '',
  }
}

// ── 3. Buyer Pre-Qualification Calculator ───────────────────────────────────

export type LoanProgramId = 'Conventional20' | 'Conventional10' | 'Conventional5' | 'FHA' | 'VA'

export interface LoanProgramPreset {
  id: LoanProgramId
  label: string
  shortName: string
  downPaymentPct: number
  suggestedPmiMonthly: number
  note: string
}

export const LOAN_PROGRAM_PRESETS: LoanProgramPreset[] = [
  { id: 'Conventional20', label: 'Conventional 20%', shortName: 'Conventional', downPaymentPct: 20, suggestedPmiMonthly: 0, note: 'No PMI · Best conventional pricing' },
  { id: 'Conventional10', label: 'Conventional 10%', shortName: 'Conventional', downPaymentPct: 10, suggestedPmiMonthly: 150, note: 'PMI required until 20% equity' },
  { id: 'Conventional5', label: 'Conventional 5%', shortName: 'Conventional', downPaymentPct: 5, suggestedPmiMonthly: 225, note: 'Low-down conventional with PMI' },
  { id: 'FHA', label: 'FHA 3.5%', shortName: 'FHA', downPaymentPct: 3.5, suggestedPmiMonthly: 250, note: 'Flexible DTI up to ~50% with MIP' },
  { id: 'VA', label: 'VA / USDA 0%', shortName: 'VA / USDA', downPaymentPct: 0, suggestedPmiMonthly: 0, note: '0% down for eligible buyers' },
]

export interface PrequalFormData {
  buyerName: string
  linkedBfiId?: string | null
  grossMonthlyIncome: number
  monthlyDebts: number
  existingRealEstateMonthly: number
  includeExistingRealEstate: boolean
  availableLiquidAssets: number
  interestRate: number
  loanTermYears: number
  annualPropertyTax: number
  monthlyHoi: number
  monthlyHoa: number
  monthlyPmi: number
  loanProgram: LoanProgramId
  downPaymentPct: number
  estimatedClosingCostPct: number
  brokerNotes: string
  preparedBy: string
  datePrepared: string
}

export interface PrequalScenarioResult {
  targetDtiPct: number
  tier: 'affordable' | 'moderate' | 'maximum'
  label: string
  guidance: string
  purchasePrice: number
  loanAmount: number
  downPayment: number
  estimatedClosingCosts: number
  totalCashNeeded: number
  monthlyPI: number
  monthlyTax: number
  monthlyHoi: number
  monthlyHoa: number
  monthlyPmi: number
  totalPITI: number
  frontEndDtiPct: number
  backEndDtiPct: number
  cashShortfall: number | null // null when availableLiquidAssets <= 0 (not provided)
  isAffordableWithCurrentDebts: boolean
}

export interface PrequalAnalysis {
  effectiveMonthlyDebts: number
  monthlyTax: number
  scenarios: [PrequalScenarioResult, PrequalScenarioResult, PrequalScenarioResult]
}

export function createDefaultPrequalData(preparedBy = '', todayIso?: string): PrequalFormData {
  return {
    buyerName: '',
    linkedBfiId: null,
    grossMonthlyIncome: 0,
    monthlyDebts: 0,
    existingRealEstateMonthly: 0,
    includeExistingRealEstate: false,
    availableLiquidAssets: 0,
    interestRate: 6.75,
    loanTermYears: 30,
    annualPropertyTax: 6000,
    monthlyHoi: 150,
    monthlyHoa: 0,
    monthlyPmi: 0,
    loanProgram: 'Conventional20',
    downPaymentPct: 20,
    estimatedClosingCostPct: 4,
    brokerNotes: '',
    preparedBy,
    datePrepared: todayIso || new Date().toISOString().slice(0, 10),
  }
}

export function derivePrequalInputFromBfi(
  bfi: BfiFormData,
  linkedBfiId?: string | null,
  preparedBy = '',
): PrequalFormData {
  const totals = computeBfiTotals(bfi)
  const buyerName = [bfi.buyer1Name, bfi.buyer2Name]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' & ')

  return {
    ...createDefaultPrequalData(preparedBy || bfi.preparedBy),
    buyerName,
    linkedBfiId: linkedBfiId ?? null,
    grossMonthlyIncome: Math.round(totals.grossMonthlyIncome),
    monthlyDebts: Math.round(totals.combinedMonthlyLiabilities),
    existingRealEstateMonthly: Math.round(totals.realEstateMonthlyPayments),
    includeExistingRealEstate: totals.realEstateMonthlyPayments > 0,
    availableLiquidAssets: Math.round(totals.combinedLiquidAssets),
  }
}

export function calcMonthlyPI(loanAmount: number, annualRatePct: number, termYears: number): number {
  if (loanAmount <= 0 || termYears <= 0) return 0
  const n = termYears * 12
  if (annualRatePct <= 0) {
    return loanAmount / n
  }
  const r = annualRatePct / 100 / 12
  const factor = Math.pow(1 + r, n)
  return (loanAmount * (r * factor)) / (factor - 1)
}

export function computePrequalScenario(
  input: PrequalFormData,
  targetDtiPct: number,
  tier: PrequalScenarioResult['tier'],
  label: string,
  guidance: string,
): PrequalScenarioResult {
  const gmi = Math.max(0, Number(input.grossMonthlyIncome) || 0)
  const baseDebts = Math.max(0, Number(input.monthlyDebts) || 0)
  const reDebts = input.includeExistingRealEstate
    ? Math.max(0, Number(input.existingRealEstateMonthly) || 0)
    : 0
  const totalExistingDebts = baseDebts + reDebts
  const rate = Math.max(0, Number(input.interestRate) || 0)
  const termYears = Math.max(1, Number(input.loanTermYears) || 30)
  const monthlyTax = Math.max(0, Number(input.annualPropertyTax) || 0) / 12
  const monthlyHoi = Math.max(0, Number(input.monthlyHoi) || 0)
  const monthlyHoa = Math.max(0, Number(input.monthlyHoa) || 0)
  const dpPct = Math.min(100, Math.max(0, Number(input.downPaymentPct) || 0))
  const monthlyPmi = dpPct >= 20 ? 0 : Math.max(0, Number(input.monthlyPmi) || 0)
  const closingPct = Math.min(15, Math.max(0, Number(input.estimatedClosingCostPct) || 0))
  const liquidAssets = Math.max(0, Number(input.availableLiquidAssets) || 0)

  const maxTotalDebt = gmi * (targetDtiPct / 100)
  const maxHousing = Math.max(0, maxTotalDebt - totalExistingDebts)
  const nonPI = monthlyTax + monthlyHoi + monthlyHoa + monthlyPmi
  const maxPI = Math.max(0, maxHousing - nonPI)

  let loanAmount = 0
  let purchasePrice = 0
  let downPayment = 0

  if (dpPct >= 100) {
    // All-cash scenario: constrained by available liquid assets (if entered)
    loanAmount = 0
    const cashBudget = liquidAssets > 0 ? liquidAssets / (1 + closingPct / 100) : 0
    purchasePrice = cashBudget
    downPayment = purchasePrice
  } else if (maxPI > 0) {
    const n = termYears * 12
    if (rate === 0) {
      loanAmount = maxPI * n
    } else {
      const r = rate / 100 / 12
      const factor = Math.pow(1 + r, n)
      loanAmount = (maxPI * (factor - 1)) / (r * factor)
    }
    const loanFraction = 1 - dpPct / 100
    purchasePrice = loanFraction > 0 ? loanAmount / loanFraction : loanAmount
    downPayment = purchasePrice * (dpPct / 100)
  }

  const actualPI = calcMonthlyPI(loanAmount, rate, termYears)
  const totalPITI = purchasePrice > 0 ? actualPI + nonPI : 0
  const frontEndDtiPct = gmi > 0 ? (totalPITI / gmi) * 100 : 0
  const backEndDtiPct = gmi > 0 ? ((totalPITI + totalExistingDebts) / gmi) * 100 : 0
  const estimatedClosingCosts = purchasePrice * (closingPct / 100)
  const totalCashNeeded = downPayment + estimatedClosingCosts
  const cashShortfall =
    liquidAssets > 0 ? Math.max(0, Math.round(totalCashNeeded - liquidAssets)) : null

  return {
    targetDtiPct,
    tier,
    label,
    guidance,
    purchasePrice: Math.round(purchasePrice),
    loanAmount: Math.round(loanAmount),
    downPayment: Math.round(downPayment),
    estimatedClosingCosts: Math.round(estimatedClosingCosts),
    totalCashNeeded: Math.round(totalCashNeeded),
    monthlyPI: Math.round(actualPI),
    monthlyTax: Math.round(monthlyTax),
    monthlyHoi: Math.round(monthlyHoi),
    monthlyHoa: Math.round(monthlyHoa),
    monthlyPmi: Math.round(monthlyPmi),
    totalPITI: Math.round(totalPITI),
    frontEndDtiPct: Number(frontEndDtiPct.toFixed(1)),
    backEndDtiPct: Number(backEndDtiPct.toFixed(1)),
    cashShortfall,
    isAffordableWithCurrentDebts: purchasePrice > 0,
  }
}

export function computePrequalAnalysis(input: PrequalFormData): PrequalAnalysis {
  const effectiveMonthlyDebts =
    Math.max(0, Number(input.monthlyDebts) || 0) +
    (input.includeExistingRealEstate ? Math.max(0, Number(input.existingRealEstateMonthly) || 0) : 0)
  const monthlyTax = Math.max(0, Number(input.annualPropertyTax) || 0) / 12

  return {
    effectiveMonthlyDebts,
    monthlyTax,
    scenarios: [
      computePrequalScenario(
        input,
        30,
        'affordable',
        'Affordable',
        'Recommended — comfortable financial cushion',
      ),
      computePrequalScenario(
        input,
        40,
        'moderate',
        'Moderate',
        'Conventional stretch — review monthly budget carefully',
      ),
      computePrequalScenario(
        input,
        50,
        'maximum',
        'Maximum',
        'Upper lender ceiling (FHA/VA max) — tight cash flow',
      ),
    ],
  }
}

// ── 4. Property Management Proposal (PAPM) ──────────────────────────────────

export interface ProposalFormData {
  clientName: string
  buildingName: string
  address: string
  units: string
  imageUrl: string
  customTagline: string
  customBodyText: string
  coreLeasingFee: string
  coreRenewalFee: string
  strategicFee: string
  ultimateFee: string
  contactEmail: string
  contactPhone: string
  internalNotes: string
}

export interface PublicProposalPayload {
  id: string
  slug: string
  title: string
  clientName: string
  buildingName: string
  address: string
  units: string
  imageUrl: string
  tagline: string
  bodyText: string
  coreLeasingFee: string
  coreRenewalFee: string
  strategicFee: string
  ultimateFee: string
  contactEmail: string
  contactPhone: string
  updatedAt: string
}

export interface ProposalResponseRecord {
  id: string
  form_id: string
  slug: string
  selected_tier: string
  fee_structure: string | null
  client_name: string
  client_email: string
  client_phone: string | null
  message: string
  created_at: string
}

export const DEFAULT_PROPOSAL_HERO_IMAGE =
  'https://parksidequeens.com/wp-content/uploads/2023/03/parkside-featured-building2.jpg'

export function createDefaultProposalData(): ProposalFormData {
  return {
    clientName: '',
    buildingName: '',
    address: '',
    units: '',
    imageUrl: '',
    customTagline: 'A Future Partnership in Property Stewardship',
    customBodyText: '',
    coreLeasingFee: "One month's rent or up to 15% of the annual rent.",
    coreRenewalFee: '$300–$500 per renewal.',
    strategicFee: '5-8%',
    ultimateFee: '8%+',
    contactEmail: 'info@primeamericany.com',
    contactPhone: '',
    internalNotes: '',
  }
}

export function normalizeLegacyProposalData(raw: Record<string, unknown>): ProposalFormData {
  const str = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '')
  const base = createDefaultProposalData()
  return {
    clientName: str('clientName'),
    buildingName: str('buildingName'),
    address: str('address'),
    units: str('units'),
    imageUrl: sanitizeHttpUrl(raw.imageUrl),
    // Never pull private internal notes into public tagline (fixes legacy template.js bug)
    customTagline: str('customTagline') || base.customTagline,
    customBodyText: str('customBodyText'),
    coreLeasingFee: str('coreLeasingFee') || base.coreLeasingFee,
    coreRenewalFee: str('coreRenewalFee') || base.coreRenewalFee,
    strategicFee: str('strategicFee') || base.strategicFee,
    ultimateFee: str('ultimateFee') || base.ultimateFee,
    contactEmail: str('contactEmail') || base.contactEmail,
    contactPhone: str('contactPhone'),
    internalNotes: str('internalNotes') || str('notes'),
  }
}

export function sanitizePublicProposal(
  id: string,
  slug: string,
  title: string,
  data: ProposalFormData,
  updatedAt: string,
): PublicProposalPayload {
  const safeImage = sanitizeHttpUrl(data.imageUrl) || DEFAULT_PROPOSAL_HERO_IMAGE
  const clientName = data.clientName.trim() || 'Property Owner'
  const buildingName = data.buildingName.trim() || title || 'Your Property'
  const address = data.address.trim()
  const units = data.units.trim() || 'your units'
  const tagline = data.customTagline.trim() || 'A Future Partnership in Property Stewardship'
  const defaultBody = `Welcome. Beyond mere management, Prime America Property Management seeks to forge an enduring, high-yield partnership with ${clientName}. We protect assets like ${buildingName}${address ? ` at ${address}` : ''}, elevate the tenant experience, and meticulously optimize financial performance for ${units}.`

  return {
    id,
    slug,
    title,
    clientName,
    buildingName,
    address,
    units,
    imageUrl: safeImage,
    tagline,
    bodyText: data.customBodyText.trim() || defaultBody,
    coreLeasingFee: data.coreLeasingFee.trim() || "One month's rent or up to 15% of the annual rent.",
    coreRenewalFee: data.coreRenewalFee.trim() || '$300–$500 per renewal.',
    strategicFee: data.strategicFee.trim() || '5-8%',
    ultimateFee: data.ultimateFee.trim() || '8%+',
    contactEmail: data.contactEmail.trim() || 'info@primeamericany.com',
    contactPhone: data.contactPhone.trim(),
    updatedAt,
  }
}

// ── Compact Summary Metadata for Vault Cards ────────────────────────────────

export interface BrokerageFormSummary {
  parties?: string
  primaryMetric?: string
  secondaryMetric?: string
  location?: string
}

export function buildDefaultFormTitle(formType: BrokerageFormType, data: unknown): string {
  if (formType === 'bfi') {
    const bfi = normalizeLegacyBfiData((data || {}) as Record<string, unknown>)
    const names = [bfi.buyer1Name, bfi.buyer2Name].map((s) => s.trim()).filter(Boolean).join(' & ')
    return names ? `BFI — ${names}` : 'Untitled BFI'
  }
  if (formType === 'bill_of_sale') {
    const bos = normalizeLegacyBillOfSaleData((data || {}) as Record<string, unknown>)
    const seller = bos.sellerName.trim()
    const buyer = bos.buyerName.trim()
    if (seller || buyer) {
      return `Bill of Sale (${seller || 'Seller'} to ${buyer || 'Buyer'})`
    }
    return bos.bizName.trim() ? `Bill of Sale — ${bos.bizName.trim()}` : 'Untitled Bill of Sale'
  }
  if (formType === 'prequal') {
    const pq = (data || {}) as Partial<PrequalFormData>
    const buyer = (pq.buyerName || '').trim()
    return buyer ? `Pre-Qualification — ${buyer}` : 'Untitled Pre-Qualification'
  }
  const prop = normalizeLegacyProposalData((data || {}) as Record<string, unknown>)
  return prop.buildingName.trim() || prop.address.trim() || 'Untitled Management Proposal'
}

export function buildFormSummary(formType: BrokerageFormType, data: unknown): BrokerageFormSummary {
  if (formType === 'bfi') {
    const bfi = normalizeLegacyBfiData((data || {}) as Record<string, unknown>)
    const totals = computeBfiTotals(bfi)
    const parties = [bfi.buyer1Name, bfi.buyer2Name].map((s) => s.trim()).filter(Boolean).join(' & ')
    return {
      parties: parties || undefined,
      primaryMetric:
        totals.combinedAnnualIncome > 0
          ? `${formatCurrency(totals.combinedAnnualIncome)}/yr income`
          : undefined,
      secondaryMetric:
        totals.combinedLiquidAssets > 0
          ? `${formatCurrency(totals.combinedLiquidAssets)} liquid assets`
          : undefined,
    }
  }
  if (formType === 'bill_of_sale') {
    const bos = normalizeLegacyBillOfSaleData((data || {}) as Record<string, unknown>)
    const totals = computeBillOfSaleTotals(bos)
    const parties = [bos.sellerName, bos.buyerName].map((s) => s.trim()).filter(Boolean).join(' → ')
    const price = parseMoney(bos.totalPrice)
    return {
      parties: parties || undefined,
      location: bos.bizAddress.trim() || bos.bizName.trim() || undefined,
      primaryMetric: price > 0 ? `${formatCurrency(price)} purchase price` : undefined,
      secondaryMetric:
        totals.filledAssetCount > 0 ? `${totals.filledAssetCount} scheduled assets` : undefined,
    }
  }
  if (formType === 'prequal') {
    const pq = { ...createDefaultPrequalData(), ...((data || {}) as Partial<PrequalFormData>) }
    const analysis = computePrequalAnalysis(pq)
    const affordable = analysis.scenarios[0]
    const maxScenario = analysis.scenarios[2]
    return {
      parties: pq.buyerName.trim() || undefined,
      primaryMetric:
        affordable.purchasePrice > 0
          ? `Up to ${formatCurrency(maxScenario.purchasePrice)} (50% DTI)`
          : undefined,
      secondaryMetric:
        affordable.purchasePrice > 0
          ? `${formatCurrency(affordable.purchasePrice)} comfortable (30% DTI)`
          : undefined,
    }
  }
  const prop = normalizeLegacyProposalData((data || {}) as Record<string, unknown>)
  return {
    parties: prop.clientName.trim() || undefined,
    location: prop.address.trim() || undefined,
    primaryMetric: prop.units.trim() || undefined,
    secondaryMetric: `Strategic ${prop.strategicFee} · Ultimate ${prop.ultimateFee}`,
  }
}

export interface BrokerageFormRecord {
  id: string
  tenant_id: string
  form_type: BrokerageFormType
  title: string
  status: BrokerageFormStatus
  slug: string | null
  is_published: number
  linked_form_id: string | null
  linked_deal_id: string | null
  linked_contact_id: string | null
  linked_listing_id: string | null
  visibility: BrokerageFormVisibility
  data: Record<string, unknown>
  summary: BrokerageFormSummary
  created_by: string
  updated_by: string | null
  created_at: string
  updated_at: string
  response_count?: number
  responses?: ProposalResponseRecord[]
}
