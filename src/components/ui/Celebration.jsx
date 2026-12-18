import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'

// A quiet mark for a "first" (first saved home, first tour request, first
// listing posted): one small check in a circle that fades in and out in
// about a second. No confetti. Nothing at all when the person asked for
// less motion. It never blocks a press and is hidden from screen readers
// (the page's own toast or done screen says what happened).
//   const [party, setParty] = useState(false)
//   if (markFirst(user.id, 'first_save')) setParty(true)
//   <Celebration active={party} onDone={() => setParty(false)} />
const LIFE_MS = 1100

export function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

export default function Celebration({ active = false, onDone }) {
  const [showing, setShowing] = useState(false)
  useEffect(() => {
    if (!active) return
    if (prefersReducedMotion()) { onDone?.(); return }
    setShowing(true)
    const timer = setTimeout(() => { setShowing(false); onDone?.() }, LIFE_MS)
    return () => { clearTimeout(timer); setShowing(false) }
  }, [active]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!showing) return null
  return (
    <div className="celebrate" aria-hidden="true">
      <span className="celebrate-check"><Check size={22} strokeWidth={2.25} /></span>
    </div>
  )
}
