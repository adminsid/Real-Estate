import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  HelpCircle,
  History,
  Loader2,
  Lock,
  MessageSquarePlus,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Tag,
  ThumbsUp,
  UserCheck,
} from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { useAuth } from '@/context/AuthContext'
import {
  KB_SPACES,
  KB_SPACE_MAP,
  type KbAccessTier,
  type KbDocumentDetail,
  type KbDocumentSummaryItem,
  type KbQuestion,
  type KbRevision,
  type KbStartCard,
} from '@/domain/kb'
import { KbMarkdownRenderer } from './KbMarkdownRenderer'
import { KbEditorModal } from './KbEditorModal'
import { KbGovernanceTab } from './KbGovernanceTab'

type MainTab = 'docs' | 'questions' | 'governance'

interface RoleProfileView {
  role: string
  label: string
  maxTier: KbAccessTier
  canWrite: boolean
  canArchive: boolean
  canViewAudit: boolean
}

interface DocsFacets {
  spaces: Array<{ id: string; label: string; color: string; count: number }>
  tiers: Array<{ tier: number; count: number }>
  statuses: Record<string, number>
  topTags: Array<{ name: string; count: number }>
}

function encodeSlugPath(slug: string): string {
  return slug
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/')
}

function tierBadgeStyle(tier: KbAccessTier) {
  if (tier === 3) return 'bg-rose-50 text-rose-700 border-rose-200'
  if (tier === 2) return 'bg-amber-50 text-amber-700 border-amber-200'
  return 'bg-emerald-50 text-emerald-700 border-emerald-200'
}

function freshnessBadgeStyle(score: number, isOverdue: boolean) {
  if (isOverdue || score < 40) return 'bg-amber-50 text-amber-700 border-amber-200'
  if (score < 75) return 'bg-sky-50 text-sky-700 border-sky-200'
  return 'bg-emerald-50 text-emerald-700 border-emerald-200'
}

export function KnowledgeBasePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const params = useParams()
  const activeSlug = (params['*'] || '').replace(/^\/+|\/+$/g, '')

  const [mainTab, setMainTab] = useState<MainTab>('docs')
  const [roleProfile, setRoleProfile] = useState<RoleProfileView | null>(null)
  const [startHere, setStartHere] = useState<KbStartCard[]>([])
  const [documents, setDocuments] = useState<KbDocumentSummaryItem[]>([])
  const [total, setTotal] = useState(0)
  const [facets, setFacets] = useState<DocsFacets>({
    spaces: [],
    tiers: [],
    statuses: {},
    topTags: [],
  })

  // Browse filters
  const [spaceFilter, setSpaceFilter] = useState<string>('all')
  const [tierFilter, setTierFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [tagFilter, setTagFilter] = useState<string>('')
  const [myRoleOnly, setMyRoleOnly] = useState(false)
  const [sort, setSort] = useState<'recent' | 'title' | 'freshness' | 'popular'>('recent')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [listLoading, setListLoading] = useState(true)
  const [accessDenied, setAccessDenied] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Document detail state
  const [docDetail, setDocDetail] = useState<KbDocumentDetail | null>(null)
  const [docRevisions, setDocRevisions] = useState<KbRevision[]>([])
  const [docLoading, setDocLoading] = useState(false)
  const [docError, setDocError] = useState('')
  const [viewMode, setViewMode] = useState<'full' | 'summary'>('full')
  const [showRevisions, setShowRevisions] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [busyAction, setBusyAction] = useState(false)

  // Archive dialog
  const [archivePromptOpen, setArchivePromptOpen] = useState(false)
  const [archiveReason, setArchiveReason] = useState('')

  // Editor modal
  const [editorMode, setEditorMode] = useState<'create' | 'edit' | null>(null)

  // Questions state
  const [questions, setQuestions] = useState<KbQuestion[]>([])
  const [questionsLoading, setQuestionsLoading] = useState(false)
  const [newQuestionText, setNewQuestionText] = useState('')
  const [newQuestionSpace, setNewQuestionSpace] = useState('general')
  const [newQuestionCategory, setNewQuestionCategory] = useState('Operations')
  const [submittingQuestion, setSubmittingQuestion] = useState(false)
  const [resolvingId, setResolvingId] = useState<string | null>(null)
  const [resolveSlug, setResolveSlug] = useState('')
  const [resolveNote, setResolveNote] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(searchInput.trim()), 180)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  // Keyboard `/` focuses KB search when not typing in an input
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !activeSlug &&
        mainTab === 'docs' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSlug, mainTab])

  const loadDocs = useCallback(async () => {
    setListLoading(true)
    setError('')
    setAccessDenied(false)
    try {
      const qs = new URLSearchParams({ sort })
      if (spaceFilter !== 'all') qs.set('space', spaceFilter)
      if (tierFilter !== 'all') qs.set('tier', tierFilter)
      if (statusFilter) qs.set('status', statusFilter)
      if (tagFilter) qs.set('tag', tagFilter)
      if (myRoleOnly) qs.set('my_role', '1')
      if (debouncedQ) qs.set('q', debouncedQ)

      const res = await fetch(`/api/kb/docs?${qs.toString()}`, { credentials: 'include' })
      if (res.status === 403) {
        setAccessDenied(true)
        return
      }
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to load Knowledge Base')
      setRoleProfile(json.data.roleProfile)
      setStartHere(json.data.startHere || [])
      setDocuments(json.data.documents || [])
      setTotal(Number(json.data.total || 0))
      if (json.data.facets) setFacets(json.data.facets)
    } catch (e: any) {
      setError(e?.message || 'Unable to load Knowledge Base')
    } finally {
      setListLoading(false)
    }
  }, [spaceFilter, tierFilter, statusFilter, tagFilter, myRoleOnly, debouncedQ, sort])

  const loadQuestions = useCallback(async () => {
    setQuestionsLoading(true)
    try {
      const res = await fetch('/api/kb/questions', { credentials: 'include' })
      if (!res.ok) return
      const json = await res.json()
      if (json.success) setQuestions(json.data.questions || [])
    } finally {
      setQuestionsLoading(false)
    }
  }, [])

  const loadDocDetail = useCallback(async (slug: string) => {
    setDocLoading(true)
    setDocError('')
    setDocDetail(null)
    setShowRevisions(false)
    setViewMode('full')
    try {
      const res = await fetch(`/api/kb/docs/${encodeSlugPath(slug)}`, { credentials: 'include' })
      if (res.status === 403) {
        setAccessDenied(true)
        return
      }
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Document not found or outside your access tier')
      }
      setDocDetail(json.data.document)
      setDocRevisions(json.data.revisions || [])
    } catch (e: any) {
      setDocError(e?.message || 'Document not found or outside your access tier')
    } finally {
      setDocLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDocs()
  }, [loadDocs])

  useEffect(() => {
    loadQuestions()
  }, [loadQuestions])

  useEffect(() => {
    if (activeSlug) {
      loadDocDetail(activeSlug)
    } else {
      setDocDetail(null)
      setDocError('')
    }
  }, [activeSlug, loadDocDetail])

  function openDoc(slug: string) {
    setMainTab('docs')
    navigate(`/resources/kb/${slug}`)
  }

  function backToHub() {
    navigate('/resources/kb')
  }

  async function handleMarkVerified() {
    if (!docDetail) return
    setBusyAction(true)
    try {
      const res = await fetch(`/api/kb/docs/${encodeSlugPath(docDetail.slug)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      })
      if (res.ok) {
        setNotice('Document marked reviewed and review date refreshed.')
        await loadDocDetail(docDetail.slug)
        await loadDocs()
      }
    } finally {
      setBusyAction(false)
    }
  }

  async function handlePublishDraft() {
    if (!docDetail) return
    setBusyAction(true)
    try {
      const res = await fetch(`/api/kb/docs/${encodeSlugPath(docDetail.slug)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: 'live', changeNote: 'Published document live' }),
      })
      if (res.ok) {
        setNotice('Document published live to its target tier.')
        await loadDocDetail(docDetail.slug)
        await loadDocs()
      }
    } finally {
      setBusyAction(false)
    }
  }

  async function handleArchiveSubmit(e: FormEvent) {
    e.preventDefault()
    if (!docDetail || archiveReason.trim().length < 3) return
    setBusyAction(true)
    try {
      const res = await fetch(`/api/kb/docs/${encodeSlugPath(docDetail.slug)}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: archiveReason.trim() }),
      })
      if (res.ok) {
        setArchivePromptOpen(false)
        setArchiveReason('')
        setNotice('Document archived with reason preserved in audit log.')
        await loadDocDetail(docDetail.slug)
        await loadDocs()
      }
    } finally {
      setBusyAction(false)
    }
  }

  async function handleRestoreArchived() {
    if (!docDetail) return
    setBusyAction(true)
    try {
      const res = await fetch(`/api/kb/docs/${encodeSlugPath(docDetail.slug)}/restore`, {
        method: 'POST',
        credentials: 'include',
      })
      if (res.ok) {
        setNotice('Archived document restored to live.')
        await loadDocDetail(docDetail.slug)
        await loadDocs()
      }
    } finally {
      setBusyAction(false)
    }
  }

  async function handleRestoreRevision(revId: string) {
    if (!docDetail) return
    if (!window.confirm('Restore this revision as the current document version?')) return
    setBusyAction(true)
    try {
      const res = await fetch(
        `/api/kb/docs/${encodeSlugPath(docDetail.slug)}/revisions/${encodeURIComponent(revId)}/restore`,
        { method: 'POST', credentials: 'include' },
      )
      if (res.ok) {
        setNotice('Revision restored.')
        await loadDocDetail(docDetail.slug)
        await loadDocs()
      }
    } finally {
      setBusyAction(false)
    }
  }

  async function handleSubmitQuestion(e: FormEvent) {
    e.preventDefault()
    if (newQuestionText.trim().length < 5) return
    setSubmittingQuestion(true)
    try {
      const res = await fetch('/api/kb/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          question: newQuestionText.trim(),
          space: newQuestionSpace,
          category: newQuestionCategory,
        }),
      })
      const json = await res.json()
      if (res.ok && json.success) {
        setNewQuestionText('')
        setNotice(
          json.data.deduplicated
            ? 'Similar question already open — upvoted it for priority.'
            : 'Question logged for Knowledge Base stewards.',
        )
        await loadQuestions()
      }
    } finally {
      setSubmittingQuestion(false)
    }
  }

  async function handleUpvoteQuestion(id: string) {
    const res = await fetch(`/api/kb/questions/${encodeURIComponent(id)}/upvote`, {
      method: 'POST',
      credentials: 'include',
    })
    if (res.ok) await loadQuestions()
  }

  async function handleResolveQuestion(id: string) {
    const res = await fetch(`/api/kb/questions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        status: 'answered',
        answeredDocSlug: resolveSlug.trim() || null,
        answerNote: resolveNote.trim() || null,
      }),
    })
    if (res.ok) {
      setResolvingId(null)
      setResolveSlug('')
      setResolveNote('')
      setNotice('Question marked answered.')
      await loadQuestions()
    }
  }

  function handleCopyLink() {
    if (!docDetail) return
    const url = `${window.location.origin}/resources/kb/${docDetail.slug}`
    navigator.clipboard?.writeText(url).catch(() => {})
    setCopiedLink(true)
    window.setTimeout(() => setCopiedLink(false), 1800)
  }

  const openQuestionCount = questions.filter((q) => q.status === 'open' || q.status === 'gap').length

  if (accessDenied) {
    return (
      <Layout title="Knowledge Base">
        <div className="mx-auto max-w-lg rounded-ws-lg border border-ws-border bg-ws-surface p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-ws-subtle text-ws-ink-muted">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-ws-ink-strong">Internal Knowledge Base</h2>
          <p className="mt-2 text-sm text-ws-ink-muted">
            Prime America Knowledge Base is restricted to internal brokerage staff. Please contact your managing broker if you need access.
          </p>
        </div>
      </Layout>
    )
  }

  return (
    <Layout title="Knowledge Base">
      <div className="space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-ws-md bg-indigo-100 text-indigo-700">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-ws-ink-strong">Prime America Knowledge Base</h2>
                {roleProfile && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    <Shield className="h-3 w-3" />
                    {roleProfile.label} · Tier {roleProfile.maxTier} Scope
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-ws-ink-muted">
                Company Brain — SOPs, brokerage workflows, compliance references, and institutional decisions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Tabs */}
            <div className="flex items-center rounded-ws-sm border border-ws-border bg-ws-subtle p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMainTab('docs')
                  if (activeSlug) backToHub()
                }}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold transition-colors',
                  mainTab === 'docs'
                    ? 'bg-ws-surface text-ws-ink-strong shadow-xs'
                    : 'text-ws-ink-muted hover:text-ws-ink',
                )}
              >
                <FileText className="h-3.5 w-3.5" />
                Hub
              </button>
              <button
                type="button"
                onClick={() => {
                  setMainTab('questions')
                  if (activeSlug) backToHub()
                }}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold transition-colors',
                  mainTab === 'questions'
                    ? 'bg-ws-surface text-ws-ink-strong shadow-xs'
                    : 'text-ws-ink-muted hover:text-ws-ink',
                )}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Questions
                {openQuestionCount > 0 && (
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.2 text-[10px] font-bold text-rose-700">
                    {openQuestionCount}
                  </span>
                )}
              </button>
              {roleProfile?.canViewAudit && (
                <button
                  type="button"
                  onClick={() => {
                    setMainTab('governance')
                    if (activeSlug) backToHub()
                  }}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-semibold transition-colors',
                    mainTab === 'governance'
                      ? 'bg-ws-surface text-ws-ink-strong shadow-xs'
                      : 'text-ws-ink-muted hover:text-ws-ink',
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Governance
                </button>
              )}
            </div>

            {roleProfile?.canWrite && (
              <button
                type="button"
                onClick={() => setEditorMode('create')}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                New Doc
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className="flex items-center justify-between rounded-ws-sm border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="ml-3 underline">
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-ws-sm border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {/* ── DOCUMENT DETAIL READER VIEW ─────────────────────────────────── */}
        {activeSlug ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={backToHub}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink hover:bg-ws-hover"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Knowledge Hub
              </button>

              {docDetail && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink hover:bg-ws-hover"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedLink ? 'Copied' : 'Copy Link'}
                  </button>
                  <a
                    href={`/api/kb/docs/${encodeSlugPath(docDetail.slug)}/raw`}
                    download
                    className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-1.5 text-xs font-semibold text-ws-ink hover:bg-ws-hover"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .md
                  </a>

                  {roleProfile?.canWrite && (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditorMode('edit')}
                        className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleMarkVerified}
                        className="inline-flex items-center gap-1.5 rounded-ws-sm border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Reviewed
                      </button>
                      {docDetail.status === 'draft' && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={handlePublishDraft}
                          className="inline-flex items-center gap-1.5 rounded-ws-sm border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Publish Live
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowRevisions((v) => !v)}
                        className={clsx(
                          'inline-flex items-center gap-1.5 rounded-ws-sm border px-3 py-1.5 text-xs font-semibold',
                          showRevisions
                            ? 'border-ws-primary bg-ws-primary-soft text-ws-ink-strong'
                            : 'border-ws-border bg-ws-surface text-ws-ink hover:bg-ws-hover',
                        )}
                      >
                        <History className="h-3.5 w-3.5" />
                        Revisions ({docRevisions.length})
                      </button>
                    </>
                  )}

                  {roleProfile?.canArchive &&
                    (docDetail.status === 'archived' ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleRestoreArchived}
                        className="inline-flex items-center gap-1.5 rounded-ws-sm border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setArchivePromptOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-ws-sm border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </button>
                    ))}
                </div>
              )}
            </div>

            {archivePromptOpen && docDetail && (
              <form
                onSubmit={handleArchiveSubmit}
                className="rounded-ws-md border border-rose-200 bg-rose-50/70 p-4 space-y-2.5"
              >
                <p className="text-xs font-bold text-rose-900">
                  Archive &ldquo;{docDetail.title}&rdquo; (Archive, don&apos;t delete)
                </p>
                <p className="text-xs text-rose-700">
                  Institutional memory policy requires a brief reason explaining why this document is obsolete.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={archiveReason}
                    onChange={(e) => setArchiveReason(e.target.value)}
                    placeholder="e.g. Superseded by 2026-12 NY DOS compliance update"
                    className="flex-1 min-w-[240px] rounded-ws-sm border border-rose-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="rounded-ws-sm bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    Confirm Archive
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchivePromptOpen(false)}
                    className="rounded-ws-sm border border-ws-border bg-white px-3 py-1.5 text-xs font-semibold text-ws-ink"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {docLoading ? (
              <div className="flex items-center justify-center rounded-ws-lg border border-ws-border bg-ws-surface py-20 text-sm text-ws-ink-muted">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading document…
              </div>
            ) : docError || !docDetail ? (
              <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-8 text-center">
                <Lock className="mx-auto mb-2 h-7 w-7 text-ws-ink-muted" />
                <p className="font-semibold text-ws-ink-strong">{docError || 'Document not found'}</p>
                <p className="mt-1 text-xs text-ws-ink-muted">
                  The requested document either does not exist or is restricted to a higher access tier.
                </p>
                <button
                  type="button"
                  onClick={backToHub}
                  className="mt-4 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-ws-primary-foreground"
                >
                  Return to Knowledge Hub
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_280px]">
                {/* Main Doc Card */}
                <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 sm:p-7 shadow-xs">
                  {/* Breadcrumb + badges */}
                  <div className="mb-4 border-b border-ws-border-subtle pb-4">
                    <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-ws-ink-muted">
                      <button type="button" onClick={backToHub} className="hover:text-ws-link hover:underline">
                        Knowledge Base
                      </button>
                      <span>/</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSpaceFilter(docDetail.space)
                          backToHub()
                        }}
                        className="hover:text-ws-link hover:underline"
                      >
                        {KB_SPACE_MAP[docDetail.space]?.label || docDetail.space}
                      </button>
                      <span>/</span>
                      <span className="font-mono text-[11px]">{docDetail.slug}.md</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={clsx(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                          tierBadgeStyle(docDetail.accessTier),
                        )}
                      >
                        Tier {docDetail.accessTier}
                      </span>
                      <span
                        className={clsx(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize',
                          docDetail.status === 'live'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : docDetail.status === 'draft'
                              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                              : 'border-gray-300 bg-gray-100 text-gray-700',
                        )}
                      >
                        {docDetail.status}
                      </span>
                      <span
                        className={clsx(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                          freshnessBadgeStyle(docDetail.freshnessScore, docDetail.isOverdue),
                        )}
                      >
                        {docDetail.isOverdue
                          ? 'Review Overdue'
                          : `Freshness ${docDetail.freshnessScore}/100`}
                      </span>
                      <span className="text-xs text-ws-ink-muted">
                        Owner: <strong className="text-ws-ink">{docDetail.ownerName}</strong>
                      </span>
                      {docDetail.sourceModifiedAt && (
                        <span className="text-xs text-ws-ink-muted">
                          · Modified {docDetail.sourceModifiedAt}
                        </span>
                      )}
                      {docDetail.reviewBy && (
                        <span className="text-xs text-ws-ink-muted">
                          · Review by {docDetail.reviewBy}
                        </span>
                      )}
                    </div>

                    {docDetail.status === 'archived' && docDetail.archiveReason && (
                      <div className="mt-3 rounded-ws-sm border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <strong>Archived:</strong> {docDetail.archiveReason}
                      </div>
                    )}

                    {/* Full Doc vs Structured Summary Switcher */}
                    {docDetail.summaryMd && (
                      <div className="mt-3 inline-flex items-center rounded-ws-sm border border-ws-border bg-ws-subtle p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setViewMode('full')}
                          className={clsx(
                            'rounded px-3 py-1 font-semibold',
                            viewMode === 'full'
                              ? 'bg-ws-surface text-ws-ink-strong shadow-xs'
                              : 'text-ws-ink-muted',
                          )}
                        >
                          Full Document
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode('summary')}
                          className={clsx(
                            'rounded px-3 py-1 font-semibold',
                            viewMode === 'summary'
                              ? 'bg-ws-surface text-ws-ink-strong shadow-xs'
                              : 'text-ws-ink-muted',
                          )}
                        >
                          Executive Summary
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Rendered Markdown */}
                  <KbMarkdownRenderer
                    markdown={
                      viewMode === 'summary' && docDetail.summaryMd
                        ? docDetail.summaryMd
                        : docDetail.contentMd
                    }
                    resolvedLinks={docDetail.resolvedLinks}
                    onNavigateSlug={openDoc}
                  />
                </div>

                {/* Right Sidebar: Metadata, Tags, Linked Docs, Revisions */}
                <div className="space-y-4">
                  <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4 text-xs space-y-3">
                    <h4 className="font-bold text-ws-ink-strong">Document Metadata</h4>
                    <dl className="space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <dt className="text-ws-ink-muted">Space</dt>
                        <dd className="font-medium text-ws-ink">{KB_SPACE_MAP[docDetail.space]?.label || docDetail.space}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ws-ink-muted">Owner</dt>
                        <dd className="font-medium text-ws-ink">{docDetail.ownerName}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ws-ink-muted">Last Verified</dt>
                        <dd className="font-mono text-ws-ink">{docDetail.lastVerifiedAt || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ws-ink-muted">Review By</dt>
                        <dd className="font-mono text-ws-ink">{docDetail.reviewBy || '—'}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ws-ink-muted">Views</dt>
                        <dd className="font-mono text-ws-ink">{docDetail.views30d}</dd>
                      </div>
                    </dl>

                    {docDetail.tags.length > 0 && (
                      <div className="border-t border-ws-border-subtle pt-3">
                        <p className="mb-1.5 flex items-center gap-1 font-semibold text-ws-ink-subtle">
                          <Tag className="h-3 w-3" /> Tags
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {docDetail.tags.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => {
                                setTagFilter(t)
                                backToHub()
                              }}
                              className="rounded-full border border-ws-border bg-ws-subtle px-2 py-0.5 text-[11px] text-ws-ink hover:border-ws-primary"
                            >
                              #{t}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Accessible Linked Docs */}
                  {Object.values(docDetail.resolvedLinks).some(Boolean) && (
                    <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4 text-xs">
                      <h4 className="mb-2 font-bold text-ws-ink-strong">Referenced Docs</h4>
                      <div className="space-y-1.5">
                        {Array.from(
                          new Map(
                            Object.values(docDetail.resolvedLinks)
                              .filter((v): v is NonNullable<typeof v> => Boolean(v))
                              .map((v) => [v.slug, v]),
                          ).values(),
                        ).map((link) => (
                          <button
                            key={link.slug}
                            type="button"
                            onClick={() => openDoc(link.slug)}
                            className="block w-full truncate rounded-ws-xs px-2 py-1 text-left font-medium text-ws-link hover:bg-ws-subtle"
                          >
                            {link.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Revision History Drawer */}
                  {showRevisions && roleProfile?.canWrite && (
                    <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4 text-xs">
                      <h4 className="mb-2 flex items-center gap-1.5 font-bold text-ws-ink-strong">
                        <History className="h-3.5 w-3.5" /> Revision History
                      </h4>
                      {docRevisions.length === 0 ? (
                        <p className="text-ws-ink-muted">No revisions recorded yet.</p>
                      ) : (
                        <div className="max-h-72 divide-y divide-ws-border-subtle overflow-y-auto">
                          {docRevisions.map((rev, idx) => (
                            <div key={rev.id} className="py-2 space-y-1">
                              <p className="font-semibold text-ws-ink-strong">
                                {rev.changeNote || 'Revision'}
                              </p>
                              <p className="text-[11px] text-ws-ink-muted">
                                {rev.editorName} · {String(rev.createdAt).slice(0, 16).replace('T', ' ')}
                              </p>
                              {idx > 0 && (
                                <button
                                  type="button"
                                  disabled={busyAction}
                                  onClick={() => handleRestoreRevision(rev.id)}
                                  className="text-[11px] font-semibold text-ws-link hover:underline"
                                >
                                  Restore this version
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : mainTab === 'governance' && roleProfile?.canViewAudit ? (
          /* ── GOVERNANCE TAB ──────────────────────────────────────────────── */
          <KbGovernanceTab onOpenDoc={openDoc} onChanged={loadDocs} />
        ) : mainTab === 'questions' ? (
          /* ── QUESTIONS & GAPS TAB ────────────────────────────────────────── */
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
            <form
              onSubmit={handleSubmitQuestion}
              className="rounded-ws-md border border-ws-border bg-ws-surface p-5 space-y-3 h-fit"
            >
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-ws-ink-strong">Ask / Log a Knowledge Gap</h3>
              </div>
              <p className="text-xs text-ws-ink-muted">
                Couldn&apos;t find an answer in the KB? Log it here so stewards can write or link the authoritative doc.
              </p>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-ws-ink-muted">
                  Your Question
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder="e.g. What is the process for submitting a co-op board package?"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface p-2.5 text-xs text-ws-ink"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-ws-ink-muted">
                    Space
                  </label>
                  <select
                    value={newQuestionSpace}
                    onChange={(e) => setNewQuestionSpace(e.target.value)}
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2 py-1.5 text-xs"
                  >
                    <option value="general">General</option>
                    {KB_SPACES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-ws-ink-muted">
                    Category
                  </label>
                  <select
                    value={newQuestionCategory}
                    onChange={(e) => setNewQuestionCategory(e.target.value)}
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2 py-1.5 text-xs"
                  >
                    {['Operations', 'Brokerage', 'Compliance', 'HR', 'Finance', 'IT', 'Other'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={submittingQuestion}
                className="w-full rounded-ws-sm bg-ws-primary py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50"
              >
                {submittingQuestion ? 'Submitting…' : 'Submit Question'}
              </button>
            </form>

            <div className="rounded-ws-md border border-ws-border bg-ws-surface p-5">
              <h3 className="mb-3 text-sm font-bold text-ws-ink-strong">
                Unanswered Questions &amp; Coverage Log ({questions.length})
              </h3>
              {questionsLoading ? (
                <div className="py-10 text-center text-xs text-ws-ink-muted">Loading questions…</div>
              ) : questions.length === 0 ? (
                <div className="rounded-ws-sm bg-emerald-50 p-4 text-xs text-emerald-800">
                  No unanswered questions logged yet — all known coverage gaps are clear.
                </div>
              ) : (
                <div className="divide-y divide-ws-border-subtle">
                  {questions.map((q) => (
                    <div key={q.id} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-ws-ink-strong">{q.question}</p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ws-ink-muted">
                            <span
                              className={clsx(
                                'rounded-full border px-2 py-0.5 font-semibold uppercase',
                                q.status === 'answered'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-rose-200 bg-rose-50 text-rose-700',
                              )}
                            >
                              {q.status}
                            </span>
                            <span className="rounded bg-ws-subtle px-1.5 py-0.5">{q.space}</span>
                            <span className="rounded bg-ws-subtle px-1.5 py-0.5">{q.category}</span>
                            <span>{String(q.createdAt).slice(0, 10)}</span>
                          </div>
                          {q.answerNote && (
                            <p className="text-xs text-ws-ink-secondary">{q.answerNote}</p>
                          )}
                          {q.answeredDocSlug && (
                            <button
                              type="button"
                              onClick={() => openDoc(q.answeredDocSlug!)}
                              className="text-xs font-semibold text-ws-link hover:underline"
                            >
                              Answered by: {q.answeredDocSlug} →
                            </button>
                          )}
                        </div>

                        <div className="flex flex-shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleUpvoteQuestion(q.id)}
                            className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-subtle px-2 py-1 text-xs font-semibold text-ws-ink hover:bg-ws-hover"
                            title="Upvote — I need this answered too"
                          >
                            <ThumbsUp className="h-3 w-3" />
                            {q.askCount}
                          </button>
                          {roleProfile?.canWrite && q.status !== 'answered' && (
                            <button
                              type="button"
                              onClick={() => setResolvingId(resolvingId === q.id ? null : q.id)}
                              className="rounded-ws-xs border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                      </div>

                      {resolvingId === q.id && (
                        <div className="rounded-ws-sm border border-ws-border bg-ws-subtle p-3 space-y-2">
                          <input
                            type="text"
                            value={resolveSlug}
                            onChange={(e) => setResolveSlug(e.target.value)}
                            placeholder="Answering doc slug (e.g. brokerage/transaction-workflow)"
                            className="w-full rounded-ws-xs border border-ws-border-input bg-ws-surface px-2.5 py-1.5 font-mono text-xs"
                          />
                          <input
                            type="text"
                            value={resolveNote}
                            onChange={(e) => setResolveNote(e.target.value)}
                            placeholder="Short answer note for staff"
                            className="w-full rounded-ws-xs border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleResolveQuestion(q.id)}
                              className="rounded-ws-xs bg-ws-primary px-3 py-1 text-xs font-semibold text-ws-primary-foreground"
                            >
                              Mark Answered
                            </button>
                            <button
                              type="button"
                              onClick={() => setResolvingId(null)}
                              className="rounded-ws-xs border border-ws-border bg-ws-surface px-3 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ── KNOWLEDGE HUB BROWSE VIEW ───────────────────────────────────── */
          <div className="space-y-5">
            {/* Start Here for Your Role (PRD §4.3 #3) */}
            {!debouncedQ && spaceFilter === 'all' && !tagFilter && startHere.length > 0 && (
              <div className="rounded-ws-md border border-indigo-200/70 bg-gradient-to-r from-indigo-50/80 via-ws-surface to-ws-surface p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-800">
                    <Sparkles className="h-3.5 w-3.5" />
                    Start Here for Your Role ({roleProfile?.label})
                  </h3>
                  <span className="text-[11px] text-ws-ink-muted">Curated first-hop documents</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {startHere.map((card) => (
                    <button
                      key={card.slug}
                      type="button"
                      onClick={() => openDoc(card.slug)}
                      className="group rounded-ws-sm border border-ws-border bg-ws-surface p-3 text-left transition-all hover:border-indigo-400 hover:shadow-xs"
                    >
                      <span
                        className="mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-white"
                        style={{ backgroundColor: KB_SPACE_MAP[card.space]?.color || '#6366F1' }}
                      >
                        {KB_SPACE_MAP[card.space]?.label || card.space}
                      </span>
                      <p className="text-xs font-bold text-ws-ink-strong group-hover:text-ws-link line-clamp-1">
                        {card.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ws-ink-muted line-clamp-2">{card.reason}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Search & Filter Controls */}
            <div className="rounded-ws-md border border-ws-border bg-ws-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ws-ink-muted" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search titles, SOPs, compliance rules, scripts, or content… (press /)"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface py-2 pl-9 pr-3 text-sm text-ws-ink focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setMyRoleOnly((v) => !v)}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-ws-sm border px-3 py-2 text-xs font-semibold transition-colors',
                    myRoleOnly
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                      : 'border-ws-border bg-ws-surface text-ws-ink hover:bg-ws-hover',
                  )}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  My Role
                </button>

                {facets.tiers.length > 1 && (
                  <select
                    value={tierFilter}
                    onChange={(e) => setTierFilter(e.target.value)}
                    aria-label="Filter by access tier"
                    className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-2 text-xs font-medium text-ws-ink"
                  >
                    <option value="all">All Allowed Tiers</option>
                    {facets.tiers.map((t) => (
                      <option key={t.tier} value={String(t.tier)}>
                        Tier {t.tier} ({t.count})
                      </option>
                    ))}
                  </select>
                )}

                {roleProfile?.canWrite && (
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter by status"
                    className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-2 text-xs font-medium text-ws-ink"
                  >
                    <option value="">Active (Live + Drafts)</option>
                    <option value="live">Live Only ({facets.statuses.live || 0})</option>
                    <option value="draft">Drafts ({facets.statuses.draft || 0})</option>
                    <option value="archived">Archived ({facets.statuses.archived || 0})</option>
                  </select>
                )}

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as any)}
                  aria-label="Sort documents"
                  className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-2 text-xs font-medium text-ws-ink"
                >
                  <option value="recent">Newest First</option>
                  <option value="title">A → Z</option>
                  <option value="popular">Most Viewed</option>
                  {roleProfile?.canWrite && <option value="freshness">Needs Review First</option>}
                </select>
              </div>

              {/* Space pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSpaceFilter('all')}
                  className={clsx(
                    'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                    spaceFilter === 'all'
                      ? 'border-ws-primary bg-ws-primary text-ws-primary-foreground'
                      : 'border-ws-border bg-ws-subtle text-ws-ink-subtle hover:bg-ws-hover',
                  )}
                >
                  All Spaces
                </button>
                {facets.spaces
                  .filter((s) => s.count > 0)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSpaceFilter(s.id)}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                        spaceFilter === s.id
                          ? 'border-ws-primary bg-ws-primary text-ws-primary-foreground'
                          : 'border-ws-border bg-ws-surface text-ws-ink hover:bg-ws-hover',
                      )}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.label}
                      <span className="opacity-70">{s.count}</span>
                    </button>
                  ))}
                {tagFilter && (
                  <button
                    type="button"
                    onClick={() => setTagFilter('')}
                    className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800"
                  >
                    #{tagFilter} ×
                  </button>
                )}
              </div>
            </div>

            {/* Document List */}
            <div className="rounded-ws-md border border-ws-border bg-ws-surface">
              <div className="flex items-center justify-between border-b border-ws-border-subtle px-4 py-3 text-xs">
                <span className="font-semibold text-ws-ink-strong">
                  {total} {total === 1 ? 'document' : 'documents'}
                  {debouncedQ ? ` matching "${debouncedQ}"` : ''}
                </span>
                <span className="text-ws-ink-muted">
                  Scoped to Tier 1{roleProfile && roleProfile.maxTier > 1 ? `–${roleProfile.maxTier}` : ''}
                </span>
              </div>

              {listLoading ? (
                <div className="flex items-center justify-center py-16 text-sm text-ws-ink-muted">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading documents…
                </div>
              ) : documents.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-ws-ink-strong">
                    No Knowledge Base documents match your current filter.
                  </p>
                  <p className="text-xs text-ws-ink-muted">
                    {debouncedQ
                      ? 'Can’t find an answer? Log this question so stewards can document it.'
                      : 'Try clearing filters or switching spaces.'}
                  </p>
                  <div className="flex justify-center gap-2">
                    {debouncedQ && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewQuestionText(debouncedQ)
                          setMainTab('questions')
                        }}
                        className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-1.5 text-xs font-semibold text-ws-primary-foreground"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        Log &ldquo;{debouncedQ}&rdquo; as Unanswered Question
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSpaceFilter('all')
                        setTierFilter('all')
                        setStatusFilter('')
                        setTagFilter('')
                        setMyRoleOnly(false)
                        setSearchInput('')
                      }}
                      className="rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-1.5 text-xs font-semibold text-ws-ink"
                    >
                      Reset Filters
                    </button>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-ws-border-subtle">
                  {documents.map((doc) => {
                    const spaceMeta = KB_SPACE_MAP[doc.space]
                    return (
                      <div
                        key={doc.id}
                        className="group flex items-start justify-between gap-4 px-4 py-3.5 hover:bg-ws-hover/50 transition-colors"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <div
                            className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-ws-sm text-xs font-bold uppercase text-white"
                            style={{ backgroundColor: spaceMeta?.color || '#6366F1' }}
                          >
                            {(spaceMeta?.label || doc.space).slice(0, 1)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {doc.isPinned && <Pin className="h-3 w-3 text-indigo-600" />}
                              <button
                                type="button"
                                onClick={() => openDoc(doc.slug)}
                                className="text-left text-sm font-bold text-ws-ink-strong group-hover:text-ws-link hover:underline"
                              >
                                {doc.title}
                              </button>
                              {doc.hasSummary && (
                                <span className="rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.2 text-[10px] font-semibold text-sky-700">
                                  Summary
                                </span>
                              )}
                              {doc.accessTier >= 2 && (
                                <span
                                  className={clsx(
                                    'rounded-full border px-1.5 py-0.2 text-[10px] font-semibold',
                                    tierBadgeStyle(doc.accessTier),
                                  )}
                                >
                                  Tier {doc.accessTier}
                                </span>
                              )}
                              {doc.status !== 'live' && (
                                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.2 text-[10px] font-semibold uppercase text-indigo-700">
                                  {doc.status}
                                </span>
                              )}
                            </div>
                            {doc.summaryExcerpt && (
                              <p className="mt-0.5 text-xs text-ws-ink-muted line-clamp-1">
                                {doc.summaryExcerpt}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ws-ink-muted">
                              <span className="font-medium text-ws-ink-subtle">
                                {spaceMeta?.label || doc.space}
                              </span>
                              <span>· Owner: {doc.ownerName}</span>
                              {doc.tags.slice(0, 4).map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => setTagFilter(t)}
                                  className="hover:text-ws-link"
                                >
                                  #{t}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-shrink-0 flex-col items-end gap-1 text-right">
                          <span className="font-mono text-[11px] text-ws-ink-muted">
                            {doc.sourceModifiedAt || String(doc.updatedAt).slice(0, 10)}
                          </span>
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                              freshnessBadgeStyle(doc.freshnessScore, doc.isOverdue),
                            )}
                          >
                            <Clock className="h-2.5 w-2.5" />
                            {doc.isOverdue ? 'Review Due' : `${doc.freshnessScore}/100`}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Document Modal */}
      {editorMode && roleProfile?.canWrite && (
        <KbEditorModal
          mode={editorMode}
          initialDoc={editorMode === 'edit' ? docDetail : null}
          maxTier={roleProfile.maxTier}
          defaultOwner={user?.name || roleProfile.label}
          onClose={() => setEditorMode(null)}
          onSaved={(savedSlug) => {
            setEditorMode(null)
            setNotice(editorMode === 'create' ? 'Document created.' : 'Document revision saved.')
            loadDocs()
            openDoc(savedSlug)
          }}
        />
      )}
    </Layout>
  )
}
