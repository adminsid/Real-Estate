import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
export function ListingDialog({
  title,
  onClose,
  busy = false,
  children,
  wide = false,
}: {
  title: string
  onClose: () => void
  busy?: boolean
  children: ReactNode
  wide?: boolean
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
      className={`listing-dialog ${wide ? 'listing-dialog-wide' : ''}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          className="listing-icon"
          aria-label={`Close ${title}`}
          onClick={onClose}
          disabled={busy}
        >
          <X size={20} />
        </button>
      </header>
      <div className="listing-dialog-body">{children}</div>
    </dialog>
  )
}
