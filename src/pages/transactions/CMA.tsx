import { useEffect, useState } from 'react'
import {
  BarChart3,
  Building2,
  Calculator,
  FolderOpen,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { PROPERTY_TYPES, NY_BOROUGHS } from '@/utils/constants'
import { confirmAction, toast } from '@/lib/feedback'

interface Comparable {
  id: string
  address: string
  soldPrice: number
  sqft: number
  beds: number
  baths: number
  soldDate: string
  adjustments: number
}

interface SavedCMA {
  id: string
  savedAt: string
  subjectAddress: string
  subjectCity: string
  subjectType: string
  subjectSqft: string
  comps: Comparable[]
}

const STORAGE_KEY = 're_workspace_saved_cmas_v1'

const SAMPLE_COMPS: Comparable[] = [
  {
    id: 'sample-1',
    address: '100 Park Ave #12A',
    soldPrice: 950_000,
    sqft: 900,
    beds: 2,
    baths: 1,
    soldDate: new Date(Date.now() - 45 * 86400_000).toISOString().slice(0, 10),
    adjustments: 15_000,
  },
  {
    id: 'sample-2',
    address: '220 E 65th St #8B',
    soldPrice: 1_100_000,
    sqft: 1050,
    beds: 2,
    baths: 2,
    soldDate: new Date(Date.now() - 75 * 86400_000).toISOString().slice(0, 10),
    adjustments: -20_000,
  },
  {
    id: 'sample-3',
    address: '55 Water St #34C',
    soldPrice: 875_000,
    sqft: 850,
    beds: 1,
    baths: 1,
    soldDate: new Date(Date.now() - 25 * 86400_000).toISOString().slice(0, 10),
    adjustments: 30_000,
  },
]

function fmt(n: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n)
}

function loadSavedCmas(): SavedCMA[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function CMAPage() {
  const [activeCmaId, setActiveCmaId] = useState<string | null>(null)
  const [savedCmas, setSavedCmas] = useState<SavedCMA[]>(() => loadSavedCmas())
  const [listings, setListings] = useState<any[]>([])
  const [selectedListingId, setSelectedListingId] = useState('')

  const [subjectAddress, setSubjectAddress] = useState('')
  const [subjectCity, setSubjectCity] = useState('Manhattan')
  const [subjectType, setSubjectType] = useState('condo')
  const [subjectSqft, setSubjectSqft] = useState('')
  const [comps, setComps] = useState<Comparable[]>([])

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

  const persistSaved = (next: SavedCMA[]) => {
    setSavedCmas(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {}
  }

  function applyListingAsSubject(listingId: string) {
    setSelectedListingId(listingId)
    const found = listings.find((l) => l.id === listingId)
    if (!found) return
    setSubjectAddress(found.address || found.name || '')
    const city = String(found.city || '')
    const matchedBorough = NY_BOROUGHS.find((b) => city.toLowerCase().includes(b.toLowerCase()))
    if (matchedBorough) setSubjectCity(matchedBorough)
    if (found.sqft) setSubjectSqft(String(found.sqft))
    const rawType = String(found.propertyType || found.type || '').toLowerCase()
    if (rawType.includes('condo') || rawType.includes('co-op')) setSubjectType('condo')
    else if (rawType.includes('multi')) setSubjectType('multi-family')
    else if (rawType.includes('rental') || rawType.includes('lease')) setSubjectType('rental')
    else if (rawType.includes('commercial')) setSubjectType('commercial')
    else if (rawType.includes('land')) setSubjectType('land')
    else setSubjectType('residential')
    toast.info(`Loaded "${found.address || found.name}" as subject property.`)
  }

  function addComp() {
    setComps((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        address: '',
        soldPrice: 0,
        sqft: 0,
        beds: 0,
        baths: 0,
        soldDate: '',
        adjustments: 0,
      },
    ])
  }

  function removeComp(id: string) {
    setComps((prev) => prev.filter((c) => c.id !== id))
  }

  function updateComp(id: string, field: keyof Comparable, val: string | number) {
    setComps((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: val } : c)))
  }

  function saveCurrentCma() {
    const label = subjectAddress.trim() || `${subjectCity} CMA`
    const id = activeCmaId || `cma-${Date.now()}`
    const entry: SavedCMA = {
      id,
      savedAt: new Date().toISOString(),
      subjectAddress: label,
      subjectCity,
      subjectType,
      subjectSqft,
      comps,
    }
    const next = [entry, ...savedCmas.filter((c) => c.id !== id)].slice(0, 25)
    persistSaved(next)
    setActiveCmaId(id)
    toast.success(`Saved CMA for "${label}".`)
  }

  function loadCma(item: SavedCMA) {
    setActiveCmaId(item.id)
    setSubjectAddress(item.subjectAddress)
    setSubjectCity(item.subjectCity)
    setSubjectType(item.subjectType)
    setSubjectSqft(item.subjectSqft)
    setComps(item.comps)
    toast.info(`Loaded saved CMA "${item.subjectAddress}".`)
  }

  async function deleteSavedCma(item: SavedCMA) {
    if (!(await confirmAction(`Delete saved CMA "${item.subjectAddress}"?`))) return
    const next = savedCmas.filter((c) => c.id !== item.id)
    persistSaved(next)
    if (activeCmaId === item.id) setActiveCmaId(null)
    toast.success('Deleted saved CMA.')
  }

  const pricedComps = comps.filter((c) => c.soldPrice > 0)
  const adjustedValues = pricedComps.map((c) => c.soldPrice + c.adjustments)
  const avgAdjusted =
    adjustedValues.length > 0
      ? adjustedValues.reduce((a, b) => a + b, 0) / adjustedValues.length
      : 0
  const minVal = adjustedValues.length > 0 ? Math.min(...adjustedValues) : 0
  const maxVal = adjustedValues.length > 0 ? Math.max(...adjustedValues) : 0

  const ppsf = pricedComps
    .filter((c) => c.sqft > 0)
    .map((c) => (c.soldPrice + c.adjustments) / c.sqft)
  const avgPpsf = ppsf.length > 0 ? ppsf.reduce((a, b) => a + b, 0) / ppsf.length : 0
  const subjectEstFromPpsf =
    avgPpsf > 0 && Number(subjectSqft) > 0 ? avgPpsf * Number(subjectSqft) : null

  return (
    <Layout title="Comparative Market Analysis">
      <div className="space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4 print:border-b-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary print:hidden">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">
                Comparative Market Analysis
              </h2>
              <p className="text-sm text-ws-ink-muted">
                Build adjusted comparable valuations, pull subject properties from Listings, and print client handouts.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {comps.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setComps(SAMPLE_COMPS)
                  toast.info('Loaded 3 sample comparable sales.')
                }}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" /> Load Sample Comps
              </button>
            )}
            <button
              type="button"
              onClick={saveCurrentCma}
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" /> Save CMA
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
          </div>
        </header>

        {/* Saved CMAs strip */}
        {savedCmas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-ws-md border border-ws-border bg-ws-subtle/60 px-3.5 py-2.5 print:hidden">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ws-ink-muted">
              <FolderOpen className="h-3.5 w-3.5" /> Saved CMAs:
            </span>
            {savedCmas.map((item) => (
              <div
                key={item.id}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${
                  activeCmaId === item.id
                    ? 'border-ws-primary bg-ws-primary-soft text-ws-primary font-semibold'
                    : 'border-ws-border bg-ws-surface text-ws-ink-secondary'
                }`}
              >
                <button
                  type="button"
                  onClick={() => loadCma(item)}
                  className="hover:underline cursor-pointer"
                >
                  {item.subjectAddress}
                </button>
                <button
                  type="button"
                  onClick={() => deleteSavedCma(item)}
                  aria-label={`Delete saved CMA ${item.subjectAddress}`}
                  className="text-ws-ink-muted hover:text-red-600 cursor-pointer ml-0.5"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Subject Property + Valuation Summary */}
          <div className="lg:col-span-1 space-y-4">
            <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-ws-ink-strong">Subject Property</h3>
              </div>

              {listings.length > 0 && (
                <div className="print:hidden">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted mb-1 flex items-center gap-1">
                    <Building2 className="h-3 w-3" /> Pull from Brokerage Listings
                  </label>
                  <select
                    value={selectedListingId}
                    onChange={(e) => applyListingAsSubject(e.target.value)}
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-subtle/50 px-3 py-2 text-xs text-ws-ink-strong"
                  >
                    <option value="">Choose a listing to prefill…</option>
                    {listings.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.address || l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-ws-ink-secondary">
                  Address
                  <input
                    value={subjectAddress}
                    onChange={(e) => setSubjectAddress(e.target.value)}
                    placeholder="123 Main St, Apt 4B"
                    className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
                  />
                </label>

                <label className="block text-xs font-semibold text-ws-ink-secondary">
                  Borough / City
                  <select
                    value={subjectCity}
                    onChange={(e) => setSubjectCity(e.target.value)}
                    className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong"
                  >
                    {NY_BOROUGHS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block text-xs font-semibold text-ws-ink-secondary">
                    Type
                    <select
                      value={subjectType}
                      onChange={(e) => setSubjectType(e.target.value)}
                      className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong"
                    >
                      {PROPERTY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-ws-ink-secondary">
                    Sq Ft
                    <input
                      type="number"
                      min="0"
                      value={subjectSqft}
                      onChange={(e) => setSubjectSqft(e.target.value)}
                      placeholder="1000"
                      className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Valuation Summary */}
            <div className="rounded-ws-lg border border-ws-border bg-ws-primary p-5 text-white shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <Calculator className="h-4 w-4 text-brand-gold" />
                <h3 className="text-sm font-bold">Valuation Summary</h3>
              </div>

              <div className="space-y-3">
                <div className="bg-white/10 rounded-ws-md p-3">
                  <p className="text-[11px] text-white/70 mb-0.5">Average Adjusted Value</p>
                  <p className="text-2xl font-bold text-brand-gold tabular-nums">
                    {avgAdjusted > 0 ? fmt(avgAdjusted) : '—'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white/10 rounded-ws-md p-3">
                    <p className="text-[11px] text-white/70 mb-0.5">Low</p>
                    <p className="font-bold tabular-nums">{minVal > 0 ? fmt(minVal) : '—'}</p>
                  </div>
                  <div className="bg-white/10 rounded-ws-md p-3">
                    <p className="text-[11px] text-white/70 mb-0.5">High</p>
                    <p className="font-bold tabular-nums">{maxVal > 0 ? fmt(maxVal) : '—'}</p>
                  </div>
                </div>
                <div className="bg-white/10 rounded-ws-md p-3">
                  <p className="text-[11px] text-white/70 mb-0.5">Avg Price / Sq Ft</p>
                  <p className="font-bold tabular-nums">
                    {avgPpsf > 0 ? `${fmt(avgPpsf)}/sf` : '—'}
                  </p>
                </div>
                {subjectEstFromPpsf && (
                  <div className="bg-brand-gold/20 border border-brand-gold/40 rounded-ws-md p-3">
                    <p className="text-[11px] text-brand-gold mb-0.5">
                      Estimated Subject Value (PPSF)
                    </p>
                    <p className="text-lg font-bold text-brand-gold tabular-nums">
                      {fmt(subjectEstFromPpsf)}
                    </p>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-white/60 mt-4">
                Based on {pricedComps.length} priced comparable sale{pricedComps.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>

          {/* Right: Comparables */}
          <div className="lg:col-span-2">
            <div className="rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-ws-border">
                <div>
                  <h3 className="text-sm font-bold text-ws-ink-strong">Comparable Sales</h3>
                  <p className="text-xs text-ws-ink-muted mt-0.5">
                    Enter recent closed sales and dollar adjustments (+/-) relative to the subject property.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addComp}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer print:hidden"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Comp
                </button>
              </div>

              {comps.length === 0 ? (
                <div className="p-12 text-center">
                  <BarChart3 className="h-9 w-9 text-ws-ink-muted opacity-35 mx-auto mb-3" />
                  <p className="text-sm font-semibold text-ws-ink-strong">No comparable sales yet</p>
                  <p className="text-xs text-ws-ink-muted mt-1 max-w-sm mx-auto">
                    Add closed comparable sales manually or load sample comparables to preview calculations.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={addComp}
                      className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add First Comp
                    </button>
                    <button
                      type="button"
                      onClick={() => setComps(SAMPLE_COMPS)}
                      className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Load Sample Comps
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-ws-border-subtle">
                  {comps.map((comp, idx) => (
                    <div key={comp.id} className="p-5">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-bold text-ws-ink-muted uppercase tracking-wider">
                          Comp #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeComp(comp.id)}
                          aria-label={`Remove comparable #${idx + 1}`}
                          className="rounded-ws-xs p-1 text-ws-ink-muted hover:bg-red-50 hover:text-red-600 cursor-pointer print:hidden"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <input
                          placeholder="Comparable property address"
                          value={comp.address}
                          onChange={(e) => updateComp(comp.id, 'address', e.target.value)}
                          className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong sm:col-span-2 lg:col-span-4"
                        />

                        <label className="block text-[11px] font-semibold text-ws-ink-muted">
                          Sold Price ($)
                          <input
                            type="number"
                            min="0"
                            value={comp.soldPrice || ''}
                            onChange={(e) => updateComp(comp.id, 'soldPrice', Number(e.target.value))}
                            placeholder="0"
                            className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink-strong tabular-nums"
                          />
                        </label>

                        <label className="block text-[11px] font-semibold text-ws-ink-muted">
                          Sq Ft
                          <input
                            type="number"
                            min="0"
                            value={comp.sqft || ''}
                            onChange={(e) => updateComp(comp.id, 'sqft', Number(e.target.value))}
                            placeholder="0"
                            className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink-strong tabular-nums"
                          />
                        </label>

                        <label className="block text-[11px] font-semibold text-ws-ink-muted">
                          Sold Date
                          <input
                            type="date"
                            value={comp.soldDate}
                            onChange={(e) => updateComp(comp.id, 'soldDate', e.target.value)}
                            className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink-strong"
                          />
                        </label>

                        <label className="block text-[11px] font-semibold text-ws-ink-muted">
                          Net Adjustments ($)
                          <input
                            type="number"
                            value={comp.adjustments || ''}
                            onChange={(e) => updateComp(comp.id, 'adjustments', Number(e.target.value))}
                            placeholder="0"
                            className="mt-1 w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink-strong tabular-nums"
                          />
                        </label>
                      </div>

                      {comp.soldPrice > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-ws-sm border border-ws-border-subtle bg-ws-subtle/70 px-3.5 py-2 text-xs">
                          <span className="text-ws-ink-muted">Adjusted Value:</span>
                          <span className="font-bold text-ws-ink-strong tabular-nums">
                            {fmt(comp.soldPrice + comp.adjustments)}
                          </span>
                          {comp.sqft > 0 && (
                            <span className="text-ws-ink-muted tabular-nums">
                              ({fmt((comp.soldPrice + comp.adjustments) / comp.sqft)}/sf)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
