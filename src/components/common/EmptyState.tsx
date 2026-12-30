import { CheckCircle2, Sparkles, X, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { useModuleTip } from '@/hooks/useUserOnboarding'

export interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  ctaLabel?: string
  onCTA?: () => void
  ctaHref?: string
  secondaryCtaLabel?: string
  onSecondaryCTA?: () => void
  secondaryHref?: string
  highlights?: string[]
  tone?: 'starter' | 'filtered' | 'done'
  className?: string
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  ctaLabel,
  onCTA,
  ctaHref,
  secondaryCtaLabel,
  onSecondaryCTA,
  secondaryHref,
  highlights,
  tone = 'starter',
  className,
}: EmptyStateProps) {
  const iconToneClass =
    tone === 'done'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : tone === 'filtered'
        ? 'bg-ws-subtle text-ws-ink-muted border-ws-border'
        : 'bg-sky-50 text-ws-primary border-sky-100'

  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center rounded-ws-lg border border-ws-border bg-ws-surface px-6 py-10 text-center',
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <div
        className={clsx(
          'mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border',
          iconToneClass,
        )}
        aria-hidden="true"
      >
        <Icon className="h-6 w-6" />
      </div>

      <h3 className="text-base font-bold text-ws-ink-strong">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ws-ink-muted">
        {description}
      </p>

      {highlights && highlights.length > 0 && (
        <ul className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {highlights.map((item) => (
            <li
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full border border-ws-border bg-ws-subtle px-3 py-1 text-[11.5px] font-medium text-ws-ink-secondary"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}

      {(ctaLabel || secondaryCtaLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {ctaLabel &&
            (ctaHref ? (
              <Link
                to={ctaHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover transition-colors"
              >
                {ctaLabel}
              </Link>
            ) : onCTA ? (
              <button
                type="button"
                onClick={onCTA}
                className="inline-flex items-center justify-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover transition-colors cursor-pointer"
              >
                {ctaLabel}
              </button>
            ) : null)}

          {secondaryCtaLabel &&
            (secondaryHref ? (
              <Link
                to={secondaryHref}
                className="inline-flex items-center justify-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-subtle transition-colors"
              >
                {secondaryCtaLabel}
              </Link>
            ) : onSecondaryCTA ? (
              <button
                type="button"
                onClick={onSecondaryCTA}
                className="inline-flex items-center justify-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-strong hover:bg-ws-subtle transition-colors cursor-pointer"
              >
                {secondaryCtaLabel}
              </button>
            ) : null)}
        </div>
      )}
    </div>
  )
}

export function ModuleTipBanner({
  tipId,
  title,
  message,
  actionLabel,
  onAction,
}: {
  tipId: string
  title: string
  message: string
  actionLabel?: string
  onAction?: () => void
}) {
  const { dismissed, dismiss } = useModuleTip(tipId)
  if (dismissed) return null

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-ws-md border border-sky-200 bg-sky-50/75 px-4 py-2.5 text-xs text-slate-800"
      role="note"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Sparkles className="mt-0.5 h-4 w-4 flex-shrink-0 text-sky-600" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-slate-900">{title}:</strong>{' '}
          {message}
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="rounded-ws-sm border border-sky-300 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-sky-800 hover:bg-sky-100/60 cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="inline-flex items-center gap-1 rounded-ws-sm px-2 py-1 text-[11.5px] font-semibold text-slate-600 hover:bg-sky-100 hover:text-slate-900 cursor-pointer"
          aria-label="Dismiss tip"
        >
          Got it <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
