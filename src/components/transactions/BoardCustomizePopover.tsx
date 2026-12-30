import { useEffect, useRef, useState } from 'react'
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import clsx from 'clsx'
import type { PipelineStage } from '@/constants/pipeline'
import {
  DEFAULT_DEAL_BOARD_PREFERENCES,
  isBoardCustomized,
  type DealBoardDensity,
  type DealBoardPreferences,
  type DealBoardSort,
  type DealCardFields,
} from '@/domain/deal-board-preferences'

interface BoardCustomizePopoverProps {
  stages: PipelineStage[]
  preferences: DealBoardPreferences
  onChange: (next: DealBoardPreferences) => void
}

const CARD_FIELD_OPTIONS: Array<{ key: keyof DealCardFields; label: string }> = [
  { key: 'thumbnail', label: 'Property thumbnail' },
  { key: 'price', label: 'Price' },
  { key: 'commission', label: 'Commission / compensation' },
  { key: 'linkedListing', label: 'Linked listing badge' },
  { key: 'health', label: 'Deal health status' },
  { key: 'targetClose', label: 'Target close date' },
]

const SORT_OPTIONS: Array<{ value: DealBoardSort; label: string }> = [
  { value: 'default', label: 'Default order' },
  { value: 'target_close_asc', label: 'Target close (soonest)' },
  { value: 'price_desc', label: 'Price (high to low)' },
  { value: 'price_asc', label: 'Price (low to high)' },
  { value: 'name_asc', label: 'Name (A–Z)' },
]

export function BoardCustomizePopover({
  stages,
  preferences,
  onChange,
}: BoardCustomizePopoverProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const customized = isBoardCustomized(preferences)
  const visibleStageCount = stages.filter((s) => !preferences.hiddenStages.includes(s.value)).length

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const toggleStageVisibility = (stageValue: string) => {
    const isHidden = preferences.hiddenStages.includes(stageValue)
    if (!isHidden && visibleStageCount <= 1) return
    const nextHidden = isHidden
      ? preferences.hiddenStages.filter((s) => s !== stageValue)
      : [...preferences.hiddenStages, stageValue]
    onChange({
      ...preferences,
      hiddenStages: nextHidden,
      collapsedStages: isHidden
        ? preferences.collapsedStages
        : preferences.collapsedStages.filter((s) => s !== stageValue),
    })
  }

  const toggleCardField = (key: keyof DealCardFields) => {
    onChange({
      ...preferences,
      cardFields: {
        ...preferences.cardFields,
        [key]: !preferences.cardFields[key],
      },
    })
  }

  const setDensity = (density: DealBoardDensity) => {
    onChange({ ...preferences, density })
  }

  const setSortBy = (sortBy: DealBoardSort) => {
    onChange({ ...preferences, sortBy })
  }

  const resetDefaults = () => {
    onChange({
      ...DEFAULT_DEAL_BOARD_PREFERENCES,
      cardFields: { ...DEFAULT_DEAL_BOARD_PREFERENCES.cardFields },
    })
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-ws-md border px-3 py-2 text-xs font-semibold transition-colors shadow-xs cursor-pointer',
          open || customized
            ? 'border-ws-primary bg-ws-primary-soft text-ws-primary hover:bg-ws-hover'
            : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-subtle',
        )}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        <span>Customize</span>
        {customized && (
          <span className="h-1.5 w-1.5 rounded-full bg-ws-primary" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Customize board view"
          className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-gray-200 bg-white shadow-xl z-40 overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <div>
              <h3 className="text-xs font-bold text-gray-900">Customize Board</h3>
              <p className="text-[11px] text-gray-500">Saved automatically for your account</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close board customization"
              className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[70vh] overflow-y-auto p-4 space-y-4">
            {/* Density */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1.5">
                Card Density
              </p>
              <div className="grid grid-cols-2 rounded-xl border border-gray-200 bg-gray-50 p-1 gap-1">
                {(['comfortable', 'compact'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setDensity(option)}
                    className={clsx(
                      'rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer',
                      preferences.density === option
                        ? 'bg-white text-gray-900 shadow-xs font-bold'
                        : 'text-gray-500 hover:text-gray-800',
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            {/* Sort cards */}
            <div>
              <label
                htmlFor="board-sort-select"
                className="block text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1.5"
              >
                Sort Cards Within Columns
              </label>
              <select
                id="board-sort-select"
                value={preferences.sortBy}
                onChange={(e) => setSortBy(e.target.value as DealBoardSort)}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 focus:border-blue-500 focus:outline-none"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Column Headers */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1.5">
                Column Headers
              </p>
              <label className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer">
                <span>Show stage volume total</span>
                <input
                  type="checkbox"
                  checked={preferences.showColumnVolume}
                  onChange={(e) =>
                    onChange({ ...preferences, showColumnVolume: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            </div>

            {/* Card Fields */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1.5">
                Card Fields
              </p>
              <div className="space-y-1">
                {CARD_FIELD_OPTIONS.map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    <span>{field.label}</span>
                    <input
                      type="checkbox"
                      checked={preferences.cardFields[field.key]}
                      onChange={() => toggleCardField(field.key)}
                      className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Visible Columns */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-1.5">
                Visible Columns
              </p>
              <div className="space-y-1">
                {stages.map((stage) => {
                  const isVisible = !preferences.hiddenStages.includes(stage.value)
                  const disableUncheck = isVisible && visibleStageCount <= 1
                  return (
                    <label
                      key={stage.value}
                      className={clsx(
                        'flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-gray-700',
                        disableUncheck ? 'opacity-60 cursor-not-allowed' : 'hover:bg-gray-50 cursor-pointer',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span className={clsx('h-2 w-2 rounded-full', stage.dotClass)} />
                        <span>{stage.label}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={isVisible}
                        disabled={disableUncheck}
                        onChange={() => toggleStageVisibility(stage.value)}
                        className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                    </label>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50/70 px-4 py-2.5">
            <button
              type="button"
              onClick={resetDefaults}
              disabled={!customized}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset defaults
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-bold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
