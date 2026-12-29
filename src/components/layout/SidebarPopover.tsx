import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

export function SidebarPopover({ id, label, anchor, onClose, children }: {
  id: string; label: string; anchor: RefObject<HTMLButtonElement>; onClose: () => void; children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({left: 0, top: 0})
  useLayoutEffect(() => {
    function place() {
      const rect = anchor.current?.getBoundingClientRect()
      const height = panel.current?.offsetHeight || 0
      if (rect) setPosition({left: Math.max(8, Math.min(rect.right + 10, window.innerWidth - 256)), top: Math.max(8, Math.min(rect.top, window.innerHeight - height - 8))})
    }
    place()
    panel.current?.querySelector<HTMLElement>('a,button')?.focus()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchor])
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (!panel.current?.contains(event.target as Node) && !anchor.current?.contains(event.target as Node)) onClose()
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); anchor.current?.focus() }
    }
    function focusOutside(event: FocusEvent) {
      if (!panel.current?.contains(event.target as Node) && !anchor.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', keydown)
    document.addEventListener('focusin', focusOutside)
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', keydown); document.removeEventListener('focusin', focusOutside) }
  }, [anchor, onClose])
  return createPortal(<div ref={panel} id={id} role="region" aria-label={label} onClick={event => { if (event.target instanceof Element && event.target.closest('a')) onClose() }} className="fixed z-[100] w-60 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-xl border border-white/20 bg-brand-navy p-2 text-white shadow-xl" style={position}>
    <p className="px-3 pb-2 pt-1 text-xs font-semibold text-white/70">{label}</p>
    {children}
  </div>, document.body)
}
