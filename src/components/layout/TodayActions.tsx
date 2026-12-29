import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, Clock, ArrowRight, RefreshCw } from 'lucide-react'

interface ActionItem {
  id: string
  title: string
  subtitle: string
  action: string
  actionUrl: string
}

export function TodayActions() {
  const [items, setItems] = useState<ActionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const response = await fetch('/api/contacts/stats', { credentials: 'include' })
      if (!response.ok) throw new Error('Follow-ups unavailable')
      const json = await response.json()
      if (!json.success || !json.data) throw new Error('Follow-ups unavailable')
      const stats = json.data
      const next: ActionItem[] = []
      if (stats.overdue > 0) next.push({
        id: 'overdue', title: `${stats.overdue} overdue follow-up${stats.overdue === 1 ? '' : 's'}`,
        subtitle: 'Reconnect with contacts whose follow-up date has passed.',
        action: 'Review follow-ups', actionUrl: '/marketing/crm?lead_stage=overdue',
      })
      if (stats.needsFollowUp > 0) next.push({
        id: 'today', title: `${stats.needsFollowUp} follow-up${stats.needsFollowUp === 1 ? '' : 's'} due today`,
        subtitle: 'Your scheduled calls, messages, and client check-ins.',
        action: 'Open today’s follow-ups', actionUrl: '/marketing/crm?lead_stage=needs_follow_up',
      })
      setItems(next)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  if (loading) return <p className="dashboard-empty" role="status">Checking follow-ups…</p>
  if (failed) return <div className="dashboard-empty" role="alert">
    <strong>Follow-ups are unavailable</strong>Your CRM could not be refreshed.
    <button onClick={load} className="dashboard-text-button ml-2"><RefreshCw size={14} aria-hidden="true" />Retry</button>
  </div>
  if (items.length === 0) return <div className="dashboard-empty"><strong>You’re up to date</strong>No CRM follow-ups are overdue or scheduled for today.</div>

  return <div className="dashboard-panel">
    {items.map(item => <article key={item.id} className="dashboard-attention-row">
      <span className="dashboard-attention-icon">{item.id === 'overdue' ? <AlertCircle size={17} aria-hidden="true" /> : <Clock size={17} aria-hidden="true" />}</span>
      <div className="min-w-0">
        <h4>{item.title}</h4><p>{item.subtitle}</p>
        <Link to={item.actionUrl} className="dashboard-row-action">{item.action}<ArrowRight size={14} aria-hidden="true" /></Link>
      </div>
    </article>)}
  </div>
}
