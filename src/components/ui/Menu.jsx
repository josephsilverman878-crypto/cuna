import { useEffect, useId, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'

// A button that opens a short list of actions.
//   <Menu label="Options for this chat" items={[
//     { label: 'Rename', icon: Pencil, onSelect: rename },
//     { label: 'Delete', icon: Trash2, danger: true, onSelect: askDelete },
//   ]} />
// By default the button is a "..." icon and `label` is its accessible name.
// Pass `text` for a button with words on it. Escape closes and returns
// focus; the arrow keys, Home and End move; a press outside closes.
// `tip` puts data-tip="<id>" on the button, so a one-time tip can point at
// the menu (src/lib/tips.js).
export default function Menu({ label, items = [], icon: Icon = MoreHorizontal, text, align = 'end', up = false, buttonClassName, className = '', tip }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const button = useRef(null)
  const list = useRef(null)
  const menuId = useId()
  const shown = items.filter(Boolean)

  const close = (refocus) => { setOpen(false); if (refocus) button.current?.focus() }
  const enabled = () => [...(list.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') || [])]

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
        data-tip={tip}
        onClick={() => setOpen(o => !o)}
      >
        {Icon && <Icon size={text ? 16 : 20} aria-hidden="true" />}{text}
      </button>
      {open && (
        <div ref={list} id={menuId} role="menu" aria-label={label} className={['menu', align === 'start' ? 'menu-start' : 'menu-end', up && 'menu-up'].filter(Boolean).join(' ')}>
          {shown.map((it, i) => (
            <button
              key={it.key || it.label || i} type="button" role="menuitem" tabIndex={-1}
              className={'menu-item' + (it.danger ? ' is-danger' : '')} disabled={it.disabled}
              onClick={() => { close(true); it.onSelect?.() }}
            >
              {it.icon && <it.icon size={16} aria-hidden="true" />}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
