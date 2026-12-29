import { workspaceDateTime } from '@/utils/workspace-date-time'
import { useAuth } from '@/context/AuthContext'
import { useTransactionDetail } from './TransactionContext'
import { parseDealOutline } from '@/domain/offer-outline'
import type { OutlineSection } from './TransactionOutlineModal'

export function printDealOutline(title?: string) {
  const previousTitle = document.title
  if (title) document.title = title
  document.body.classList.add('print-active-deal-sheet')
  const cleanup = () => {
    document.body.classList.remove('print-active-deal-sheet')
    if (title) document.title = previousTitle
    window.removeEventListener('afterprint', cleanup)
  }
  window.addEventListener('afterprint', cleanup, { once: true })
  try {
    window.print()
  } catch (error) {
    cleanup()
    throw error
  }
}

interface OutlinePartyItem {
  name?: string
  email?: string
  phone?: string
  address?: string
}

function textValue(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function formatMoneyValue(value: unknown): string {
  const raw = textValue(value)
  if (!raw) return ''
  const numeric = Number(raw.replace(/[$,]/g, ''))
  if (Number.isFinite(numeric) && /^[$]?\s*-?\d[\d,]*(\.\d+)?$/.test(raw)) {
    return `$${numeric.toLocaleString()}`
  }
  return raw
}

function OutlineFieldRow({ label, value }: { label: string; value: string }) {
  const isEmpty = !value
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium text-gray-500">{label}</dt>
      <dd
        className={
          isEmpty
            ? 'mt-0.5 text-sm italic text-gray-400'
            : 'mt-0.5 text-sm font-medium text-gray-900 break-words whitespace-pre-wrap'
        }
      >
        {isEmpty ? 'Not entered' : value}
      </dd>
    </div>
  )
}

function SideSubSection({
  title,
  editLabel,
  canEdit,
  onEdit,
  children,
}: {
  title: string
  editLabel: string
  canEdit: boolean
  onEdit: () => void
  children: React.ReactNode
}) {
  return (
    <div className="border-t border-gray-100 px-5 py-4 first:border-t-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wide text-gray-600">{title}</h4>
        <button
          type="button"
          disabled={!canEdit}
          onClick={onEdit}
          aria-label={editLabel}
          className="text-xs font-semibold text-ws-link hover:underline disabled:opacity-50 cursor-pointer"
        >
          Edit
        </button>
      </div>
      {children}
    </div>
  )
}

export function TransactionOutlineTab({
  onEdit,
  onFinancials,
}: {
  onEdit: (section: OutlineSection) => void
  onFinancials: () => void
}) {
  const { data, printClientDetails, setPrintClientDetails } = useTransactionDetail()
  const { user, branding } = useAuth()
  const { formatDate } = workspaceDateTime(branding?.dateFormat, branding?.timeFormat)
  const tx = data.transaction
  const outline = parseDealOutline(tx.parties_involved)
  const canEdit = !tx.is_locked || ['admin', 'broker'].includes(user?.role || '')
  const isLease = tx.type === 'lease'

  const buyerLabel = isLease ? 'Tenant' : 'Buyer'
  const sellerLabel = isLease ? 'Landlord' : 'Seller'

  const field = (key: string): string => textValue(outline[key])

  const financialValue = (key: string): string => {
    if (key === 'sellingPrice' && tx.financials_version) {
      return tx.price == null ? '' : `$${Number(tx.price).toLocaleString()}`
    }
    if (['sellingPrice', 'mortgageAmount', 'depositAmount', 'cashAtClosing'].includes(key)) {
      return formatMoneyValue(outline[key])
    }
    if (key === 'targetClosingDate') {
      const raw = outline[key] || tx.target_close_date
      return typeof raw === 'string' && raw ? formatDate(raw) || '' : ''
    }
    if (key === 'mortgageContingencyDate') {
      const raw = outline[key]
      return typeof raw === 'string' && raw ? formatDate(raw) || '' : ''
    }
    return textValue(outline[key])
  }

  const missing: [OutlineSection, string][] = []
  if (!field('buyerName')) missing.push(['parties', `${buyerLabel} missing`])
  if (!field('sellerName')) missing.push(['parties', `${sellerLabel} missing`])
  if (!field('sellingAgentName')) missing.push(['agents', `${buyerLabel}’s agent missing`])
  if (!field('listingAgentName')) missing.push(['agents', 'Listing agent missing'])
  if (!field('buyerAttorneyName')) missing.push(['attorneys', `${buyerLabel}’s attorney missing`])
  if (!field('sellerAttorneyName')) missing.push(['attorneys', `${sellerLabel}’s attorney missing`])

  const additionalBuyers = Array.isArray(outline.additionalBuyers)
    ? (outline.additionalBuyers as OutlinePartyItem[]).filter((p) => p && (p.name || p.email || p.phone))
    : []
  const additionalSellers = Array.isArray(outline.additionalSellers)
    ? (outline.additionalSellers as OutlinePartyItem[]).filter((p) => p && (p.name || p.email || p.phone))
    : []

  const hasFinanceInfo = Boolean(
    field('loanOfficerName') || field('loanOfficerPhone') || field('loanOfficerEmail') || field('financeInstitute'),
  )
  const hasManagementInfo = Boolean(
    field('managementCompany') || field('managingAgentName') || field('managingAgentPhone') || field('managingAgentEmail'),
  )

  const financialCoreFields: [string, string][] = [
    ['sellingPrice', isLease ? 'Lease / contract price' : 'Selling price'],
    ['depositAmount', 'Deposit at signing'],
    ['mortgageAmount', 'Mortgage amount'],
    ['cashAtClosing', 'Cash at closing'],
    ['mortgageContingencyDate', 'Mortgage contingency date'],
    ['targetClosingDate', 'Target closing date'],
  ]

  const financialTermFields: [string, string][] = [
    ['closingTerms', 'Closing terms'],
    ['contingencies', 'Contingencies'],
    ['personalProperty', 'Personal property'],
    ['possessionTerms', 'Possession terms'],
  ]

  return (
    <section aria-label="Deal Outline" className="space-y-4">
      {/* Header & Controls */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Deal Outline</h2>
            <p className="text-sm text-gray-500">The people and terms behind this deal.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => printDealOutline()}
              className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Preview / Print
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => onEdit('parties')}
              className="rounded-ws-sm bg-ws-primary px-3 py-2 text-sm font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
            >
              Edit outline
            </button>
          </div>
        </div>

        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-gray-600 hover:text-gray-900">Print privacy options</summary>
          <div className="mt-3 space-y-2 rounded-lg border border-gray-100 bg-gray-50/70 p-3">
            <p className="text-xs text-gray-500">
              {buyerLabel} and {sellerLabel.toLowerCase()} names are shown. Choose whether to include their phone, email, and contact address in this printout.
            </p>
            {(['buyer', 'seller'] as const).map((side) => (
              <label key={side} className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printClientDetails?.[side] === true}
                  onChange={(event) =>
                    setPrintClientDetails((prev) => ({ ...prev, [side]: event.target.checked }))
                  }
                />
                Include {side === 'buyer' ? buyerLabel.toLowerCase() : sellerLabel.toLowerCase()} contact details
              </label>
            ))}
          </div>
        </details>

        {missing.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-200/80 bg-amber-50 p-3">
            <p className="mb-2 text-xs font-medium text-amber-900">
              Details to review — some may not apply to this deal
            </p>
            <div className="flex flex-wrap gap-2">
              {missing.map(([section, label]) => (
                <button
                  key={label}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => onEdit(section)}
                  className="text-xs font-semibold text-amber-900 underline hover:text-amber-700 disabled:no-underline cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!canEdit && (
          <p className="mt-3 text-sm text-gray-500">
            This deal is locked. A broker or admin can edit its outline.
          </p>
        )}
      </div>

      {/* Side-by-Side Parties: Buyer Side (Left) vs Seller Side (Right) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        {/* Left Column: Party of Buyer */}
        <section
          aria-label={`Party of ${buyerLabel}`}
          className="rounded-xl border border-gray-200 bg-white shadow-2xs overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-blue-100 bg-blue-50/70 px-5 py-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-blue-950">{buyerLabel} Side</h3>
            </div>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700 border border-blue-200/70">
              Party of {buyerLabel}
            </span>
          </div>

          <div>
            <SideSubSection
              title={buyerLabel}
              editLabel={`Edit ${buyerLabel}`}
              canEdit={canEdit}
              onEdit={() => onEdit('parties')}
            >
              <dl className="space-y-3">
                <OutlineFieldRow label={buyerLabel} value={field('buyerName')} />
                <OutlineFieldRow label={`${buyerLabel} email`} value={field('buyerEmail')} />
                <OutlineFieldRow label={`${buyerLabel} phone`} value={field('buyerPhone')} />
                {field('buyerAddress') && (
                  <OutlineFieldRow label={`${buyerLabel} address`} value={field('buyerAddress')} />
                )}
              </dl>
              {additionalBuyers.map((party, index) => (
                <div key={`buyer-${index}`} className="mt-3 border-t border-gray-100 pt-3 text-sm">
                  <p className="text-[11px] font-medium text-gray-500">
                    Additional {buyerLabel.toLowerCase()}
                  </p>
                  <p className="mt-0.5 font-medium text-gray-900 break-words">
                    {[party.name, party.email, party.phone].filter(Boolean).join(' · ')}
                  </p>
                </div>
              ))}
            </SideSubSection>

            <SideSubSection
              title={`${buyerLabel}’s Agent & Agency`}
              editLabel={`Edit ${buyerLabel}’s Agent & Agency`}
              canEdit={canEdit}
              onEdit={() => onEdit('agents')}
            >
              <dl className="space-y-3">
                <OutlineFieldRow label={`${buyerLabel}’s agent (selling agent)`} value={field('sellingAgentName')} />
                <OutlineFieldRow label="Agent email" value={field('sellingAgentEmail')} />
                <OutlineFieldRow label="Agent phone" value={field('sellingAgentCell')} />
                {field('sellingAgentLicense') && (
                  <OutlineFieldRow label="Agent license" value={field('sellingAgentLicense')} />
                )}
                <OutlineFieldRow label={`${buyerLabel}’s agency`} value={field('sellingAgencyName')} />
                {field('coSellingAgentName') && (
                  <OutlineFieldRow label={`Co-${buyerLabel.toLowerCase()}’s agent`} value={field('coSellingAgentName')} />
                )}
              </dl>
            </SideSubSection>

            <SideSubSection
              title={`${buyerLabel}’s Attorney`}
              editLabel={`Edit ${buyerLabel}’s Attorney`}
              canEdit={canEdit}
              onEdit={() => onEdit('attorneys')}
            >
              <dl className="space-y-3">
                <OutlineFieldRow label="Attorney" value={field('buyerAttorneyName')} />
                {field('buyerAttorneyFirm') && (
                  <OutlineFieldRow label="Law firm" value={field('buyerAttorneyFirm')} />
                )}
                <OutlineFieldRow label="Attorney email" value={field('buyerAttorneyEmail')} />
                <OutlineFieldRow label="Attorney phone" value={field('buyerAttorneyPhone')} />
              </dl>
            </SideSubSection>
          </div>
        </section>

        {/* Right Column: Party of Seller */}
        <section
          aria-label={`Party of ${sellerLabel}`}
          className="rounded-xl border border-gray-200 bg-white shadow-2xs overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50/70 px-5 py-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
              <h3 className="text-sm font-bold text-amber-950">{sellerLabel} Side</h3>
            </div>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 border border-amber-200/70">
              Party of {sellerLabel}
            </span>
          </div>

          <div>
            <SideSubSection
              title={sellerLabel}
              editLabel={`Edit ${sellerLabel}`}
              canEdit={canEdit}
              onEdit={() => onEdit('parties')}
            >
              <dl className="space-y-3">
                <OutlineFieldRow label={sellerLabel} value={field('sellerName')} />
                <OutlineFieldRow label={`${sellerLabel} email`} value={field('sellerEmail')} />
                <OutlineFieldRow label={`${sellerLabel} phone`} value={field('sellerPhone')} />
                {field('sellerAddress') && (
                  <OutlineFieldRow label={`${sellerLabel} address`} value={field('sellerAddress')} />
                )}
              </dl>
              {additionalSellers.map((party, index) => (
                <div key={`seller-${index}`} className="mt-3 border-t border-gray-100 pt-3 text-sm">
                  <p className="text-[11px] font-medium text-gray-500">
                    Additional {sellerLabel.toLowerCase()}
                  </p>
                  <p className="mt-0.5 font-medium text-gray-900 break-words">
                    {[party.name, party.email, party.phone].filter(Boolean).join(' · ')}
                  </p>
                </div>
              ))}
            </SideSubSection>

            <SideSubSection
              title={`${sellerLabel}’s Agent & Agency`}
              editLabel={`Edit ${sellerLabel}’s Agent & Agency`}
              canEdit={canEdit}
              onEdit={() => onEdit('agents')}
            >
              <dl className="space-y-3">
                <OutlineFieldRow label={`${sellerLabel}’s agent (listing agent)`} value={field('listingAgentName')} />
                <OutlineFieldRow label="Agent email" value={field('listingAgentEmail')} />
                <OutlineFieldRow label="Agent phone" value={field('listingAgentCell')} />
                {field('listingAgentLicense') && (
                  <OutlineFieldRow label="Agent license" value={field('listingAgentLicense')} />
                )}
                <OutlineFieldRow label="Listing agency" value={field('listingAgencyName')} />
                {field('coListingAgentName') && (
                  <OutlineFieldRow label="Co-listing agent" value={field('coListingAgentName')} />
                )}
              </dl>
            </SideSubSection>

            <SideSubSection
              title={`${sellerLabel}’s Attorney`}
              editLabel={`Edit ${sellerLabel}’s Attorney`}
              canEdit={canEdit}
              onEdit={() => onEdit('attorneys')}
            >
              <dl className="space-y-3">
                <OutlineFieldRow label="Attorney" value={field('sellerAttorneyName')} />
                {field('sellerAttorneyFirm') && (
                  <OutlineFieldRow label="Law firm" value={field('sellerAttorneyFirm')} />
                )}
                <OutlineFieldRow label="Attorney email" value={field('sellerAttorneyEmail')} />
                <OutlineFieldRow label="Attorney phone" value={field('sellerAttorneyPhone')} />
              </dl>
            </SideSubSection>
          </div>
        </section>
      </div>

      {/* Full-Width Financials & Terms */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="font-semibold text-gray-900">Financials & terms</h3>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onEdit('financials')}
            aria-label="Edit Financials & terms"
            className="text-sm font-medium text-ws-link hover:underline disabled:opacity-50 cursor-pointer"
          >
            Edit
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {financialCoreFields.map(([key, label]) => (
            <OutlineFieldRow key={key} label={label} value={financialValue(key)} />
          ))}
        </dl>

        <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 pt-4">
          {financialTermFields.map(([key, label]) => (
            <OutlineFieldRow key={key} label={label} value={financialValue(key)} />
          ))}
        </dl>

        {hasFinanceInfo && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500">
              Finance Information
            </h4>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <OutlineFieldRow label="Loan / exchange officer" value={field('loanOfficerName')} />
              <OutlineFieldRow label="Financial institution" value={field('financeInstitute')} />
              <OutlineFieldRow label="Officer phone" value={field('loanOfficerPhone')} />
              <OutlineFieldRow label="Officer email" value={field('loanOfficerEmail')} />
            </dl>
          </div>
        )}

        {hasManagementInfo && (
          <div className="mt-4 border-t border-gray-100 pt-4">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500">
              Building Management
            </h4>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <OutlineFieldRow label="Management company" value={field('managementCompany')} />
              <OutlineFieldRow label="Managing agent" value={field('managingAgentName')} />
              <OutlineFieldRow label="Managing agent phone" value={field('managingAgentPhone')} />
              <OutlineFieldRow label="Managing agent email" value={field('managingAgentEmail')} />
            </dl>
          </div>
        )}

        <button
          type="button"
          onClick={onFinancials}
          className="mt-4 text-sm font-semibold text-ws-link hover:underline cursor-pointer"
        >
          Open Financials for the current financial record →
        </button>
      </section>

      {/* Full-Width Notes */}
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-2xs">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="font-semibold text-gray-900">Notes</h3>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onEdit('notes')}
            aria-label="Edit Notes"
            className="text-sm font-medium text-ws-link hover:underline disabled:opacity-50 cursor-pointer"
          >
            Edit
          </button>
        </div>
        <dl>
          <OutlineFieldRow label="Special provisions & notes" value={field('notes')} />
        </dl>
      </section>
    </section>
  )
}
