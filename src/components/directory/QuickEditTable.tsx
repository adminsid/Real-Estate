import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, RotateCcw, Table2, X } from 'lucide-react'
import { endpoint, message, strings, type Book, type Card, type Transport } from './model'

type RowDraft = {
  name: string
  phone: string
  email: string
  organization: string
  source: string
  tagsText: string
  follow_up: string
  next_action: string
}

function toDraft(c: Card): RowDraft {
  return {
    name: c.name || '',
    phone: c.phone || '',
    email: c.email || '',
    organization: c.organization || '',
    source: c.source || '',
    tagsText: strings(c.tags).join(', '),
    follow_up: c.follow_up || '',
    next_action: c.next_action || '',
  }
}

function sameDraft(a: RowDraft, b: RowDraft): boolean {
  return (
    a.name === b.name &&
    a.phone === b.phone &&
    a.email === b.email &&
    a.organization === b.organization &&
    a.source === b.source &&
    a.tagsText === b.tagsText &&
    a.follow_up === b.follow_up &&
    a.next_action === b.next_action
  )
}

interface QuickEditTableProps {
  api: Transport
  book: Book
  cards: Card[]
  loading: boolean
  total?: number
  pageIndex: number
  totalPages: number
  more: boolean
  onPrevPage: () => void
  onNextPage: () => void
  onClose: () => void
  onSaved: (notice: string) => void
}

export function QuickEditTable({
  api,
  book,
  cards,
  loading,
  total,
  pageIndex,
  totalPages,
  more,
  onPrevPage,
  onNextPage,
  onClose,
  onSaved,
}: QuickEditTableProps) {
  const originals = useMemo(() => {
    const map = new Map<string, RowDraft>()
    for (const c of cards) map.set(c.id, toDraft(c))
    return map
  }, [cards])

  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setDrafts({})
    setError('')
  }, [cards])

  const dirtyCards = useMemo(
    () =>
      cards.filter((c) => {
        const draft = drafts[c.id]
        const orig = originals.get(c.id)
        return Boolean(draft && orig && !sameDraft(draft, orig))
      }),
    [cards, drafts, originals],
  )

  function updateCell(card: Card, field: keyof RowDraft, value: string) {
    setDrafts((prev) => {
      const current = prev[card.id] || originals.get(card.id) || toDraft(card)
      return {
        ...prev,
        [card.id]: { ...current, [field]: value },
      }
    })
  }

  function resetRow(cardId: string) {
    setDrafts((prev) => {
      const next = { ...prev }
      delete next[cardId]
      return next
    })
  }

  function confirmDiscard(): boolean {
    if (!dirtyCards.length) return true
    return window.confirm(
      `Discard ${dirtyCards.length} unsaved ${dirtyCards.length === 1 ? 'row' : 'rows'}?`,
    )
  }

  async function saveAll() {
    if (!dirtyCards.length || saving) return
    setSaving(true)
    setError('')
    try {
      const edits = dirtyCards.map((c) => {
        const d = drafts[c.id]!
        return {
          id: c.id,
          revision: c.revision,
          name: c.crm_id ? c.name : d.name,
          phone: d.phone,
          email: d.email,
          organization: d.organization,
          source: d.source,
          tags: d.tagsText
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          follow_up: d.follow_up,
          next_action: d.next_action,
        }
      })
      const res = await api<{ processed: number }>(endpoint(book, '/batch/inline'), { edits })
      setDrafts({})
      const n = res.processed
      onSaved(`Quick edit saved · ${n.toLocaleString()} ${n === 1 ? 'contact' : 'contacts'} updated.`)
    } catch (e) {
      setError(message(e))
    } finally {
      setSaving(false)
    }
  }

  const rangeStart = pageIndex * 40 + 1
  const rangeEnd = pageIndex * 40 + cards.length

  return (
    <section className="ab-qe-shell" aria-label="Quick edit table">
      <div className="ab-cap ab-qe-bar">
        <div className="ab-row">
          <Table2 size={16} />
          <b>
            {loading
              ? 'Loading…'
              : total !== undefined
                ? total === 0
                  ? '0 contacts'
                  : total > cards.length
                    ? `Quick edit · Showing ${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()} of ${total.toLocaleString()}`
                    : `Quick edit · ${total.toLocaleString()} ${total === 1 ? 'contact' : 'contacts'}`
                : `Quick edit · ${cards.length} on this page`}
          </b>
          {dirtyCards.length > 0 && (
            <span className="ab-qe-badge">
              {dirtyCards.length} unsaved {dirtyCards.length === 1 ? 'row' : 'rows'}
            </span>
          )}
        </div>

        <div className="ab-row">
          {dirtyCards.length > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setDrafts({})
                setError('')
              }}
            >
              <RotateCcw size={14} /> Discard
            </button>
          )}
          <button
            type="button"
            className="ab-primary"
            disabled={!dirtyCards.length || saving}
            onClick={() => void saveAll()}
          >
            <Check size={14} />
            {saving
              ? 'Saving…'
              : dirtyCards.length
                ? `Save ${dirtyCards.length} ${dirtyCards.length === 1 ? 'change' : 'changes'}`
                : 'No changes'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (confirmDiscard()) onClose()
            }}
          >
            <X size={14} /> Exit Quick Edit
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px 0' }}>
          <p role="alert">{error}</p>
        </div>
      )}

      <div className="ab-qe-scroll">
        <table className="ab-qe-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>Email</th>
              <th>Organization</th>
              <th>Source</th>
              <th>Labels (comma-separated)</th>
              <th>Follow-up</th>
              <th>Next action</th>
              <th aria-label="Row actions" />
            </tr>
          </thead>
          <tbody>
            {cards.map((c) => {
              const orig = originals.get(c.id) || toDraft(c)
              const val = drafts[c.id] || orig
              const dirty = !sameDraft(val, orig)
              return (
                <tr key={c.id} className={dirty ? 'ab-qe-dirty' : ''}>
                  <td>
                    <div className="ab-qe-name-cell">
                      <input
                        aria-label={`Name for ${c.name}`}
                        type="text"
                        value={val.name}
                        readOnly={!!c.crm_id}
                        disabled={saving}
                        title={c.crm_id ? 'Rename CRM-linked contacts in CRM' : undefined}
                        onChange={(e) => updateCell(c, 'name', e.target.value)}
                      />
                      {c.crm_id && <span className="ab-qe-crm-pill">CRM</span>}
                    </div>
                  </td>
                  <td>
                    <input
                      aria-label={`Phone for ${c.name}`}
                      type="tel"
                      value={val.phone}
                      disabled={saving}
                      placeholder="—"
                      onChange={(e) => updateCell(c, 'phone', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Email for ${c.name}`}
                      type="email"
                      value={val.email}
                      disabled={saving}
                      placeholder="—"
                      onChange={(e) => updateCell(c, 'email', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Organization for ${c.name}`}
                      type="text"
                      value={val.organization}
                      disabled={saving}
                      placeholder="—"
                      onChange={(e) => updateCell(c, 'organization', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Source for ${c.name}`}
                      type="text"
                      value={val.source}
                      disabled={saving}
                      placeholder="No source"
                      onChange={(e) => updateCell(c, 'source', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Labels for ${c.name}`}
                      type="text"
                      value={val.tagsText}
                      disabled={saving}
                      placeholder="e.g. Seller, Queens"
                      onChange={(e) => updateCell(c, 'tagsText', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Follow-up date for ${c.name}`}
                      type="date"
                      value={val.follow_up}
                      disabled={saving}
                      onChange={(e) => updateCell(c, 'follow_up', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Next action for ${c.name}`}
                      type="text"
                      value={val.next_action}
                      disabled={saving}
                      placeholder="—"
                      onChange={(e) => updateCell(c, 'next_action', e.target.value)}
                    />
                  </td>
                  <td className="ab-qe-undo-cell">
                    {dirty && (
                      <button
                        type="button"
                        title="Revert row"
                        aria-label={`Revert ${c.name}`}
                        disabled={saving}
                        onClick={() => resetRow(c.id)}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
            {!cards.length && !loading && (
              <tr>
                <td colSpan={9} className="ab-qe-empty">
                  No contacts in this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <footer className="ab-line">
        <button
          type="button"
          disabled={!pageIndex || loading || saving}
          onClick={() => {
            if (confirmDiscard()) onPrevPage()
          }}
        >
          <ArrowLeft size={14} /> Back
        </button>
        <span>
          Page {pageIndex + 1}
          {totalPages > 0 ? ` of ${totalPages.toLocaleString()}` : ''}
        </span>
        <button
          type="button"
          disabled={!more || !cards.length || loading || saving}
          onClick={() => {
            if (confirmDiscard()) onNextPage()
          }}
        >
          Next <ArrowRight size={14} />
        </button>
      </footer>
    </section>
  )
}
