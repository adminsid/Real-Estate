import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DuplicateRecordNotice, type DuplicateMatch } from '@/components/common/DuplicateRecordNotice'

export function AddListingToDeals({ listing }: { listing: { id: string; address: string; propertyType?: string; price?: number } }) {
  const navigate = useNavigate()
  const [requestId] = useState(() => crypto.randomUUID())
  const [matches,setMatches] = useState<DuplicateMatch[]>([])
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const create = async (allowDuplicate = false) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/transactions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        name:listing.address,type:listing.propertyType?.toLowerCase().includes('lease') ? 'lease' : 'sale',price:listing.price,
        inventory_listing_id:listing.id,status:'offer_received',creation_request_id:requestId,allow_duplicate:allowDuplicate,
      })})
      const result = await response.json()
      if (response.ok && result.data?.id) navigate(`/transactions/${result.data.id}`)
      else if (response.status===409 && result.code==='POSSIBLE_DUPLICATE') setMatches(result.duplicates)
      else setError(result.error || 'Unable to add listing to deals')
    } catch { setError('Unable to add listing to deals. Please try again.') }
    finally { setBusy(false) }
  }
  return <>
    <button disabled={busy} onClick={() => void create()}
      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold bg-blue-600 text-white px-3.5 py-2.5 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm">
      <Plus className="h-4 w-4" /> {busy ? 'Saving…' : 'Add to Deals'}
    </button>
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    {matches.length ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl rounded-xl bg-white p-5 max-h-[90vh] overflow-y-auto">
        <DuplicateRecordNotice matches={matches} kind="deal" busy={busy} onSeparate={() => void create(true)} onUse={match => navigate(`/transactions/${match.id}`)} />
        <button type="button" onClick={() => setMatches([])} className="mt-3 text-sm text-gray-600">Cancel</button>
      </div>
    </div> : null}
  </>
}
