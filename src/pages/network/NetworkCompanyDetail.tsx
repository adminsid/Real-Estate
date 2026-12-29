import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Award,
  Building2,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  TrendingUp,
  User2,
  Users,
  X,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { SkeletonBlock, SkeletonCard } from '@/components/common/SkeletonLoader'
import { CompanyLogo } from '@/components/network/CompanyLogo'
import { useAuth } from '@/context/AuthContext'
import { formatMapsUrl, safeExternalUrl } from '@/domain/network-companies'

interface CompanyProfile {
  slug: string
  name: string
  domain: string | null
  website: string | null
  logo_url: string | null
  description: string | null
  industry: string | null
  phone: string | null
  address: string | null
  headquarters: string | null
  notes: string | null
  is_preferred: boolean
  enrichment_source: string | null
  enrichment_status: string | null
  enriched_at: string | null
  manual_fields: string[]
  people_count: number
  shared_people_count: number
  avg_rating: number
  total_referrals: number
  successful_referrals: number
  types: string[]
}

interface CompanyPerson {
  id: string
  name: string
  title?: string | null
  type?: string | null
  email?: string | null
  phone?: string | null
  telephone?: string | null
  picture_url?: string | null
  experience_rating?: number | null
  total_referrals?: number | null
  successful_referrals?: number | null
  is_private?: number | boolean
}

function formatTypeLabel(type?: string | null): string {
  if (!type) return 'Partner'
  return type
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function NetworkCompanyDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = Boolean(user && ['admin', 'broker'].includes(user.role))

  const [isLoading, setIsLoading] = useState(true)
  const [company, setCompany] = useState<CompanyProfile | null>(null)
  const [people, setPeople] = useState<CompanyPerson[]>([])
  const [isEnriching, setIsEnriching] = useState(false)
  const [enrichNotice, setEnrichNotice] = useState<string | null>(null)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [draft, setDraft] = useState({
    name: '',
    industry: '',
    website: '',
    phone: '',
    headquarters: '',
    address: '',
    description: '',
    logo_url: '',
    notes: '',
    is_preferred: false,
  })
  const autoEnrichedSlugRef = useRef<string | null>(null)

  const triggerEnrich = useCallback(async (targetSlug: string, force: boolean) => {
    setIsEnriching(true)
    if (force) setEnrichNotice(null)
    try {
      const res = await fetch(`/api/network/companies/${encodeURIComponent(targetSlug)}/enrich`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      })
      const json = await res.json()
      if (res.ok && json.success && json.data?.company) {
        setCompany(json.data.company)
        if (force) {
          setEnrichNotice(
            json.data.company.description || json.data.company.logo_url
              ? 'Refreshed company details from public web sources.'
              : 'Checked public web sources — no additional public description found.',
          )
        }
      } else if (force) {
        setEnrichNotice(json.error || 'Could not refresh company details.')
      }
    } catch {
      if (force) setEnrichNotice('Could not reach web enrichment service.')
    } finally {
      setIsEnriching(false)
    }
  }, [])

  const fetchCompany = useCallback(async () => {
    if (!slug) return
    setIsLoading(true)
    try {
      const res = await fetch(`/api/network/companies/${encodeURIComponent(slug)}`)
      const json = await res.json()
      if (res.ok && json.success && json.data?.company) {
        const loaded: CompanyProfile = json.data.company
        setCompany(loaded)
        setPeople(Array.isArray(json.data.people) ? json.data.people : [])

        // Automatically enrich once in the background when a company page is first opened
        if (!loaded.enriched_at && autoEnrichedSlugRef.current !== slug) {
          autoEnrichedSlugRef.current = slug
          void triggerEnrich(slug, false)
        }
      } else {
        setCompany(null)
        setPeople([])
      }
    } catch (e) {
      console.error('Failed to load network company', e)
    } finally {
      setIsLoading(false)
    }
  }, [slug, triggerEnrich])

  useEffect(() => {
    void fetchCompany()
  }, [fetchCompany])

  const openEdit = () => {
    if (!company) return
    setDraft({
      name: company.name || '',
      industry: company.industry || '',
      website: company.website || '',
      phone: company.phone || '',
      headquarters: company.headquarters || '',
      address: company.address || '',
      description: company.description || '',
      logo_url: company.logo_url || '',
      notes: company.notes || '',
      is_preferred: Boolean(company.is_preferred),
    })
    setEditError('')
    setIsEditOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!slug || isSaving) return
    setIsSaving(true)
    setEditError('')
    try {
      const res = await fetch(`/api/network/companies/${encodeURIComponent(slug)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save company profile')
      }
      setCompany(json.data.company)
      if (Array.isArray(json.data.people)) setPeople(json.data.people)
      setIsEditOpen(false)
    } catch (err: any) {
      setEditError(err.message || 'Failed to save company profile')
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <Layout title="Company Profile">
        <div className="max-w-5xl mx-auto space-y-5">
          <SkeletonBlock width="w-28" height="h-9" />
          <SkeletonCard lines={4} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <SkeletonCard lines={6} />
            </div>
            <SkeletonCard lines={4} />
          </div>
        </div>
      </Layout>
    )
  }

  if (!company) {
    return (
      <Layout title="Company Profile">
        <div className="max-w-3xl mx-auto rounded-ws-lg border border-ws-border bg-ws-surface p-10 text-center shadow-sm">
          <Building2 className="h-10 w-10 text-ws-ink-muted mx-auto mb-3 opacity-60" />
          <h2 className="text-lg font-bold text-ws-ink-strong">Company not found</h2>
          <p className="text-sm text-ws-ink-muted mt-1">
            No accessible contacts or saved company profile matched this page.
          </p>
          <button
            type="button"
            onClick={() => navigate('/network')}
            className="mt-5 inline-flex items-center gap-2 rounded-ws-md bg-ws-primary px-4 py-2 text-sm font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Network
          </button>
        </div>
      </Layout>
    )
  }

  const websiteHref = safeExternalUrl(company.website)
  const mapsHref = formatMapsUrl(company.address || company.headquarters)

  return (
    <Layout title={company.name}>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/network')}
            className="inline-flex items-center gap-2 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Network
          </button>

          {canEdit && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isEnriching}
                onClick={() => slug && void triggerEnrich(slug, true)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isEnriching ? 'animate-spin' : ''}`} />
                {isEnriching ? 'Refreshing…' : 'Refresh from web'}
              </button>
              <button
                type="button"
                onClick={openEdit}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Company
              </button>
            </div>
          )}
        </div>

        {/* Hero Company Portal Banner */}
        <section className="overflow-hidden rounded-ws-lg border border-ws-border bg-ws-surface shadow-sm">
          <div className="h-24 bg-gradient-to-r from-brand-navy via-brand-navy-light to-slate-800 relative">
            {isEnriching && (
              <div className="absolute right-4 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-sm px-3 py-1 text-[11px] font-medium text-white">
                <Sparkles className="h-3 w-3 animate-pulse" />
                Enriching public company info…
              </div>
            )}
          </div>

          <div className="px-6 pb-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0 flex-1">
                <CompanyLogo
                  name={company.name}
                  logoUrl={company.logo_url}
                  size="lg"
                  className="relative z-10 -mt-9 ring-4 ring-white shadow-sm"
                />
                <div className="pt-1 sm:pt-3 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold text-ws-ink-strong tracking-tight">
                      {company.name}
                    </h1>
                    {company.is_preferred && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        <Award className="h-3 w-3" /> Preferred Partner
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ws-ink-muted">
                    {company.industry && (
                      <span className="font-semibold text-ws-ink-secondary">
                        {formatTypeLabel(company.industry)}
                      </span>
                    )}
                    {company.domain && <span>{company.domain}</span>}
                    {(company.headquarters || company.address) && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {company.headquarters || company.address}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Primary Quick Actions */}
              <div className="flex flex-wrap items-center gap-2 sm:pt-3 flex-shrink-0">
                {websiteHref && (
                  <a
                    href={websiteHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover"
                  >
                    <Globe className="h-3.5 w-3.5" /> Visit Website
                    <ExternalLink className="h-3 w-3 opacity-80" />
                  </a>
                )}
                {company.phone && (
                  <a
                    href={`tel:${company.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                  >
                    <Phone className="h-3.5 w-3.5" /> Call Office
                  </a>
                )}
              </div>
            </div>

            {enrichNotice && (
              <p className="mt-4 rounded-ws-sm border border-ws-border bg-ws-subtle px-3 py-2 text-xs text-ws-ink-secondary">
                {enrichNotice}
              </p>
            )}
          </div>
        </section>

        {/* Two-Column Body */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left 2/3: About + People */}
          <div className="lg:col-span-2 space-y-6">
            {/* About */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-bold text-ws-ink-strong">About</h2>
                {company.enrichment_source && company.enrichment_source !== 'directory' && (
                  <span className="text-[11px] font-medium text-ws-ink-muted">
                    Source: {company.enrichment_source === 'manual' ? 'Curated by brokerage' : company.enrichment_source}
                  </span>
                )}
              </div>
              {company.description ? (
                <p className="text-sm leading-relaxed text-ws-ink-secondary whitespace-pre-line">
                  {company.description}
                </p>
              ) : (
                <p className="text-sm italic text-ws-ink-muted">
                  No company summary yet.
                  {canEdit ? ' Click “Edit Company” to add an overview or “Refresh from web” to check public info.' : ''}
                </p>
              )}

              {company.notes && (
                <div className="mt-4 rounded-ws-md border border-amber-200/80 bg-amber-50/70 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-amber-900 mb-1">
                    Internal Brokerage Notes
                  </p>
                  <p className="text-sm text-amber-950 whitespace-pre-line">{company.notes}</p>
                </div>
              )}
            </section>

            {/* People at this Company */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-sm font-bold text-ws-ink-strong flex items-center gap-2">
                  <Users className="h-4 w-4 text-ws-ink-subtle" />
                  People at {company.name} ({people.length})
                </h2>
              </div>

              {people.length === 0 ? (
                <p className="text-sm text-ws-ink-muted">No visible network contacts are currently linked to this company.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {people.map((person) => {
                    const dial = person.phone || person.telephone
                    return (
                      <div
                        key={person.id}
                        onClick={() => navigate(`/network/${person.id}`)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            navigate(`/network/${person.id}`)
                          }
                        }}
                        className="group rounded-ws-md border border-ws-border bg-ws-surface p-4 hover:border-ws-primary/50 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="h-11 w-11 rounded-full bg-ws-primary-soft border border-ws-border flex items-center justify-center overflow-hidden flex-shrink-0">
                            {person.picture_url ? (
                              <img src={person.picture_url} alt={person.name} className="h-full w-full object-cover" />
                            ) : (
                              <User2 className="h-5 w-5 text-ws-primary" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-ws-ink-strong group-hover:text-ws-link truncate">
                              {person.name}
                            </p>
                            {person.title && (
                              <p className="text-xs text-ws-ink-muted truncate">{person.title}</p>
                            )}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-semibold text-ws-ink-subtle">
                                {formatTypeLabel(person.type)}
                              </span>
                              {Number(person.experience_rating || 0) > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                  {person.experience_rating}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 border-t border-ws-border-subtle pt-2.5">
                          {dial && (
                            <a
                              href={`tel:${dial}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border px-2 py-1 text-[11px] font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                            >
                              <Phone className="h-3 w-3" /> Call
                            </a>
                          )}
                          {person.email && (
                            <a
                              href={`mailto:${person.email}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border px-2 py-1 text-[11px] font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                            >
                              <Mail className="h-3 w-3" /> Email
                            </a>
                          )}
                          <Link
                            to={`/network/${person.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="ml-auto text-[11px] font-semibold text-ws-link hover:underline"
                          >
                            View profile →
                          </Link>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right 1/3: Track Record & Details */}
          <div className="space-y-4">
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle mb-3">
                Brokerage Track Record
              </h3>
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-ws-sm bg-ws-subtle p-3 border border-ws-border-subtle">
                  <dt className="text-[11px] text-ws-ink-muted">Contacts</dt>
                  <dd className="mt-1 text-xl font-bold text-ws-ink-strong tabular-nums">
                    {company.people_count}
                  </dd>
                </div>
                <div className="rounded-ws-sm bg-ws-subtle p-3 border border-ws-border-subtle">
                  <dt className="text-[11px] text-ws-ink-muted">Avg Rating</dt>
                  <dd className="mt-1 text-xl font-bold text-ws-ink-strong tabular-nums flex items-center gap-1">
                    {company.avg_rating > 0 ? (
                      <>
                        {company.avg_rating}
                        <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                      </>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
                <div className="col-span-2 rounded-ws-sm bg-ws-subtle p-3 border border-ws-border-subtle flex items-center justify-between">
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Client Introductions</dt>
                    <dd className="mt-0.5 text-sm font-bold text-ws-ink-strong">
                      {company.successful_referrals} completed / {company.total_referrals} total
                    </dd>
                  </div>
                  <TrendingUp className="h-4 w-4 text-ws-success" />
                </div>
              </dl>
            </section>

            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle">
                Company Details
              </h3>
              <dl className="space-y-3 text-sm">
                {websiteHref && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Website</dt>
                    <dd className="mt-0.5">
                      <a
                        href={websiteHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-ws-link hover:underline break-all"
                      >
                        {company.domain || websiteHref}
                        <ExternalLink className="h-3 w-3 flex-shrink-0" />
                      </a>
                    </dd>
                  </div>
                )}
                {company.phone && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Main Phone</dt>
                    <dd className="mt-0.5">
                      <a href={`tel:${company.phone}`} className="font-medium text-ws-link hover:underline">
                        {company.phone}
                      </a>
                    </dd>
                  </div>
                )}
                {(company.address || company.headquarters) && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Location</dt>
                    <dd className="mt-0.5 text-ws-ink-secondary">
                      {company.address || company.headquarters}
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="block mt-1 text-xs font-semibold text-ws-link hover:underline"
                        >
                          Open in Google Maps →
                        </a>
                      )}
                    </dd>
                  </div>
                )}
                {company.types.length > 0 && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted mb-1">Specialties</dt>
                    <dd className="flex flex-wrap gap-1.5">
                      {company.types.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-ws-muted px-2.5 py-0.5 text-[11px] font-semibold text-ws-ink-subtle"
                        >
                          {formatTypeLabel(t)}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        </div>
      </div>

      {/* Edit Company Modal (Broker / Admin) */}
      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Company Profile"
            className="w-full max-w-2xl rounded-ws-lg bg-ws-surface shadow-2xl max-h-[90vh] flex flex-col overflow-hidden border border-ws-border"
          >
            <div className="flex items-center justify-between border-b border-ws-border px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-ws-ink-strong">Edit Company Profile</h2>
                <p className="text-xs text-ws-ink-muted">
                  Manually saved fields take priority over automatic web enrichment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditOpen(false)}
                className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto p-6 space-y-4">
              {editError && (
                <p role="alert" className="rounded-ws-sm bg-ws-danger-soft px-3 py-2 text-xs font-medium text-ws-danger">
                  {editError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Company Name *</label>
                  <input
                    required
                    value={draft.name}
                    onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Industry / Category</label>
                  <input
                    value={draft.industry}
                    onChange={(e) => setDraft((p) => ({ ...p, industry: e.target.value }))}
                    placeholder="e.g. Title Insurance, Mortgage Lending"
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Website</label>
                  <input
                    value={draft.website}
                    onChange={(e) => setDraft((p) => ({ ...p, website: e.target.value }))}
                    placeholder="https://example.com"
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Main Phone</label>
                  <input
                    value={draft.phone}
                    onChange={(e) => setDraft((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="(555) 123-4567"
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Headquarters</label>
                  <input
                    value={draft.headquarters}
                    onChange={(e) => setDraft((p) => ({ ...p, headquarters: e.target.value }))}
                    placeholder="e.g. New York, NY"
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Logo URL (optional)</label>
                  <input
                    value={draft.logo_url}
                    onChange={(e) => setDraft((p) => ({ ...p, logo_url: e.target.value }))}
                    placeholder="Auto-detected from domain if blank"
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Office Address</label>
                <input
                  value={draft.address}
                  onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Full street address"
                  className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Company Overview</label>
                <textarea
                  rows={3}
                  value={draft.description}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Overview of services, specialties, and coverage areas…"
                  className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Internal Brokerage Notes</label>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Internal guidance for agents (e.g., turnaround times, preferred desk)…"
                  className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-ws-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.is_preferred}
                  onChange={(e) => setDraft((p) => ({ ...p, is_preferred: e.target.checked }))}
                  className="h-4 w-4 rounded border-ws-border-input text-ws-primary"
                />
                Mark as Brokerage Preferred Partner
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-ws-border pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="rounded-ws-sm border border-ws-border px-4 py-2 text-sm font-medium text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-sm font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save Company
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  )
}
