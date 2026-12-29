import { useMemo, useState } from 'react'
import { Check, FileUp, Loader2, Sparkles, Upload, X } from 'lucide-react'
import {
  BOOKMARK_COLLECTIONS,
  getCollectionLabel,
  normalizeTags,
  parseBulkUrlInput,
  type BookmarkScope,
  type InferredBookmarkDraft,
} from '@/domain/bookmarks'

interface BookmarkImportModalProps {
  isOpen: boolean
  isManager: boolean
  defaultScope: BookmarkScope
  onClose: () => void
  onImported: (summary: string, targetScope: BookmarkScope) => void
}

export function BookmarkImportModal({
  isOpen,
  isManager,
  defaultScope,
  onClose,
  onImported,
}: BookmarkImportModalProps) {
  const [rawText, setRawText] = useState('')
  const [scope, setScope] = useState<BookmarkScope>(isManager ? defaultScope : 'personal')
  const [collectionMode, setCollectionMode] = useState<string>('auto')
  const [extraTags, setExtraTags] = useState('')
  const [skipDeepLinks, setSkipDeepLinks] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [error, setError] = useState('')

  const parsedAll = useMemo<InferredBookmarkDraft[]>(() => parseBulkUrlInput(rawText), [rawText])
  const deepLinkCount = useMemo(() => parsedAll.filter((d) => d.isDeepLink).length, [parsedAll])
  const readyItems = useMemo(
    () => (skipDeepLinks ? parsedAll.filter((d) => !d.isDeepLink) : parsedAll),
    [parsedAll, skipDeepLinks],
  )

  if (!isOpen) return null

  const handleFileUpload = async (file: File | null) => {
    if (!file) return
    setError('')
    try {
      const text = await file.text()
      setRawText(text)
    } catch {
      setError('Could not read the selected file.')
    }
  }

  const runImport = async () => {
    if (busy || readyItems.length === 0) return
    setBusy(true)
    setError('')
    setProgress({ done: 0, total: readyItems.length })

    const tags = normalizeTags(extraTags)
    let totalInserted = 0
    let totalSkipped = 0
    let totalInvalid = 0

    try {
      const chunkSize = 150
      for (let i = 0; i < readyItems.length; i += chunkSize) {
        const chunk = readyItems.slice(i, i + chunkSize)
        const res = await fetch('/api/bookmarks/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            scope,
            defaultCollection: collectionMode === 'auto' ? undefined : collectionMode,
            defaultTags: tags,
            items: chunk.map((d) => ({
              url: d.url,
              title: d.title,
              description: d.description,
              collection: collectionMode === 'auto' ? d.collection : collectionMode,
              resourceType: d.resourceType,
              tags: d.tags,
            })),
          }),
        })
        const json = await res.json()
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Import failed')
        }
        totalInserted += Number(json.data?.inserted || 0)
        totalSkipped += Number(json.data?.skipped || 0)
        totalInvalid += Number(json.data?.invalid || 0)
        setProgress({ done: Math.min(i + chunk.length, readyItems.length), total: readyItems.length })
      }

      const parts = [`${totalInserted.toLocaleString()} added`]
      if (totalSkipped > 0) parts.push(`${totalSkipped.toLocaleString()} duplicates skipped`)
      if (totalInvalid > 0) parts.push(`${totalInvalid.toLocaleString()} invalid skipped`)
      setRawText('')
      onImported(`Import complete: ${parts.join(', ')}.`, scope)
      onClose()
    } catch (e: any) {
      setError(e?.message || 'Failed to import bookmarks.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-ws-border bg-ws-subtle px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-ws-sm bg-ws-primary-soft text-ws-primary">
              <Upload className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ws-ink-strong">Bulk Import Bookmarks</h3>
              <p className="text-xs text-ws-ink-muted">
                Upload Chrome/Edge bookmarks HTML, CSV, or paste hundreds of URLs — auto-categorized and deduplicated.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close bulk import"
            className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* File drop / upload + format hints */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-ws-md border border-dashed border-ws-border-strong bg-ws-subtle/70 p-3.5">
            <div className="text-xs text-ws-ink-secondary">
              <p className="font-semibold text-ws-ink-strong">Supported inputs (scales to 1,000+ URLs):</p>
              <p className="mt-0.5 text-ws-ink-muted">
                Chrome/Safari/Edge <code className="rounded bg-ws-muted px-1">bookmarks.html</code> · CSV (
                <code className="rounded bg-ws-muted px-1">url,title,collection,tags,description</code>) · Raw URL list
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-hover cursor-pointer">
              <FileUp className="h-3.5 w-3.5 text-ws-primary" />
              Choose File (.html / .csv / .txt)
              <input
                type="file"
                accept=".html,.htm,.csv,.txt"
                className="hidden"
                disabled={busy}
                onChange={(e) => void handleFileUpload(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          {/* Paste textarea */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-ws-ink-strong">
              Or paste URLs, Chrome HTML, or CSV directly
            </label>
            <textarea
              rows={6}
              disabled={busy}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`https://streeteasy.com/\nhttps://a836-acris.nyc.gov/CP/\nhttps://zola.planning.nyc.gov/about\n...paste as many URLs as you want`}
              className="w-full rounded-ws-md border border-ws-border-input bg-ws-surface p-3 font-mono text-xs text-ws-ink placeholder:text-ws-ink-muted focus:outline-none focus:ring-2 focus:ring-ws-ring"
            />
          </div>

          {/* Destination options */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Destination</label>
              <select
                disabled={busy || !isManager}
                value={scope}
                onChange={(e) => setScope(e.target.value as BookmarkScope)}
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-medium text-ws-ink"
              >
                <option value="personal">My Bookmarks (Private)</option>
                {isManager && <option value="brokerage">Brokerage Library (All team)</option>}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">Collection</label>
              <select
                disabled={busy}
                value={collectionMode}
                onChange={(e) => setCollectionMode(e.target.value)}
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-medium text-ws-ink"
              >
                <option value="auto">Auto-categorize by domain / folder</option>
                {BOOKMARK_COLLECTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ws-ink-secondary">
                Add tags to all (optional)
              </label>
              <input
                type="text"
                disabled={busy}
                value={extraTags}
                onChange={(e) => setExtraTags(e.target.value)}
                placeholder="e.g. syndication, nyc, free"
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink"
              />
            </div>
          </div>

          {/* Smart deep-link filter */}
          {deepLinkCount > 0 && (
            <label className="flex items-center gap-2 rounded-ws-sm border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={skipDeepLinks}
                disabled={busy}
                onChange={(e) => setSkipDeepLinks(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>
                Skip <strong>{deepLinkCount}</strong> single-listing / individual post deep links (keep reusable root portals &amp; guides only)
              </span>
            </label>
          )}

          {/* Live Preview */}
          {parsedAll.length > 0 && (
            <div className="rounded-ws-md border border-ws-border bg-ws-subtle/50 overflow-hidden">
              <div className="flex items-center justify-between border-b border-ws-border px-3.5 py-2 text-xs">
                <span className="font-bold text-ws-ink-strong flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-ws-primary" />
                  Preview: {readyItems.length.toLocaleString()} unique{' '}
                  {readyItems.length === 1 ? 'bookmark' : 'bookmarks'} ready
                </span>
                <span className="text-ws-ink-muted">Showing first {Math.min(readyItems.length, 30)}</span>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-ws-border-subtle">
                {readyItems.slice(0, 30).map((item) => (
                  <div key={item.canonicalUrl} className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ws-ink-strong truncate">{item.title}</p>
                      <p className="text-[11px] text-ws-ink-muted truncate">{item.url}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {item.isDeepLink && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Deep link
                        </span>
                      )}
                      <span className="rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-semibold text-ws-ink-secondary">
                        {getCollectionLabel(collectionMode === 'auto' ? item.collection : collectionMode)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-ws-sm bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          {busy && progress.total > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-ws-ink-muted">
                <span>Importing batches…</span>
                <span className="tabular-nums">
                  {progress.done.toLocaleString()} / {progress.total.toLocaleString()}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-ws-muted">
                <div
                  className="h-full bg-ws-primary transition-all"
                  style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-ws-border bg-ws-subtle px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || readyItems.length === 0}
            onClick={() => void runImport()}
            className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-bold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {busy ? 'Importing…' : `Import ${readyItems.length.toLocaleString()} Bookmarks`}
          </button>
        </div>
      </div>
    </div>
  )
}
