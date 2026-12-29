import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  Save,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { toast } from '@/lib/feedback'
import {
  buildDefaultFormTitle,
  createDefaultProposalData,
  generateProposalSlug,
  normalizeLegacyProposalData,
  sanitizePublicProposal,
  type ProposalFormData,
  type ProposalResponseRecord,
} from '@/domain/brokerage-forms'
import {
  createBrokerageForm,
  fetchPrefillListings,
  getBrokerageForm,
  updateBrokerageForm,
  type PrefillListingOption,
} from './forms-api'
import { ProposalPresentation } from './ProposalPresentation'

export function ProposalStudioPage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()

  const [formId, setFormId] = useState<string | null>(id && id !== 'new' ? id : null)
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [isPublished, setIsPublished] = useState(false)
  const [data, setData] = useState<ProposalFormData>(() => createDefaultProposalData())
  const [responses, setResponses] = useState<ProposalResponseRecord[]>([])
  const [listings, setListings] = useState<PrefillListingOption[]>([])
  const [rightTab, setRightTab] = useState<'preview' | 'responses'>('preview')
  const [loading, setLoading] = useState(Boolean(id && id !== 'new'))
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    void fetchPrefillListings().then(setListings)
  }, [])

  useEffect(() => {
    if (!id || id === 'new') {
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
        setSlug(record.slug || '')
        setIsPublished(record.is_published === 1)
        setData(normalizeLegacyProposalData(record.data || {}))
        setResponses(record.responses || [])
      })
      .catch((err) => {
        if (active) toast.error(err?.message || 'Could not load proposal')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  const updateField = <K extends keyof ProposalFormData>(key: K, value: ProposalFormData[K]) => {
    setData((prev) => ({ ...prev, [key]: value }))
  }

  const applyListingPrefill = (listingId: string) => {
    const found = listings.find((l) => l.id === listingId)
    if (!found) return
    setData((prev) => ({
      ...prev,
      buildingName: found.title || prev.buildingName,
      address: found.address || prev.address,
      units: found.units || prev.units,
      imageUrl: found.imageUrl || prev.imageUrl,
    }))
    toast.info(`Prefilled property details from "${found.title}".`)
  }

  const livePreviewPayload = useMemo(
    () =>
      sanitizePublicProposal(
        formId || 'preview',
        slug || 'preview',
        title || buildDefaultFormTitle('proposal', data),
        data,
        new Date().toISOString(),
      ),
    [formId, slug, title, data],
  )

  const publicUrl = slug ? `${window.location.origin}/proposal/${slug}` : ''

  const handleSave = async (overridePublished?: boolean) => {
    if (!data.buildingName.trim() && !data.clientName.trim()) {
      toast.warning('Please enter at least a Client Name or Building Name.')
      return
    }
    setSaving(true)
    const nextPublished =
      typeof overridePublished === 'boolean' ? overridePublished : isPublished
    try {
      const effectiveTitle = title.trim() || buildDefaultFormTitle('proposal', data)
      const desiredSlug = slug.trim() || generateProposalSlug(data.buildingName || effectiveTitle)

      const payload = {
        title: effectiveTitle,
        slug: desiredSlug,
        is_published: nextPublished,
        status: nextPublished ? ('published' as const) : ('draft' as const),
        visibility: 'brokerage' as const,
        data: data as unknown as Record<string, unknown>,
      }

      const saved = formId
        ? await updateBrokerageForm(formId, payload)
        : await createBrokerageForm({ ...payload, form_type: 'proposal' })

      setFormId(saved.id)
      setTitle(saved.title)
      setSlug(saved.slug || desiredSlug)
      setIsPublished(saved.is_published === 1)
      if (saved.responses) setResponses(saved.responses)

      if (!formId) {
        navigate(`/forms/proposals/${saved.id}`, { replace: true })
      }
      toast.success(
        saved.is_published === 1
          ? 'Proposal saved and published live.'
          : 'Proposal draft saved.',
      )
    } catch (err: any) {
      toast.error(err?.message || 'Could not save proposal')
    } finally {
      setSaving(false)
    }
  }

  const copyPublicLink = () => {
    if (!publicUrl) return
    void navigator.clipboard?.writeText(publicUrl).then(() => {
      setCopied(true)
      toast.success('Proposal client link copied.')
      window.setTimeout(() => setCopied(false), 1800)
    })
  }

  return (
    <Layout title="Proposal Studio">
      <div className="space-y-4">
        {/* Top Action Bar */}
        <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-3.5 shadow-2xs space-y-3">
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
                onChange={(e) => setTitle(e.target.value)}
                placeholder={buildDefaultFormTitle('proposal', data)}
                aria-label="Proposal title"
                className="min-w-[200px] flex-1 max-w-sm rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-semibold text-ws-ink-strong"
              />
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  isPublished
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-ws-subtle text-ws-ink-muted border border-ws-border'
                }`}
              >
                <Globe className="h-3 w-3" />
                {isPublished ? 'Published Live' : 'Draft (Not Public)'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {isPublished ? 'Unpublish / Save Draft' : 'Save Draft'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" />
                {isPublished ? 'Update Live Proposal' : 'Publish & Share Link'}
              </button>
            </div>
          </div>

          {publicUrl && (
            <div className="flex flex-wrap items-center gap-2 rounded-ws-sm border border-ws-border-subtle bg-ws-subtle/60 px-3 py-2 text-xs">
              <span className="font-semibold text-ws-ink-muted">Client Link:</span>
              <code className="flex-1 truncate text-ws-ink-strong">{publicUrl}</code>
              {!isPublished && (
                <span className="text-[11px] font-medium text-amber-700">
                  (Publish to activate public link)
                </span>
              )}
              <button
                type="button"
                onClick={copyPublicLink}
                className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              {isPublished && (
                <a
                  href={`/proposal/${encodeURIComponent(slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-primary hover:bg-ws-hover"
                >
                  Open Live <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-ws-ink-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading Proposal Studio…
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT EDITOR */}
            <aside className="xl:col-span-4 rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
                  Proposal Content
                </h2>
                {listings.length > 0 && (
                  <label className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-2 py-1 text-[11px] text-ws-ink-secondary">
                    <Building2 className="h-3 w-3 text-ws-primary" />
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) applyListingPrefill(e.target.value)
                        e.target.value = ''
                      }}
                      className="bg-transparent text-[11px] focus:outline-none max-w-[130px]"
                    >
                      <option value="">Prefill Listing…</option>
                      {listings.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Client / Owner Name *
                  </label>
                  <input
                    type="text"
                    value={data.clientName}
                    onChange={(e) => updateField('clientName', e.target.value)}
                    placeholder="e.g. Apex Holdings LLC"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Building / Property Name *
                  </label>
                  <input
                    type="text"
                    value={data.buildingName}
                    onChange={(e) => updateField('buildingName', e.target.value)}
                    placeholder="e.g. 62-86 60th Pl (Mixed Use Building)"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Property Address
                  </label>
                  <input
                    type="text"
                    value={data.address}
                    onChange={(e) => updateField('address', e.target.value)}
                    placeholder="e.g. 62-86 60th Pl, Ridgewood, NY 11385"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Units / Mix
                    </label>
                    <input
                      type="text"
                      value={data.units}
                      onChange={(e) => updateField('units', e.target.value)}
                      placeholder="e.g. 6 Residential, 2 Retail"
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      URL Slug
                    </label>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="auto-generated"
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-mono text-ws-ink-strong"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Hero Image URL (HTTPS)
                  </label>
                  <input
                    type="url"
                    value={data.imageUrl}
                    onChange={(e) => updateField('imageUrl', e.target.value)}
                    placeholder="https://…"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Hero Headline / Tagline
                  </label>
                  <input
                    type="text"
                    value={data.customTagline}
                    onChange={(e) => updateField('customTagline', e.target.value)}
                    placeholder="A Future Partnership in Property Stewardship"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                    Introduction Body (Leave blank for smart default)
                  </label>
                  <textarea
                    rows={3}
                    value={data.customBodyText}
                    onChange={(e) => updateField('customBodyText', e.target.value)}
                    placeholder="Custom intro paragraph for the owner…"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                  />
                </div>
              </div>

              {/* Fee Tiers */}
              <div className="border-t border-ws-border-subtle pt-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
                  Fee Structure &amp; Contact
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Strategic Fee
                    </label>
                    <input
                      type="text"
                      value={data.strategicFee}
                      onChange={(e) => updateField('strategicFee', e.target.value)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Ultimate Fee
                    </label>
                    <input
                      type="text"
                      value={data.ultimateFee}
                      onChange={(e) => updateField('ultimateFee', e.target.value)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Contact Email
                    </label>
                    <input
                      type="email"
                      value={data.contactEmail}
                      onChange={(e) => updateField('contactEmail', e.target.value)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ws-ink-secondary mb-1">
                      Contact Phone
                    </label>
                    <input
                      type="text"
                      value={data.contactPhone}
                      onChange={(e) => updateField('contactPhone', e.target.value)}
                      placeholder="(718) 555-0100"
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs text-ws-ink-strong"
                    />
                  </div>
                </div>
              </div>

              {/* Strictly Private Internal Notes */}
              <div className="border-t border-ws-border-subtle pt-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1 text-[11px] font-bold text-ws-ink-secondary">
                    <Lock className="h-3 w-3 text-amber-600" /> Internal Notes
                  </label>
                  <span className="text-[10px] font-semibold text-amber-700">
                    Private — never shown to client
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={data.internalNotes}
                  onChange={(e) => updateField('internalNotes', e.target.value)}
                  placeholder="Internal negotiation notes, owner context, follow-up dates…"
                  className="w-full rounded-ws-sm border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs text-ws-ink-strong"
                />
              </div>
            </aside>

            {/* RIGHT PANEL: Live Preview & Client Confirmations */}
            <section className="xl:col-span-8 rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-ws-border bg-ws-subtle/60 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRightTab('preview')}
                    className={`inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1 text-xs font-semibold cursor-pointer ${
                      rightTab === 'preview'
                        ? 'bg-ws-primary text-white'
                        : 'text-ws-ink-secondary hover:bg-ws-hover'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" /> Live Client Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('responses')}
                    className={`inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1 text-xs font-semibold cursor-pointer ${
                      rightTab === 'responses'
                        ? 'bg-ws-primary text-white'
                        : 'text-ws-ink-secondary hover:bg-ws-hover'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Client Confirmations ({responses.length})
                  </button>
                </div>
                <span className="text-[11px] text-ws-ink-muted">
                  Updates instantly as you edit
                </span>
              </div>

              {rightTab === 'preview' ? (
                <div className="max-h-[78vh] overflow-y-auto">
                  <ProposalPresentation proposal={livePreviewPayload} isPreview />
                </div>
              ) : (
                <div className="p-5 space-y-3 min-h-[360px]">
                  {responses.length === 0 ? (
                    <div className="rounded-ws-md border border-dashed border-ws-border py-14 text-center">
                      <MessageSquare className="mx-auto h-8 w-8 text-ws-ink-muted/60" />
                      <h3 className="mt-2 text-sm font-bold text-ws-ink-strong">
                        No client confirmations yet
                      </h3>
                      <p className="mt-1 text-xs text-ws-ink-muted">
                        When a property owner selects a management tier on the published proposal link, their confirmation appears here automatically.
                      </p>
                    </div>
                  ) : (
                    responses.map((resp) => (
                      <article
                        key={resp.id}
                        className="rounded-ws-md border border-ws-border bg-ws-surface p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                              {resp.selected_tier}
                            </span>
                            {resp.fee_structure && (
                              <span className="text-xs text-ws-ink-muted">{resp.fee_structure}</span>
                            )}
                          </div>
                          <span className="text-[11px] text-ws-ink-muted">
                            {new Date(resp.created_at).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-ws-ink-strong">
                          {resp.client_name} ·{' '}
                          <a href={`mailto:${resp.client_email}`} className="text-ws-primary hover:underline">
                            {resp.client_email}
                          </a>
                          {resp.client_phone && <> · {resp.client_phone}</>}
                        </div>
                        <p className="whitespace-pre-wrap rounded-ws-sm bg-ws-subtle/60 p-3 text-xs text-ws-ink-secondary">
                          {resp.message}
                        </p>
                      </article>
                    ))
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </Layout>
  )
}
