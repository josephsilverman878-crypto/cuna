import { useCallback, useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { PageHeader, useBottomBarRef } from '../shell'
import { ConfirmDialog, prefersReducedMotion } from '../ui'
import { useLeaveGuard } from './useLeaveGuard'
import '../../styles/pages/post.css'

// Scrolls to one part of the form and puts the keyboard on its heading.
export function jumpToSection(id) {
  const group = document.getElementById(`pl-${id}`)
  if (!group) return
  group.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  document.getElementById(`pl-${id}-title`)?.focus({ preventScroll: true })
}

// Which part is on screen, for the section list.
function useCurrentSection(ids) {
  const [current, setCurrent] = useState(ids[0])
  const key = ids.join(',')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const seen = new Map()
    const watcher = new IntersectionObserver((entries) => {
      entries.forEach(en => seen.set(en.target.id.replace(/^pl-/, ''), en.isIntersecting))
      const first = ids.find(id => seen.get(id))
      if (first) setCurrent(first)
    }, { rootMargin: '-25% 0px -60% 0px' })
    ids.forEach(id => { const el = document.getElementById(`pl-${id}`); if (el) watcher.observe(el) })
    return () => watcher.disconnect()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return [current, setCurrent]
}

// The frame of Post listing and Edit listing: the page header, the section
// list (which part is ready, which one you are in), the form, and the action
// bar along the bottom. Every part of the form is on the page at once; the
// list only jumps between them.
//   sections: [{ id, label, done, marked }]   marked = holds fields filled from notes
//   bar: { text, children }                   children = the buttons
//   dirty: there is unsaved work, so leaving asks first (useLeaveGuard)
//   leaveMessage: what is lost, in one or two plain sentences
export default function FormShell({ title, subtitle, sections, bar, dirty = false, leaveMessage, children }) {
  const barRef = useBottomBarRef()
  const guard = useLeaveGuard(dirty, '/dashboard')
  const [current, setCurrent] = useCurrentSection(sections.map(s => s.id))
  const done = sections.filter(s => s.done).length
  const jump = useCallback((id) => { setCurrent(id); jumpToSection(id) }, [setCurrent])
  return (
    <div className="pl-page">
      <PageHeader title={title} subtitle={subtitle} fallback="/dashboard" onBack={guard.onBack} />
      <div className="pl-layout">
        <nav className="pl-nav" aria-label="Parts of this form">
          <ol className="pl-nav-list">
            {sections.map((s, i) => (
              <li key={s.id}>
                <button type="button" className={'pl-nav-item' + (s.done ? ' is-done' : '')}
                  aria-current={s.id === current ? 'step' : undefined} onClick={() => jump(s.id)}>
                  <span className="pl-nav-mark" aria-hidden="true">{s.done ? <Check size={15} /> : i + 1}</span>
                  <span>{s.label}</span>
                  {s.marked && <span className="pl-nav-dot" title="Has fields filled from your notes" />}
                  <span className="sr-only">{s.done ? ' (ready)' : ' (not finished)'}{s.marked ? ', has fields filled from your notes' : ''}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="pl-nav-count">{done} of {sections.length} parts ready</p>
          <div className={`pl-nav-meter is-${Math.round((done / sections.length) * 6)}`} aria-hidden="true"><span /></div>
        </nav>
        <div className="pl-main">{children}</div>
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
