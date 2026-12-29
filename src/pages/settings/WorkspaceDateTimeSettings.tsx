import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import {
  isWorkspaceDateFormat,
  isWorkspaceTimeFormat,
  WORKSPACE_DATE_FORMATS,
  WORKSPACE_TIME_FORMATS,
  workspaceDateTime,
} from '@/utils/workspace-date-time'

export function WorkspaceDateTimeSettings() {
  const { user, branding, updateDateTimeFormats } = useAuth()
  const canEdit = user?.role === 'admin' || user?.role === 'broker'
  const savedDateFormat = branding.dateFormat ?? 'MM/DD/YYYY'
  const savedTimeFormat = branding.timeFormat ?? '12-hour'
  const [dateDraft, setDateDraft] = useState<typeof savedDateFormat>()
  const [timeDraft, setTimeDraft] = useState<typeof savedTimeFormat>()
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const dateFormat = dateDraft ?? savedDateFormat
  const timeFormat = timeDraft ?? savedTimeFormat
  const { formatDateTime } = workspaceDateTime(dateFormat, timeFormat)

  async function save() {
    setSaving(true)
    setMessage('')
    try {
      await updateDateTimeFormats({ dateFormat, timeFormat })
      setDateDraft(undefined)
      setTimeDraft(undefined)
      setMessage('Workspace formats saved.')
    } catch {
      setMessage('Could not save workspace formats. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs space-y-4">
      <div>
        <h3 className="font-bold text-ws-ink-strong">Workspace date and time</h3>
        <p className="text-sm text-ws-ink-muted">These formats apply to everyone in this workspace.</p>
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="text-xs font-semibold text-ws-ink-secondary">
          Date format
          <select className="block mt-1 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong" value={dateFormat} disabled={!canEdit || saving}
            onChange={event => {
              const value = event.target.value
              if (isWorkspaceDateFormat(value)) setDateDraft(value)
              setMessage('')
            }}>
            {WORKSPACE_DATE_FORMATS.map(format => <option key={format}>{format}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-ws-ink-secondary">
          Time format
          <select className="block mt-1 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm text-ws-ink-strong" value={timeFormat} disabled={!canEdit || saving}
            onChange={event => {
              const value = event.target.value
              if (isWorkspaceTimeFormat(value)) setTimeDraft(value)
              setMessage('')
            }}>
            {WORKSPACE_TIME_FORMATS.map(format => <option key={format}>{format}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs font-medium text-ws-ink-muted">Preview · {formatDateTime(new Date(2026, 10, 20, 14, 30))}</p>
      {canEdit && (
        <button type="button" className="rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
          onClick={() => void save()} disabled={saving || (dateFormat === savedDateFormat && timeFormat === savedTimeFormat)}>
          {saving ? 'Saving…' : 'Save formats'}
        </button>
      )}
      <p role="status" className="text-xs text-ws-ink-muted">{message}</p>
    </section>
  )
}
