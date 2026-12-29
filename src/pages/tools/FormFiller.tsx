import { useEffect, useRef, useState } from 'react'
import { Building2, Check, Copy, Download, FileText, Plus, Trash2, Upload } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { toast } from '@/lib/feedback'

interface FormFieldRow {
  id: string
  label: string
  value: string
}

const DEFAULT_FIELDS: FormFieldRow[] = [
  { id: 'f-client', label: 'Client / Buyer Name', value: '' },
  { id: 'f-address', label: 'Property Address', value: '' },
  { id: 'f-price', label: 'Offer / List Price', value: '' },
  { id: 'f-agent', label: 'Listing Agent', value: '' },
  { id: 'f-brokerage', label: 'Brokerage Name', value: 'Prime America Real Estate' },
]

export function FormFillerPage() {
  const [searchParams] = useSearchParams()
  const isEmbed = searchParams.get('embed') === 'true'

  const [file, setFile] = useState<File | null>(null)
  const [listings, setListings] = useState<any[]>([])
  const [selectedListingId, setSelectedListingId] = useState('')
  const [fields, setFields] = useState<FormFieldRow[]>(DEFAULT_FIELDS)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/listings?directory=1&view=brokerage&status=all&limit=50', {
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = data?.listings || data?.data || []
        if (Array.isArray(list)) setListings(list)
      })
      .catch(() => {})
  }, [])

  const applyListing = (listingId: string) => {
    setSelectedListingId(listingId)
    const found = listings.find((l) => l.id === listingId)
    if (!found) return
    const price = found.price ? `$${Number(found.price).toLocaleString()}` : ''
    setFields((prev) =>
      prev.map((row) => {
        if (row.id === 'f-address') return { ...row, value: found.address || found.name || '' }
        if (row.id === 'f-price') return { ...row, value: price }
        if (row.id === 'f-agent') return { ...row, value: found.listingAgentName || '' }
        return row
      }),
    )
    toast.info(`Prefilled property details from "${found.address || found.name}".`)
  }

  const updateField = (id: string, key: 'label' | 'value', val: string) => {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, [key]: val } : f)))
  }

  const addField = () => {
    setFields((prev) => [
      ...prev,
      { id: `custom-${Date.now()}`, label: 'Custom Field', value: '' },
    ])
  }

  const removeField = (id: string) => {
    setFields((prev) => prev.filter((f) => f.id !== id))
  }

  const copyValue = (row: FormFieldRow) => {
    if (!row.value.trim()) return
    void navigator.clipboard?.writeText(row.value).then(() => {
      setCopiedId(row.id)
      toast.success(`Copied ${row.label}.`)
      window.setTimeout(() => setCopiedId((curr) => (curr === row.id ? null : curr)), 1400)
    })
  }

  const copySummarySheet = () => {
    const text = fields
      .filter((f) => f.value.trim())
      .map((f) => `${f.label}: ${f.value}`)
      .join('\n')
    if (!text) {
      toast.warning('Enter at least one field value before copying.')
      return
    }
    void navigator.clipboard?.writeText(text).then(() => {
      toast.success('Copied all field values to clipboard.')
    })
  }

  const downloadDataSheet = () => {
    const lines = [
      `Form Data Sheet${file ? ` — ${file.name}` : ''}`,
      `Generated: ${new Date().toLocaleString()}`,
      '',
      ...fields.map((f) => `${f.label}: ${f.value || '—'}`),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `form-prep-${new Date().toISOString().slice(0, 10)}.txt`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Downloaded form prep data sheet.')
  }

  const content = (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">
                Form Data Prep &amp; PDF Worksheet
              </h2>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                Beta
              </span>
            </div>
            <p className="text-sm text-ws-ink-muted">
              Pull listing details into a structured worksheet for fast copy-paste into NY DOS and brokerage PDF forms.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/forms"
            className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-primary hover:bg-ws-hover"
          >
            <FileText className="h-3.5 w-3.5" /> Forms &amp; Proposals Vault
          </Link>
          <button
            type="button"
            onClick={copySummarySheet}
            className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" /> Copy All Values
          </button>
          <button
            type="button"
            onClick={downloadDataSheet}
            className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Download Sheet
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Template Reference & Listing Prefill */}
        <div className="space-y-4">
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-ws-ink-strong flex items-center gap-1.5">
              <Building2 className="h-4 w-4 text-ws-primary" /> Prefill from Listings
            </h3>
            <select
              value={selectedListingId}
              onChange={(e) => applyListing(e.target.value)}
              className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink-strong"
            >
              <option value="">Select a brokerage listing…</option>
              {listings.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.address || l.name}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-ws-ink-muted">
              Automatically populates Property Address, Price, and Listing Agent fields.
            </p>
          </div>

          <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-ws-ink-strong">Reference PDF (Optional)</h3>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="rounded-ws-md border-2 border-dashed border-ws-border p-6 text-center hover:bg-ws-hover transition-colors cursor-pointer"
            >
              <Upload className="h-7 w-7 text-ws-ink-muted mx-auto mb-2" />
              <p className="text-xs font-semibold text-ws-ink-strong">
                {file ? file.name : 'Attach local PDF reference'}
              </p>
              <p className="text-[11px] text-ws-ink-muted mt-1">
                {file ? `${Math.round(file.size / 1024)} KB · Stays locally in your browser` : 'Click to choose a PDF form'}
              </p>
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="application/pdf"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] || null
                  setFile(chosen)
                  if (chosen) toast.info(`Attached reference "${chosen.name}".`)
                }}
              />
            </div>
          </div>
        </div>

        {/* Right: Editable Fields */}
        <div className="lg:col-span-2 rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ws-ink-strong">Worksheet Fields</h3>
            <button
              type="button"
              onClick={addField}
              className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Field
            </button>
          </div>

          <div className="space-y-3">
            {fields.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-ws-md border border-ws-border-subtle bg-ws-subtle/40 p-2.5"
              >
                <input
                  value={row.label}
                  onChange={(e) => updateField(row.id, 'label', e.target.value)}
                  aria-label="Field label"
                  className="sm:col-span-4 rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-secondary"
                />
                <input
                  value={row.value}
                  onChange={(e) => updateField(row.id, 'value', e.target.value)}
                  placeholder={`Enter ${row.label.toLowerCase()}…`}
                  className="sm:col-span-6 rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                />
                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    disabled={!row.value.trim()}
                    onClick={() => copyValue(row)}
                    title="Copy value"
                    className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-surface hover:text-ws-ink disabled:opacity-35 cursor-pointer"
                  >
                    {copiedId === row.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeField(row.id)}
                    title="Remove field"
                    className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )

  if (isEmbed) {
    return <div className="min-h-screen bg-ws-canvas p-4">{content}</div>
  }

  return <Layout title="Form Data Prep">{content}</Layout>
}
