import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Archive, ArrowUpRight, Pencil, RotateCcw, Send, Tags, Trash2, X } from 'lucide-react'
import { Modal } from './Modal'
import {
  books,
  channels,
  endpoint,
  message,
  strings,
  type Actor,
  type Agent,
  type Book,
  type Card,
  type Transport,
} from './model'
import { downloadContacts, runBulk, titles, type BulkAction, type Selection } from './bulk'
export type { Selection } from './bulk'

type FieldMode = 'keep' | 'set' | 'clear'

type BulkEditDraft = {
  sourceMode: FieldMode
  sourceValue: string
  orgMode: FieldMode
  orgValue: string
  householdMode: FieldMode
  householdValue: string
  followMode: FieldMode
  followDay: string
  followAction: string
  addBlocked: string[]
  removeBlocked: string[]
  targetBook: '' | 'business' | 'prospect'
}

const emptyEditDraft = (): BulkEditDraft => ({
  sourceMode: 'keep',
  sourceValue: '',
  orgMode: 'keep',
  orgValue: '',
  householdMode: 'keep',
  householdValue: '',
  followMode: 'keep',
  followDay: '',
  followAction: '',
  addBlocked: [],
  removeBlocked: [],
  targetBook: '',
})

type Props = {
  api: Transport
  book: Book
  actor: Actor
  view: string
  cards: Card[]
  agents: Agent[]
  loading: boolean
  checked: string[]
  select: (ids: string[]) => void
  matches: Selection | null
  setMatches: (value: Selection | null) => void
  selectable: boolean
  canPrint: boolean
  canDelete: boolean
  oversight: boolean
  more: boolean
  total?: number
  pageIndex?: number
  query: Record<string, string>
  done: (notice: string, listId?: string) => void
  onStartOutreach?: (payload: { book: Book; selectionToken?: string; cardIds?: string[]; count: number }) => void
}
const hints: Record<BulkAction, string> = {
  edit: 'Only fields set to "Set value" or "Clear" will change. All other details stay untouched, and CRM-linked contacts stay in sync.',
  add: 'New labels will be combined with the current labels. Existing CRM links stay in sync.',
  remove: 'Only the labels you enter will be removed. Other labels stay in place.',
  promote:
    'Start a Brokerage CRM relationship for each unlinked contact. Contacts already in CRM are skipped automatically.',
  archive:
    'These contacts will move out of the active list here and in CRM. You can restore them from Archived.',
  restore: 'Return these contacts to the active list, including any linked CRM records.',
  trash:
    'Remove these contacts from active and archived views, including linked CRM records. History stays intact. Recover them from Trash.',
  recover:
    'Restore each contact to its previous active or archived state, including its CRM record. Recovering a duplicate does not undo edits to the primary contact.',
  purge:
    'This permanently erases eligible address book cards and their history. Only an audit receipt remains. CRM records, merged contacts and restricted contacts are protected. This cannot be undone.',
  merge:
    'Keep one contact and fill its blank fields from the other. Labels and communication restrictions are combined. The duplicate moves to Trash with its original details, history and CRM links intact. Existing deals stay with their original record.',
  assign:
    'The chosen agent will take over these contacts. Prime America retains ownership and history.',
  list: 'Save a postal list in this address book. Contacts without a usable address or with a mail restriction are skipped. Nothing will be sent.',
  print:
    'Review one label per address before printing. Restricted and missing addresses are skipped.',
  export:
    'Download a CSV of names, organizations, permitted contact details, labels and restrictions. This export is logged. Keep the file within Prime America.',
}
const completed: Record<BulkAction, string> = {
  edit: 'Updated',
  add: 'Labels added',
  remove: 'Labels removed',
  promote: 'Started CRM',
  archive: 'Archived',
  restore: 'Restored',
  assign: 'Reassigned',
  trash: 'Moved to Trash',
  recover: 'Recovered from Trash',
  purge: 'Permanently deleted',
  merge: 'Duplicate merged',
  list: 'Mailing list created',
  print: 'Labels prepared',
  export: 'CSV prepared',
}
const quantity = (n: number) => n.toLocaleString() + (n === 1 ? ' contact' : ' contacts')

export function BulkActions({
  api,
  book,
  actor,
  view,
  cards,
  agents,
  loading,
  checked,
  select,
  matches,
  setMatches,
  selectable,
  canPrint,
  canDelete,
  oversight,
  more,
  total,
  pageIndex = 0,
  query,
  done,
  onStartOutreach,
}: Props) {
  const [action, show] = useState<BulkAction | null>(null)
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [progress, update] = useState(0)
  const [printed, setPrinted] = useState<{ name: string; address: string }[] | null>(null)
  const [confirm, setConfirm] = useState('')
  const [editDraft, setEditDraft] = useState<BulkEditDraft>(emptyEditDraft)
  const stop = useRef(false),
    mounted = useRef(false),
    page = useRef<HTMLInputElement>(null)
  const selected = cards.filter((c) => checked.includes(c.id))
  const count = matches?.count ?? selected.length
  const whole = !!cards.length && (!!matches || selected.length === cards.length)
  const archived = view === 'archived',
    trash = view === 'trash'
  const canMerge = !matches && count === 2 && canDelete && !archived && !trash
  const destructive = action === 'purge' || action === 'trash'
  const verify =
    action === 'purge' ? 'DELETE' : action === 'trash' && count > 40 ? String(count) : ''
  const manager = ['admin', 'broker'].includes(actor.role)
  const canUnrestrict = manager || book === 'private'
  const canPurge =
    trash &&
    canDelete &&
    manager &&
    !matches &&
    selected.every(
      (c) => !c.crm_id && !c.merged_into && !c.merge_history && !strings(c.blocked).length,
    )
  const extra: BulkAction[] = []
  if (!trash && actor.write) {
    extra.push('remove')
    if (!archived && book !== 'private') extra.push('promote')
    if (oversight) extra.push('assign')
    if (!archived) extra.push('list')
    if (canMerge) extra.push('merge')
  }
  if (!trash && !archived && canPrint) extra.push('print', 'export')
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stop.current = true
    }
  }, [])
  useEffect(() => {
    if (page.current) page.current.indeterminate = !!count && !whole
  }, [count, whole, loading, selectable])
  function clear() {
    setMatches(null)
    select([])
    fail('')
  }
  function open(value: BulkAction | null) {
    update(0)
    fail('')
    setConfirm('')
    setPrinted(null)
    setEditDraft(emptyEditDraft())
    show(value)
  }
  async function allResults() {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      const result = await api<Selection>(endpoint(book, '/selection', query), {})
      if (!mounted.current) return
      if (!result.count) throw Error('No matches remain. Refresh the list.')
      setMatches(result)
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  const hasBulkEditChange =
    editDraft.sourceMode !== 'keep' ||
    editDraft.orgMode !== 'keep' ||
    editDraft.householdMode !== 'keep' ||
    editDraft.followMode !== 'keep' ||
    editDraft.addBlocked.length > 0 ||
    editDraft.removeBlocked.length > 0 ||
    (!!editDraft.targetBook && editDraft.targetBook !== book)

  function toggleChannel(field: 'addBlocked' | 'removeBlocked', ch: string) {
    setEditDraft((prev) => {
      const other = field === 'addBlocked' ? 'removeBlocked' : 'addBlocked'
      const exists = prev[field].includes(ch)
      return {
        ...prev,
        [field]: exists ? prev[field].filter((k) => k !== ch) : [...prev[field], ch],
        [other]: prev[other].filter((k) => k !== ch),
      }
    })
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!action || busy || !count || (verify && confirm !== verify)) return
    const form = Object.fromEntries(new FormData(e.currentTarget))
    let payload: Record<string, unknown>
    if (action === 'edit') {
      if (!hasBulkEditChange) return
      payload = {
        ...(editDraft.sourceMode !== 'keep'
          ? { source: { mode: editDraft.sourceMode, value: editDraft.sourceValue } }
          : {}),
        ...(editDraft.orgMode !== 'keep'
          ? { organization: { mode: editDraft.orgMode, value: editDraft.orgValue } }
          : {}),
        ...(editDraft.householdMode !== 'keep'
          ? { household: { mode: editDraft.householdMode, value: editDraft.householdValue } }
          : {}),
        ...(editDraft.followMode !== 'keep'
          ? {
              followUp: {
                mode: editDraft.followMode,
                day: editDraft.followDay,
                action: editDraft.followAction,
              },
            }
          : {}),
        ...(editDraft.addBlocked.length ? { addBlocked: editDraft.addBlocked } : {}),
        ...(editDraft.removeBlocked.length ? { removeBlocked: editDraft.removeBlocked } : {}),
        ...(editDraft.targetBook && editDraft.targetBook !== book
          ? { targetBook: editDraft.targetBook }
          : {}),
      }
    } else {
      payload = {
        ...form,
        labels: String(form.labels || '')
          .split(/\r?\n/)
          .map((v) => v.trim())
          .filter(Boolean),
      }
    }
    const body = {
      ...payload,
      ...(matches
        ? { token: matches.token }
        : { records: selected.map(({ id, revision }) => ({ id, revision })) }),
    }
    setBusy(true)
    fail('')
    stop.current = false
    let processed = 0
    try {
      const result = await runBulk(
        api,
        book,
        action,
        count,
        body,
        (n) => {
          processed = n
          update(n)
        },
        () => stop.current,
      )
      if (action === 'print') {
        setPrinted(result.labels)
        return
      }
      if (action === 'export') downloadContacts(result.parts)
      const status =
        action === 'list'
          ? 'Postal list saved. ' +
            quantity(result.eligible) +
            ' included, ' +
            (count - result.eligible) +
            ' skipped.'
          : action === 'promote'
            ? 'Started CRM · ' +
              quantity(result.promoted) +
              ' promoted' +
              (result.skipped ? ', ' + result.skipped.toLocaleString() + ' already in CRM skipped.' : '.')
            : action === 'merge'
              ? 'Merged into the primary contact. The other record is in Trash.'
              : completed[action] + ' · ' + quantity(count) + '.'
      open(null)
      done(status, result.listId)
    } catch (err) {
      if (processed) {
        open(null)
        done(
          message(err) +
            ' ' +
            processed +
            ' of ' +
            count +
            ' confirmed. Refresh and review before retrying.',
        )
      } else fail(message(err))
    } finally {
      setBusy(false)
    }
  }

  const rangeStart = pageIndex * 40 + 1
  const rangeEnd = pageIndex * 40 + cards.length
  const totalSummary =
    total !== undefined
      ? total === 0
        ? '0 contacts'
        : total > cards.length
          ? `Showing ${rangeStart.toLocaleString()}–${rangeEnd.toLocaleString()} of ${quantity(total)}`
          : quantity(total)
      : quantity(cards.length) + ' on this page'

  return (
    <>
      <div className={'ab-cap ab-bulk' + (count ? ' ab-bulk-active' : '')}>
        <div className="ab-line">
          <label className="ab-check">
            {selectable && (
              <input
                ref={page}
                type="checkbox"
                aria-label="Select this page"
                checked={whole}
                disabled={busy || loading || !cards.length}
                onChange={() => (whole ? clear() : select(cards.map((c) => c.id)))}
              />
            )}
            <b aria-live="polite">
              {loading
                ? 'Searching…'
                : count
                  ? count.toLocaleString() + ' selected' + (matches ? ' across all pages' : '')
                  : totalSummary}
            </b>
          </label>
          {count > 0 && (
            <div className="ab-row">
              {more && !matches && (
                <button className="ab-link" disabled={loading || busy} onClick={allResults}>
                  {total !== undefined && total > cards.length
                    ? `Select all ${total.toLocaleString()} matches`
                    : 'Select all matches'}{' '}
                  <ArrowUpRight size={13} />
                </button>
              )}
              <button
                aria-label="Clear selection"
                title="Clear selection"
                disabled={busy}
                onClick={clear}
              >
                <X size={15} />
                Clear
              </button>
            </div>
          )}
        </div>
        {count > 0 && !loading && (
          <div className="ab-row ab-commands" role="group" aria-label="Bulk actions">
            {!trash && actor.write && (
              <>
                {!archived && onStartOutreach && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      onStartOutreach({
                        book,
                        selectionToken: matches?.token,
                        cardIds: matches ? undefined : selected.map((c) => c.id),
                        count,
                      })
                    }
                  >
                    <Send size={14} />
                    Start Outreach
                  </button>
                )}
                <button disabled={busy} onClick={() => open('edit')}>
                  <Pencil size={14} />
                  Edit
                </button>
                <button disabled={busy} onClick={() => open('add')}>
                  <Tags size={14} />
                  Add labels
                </button>
                <button disabled={busy} onClick={() => open(archived ? 'restore' : 'archive')}>
                  {archived ? <RotateCcw size={14} /> : <Archive size={14} />}
                  {archived ? 'Restore' : 'Archive'}
                </button>
              </>
            )}
            {trash && canDelete && (
              <button disabled={busy} onClick={() => open('recover')}>
                <RotateCcw size={14} />
                Recover
              </button>
            )}
            {extra.length > 0 && (
              <select
                aria-label="More bulk actions"
                disabled={busy}
                value=""
                onChange={(e) => open(e.target.value as BulkAction)}
              >
                <option value="" disabled>
                  More actions
                </option>
                {extra.map((a) => (
                  <option key={a} value={a}>
                    {titles[a]}
                  </option>
                ))}
              </select>
            )}
            {canDelete && (!trash || canPurge) && (
              <button
                className="ab-destructive"
                disabled={busy}
                onClick={() => open(trash ? 'purge' : 'trash')}
              >
                <Trash2 size={14} />
                {trash ? 'Delete permanently' : 'Delete'}
              </button>
            )}
            {trash && manager && !canPurge && (
              <small>
                Select individual, unlinked and unrestricted cards to delete permanently.
              </small>
            )}
          </div>
        )}
        {busy && !action && <p role="status">Collecting matches…</p>}
        {error && !action && <p role="alert">{error}</p>}
      </div>
      {action && (
        <Modal title={titles[action]} busy={busy} close={() => open(null)}>
          {printed ? (
            <div className="ab-stack">
              <p>
                {printed.length} labels · {count - printed.length} duplicate, restricted or missing
                addresses skipped.
              </p>
              <div className="ab-labels">
                {printed.map((l) => (
                  <div key={l.address}>
                    <b>{l.name}</b>
                    <br />
                    {l.address}
                  </div>
                ))}
              </div>
              <button
                className="ab-primary"
                disabled={!printed.length}
                onClick={() => window.print()}
              >
                Print labels
              </button>
            </div>
          ) : (
            <form className="ab-stack" onSubmit={submit}>
              <div className="ab-batch-summary">
                <b>
                  {quantity(count)} · {books[book]}
                </b>
                <small>
                  {matches
                    ? 'All pages for the selected filters'
                    : selected
                        .slice(0, 4)
                        .map((c) => c.name)
                        .join(', ') + (count > 4 ? ' and ' + (count - 4) + ' more' : '')}
                </small>
              </div>
              <p>{hints[action]}</p>

              {action === 'edit' && (
                <div className="ab-bulk-edit-fields">
                  <div className="ab-field-op">
                    <div className="ab-line">
                      <span>Source</span>
                      <select
                        aria-label="Source update mode"
                        value={editDraft.sourceMode}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            sourceMode: e.target.value as FieldMode,
                          }))
                        }
                      >
                        <option value="keep">No change</option>
                        <option value="set">Set value</option>
                        <option value="clear">Clear</option>
                      </select>
                    </div>
                    {editDraft.sourceMode === 'set' && (
                      <input
                        type="text"
                        required
                        maxLength={200}
                        placeholder="e.g. 2026 Farming List, Open House"
                        value={editDraft.sourceValue}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, sourceValue: e.target.value }))
                        }
                      />
                    )}
                  </div>

                  <div className="ab-field-op">
                    <div className="ab-line">
                      <span>Organization</span>
                      <select
                        aria-label="Organization update mode"
                        value={editDraft.orgMode}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            orgMode: e.target.value as FieldMode,
                          }))
                        }
                      >
                        <option value="keep">No change</option>
                        <option value="set">Set value</option>
                        <option value="clear">Clear</option>
                      </select>
                    </div>
                    {editDraft.orgMode === 'set' && (
                      <input
                        type="text"
                        required
                        maxLength={250}
                        placeholder="Company or brokerage name"
                        value={editDraft.orgValue}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, orgValue: e.target.value }))
                        }
                      />
                    )}
                  </div>

                  <div className="ab-field-op">
                    <div className="ab-line">
                      <span>Household</span>
                      <select
                        aria-label="Household update mode"
                        value={editDraft.householdMode}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            householdMode: e.target.value as FieldMode,
                          }))
                        }
                      >
                        <option value="keep">No change</option>
                        <option value="set">Set value</option>
                        <option value="clear">Clear</option>
                      </select>
                    </div>
                    {editDraft.householdMode === 'set' && (
                      <input
                        type="text"
                        required
                        maxLength={250}
                        placeholder="Household name"
                        value={editDraft.householdValue}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, householdValue: e.target.value }))
                        }
                      />
                    )}
                  </div>

                  <div className="ab-field-op">
                    <div className="ab-line">
                      <span>Next follow-up</span>
                      <select
                        aria-label="Follow-up update mode"
                        value={editDraft.followMode}
                        disabled={busy}
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            followMode: e.target.value as FieldMode,
                          }))
                        }
                      >
                        <option value="keep">No change</option>
                        <option value="set">Schedule follow-up</option>
                        <option value="clear">Clear follow-up</option>
                      </select>
                    </div>
                    {editDraft.followMode === 'set' && (
                      <div className="ab-pair">
                        <input
                          type="date"
                          required
                          aria-label="Follow-up due date"
                          value={editDraft.followDay}
                          disabled={busy}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, followDay: e.target.value }))
                          }
                        />
                        <input
                          type="text"
                          required
                          maxLength={250}
                          aria-label="Follow-up action"
                          placeholder="e.g. Quarterly check-in call"
                          value={editDraft.followAction}
                          disabled={busy}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, followAction: e.target.value }))
                          }
                        />
                      </div>
                    )}
                  </div>

                  {book !== 'private' && (
                    <div className="ab-field-op">
                      <div className="ab-line">
                        <span>Move address book</span>
                        <select
                          aria-label="Target address book"
                          value={editDraft.targetBook}
                          disabled={busy}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              targetBook: e.target.value as '' | 'business' | 'prospect',
                            }))
                          }
                        >
                          <option value="">Keep in {books[book]}</option>
                          {book === 'prospect' && <option value="business">Move to Brokerage</option>}
                          {book === 'business' && (
                            <option value="prospect">Move to Prospecting (unlinked only)</option>
                          )}
                        </select>
                      </div>
                    </div>
                  )}

                  <fieldset>
                    <legend>Add do-not-contact restrictions</legend>
                    <div className="ab-row">
                      {Object.entries(channels).map(([k, label]) => (
                        <label key={k} className="ab-check">
                          <input
                            type="checkbox"
                            checked={editDraft.addBlocked.includes(k)}
                            disabled={busy}
                            onChange={() => toggleChannel('addBlocked', k)}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  {canUnrestrict && (
                    <fieldset>
                      <legend>Remove do-not-contact restrictions</legend>
                      <div className="ab-row">
                        {Object.entries(channels).map(([k, label]) => (
                          <label key={k} className="ab-check">
                            <input
                              type="checkbox"
                              checked={editDraft.removeBlocked.includes(k)}
                              disabled={busy}
                              onChange={() => toggleChannel('removeBlocked', k)}
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                </div>
              )}

              {action === 'promote' && (
                <>
                  <label>
                    Role
                    <select required name="kind" defaultValue="" disabled={busy}>
                      <option value="" disabled>
                        Choose a role
                      </option>
                      {['seller', 'buyer', 'both', 'referral', 'vendor', 'other'].map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Relationship stage
                    <select required name="stage" defaultValue="" disabled={busy}>
                      <option value="" disabled>
                        Choose a stage
                      </option>
                      <option value="lead">Lead</option>
                      <option value="active_client">Active client</option>
                      <option value="past_client">Past client</option>
                    </select>
                  </label>
                </>
              )}

              {(action === 'add' || action === 'remove') && (
                <label>
                  Labels, one per line
                  <textarea
                    name="labels"
                    required
                    rows={3}
                    placeholder="Enter a label"
                    disabled={busy}
                  />
                </label>
              )}
              {action === 'assign' && (
                <label>
                  Assigned agent
                  <select name="agent" required defaultValue="" disabled={busy}>
                    <option value="" disabled>
                      Choose an active agent
                    </option>
                    {agents
                      .filter((a) => a.is_active)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {action === 'list' && (
                <label>
                  Mailing list name
                  <input name="name" required maxLength={100} disabled={busy} />
                </label>
              )}
              {action === 'merge' && (
                <fieldset className="ab-merge">
                  <legend>Choose the primary contact</legend>
                  {selected.map((c) => (
                    <label key={c.id} className="ab-check">
                      <input
                        type="radio"
                        name="keep"
                        value={c.id}
                        required
                        disabled={busy || (!c.crm_id && selected.some((r) => !!r.crm_id))}
                      />
                      <span>
                        <b>{c.name}</b>
                        {c.crm_id ? ' · CRM' : ''}
                        <small>
                          {[c.phone, c.email, c.address, c.organization]
                            .filter(Boolean)
                            .join(' · ') || 'Name only'}
                        </small>
                        <small>{[c.agent, ...strings(c.tags)].filter(Boolean).join(' · ')}</small>
                      </span>
                    </label>
                  ))}
                  {selected[0]?.assigned_to !== selected[1]?.assigned_to && (
                    <p role="alert">Reassign these contacts to the same agent before merging.</p>
                  )}
                </fieldset>
              )}
              {verify && (
                <label>
                  Type {verify} to confirm
                  <input
                    autoComplete="off"
                    name="confirm"
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    disabled={busy}
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              {busy && (
                <div role="status">
                  <progress max={count} value={progress} />
                  <small>
                    {progress} of {count} confirmed
                  </small>
                </div>
              )}
              <div className="ab-row">
                <button
                  type="button"
                  disabled={busy && count <= 40}
                  onClick={() => (busy ? (stop.current = true) : open(null))}
                >
                  {busy ? 'Stop after this batch' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className={destructive ? 'ab-danger' : 'ab-primary'}
                  disabled={
                    busy ||
                    (action === 'edit' && !hasBulkEditChange) ||
                    (!!verify && confirm !== verify) ||
                    (action === 'merge' && selected[0]?.assigned_to !== selected[1]?.assigned_to)
                  }
                >
                  {busy ? 'Working…' : titles[action]}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  )
}
