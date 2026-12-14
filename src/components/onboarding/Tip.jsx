import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../context/AuthContext'
import {
  ownerKey, readOnboarding, subscribe, onboardingVersion, markTipSeen, setTipsOff,
} from '../../lib/onboarding'
import { TIP_BUTTON, TIP_OFF_BUTTON, TIP_LABEL } from '../../lib/tips'
import '../../styles/onboarding.css'

// A one-time tip: a small popover with one short sentence and "Got it",
// pointing at the element that carries data-tip="<id>". A page needs that
// one attribute and nothing else; OnboardingHost mounts the Tip.
//
// It is not a dialog: it takes no focus and blocks nothing. It follows its
// anchor while the page scrolls, steps aside while the anchor is out of
// view or a dialog is open, and is announced politely to screen readers.
// Escape (with focus in the tip) and "Got it" dismiss it for good.

const GAP = 10        // between the anchor and the tip
const EDGE = 12       // the least distance from the window's edge
const ARROW_INSET = 18

// A page may carry the same data-tip on many elements (every card in the
// feed has a heart). The tip points at the first one that is on screen,
// otherwise the first that takes up room.
export function anchorFor(id) {
  if (typeof document === 'undefined' || !id) return null
  let all
  try { all = [...document.querySelectorAll(`[data-tip="${id}"]`)] } catch { return null }
  let fallback = null
  for (const el of all) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    if (r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth) return el
    fallback = fallback || el
  }
  return fallback || all[0] || null
}

// Is a dialog or sheet open? Tips and the tour wait for it to close.
export function dialogOpen() {
  if (typeof document === 'undefined') return false
  return Boolean(document.querySelector('[aria-modal="true"], .sheet-scrim'))
}

// The anchor is on the page and takes up room (not display: none).
export function anchorReady(id) {
  const el = anchorFor(id)
  if (!el) return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

// Where the tip goes for this anchor box. Pure, so it can be reasoned about:
// under the anchor when there is room, otherwise above it; never past the
// window's edge; null when the anchor is out of view or nothing fits.
export function placeTip(anchor, tip, view, { top = 0, bottom = 0 } = {}) {
  const inView = anchor.bottom > top && anchor.top < view.height - bottom && anchor.right > 0 && anchor.left < view.width
  if (!inView || anchor.width <= 0 || anchor.height <= 0) return null
  const center = anchor.left + anchor.width / 2
  const left = Math.max(EDGE, Math.min(center - tip.width / 2, view.width - tip.width - EDGE))
  const arrow = Math.max(ARROW_INSET, Math.min(center - left, tip.width - ARROW_INSET))
  const below = anchor.bottom + GAP
  if (below + tip.height <= view.height - bottom - EDGE) return { side: 'below', top: below, left, arrow }
  const above = anchor.top - GAP - tip.height
  if (above >= top + EDGE) return { side: 'above', top: above, left, arrow }
  return null
}

// The state of one tip for the signed-in person. For a page that wants to
// draw its own hint instead of the popover:
//   const tip = useTip('feed-heart')
//   {tip.show && <p>... <button onClick={tip.dismiss}>Got it</button></p>}
// `show` is true only for a signed-in person who has finished (or skipped)
// the welcome tour, has tips on and has not dismissed this one.
export function useTip(id) {
  const { user } = useAuth()
  useSyncExternalStore(subscribe, onboardingVersion, onboardingVersion)
  const owner = ownerKey(user?.id)
  const state = readOnboarding(owner)
  const show = Boolean(user) && Boolean(id) && state.tour !== null && !state.tipsOff && !state.tips[id]
  const dismiss = useCallback(() => { markTipSeen(owner, id) }, [owner, id])
  const turnOff = useCallback(() => { setTipsOff(owner, true) }, [owner])
  return { show, dismiss, turnOff }
}

export default function Tip({ id, text, paused = false, onDismiss, onTurnOff }) {
  const box = useRef(null)
  const [spot, setSpot] = useState(null)
  const frame = useRef(0)

  const measure = useCallback(() => {
    const el = anchorFor(id)
    const node = box.current
    if (!el || !node || paused || dialogOpen()) { setSpot(null); return }
    // The phone tab bar and a page's own bottom bar: keep clear of them.
    const bar = document.querySelector('.app-shell [data-tabbar], .app-shell .tabbar')
    const shell = document.querySelector('.app-shell')
    const pageBar = shell ? parseFloat(getComputedStyle(shell).getPropertyValue('--page-bar-h')) || 0 : 0
    const bottom = (bar ? bar.getBoundingClientRect().height : 0) + pageBar
    const next = placeTip(
      el.getBoundingClientRect(),
      { width: node.offsetWidth, height: node.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      { bottom },
    )
    setSpot(prev => (prev && next && prev.side === next.side && prev.top === next.top && prev.left === next.left && prev.arrow === next.arrow) ? prev : next)
  }, [id, paused])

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
    return () => {
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      watcher?.disconnect()
      cancelAnimationFrame(frame.current)
    }
  }, [schedule])

  function close(how) {
    // Hand the keyboard back to the thing the tip was pointing at.
    if (box.current?.contains(document.activeElement)) anchorFor(id)?.focus?.({ preventScroll: true })
    if (how === 'off') onTurnOff?.(id)
    else onDismiss?.(id)
  }

  if (typeof document === 'undefined') return null
  // Kept in the page while hidden so it can be measured; `hidden` takes it
  // out of view, out of the tab order and away from screen readers.
  const style = spot ? { top: spot.top, left: spot.left } : { top: 0, left: 0, visibility: 'hidden', pointerEvents: 'none' }
  return createPortal(
    <div
      ref={box} className={'ob-tip ' + (spot?.side === 'above' ? 'is-above' : 'is-below')} style={style}
      role="group" aria-label={TIP_LABEL} aria-hidden={spot ? undefined : 'true'} data-tip-for={id}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close('dismiss') } }}
    >
      <span className="ob-tip-arrow" style={{ left: spot?.arrow ?? ARROW_INSET }} aria-hidden="true" />
      <p className="ob-tip-text">{text}</p>
      <span className="sr-only" role="status">{spot ? `${TIP_LABEL}: ${text}` : ''}</span>
      <div className="ob-tip-actions">
        <button type="button" className="ob-tip-btn ob-tip-off" tabIndex={spot ? 0 : -1} onClick={() => close('off')}>{TIP_OFF_BUTTON}</button>
        <button type="button" className="ob-tip-btn ob-tip-ok" tabIndex={spot ? 0 : -1} onClick={() => close('dismiss')}>{TIP_BUTTON}</button>
      </div>
    </div>,
    document.body,
  )
}
