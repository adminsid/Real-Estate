import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import {
  DASHBOARD_KPI_CATALOG,
  DASHBOARD_PRESETS,
  DASHBOARD_WIDGET_CATALOG,
  isKpiAllowedForUser,
  isWidgetAllowedForUser,
  moveWidgetToTarget,
  reorderWidgets,
  type DashboardKpiId,
  type DashboardLayoutPreferences,
  type DashboardWidgetId,
} from '@/domain/dashboard-preferences'

interface DashboardCustomizeDrawerProps {
  isOpen: boolean
  onClose: () => void
  layout: DashboardLayoutPreferences
  userRole?: string
  can: (module: string, action: string) => boolean
  isSaving: boolean
  onChange: (next: DashboardLayoutPreferences) => void
  onReset: () => void
}

export function DashboardCustomizeDrawer({
  isOpen,
  onClose,
  layout,
  userRole,
  can,
  isSaving,
  onChange,
  onReset,
}: DashboardCustomizeDrawerProps) {
  const [dragId, setDragId] = useState<DashboardWidgetId | null>(null)
  const [dropId, setDropId] = useState<DashboardWidgetId | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const allowedKpis = DASHBOARD_KPI_CATALOG.filter((kpi) =>
    isKpiAllowedForUser(kpi, userRole, can),
  )
  const allowedWidgetIds = new Set(
    DASHBOARD_WIDGET_CATALOG.filter((w) =>
      isWidgetAllowedForUser(w, userRole, can),
    ).map((w) => w.id),
  )
  const orderedAllowedWidgets = layout.widgets.filter((w) =>
    allowedWidgetIds.has(w.id),
  )
  const availablePresets = DASHBOARD_PRESETS.filter(
    (p) => !p.roles || (userRole ? p.roles.includes(userRole) : false),
  )

  const toggleKpi = (kpiId: DashboardKpiId) => {
    const exists = layout.kpis.includes(kpiId)
    if (exists) {
      if (layout.kpis.length <= 1) return
      onChange({ ...layout, kpis: layout.kpis.filter((k) => k !== kpiId) })
    } else if (layout.kpis.length >= 4) {
      onChange({ ...layout, kpis: [...layout.kpis.slice(1), kpiId] })
    } else {
      onChange({ ...layout, kpis: [...layout.kpis, kpiId] })
    }
  }

  const toggleWidget = (id: DashboardWidgetId) => {
    const next = layout.widgets.map((w) =>
      w.id === id ? { ...w, visible: !w.visible } : w,
    )
    onChange({ ...layout, widgets: next })
  }

  const toggleSpan = (id: DashboardWidgetId) => {
    const meta = DASHBOARD_WIDGET_CATALOG.find((m) => m.id === id)
    if (!meta?.allowHalf) return
    const next = layout.widgets.map((w) =>
      w.id === id
        ? { ...w, span: w.span === 'half' ? ('full' as const) : ('half' as const) }
        : w,
    )
    onChange({ ...layout, widgets: next })
  }

  const moveWidget = (id: DashboardWidgetId, direction: 'up' | 'down') => {
    onChange({
      ...layout,
      widgets: reorderWidgets(layout.widgets, id, direction),
    })
  }

  const handleDrop = (targetId: DashboardWidgetId) => {
    if (dragId && dragId !== targetId) {
      onChange({
        ...layout,
        widgets: moveWidgetToTarget(layout.widgets, dragId, targetId),
      })
    }
    setDragId(null)
    setDropId(null)
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-[1px]">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="fixed inset-y-0 right-0 flex max-w-full pl-8">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customize Dashboard"
          className="w-screen max-w-md bg-ws-surface border-l border-ws-border shadow-2xl flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-ws-border px-5 py-4 bg-ws-subtle">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-ws-sm bg-ws-primary-soft flex items-center justify-center text-ws-primary">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-ws-ink-strong">
                  Add Widgets &amp; Presets
                </h2>
                <p className="text-[11px] text-ws-ink-muted">
                  {isSaving
                    ? 'Saving to your account…'
                    : 'Synced automatically across devices'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customize dashboard"
              className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* 1-Click Presets */}
            <section>
              <div className="flex items-center gap-1.5 mb-2">
                <Sparkles className="h-3.5 w-3.5 text-ws-primary" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle">
                  1-Click Layout Presets
                </h3>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {availablePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange(preset.build())}
                    className="rounded-ws-md border border-ws-border bg-ws-subtle/70 p-2.5 text-left hover:border-ws-primary hover:bg-ws-surface transition-all cursor-pointer"
                  >
                    <p className="text-xs font-bold text-ws-ink-strong">
                      {preset.name}
                    </p>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-ws-ink-muted">
                      {preset.description}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* KPI Picker */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle">
                  Top KPI Numbers
                </h3>
                <span className="text-[11px] font-semibold text-ws-ink-muted tabular-nums">
                  {layout.kpis.length}/4 selected
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {allowedKpis.map((kpi) => {
                  const selected = layout.kpis.includes(kpi.id)
                  const disabled = selected && layout.kpis.length <= 1
                  return (
                    <button
                      key={kpi.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleKpi(kpi.id)}
                      className={clsx(
                        'flex items-start justify-between gap-2 rounded-ws-sm border p-2.5 text-left transition-colors cursor-pointer disabled:opacity-60',
                        selected
                          ? 'border-ws-primary bg-ws-primary-soft text-ws-ink-strong'
                          : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-subtle',
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {kpi.label}
                        </p>
                        <p className="text-[10px] text-ws-ink-muted line-clamp-1 mt-0.5">
                          {kpi.description}
                        </p>
                      </div>
                      <span
                        className={clsx(
                          'mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border',
                          selected
                            ? 'border-ws-primary bg-ws-primary text-ws-primary-foreground'
                            : 'border-ws-border-input bg-ws-surface',
                        )}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Widget Visibility, Drag Order & Width */}
            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle mb-1">
                Widgets &amp; Order
              </h3>
              <p className="text-xs text-ws-ink-muted mb-3">
                Toggle widgets on or off, drag rows to reorder, or pick Half vs.
                Full width.
              </p>

              <div className="space-y-2">
                {orderedAllowedWidgets.map((widget, index) => {
                  const meta = DASHBOARD_WIDGET_CATALOG.find(
                    (m) => m.id === widget.id,
                  )
                  if (!meta) return null
                  return (
                    <div
                      key={widget.id}
                      draggable
                      onDragStart={() => setDragId(widget.id)}
                      onDragOver={(e) => {
                        e.preventDefault()
                        if (dropId !== widget.id) setDropId(widget.id)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        handleDrop(widget.id)
                      }}
                      onDragEnd={() => {
                        setDragId(null)
                        setDropId(null)
                      }}
                      className={clsx(
                        'rounded-ws-md border p-3 transition-all',
                        widget.visible
                          ? 'border-ws-border bg-ws-surface'
                          : 'border-ws-border-subtle bg-ws-subtle/70 opacity-70',
                        dropId === widget.id &&
                          dragId !== widget.id &&
                          'border-ws-primary ring-1 ring-ws-primary',
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className="mt-0.5 cursor-grab text-ws-ink-muted active:cursor-grabbing"
                          title="Drag to reorder"
                        >
                          <GripVertical className="h-4 w-4" />
                        </span>
                        <input
                          type="checkbox"
                          checked={widget.visible}
                          onChange={() => toggleWidget(widget.id)}
                          aria-label={`Show ${meta.title}`}
                          className="mt-0.5 h-4 w-4 rounded border-ws-border-input text-ws-primary cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-ws-ink-strong">
                            {meta.title}
                          </p>
                          <p className="text-[11px] text-ws-ink-muted mt-0.5 leading-snug">
                            {meta.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          {meta.allowHalf && widget.visible && (
                            <button
                              type="button"
                              onClick={() => toggleSpan(widget.id)}
                              className="rounded-ws-xs border border-ws-border bg-ws-subtle px-2 py-0.5 text-[10.5px] font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                            >
                              {widget.span === 'half' ? 'Half' : 'Full'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveWidget(widget.id, 'up')}
                            title="Move up"
                            aria-label={`Move ${meta.title} up`}
                            className="rounded-ws-xs border border-ws-border p-1 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={index === orderedAllowedWidgets.length - 1}
                            onClick={() => moveWidget(widget.id, 'down')}
                            title="Move down"
                            aria-label={`Move ${meta.title} down`}
                            className="rounded-ws-xs border border-ws-border p-1 text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-ws-border bg-ws-subtle px-5 py-3.5">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ws-ink-secondary hover:text-ws-ink-strong cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset to default
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-bold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
