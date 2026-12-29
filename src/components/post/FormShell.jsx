import { useCallback, useRef, useState } from 'react'
import { PageHeader, useBottomBarRef } from '../shell'
import { ConfirmDialog, prefersReducedMotion } from '../ui'
import { useLeaveGuard } from './useLeaveGuard'
import '../../styles/pages/post.css'

// Scrolls to one part of the form (or the block under the parts) and puts
// the keyboard on its heading. A part is opened first by useParts().jump().
export function jumpToSection(id) {
  const group = document.getElementById(`pl-${id}`)
  if (!group) return
  group.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  document.getElementById(`pl-${id}-title`)?.focus({ preventScroll: true })
}

// The frame of Post your Cuna and Edit Cuna: the page header, the parts of
// the form, the summary beside them (under them on a phone), whatever comes
// last before the main button, and the action bar along the bottom.
//   children: the notes on top and the parts (src/components/post/Parts.jsx)
//   rail: the "Your Cuna so far" summary
//   last: what comes after the parts (the checkup, the fair housing box)
//   bar: { text, children }                   children = the buttons
//   dirty: there is unsaved work, so leaving asks first (useLeaveGuard)
//   leaveMessage: what is lost, in one or two plain sentences
// The summary sits beside the parts only when the page itself is wide enough
// (the sidebar takes room the window's width does not show), so the page is
// measured, not the window.
const WIDE_AT = 1000
function useWide() {
  const [wide, setWide] = useState(false)
  const watcher = useRef(null)
  const ref = useCallback((node) => {
    watcher.current?.disconnect()
    watcher.current = null
    if (!node || typeof ResizeObserver === 'undefined') return
    const measure = () => setWide(node.getBoundingClientRect().width >= WIDE_AT)
    measure()
    watcher.current = new ResizeObserver(measure)
    watcher.current.observe(node)
  }, [])
  return [wide, ref]
}

export default function FormShell({ title, subtitle, bar, dirty = false, leaveMessage, rail, last, children }) {
  const barRef = useBottomBarRef()
  const guard = useLeaveGuard(dirty, '/dashboard')
  const [wide, pageRef] = useWide()
  return (
    <div className={'pl-page' + (wide ? ' is-wide' : '')} ref={pageRef}>
      <PageHeader title={title} subtitle={subtitle} fallback="/dashboard" onBack={guard.onBack} />
      <div className="pl-layout">
        <div className="pl-main">{children}</div>
        {rail && <aside className="pl-rail" aria-labelledby="pl-summary-title">{rail}</aside>}
        {last && <div className="pl-last">{last}</div>}
      </div>
      <div className="pl-bar" ref={barRef}>
        <div className="pl-bar-in">
          <div className="pl-bar-text" role="status" aria-live="polite">{bar.text}</div>
          <div className="pl-bar-btns">{bar.children}</div>
        </div>
      </div>
      <ConfirmDialog
        open={guard.asking} title="Leave this page?" message={leaveMessage || 'Your changes are not saved yet.'}
        confirmLabel="Leave" cancelLabel="Stay here" danger={false} onCancel={guard.stay} onConfirm={guard.leave}
      />
    </div>
  )
}
