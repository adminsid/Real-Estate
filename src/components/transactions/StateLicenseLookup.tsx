import { useEffect, useState } from 'react'
import type { StateLicense } from '@/domain/state-licenses'

export function StateLicenseLookup({ kind, label, onSelect, initialQuery = '' }: {
  initialQuery?: string
  kind: 'agent' | 'agency'
  label: string
  onSelect: (license: StateLicense) => void
}) {
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState<StateLicense[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [searched, setSearched] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setResults([])
    setError('')
    setSearched(false)
    setLoading(false)
    if (query.trim().length < 2) return () => controller.abort()
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/state-licenses?kind=${kind}&q=${encodeURIComponent(query.trim())}`, { signal: controller.signal })
        const result = await response.json()
        if (!response.ok || !result.success) throw new Error(result.error || 'License search failed')
        if (!controller.signal.aborted) {
          setResults(result.data)
          setSearched(true)
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'License search failed')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, kind])

  return (
    <div className="mb-3 space-y-2 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
      <label className="block text-xs font-semibold text-gray-700">
        Look up {label} in NY state licenses
        <input value={query} maxLength={100} onChange={e => setQuery(e.target.value)}
          placeholder="Search name or license number (2+ characters)"
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
          className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 text-xs" />
      </label>
      <p className="text-[11px] text-gray-500">Copies name, business address, and license number. Phone and email are not supplied by NY state; enter or verify them below.</p>
      <div role="status" className="text-xs text-gray-600">
        {loading ? 'Searching NY licenses…' : error || (searched && results.length === 0 ? 'No matching active licenses. Try another name or enter details manually.' : '')}
      </div>
      {results.length > 0 ? <div className="max-h-52 space-y-2 overflow-y-auto">
        <p className="text-[11px] text-gray-500">Showing up to 25 matches. Refine your search if needed.</p>
        {results.map(result => <div key={result.licenseNumber} className="rounded-lg border border-gray-200 bg-white p-2 text-xs">
          <p className="font-semibold">{result.name}</p>
          <p>{result.businessName}</p>
          <p>{result.address}</p>
          <p>{result.licenseType} · {result.licenseNumber}{result.expirationDate ? ` · Expires ${result.expirationDate}` : ''}</p>
          <button type="button" onClick={() => { onSelect(result); setQuery('') }}
            className="mt-2 rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700">Use {label}</button>
        </div>)}
      </div> : null}
    </div>
  )
}
