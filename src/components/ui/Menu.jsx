import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, MoreHorizontal } from 'lucide-react'

// A button that opens a short list of actions.
//   <Menu label="Options for this chat" items={[
//     { label: 'Rename', icon: Pencil, onSelect: rename },
//     { label: 'Delete', icon: Trash2, danger: true, onSelect: askDelete },
//   ]} />
// A list to choose one from (sort order, a status): give every item
// `checked` (true or false). The chosen one shows a tick and is announced
// as chosen; the others keep their words lined up with it.
//     { label: 'Newest', checked: true, onSelect: ... }
// `{ separator: true }` draws a thin line between two groups of items.
// By default the button is a "..." icon and `label` is its accessible name.
// Pass `text` for a button with words on it. Escape closes and returns
// focus; the arrow keys, Home and End move; a press outside closes.
// The list opens under the button, lined up with its `align` edge ('end',
// the default, or 'start'). If that would put part of it past the window's
// edge (a button at the left of a phone with align 'end'), it lines up with
// the button's other edge instead.
const EDGE = 8
export default function Menu({ label, items = [], icon: Icon = MoreHorizontal, text, align = 'end', up = false, buttonClassName, className = '' }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const button = useRef(null)
  const list = useRef(null)
  const menuId = useId()
  const shown = items.filter(Boolean)
  const [side, setSide] = useState(align)

  // Before the open list is painted: does it fit on the asked-for side?
  useLayoutEffect(() => {
    if (!open) { setSide(align); return }
    const b = button.current?.getBoundingClientRect()
    const w = list.current?.offsetWidth
    if (!b || !w) return
    const room = document.documentElement.clientWidth
    const fitsEnd = b.right - w >= EDGE
    const fitsStart = b.left + w <= room - EDGE
    if (align === 'end' && !fitsEnd && fitsStart) setSide('start')
    else if (align === 'start' && !fitsStart && fitsEnd) setSide('end')
    else setSide(align)
  }, [open, align])

  const close = (refocus) => { setOpen(false); if (refocus) button.current?.focus() }
  const enabled = () => [...(list.current?.querySelectorAll('[role^="menuitem"]:not(:disabled)') || [])]

  useEffect(() => {
    if (!open) return
    enabled()[0]?.focus()
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  const onKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' && e.target === button.current) { e.preventDefault(); setOpen(true) }
      return
    }
    const els = enabled()
    const i = els.indexOf(document.activeElement)
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); els[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); els[els.length - 1]?.focus() }
    else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div ref={wrap} className={('menu-wrap ' + className).trim()} onKeyDown={onKeyDown}>
      <button
        ref={button} type="button"
        className={buttonClassName || (text ? 'btn-text' : 'btn-icon')}
        aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} aria-controls={open ? menuId : undefined}
        aria-label={text ? undefined : label} title={text ? undefined : label}
        onClick={() => setOpen(o => !o)}
      >
        {Icon && <Icon size={text ? 16 : 20} aria-hidden="true" />}{text}
      </button>
      {open && (
        <div ref={list} id={menuId} role="menu" aria-label={label} className={['menu', side === 'start' ? 'menu-start' : 'menu-end', up && 'menu-up'].filter(Boolean).join(' ')}>
          {shown.map((it, i) => it.separator ? (
            <div key={it.key || 'sep-' + i} role="separator" className="menu-sep" />
          ) : (
            <button
              key={it.key || it.label || i} type="button" tabIndex={-1}
              role={typeof it.checked === 'boolean' ? 'menuitemradio' : 'menuitem'}
              aria-checked={typeof it.checked === 'boolean' ? (it.checked ? 'true' : 'false') : undefined}
              className={'menu-item' + (it.danger ? ' is-danger' : '')} disabled={it.disabled}
              onClick={() => { close(true); it.onSelect?.() }}
            >
              {typeof it.checked === 'boolean'
                ? (it.checked ? <Check size={16} aria-hidden="true" /> : <span className="menu-tick-gap" aria-hidden="true" />)
                : it.icon && <it.icon size={16} aria-hidden="true" />}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
