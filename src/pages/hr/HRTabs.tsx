import { useRef } from 'react'

export function HRTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  panelId,
  drawer = false,
}: {
  options: ReadonlyArray<readonly [T, string]>
  value: T
  onChange: (value: T) => void
  label: string
  panelId: string
  drawer?: boolean
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  return (
    <div
      className={`hr-tabs ${drawer ? 'hr-drawer-tabs' : ''}`}
      role="tablist"
      aria-label={label}
      onKeyDown={(event) => {
        const current = options.findIndex(([id]) => id === value)
        const next =
          event.key === 'ArrowRight'
            ? (current + 1) % options.length
            : event.key === 'ArrowLeft'
              ? (current + options.length - 1) % options.length
              : event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? options.length - 1
                  : null
        if (next === null) return
        event.preventDefault()
        onChange(options[next][0])
        buttons.current[next]?.focus()
      }}
    >
      {options.map(([id, text], index) => (
        <button
          key={id}
          id={`${panelId}-${id}`}
          ref={(element) => {
            buttons.current[index] = element
          }}
          role="tab"
          aria-controls={panelId}
          tabIndex={value === id ? 0 : -1}
          aria-selected={value === id}
          onClick={() => onChange(id)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
