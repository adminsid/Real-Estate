import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Building2,
  Calculator,
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { toast } from '@/lib/feedback'
import {
  BROKERAGE_FORM_TYPES,
  type BrokerageFormRecord,
  type BrokerageFormType,
} from '@/domain/brokerage-forms'
import {
  deleteBrokerageForm,
  duplicateBrokerageForm,
  listBrokerageForms,
} from './forms-api'

const TEMPLATE_ORDER: BrokerageFormType[] = ['bfi', 'prequal', 'bill_of_sale', 'proposal']

function getTypeIcon(type: BrokerageFormType) {
  switch (type) {
    case 'bfi':
      return FileCheck2
    case 'prequal':
      return Calculator
    case 'bill_of_sale':
      return FileSpreadsheet
    case 'proposal':
      return Building2
  }
}

function getEditPath(form: BrokerageFormRecord): string {
  return `${BROKERAGE_FORM_TYPES[form.form_type].editRoutePrefix}${form.id}`
}

function formatUpdated(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function FormsVaultPage() {
  const navigate = useNavigate()
  const [forms, setForms] = useState<BrokerageFormRecord[]>([])
  const [counts, setCounts] = useState<Record<BrokerageFormType, number>>({
    bfi: 0,
    bill_of_sale: 0,
    prequal: 0,
    proposal: 0,
  })
  const [loading, setLoading] = useState(true)
  const [typeFilter, setTypeFilter] = useState<BrokerageFormType | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadVault = useCallback(async () => {
    setLoading(true)
    try {
      const res = await listBrokerageForms({
        type: typeFilter === 'all' ? '' : typeFilter,
        q: searchQuery,
      })
      setForms(res.forms || [])
      setCounts(res.counts || { bfi: 0, bill_of_sale: 0, prequal: 0, proposal: 0 })
    } catch (e: any) {
      toast.error(e?.message || 'Could not load forms vault')
    } finally {
      setLoading(false)
    }
  }, [typeFilter, searchQuery])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadVault()
    }, searchQuery ? 180 : 0)
    return () => window.clearTimeout(timer)
  }, [loadVault, searchQuery])

  const totalCount = useMemo(
    () => counts.bfi + counts.bill_of_sale + counts.prequal + counts.proposal,
    [counts],
  )

  const handleDuplicate = async (form: BrokerageFormRecord) => {
    setBusyId(form.id)
    try {
      const copy = await duplicateBrokerageForm(form.id)
      toast.success(`Duplicated "${form.title}".`)
      await loadVault()
      navigate(getEditPath(copy))
    } catch (e: any) {
      toast.error(e?.message || 'Failed to duplicate form')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (form: BrokerageFormRecord) => {
    if (!window.confirm(`Delete "${form.title}"? This cannot be undone.`)) return
    setBusyId(form.id)
    try {
      await deleteBrokerageForm(form.id)
      toast.success('Form deleted.')
      setForms((prev) => prev.filter((item) => item.id !== form.id))
      await loadVault()
    } catch (e: any) {
      toast.error(e?.message || 'Failed to delete form')
    } finally {
      setBusyId(null)
    }
  }

  const handleCopyProposalLink = (slug: string) => {
    const link = `${window.location.origin}/proposal/${slug}`
    void navigator.clipboard?.writeText(link).then(() => {
      setCopiedSlug(slug)
      toast.success('Public proposal link copied to clipboard.')
      window.setTimeout(() => setCopiedSlug((curr) => (curr === slug ? null : curr)), 1800)
    })
  }

  return (
    <Layout title="Forms & Proposals">
      <div className="space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-ws-border pb-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-ws-ink-strong">
                Forms &amp; Proposals Vault
              </h1>
              <p className="mt-0.5 text-sm text-ws-ink-muted">
                Prepare NY BFI statements, Buyer Pre-Qualifications, Bills of Sale, and publishable Property Management Proposals — secured with Workspace access controls.
              </p>
            </div>
          </div>

          <Link
            to="/tools/form-filler"
            className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
          >
            <Sparkles className="h-3.5 w-3.5 text-ws-primary" />
            Quick PDF Data Worksheet
          </Link>
        </header>

        {/* New Template Quick-Launch Cards */}
        <section aria-label="Start a new form or proposal">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ws-ink-muted">
              Start a New Document
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TEMPLATE_ORDER.map((type) => {
              const meta = BROKERAGE_FORM_TYPES[type]
              const Icon = getTypeIcon(type)
              return (
                <Link
                  key={type}
                  to={meta.newRoute}
                  className="group flex flex-col justify-between rounded-ws-lg border border-ws-border bg-ws-surface p-4 shadow-2xs transition-all hover:border-ws-primary/50 hover:shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                        <Icon className="h-3.5 w-3.5" />
                        {meta.shortLabel}
                      </span>
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ws-subtle text-ws-ink-muted transition-colors group-hover:bg-ws-primary group-hover:text-white">
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-ws-ink-strong group-hover:text-ws-primary">
                      {meta.label}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ws-ink-muted">
                      {meta.description}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-ws-border-subtle text-[11px] font-semibold text-ws-primary">
                    Create draft →
                  </div>
                </Link>
              )
            })}
          </div>
        </section>

        {/* Filter & Search Bar */}
        <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-4 shadow-2xs space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter forms by type">
              <button
                type="button"
                role="tab"
                aria-selected={typeFilter === 'all'}
                onClick={() => setTypeFilter('all')}
                className={`rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  typeFilter === 'all'
                    ? 'bg-ws-primary text-white'
                    : 'bg-ws-subtle text-ws-ink-secondary hover:bg-ws-hover'
                }`}
              >
                All ({totalCount})
              </button>
              {TEMPLATE_ORDER.map((type) => {
                const meta = BROKERAGE_FORM_TYPES[type]
                const active = typeFilter === type
                return (
                  <button
                    key={type}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTypeFilter(type)}
                    className={`rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-ws-primary text-white'
                        : 'bg-ws-subtle text-ws-ink-secondary hover:bg-ws-hover'
                    }`}
                  >
                    {meta.shortLabel} ({counts[type] || 0})
                  </button>
                )
              })}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ws-ink-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by client, building, or title…"
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface py-1.5 pl-9 pr-3 text-xs text-ws-ink-strong placeholder:text-ws-ink-muted focus:border-ws-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Saved Documents Grid */}
          {loading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-36 animate-pulse rounded-ws-md border border-ws-border bg-ws-subtle/60" />
              ))}
            </div>
          ) : forms.length === 0 ? (
            <div className="rounded-ws-md border border-dashed border-ws-border bg-ws-subtle/40 px-6 py-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-ws-ink-muted/70" />
              <h3 className="mt-3 text-sm font-bold text-ws-ink-strong">
                {searchQuery || typeFilter !== 'all'
                  ? 'No matching documents found'
                  : 'Your Forms & Proposals vault is empty'}
              </h3>
              <p className="mt-1 text-xs text-ws-ink-muted">
                {searchQuery || typeFilter !== 'all'
                  ? 'Try clearing your search or switching form categories.'
                  : 'Pick any template above to create a printable form or publishable client proposal.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {forms.map((form) => {
                const meta = BROKERAGE_FORM_TYPES[form.form_type]
                const Icon = getTypeIcon(form.form_type)
                const isPublishedProposal =
                  form.form_type === 'proposal' && form.is_published === 1 && Boolean(form.slug)

                return (
                  <article
                    key={form.id}
                    className="flex flex-col justify-between rounded-ws-md border border-ws-border bg-ws-surface p-4 transition-all hover:border-ws-border-strong hover:shadow-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                          <Icon className="h-3 w-3" />
                          {meta.shortLabel}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isPublishedProposal ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                              <Globe className="h-2.5 w-2.5" /> Live
                            </span>
                          ) : (
                            <span className="rounded-full bg-ws-subtle px-2 py-0.5 text-[10px] font-semibold uppercase text-ws-ink-muted">
                              {form.status}
                            </span>
                          )}
                          <span
                            title={
                              form.visibility === 'private'
                                ? 'Private (only creator & brokers/admins)'
                                : 'Shared with brokerage'
                            }
                            className="inline-flex items-center gap-0.5 rounded-full border border-ws-border px-1.5 py-0.5 text-[10px] text-ws-ink-muted"
                          >
                            {form.visibility === 'private' ? (
                              <Lock className="h-2.5 w-2.5" />
                            ) : (
                              <Building2 className="h-2.5 w-2.5" />
                            )}
                          </span>
                        </div>
                      </div>

                      <Link
                        to={getEditPath(form)}
                        className="mt-2.5 block text-sm font-bold text-ws-ink-strong hover:text-ws-primary line-clamp-2"
                      >
                        {form.title}
                      </Link>

                      <div className="mt-2 space-y-1 text-xs text-ws-ink-muted">
                        {form.summary?.parties && (
                          <p className="truncate font-medium text-ws-ink-secondary">
                            {form.summary.parties}
                          </p>
                        )}
                        {form.summary?.location && (
                          <p className="truncate">{form.summary.location}</p>
                        )}
                        {(form.summary?.primaryMetric || form.summary?.secondaryMetric) && (
                          <p className="text-[11px] font-semibold text-ws-ink-strong">
                            {[form.summary.primaryMetric, form.summary.secondaryMetric]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>

                      {form.form_type === 'proposal' && (form.response_count || 0) > 0 && (
                        <div className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <MessageSquare className="h-3 w-3" />
                          {form.response_count}{' '}
                          {form.response_count === 1 ? 'client confirmation' : 'client confirmations'}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-ws-border-subtle flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-ws-ink-muted">
                        Updated {formatUpdated(form.updated_at)}
                      </span>
                      <div className="flex items-center gap-1">
                        <Link
                          to={getEditPath(form)}
                          className="rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-ink-strong hover:bg-ws-hover"
                        >
                          Open
                        </Link>
                        {form.form_type === 'bfi' && (
                          <Link
                            to={`/forms/prequal?bfiId=${encodeURIComponent(form.id)}`}
                            className="inline-flex items-center gap-1 rounded-ws-xs border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            title="Run Buyer Pre-Qualification from this BFI"
                          >
                            <Calculator className="h-3 w-3" />
                            Pre-Qual
                          </Link>
                        )}
                        {isPublishedProposal && form.slug && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopyProposalLink(form.slug!)}
                              title="Copy public client link"
                              className="rounded-ws-xs border border-ws-border p-1 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink-strong cursor-pointer"
                            >
                              {copiedSlug === form.slug ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <a
                              href={`/proposal/${encodeURIComponent(form.slug)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="View live client proposal"
                              className="rounded-ws-xs border border-ws-border p-1 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink-strong"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busyId === form.id}
                          onClick={() => handleDuplicate(form)}
                          title="Duplicate form"
                          className="rounded-ws-xs border border-ws-border p-1 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink-strong disabled:opacity-40 cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === form.id}
                          onClick={() => handleDelete(form)}
                          title="Delete form"
                          className="rounded-ws-xs border border-transparent p-1 text-ws-ink-muted hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </Layout>
  )
}
