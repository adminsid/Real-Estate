import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Loader2,
  Plus,
  Printer,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { useAuth } from '@/context/AuthContext'
import { toast } from '@/lib/feedback'
import {
  buildDefaultFormTitle,
  computeBfiTotals,
  createDefaultBfiData,
  formatCurrency,
  normalizeLegacyBfiData,
  type BfiFormData,
  type BrokerageFormStatus,
  type BrokerageFormVisibility,
  type BrokerRoleValue,
  type YesNoValue,
} from '@/domain/brokerage-forms'
import {
  createBrokerageForm,
  fetchPrefillContacts,
  getBrokerageForm,
  updateBrokerageForm,
  type PrefillContactOption,
} from './forms-api'
import './forms-print.css'

export function BfiFormPage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [formId, setFormId] = useState<string | null>(id || null)
  const [title, setTitle] = useState('')
  const [titleCustomized, setTitleCustomized] = useState(false)
  const [status, setStatus] = useState<BrokerageFormStatus>('draft')
  const [visibility, setVisibility] = useState<BrokerageFormVisibility>('private')
  const [data, setData] = useState<BfiFormData>(() =>
    createDefaultBfiData(user?.name || ''),
  )
  const [loading, setLoading] = useState(Boolean(id))
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [contacts, setContacts] = useState<PrefillContactOption[]>([])

  useEffect(() => {
    void fetchPrefillContacts().then(setContacts)
  }, [])

  useEffect(() => {
    if (!id) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    getBrokerageForm(id)
      .then((record) => {
        if (!active) return
        setFormId(record.id)
        setTitle(record.title)
        setTitleCustomized(true)
        setStatus(record.status)
        setVisibility(record.visibility)
        setData(normalizeLegacyBfiData(record.data || {}))
        setLastSavedAt(record.updated_at)
        setDirty(false)
      })
      .catch((err) => {
        if (!active) return
        toast.error(err?.message || 'Could not load BFI form')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  const totals = useMemo(() => computeBfiTotals(data), [data])

  const updateField = <K extends keyof BfiFormData>(key: K, value: BfiFormData[K]) => {
    setData((prev) => ({ ...prev, [key]: value }))
    setDirty(true)
  }

  const applyContactPrefill = (contactId: string) => {
    const found = contacts.find((c) => c.id === contactId)
    if (!found) return
    setData((prev) => ({
      ...prev,
      buyer1Name: found.name || prev.buyer1Name,
      buyer1Phone: found.phone || prev.buyer1Phone,
      buyer1Email: found.email || prev.buyer1Email,
      buyer1Address: found.address || prev.buyer1Address,
      buyer1SigName: found.name || prev.buyer1SigName,
    }))
    setDirty(true)
    toast.info(`Prefilled Buyer 1 from "${found.name}".`)
  }

  const addAssetRow = () => {
    setData((prev) => ({
      ...prev,
      assets: [
        ...prev.assets,
        { id: `asset-${Date.now()}`, description: '', buyer1Amount: '', buyer2Amount: '' },
      ],
    }))
    setDirty(true)
  }

  const removeAssetRow = (rowId: string) => {
    setData((prev) => ({
      ...prev,
      assets: prev.assets.length > 1 ? prev.assets.filter((r) => r.id !== rowId) : prev.assets,
    }))
    setDirty(true)
  }

  const addLiabilityRow = () => {
    setData((prev) => ({
      ...prev,
      liabilities: [
        ...prev.liabilities,
        {
          id: `liab-${Date.now()}`,
          description: '',
          buyer1Balance: '',
          buyer1Monthly: '',
          buyer2Balance: '',
          buyer2Monthly: '',
        },
      ],
    }))
    setDirty(true)
  }

  const removeLiabilityRow = (rowId: string) => {
    setData((prev) => ({
      ...prev,
      liabilities:
        prev.liabilities.length > 1
          ? prev.liabilities.filter((r) => r.id !== rowId)
          : prev.liabilities,
    }))
    setDirty(true)
  }

  const handleSave = async (opts?: { silent?: boolean }): Promise<string | null> => {
    setSaving(true)
    try {
      const effectiveTitle =
        (titleCustomized && title.trim()) || buildDefaultFormTitle('bfi', data)
      const payload = {
        title: effectiveTitle,
        status,
        visibility,
        data: data as unknown as Record<string, unknown>,
      }

      const saved = formId
        ? await updateBrokerageForm(formId, payload)
        : await createBrokerageForm({ ...payload, form_type: 'bfi' })

      setFormId(saved.id)
      setTitle(saved.title)
      setLastSavedAt(saved.updated_at)
      setDirty(false)
      if (!formId) {
        navigate(`/forms/bfi/${saved.id}`, { replace: true })
      }
      if (!opts?.silent) toast.success('BFI saved to Forms Vault.')
      return saved.id
    } catch (err: any) {
      toast.error(err?.message || 'Could not save BFI')
      return null
    } finally {
      setSaving(false)
    }
  }

  const handleGoToPrequal = async () => {
    let targetId = formId
    if (!targetId || dirty) {
      targetId = await handleSave({ silent: true })
    }
    if (targetId) {
      navigate(`/forms/prequal?bfiId=${encodeURIComponent(targetId)}`)
    }
  }

  return (
    <Layout title="NY BFI Form">
      <div className="space-y-4">
        {/* Sticky Action Bar (hidden on print) */}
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
                placeholder={buildDefaultFormTitle('bfi', data)}
                aria-label="Document title"
                className="min-w-[200px] flex-1 max-w-sm rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-strong"
              />
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as BrokerageFormStatus)
                  setDirty(true)
                }}
                aria-label="Form status"
                className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2 py-1.5 text-xs text-ws-ink-secondary"
              >
                <option value="draft">Draft</option>
                <option value="final">Final</option>
              </select>
              <select
                value={visibility}
                onChange={(e) => {
                  setVisibility(e.target.value as BrokerageFormVisibility)
                  setDirty(true)
                }}
                aria-label="Visibility"
                className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2 py-1.5 text-xs text-ws-ink-secondary"
              >
                <option value="private">Private (Creator &amp; Brokers)</option>
                <option value="brokerage">Brokerage Shared</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {contacts.length > 0 && (
                <label className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2 py-1 text-xs text-ws-ink-secondary">
                  <UserPlus className="h-3.5 w-3.5 text-ws-primary" />
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) applyContactPrefill(e.target.value)
                      e.target.value = ''
                    }}
                    className="bg-transparent text-xs focus:outline-none max-w-[140px]"
                  >
                    <option value="">Prefill Buyer 1…</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {saving ? 'Saving…' : 'Save'}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleGoToPrequal()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5" />
                Pre-Qualify Buyer
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          {/* Live Financial Summary Strip */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-ws-border-subtle pt-2 text-[11px] text-ws-ink-muted">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Combined Annual Income:{' '}
                <strong className="text-ws-ink-strong">{formatCurrency(totals.combinedAnnualIncome)}</strong>{' '}
                ({formatCurrency(Math.round(totals.grossMonthlyIncome))}/mo)
              </span>
              <span>
                Liquid Assets:{' '}
                <strong className="text-ws-ink-strong">{formatCurrency(totals.combinedLiquidAssets)}</strong>
              </span>
              <span>
                Monthly Debts:{' '}
                <strong className="text-ws-ink-strong">{formatCurrency(totals.combinedMonthlyLiabilities)}/mo</strong>
                {totals.realEstateMonthlyPayments > 0 && (
                  <> + {formatCurrency(totals.realEstateMonthlyPayments)}/mo existing RE</>
                )}
              </span>
            </div>
            <span className="inline-flex items-center gap-1">
              {dirty ? (
                <span className="text-amber-600 font-semibold">Unsaved changes</span>
              ) : lastSavedAt ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 className="h-3 w-3" /> Saved
                </span>
              ) : (
                'New draft'
              )}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-ws-ink-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading BFI statement…
          </div>
        ) : (
          /* Printable 2-Page NY BFI Paper Sheet */
          <div className="brokerage-paper-sheet">
            <div className="paper-header">
              <div className="text-base font-bold tracking-[0.2em] uppercase">BFI</div>
              <h1 className="text-sm font-bold uppercase tracking-wider mt-0.5">
                Buyer&apos;s Financial Information
              </h1>
              <div className="text-[9px] text-slate-600 mt-0.5">
                Prime America Real Estate, Inc. &nbsp;|&nbsp; New York State
              </div>
            </div>

            {/* Buyer Information */}
            <div className="paper-section">
              <div className="paper-section-title">Buyer Information</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div>
                    <label className="paper-field-label">Buyer 1 — Full Legal Name</label>
                    <input
                      type="text"
                      className="paper-input"
                      placeholder="First Middle Last"
                      value={data.buyer1Name}
                      onChange={(e) => updateField('buyer1Name', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="paper-field-label">Address</label>
                    <input
                      type="text"
                      className="paper-input"
                      placeholder="Street, City, State, ZIP"
                      value={data.buyer1Address}
                      onChange={(e) => updateField('buyer1Address', e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="paper-field-label">Phone</label>
                      <input
                        type="text"
                        className="paper-input"
                        placeholder="(___) ___-____"
                        value={data.buyer1Phone}
                        onChange={(e) => updateField('buyer1Phone', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="paper-field-label">Email</label>
                      <input
                        type="text"
                        className="paper-input"
                        placeholder="buyer@email.com"
                        value={data.buyer1Email}
                        onChange={(e) => updateField('buyer1Email', e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="paper-field-label">Buyer 2 — Full Legal Name</label>
                    <input
                      type="text"
                      className="paper-input"
                      placeholder="First Middle Last"
                      value={data.buyer2Name}
                      onChange={(e) => updateField('buyer2Name', e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="paper-field-label">Address</label>
                    <input
                      type="text"
                      className="paper-input"
                      placeholder="Street, City, State, ZIP"
                      value={data.buyer2Address}
                      onChange={(e) => updateField('buyer2Address', e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="paper-field-label">Phone</label>
                      <input
                        type="text"
                        className="paper-input"
                        placeholder="(___) ___-____"
                        value={data.buyer2Phone}
                        onChange={(e) => updateField('buyer2Phone', e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="paper-field-label">Email</label>
                      <input
                        type="text"
                        className="paper-input"
                        placeholder="buyer2@email.com"
                        value={data.buyer2Email}
                        onChange={(e) => updateField('buyer2Email', e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Financial Disclosure Questions */}
            <div className="paper-section">
              <div className="paper-section-title">Financial Disclosure — Buyer Attestation</div>
              <p className="text-[10px] text-slate-700 mb-2">
                The following information is requested to determine the buyer&apos;s financial ability to purchase the property.
              </p>

              {(
                [
                  {
                    num: 1,
                    text: 'Will you occupy the premises?',
                    field: 'q1Occupy' as const,
                  },
                  {
                    num: 2,
                    text: 'Have you in the last 7 years declared bankruptcy, suffered foreclosure, had an account sent to collection, had a history of late payments, or had any legal action affecting your ability to finance?',
                    field: 'q2CreditEvents' as const,
                    explainField: 'q2Explain' as const,
                    explainLabel: 'If yes, explain:',
                  },
                  {
                    num: 3,
                    text: 'Is any part of the purchase price or settlement costs being obtained from a source other than shown below?',
                    field: 'q3OtherSource' as const,
                    explainField: 'q3Explain' as const,
                    explainLabel: 'If yes, explain:',
                  },
                  {
                    num: 4,
                    text: 'Have you at any time been obligated to pay support under an order on record in any New York State county or jurisdiction?',
                    field: 'q4SupportOrder' as const,
                    explainField: 'q4Explain' as const,
                    explainLabel: 'If yes, county & case/docket #:',
                  },
                  {
                    num: 5,
                    text: 'Are there any arrearages for alimony or child/spousal support due in this or any other jurisdiction?',
                    field: 'q5Arrearages' as const,
                    explainField: 'q5Explain' as const,
                    explainLabel: 'If yes, explain:',
                  },
                ] as const
              ).map((q) => (
                <div key={q.num} className="mb-2 border-l-2 border-slate-300 pl-2 py-0.5">
                  <p className="text-[10px] leading-snug mb-1">
                    <strong>{q.num}.</strong> {q.text}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {(['yes', 'no'] as YesNoValue[]).map((opt) => (
                      <label key={opt} className="inline-flex items-center gap-1 text-[10px] font-semibold capitalize">
                        <input
                          type="radio"
                          name={`bfi-${q.field}`}
                          checked={data[q.field] === opt}
                          onChange={() => updateField(q.field, opt)}
                        />
                        {opt}
                      </label>
                    ))}
                    {'explainField' in q && q.explainField && (
                      <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                        <span className="text-[9px] text-slate-600 shrink-0">{q.explainLabel}</span>
                        <input
                          type="text"
                          className="paper-input text-[10px]"
                          value={data[q.explainField]}
                          onChange={(e) => updateField(q.explainField, e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Assets Table */}
            <div className="paper-section">
              <div className="paper-section-title flex items-center justify-between">
                <span>Assets — Bank Accounts, Stocks, Investments, etc.</span>
                <button
                  type="button"
                  onClick={addAssetRow}
                  className="no-print inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[9px] font-bold text-slate-800 border border-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <Plus className="h-2.5 w-2.5" /> Add Row
                </button>
              </div>
              <p className="text-[9px] text-slate-600 mb-1.5">
                For mortgage financing: disclose minimum liquid net worth equal to down payment + settlement costs. For cash purchases: disclose minimum amount equal to purchase price + settlement costs.
              </p>
              <table className="paper-table">
                <thead>
                  <tr>
                    <th className="w-[46%]">Institution / Account Description</th>
                    <th className="w-[25%] text-right">Buyer 1 ($)</th>
                    <th className="w-[25%] text-right">Buyer 2 ($)</th>
                    <th className="no-print w-[4%]" />
                  </tr>
                </thead>
                <tbody>
                  {data.assets.map((row, idx) => (
                    <tr key={row.id}>
                      <td>
                        <input
                          type="text"
                          placeholder={idx === 0 ? 'e.g. Chase Checking / Savings' : ''}
                          value={row.description}
                          onChange={(e) => {
                            const next = [...data.assets]
                            next[idx] = { ...row, description: e.target.value }
                            updateField('assets', next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.buyer1Amount}
                          onChange={(e) => {
                            const next = [...data.assets]
                            next[idx] = { ...row, buyer1Amount: e.target.value }
                            updateField('assets', next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.buyer2Amount}
                          onChange={(e) => {
                            const next = [...data.assets]
                            next[idx] = { ...row, buyer2Amount: e.target.value }
                            updateField('assets', next)
                          }}
                        />
                      </td>
                      <td className="no-print text-center">
                        <button
                          type="button"
                          onClick={() => removeAssetRow(row.id)}
                          title="Remove row"
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="paper-total-row">
                    <td>TOTAL LIQUID ASSETS (AUTO-CALCULATED)</td>
                    <td className="text-right">{formatCurrency(totals.assetTotalB1)}</td>
                    <td className="text-right">{formatCurrency(totals.assetTotalB2)}</td>
                    <td className="no-print" />
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Liabilities Table */}
            <div className="paper-section">
              <div className="paper-section-title flex items-center justify-between">
                <span>Liabilities — All Monthly Obligations (include alimony / child support if any)</span>
                <button
                  type="button"
                  onClick={addLiabilityRow}
                  className="no-print inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[9px] font-bold text-slate-800 border border-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <Plus className="h-2.5 w-2.5" /> Add Row
                </button>
              </div>
              <p className="text-[9px] text-slate-600 mb-1.5">
                Required if Buyer(s) require a mortgage loan.
              </p>
              <table className="paper-table">
                <thead>
                  <tr>
                    <th className="w-[30%]">Creditor / Description</th>
                    <th className="text-right">Buyer 1 Bal</th>
                    <th className="text-right">Buyer 1 /Mo</th>
                    <th className="text-right">Buyer 2 Bal</th>
                    <th className="text-right">Buyer 2 /Mo</th>
                    <th className="no-print w-[4%]" />
                  </tr>
                </thead>
                <tbody>
                  {data.liabilities.map((row, idx) => (
                    <tr key={row.id}>
                      <td>
                        <input
                          type="text"
                          placeholder={idx === 0 ? 'e.g. Auto Loan / Credit Card' : ''}
                          value={row.description}
                          onChange={(e) => {
                            const next = [...data.liabilities]
                            next[idx] = { ...row, description: e.target.value }
                            updateField('liabilities', next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.buyer1Balance}
                          onChange={(e) => {
                            const next = [...data.liabilities]
                            next[idx] = { ...row, buyer1Balance: e.target.value }
                            updateField('liabilities', next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.buyer1Monthly}
                          onChange={(e) => {
                            const next = [...data.liabilities]
                            next[idx] = { ...row, buyer1Monthly: e.target.value }
                            updateField('liabilities', next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.buyer2Balance}
                          onChange={(e) => {
                            const next = [...data.liabilities]
                            next[idx] = { ...row, buyer2Balance: e.target.value }
                            updateField('liabilities', next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.buyer2Monthly}
                          onChange={(e) => {
                            const next = [...data.liabilities]
                            next[idx] = { ...row, buyer2Monthly: e.target.value }
                            updateField('liabilities', next)
                          }}
                        />
                      </td>
                      <td className="no-print text-center">
                        <button
                          type="button"
                          onClick={() => removeLiabilityRow(row.id)}
                          title="Remove row"
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="paper-total-row">
                    <td>TOTAL LIABILITIES</td>
                    <td className="text-right">{formatCurrency(totals.liabTotalB1Bal)}</td>
                    <td className="text-right">{formatCurrency(totals.liabTotalB1Mo)}</td>
                    <td className="text-right">{formatCurrency(totals.liabTotalB2Bal)}</td>
                    <td className="text-right">{formatCurrency(totals.liabTotalB2Mo)}</td>
                    <td className="no-print" />
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Real Estate Currently Owned */}
            <div className="paper-section">
              <div className="paper-section-title">Real Estate Currently Owned</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[0, 1].map((idx) => {
                  const prop = data.realEstate[idx]
                  const updateProp = (key: keyof typeof prop, val: string) => {
                    const next: [typeof prop, typeof prop] = [
                      { ...data.realEstate[0] },
                      { ...data.realEstate[1] },
                    ]
                    next[idx] = { ...next[idx], [key]: val }
                    updateField('realEstate', next)
                  }
                  return (
                    <div key={idx} className="space-y-1.5">
                      <div className="bg-slate-100 px-2 py-0.5 text-[9px] font-bold uppercase text-slate-700">
                        Property {idx + 1}
                      </div>
                      <div>
                        <label className="paper-field-label">Address</label>
                        <input
                          type="text"
                          className="paper-input"
                          placeholder="Full Property Address"
                          value={prop.address}
                          onChange={(e) => updateProp('address', e.target.value)}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="paper-field-label">Est. Value</label>
                          <input
                            type="text"
                            className="paper-input"
                            placeholder="$"
                            value={prop.estimatedValue}
                            onChange={(e) => updateProp('estimatedValue', e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="paper-field-label">Mo. Payment</label>
                          <input
                            type="text"
                            className="paper-input"
                            placeholder="$"
                            value={prop.monthlyPayment}
                            onChange={(e) => updateProp('monthlyPayment', e.target.value)}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="paper-field-label">Mortgage / Equity Loan Balance</label>
                        <input
                          type="text"
                          className="paper-input"
                          placeholder="$"
                          value={prop.mortgageBalance}
                          onChange={(e) => updateProp('mortgageBalance', e.target.value)}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
              {totals.realEstateTotalValue > 0 && (
                <div className="mt-2 pt-1.5 border-t border-slate-200 flex flex-wrap gap-4 text-[10px] font-semibold text-slate-700">
                  <span>Total Value: {formatCurrency(totals.realEstateTotalValue)}</span>
                  <span>Total Mortgages: {formatCurrency(totals.realEstateTotalMortgage)}</span>
                  <span>Est. Equity: {formatCurrency(totals.realEstateTotalEquity)}</span>
                  <span>Monthly Payments: {formatCurrency(totals.realEstateMonthlyPayments)}/mo</span>
                </div>
              )}
            </div>

            {/* Page 2 Break */}
            <div className="paper-page-divider no-print">
              <span>— Page 2 —</span>
            </div>
            <div className="paper-page-break" />

            <div className="paper-header">
              <div className="text-sm font-bold tracking-[0.18em] uppercase">BFI — Page 2</div>
              <h2 className="text-xs font-bold uppercase tracking-wider mt-0.5">
                Buyer&apos;s Financial Information — Employment &amp; Income
              </h2>
              <div className="text-[9px] text-slate-600 mt-0.5">
                Prime America Real Estate, Inc. &nbsp;|&nbsp; New York State
              </div>
            </div>

            {/* Employment Information */}
            <div className="paper-section">
              <div className="paper-section-title">Employment Information</div>
              <p className="text-[9px] text-slate-600 mb-2">
                Required if Buyer(s) require a mortgage loan, but only to the extent necessary to qualify.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    { label: 'Buyer 1', key: 'buyer1Employment' as const },
                    { label: 'Buyer 2', key: 'buyer2Employment' as const },
                  ] as const
                ).map(({ label, key }) => {
                  const emp = data[key]
                  const setEmp = (f: keyof typeof emp, v: string) =>
                    updateField(key, { ...emp, [f]: v })
                  return (
                    <div key={key} className="border border-slate-300 p-2 space-y-1.5">
                      <div className="bg-slate-200 -mx-2 -mt-2 mb-2 px-2 py-1 text-[9px] font-bold uppercase border-b border-slate-300">
                        {label} — Current Employment
                      </div>
                      <div>
                        <label className="paper-field-label">Current Employer</label>
                        <input
                          type="text"
                          className="paper-input"
                          placeholder="Company Name"
                          value={emp.currentEmployer}
                          onChange={(e) => setEmp('currentEmployer', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="paper-field-label">Employer Address</label>
                        <input
                          type="text"
                          className="paper-input"
                          placeholder="City, State, ZIP"
                          value={emp.currentAddress}
                          onChange={(e) => setEmp('currentAddress', e.target.value)}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="paper-field-label">Occupation / Title</label>
                          <input
                            type="text"
                            className="paper-input"
                            value={emp.currentOccupation}
                            onChange={(e) => setEmp('currentOccupation', e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="paper-field-label">Years at Current Job</label>
                          <input
                            type="text"
                            className="paper-input"
                            value={emp.currentYears}
                            onChange={(e) => setEmp('currentYears', e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="pt-2 text-[9px] font-bold uppercase text-slate-600">
                        Prior Employer
                      </div>
                      <div>
                        <label className="paper-field-label">Prior Employer</label>
                        <input
                          type="text"
                          className="paper-input"
                          value={emp.priorEmployer}
                          onChange={(e) => setEmp('priorEmployer', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="paper-field-label">Address</label>
                        <input
                          type="text"
                          className="paper-input"
                          value={emp.priorAddress}
                          onChange={(e) => setEmp('priorAddress', e.target.value)}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="paper-field-label">Occupation</label>
                          <input
                            type="text"
                            className="paper-input"
                            value={emp.priorOccupation}
                            onChange={(e) => setEmp('priorOccupation', e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="paper-field-label">Years at Prior Job</label>
                          <input
                            type="text"
                            className="paper-input"
                            value={emp.priorYears}
                            onChange={(e) => setEmp('priorYears', e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Annual Income */}
            <div className="paper-section">
              <div className="paper-section-title">Annual Income</div>
              <table className="paper-table">
                <thead>
                  <tr>
                    <th className="w-[38%]">Income Source</th>
                    <th className="w-[31%] text-right">Buyer 1 ($)</th>
                    <th className="w-[31%] text-right">Buyer 2 ($)</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      { label: 'Basic Salary', field: 'salary' as const },
                      { label: 'Overtime', field: 'overtime' as const },
                      { label: 'Bonuses', field: 'bonuses' as const },
                      { label: 'Commissions', field: 'commissions' as const },
                      { label: 'Dividends', field: 'dividends' as const },
                      { label: 'Interest', field: 'interest' as const },
                    ] as const
                  ).map((item) => (
                    <tr key={item.field}>
                      <td className="bg-slate-50 font-semibold text-[9px]">{item.label}</td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={data.buyer1Income[item.field]}
                          onChange={(e) =>
                            updateField('buyer1Income', {
                              ...data.buyer1Income,
                              [item.field]: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={data.buyer2Income[item.field]}
                          onChange={(e) =>
                            updateField('buyer2Income', {
                              ...data.buyer2Income,
                              [item.field]: e.target.value,
                            })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>
                      <input
                        type="text"
                        placeholder="Other income source (e.g. Rental, 1099)"
                        value={data.otherIncomeDescription}
                        onChange={(e) => updateField('otherIncomeDescription', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="text-right"
                        placeholder="$"
                        value={data.buyer1Income.otherAmount}
                        onChange={(e) =>
                          updateField('buyer1Income', {
                            ...data.buyer1Income,
                            otherAmount: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="text-right"
                        placeholder="$"
                        value={data.buyer2Income.otherAmount}
                        onChange={(e) =>
                          updateField('buyer2Income', {
                            ...data.buyer2Income,
                            otherAmount: e.target.value,
                          })
                        }
                      />
                    </td>
                  </tr>
                  <tr className="paper-total-row">
                    <td>TOTAL ANNUAL INCOME</td>
                    <td className="text-right">{formatCurrency(totals.incomeTotalB1)}</td>
                    <td className="text-right">{formatCurrency(totals.incomeTotalB2)}</td>
                  </tr>
                  <tr className="font-bold bg-emerald-50">
                    <td>COMBINED ANNUAL INCOME (GROSS MONTHLY)</td>
                    <td colSpan={2} className="text-right text-xs text-emerald-900">
                      {formatCurrency(totals.combinedAnnualIncome)} / yr &nbsp;(
                      {formatCurrency(Math.round(totals.grossMonthlyIncome))} / mo)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Additional Info */}
            <div className="paper-section">
              <div className="paper-section-title">Additional Information</div>
              <textarea
                rows={3}
                className="paper-input resize-y"
                placeholder="Any additional financial information the buyer wishes to disclose or explain..."
                value={data.additionalInfo}
                onChange={(e) => updateField('additionalInfo', e.target.value)}
              />
            </div>

            {/* Buyer Authorization & Disclosure */}
            <div className="paper-section">
              <div className="paper-section-title">Buyer Authorization &amp; Disclosure</div>
              <div className="border border-slate-400 bg-slate-50 p-2 text-[9.5px] leading-relaxed mb-2">
                Buyer(s) affirm that the above information is true and correct. Buyer(s) understand that the information may be used as a basis for acceptance or rejection of an offer by the seller. Buyer(s) further understand that the information may be provided to a lender in conjunction with the placement of a mortgage loan. Buyer(s) acknowledge that failure to provide truthful and correct information may result in the forfeiture of any deposits made and may subject Buyer(s) to other financial loss or penalties under New York State law.
              </div>

              <div className="mb-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={data.creditAuthChecked}
                      onChange={(e) => updateField('creditAuthChecked', e.target.checked)}
                    />
                    Buyer(s) expressly authorize and direct
                  </label>
                  <input
                    type="text"
                    className="paper-input w-48 inline-block"
                    placeholder="(Broker Name)"
                    value={data.brokerName}
                    onChange={(e) => updateField('brokerName', e.target.value)}
                  />
                  <span>acting as</span>
                  {(
                    [
                      { value: 'sellerBroker', label: 'Broker for Seller' },
                      { value: 'buyerBroker', label: 'Broker for Buyer' },
                      { value: 'dualAgent', label: 'Dual Agent' },
                    ] as { value: BrokerRoleValue; label: string }[]
                  ).map((role) => (
                    <label key={role.value} className="inline-flex items-center gap-1 font-semibold">
                      <input
                        type="radio"
                        name="bfi-brokerRole"
                        checked={data.brokerRole === role.value}
                        onChange={() => updateField('brokerRole', role.value)}
                      />
                      {role.label}
                    </label>
                  ))}
                </div>
                <p className="mt-1.5 text-[9.5px] leading-relaxed text-slate-700">
                  to obtain any information or reports from a credit reporting agency, including but not limited to consumer reports, credit reports, criminal history reports, judgments of record, and verification of employment history and salary deemed necessary for furthering the completion of this and any related transactions, and for evaluation of the information provided by Buyer(s). Upon signing this form, Buyer(s) agree to provide their social security number(s) to the broker identified above for the purposes of obtaining such reports.
                </p>
              </div>

              <div className="border border-slate-400 bg-slate-50 p-2 text-[9px] leading-relaxed mb-3">
                Buyer(s) expressly authorize Broker to provide the information contained in this form and any reports or information obtained by Broker to the seller(s), cooperating broker(s), mortgage broker(s) and lender(s) involved in this transaction or any related transaction.{' '}
                <strong>
                  BUYER(S) UNDERSTAND THAT BROKER HAS NO CONTROL OVER THE USE OF ANY INFORMATION AFTER IT IS DISCLOSED TO A THIRD PARTY; BUYER(S) AGREE TO RELEASE AND HOLD BROKER HARMLESS FROM ANY AND ALL LIABILITY FOR ANY MISUSE OR SUBSEQUENT DISCLOSURE BY ANY THIRD PARTY OF THE INFORMATION OR REPORTS DISCLOSED BY BROKER PURSUANT TO THE TERMS OF THIS AUTHORIZATION.
                </strong>{' '}
                Buyers&apos; signatures serve as acknowledgement of receipt of a copy of this financial information sheet.
              </div>

              <div className="grid grid-cols-2 gap-6 mt-4">
                <div>
                  <div className="border-t border-slate-900 mt-8 pt-1 text-center text-[9px]">
                    Buyer 1 Signature
                  </div>
                  <div className="mt-2">
                    <label className="paper-field-label">Print Name</label>
                    <input
                      type="text"
                      className="paper-input"
                      value={data.buyer1SigName}
                      onChange={(e) => updateField('buyer1SigName', e.target.value)}
                    />
                  </div>
                  <div className="mt-2">
                    <label className="paper-field-label">Date</label>
                    <input
                      type="date"
                      className="paper-input"
                      value={data.buyer1SigDate}
                      onChange={(e) => updateField('buyer1SigDate', e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <div className="border-t border-slate-900 mt-8 pt-1 text-center text-[9px]">
                    Buyer 2 Signature
                  </div>
                  <div className="mt-2">
                    <label className="paper-field-label">Print Name</label>
                    <input
                      type="text"
                      className="paper-input"
                      value={data.buyer2SigName}
                      onChange={(e) => updateField('buyer2SigName', e.target.value)}
                    />
                  </div>
                  <div className="mt-2">
                    <label className="paper-field-label">Date</label>
                    <input
                      type="date"
                      className="paper-input"
                      value={data.buyer2SigDate}
                      onChange={(e) => updateField('buyer2SigDate', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Prepared By */}
            <div className="paper-section">
              <div className="paper-section-title">Prepared By</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="paper-field-label">Agent / Broker Name</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="Agent Full Name"
                    value={data.preparedBy}
                    onChange={(e) => updateField('preparedBy', e.target.value)}
                  />
                </div>
                <div>
                  <label className="paper-field-label">License #</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="NY License #"
                    value={data.licenseNum}
                    onChange={(e) => updateField('licenseNum', e.target.value)}
                  />
                </div>
                <div>
                  <label className="paper-field-label">Date Prepared</label>
                  <input
                    type="date"
                    className="paper-input"
                    value={data.datePrepared}
                    onChange={(e) => updateField('datePrepared', e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 border-t border-slate-300 pt-2 text-center text-[8.5px] text-slate-600">
              BFI — Buyer&apos;s Financial Information &nbsp;|&nbsp; Prime America Real Estate, Inc. &nbsp;|&nbsp; New York State
              <br />
              This form does not constitute legal advice. Consult a licensed New York State attorney for legal guidance.
            </div>
          </div>
        )}
      </div>
    </Layout>
  )
}
