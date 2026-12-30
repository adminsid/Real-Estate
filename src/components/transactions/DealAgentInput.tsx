import { useEffect, useId, useState } from 'react'
import { StateLicenseLookup } from './StateLicenseLookup'
import { dealAgentFields, type AgentTarget, type DealAgent } from '@/domain/deal-agents'
import { licenseOutlineFields } from '@/domain/state-licenses'

export function DealAgentInput({ target, label, value, onChange, onApply, currentFields }: {
  currentFields: Record<string, unknown>; target: AgentTarget; label: string; value: string
  onChange: (value: string) => void; onApply: (fields: Record<string, string>) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [dos, setDos] = useState(false)
  const [active, setActive] = useState(-1)
  const [results, setResults] = useState<DealAgent[]>([])
  const [status, setStatus] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setResults([]); setActive(-1); setStatus('')
    if (!open || value.trim().length < 2) return () => controller.abort()
    setStatus('Searching saved agents…')
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/transactions/agent-suggestions?q=${encodeURIComponent(value.trim())}`, { signal: controller.signal })
        const json = await res.json()
        if (!res.ok || !json.success) throw Error('Saved agents could not be loaded. Try typing again, search DOS, or enter details manually.')
        if (!controller.signal.aborted) { setResults(json.data); setStatus(json.data.length ? '' : 'No saved matches.') }
      } catch (e) { if (!controller.signal.aborted) setStatus(e instanceof Error ? e.message : 'Search failed') }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [value, open])
  const useAgent = (agent: DealAgent) => {
    const agency = target === 'sellingAgent' ? 'sellingAgency' : target === 'listingAgent' ? 'listingAgency' : ''
    const agencyFields = agency && agent.company && currentFields[agency+'Name'] !== agent.company
      ? {[agency+'Name']:agent.company,[agency+'Address']:'',[agency+'Phone']:'',[agency+'License']:''} : {}
    onApply({...dealAgentFields(target, agent),...agencyFields}); setOpen(false); setDos(false) }
  const expanded = open && value.trim().length >= 2
  return <div className="relative mb-3" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
    <label htmlFor={id} className="block text-xs font-semibold text-gray-700 mb-1">{label}</label>
    <div className="flex gap-2">
      <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? id+'-list' : undefined}
        aria-activedescendant={expanded && active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off" value={value} placeholder="Type a name to find saved agents" className="border p-2 text-sm rounded-lg w-full"
        onFocus={() => setOpen(true)} onChange={e => { onChange(e.target.value); setOpen(true); setDos(false) }}
        onKeyDown={e => {
          if(e.key==='Escape'){e.preventDefault();setOpen(false)}
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setOpen(true);setActive(i=>results.length ? (i+(e.key==='ArrowDown'?1:results.length-1)+results.length)%results.length : -1)}
          if(e.key==='Enter' && expanded){e.preventDefault();if(results[active])useAgent(results[active])}
        }} />
      {value && <button type="button" onClick={() => { onApply(dealAgentFields(target)); setOpen(false); setDos(false) }} className="text-xs text-gray-600 px-2">Remove</button>}
    </div>
    {!!currentFields[target+'LicenseName'] && <p className="mt-1 text-[11px] text-gray-500">NY license name: {String(currentFields[target+'LicenseName'])}. Display name is editable.</p>}
    {expanded && <div className="mt-1 rounded-lg border bg-white shadow-lg p-2">
      <p role="status" className="text-xs text-gray-500">{status}</p>
      <ul id={id+'-list'} role="listbox" aria-label="Saved agents" className="max-h-52 overflow-y-auto">
        {results.map((agent,index) => <li key={agent.source+agent.id} id={`${id}-${index}`} role="option" aria-selected={index===active}
          onMouseDown={e=>e.preventDefault()} onClick={()=>useAgent(agent)} className={`p-2 cursor-pointer rounded text-xs hover:bg-blue-50 ${index===active?'bg-blue-50':''}`}>
          <div className="flex justify-between gap-2"><strong>{agent.name}</strong><span className="text-blue-700">Use</span></div>
          <p>{[agent.company,agent.license].filter(Boolean).join(' · ')}</p>
          <p>{[agent.email,agent.phone].filter(Boolean).join(' · ')}</p>
          <p className="text-gray-500">{agent.source} · Saved details; license status not verified</p>
        </li>)}
      </ul>
      <button type="button" onClick={()=>{onApply({...dealAgentFields(target),[target+'Name']:value});setOpen(false)}} className="w-full text-left border-t p-2 text-xs text-gray-700">Replace with new information — clear previous agent details</button>
    </div>}
    <button type="button" onClick={()=>{setDos(v=>!v);setOpen(false)}} className="mt-2 text-xs font-semibold text-blue-700">{dos?'Close NY DOS lookup':'Search NY DOS for a new agent'}</button>
    {dos && <StateLicenseLookup kind="agent" label={label.toLowerCase()} initialQuery={value} onSelect={license=>{
      const sameLicense = Boolean(currentFields[target+'License']) && String(currentFields[target+'License']).trim().toLowerCase() === license.licenseNumber.trim().toLowerCase()
      onApply({...dealAgentFields(target),...licenseOutlineFields(target,license),...(sameLicense ? {[target+'Email']:String(currentFields[target+'Email'] || ''),[target+'Cell']:String(currentFields[target+'Cell'] || '')} : {}),[target+'Source']:'NY DOS'});setDos(false);setOpen(false)
    }} />}
  </div>
}
