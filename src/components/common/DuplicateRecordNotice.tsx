import { useEffect, useRef } from 'react'

export interface DuplicateMatch { id: string; name: string; detail?: string }

export function DuplicateRecordNotice({ matches, kind, busy, onSeparate, onUse, separateLabel, existingLabel }: {
  matches: DuplicateMatch[]
  kind: 'deal' | 'contact'
  busy: boolean
  onSeparate: () => void
  onUse: (match: DuplicateMatch) => void
  separateLabel?: string
  existingLabel?: string
}) {
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (matches.length) {
      notice.current?.focus({preventScroll:true})
      notice.current?.scrollIntoView({block:'nearest'})
    }
  },[matches])
  if (!matches.length) return null
  return <div ref={notice} tabIndex={-1} role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-sm text-amber-950">
    <p className="font-semibold">Possible duplicate {kind}</p>
    <p>Review these matches before creating another record.</p>
    {matches.map(match => <div key={match.id} className="flex items-center justify-between gap-3 rounded-lg bg-white p-3">
      <div><p className="font-semibold">{match.name}</p>{match.detail ? <p className="text-xs text-gray-600">{match.detail}</p> : null}</div>
      <button type="button" disabled={busy} onClick={() => onUse(match)} className="shrink-0 text-xs font-semibold text-blue-700 hover:underline disabled:opacity-50">{existingLabel || (kind === 'deal' ? 'Open existing deal' : 'Use existing contact')}</button>
    </div>)}
    <button type="button" disabled={busy} onClick={onSeparate} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{busy ? 'Saving…' : separateLabel || `This is a different ${kind} — create separately`}</button>
  </div>
}

