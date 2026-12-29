import { useState, type FormEvent } from 'react'
import { Eye, Columns2, FileEdit, Loader2, Save, Shield, X } from 'lucide-react'
import clsx from 'clsx'
import {
  KB_CONTROLLED_TAGS,
  KB_SPACES,
  slugifySegment,
  type KbAccessTier,
  type KbDocStatus,
  type KbDocumentDetail,
} from '@/domain/kb'
import { KbMarkdownRenderer } from './KbMarkdownRenderer'

interface KbEditorModalProps {
  mode: 'create' | 'edit'
  initialDoc?: KbDocumentDetail | null
  maxTier: KbAccessTier
  defaultOwner: string
  onClose: () => void
  onSaved: (slug: string) => void
}

const ROLE_OPTIONS: Array<{ id: string; label: string; minTier: KbAccessTier }> = [
  { id: 'admin', label: 'Admin / Executive', minTier: 1 },
  { id: 'broker', label: 'Broker of Record', minTier: 1 },
  { id: 'salesperson', label: 'Licensed Salesperson', minTier: 2 },
  { id: 'assistant', label: 'Assistant / TC', minTier: 2 },
]

export function KbEditorModal({
  mode,
  initialDoc,
  maxTier,
  defaultOwner,
  onClose,
  onSaved,
}: KbEditorModalProps) {
  const [title, setTitle] = useState(initialDoc?.title || '')
  const [space, setSpace] = useState(initialDoc?.space || 'operations')
  const [customSlug, setCustomSlug] = useState(initialDoc?.slug || '')
  const [ownerName, setOwnerName] = useState(initialDoc?.ownerName || defaultOwner)
  const [accessTier, setAccessTier] = useState<KbAccessTier>(
    initialDoc ? initialDoc.accessTier : maxTier >= 3 ? 3 : maxTier,
  )
  const [status, setStatus] = useState<KbDocStatus>(
    initialDoc?.status === 'live' ? 'live' : 'draft',
  )
  const [reviewBy, setReviewBy] = useState(
    initialDoc?.reviewBy ||
      new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10),
  )
  const [audienceRoles, setAudienceRoles] = useState<string[]>(
    initialDoc?.audienceRoles?.length
      ? initialDoc.audienceRoles
      : accessTier >= 3
        ? ['admin', 'broker']
        : ['admin', 'broker', 'salesperson', 'assistant'],
  )
  const [tagsText, setTagsText] = useState((initialDoc?.tags || []).join(', '))
  const [isPinned, setIsPinned] = useState(Boolean(initialDoc?.isPinned))
  const [contentMd, setContentMd] = useState(initialDoc?.contentMd || '# Title\n\nWrite clear, plain-language guidance here.\n')
  const [summaryMd, setSummaryMd] = useState(initialDoc?.summaryMd || '')
  const [changeNote, setChangeNote] = useState('')
  const [editorTab, setEditorTab] = useState<'content' | 'summary'>('content')
  const [layoutMode, setLayoutMode] = useState<'split' | 'write' | 'preview'>('split')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const computedSlug =
    mode === 'edit'
      ? initialDoc?.slug || ''
      : customSlug.trim() || `${space}/${slugifySegment(title) || 'new-document'}`

  function handleTierChange(next: KbAccessTier) {
    setAccessTier(next)
    if (next >= 3) {
      setAudienceRoles(['admin', 'broker'])
    }
  }

  function toggleRole(roleId: string) {
    if (roleId === 'admin' || roleId === 'broker') return
    if (accessTier >= 3) return
    setAudienceRoles((prev) =>
      prev.includes(roleId) ? prev.filter((r) => r !== roleId) : [...prev, roleId],
    )
  }

  function addControlledTag(tag: string) {
    const current = tagsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
    if (!current.includes(tag)) {
      setTagsText([...current, tag].join(', '))
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!title.trim()) {
      setError('Document title is required.')
      return
    }
    setSaving(true)
    try {
      const tags = tagsText
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)

      const payload = {
        title: title.trim(),
        space,
        ...(mode === 'create' ? { slug: computedSlug } : {}),
        ownerName: ownerName.trim() || defaultOwner,
        accessTier,
        status,
        reviewBy: reviewBy || null,
        audienceRoles: accessTier >= 3 ? ['admin', 'broker'] : audienceRoles,
        tags,
        isPinned,
        contentMd,
        summaryMd: summaryMd.trim() || null,
        changeNote:
          changeNote.trim() || (mode === 'create' ? 'Created document' : 'Updated document'),
      }

      const endpoint =
        mode === 'create'
          ? '/api/kb/docs'
          : `/api/kb/docs/${initialDoc!.slug.split('/').map(encodeURIComponent).join('/')}`

      const res = await fetch(endpoint, {
        method: mode === 'create' ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save document')
      }
      onSaved(json.data?.slug || json.data?.document?.slug || computedSlug)
    } catch (err: any) {
      setError(err?.message || 'Unable to save document')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5 backdrop-blur-xs">
      <form
        onSubmit={handleSubmit}
        className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xl"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 border-b border-ws-border px-5 py-3.5">
          <div>
            <h3 className="text-base font-bold text-ws-ink-strong">
              {mode === 'create' ? 'New Knowledge Base Document' : `Editing: ${initialDoc?.title}`}
            </h3>
            <p className="text-xs font-mono text-ws-ink-muted">{computedSlug}.md</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center rounded-ws-sm border border-ws-border bg-ws-subtle p-0.5 text-xs">
              {(
                [
                  { id: 'write', label: 'Write', icon: FileEdit },
                  { id: 'split', label: 'Split', icon: Columns2 },
                  { id: 'preview', label: 'Preview', icon: Eye },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLayoutMode(m.id)}
                  className={clsx(
                    'inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors',
                    layoutMode === m.id
                      ? 'bg-ws-surface text-ws-ink-strong shadow-xs'
                      : 'text-ws-ink-muted hover:text-ws-ink',
                  )}
                >
                  <m.icon className="h-3.5 w-3.5" />
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink"
              aria-label="Close editor"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Metadata bar */}
        <div className="border-b border-ws-border bg-ws-subtle/60 px-5 py-3 space-y-3 overflow-y-auto max-h-[34vh]">
          {error && (
            <div className="rounded-ws-sm border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="e.g. Open House Lead Follow-Up SOP"
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink focus:outline-none focus:ring-2 focus:ring-ws-ring"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                Space
              </label>
              <select
                value={space}
                onChange={(e) => setSpace(e.target.value)}
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-sm text-ws-ink"
              >
                {KB_SPACES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.id}/)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                Access Tier
              </label>
              <select
                value={accessTier}
                onChange={(e) => handleTierChange(Number(e.target.value) as KbAccessTier)}
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-sm font-medium text-ws-ink"
              >
                <option value={1}>Tier 1 — General Internal</option>
                {maxTier >= 2 && <option value={2}>Tier 2 — Agents, Assistants &amp; Staff</option>}
                {maxTier >= 3 && <option value={3}>Tier 3 — Broker &amp; Executive Only</option>}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                Named Owner
              </label>
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Gobinda Lama"
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as KbDocStatus)}
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-sm text-ws-ink"
              >
                <option value="draft">Draft (Stewards only)</option>
                <option value="live">Live (Published to Tier)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                Review By
              </label>
              <input
                type="date"
                value={reviewBy}
                onChange={(e) => setReviewBy(e.target.value)}
                className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-2.5 py-1.5 text-sm text-ws-ink"
              />
            </div>

            {mode === 'create' ? (
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                  Slug (optional)
                </label>
                <input
                  type="text"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder={`${space}/${slugifySegment(title) || 'my-doc'}`}
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 font-mono text-xs text-ws-ink"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ws-ink-muted">
                  Change Note (Revision Log)
                </label>
                <input
                  type="text"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="What changed and why?"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-sm text-ws-ink"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <Shield className="h-3.5 w-3.5 text-ws-ink-muted" />
              <span className="font-semibold text-ws-ink-subtle">Audience:</span>
              {ROLE_OPTIONS.map((r) => {
                const disabled = r.id === 'admin' || r.id === 'broker' || accessTier >= 3
                const checked = audienceRoles.includes(r.id)
                return (
                  <label
                    key={r.id}
                    className={clsx(
                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5',
                      checked
                        ? 'border-ws-primary/40 bg-ws-primary-soft text-ws-ink-strong'
                        : 'border-ws-border bg-ws-surface text-ws-ink-muted',
                      disabled ? 'opacity-70' : 'cursor-pointer',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleRole(r.id)}
                      className="h-3 w-3 accent-ws-primary"
                    />
                    {r.label}
                  </label>
                )
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 cursor-pointer text-ws-ink-subtle">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-3.5 w-3.5 accent-ws-primary"
              />
              Pin near top
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Tags (comma-separated, e.g. operations, sop, fair-housing)"
              className="flex-1 min-w-[220px] rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1 text-xs text-ws-ink"
            />
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) addControlledTag(e.target.value)
                e.target.value = ''
              }}
              className="rounded-ws-sm border border-ws-border-input bg-ws-surface px-2 py-1 text-xs text-ws-ink-subtle"
            >
              <option value="">+ Controlled Tag…</option>
              {KB_CONTROLLED_TAGS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Editor body switcher (Main Doc vs Structured Summary) */}
        <div className="flex items-center justify-between border-b border-ws-border px-5 py-2 text-xs bg-ws-surface">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditorTab('content')}
              className={clsx(
                'rounded-ws-sm px-3 py-1 font-semibold transition-colors',
                editorTab === 'content'
                  ? 'bg-ws-primary text-ws-primary-foreground'
                  : 'text-ws-ink-muted hover:bg-ws-hover',
              )}
            >
              Document Markdown
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('summary')}
              className={clsx(
                'rounded-ws-sm px-3 py-1 font-semibold transition-colors',
                editorTab === 'summary'
                  ? 'bg-ws-primary text-ws-primary-foreground'
                  : 'text-ws-ink-muted hover:bg-ws-hover',
              )}
            >
              Structured Summary (Optional)
            </button>
          </div>
          <span className="hidden md:inline text-[11px] text-ws-ink-muted">
            Supports GFM tables, checklists, code blocks, and internal <code>[[space/slug]]</code> wiki-links.
          </span>
        </div>

        {/* Split Editor + Live Preview */}
        <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-ws-border">
          {layoutMode !== 'preview' && (
            <div className={clsx('flex flex-col min-h-0', layoutMode === 'write' && 'md:col-span-2')}>
              <textarea
                value={editorTab === 'content' ? contentMd : summaryMd}
                onChange={(e) =>
                  editorTab === 'content' ? setContentMd(e.target.value) : setSummaryMd(e.target.value)
                }
                placeholder={
                  editorTab === 'content'
                    ? 'Write Markdown content here…'
                    : 'Optional concise executive summary (displayed on the Summary tab)…'
                }
                className="flex-1 w-full resize-none bg-ws-surface p-4 font-mono text-xs leading-relaxed text-ws-ink focus:outline-none"
              />
            </div>
          )}

          {layoutMode !== 'write' && (
            <div
              className={clsx(
                'overflow-y-auto bg-ws-canvas/40 p-5',
                layoutMode === 'preview' && 'md:col-span-2',
              )}
            >
              <KbMarkdownRenderer
                markdown={
                  editorTab === 'content'
                    ? contentMd
                    : summaryMd || '*No summary entered yet.*'
                }
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-ws-border bg-ws-subtle/70 px-5 py-3">
          <p className="text-xs text-ws-ink-muted">
            {accessTier === 3
              ? 'Tier 3: Strictly limited to Admin & Broker roles; all views are audit-logged.'
              : accessTier === 2
                ? 'Tier 2: Visible to internal agents, assistants, brokers, and admins when Live.'
                : 'Tier 1: General internal knowledge visible to all internal staff when Live.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-1.5 text-xs font-semibold text-ws-ink hover:bg-ws-hover"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-1.5 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {mode === 'create' ? 'Create Document' : 'Save Revision'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
