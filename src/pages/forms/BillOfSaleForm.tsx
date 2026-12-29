import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Loader2,
  Plus,
  Printer,
  Save,
  Trash2,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { toast } from '@/lib/feedback'
import {
  buildDefaultFormTitle,
  computeBillOfSaleTotals,
  createDefaultBillOfSaleData,
  formatCurrency,
  normalizeLegacyBillOfSaleData,
  type BillOfSaleAssetRow,
  type BillOfSaleFormData,
  type BrokerageFormStatus,
  type BrokerageFormVisibility,
} from '@/domain/brokerage-forms'
import {
  createBrokerageForm,
  fetchPrefillListings,
  getBrokerageForm,
  updateBrokerageForm,
  type PrefillListingOption,
} from './forms-api'
import './forms-print.css'

export function BillOfSalePage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()

  const [formId, setFormId] = useState<string | null>(id || null)
  const [title, setTitle] = useState('')
  const [titleCustomized, setTitleCustomized] = useState(false)
  const [status, setStatus] = useState<BrokerageFormStatus>('draft')
  const [visibility, setVisibility] = useState<BrokerageFormVisibility>('brokerage')
  const [data, setData] = useState<BillOfSaleFormData>(() => createDefaultBillOfSaleData())
  const [loading, setLoading] = useState(Boolean(id))
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [listings, setListings] = useState<PrefillListingOption[]>([])

  useEffect(() => {
    void fetchPrefillListings().then(setListings)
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
        setData(normalizeLegacyBillOfSaleData(record.data || {}))
        setLastSavedAt(record.updated_at)
        setDirty(false)
      })
      .catch((err) => {
        if (!active) return
        toast.error(err?.message || 'Could not load Bill of Sale')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  const totals = useMemo(() => computeBillOfSaleTotals(data), [data])

  const updateField = <K extends keyof BillOfSaleFormData>(
    key: K,
    value: BillOfSaleFormData[K],
  ) => {
    setData((prev) => ({ ...prev, [key]: value }))
    setDirty(true)
  }

  const updateAssetRow = (idx: number, key: keyof BillOfSaleAssetRow, val: string) => {
    setData((prev) => {
      const next = [...prev.assets]
      next[idx] = { ...next[idx], [key]: val }
      return { ...prev, assets: next }
    })
    setDirty(true)
  }

  const addAssetRows = (count: number) => {
    setData((prev) => ({
      ...prev,
      assets: [
        ...prev.assets,
        ...Array.from({ length: count }, (_, i) => ({
          id: `bos-asset-${Date.now()}-${i}`,
          qty: '',
          item: '',
          description: '',
          location: '',
          serialNumber: '',
          originalValue: '',
          currentValue: '',
        })),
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

  const applyListingPrefill = (listingId: string) => {
    const found = listings.find((l) => l.id === listingId)
    if (!found) return
    setData((prev) => ({
      ...prev,
      bizAddress: found.address || prev.bizAddress,
      totalPrice: found.price ? `$${found.price.toLocaleString()}` : prev.totalPrice,
    }))
    setDirty(true)
    toast.info(`Prefilled address and price from "${found.title}".`)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const effectiveTitle =
        (titleCustomized && title.trim()) || buildDefaultFormTitle('bill_of_sale', data)
      const payload = {
        title: effectiveTitle,
        status,
        visibility,
        data: data as unknown as Record<string, unknown>,
      }

      const saved = formId
        ? await updateBrokerageForm(formId, payload)
        : await createBrokerageForm({ ...payload, form_type: 'bill_of_sale' })

      setFormId(saved.id)
      setTitle(saved.title)
      setLastSavedAt(saved.updated_at)
      setDirty(false)
      if (!formId) {
        navigate(`/forms/bill-of-sale/${saved.id}`, { replace: true })
      }
      toast.success('Bill of Sale saved to Forms Vault.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not save Bill of Sale')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Layout title="Bill of Sale">
      <div className="space-y-4">
        {/* Sticky Action Bar */}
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
                placeholder={buildDefaultFormTitle('bill_of_sale', data)}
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
                <option value="brokerage">Brokerage Shared</option>
                <option value="private">Private</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {listings.length > 0 && (
                <label className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2 py-1 text-xs text-ws-ink-secondary">
                  <Building2 className="h-3.5 w-3.5 text-ws-primary" />
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) applyListingPrefill(e.target.value)
                      e.target.value = ''
                    }}
                    className="bg-transparent text-xs focus:outline-none max-w-[140px]"
                  >
                    <option value="">Prefill from Listing…</option>
                    {listings.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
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
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-ws-border-subtle pt-2 text-[11px] text-ws-ink-muted">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Scheduled Assets: <strong className="text-ws-ink-strong">{totals.filledAssetCount}</strong>
              </span>
              <span>
                Total Original Value:{' '}
                <strong className="text-ws-ink-strong">{formatCurrency(totals.totalOriginalValue)}</strong>
              </span>
              <span>
                Total Current Value:{' '}
                <strong className="text-ws-ink-strong">{formatCurrency(totals.totalCurrentValue)}</strong>
              </span>
            </div>
            <span>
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
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading Bill of Sale…
          </div>
        ) : (
          <div className="brokerage-paper-sheet">
            <div className="paper-header">
              <h1 className="text-lg font-bold uppercase tracking-wider">
                Bill of Sale — Schedule of Assets
              </h1>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-700 mt-0.5">
                Legal Transfer of Ownership &amp; Assets &nbsp;|&nbsp; Prime America Real Estate, Inc.
              </p>
            </div>

            {/* 1. Core Bill of Sale Info */}
            <div className="paper-section">
              <div className="paper-section-title">1. Core Bill of Sale Information</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2">
                <div>
                  <label className="paper-field-label">Seller Legal Name</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="Enter Full Legal Name / Entity"
                    value={data.sellerName}
                    onChange={(e) => updateField('sellerName', e.target.value)}
                  />
                </div>
                <div>
                  <label className="paper-field-label">Buyer Legal Name</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="Enter Full Legal Name / Entity"
                    value={data.buyerName}
                    onChange={(e) => updateField('buyerName', e.target.value)}
                  />
                </div>
              </div>
              <div className="mb-2">
                <label className="paper-field-label">Legal Business Name &amp; Description</label>
                <input
                  type="text"
                  className="paper-input"
                  placeholder="e.g. Deli / Grocery LLC, State of Incorporation"
                  value={data.bizName}
                  onChange={(e) => updateField('bizName', e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-2">
                <div>
                  <label className="paper-field-label">Primary Business Address</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="Physical Address"
                    value={data.bizAddress}
                    onChange={(e) => updateField('bizAddress', e.target.value)}
                  />
                </div>
                <div>
                  <label className="paper-field-label">Financial Terms (Total Price)</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="$"
                    value={data.totalPrice}
                    onChange={(e) => updateField('totalPrice', e.target.value)}
                  />
                </div>
                <div>
                  <label className="paper-field-label">Date of Transfer</label>
                  <input
                    type="date"
                    className="paper-input"
                    value={data.transferDate}
                    onChange={(e) => updateField('transferDate', e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="paper-field-label">&ldquo;As-Is&rdquo; Status / Warranties</label>
                <div className="flex flex-wrap items-center gap-4 mt-1">
                  <label className="inline-flex items-center gap-1.5 text-[10px]">
                    <input
                      type="checkbox"
                      checked={data.asIs}
                      onChange={(e) => updateField('asIs', e.target.checked)}
                    />
                    Sold &ldquo;As-Is&rdquo; (No Warranties)
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[10px]">
                    <input
                      type="checkbox"
                      checked={data.customWarranty}
                      onChange={(e) => updateField('customWarranty', e.target.checked)}
                    />
                    Specific Warranties Included (attach exhibit)
                  </label>
                </div>
              </div>
            </div>

            {/* 2. Schedule of Physical Assets (Exhibit A) */}
            <div className="paper-section">
              <div className="paper-section-title flex items-center justify-between gap-2">
                <span>2. Schedule of Physical Assets (Exhibit A)</span>
                <div className="no-print flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => addAssetRows(1)}
                    className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[9px] font-bold text-slate-800 border border-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <Plus className="h-2.5 w-2.5" /> Add Row
                  </button>
                  <button
                    type="button"
                    onClick={() => addAssetRows(10)}
                    className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[9px] font-bold text-slate-800 border border-slate-400 hover:bg-slate-100 cursor-pointer"
                  >
                    <Plus className="h-2.5 w-2.5" /> +10 Rows
                  </button>
                </div>
              </div>

              <table className="paper-table">
                <thead>
                  <tr>
                    <th className="w-[6%] text-center">Qty</th>
                    <th className="w-[15%]">Item</th>
                    <th className="w-[24%]">Full Description</th>
                    <th className="w-[13%]">Location</th>
                    <th className="w-[14%]">Serial # / ID</th>
                    <th className="w-[12%] text-right">Original Val</th>
                    <th className="w-[12%] text-right">Current Val</th>
                    <th className="no-print w-[4%]" />
                  </tr>
                </thead>
                <tbody>
                  {data.assets.map((row, idx) => (
                    <tr key={row.id}>
                      <td>
                        <input
                          type="text"
                          className="text-center"
                          value={row.qty}
                          onChange={(e) => updateAssetRow(idx, 'qty', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder={idx === 0 ? 'e.g. Slicer' : ''}
                          value={row.item}
                          onChange={(e) => updateAssetRow(idx, 'item', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder={idx === 0 ? 'Deli Slicer Model X' : ''}
                          value={row.description}
                          onChange={(e) => updateAssetRow(idx, 'description', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder={idx === 0 ? 'Kitchen' : ''}
                          value={row.location}
                          onChange={(e) => updateAssetRow(idx, 'location', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder={idx === 0 ? 'SN12345' : ''}
                          value={row.serialNumber}
                          onChange={(e) => updateAssetRow(idx, 'serialNumber', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.originalValue}
                          onChange={(e) => updateAssetRow(idx, 'originalValue', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="text-right"
                          placeholder="$"
                          value={row.currentValue}
                          onChange={(e) => updateAssetRow(idx, 'currentValue', e.target.value)}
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
                    <td className="text-center">{totals.totalQuantity}</td>
                    <td colSpan={4}>
                      SCHEDULED ASSET TOTALS ({totals.filledAssetCount} LINE ITEMS)
                    </td>
                    <td className="text-right">{formatCurrency(totals.totalOriginalValue)}</td>
                    <td className="text-right">{formatCurrency(totals.totalCurrentValue)}</td>
                    <td className="no-print" />
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 3. Inventory Schedule */}
            <div className="paper-section">
              <div className="paper-section-title">3. Inventory Schedule (Stock in Trade)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="paper-field-label">Saleable Stock Value / Description</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="Grocery products, beverages, packaged goods"
                    value={data.saleableStock}
                    onChange={(e) => updateField('saleableStock', e.target.value)}
                  />
                </div>
                <div>
                  <label className="paper-field-label">Perishables Info / Expiration Checks</label>
                  <input
                    type="text"
                    className="paper-input"
                    placeholder="Meats, cheeses — weights & dates verified"
                    value={data.perishablesInfo}
                    onChange={(e) => updateField('perishablesInfo', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 4 & 5. Intangibles & Licenses */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2.5">
              <div className="paper-section !mb-0">
                <div className="paper-section-title">4. Intangible &amp; Intellectual Property</div>
                <label className="paper-field-label">Items Transferred:</label>
                <div className="flex flex-wrap gap-3 mt-1.5">
                  {(
                    [
                      { key: 'goodwill', label: 'Goodwill' },
                      { key: 'businessName', label: 'Biz Name / Brand' },
                      { key: 'digitalSocial', label: 'Digital / Social Media' },
                      { key: 'customerVendorLists', label: 'Customer / Vendor Lists' },
                    ] as const
                  ).map((item) => (
                    <label key={item.key} className="inline-flex items-center gap-1.5 text-[10px]">
                      <input
                        type="checkbox"
                        checked={data.intangibles[item.key]}
                        onChange={(e) =>
                          updateField('intangibles', {
                            ...data.intangibles,
                            [item.key]: e.target.checked,
                          })
                        }
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="paper-section !mb-0">
                <div className="paper-section-title">5. Licenses, Permits &amp; Contracts</div>
                <label className="paper-field-label">Assigned Agreements:</label>
                <div className="flex flex-wrap gap-3 mt-1.5">
                  {(
                    [
                      { key: 'operatingFoodLicense', label: 'Operating / Food License' },
                      { key: 'leaseAssumption', label: 'Building Lease Assumption' },
                      { key: 'vendorContracts', label: 'Vendor Contracts' },
                    ] as const
                  ).map((item) => (
                    <label key={item.key} className="inline-flex items-center gap-1.5 text-[10px]">
                      <input
                        type="checkbox"
                        checked={data.licenses[item.key]}
                        onChange={(e) =>
                          updateField('licenses', {
                            ...data.licenses,
                            [item.key]: e.target.checked,
                          })
                        }
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* 6. Regulatory Compliance & Signatures */}
            <div className="paper-section">
              <div className="paper-section-title">6. Regulatory Compliance &amp; Execution</div>
              <div className="flex flex-wrap gap-5 mb-3">
                <label className="inline-flex items-center gap-1.5 text-[10px]">
                  <input
                    type="checkbox"
                    checked={data.compliance.uccSearchesCompleted}
                    onChange={(e) =>
                      updateField('compliance', {
                        ...data.compliance,
                        uccSearchesCompleted: e.target.checked,
                      })
                    }
                  />
                  UCC Searches Completed (Assets clear of liens)
                </label>
                <label className="inline-flex items-center gap-1.5 text-[10px]">
                  <input
                    type="checkbox"
                    checked={data.compliance.bulkSaleFiled}
                    onChange={(e) =>
                      updateField('compliance', {
                        ...data.compliance,
                        bulkSaleFiled: e.target.checked,
                      })
                    }
                  />
                  Bulk Sale Notification Filed (NY Form AU-196.10)
                </label>
              </div>

              <div className="mb-3">
                <label className="paper-field-label">Special Terms / Notes</label>
                <textarea
                  rows={2}
                  className="paper-input resize-y"
                  placeholder="Optional closing notes, exclusions, or exhibit references..."
                  value={data.additionalNotes}
                  onChange={(e) => updateField('additionalNotes', e.target.value)}
                />
              </div>

              <div className="grid grid-cols-3 gap-6 mt-8">
                <div className="border-t border-slate-900 pt-1 text-center text-[10px]">
                  Seller Signature &amp; Date
                </div>
                <div className="border-t border-slate-900 pt-1 text-center text-[10px]">
                  Buyer Signature &amp; Date
                </div>
                <div className="border-t border-slate-900 pt-1 text-center text-[10px]">
                  Notary Public Signature &amp; Seal
                </div>
              </div>
            </div>

            <div className="mt-3 border-t border-slate-300 pt-2 text-center text-[8.5px] text-slate-600">
              Bill of Sale — Schedule of Assets &nbsp;|&nbsp; Prime America Real Estate, Inc. &nbsp;|&nbsp; New York State
              <br />
              This template is for organizational and preparation purposes and does not constitute legal advice. Have a licensed NY attorney review before execution.
            </div>
          </div>
        )}
      </div>
    </Layout>
  )
}
