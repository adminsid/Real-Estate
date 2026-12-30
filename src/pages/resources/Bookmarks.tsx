import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FolderInput,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { confirmAction } from '@/lib/feedback'
import { useAuth } from '@/context/AuthContext'
import {
  BOOKMARK_COLLECTIONS,
  BOOKMARK_RESOURCE_TYPES,
  faviconUrlForDomain,
  getCollectionLabel,
  normalizeTags,
  type BookmarkResourceType,
  type BookmarkRoleVisibility,
  type BookmarkScope,
  type WorkspaceBookmark,
} from '@/domain/bookmarks'
import { BookmarkImportModal } from './BookmarkImportModal'

type ScopeTab = 'personal' | 'brokerage' | 'starred' | 'all'
type SortOption = 'popular' | 'title' | 'domain' | 'recent'
type ViewMode = 'list' | 'cards'

interface Facets {
  scopes: { personal: number; brokerage: number; starred: number; all: number }
  collections: Array<{ id: string; count: number }>
  resourceTypes: Array<{ id: string; count: number }>
}

interface BookmarkFormState {
  id?: string
  scope: BookmarkScope
  url: string
  title: string
  description: string
  collection: string
  customCollection: string
  resourceType: BookmarkResourceType
  tagsText: string
  roleVisibility: BookmarkRoleVisibility
  pinnedToDashboard: boolean
}

const emptyForm = (scope: BookmarkScope, collection = 'general'): BookmarkFormState => ({
  scope,
  url: '',
  title: '',
  description: '',
  collection: BOOKMARK_COLLECTIONS.some((c) => c.id === collection) ? collection : 'general',
  customCollection: '',
  resourceType: 'portal',
  tagsText: '',
  roleVisibility: 'all',
  pinnedToDashboard: false,
})

function Favicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false)
  if (failed || !domain) {
    return (
      <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-ws-sm border border-ws-border-subtle bg-ws-subtle text-ws-ink-muted">
        <Globe className="h-3.5 w-3.5" />
      </div>
    )
  }
  return (
    <img
      src={faviconUrlForDomain(domain)}
      alt=""
      width={28}
      height={28}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-7 w-7 flex-shrink-0 rounded-ws-sm border border-ws-border-subtle bg-white p-1 object-contain"
    />
  )
}

export function BookmarksPage() {
  const { user } = useAuth()
  const isManager = Boolean(user && ['admin', 'broker'].includes(user.role))

  // Default to "My Bookmarks" as requested
  const [scopeTab, setScopeTab] = useState<ScopeTab>('personal')
  const [collection, setCollection] = useState<string>('all')
  const [resourceType, setResourceType] = useState<string>('all')
  const [tagFilter, setTagFilter] = useState<string>('')
  const [searchInput, setSearchInput] = useState<string>('')
  const [debouncedQ, setDebouncedQ] = useState<string>('')
  const [sort, setSort] = useState<SortOption>('popular')
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [page, setPage] = useState(1)

  const [bookmarks, setBookmarks] = useState<WorkspaceBookmark[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [facets, setFacets] = useState<Facets>({
    scopes: { personal: 0, brokerage: 0, starred: 0, all: 0 },
    collections: [],
    resourceTypes: [],
  })
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkTagPrompt, setBulkTagPrompt] = useState<'add' | 'remove' | null>(null)
  const [bulkTagInput, setBulkTagInput] = useState('')

  // Modals
  const [formOpen, setFormOpen] = useState(false)
  const [formState, setFormState] = useState<BookmarkFormState>(() => emptyForm('personal'))
  const [formSaving, setFormSaving] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [formError, setFormError] = useState('')
  const [importOpen, setImportOpen] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim())
      setPage(1)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const loadBookmarks = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({
        scope: scopeTab,
        page: String(page),
        limit: '60',
        sort,
      })
      if (collection && collection !== 'all') qs.set('collection', collection)
      if (resourceType && resourceType !== 'all') qs.set('resource_type', resourceType)
      if (tagFilter) qs.set('tag', tagFilter)
      if (debouncedQ) qs.set('q', debouncedQ)

      const res = await fetch(`/api/bookmarks?${qs.toString()}`, { credentials: 'include' })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to load bookmarks')
      setBookmarks(json.data.bookmarks || [])
      setTotal(Number(json.data.total || 0))
      setTotalPages(Number(json.data.totalPages || 1))
      if (json.data.facets) setFacets(json.data.facets)
      setSelectedIds(new Set())
    } catch (e: any) {
      setError(e?.message || 'Unable to load bookmarks')
    } finally {
      setLoading(false)
    }
  }, [scopeTab, page, sort, collection, resourceType, tagFilter, debouncedQ])

  useEffect(() => {
    void loadBookmarks()
  }, [loadBookmarks])

  // Build ordered collections rail merging preset collections + any custom collections returned in facets
  const collectionRail = useMemo(() => {
    const countMap = new Map(facets.collections.map((c) => [c.id, c.count]))
    const presetIds = new Set(BOOKMARK_COLLECTIONS.map((c) => c.id))
    const custom = facets.collections
      .filter((c) => !presetIds.has(c.id))
      .map((c) => ({
        id: c.id,
        label: getCollectionLabel(c.id),
        shortLabel: getCollectionLabel(c.id),
        color: '#64748B',
        count: c.count,
      }))
    const presets = BOOKMARK_COLLECTIONS.map((c) => ({
      ...c,
      count: countMap.get(c.id) || 0,
    }))
    return [...presets, ...custom]
  }, [facets.collections])

  const currentScopeTotal = facets.scopes[scopeTab] || 0

  const canEdit = (b: WorkspaceBookmark) =>
    b.scope === 'personal' ? b.ownerUserId === user?.id : isManager

  const handleOpenLink = (b: WorkspaceBookmark) => {
    // Non-blocking click counter for "Most Used" sorting
    void fetch(`/api/bookmarks/${encodeURIComponent(b.id)}/click`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {})
  }

  const handleCopy = (b: WorkspaceBookmark) => {
    void navigator.clipboard?.writeText(b.url).then(() => {
      setCopiedId(b.id)
      window.setTimeout(() => setCopiedId((curr) => (curr === b.id ? null : curr)), 1500)
    })
  }

  const handleToggleStar = async (b: WorkspaceBookmark, patch: { starred?: boolean; pinnedToDashboard?: boolean }) => {
    try {
      const res = await fetch(`/api/bookmarks/${encodeURIComponent(b.id)}/star`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      })
      const json = await res.json()
      if (!res.ok || !json.success) return
      const nextStarred = Boolean(json.data.starred)
      const nextPinned = Boolean(json.data.pinnedToDashboard)
      setBookmarks((prev) =>
        prev.map((item) =>
          item.id === b.id
            ? { ...item, starred: nextStarred, pinnedToDashboard: nextPinned }
            : item,
        ),
      )
      setFacets((prev) => {
        const delta = (nextStarred ? 1 : 0) - (b.starred ? 1 : 0)
        return {
          ...prev,
          scopes: { ...prev.scopes, starred: Math.max(0, prev.scopes.starred + delta) },
        }
      })
    } catch {
      // ignore transient error
    }
  }

  const openAddModal = () => {
    const targetScope: BookmarkScope =
      scopeTab === 'brokerage' && isManager ? 'brokerage' : 'personal'
    setFormState(emptyForm(targetScope, collection === 'all' ? 'general' : collection))
    setFormError('')
    setFormOpen(true)
  }

  const openEditModal = (b: WorkspaceBookmark) => {
    const isPreset = BOOKMARK_COLLECTIONS.some((c) => c.id === b.collection)
    setFormState({
      id: b.id,
      scope: b.scope,
      url: b.url,
      title: b.title,
      description: b.description,
      collection: isPreset ? b.collection : '__custom__',
      customCollection: isPreset ? '' : b.collection,
      resourceType: b.resourceType,
      tagsText: b.tags.join(', '),
      roleVisibility: b.roleVisibility,
      pinnedToDashboard: b.pinnedToDashboard,
    })
    setFormError('')
    setFormOpen(true)
  }

  const autoFillFromUrl = async () => {
    if (!formState.url.trim() || previewLoading) return
    setPreviewLoading(true)
    setFormError('')
    try {
      const res = await fetch('/api/bookmarks/preview-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ url: formState.url }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Could not inspect URL')
      const d = json.data
      setFormState((prev) => ({
        ...prev,
        url: d.url || prev.url,
        title: prev.title.trim() ? prev.title : d.title || prev.title,
        description: prev.description.trim() ? prev.description : d.description || prev.description,
        collection: prev.collection === 'general' && d.collection ? d.collection : prev.collection,
        resourceType: d.resourceType || prev.resourceType,
        tagsText: prev.tagsText.trim()
          ? prev.tagsText
          : Array.isArray(d.tags)
            ? d.tags.join(', ')
            : prev.tagsText,
      }))
    } catch (e: any) {
      setFormError(e?.message || 'Unable to fetch URL metadata')
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault()
    if (formSaving) return
    setFormSaving(true)
    setFormError('')
    try {
      const resolvedCollection =
        formState.collection === '__custom__'
          ? formState.customCollection.trim() || 'general'
          : formState.collection
      const payload = {
        scope: formState.scope,
        url: formState.url,
        title: formState.title,
        description: formState.description,
        collection: resolvedCollection,
        resourceType: formState.resourceType,
        tags: normalizeTags(formState.tagsText),
        roleVisibility: formState.roleVisibility,
        pinnedToDashboard: formState.pinnedToDashboard,
      }
      const endpoint = formState.id
        ? `/api/bookmarks/${encodeURIComponent(formState.id)}`
        : '/api/bookmarks'
      const res = await fetch(endpoint, {
        method: formState.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to save bookmark')
      setFormOpen(false)
      setNotice(formState.id ? 'Bookmark updated.' : 'Bookmark saved.')
      if (!formState.id && formState.scope !== scopeTab && scopeTab !== 'all') {
        setScopeTab(formState.scope)
      }
      await loadBookmarks()
    } catch (e: any) {
      setFormError(e?.message || 'Could not save bookmark')
    } finally {
      setFormSaving(false)
    }
  }

  const handleDeleteOne = async (b: WorkspaceBookmark) => {
    if (!(await confirmAction(`Delete "${b.title}"?`))) return
    try {
      const res = await fetch(`/api/bookmarks/${encodeURIComponent(b.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Delete failed')
      setNotice(`Deleted "${b.title}".`)
      await loadBookmarks()
    } catch (e: any) {
      setError(e?.message || 'Could not delete bookmark')
    }
  }

  const runBulkAction = async (
    action: string,
    extra: Record<string, unknown> = {},
    successPrefix = 'Updated',
  ) => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0 || bulkBusy) return
    if (
      action === 'delete' &&
      !(await confirmAction(`Delete ${ids.length} selected bookmark(s)?`))
    )
      return
    setBulkBusy(true)
    setError('')
    try {
      const res = await fetch('/api/bookmarks/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ids, action, ...extra }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Bulk action failed')
      const n = Number(json.data?.affected || 0)
      setNotice(`${successPrefix}: ${n.toLocaleString()} ${n === 1 ? 'bookmark' : 'bookmarks'}.`)
      setBulkTagPrompt(null)
      setBulkTagInput('')
      await loadBookmarks()
    } catch (e: any) {
      setError(e?.message || 'Bulk action failed')
    } finally {
      setBulkBusy(false)
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allPageSelected = bookmarks.length > 0 && bookmarks.every((b) => selectedIds.has(b.id))
  const toggleSelectPage = () => {
    if (allPageSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(bookmarks.map((b) => b.id)))
  }

  const selectedBookmarks = useMemo(
    () => bookmarks.filter((b) => selectedIds.has(b.id)),
    [bookmarks, selectedIds],
  )
  const anySelectedEditable = selectedBookmarks.some(canEdit)
  const anySelectedPersonal = selectedBookmarks.some((b) => b.scope === 'personal')

  const rangeStart = (page - 1) * 60 + 1
  const rangeEnd = (page - 1) * 60 + bookmarks.length

  return (
    <Layout title="Bookmarks">
      <div className="space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <Bookmark className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-ws-ink-strong">Bookmarks &amp; Industry Portals</h2>
              <p className="text-sm text-ws-ink-muted">
                Organize thousands of MLS, marketing, syndication, NY gov, and personal links — synced across devices &amp; searchable via Cmd+K.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-ws-primary" /> Bulk Import
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-bold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Bookmark
            </button>
          </div>
        </div>

        {/* Scope Segmented Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-ws-md border border-ws-border bg-ws-subtle p-1">
            {(
              [
                { id: 'personal', label: 'My Bookmarks', count: facets.scopes.personal },
                { id: 'brokerage', label: 'Brokerage Library', count: facets.scopes.brokerage },
                { id: 'starred', label: 'Starred', count: facets.scopes.starred },
                { id: 'all', label: 'All', count: facets.scopes.all },
              ] as Array<{ id: ScopeTab; label: string; count: number }>
            ).map((tab) => {
              const active = scopeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setScopeTab(tab.id)
                    setCollection('all')
                    setPage(1)
                  }}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                    active
                      ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                      : 'text-ws-ink-muted hover:text-ws-ink',
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={clsx(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                      active ? 'bg-ws-primary-soft text-ws-primary' : 'bg-ws-muted text-ws-ink-muted',
                    )}
                  >
                    {tab.count.toLocaleString()}
                  </span>
                </button>
              )
            })}
          </div>

          {/* View Mode + Sort */}
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by resource type"
              value={resourceType}
              onChange={(e) => {
                setResourceType(e.target.value)
                setPage(1)
              }}
              className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-medium text-ws-ink"
            >
              <option value="all">All types</option>
              {BOOKMARK_RESOURCE_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort bookmarks"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as SortOption)
                setPage(1)
              }}
              className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-xs font-medium text-ws-ink"
            >
              <option value="popular">Most Used &amp; Pinned</option>
              <option value="title">Title (A–Z)</option>
              <option value="domain">Domain (A–Z)</option>
              <option value="recent">Recently Added</option>
            </select>

            <div className="inline-flex rounded-ws-sm border border-ws-border bg-ws-surface p-0.5">
              <button
                type="button"
                aria-label="Compact list view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={clsx(
                  'rounded-ws-xs p-1.5 cursor-pointer',
                  viewMode === 'list' ? 'bg-ws-primary text-ws-primary-foreground' : 'text-ws-ink-muted hover:text-ws-ink',
                )}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Card grid view"
                aria-pressed={viewMode === 'cards'}
                onClick={() => setViewMode('cards')}
                className={clsx(
                  'rounded-ws-xs p-1.5 cursor-pointer',
                  viewMode === 'cards' ? 'bg-ws-primary text-ws-primary-foreground' : 'text-ws-ink-muted hover:text-ws-ink',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div className="flex items-center justify-between rounded-ws-md border border-ws-border bg-ws-primary-soft px-4 py-2.5 text-xs font-semibold text-ws-primary">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-ws-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {/* Main 2-column Layout: Left Collections Rail + Right Search/List */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[240px_minmax(0,1fr)] items-start">
          {/* Collections Sidebar */}
          <aside className="rounded-ws-lg border border-ws-border bg-ws-surface p-3 shadow-2xs">
            <p className="px-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-ws-ink-subtle">
              Collections
            </p>
            <div className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              <button
                type="button"
                onClick={() => {
                  setCollection('all')
                  setPage(1)
                }}
                className={clsx(
                  'flex flex-shrink-0 items-center justify-between gap-2 rounded-ws-sm px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer',
                  collection === 'all'
                    ? 'bg-ws-primary-soft text-ws-primary'
                    : 'text-ws-ink-secondary hover:bg-ws-hover',
                )}
              >
                <span className="truncate">All Collections</span>
                <span className="text-[11px] tabular-nums opacity-75">{currentScopeTotal.toLocaleString()}</span>
              </button>

              {collectionRail
                .filter((c) => c.count > 0 || scopeTab === 'brokerage' || collection === c.id)
                .map((col) => {
                  const active = collection === col.id
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => {
                        setCollection(col.id)
                        setPage(1)
                      }}
                      className={clsx(
                        'flex flex-shrink-0 items-center justify-between gap-2 rounded-ws-sm px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer',
                        active
                          ? 'bg-ws-primary-soft font-semibold text-ws-primary'
                          : 'text-ws-ink-secondary hover:bg-ws-hover',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 flex-shrink-0 rounded-full"
                          style={{ backgroundColor: col.color }}
                        />
                        <span className="truncate">{col.shortLabel}</span>
                      </span>
                      <span className="text-[11px] tabular-nums opacity-70">{col.count.toLocaleString()}</span>
                    </button>
                  )
                })}
            </div>
          </aside>

          {/* Right Column: Search + Bulk Bar + Items */}
          <div className="space-y-3 min-w-0">
            {/* Search Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-1 min-w-[240px] items-center gap-2 rounded-ws-md border border-ws-border-input bg-ws-surface px-3.5 py-2 shadow-2xs focus-within:ring-2 focus-within:ring-ws-ring">
                <Search className="h-4 w-4 text-ws-ink-muted flex-shrink-0" />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder='Search title, domain, or intent (e.g. "deed", "zoning", "1031", "polish", "rental")…'
                  className="flex-1 bg-transparent text-sm text-ws-ink placeholder:text-ws-ink-muted focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchInput('')}
                    className="text-ws-ink-muted hover:text-ws-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {tagFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setTagFilter('')
                    setPage(1)
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-ws-primary/30 bg-ws-primary-soft px-3 py-1.5 text-xs font-semibold text-ws-primary cursor-pointer"
                >
                  <Tag className="h-3 w-3" /> #{tagFilter} <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Bulk Selection & Result Count Bar */}
            <div
              className={clsx(
                'flex flex-wrap items-center justify-between gap-2 rounded-ws-md border px-3.5 py-2.5 text-xs',
                selectedIds.size > 0
                  ? 'border-ws-primary/40 bg-ws-primary-soft'
                  : 'border-ws-border bg-ws-subtle',
              )}
            >
              <label className="flex items-center gap-2.5 font-semibold text-ws-ink-strong cursor-pointer">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  disabled={bookmarks.length === 0 || loading}
                  onChange={toggleSelectPage}
                  aria-label="Select all bookmarks on this page"
                  className="h-4 w-4 rounded"
                />
                {selectedIds.size > 0 ? (
                  <span>{selectedIds.size.toLocaleString()} selected</span>
                ) : loading ? (
                  <span>Loading bookmarks…</span>
                ) : total === 0 ? (
                  <span>0 bookmarks</span>
                ) : (
                  <span>
                    Showing {rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} of{' '}
                    {total.toLocaleString()} {total === 1 ? 'bookmark' : 'bookmarks'}
                  </span>
                )}
              </label>

              {selectedIds.size > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void runBulkAction('pin', {}, 'Pinned to Dashboard')}
                    className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-ink hover:bg-ws-hover cursor-pointer"
                  >
                    <Pin className="h-3 w-3" /> Pin to Dashboard
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void runBulkAction('star', {}, 'Starred')}
                    className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-ink hover:bg-ws-hover cursor-pointer"
                  >
                    <Star className="h-3 w-3" /> Star
                  </button>

                  {anySelectedEditable && (
                    <>
                      <select
                        aria-label="Move selected to collection"
                        disabled={bulkBusy}
                        value=""
                        onChange={(e) => {
                          if (!e.target.value) return
                          void runBulkAction('move', { collection: e.target.value }, 'Moved to collection')
                        }}
                        className="rounded-ws-xs border border-ws-border bg-ws-surface px-2 py-1 text-[11px] font-semibold text-ws-ink"
                      >
                        <option value="" disabled>
                          Move to collection…
                        </option>
                        {BOOKMARK_COLLECTIONS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => setBulkTagPrompt((v) => (v === 'add' ? null : 'add'))}
                        className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-ink hover:bg-ws-hover cursor-pointer"
                      >
                        <Tag className="h-3 w-3" /> Add tags
                      </button>
                    </>
                  )}

                  {isManager && anySelectedPersonal && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() =>
                        void runBulkAction('copy_to_brokerage', {}, 'Published to Brokerage Library')
                      }
                      className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2.5 py-1 text-[11px] font-semibold text-ws-primary hover:bg-ws-hover cursor-pointer"
                    >
                      <FolderInput className="h-3 w-3" /> Copy to Brokerage
                    </button>
                  )}

                  {anySelectedEditable && (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void runBulkAction('delete', {}, 'Deleted')}
                      className="inline-flex items-center gap-1 rounded-ws-xs border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="rounded-ws-xs px-2 py-1 text-[11px] font-semibold text-ws-ink-muted hover:text-ws-ink cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {/* Inline Bulk Add Tags bar */}
            {bulkTagPrompt && selectedIds.size > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const tags = normalizeTags(bulkTagInput)
                  if (tags.length === 0) return
                  void runBulkAction(
                    bulkTagPrompt === 'add' ? 'add_tags' : 'remove_tags',
                    { tags },
                    bulkTagPrompt === 'add' ? 'Tags added' : 'Tags removed',
                  )
                }}
                className="flex flex-wrap items-center gap-2 rounded-ws-md border border-ws-border bg-ws-surface p-3"
              >
                <input
                  type="text"
                  autoFocus
                  value={bulkTagInput}
                  onChange={(e) => setBulkTagInput(e.target.value)}
                  placeholder="Enter tags separated by commas (e.g. queens, syndication, free)"
                  className="flex-1 min-w-[200px] rounded-ws-sm border border-ws-border-input px-3 py-1.5 text-xs text-ws-ink"
                />
                <button
                  type="submit"
                  disabled={bulkBusy || !bulkTagInput.trim()}
                  className="rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-bold text-ws-primary-foreground cursor-pointer disabled:opacity-50"
                >
                  Apply to {selectedIds.size}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkTagPrompt(null)
                    setBulkTagInput('')
                  }}
                  className="rounded-ws-sm border border-ws-border px-2.5 py-1.5 text-xs text-ws-ink-muted cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            )}

            {/* Bookmark Results */}
            {loading ? (
              <div className="rounded-ws-lg border border-ws-border bg-ws-surface py-16 text-center text-sm text-ws-ink-muted">
                <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-ws-primary" />
                Loading bookmarks…
              </div>
            ) : bookmarks.length === 0 ? (
              <div className="rounded-ws-lg border border-ws-border bg-ws-surface px-6 py-14 text-center shadow-2xs">
                <Bookmark className="mx-auto mb-3 h-10 w-10 text-ws-ink-muted opacity-35" />
                <h3 className="text-base font-bold text-ws-ink-strong">
                  {scopeTab === 'personal' && !debouncedQ && collection === 'all' && !tagFilter
                    ? 'Your personal bookmarks are empty'
                    : 'No matching bookmarks'}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-ws-ink-muted leading-relaxed">
                  {scopeTab === 'personal' && !debouncedQ && collection === 'all' && !tagFilter
                    ? 'Add your daily links, import a Chrome bookmarks folder or raw URL list, or browse the pre-loaded Brokerage Library and star your favorites.'
                    : 'Try clearing search terms, switching tabs, or selecting All Collections.'}
                </p>
                {scopeTab === 'personal' && !debouncedQ && collection === 'all' && !tagFilter && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {[
                      'Pin top portals to Dashboard',
                      'Import Chrome bookmarks or URL lists',
                      '100+ real estate portals ready in Brokerage Library',
                    ].map((tip) => (
                      <span
                        key={tip}
                        className="inline-flex items-center gap-1 rounded-full border border-ws-border bg-ws-subtle px-2.5 py-1 text-[11px] font-medium text-ws-ink-secondary"
                      >
                        {tip}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-bold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Bookmark
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5 text-ws-primary" /> Bulk Import URLs
                  </button>
                  {scopeTab !== 'brokerage' && facets.scopes.brokerage > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setScopeTab('brokerage')
                        setCollection('all')
                        setSearchInput('')
                        setTagFilter('')
                        setPage(1)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-primary/30 bg-ws-primary-soft px-3.5 py-2 text-xs font-semibold text-ws-primary hover:opacity-90 cursor-pointer"
                    >
                      <Building2 className="h-3.5 w-3.5" /> Browse Brokerage Library ({facets.scopes.brokerage})
                    </button>
                  )}
                </div>
              </div>
            ) : viewMode === 'list' ? (
              <div className="divide-y divide-ws-border-subtle overflow-hidden rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xs">
                {bookmarks.map((b) => {
                  const editable = canEdit(b)
                  const selected = selectedIds.has(b.id)
                  return (
                    <div
                      key={b.id}
                      className={clsx(
                        'flex items-center gap-3 px-3.5 py-2.5 transition-colors',
                        selected ? 'bg-ws-primary-soft/60' : 'hover:bg-ws-subtle/70',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleSelect(b.id)}
                        aria-label={`Select ${b.title}`}
                        className="h-4 w-4 flex-shrink-0 rounded"
                      />

                      <Favicon domain={b.domain} />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={b.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleOpenLink(b)}
                            className="truncate text-sm font-semibold text-ws-ink-strong hover:text-ws-link hover:underline"
                          >
                            {b.title}
                          </a>
                          <span className="text-[11px] text-ws-ink-muted truncate">{b.domain}</span>
                          {b.scope === 'brokerage' && scopeTab !== 'brokerage' && (
                            <span className="rounded-full bg-ws-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-ws-primary">
                              Brokerage
                            </span>
                          )}
                          {b.roleVisibility === 'admin_broker' && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              <Lock className="h-2.5 w-2.5" /> Broker/Admin
                            </span>
                          )}
                        </div>
                        {b.description && (
                          <p className="mt-0.5 truncate text-xs text-ws-ink-muted">{b.description}</p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-ws-subtle px-1.5 py-0.5 text-[10px] font-medium text-ws-ink-secondary">
                            {getCollectionLabel(b.collection)}
                          </span>
                          {b.tags.slice(0, 5).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                setTagFilter(tag)
                                setPage(1)
                              }}
                              className="rounded bg-ws-muted px-1.5 py-0.5 text-[10px] font-medium text-ws-ink-muted hover:bg-ws-primary-soft hover:text-ws-primary cursor-pointer"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleStar(b, { pinnedToDashboard: !b.pinnedToDashboard })}
                          title={b.pinnedToDashboard ? 'Unpin from Dashboard' : 'Pin to Dashboard'}
                          aria-label={b.pinnedToDashboard ? `Unpin ${b.title}` : `Pin ${b.title} to Dashboard`}
                          className={clsx(
                            'rounded-ws-xs p-1.5 transition-colors cursor-pointer',
                            b.pinnedToDashboard
                              ? 'bg-ws-warning-soft text-ws-warning'
                              : 'text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink',
                          )}
                        >
                          <Pin className={clsx('h-3.5 w-3.5', b.pinnedToDashboard && 'fill-current')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStar(b, { starred: !b.starred })}
                          title={b.starred ? 'Remove star' : 'Star bookmark'}
                          aria-label={b.starred ? `Unstar ${b.title}` : `Star ${b.title}`}
                          className={clsx(
                            'rounded-ws-xs p-1.5 transition-colors cursor-pointer',
                            b.starred
                              ? 'text-amber-500'
                              : 'text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink',
                          )}
                        >
                          <Star className={clsx('h-3.5 w-3.5', b.starred && 'fill-current')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(b)}
                          title="Copy URL"
                          aria-label={`Copy link for ${b.title}`}
                          className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                        >
                          {copiedId === b.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {editable && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(b)}
                              title="Edit bookmark"
                              aria-label={`Edit ${b.title}`}
                              className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteOne(b)}
                              title="Delete bookmark"
                              aria-label={`Delete ${b.title}`}
                              className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <a
                          href={b.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleOpenLink(b)}
                          title="Open in new tab"
                          aria-label={`Open ${b.title}`}
                          className="rounded-ws-xs p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-link"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {bookmarks.map((b) => {
                  const editable = canEdit(b)
                  const selected = selectedIds.has(b.id)
                  return (
                    <div
                      key={b.id}
                      className={clsx(
                        'flex flex-col justify-between rounded-ws-lg border bg-ws-surface p-4 shadow-2xs transition-all',
                        selected
                          ? 'border-ws-primary bg-ws-primary-soft/40'
                          : 'border-ws-border hover:border-ws-primary/40 hover:shadow-sm',
                      )}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleSelect(b.id)}
                              aria-label={`Select ${b.title}`}
                              className="h-4 w-4 rounded"
                            />
                            <Favicon domain={b.domain} />
                            <span className="truncate text-[11px] font-medium text-ws-ink-muted">
                              {b.domain}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleStar(b, { pinnedToDashboard: !b.pinnedToDashboard })}
                              title={b.pinnedToDashboard ? 'Unpin from Dashboard' : 'Pin to Dashboard'}
                              className={clsx(
                                'rounded p-1 cursor-pointer',
                                b.pinnedToDashboard ? 'text-ws-warning' : 'text-ws-ink-muted hover:text-ws-ink',
                              )}
                            >
                              <Pin className={clsx('h-3.5 w-3.5', b.pinnedToDashboard && 'fill-current')} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleStar(b, { starred: !b.starred })}
                              title={b.starred ? 'Remove star' : 'Star bookmark'}
                              className={clsx(
                                'rounded p-1 cursor-pointer',
                                b.starred ? 'text-amber-500' : 'text-ws-ink-muted hover:text-ws-ink',
                              )}
                            >
                              <Star className={clsx('h-3.5 w-3.5', b.starred && 'fill-current')} />
                            </button>
                          </div>
                        </div>

                        <a
                          href={b.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleOpenLink(b)}
                          className="mt-3 block text-sm font-bold text-ws-ink-strong hover:text-ws-link hover:underline line-clamp-1"
                        >
                          {b.title}
                        </a>
                        {b.description && (
                          <p className="mt-1 text-xs text-ws-ink-muted line-clamp-2 leading-relaxed">
                            {b.description}
                          </p>
                        )}
                      </div>

                      <div className="mt-3.5 space-y-2 border-t border-ws-border-subtle pt-2.5">
                        <div className="flex flex-wrap gap-1">
                          {b.tags.slice(0, 4).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                setTagFilter(tag)
                                setPage(1)
                              }}
                              className="rounded bg-ws-muted px-1.5 py-0.5 text-[10px] font-medium text-ws-ink-muted hover:bg-ws-primary-soft hover:text-ws-primary cursor-pointer"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="truncate text-ws-ink-subtle">{getCollectionLabel(b.collection)}</span>
                          <div className="flex items-center gap-1.5">
                            {editable && (
                              <button
                                type="button"
                                onClick={() => openEditModal(b)}
                                className="font-semibold text-ws-ink-muted hover:text-ws-ink cursor-pointer"
                              >
                                Edit
                              </button>
                            )}
                            <a
                              href={b.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleOpenLink(b)}
                              className="inline-flex items-center gap-0.5 font-semibold text-ws-link hover:underline"
                            >
                              Open <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-ws-md border border-ws-border bg-ws-surface px-4 py-2.5 text-xs text-ws-ink-secondary">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border px-3 py-1.5 font-semibold hover:bg-ws-hover disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Previous
                </button>
                <span className="font-semibold tabular-nums">
                  Page {page.toLocaleString()} of {totalPages.toLocaleString()}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border px-3 py-1.5 font-semibold hover:bg-ws-hover disabled:opacity-40 cursor-pointer"
                >
                  Next <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Single Bookmark Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSaveForm}
            className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-ws-border bg-ws-subtle px-5 py-4">
              <h3 className="text-sm font-bold text-ws-ink-strong">
                {formState.id ? 'Edit Bookmark' : 'Add Bookmark'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded p-1 text-ws-ink-muted hover:bg-ws-hover cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto p-5">
              {!formState.id && isManager && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Library Scope</label>
                  <select
                    value={formState.scope}
                    onChange={(e) => setFormState((prev) => ({ ...prev, scope: e.target.value as BookmarkScope }))}
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-medium text-ws-ink"
                  >
                    <option value="personal">My Bookmarks (Private)</option>
                    <option value="brokerage">Brokerage Library (Shared with team)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Website URL</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={formState.url}
                    onChange={(e) => setFormState((prev) => ({ ...prev, url: e.target.value }))}
                    placeholder="https://a836-acris.nyc.gov/CP/"
                    className="flex-1 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 font-mono text-xs text-ws-ink"
                  />
                  <button
                    type="button"
                    disabled={previewLoading || !formState.url.trim()}
                    onClick={() => void autoFillFromUrl()}
                    className="inline-flex items-center gap-1 rounded-ws-sm border border-ws-border bg-ws-subtle px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover disabled:opacity-50 cursor-pointer"
                  >
                    {previewLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-ws-primary" />
                    )}
                    Auto-fill
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Title</label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={formState.title}
                  onChange={(e) => setFormState((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g. NYC ACRIS Property Records"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">
                  Description / Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={formState.description}
                  onChange={(e) => setFormState((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="What is this site used for? (Helps team members find it by search)"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Collection</label>
                  <select
                    value={formState.collection}
                    onChange={(e) => setFormState((prev) => ({ ...prev, collection: e.target.value }))}
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                  >
                    {BOOKMARK_COLLECTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                    <option value="__custom__">+ Custom collection…</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Resource Type</label>
                  <select
                    value={formState.resourceType}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        resourceType: e.target.value as BookmarkResourceType,
                      }))
                    }
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                  >
                    {BOOKMARK_RESOURCE_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formState.collection === '__custom__' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">
                    Custom Collection Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={formState.customCollection}
                    onChange={(e) => setFormState((prev) => ({ ...prev, customCollection: e.target.value }))}
                    placeholder="e.g. Ridgewood Listing Tours"
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">
                  Search Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={formState.tagsText}
                  onChange={(e) => setFormState((prev) => ({ ...prev, tagsText: e.target.value }))}
                  placeholder="e.g. nyc, deeds, tax, gov, free"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                />
              </div>

              {formState.scope === 'brokerage' && isManager && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Visibility</label>
                  <select
                    value={formState.roleVisibility}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        roleVisibility: e.target.value as BookmarkRoleVisibility,
                      }))
                    }
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
                  >
                    <option value="all">All brokerage members</option>
                    <option value="admin_broker">Broker &amp; Admin only</option>
                  </select>
                </div>
              )}

              {!formState.id && (
                <label className="flex items-center gap-2 text-xs font-medium text-ws-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.pinnedToDashboard}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, pinnedToDashboard: e.target.checked }))
                    }
                    className="h-4 w-4 rounded"
                  />
                  Pin to my Dashboard shortcuts
                </label>
              )}

              {formError && (
                <p role="alert" className="rounded-ws-sm bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {formError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-ws-border bg-ws-subtle px-5 py-3.5">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={formSaving}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-bold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
              >
                {formSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {formSaving ? 'Saving…' : formState.id ? 'Save Changes' : 'Save Bookmark'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Import Modal */}
      <BookmarkImportModal
        isOpen={importOpen}
        isManager={isManager}
        defaultScope={scopeTab === 'brokerage' && isManager ? 'brokerage' : 'personal'}
        onClose={() => setImportOpen(false)}
        onImported={(summary, targetScope) => {
          setNotice(summary)
          setScopeTab(targetScope)
          setCollection('all')
          setPage(1)
          void loadBookmarks()
        }}
      />
    </Layout>
  )
}
