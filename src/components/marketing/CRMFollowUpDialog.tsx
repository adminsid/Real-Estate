import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { apiFetch } from '@/utils/api'
import { getLocalDateString } from '@/utils/date'
import type { Contact } from './crm-types'

export function CRMFollowUpDialog({ contact, mode, onClose, onSaved }: { contact: Contact; mode: 'complete' | 'reschedule'; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(mode === 'reschedule' ? contact.next_follow_up_date || getLocalDateString() : '')
  const [action, setAction] = useState(contact.next_action || '')
  const [scheduleNext, setScheduleNext] = useState(mode === 'reschedule')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close() }, [])
  return <dialog ref={dialog} aria-labelledby="follow-up-title" onCancel={event => { event.preventDefault(); if (!busy) onClose() }} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 shadow-xl backdrop:bg-gray-900/40">
    <form className="space-y-4 p-6" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('')
      try {
        await apiFetch(`/api/contacts/${contact.id}/follow-up`, { method: 'POST', body: JSON.stringify({ complete: mode === 'complete', nextFollowUpDate: scheduleNext ? date : null, nextAction: scheduleNext ? action : null, expectedDate: contact.next_follow_up_date || null, expectedAction: contact.next_action || null }) })
        onSaved()
      } catch (error) { setError(error instanceof Error ? error.message : 'Unable to update follow-up.') }
      finally { setBusy(false) }
    }}>
      <div className="flex items-start justify-between gap-3"><div><h2 id="follow-up-title" className="text-lg font-semibold text-gray-900">{mode === 'complete' ? 'Complete follow-up' : 'Reschedule follow-up'}</h2><p className="mt-1 text-sm text-gray-500">{contact.first_name} {contact.last_name}</p></div><button type="button" aria-label="Close follow-up" disabled={busy} onClick={onClose} className="rounded-lg p-2 hover:bg-gray-100"><X className="h-4 w-4" /></button></div>
      {contact.next_action && <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{contact.next_action}</p>}
      {mode === 'complete' && <label className="flex items-center gap-2 text-sm"><input autoFocus type="checkbox" checked={scheduleNext} onChange={event => setScheduleNext(event.target.checked)} />Schedule the next follow-up</label>}
      {scheduleNext && <div className="space-y-3"><label className="block text-sm font-medium text-gray-700">Next action<input autoFocus={mode === 'reschedule'} required value={action} onChange={event => setAction(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2" placeholder="e.g. Check in after the showing" /></label><label className="block text-sm font-medium text-gray-700">Follow-up date<input required type="date" value={date} onChange={event => setDate(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2" /></label></div>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={onClose} className="rounded-lg border px-3 py-2 text-sm">Cancel</button><button disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Saving…' : mode === 'reschedule' ? 'Save follow-up' : scheduleNext ? 'Complete & schedule next' : 'Complete follow-up'}</button></div>
    </form>
  </dialog>
}
