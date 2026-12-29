import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Printer,
  Save,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { useAuth } from '@/context/AuthContext'
import { toast } from '@/lib/feedback'
import {
  buildDefaultFormTitle,
  computePrequalAnalysis,
  createDefaultPrequalData,
  derivePrequalInputFromBfi,
  formatCurrency,
  LOAN_PROGRAM_PRESETS,
  normalizeLegacyBfiData,
  type BrokerageFormRecord,
  type BrokerageFormVisibility,
  type LoanProgramPreset,
  type PrequalFormData,
} from '@/domain/brokerage-forms'
import {
  createBrokerageForm,
  getBrokerageForm,
  listBrokerageForms,
  updateBrokerageForm,
} from './forms-api'
import './forms-print.css'

export function PrequalPage() {
  const { id } = useParams<{ id?: string }>()
  const [searchParams] = useSearchParams()
  const bfiIdParam = searchParams.get('bfiId')
  const navigate = useNavigate()
  const { user } = useAuth()

  const [formId, setFormId] = useState<string | null>(id || null)
  const [title, setTitle] = useState('')
  const [titleCustomized, setTitleCustomized] = useState(false)
  const [visibility, setVisibility] = useState<BrokerageFormVisibility>('private')
  const [data, setData] = useState<PrequalFormData>(() =>
    createDefaultPrequalData(user?.name || ''),
  )
  const [bfiOptions, setBfiOptions] = useState<BrokerageFormRecord[]>([])
  const [loadedBfiTitle, setLoadedBfiTitle] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(id || bfiIdParam))
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    void listBrokerageForms({ type: 'bfi' })
      .then((res) => setBfiOptions(res.forms || []))
      .catch(() => {})
  }, [])

  // Load existing saved Pre-Qual OR auto-import from ?bfiId=
  useEffect(() => {
    let active = true
    async function init() {
      if (id) {
        setLoading(true)
        try {
          const record = await getBrokerageForm(id)
          if (!active) return
          setFormId(record.id)
          setTitle(record.title)
          setTitleCustomized(true)
          setVisibility(record.visibility)
          setData({
            ...createDefaultPrequalData(user?.name || ''),
            ...(record.data as Partial<PrequalFormData>),
          })
          setDirty(false)
        } catch (err: any) {
          if (active) toast.error(err?.message || 'Could not load Pre-Qualification')
        } finally {
          if (active) setLoading(false)
        }
        return
      }

      if (bfiIdParam) {
        setLoading(true)
        try {
          const bfiRecord = await getBrokerageForm(bfiIdParam)
          if (!active) return
          const normalizedBfi = normalizeLegacyBfiData(bfiRecord.data || {})
          const derived = derivePrequalInputFromBfi(normalizedBfi, bfiRecord.id, user?.name || '')
          setData(derived)
          setLoadedBfiTitle(bfiRecord.title)
          setDirty(true)
        } catch (err: any) {
          if (active) toast.error(err?.message || 'Could not import BFI data')
        } finally {
          if (active) setLoading(false)
        }
      } else {
        setLoading(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [id, bfiIdParam, user?.name])

  const analysis = useMemo(() => computePrequalAnalysis(data), [data])
  const selectedPreset = useMemo(
    () => LOAN_PROGRAM_PRESETS.find((p) => p.id === data.loanProgram) || LOAN_PROGRAM_PRESETS[0],
    [data.loanProgram],
  )

  const updateField = <K extends keyof PrequalFormData>(key: K, value: PrequalFormData[K]) => {
    setData((prev) => ({ ...prev, [key]: value }))
    setDirty(true)
  }

  const selectLoanPreset = (preset: LoanProgramPreset) => {
    setData((prev) => ({
      ...prev,
      loanProgram: preset.id,
      downPaymentPct: preset.downPaymentPct,
      monthlyPmi: preset.suggestedPmiMonthly,
    }))
    setDirty(true)
  }

  const importFromBfi = async (selectedBfiId: string) => {
    if (!selectedBfiId) return
    try {
      const bfiRecord = await getBrokerageForm(selectedBfiId)
      const normalized = normalizeLegacyBfiData(bfiRecord.data || {})
      const derived = derivePrequalInputFromBfi(normalized, bfiRecord.id, user?.name || '')
      setData((prev) => ({
        ...prev,
        buyerName: derived.buyerName || prev.buyerName,
        linkedBfiId: derived.linkedBfiId,
        grossMonthlyIncome: derived.grossMonthlyIncome,
        monthlyDebts: derived.monthlyDebts,
        existingRealEstateMonthly: derived.existingRealEstateMonthly,
        includeExistingRealEstate: derived.includeExistingRealEstate,
        availableLiquidAssets: derived.availableLiquidAssets,
      }))
      setLoadedBfiTitle(bfiRecord.title)
      setDirty(true)
      toast.success(`Imported financials from "${bfiRecord.title}".`)
    } catch (err: any) {
      toast.error(err?.message || 'Could not import selected BFI')
    }
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const effectiveTitle =
        (titleCustomized && title.trim()) || buildDefaultFormTitle('prequal', data)
      const payload = {
        title: effectiveTitle,
        status: 'final' as const,
        visibility,
        linked_form_id: data.linkedBfiId || null,
        data: data as unknown as Record<string, unknown>,
      }

      const saved = formId
        ? await updateBrokerageForm(formId, payload)
        : await createBrokerageForm({ ...payload, form_type: 'prequal' })

      setFormId(saved.id)
      setTitle(saved.title)
      setDirty(false)
      if (!formId) {
        navigate(`/forms/prequal/${saved.id}`, { replace: true })
      }
      toast.success('Pre-Qualification saved to Forms Vault.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not save Pre-Qualification')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Layout title="Buyer Pre-Qualification">
      <div className="space-y-4">
        {/* Top Action Bar */}
        <div className="no-print sticky top-0 z-20 rounded-ws-lg border border-ws-border bg-ws-surface/95 p-3 shadow-xs backdrop-blur-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <Link
                to="/forms"
                className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Vault
              </Link>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setTitleCustomized(true)
                  setDirty(true)
                }}
                placeholder={buildDefaultFormTitle('prequal', data)}
                aria-label="Analysis title"
                className="min-w-[200px] flex-1 max-w-sm rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-strong"
              />
              {bfiOptions.length > 0 && (
                <label className="inline-flex items-center gap-1.5 rounded-ws-sm border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800">
                  <FileCheck2 className="h-3.5 w-3.5" />
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) void importFromBfi(e.target.value)
                      e.target.value = ''
                    }}
                    className="bg-transparent text-xs font-semibold focus:outline-none max-w-[170px]"
                  >
                    <option value="">Import from Saved BFI…</option>
                    {bfiOptions.map((bfi) => (
                      <option key={bfi.id} value={bfi.id}>
                        {bfi.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex items-center gap-2">
              {dirty && (
                <span className="text-[11px] font-semibold text-amber-600">Unsaved</span>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {saving ? 'Saving…' : 'Save Analysis'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> Print / PDF
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-ws-ink-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading Pre-Qualification calculator…
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT PANEL: Financial Inputs (hidden on print) */}
            <aside className="no-print lg:col-span-4 rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-5">
              {loadedBfiTitle && (
                <div className="flex items-center gap-2 rounded-ws-sm border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">Loaded from {loadedBfiTitle}</span>
                </div>
              )}

              <div className="space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted flex items-center gap-1.5">
                  <Calculator className="h-3.5 w-3.5 text-ws-primary" /> Buyer Financial Inputs
                </h2>

                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Buyer Name(s)
                  </label>
                  <input
                    type="text"
                    value={data.buyerName}
                    onChange={(e) => updateField('buyerName', e.target.value)}
                    placeholder="e.g. John & Jane Doe"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Gross Monthly Income ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={data.grossMonthlyIncome || ''}
                      onChange={(e) => updateField('grossMonthlyIncome', Number(e.target.value) || 0)}
                      placeholder="12000"
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Monthly Debts ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={data.monthlyDebts || ''}
                      onChange={(e) => updateField('monthlyDebts', Number(e.target.value) || 0)}
                      placeholder="500"
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                </div>

                {/* Existing Real Estate Payment (fixing legacy omission) */}
                <div className="rounded-ws-sm border border-ws-border-subtle bg-ws-subtle/50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-ws-ink-secondary">
                      Existing RE Mortgage /Mo ($)
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-ws-ink-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={data.includeExistingRealEstate}
                        onChange={(e) => updateField('includeExistingRealEstate', e.target.checked)}
                      />
                      Include in DTI
                    </label>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={data.existingRealEstateMonthly || ''}
                    onChange={(e) => updateField('existingRealEstateMonthly', Number(e.target.value) || 0)}
                    placeholder="0 (if selling current home, leave unchecked)"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Available Liquid Assets ($) <span className="font-normal text-ws-ink-muted">(Cash-to-Close Check)</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={data.availableLiquidAssets || ''}
                    onChange={(e) => updateField('availableLiquidAssets', Number(e.target.value) || 0)}
                    placeholder="Optional — from BFI Assets"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
              </div>

              {/* Rate, Term & Property Costs */}
              <div className="border-t border-ws-border-subtle pt-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
                  Rate, Term &amp; Carrying Costs
                </h3>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Interest Rate (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.125}
                      value={data.interestRate}
                      onChange={(e) => updateField('interestRate', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Loan Term
                    </label>
                    <select
                      value={data.loanTermYears}
                      onChange={(e) => updateField('loanTermYears', Number(e.target.value) || 30)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    >
                      <option value={30}>30-Year Fixed</option>
                      <option value={20}>20-Year Fixed</option>
                      <option value={15}>15-Year Fixed</option>
                      <option value={10}>10-Year Fixed</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Annual Property Tax ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={data.annualPropertyTax || ''}
                      onChange={(e) => updateField('annualPropertyTax', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Monthly HOI ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={data.monthlyHoi || ''}
                      onChange={(e) => updateField('monthlyHoi', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Monthly HOA / Common ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={data.monthlyHoa || ''}
                      onChange={(e) => updateField('monthlyHoa', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Monthly PMI ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={data.downPaymentPct >= 20}
                      value={data.downPaymentPct >= 20 ? 0 : data.monthlyPmi || ''}
                      onChange={(e) => updateField('monthlyPmi', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>

              {/* Loan Program Presets */}
              <div className="border-t border-ws-border-subtle pt-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
                  Loan Program
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {LOAN_PROGRAM_PRESETS.map((preset) => {
                    const selected = data.loanProgram === preset.id
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => selectLoanPreset(preset)}
                        className={`rounded-ws-md border p-2.5 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-ws-primary bg-ws-primary-soft/60 text-ws-ink-strong'
                            : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:border-ws-border-strong'
                        }`}
                      >
                        <div className="text-xs font-bold">{preset.shortName}</div>
                        <div className="text-[11px] text-ws-ink-muted">{preset.downPaymentPct}% Down</div>
                      </button>
                    )
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Down Payment (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={data.downPaymentPct}
                      onChange={(e) => updateField('downPaymentPct', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Est. NY Closing (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      step={0.5}
                      value={data.estimatedClosingCostPct}
                      onChange={(e) => updateField('estimatedClosingCostPct', Number(e.target.value) || 0)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                </div>
              </div>
            </aside>

            {/* RIGHT PANEL: Printable Pre-Qualification Report */}
            <section className="prequal-print-sheet lg:col-span-8 rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs space-y-5">
              {/* Report Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ws-border pb-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ws-primary">
                    <TrendingUp className="h-3.5 w-3.5" /> Broker Qualifying Worksheet
                  </div>
                  <h1 className="mt-1 text-xl font-bold text-ws-ink-strong">
                    Buyer Pre-Qualification Analysis
                  </h1>
                  <p className="text-xs text-ws-ink-muted mt-0.5">
                    {data.grossMonthlyIncome > 0
                      ? `DTI purchasing power scenarios for ${data.buyerName || 'Buyer'} at ${data.interestRate}% (${data.loanTermYears}-year fixed).`
                      : 'Enter Gross Monthly Income or import a saved BFI to calculate DTI purchasing power scenarios.'}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <div className="font-bold text-ws-ink-strong">Prime America Real Estate, Inc.</div>
                  <div className="text-ws-ink-muted">Prepared by: {data.preparedBy || user?.name || 'Broker'}</div>
                  <div className="text-ws-ink-muted">{data.datePrepared}</div>
                </div>
              </div>

              {/* Buyer Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-ws-md border border-ws-border bg-ws-subtle/50 p-3.5">
                <div>
                  <div className="text-[10px] font-bold uppercase text-ws-ink-muted">Buyer(s)</div>
                  <div className="mt-0.5 text-xs font-bold text-ws-ink-strong truncate">
                    {data.buyerName || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-ws-ink-muted">Gross Monthly</div>
                  <div className="mt-0.5 text-xs font-bold text-ws-ink-strong">
                    {data.grossMonthlyIncome > 0 ? formatCurrency(data.grossMonthlyIncome) : '$—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-ws-ink-muted">Effective Debts</div>
                  <div className="mt-0.5 text-xs font-bold text-ws-ink-strong">
                    {formatCurrency(analysis.effectiveMonthlyDebts)}/mo
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-ws-ink-muted">Program</div>
                  <div className="mt-0.5 text-xs font-bold text-ws-ink-strong">
                    {selectedPreset.shortName} ({data.downPaymentPct}%)
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-ws-ink-muted">Liquid Assets</div>
                  <div className="mt-0.5 text-xs font-bold text-ws-ink-strong">
                    {data.availableLiquidAssets > 0 ? formatCurrency(data.availableLiquidAssets) : 'Not specified'}
                  </div>
                </div>
              </div>

              {/* 3 DTI Scenario Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {analysis.scenarios.map((scenario) => {
                  const palette =
                    scenario.tier === 'affordable'
                      ? {
                          border: 'border-emerald-300',
                          topBar: 'bg-emerald-500',
                          badge: 'bg-emerald-100 text-emerald-800',
                          price: 'text-emerald-700',
                          Icon: CheckCircle2,
                        }
                      : scenario.tier === 'moderate'
                        ? {
                            border: 'border-amber-300',
                            topBar: 'bg-amber-500',
                            badge: 'bg-amber-100 text-amber-800',
                            price: 'text-amber-700',
                            Icon: AlertTriangle,
                          }
                        : {
                            border: 'border-rose-300',
                            topBar: 'bg-rose-500',
                            badge: 'bg-rose-100 text-rose-800',
                            price: 'text-rose-700',
                            Icon: ShieldAlert,
                          }
                  const TierIcon = palette.Icon

                  return (
                    <div
                      key={scenario.targetDtiPct}
                      className={`relative overflow-hidden rounded-ws-md border-2 ${palette.border} bg-ws-surface p-4 flex flex-col justify-between`}
                    >
                      <div className={`absolute inset-x-0 top-0 h-1 ${palette.topBar}`} />
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <span className="inline-flex items-center gap-1 text-xs font-bold uppercase text-ws-ink-strong">
                            <TierIcon className="h-3.5 w-3.5" /> {scenario.label}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${palette.badge}`}>
                            {scenario.targetDtiPct}% DTI
                          </span>
                        </div>

                        <div className="mb-3">
                          <div className="text-[10px] font-bold uppercase text-ws-ink-muted">
                            Max Purchase Price
                          </div>
                          <div className={`text-2xl font-extrabold tracking-tight ${palette.price}`}>
                            {data.grossMonthlyIncome > 0
                              ? formatCurrency(scenario.purchasePrice)
                              : '$—'}
                          </div>
                          <div className="text-[11px] text-ws-ink-muted mt-0.5">
                            Loan: <strong className="text-ws-ink-strong">{formatCurrency(scenario.loanAmount)}</strong> · Down:{' '}
                            <strong className="text-ws-ink-strong">{formatCurrency(scenario.downPayment)}</strong>
                          </div>
                        </div>

                        <div className="space-y-1.5 border-t border-ws-border-subtle pt-2.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-ws-ink-muted">Est. Monthly P&amp;I</span>
                            <span className="font-semibold text-ws-ink-strong">
                              {formatCurrency(scenario.monthlyPI)}/mo
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-ws-ink-muted">Total Housing (PITI)</span>
                            <span className="font-bold text-ws-ink-strong">
                              {formatCurrency(scenario.totalPITI)}/mo
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-ws-ink-muted">Front / Back-End DTI</span>
                            <span className="font-semibold text-ws-ink-strong">
                              {scenario.frontEndDtiPct}% / {scenario.backEndDtiPct}%
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-ws-ink-muted">Est. Cash to Close</span>
                            <span className="font-semibold text-ws-ink-strong">
                              {formatCurrency(scenario.totalCashNeeded)}
                            </span>
                          </div>
                        </div>

                        {scenario.cashShortfall !== null && data.grossMonthlyIncome > 0 && (
                          <div
                            className={`mt-2.5 rounded-ws-xs px-2 py-1 text-[11px] font-semibold ${
                              scenario.cashShortfall === 0
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {scenario.cashShortfall === 0
                              ? 'Liquid assets cover down payment + est. closing'
                              : `Est. cash shortfall: ${formatCurrency(scenario.cashShortfall)}`}
                          </div>
                        )}
                      </div>

                      <p className="mt-3 pt-2 border-t border-ws-border-subtle text-[10px] text-ws-ink-muted">
                        {scenario.guidance}
                      </p>
                    </div>
                  )
                })}
              </div>

              {/* Monthly Carrying Cost Breakdown */}
              <div className="rounded-ws-md border border-ws-border bg-ws-subtle/40 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted mb-3">
                  Monthly Carrying Cost Assumptions ({selectedPreset.label} · {data.downPaymentPct}% Down)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase text-ws-ink-muted">Monthly Tax</div>
                    <div className="font-bold text-ws-ink-strong">
                      {formatCurrency(Math.round(analysis.monthlyTax))}/mo
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-ws-ink-muted">Monthly HOI</div>
                    <div className="font-bold text-ws-ink-strong">{formatCurrency(data.monthlyHoi)}/mo</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-ws-ink-muted">Monthly HOA</div>
                    <div className="font-bold text-ws-ink-strong">{formatCurrency(data.monthlyHoa)}/mo</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-ws-ink-muted">Monthly PMI</div>
                    <div className="font-bold text-ws-ink-strong">
                      {data.downPaymentPct >= 20 ? '$0 (Waived ≥20%)' : `${formatCurrency(data.monthlyPmi)}/mo`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Broker Qualifying Notes */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-ws-ink-muted mb-1.5">
                  Broker&apos;s Qualifying Notes
                </label>
                <textarea
                  rows={3}
                  value={data.brokerNotes}
                  onChange={(e) => updateField('brokerNotes', e.target.value)}
                  placeholder="Conditions, lender recommendations, gift funds, or contingencies..."
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface p-2.5 text-xs text-ws-ink-strong"
                />
              </div>

              {/* DTI Guidelines & Legal Disclaimer */}
              <div className="rounded-ws-sm border border-ws-border-subtle bg-ws-subtle/40 p-3 text-[11px] leading-relaxed text-ws-ink-muted">
                <strong className="text-ws-ink-strong">DTI Reference Guide:</strong> Fannie Mae / Freddie Mac standard guidelines generally target Front-End DTI (housing only) ≤ 28% and Back-End DTI (housing + recurring debts) ≤ 36% conservative, ≤ 43–45% conventional, and up to 50% for certain FHA/VA programs.{' '}
                <em>
                  This broker pre-qualification analysis is prepared by Prime America Real Estate, Inc. for informational planning purposes only and does not constitute a mortgage commitment or guarantee of financing. Buyers must obtain written pre-approval from a licensed mortgage lender.
                </em>
              </div>
            </section>
          </div>
        )}
      </div>
    </Layout>
  )
}
