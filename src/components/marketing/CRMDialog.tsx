import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function CRMDialog({
  title,
  onClose,
  children,
  drawer = false,
  busy = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  drawer?: boolean
  busy?: boolean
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
      aria-label={title}
      className={`crm-dialog ${drawer ? 'crm-drawer' : ''}`}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          const rect = event.currentTarget.getBoundingClientRect()
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose()
        }
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          className="crm-icon"
          aria-label={`Close ${title}`}
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="crm-dialog-body">{children}</div>
    </dialog>
  )
}
