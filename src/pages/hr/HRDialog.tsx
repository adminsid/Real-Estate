import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
export function HRDialog({
  title,
  onClose,
  busy = false,
  drawer = false,
  children,
}: {
  title: string
  onClose: () => void
  busy?: boolean
  drawer?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={`hr-dialog ${drawer ? 'hr-dialog-drawer' : ''}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          className="hr-icon-button"
          onClick={onClose}
          disabled={busy}
          aria-label={`Close ${title}`}
        >
          <X size={20} />
        </button>
      </header>
      <div className="hr-dialog-content">{children}</div>
    </dialog>
  )
}
