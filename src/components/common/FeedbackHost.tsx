import { useEffect, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import clsx from 'clsx'
import {
  subscribeConfirms,
  subscribeToasts,
  type ConfirmRequest,
  type ToastMessage,
} from '@/lib/feedback'

const TONE_STYLES = {
  success: {
    icon: CheckCircle2,
    border: 'border-emerald-200',
    iconColor: 'text-emerald-600',
    bg: 'bg-ws-surface',
  },
  error: {
    icon: AlertCircle,
    border: 'border-red-200',
    iconColor: 'text-red-600',
    bg: 'bg-ws-surface',
  },
  warning: {
    icon: AlertTriangle,
    border: 'border-amber-200',
    iconColor: 'text-amber-600',
    bg: 'bg-ws-surface',
  },
  info: {
    icon: Info,
    border: 'border-ws-border',
    iconColor: 'text-ws-link',
    bg: 'bg-ws-surface',
  },
} as const

export function FeedbackHost() {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [confirmQueue, setConfirmQueue] = useState<ConfirmRequest[]>([])

  useEffect(() => {
    const timers = new Map<string, number>()

    const unsubToasts = subscribeToasts((item) => {
      setToasts((prev) => [...prev.slice(-4), item])
      const timer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id))
        timers.delete(item.id)
      }, item.durationMs)
      timers.set(item.id, timer)
    })

    const unsubConfirms = subscribeConfirms((req) => {
      setConfirmQueue((prev) => [...prev, req])
    })

    return () => {
      unsubToasts()
      unsubConfirms()
      timers.forEach((t) => window.clearTimeout(t))
      timers.clear()
    }
  }, [])

  const activeConfirm = confirmQueue[0] || null

  const resolveConfirm = (confirmed: boolean) => {
    if (!activeConfirm) return
    activeConfirm.resolve(confirmed)
    setConfirmQueue((prev) => prev.slice(1))
  }

  useEffect(() => {
    if (!activeConfirm) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        resolveConfirm(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeConfirm])

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }

  return (
    <>
      {/* Non-blocking toast stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed bottom-4 right-4 z-[90] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0 pointer-events-none"
        >
          {toasts.map((item) => {
            const style = TONE_STYLES[item.tone]
            const Icon = style.icon
            return (
              <div
                key={item.id}
                role={item.tone === 'error' ? 'alert' : 'status'}
                className={clsx(
                  'pointer-events-auto flex items-start gap-2.5 rounded-ws-md border px-3.5 py-3 shadow-lg transition-all',
                  style.bg,
                  style.border,
                )}
              >
                <Icon className={clsx('mt-0.5 h-4 w-4 flex-shrink-0', style.iconColor)} />
                <div className="min-w-0 flex-1">
                  {item.title && (
                    <p className="text-xs font-semibold text-ws-ink-strong">{item.title}</p>
                  )}
                  <p className="text-xs leading-relaxed text-ws-ink-secondary">{item.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="Dismiss notification"
                  className="rounded-ws-xs p-0.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* Confirmation dialog */}
      {activeConfirm && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => resolveConfirm(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ws-confirm-title"
            aria-describedby="ws-confirm-message"
            className="w-full max-w-md rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={clsx(
                  'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-ws-md',
                  activeConfirm.tone === 'danger'
                    ? 'bg-red-50 text-red-600'
                    : 'bg-ws-primary-soft text-ws-primary',
                )}
              >
                {activeConfirm.tone === 'danger' ? (
                  <AlertTriangle className="h-4.5 w-4.5" />
                ) : (
                  <Info className="h-4.5 w-4.5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="ws-confirm-title" className="text-sm font-bold text-ws-ink-strong">
                  {activeConfirm.title}
                </h3>
                <p
                  id="ws-confirm-message"
                  className="mt-1 text-xs leading-relaxed text-ws-ink-muted whitespace-pre-line"
                >
                  {activeConfirm.message}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="rounded-ws-sm border border-ws-border bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
              >
                {activeConfirm.cancelLabel}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => resolveConfirm(true)}
                className={clsx(
                  'rounded-ws-sm px-3.5 py-2 text-xs font-semibold text-white cursor-pointer transition-colors',
                  activeConfirm.tone === 'danger'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-ws-primary hover:bg-ws-primary-hover',
                )}
              >
                {activeConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
