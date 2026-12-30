import { useEffect, useId, useState } from 'react'
import { matchingNetworkContacts, type NetworkOutlineContact } from '@/domain/network-outline'

export function NetworkContactAutocomplete({ id, value, contacts, loading, error, onRetry, onChange, onSelect }: {
  id: string
  value: string
  contacts: NetworkOutlineContact[]
  loading: boolean
  error: string
  onRetry: () => void
  onChange: (value: string) => void
  onSelect: (contact: NetworkOutlineContact) => void
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const matches = matchingNetworkContacts(contacts, value)
  const expanded = open && value.trim().length >= 2
  useEffect(() => {
    if (expanded && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [expanded, active, listId])
  const select = (contact: NetworkOutlineContact) => {
    onSelect(contact)
    setOpen(false)
    setActive(-1)
  }

  return (
    <div className="relative">
      <input id={id} role="combobox" autoComplete="off" aria-autocomplete="list"
        aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active >= 0 && matches[active] ? `${listId}-${active}` : undefined}
        aria-describedby={`${listId}-help`} value={value} placeholder="Start typing a name or law firm"
        onFocus={() => { setOpen(true); setActive(-1) }}
        onBlur={() => { setOpen(false); setActive(-1) }}
        onChange={event => { onChange(event.target.value); setOpen(true); setActive(-1) }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); setActive(-1) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            setActive(index => matches.length ? (event.key === 'ArrowDown' ? (index + 1) % matches.length : (index <= 0 ? matches.length - 1 : index - 1)) : -1)
          }
          if (event.key === 'Enter' && expanded) {
            event.preventDefault()
            if (active >= 0 && matches[active]) select(matches[active])
          }
        }}
        className="border p-2 text-xs rounded-lg bg-white w-full focus:outline-none focus:ring-2 focus:ring-blue-500" />
      <p id={`${listId}-help`} className="mt-1 text-[10px] text-gray-500">Type 2+ characters to search Network by name, firm, email, or phone. You can also enter details manually.</p>
      {expanded ? <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border border-gray-200 bg-white shadow-lg">
        <div className="px-3 py-2 text-[10px] font-semibold text-gray-500">Network suggestions</div>
        {loading || error || !matches.length ? <div role="status" className="px-3 pb-3 text-xs text-gray-600">
          {loading ? 'Loading Network contacts…' : error || 'No matching contacts. Continue with manual entry.'}
          {error ? <button type="button" onMouseDown={event => event.preventDefault()} onClick={onRetry} className="ml-2 text-blue-600 underline">Retry</button> : null}
        </div> : null}
        <ul id={listId} role="listbox" aria-label="Network contacts" className="max-h-52 overflow-y-auto">
          {matches.map((contact, index) => <li key={contact.id} id={`${listId}-${index}`} role="option"
            aria-selected={index === active} onMouseDown={event => event.preventDefault()}
            onClick={() => select(contact)}
            className={`cursor-pointer px-3 py-2 text-xs hover:bg-blue-50 ${index === active ? 'bg-blue-50' : ''}`}>
            <p className="font-semibold text-gray-900">{contact.name}</p>
            {contact.company ? <p className="text-gray-600">{contact.company}</p> : null}
            <p className="text-gray-500">{[contact.email, contact.phone || contact.telephone].filter(Boolean).join(' · ') || contact.address || 'Use saved contact details'}</p>
          </li>)}
        </ul>
      </div> : null}
    </div>
  )
}
