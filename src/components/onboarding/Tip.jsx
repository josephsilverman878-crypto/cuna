import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TIP_BUTTON, TIP_OFF_BUTTON, TIP_LABEL } from '../../lib/tips'
import { placeTip, OVERLAY_SELECTOR, TIP_ARROW_INSET } from '../../lib/tipPlace'
import '../../styles/onboarding.css'

// A one-time tip: a small popover with one short sentence and "Got it",
// pointing at the element that carries data-tip="<id>". A page needs that
// one attribute and nothing else; OnboardingHost mounts the Tip.
//
// It is not a dialog: it takes no focus and blocks nothing. It follows its
// anchor while the page scrolls, steps aside while the anchor is out of
// view, covered, or a dialog is open, and is announced politely to screen
// readers. "Got it", Escape (with focus in the tip) and using the thing it
// points at all dismiss it for good.

// Is this element the top thing at its own centre? False when it is off
// screen, or under a sticky header, a menu's click-away layer or a scrim.
export function onTop(el) {
  if (typeof document === 'undefined' || !el) return false
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return false
  const x = r.left + r.width / 2
  const y = r.top + r.height / 2
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false
  const top = document.elementFromPoint(x, y)
  return Boolean(top) && (el.contains(top) || top.contains(el))
}

// A page may carry the same data-tip on many elements (every card in the
// feed has a heart). The tip points at the first one that is on screen with
// nothing over it, otherwise the first that takes up room.
export function anchorFor(id) {
  if (typeof document === 'undefined' || !id) return null
  let all
  try { all = [...document.querySelectorAll(`[data-tip="${id}"]`)] } catch { return null }
  let fallback = null
  for (const el of all) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    if (r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth && onTop(el)) return el
    fallback = fallback || el
  }
  return fallback || all[0] || null
}

// Is something lying over the whole page? Many of today's overlays carry no
// role and no class (the tour request, the photo viewer, a menu's click-away
// layer); what they share is a fixed layer the size of the window. Looks at
// the middle of the window and walks up from whatever is there.
function pageCovered() {
  const w = window.innerWidth
  const h = window.innerHeight
  let el = document.elementFromPoint(w / 2, h / 2)
  while (el && el !== document.body && el !== document.documentElement) {
    if (getComputedStyle(el).position === 'fixed') {
      const r = el.getBoundingClientRect()
      if (r.width >= w * 0.95 && r.height >= h * 0.95) return true
    }
    el = el.parentElement
  }
  return false
}

// Is a dialog, sheet, drawer or other overlay open? Tips and the tour wait
// for it to close.
export function dialogOpen() {
  if (typeof document === 'undefined') return false
  try { return Boolean(document.querySelector(OVERLAY_SELECTOR)) || pageCovered() } catch { return false }
}

// The anchor is on the page and takes up room (not display: none). It may
// still be off screen or covered: the tip is chosen, and shows itself once
// its anchor is in view with nothing over it.
export function anchorReady(id) {
  const el = anchorFor(id)
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

export default function Tip({ id, text, side, paused = false, onDismiss, onTurnOff }) {
  const box = useRef(null)
  const [spot, setSpot] = useState(null)
  const frame = useRef(0)

  const measure = useCallback(() => {
    const el = anchorFor(id)
    const node = box.current
    if (!el || !node || paused || dialogOpen() || !onTop(el)) { setSpot(null); return }
    // The phone tab bar and a page's own bottom bar: keep clear of them.
    const bar = document.querySelector('.app-shell [data-tabbar], .app-shell .tabbar')
    const shell = document.querySelector('.app-shell')
    const pageBar = shell ? parseFloat(getComputedStyle(shell).getPropertyValue('--page-bar-h')) || 0 : 0
    const bottom = (bar ? bar.getBoundingClientRect().height : 0) + pageBar
    const next = placeTip(
      el.getBoundingClientRect(),
      { width: node.offsetWidth, height: node.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      { bottom, side },
    )
    setSpot(prev => (prev && next && prev.side === next.side && prev.top === next.top && prev.left === next.left && prev.arrow === next.arrow) ? prev : next)
  }, [id, paused, side])

  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(measure)
  }, [measure])

  useLayoutEffect(() => { measure() }, [measure, text])

  useEffect(() => {
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    const watcher = typeof MutationObserver !== 'undefined' ? new MutationObserver(schedule) : null
    watcher?.observe(document.body, { childList: true, subtree: true })
    // The page can also move its anchor with no element added or removed (a
    // line of text that arrives, a font that loads): the page's height
    // changes, and the tip is placed again instead of staying where it was.
    const sizer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    sizer?.observe(document.body)
    return () => {
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      watcher?.disconnect()
      sizer?.disconnect()
      cancelAnimationFrame(frame.current)
    }
  }, [schedule])

  // Using the thing the tip points at is as good as "Got it": the tip goes
  // for good, and it is out of the way of the menu that thing may open.
  // One listener on the page, so it works for every element with this id.
  useEffect(() => {
    const onUse = (e) => {
      const t = e.target
      let hit = false
      try { hit = Boolean(t && t.closest && t.closest(`[data-tip="${id}"]`)) } catch { hit = false }
      if (hit) onDismiss?.(id)
    }
    document.addEventListener('click', onUse, true)
    return () => document.removeEventListener('click', onUse, true)
  }, [id, onDismiss])

  // Screen readers: the words go into a live region that is always on the
  // page, one moment after the tip appears, so the change is announced.
  const shown = Boolean(spot)
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!shown) { setSaid(''); return }
    const timer = setTimeout(() => setSaid(`${TIP_LABEL}: ${text}`), 150)
    return () => clearTimeout(timer)
  }, [shown, text])

  function close(how) {
    // Hand the keyboard back to the thing the tip was pointing at.
    if (box.current?.contains(document.activeElement)) anchorFor(id)?.focus?.({ preventScroll: true })
    if (how === 'off') onTurnOff?.(id)
    else onDismiss?.(id)
  }

  if (typeof document === 'undefined') return null
  // Kept in the page while hidden so it can be measured: out of view, out
  // of the tab order and away from screen readers until it has a place.
  const style = spot ? { top: spot.top, left: spot.left } : { top: 0, left: 0, visibility: 'hidden', pointerEvents: 'none' }
  return createPortal(
    <>
      <div
        ref={box} className={'ob-tip ' + (spot?.side === 'above' ? 'is-above' : 'is-below')} style={style}
        role="group" aria-label={TIP_LABEL} aria-hidden={spot ? undefined : 'true'} data-tip-for={id}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close('dismiss') } }}
      >
        <span className="ob-tip-arrow" style={{ left: spot?.arrow ?? TIP_ARROW_INSET }} aria-hidden="true" />
        <p className="ob-tip-text">{text}</p>
        <div className="ob-tip-actions">
          <button type="button" className="ob-tip-btn ob-tip-off" tabIndex={spot ? 0 : -1} onClick={() => close('off')}>{TIP_OFF_BUTTON}</button>
          <button type="button" className="ob-tip-btn ob-tip-ok" tabIndex={spot ? 0 : -1} onClick={() => close('dismiss')}>{TIP_BUTTON}</button>
        </div>
      </div>
      <span className="sr-only" role="status">{said}</span>
    </>,
    document.body,
  )
}
