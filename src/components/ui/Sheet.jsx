import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import IconButton from './IconButton'

// A sheet: slides up from the bottom on a phone, a centered dialog on a
// desktop. While open it keeps the keyboard inside it, closes on Escape or a
// press outside it, and hands focus back to where it was when it closes.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Sheet({
  open, onClose, title, children, footer, size = 'md', role = 'dialog',
  hideTitle = false, dismissable = true, initialFocusRef, className = '',
}) {
  const panel = useRef(null)
  const titleId = useId()
  const closeRef = useRef(onClose)
  const dismissRef = useRef(dismissable)
  closeRef.current = onClose
  dismissRef.current = dismissable

  useEffect(() => {
    if (!open) return
    const before = document.activeElement
    const node = panel.current
    const first = initialFocusRef?.current || node?.querySelector('[data-autofocus]') || node?.querySelector('.sheet-body ' + FOCUSABLE.split(', ').join(', .sheet-body ')) || node?.querySelector(FOCUSABLE) || node
    first?.focus({ preventScroll: true })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (dismissRef.current) { e.stopPropagation(); closeRef.current?.() }
        return
      }
      if (e.key !== 'Tab' || !node) return
      const items = [...node.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length > 0)
      if (items.length === 0) { e.preventDefault(); node.focus(); return }
      const head = items[0]
      const tail = items[items.length - 1]
      const at = document.activeElement
      if (e.shiftKey && (at === head || !node.contains(at))) { e.preventDefault(); tail.focus() }
      else if (!e.shiftKey && (at === tail || !node.contains(at))) { e.preventDefault(); head.focus() }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus({ preventScroll: true })
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <div className="sheet-scrim" onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose?.() }}>
      <div
        ref={panel} tabIndex={-1} role={role} aria-modal="true" aria-labelledby={titleId}
        className={['sheet', size !== 'md' && `sheet-${size}`, className].filter(Boolean).join(' ')}
      >
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id={titleId} className={hideTitle ? 'sr-only' : 'sheet-title'}>{title}</h2>
          {dismissable && <IconButton label="Close" icon={X} onClick={() => onClose?.()} />}
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
