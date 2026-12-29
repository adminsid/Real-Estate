import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import './notifications.css'
import { useState, useEffect, useRef, useId } from 'react'
import { Bell, BellRing, Check, X, ArrowRight, RefreshCw, Settings, Inbox } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useNotifications } from '@/context/NotificationContext'
import { notificationAge, notificationDate } from '@/lib/notification-feed'

export function NotificationBell() {
  const { formatDate, formatDateTime, formatTime } = useWorkspaceDateTime()
  const { notifications, loading, refreshing, error, actionError, updatedAt, pending, refresh, markRead, markAllRead, dismiss } = useNotifications()
  const [isOpen, setIsOpen] = useState(false)
  const [filter, setFilter] = useState<'all' | 'unread'>('unread')
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const unreadRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const headingId = useId()
  const unreadCount = notifications.filter(item => !item.is_read).length
  const items = filter === 'unread' ? notifications.filter(item => !item.is_read) : notifications
  const close = (restoreFocus = false) => { setIsOpen(false); if (restoreFocus) triggerRef.current?.focus() }
  const saveAction = async (action: Promise<void>) => {
    await action
    // Read/dismiss can remove the focused row or bulk button from the panel.
    unreadRef.current?.focus()
  }

  useEffect(() => {
    if (!isOpen) return
    closeRef.current?.focus()
    const outside = (event: MouseEvent) => { if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setIsOpen(false); triggerRef.current?.focus() } }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape) }
  }, [isOpen])

  return <div className="notification-bell" ref={containerRef} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setIsOpen(false)
  }}>
    <button ref={triggerRef} className="notification-trigger" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'} aria-haspopup="dialog" aria-expanded={isOpen} aria-controls={isOpen ? panelId : undefined} onClick={() => { setIsOpen(!isOpen); if (!isOpen) void refresh() }}>
      <Bell size={20} aria-hidden="true" />{unreadCount > 0 && <span className="notification-badge" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    <span className="sr-only" role="status">{unreadCount} unread notifications</span>
    {isOpen && <section id={panelId} className="notification-panel" role="dialog" aria-labelledby={headingId}>
      <header className="notification-panel-header"><div><h2 id={headingId}>Notifications</h2><p>{unreadCount ? `${unreadCount} unread in your latest updates` : 'Your latest Workspace updates'}</p></div><button ref={closeRef} onClick={() => close(true)} className="notification-icon-button" aria-label="Close notifications"><X size={18} aria-hidden="true" /></button></header>
      <div className="notification-toolbar"><div className="notification-filters" role="group" aria-label="Filter notifications">
        <button ref={unreadRef} onClick={() => setFilter('unread')} aria-pressed={filter === 'unread'} className="notification-text-button">Unread {unreadCount > 0 && `(${unreadCount})`}</button>
        <button onClick={() => setFilter('all')} aria-pressed={filter === 'all'} className="notification-text-button">All</button>
      </div>{unreadCount > 0 && <button className="notification-text-button" onClick={() => { void saveAction(markAllRead()) }} disabled={pending.length > 0}><Check size={14} aria-hidden="true" />Mark all read</button>}</div>
      {error && <div className="notification-notice" role="alert">{error}<button className="notification-text-button" onClick={() => { void refresh() }} disabled={refreshing}>Retry</button></div>}
      {actionError && <p className="notification-notice" role="alert">{actionError}</p>}
      <div className="notification-list" aria-busy={loading}>
        {loading ? <div className="notification-empty" role="status"><RefreshCw size={22} aria-hidden="true" /><strong>Loading your notifications…</strong></div>
          : items.length === 0 ? <div className="notification-empty"><Inbox size={28} aria-hidden="true" /><strong>{error ? 'Your updates are unavailable' : filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}</strong><p>{error ? 'Retry to check for new notifications.' : filter === 'unread' ? 'You have no unread notifications in your latest updates.' : 'New Workspace updates will appear here.'}</p>{filter === 'unread' && notifications.length > 0 && <button className="notification-text-button" onClick={() => setFilter('all')}>View all notifications</button>}</div>
          : <ul>{items.map(item => {
            const date = notificationDate(item.created_at)
            const title = item.type === 'leads' ? 'Listing inquiry' : item.type === 'reviews' ? 'Review needed' : 'Workspace update'
            const busy = pending.includes(item.id) || pending.includes('*')
            return <li key={item.id} className={`notification-item ${item.is_read ? '' : 'notification-item-unread'}`}>
              <span className="notification-item-icon"><BellRing size={17} aria-hidden="true" /></span><div className="notification-item-content">
                <div className="notification-item-heading">{!item.is_read && <span className="notification-unread-dot" aria-hidden="true" />}<h3>{title}</h3>{!item.is_read && <span className="sr-only">Unread</span>}{item.priority === 'urgent' && <span className="notification-urgent">Urgent</span>}</div>
                <p>{item.message}</p><time dateTime={date?.toISOString()} title={date ? formatDateTime(date, 'America/New_York') : undefined}>{notificationAge(item.created_at, undefined, formatDate)}</time>
                <div className="notification-item-actions">
                  {item.action_url && <Link to={item.action_url} onClick={() => { if (!item.is_read) void markRead(item.id); close() }}>View details <ArrowRight size={13} aria-hidden="true" /></Link>}
                  {!item.is_read && <button disabled={busy} className="notification-icon-button" title="Mark as read" aria-label={`Mark as read: ${item.message}`} onClick={() => { void saveAction(markRead(item.id)) }}><Check size={16} aria-hidden="true" /></button>}
                  <button disabled={busy} className="notification-icon-button" title="Dismiss notification" aria-label={`Dismiss: ${item.message}`} onClick={() => { void saveAction(dismiss(item.id)) }}><X size={16} aria-hidden="true" /></button>
                </div>
              </div>
            </li>
          })}</ul>}
      </div>
      <footer className="notification-footer"><span>{notifications.length === 100 ? 'Latest 100 updates' : updatedAt ? 'Updated ' + formatTime(updatedAt) : 'Awaiting first update'}</span><div className="flex items-center"><button className="notification-icon-button" aria-label="Refresh notifications" disabled={refreshing} onClick={() => { void refresh() }}><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" /></button><Link className="notification-text-button" to="/settings?tab=privacy" onClick={() => close()}><Settings size={14} aria-hidden="true" />Email preferences</Link></div></footer>
    </section>}
  </div>
}
