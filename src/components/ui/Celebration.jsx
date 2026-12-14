import { useEffect, useMemo, useState } from 'react'

// A tiny celebratory moment for a "first" (first saved home, first tour
// request, first listing posted): a few confetti dots that fly out and fade
// in about a second. Nothing at all when the person asked for less motion.
// It never blocks a press and is hidden from screen readers.
//   const [party, setParty] = useState(false)
//   if (markFirst(user.id, 'first_save')) setParty(true)
//   <Celebration active={party} onDone={() => setParty(false)} />
const COLORS = ['var(--terracotta)', 'var(--terracotta-light)', 'var(--like-green)', 'var(--color-warning-icon)', 'var(--clay)', 'var(--sand-dark)']
const DOTS = 14
const LIFE_MS = 1300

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

  const dots = useMemo(() => Array.from({ length: DOTS }, (_, i) => {
    const angle = (i / DOTS) * Math.PI * 2 + (i % 2 ? 0.2 : -0.15)
    const reach = 70 + (i % 4) * 26
    return {
      '--dx': `${Math.round(Math.cos(angle) * reach)}px`,
      '--dy': `${Math.round(Math.sin(angle) * reach - 30)}px`,
      '--rot': `${(i % 2 ? 1 : -1) * (90 + i * 20)}deg`,
      background: COLORS[i % COLORS.length],
      animationDelay: `${(i % 5) * 30}ms`,
    }
  }), [])

  if (!showing) return null
  return (
    <div className="celebrate" aria-hidden="true">
      <div className="celebrate-burst">
        {dots.map((style, i) => <span key={i} className="celebrate-dot" style={style} />)}
      </div>
    </div>
  )
}
