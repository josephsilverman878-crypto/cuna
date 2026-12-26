import { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

// A button that opens a small panel of fields under it (a filter of the
// search bar: Price, Beds / baths ...).
//   <Popover label="Price" text="Up to $4,500" active
//            onOpen={copyToDraft} onDone={commit} onCancel={dropDraft} onReset={clearDraft}>
//     ...the fields...
//   </Popover>
// `label` names the filter and the dialog. `text` is what the button reads
// (the label when left out); `active` marks a filter that is on.
//
// The host keeps a draft: onOpen when the panel opens, onDone to commit,
// onCancel to drop it. "Done", a press outside the panel, a press on the
// button again and Tab leaving the panel all call onDone; if it returns
// false (the fields hold an error) the panel stays open. Escape calls
// onCancel and closes. "Reset" calls onReset and leaves the panel open (no
// onReset, no Reset button). Only one Popover is open at a time.
//
// Focus goes to the first field when it opens, and back to the button on
// Done and on Escape. ref: { open(), close(), focus() }; close() closes
// without calling onDone or onCancel.
const EDGE = 12
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
// The one that is open now: { finish() -> true when it closed }.
let openOne = null

const Popover = forwardRef(function Popover(
  { label, text, active = false, onOpen, onDone, onCancel, onReset, align = 'start', width = 'md', className = '', children }, ref) {
  const [open, setOpen] = useState(false)
  const [side, setSide] = useState(align)
  const wrap = useRef(null)
  const button = useRef(null)
  const panel = useRef(null)
  const panelId = useId()
  const me = useRef({ finish: null })
  // Open or not, known at once (a press outside and the blur it causes can
  // arrive before the next render), so onDone is never called twice.
  const live = useRef(false)
  // A press outside has just been answered; the blur it causes is the same press.
  const pressed = useRef(false)
  const calls = useRef({})
  calls.current = { onOpen, onDone, onCancel }

  const close = (refocus) => {
    live.current = false
    if (openOne === me.current) openOne = null
    setOpen(false)
    if (refocus) button.current?.focus()
  }
  // Commit and close. Stays open when the host says the draft cannot be used.
  const finish = (refocus) => {
    if (!live.current) return true
    if (calls.current.onDone?.() === false) return false
    close(refocus)
    return true
  }
  const cancel = () => { calls.current.onCancel?.(); close(true) }
  const show = () => {
    if (live.current) return
    if (openOne && openOne !== me.current && !openOne.finish()) return
    calls.current.onOpen?.()
    setSide(align)
    live.current = true
    openOne = me.current
    setOpen(true)
  }
  me.current.finish = () => finish(false)

  useImperativeHandle(ref, () => ({
    open: () => show(),
    close: () => close(false),
    focus: () => button.current?.focus(),
  }))

  // The panel opens under its button. If that runs it off the screen, it
  // hangs from the button's other edge instead.
  useLayoutEffect(() => {
    if (!open || !panel.current || !wrap.current) return
    const box = panel.current.getBoundingClientRect()
    const at = wrap.current.getBoundingClientRect()
    const view = document.documentElement.clientWidth
    if (side === 'start' && box.right > view - EDGE && at.right - box.width >= EDGE) setSide('end')
    else if (side === 'end' && box.left < EDGE && at.left + box.width <= view - EDGE) setSide('start')
  }, [open, side])

  useEffect(() => {
    if (!open) return
    const first = panel.current?.querySelector('[data-autofocus]') || panel.current?.querySelector('.pop-body ' + FOCUSABLE.split(', ').join(', .pop-body ')) || panel.current
    first?.focus({ preventScroll: true })
    const away = (e) => {
      if (wrap.current?.contains(e.target)) return
      pressed.current = true
      setTimeout(() => { pressed.current = false }, 0)
      finish(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Taken off the page while open: it is no longer the open one.
  useEffect(() => () => { if (openOne === me.current) openOne = null }, [])

  const onKeyDown = (e) => {
    if (live.current && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() }
  }
  // Tab (or a click on another control) took focus out of the panel.
  const onBlur = (e) => {
    if (!live.current || pressed.current || !e.relatedTarget || wrap.current?.contains(e.relatedTarget)) return
    finish(false)
  }

  const shown = text || label
  return (
    <div ref={wrap} className={('pop-wrap ' + className).trim()} onKeyDown={onKeyDown} onBlur={onBlur}>
      <button
        ref={button} type="button"
        className={'btn-secondary btn-neutral btn-sm pop-btn' + (active ? ' is-on' : '')}
        aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'} aria-controls={open ? panelId : undefined}
        aria-label={shown !== label ? `${label}: ${shown}` : undefined}
        onClick={() => (live.current ? finish(true) : show())}
      >
        <span className="pop-btn-text" title={shown}>{shown}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={panel} id={panelId} role="dialog" aria-label={label} tabIndex={-1}
          className={['pop-panel', side === 'end' ? 'pop-end' : 'pop-start', width === 'lg' && 'pop-lg'].filter(Boolean).join(' ')}
        >
          <div className="pop-body">{children}</div>
          <div className="pop-foot">
            {onReset && <button type="button" className="btn-text btn-sm" onClick={() => onReset()}>Reset</button>}
            <button type="button" className="btn-primary btn-sm pop-done" onClick={() => finish(true)}>Done</button>
          </div>
        </div>
      )}
    </div>
  )
})

export default Popover
