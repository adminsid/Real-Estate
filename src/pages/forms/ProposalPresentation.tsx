import { useState } from 'react'
import { Check, CheckCircle2, Mail, Minus, Phone, RotateCcw, Send } from 'lucide-react'
import type { PublicProposalPayload } from '@/domain/brokerage-forms'

interface TierDefinition {
  id: 'core' | 'strategic' | 'ultimate'
  name: string
  subtitle: string
  featured?: boolean
  enterprise?: boolean
  feeLabel: string
  features: string[]
}

interface ProposalPresentationProps {
  proposal: PublicProposalPayload
  isPreview?: boolean
  onSubmitResponse?: (payload: {
    selectedTier: string
    feeStructure: string
    clientName: string
    clientEmail: string
    clientPhone: string
    message: string
  }) => Promise<{ message: string }>
}

const SPEC_ROWS: {
  label: string
  core: boolean | string
  strategic: boolean | string
  ultimate: boolean | string
}[] = [
  { label: 'Tenant Qualification & Placement', core: true, strategic: true, ultimate: true },
  { label: 'Architectural Photography & Marketing', core: true, strategic: true, ultimate: true },
  { label: 'Trust Accounting & Financial Statements', core: false, strategic: 'Standard', ultimate: 'Comprehensive' },
  { label: 'Maintenance Protocol', core: false, strategic: 'Owner Approved', ultimate: 'Autonomous' },
  { label: 'HPD Regulatory Compliance', core: false, strategic: 'Surveillance', ultimate: 'Complete Defense' },
  { label: 'Capital Expenditure Direction', core: false, strategic: false, ultimate: true },
  { label: 'Performance Optimization Advisory', core: false, strategic: false, ultimate: true },
  { label: 'Legal & Eviction Navigation', core: false, strategic: false, ultimate: true },
]

export function ProposalPresentation({
  proposal,
  isPreview = false,
  onSubmitResponse,
}: ProposalPresentationProps) {
  const [selectedTierId, setSelectedTierId] = useState<TierDefinition['id'] | null>(null)
  const [clientName, setClientName] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const tiers: TierDefinition[] = [
    {
      id: 'core',
      name: 'Core Advantage',
      subtitle: 'Marketing & Leasing',
      feeLabel: proposal.coreLeasingFee,
      features: [
        'Strategic Marketing & Positioning',
        'Executive Tenant Qualification & Risk Mitigation',
        'Lease Structuring & Documentation',
        'Regulatory & Legislative Compliance',
        'Seamless Lease Renewal & Retention Strategy',
      ],
    },
    {
      id: 'strategic',
      name: 'Strategic Advantage',
      subtitle: 'Collaborative Management',
      featured: true,
      feeLabel: `${proposal.strategicFee} Gross Monthly Revenue`,
      features: [
        'Includes all Core Advantage services',
        'Automated revenue collection & disbursement',
        'Dedicated 24/7 tenant concierge',
        'Orchestrated maintenance (owner-authorized)',
        'Regulatory oversight & compliance monitoring',
        'Curated monthly financial dossiers',
      ],
    },
    {
      id: 'ultimate',
      name: 'Ultimate Advantage',
      subtitle: 'Comprehensive Portfolio Direction',
      enterprise: true,
      feeLabel: `${proposal.ultimateFee} Gross Monthly Revenue`,
      features: [
        'Includes all Strategic Advantage services',
        'Integrated safety, security & maintenance solutions',
        'Strategic capital enhancement planning',
        'Complete legal & regulatory audit',
        'Advanced yield optimization modeling',
        'Dispute mitigation & eviction navigation',
        'Quarterly executive portfolio summits',
      ],
    },
  ]

  const openTierConfirmation = (tier: TierDefinition) => {
    setSelectedTierId(tier.id)
    setSubmitSuccess(null)
    setSubmitError(null)
    setMessage(
      `Hello Prime America Team,\n\nI have reviewed the proposal and would like to proceed with the ${tier.name} tier for ${proposal.buildingName}.\n\nPlease prepare the formal management agreement based on the ${tier.feeLabel} fee structure outlined in our customized presentation.\n\nI look forward to finalizing our partnership.`,
    )
  }

  const handleSubmit = async (e: React.FormEvent, tier: TierDefinition) => {
    e.preventDefault()
    setSubmitError(null)
    if (isPreview || !onSubmitResponse) {
      setSubmitSuccess(
        'Preview Mode: When published, client confirmations submitted here are saved directly to Workspace and trigger an instant team notification.',
      )
      return
    }
    setSubmitting(true)
    try {
      const res = await onSubmitResponse({
        selectedTier: tier.name,
        feeStructure: tier.feeLabel,
        clientName,
        clientEmail,
        clientPhone,
        message,
      })
      setSubmitSuccess(res.message)
      setClientName('')
      setClientEmail('')
      setClientPhone('')
    } catch (err: any) {
      setSubmitError(err?.message || 'Could not submit your selection. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const currentYear = new Date().getFullYear()

  return (
    <div className="min-h-full bg-[#F9F9F8] text-[#2A2D34] font-sans antialiased">
      {/* Top Bar */}
      <nav className="sticky top-0 z-20 flex items-center justify-between bg-[#061121]/95 px-6 py-4 text-white backdrop-blur-xs border-b border-white/10">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C5A059]">
          Prime America Property Management
        </div>
        <div className="flex items-center gap-5 text-xs uppercase tracking-wider">
          {proposal.contactPhone && (
            <a
              href={`tel:${proposal.contactPhone}`}
              className="inline-flex items-center gap-1.5 text-white/85 hover:text-[#C5A059] transition-colors"
            >
              <Phone className="h-3.5 w-3.5" /> {proposal.contactPhone}
            </a>
          )}
          <a
            href={`mailto:${proposal.contactEmail}`}
            className="inline-flex items-center gap-1.5 text-white/85 hover:text-[#C5A059] transition-colors"
          >
            <Mail className="h-3.5 w-3.5" /> Inquiries
          </a>
        </div>
      </nav>

      {/* Hero Section */}
      <header
        className="relative border-b-4 border-[#C5A059] bg-[#061121] px-6 py-20 sm:py-28 text-center text-white bg-cover bg-center"
        style={{
          backgroundImage: `linear-gradient(rgba(6, 17, 33, 0.78), rgba(6, 17, 33, 0.88)), url("${proposal.imageUrl}")`,
        }}
      >
        <div className="mx-auto max-w-4xl">
          <span className="inline-block text-xs font-semibold uppercase tracking-[0.25em] text-[#C5A059] mb-4">
            {proposal.buildingName} Strategy
          </span>
          <h1 className="font-serif text-3xl sm:text-5xl lg:text-6xl font-medium tracking-tight text-white leading-tight">
            {proposal.tagline}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-sm sm:text-base leading-relaxed text-white/85 font-light">
            {proposal.bodyText}
          </p>
          {(proposal.address || proposal.units) && (
            <div className="mt-7 inline-flex flex-wrap items-center justify-center gap-3 rounded-full border border-white/15 bg-white/10 px-5 py-2 text-xs text-white/90 backdrop-blur-xs">
              {proposal.address && <span>{proposal.address}</span>}
              {proposal.address && proposal.units && <span className="text-[#C5A059]">•</span>}
              {proposal.units && <span>{proposal.units}</span>}
            </div>
          )}
        </div>
      </header>

      {/* 3-Tier Cards */}
      <section className="mx-auto max-w-7xl px-6 py-16 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7 items-stretch">
          {tiers.map((tier) => {
            const isConfirming = selectedTierId === tier.id
            const isDark = Boolean(tier.featured)

            return (
              <div
                key={tier.id}
                className={`flex flex-col rounded-md border transition-all ${
                  isDark
                    ? 'bg-[#061121] text-white border-[#C5A059]/60 border-t-4 border-t-[#C5A059] shadow-xl lg:-translate-y-3'
                    : 'bg-white text-[#2A2D34] border-[#E2E4E8] shadow-xs hover:border-[#DFCA9B]'
                }`}
              >
                {!isConfirming ? (
                  <div className="flex flex-1 flex-col p-8">
                    <div className="text-center mb-6">
                      {isDark && (
                        <span className="mb-2 inline-block rounded-full bg-[#C5A059]/20 px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#C5A059]">
                          Recommended
                        </span>
                      )}
                      <h2 className={`font-serif text-2xl sm:text-3xl font-medium ${isDark ? 'text-white' : 'text-[#061121]'}`}>
                        {tier.name}
                      </h2>
                      <p className={`mt-1 text-sm italic font-serif ${isDark ? 'text-[#C5A059]' : 'text-[#6B7280]'}`}>
                        {tier.subtitle}
                      </p>
                    </div>

                    {/* Pricing */}
                    <div
                      className={`mb-6 pb-6 text-center border-b ${
                        isDark ? 'border-white/10' : 'border-[#EDEEEF]'
                      }`}
                    >
                      {tier.id === 'core' ? (
                        <div className="space-y-2">
                          <div>
                            <div className="text-xs font-semibold uppercase tracking-wider text-[#061121]">
                              Leasing Fee
                            </div>
                            <div className="text-xs text-[#6B7280] mt-0.5">{proposal.coreLeasingFee}</div>
                          </div>
                          <div>
                            <div className="text-xs font-semibold uppercase tracking-wider text-[#061121]">
                              Lease Renewal Fee
                            </div>
                            <div className="text-xs text-[#6B7280] mt-0.5">{proposal.coreRenewalFee}</div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div
                            className={`font-serif text-4xl sm:text-5xl font-medium ${
                              tier.enterprise ? 'text-[#C5A059]' : 'text-white'
                            }`}
                          >
                            {tier.id === 'strategic' ? proposal.strategicFee : proposal.ultimateFee}
                          </div>
                          <div
                            className={`mt-2 text-[11px] uppercase tracking-widest ${
                              isDark ? 'text-white/60' : 'text-[#8F959D]'
                            }`}
                          >
                            Gross Monthly Rental Revenue
                          </div>
                        </>
                      )}
                    </div>

                    {/* Features */}
                    <ul className="flex-1 space-y-3 mb-8 text-xs sm:text-sm">
                      {tier.features.map((feat, idx) => (
                        <li
                          key={feat}
                          className={`flex items-start gap-3 pb-3 border-b last:border-b-0 ${
                            isDark ? 'border-white/10 text-white/90' : 'border-[#EDEEEF] text-[#374151]'
                          }`}
                        >
                          <Check className="h-4 w-4 shrink-0 text-[#C5A059] mt-0.5" />
                          <span className={idx === 0 && tier.id !== 'core' ? 'font-semibold' : ''}>
                            {feat}
                          </span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      onClick={() => openTierConfirmation(tier)}
                      className={`w-full py-3.5 px-4 text-xs font-semibold uppercase tracking-[0.16em] transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-[#C5A059] text-[#061121] hover:bg-white'
                          : 'border border-[#061121] text-[#061121] hover:bg-[#061121] hover:text-white'
                      }`}
                    >
                      Select {tier.name}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col p-8">
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#C5A059]">
                          {tier.name}
                        </span>
                        <h3 className={`font-serif text-2xl font-medium ${isDark ? 'text-white' : 'text-[#061121]'}`}>
                          Confirm Partnership
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTierId(null)}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs cursor-pointer ${
                          isDark ? 'text-white/70 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Back
                      </button>
                    </div>

                    {submitSuccess ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center py-6 space-y-3">
                        <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                        <p className={`text-sm font-medium ${isDark ? 'text-white' : 'text-[#061121]'}`}>
                          {submitSuccess}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSubmitSuccess(null)
                            setSelectedTierId(null)
                          }}
                          className="text-xs font-semibold uppercase tracking-wider text-[#C5A059] hover:underline cursor-pointer"
                        >
                          Return to Tiers
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={(e) => void handleSubmit(e, tier)} className="flex-1 flex flex-col space-y-3">
                        <input
                          type="text"
                          required
                          placeholder="Your Full Name"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          className={`w-full rounded px-3 py-2.5 text-xs border focus:outline-none ${
                            isDark
                              ? 'bg-white/10 border-white/20 text-white placeholder:text-white/50 focus:border-[#C5A059]'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-[#061121]'
                          }`}
                        />
                        <input
                          type="email"
                          required
                          placeholder="Your Email Address"
                          value={clientEmail}
                          onChange={(e) => setClientEmail(e.target.value)}
                          className={`w-full rounded px-3 py-2.5 text-xs border focus:outline-none ${
                            isDark
                              ? 'bg-white/10 border-white/20 text-white placeholder:text-white/50 focus:border-[#C5A059]'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-[#061121]'
                          }`}
                        />
                        <input
                          type="tel"
                          placeholder="Phone Number (Optional)"
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value)}
                          className={`w-full rounded px-3 py-2.5 text-xs border focus:outline-none ${
                            isDark
                              ? 'bg-white/10 border-white/20 text-white placeholder:text-white/50 focus:border-[#C5A059]'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-[#061121]'
                          }`}
                        />
                        <textarea
                          required
                          rows={5}
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          className={`flex-1 w-full rounded px-3 py-2.5 text-xs border focus:outline-none resize-none ${
                            isDark
                              ? 'bg-white/10 border-white/20 text-white focus:border-[#C5A059]'
                              : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-[#061121]'
                          }`}
                        />

                        {submitError && (
                          <div className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                            {submitError}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={submitting}
                          className={`inline-flex items-center justify-center gap-2 w-full py-3 px-4 text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-50 cursor-pointer ${
                            isDark
                              ? 'bg-[#C5A059] text-[#061121] hover:bg-white'
                              : 'bg-[#061121] text-white hover:bg-[#0A1C36]'
                          }`}
                        >
                          <Send className="h-3.5 w-3.5" />
                          {submitting ? 'Sending…' : 'Submit Confirmation'}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* Detailed Specifications Matrix */}
      <section className="bg-white border-t border-[#EDEEEF] px-6 py-16">
        <div className="mx-auto max-w-5xl">
          <div className="text-center mb-12">
            <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#061121]">
              Detailed Specifications
            </h2>
            <p className="mt-3 text-sm text-[#6B7280] max-w-xl mx-auto">
              A clear side-by-side comparison of management scopes to align with your property goals.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EDEEEF] text-[11px] uppercase tracking-[0.14em] text-[#6B7280]">
                  <th className="py-4 text-left font-semibold">Service Discipline</th>
                  <th className="py-4 text-center font-semibold">Core Advantage</th>
                  <th className="py-4 text-center font-semibold bg-[#061121]/[0.03] text-[#061121]">
                    Strategic Advantage
                  </th>
                  <th className="py-4 text-center font-semibold">Ultimate Advantage</th>
                </tr>
              </thead>
              <tbody>
                {SPEC_ROWS.map((row) => {
                  const renderCell = (val: boolean | string) => {
                    if (val === true) {
                      return <Check className="mx-auto h-4 w-4 text-[#061121]" />
                    }
                    if (val === false) {
                      return <Minus className="mx-auto h-4 w-4 text-slate-300" />
                    }
                    return <span className="text-xs font-medium text-[#061121]">{val}</span>
                  }
                  return (
                    <tr key={row.label} className="border-b border-[#EDEEEF]">
                      <td className="py-4 pr-4 font-medium text-[#061121]">{row.label}</td>
                      <td className="py-4 text-center">{renderCell(row.core)}</td>
                      <td className="py-4 text-center bg-[#061121]/[0.03]">{renderCell(row.strategic)}</td>
                      <td className="py-4 text-center">{renderCell(row.ultimate)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Footer CTA */}
      <footer className="bg-[#061121] px-6 py-16 text-center text-white">
        <div className="mx-auto max-w-2xl">
          <h2 className="font-serif text-3xl sm:text-4xl font-medium text-white">
            Proceed With Excellence.
          </h2>
          <p className="mt-4 text-sm text-white/70 font-light">
            Select your preferred management tier above and our executive team will prepare your formal agreement.
          </p>
        </div>
      </footer>

      <div className="bg-[#040A15] px-6 py-6 text-center text-[11px] uppercase tracking-[0.15em] text-white/45">
        &copy; {currentYear} Prime America Real Estate, Inc. &nbsp;·&nbsp; Exclusively New York.
      </div>
    </div>
  )
}
