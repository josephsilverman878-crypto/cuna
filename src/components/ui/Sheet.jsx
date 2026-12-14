import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import IconButton from './IconButton'

// A sheet: slides up from the bottom on a phone, a centered dialog on a
// desktop. While open it keeps the keyboard inside it, closes on Escape or a
// press outside it, and hands focus back to where it was when it closes.
// Sheets can stack (a ConfirmDialog over a Sheet). Only the top one answers
// Escape and Tab, and the page behind scrolls again only when the last one
// has closed.
const openSheets = []
let scrollBefore = ''

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Sheet({
  open, onClose, title, children, footer, size = 'md', role = 'dialog',
  hideTitle = false, dismissable = true, initialFocusRef, describedById, className = '',
}) {
  if (import.meta.env.DEV && open && !title) console.error('Sheet needs a title (it names the dialog). Use hideTitle to keep it for screen readers only.')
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
    const me = {}
    if (openSheets.length === 0) {
      scrollBefore = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    openSheets.push(me)

    const onKey = (e) => {
      if (openSheets[openSheets.length - 1] !== me) return
      if (e.key === 'Escape') {
        // An open Menu inside the sheet closes first; it handles its own Escape.
        if (e.target?.closest?.('[role="menu"]')) return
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
      const at = openSheets.indexOf(me)
      if (at >= 0) openSheets.splice(at, 1)
      if (openSheets.length === 0) document.body.style.overflow = scrollBefore
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus({ preventScroll: true })
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <div className="sheet-scrim" onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose?.() }}>
      <div
        ref={panel} tabIndex={-1} role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={describedById}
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
