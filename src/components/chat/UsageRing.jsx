import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { AI_ENABLED, getUsage, subscribeUsage, loadUsage } from '../../lib/ai'
import { useChat } from '../../context/ChatContext'

// The small ring under the Ask Cuna composer: how much of today's AI
// allowance is used. A percentage only, never a dollar or token figure.
// Pressing it (or hovering, with a mouse) opens a short note above it.
// useUsage() is also what ChatView reads to switch Send off at 100%.

export function useUsage() {
  const [usage, setUsage] = useState(getUsage())
  useEffect(() => {
    const off = subscribeUsage(setUsage)
    loadUsage()
    // The allowance resets at midnight New York time: a tab left open
    // overnight asks again when the person comes back to it.
    const onVisible = () => { if (document.visibilityState === 'visible') loadUsage(true) }
    document.addEventListener('visibilitychange', onVisible)
    return () => { off(); document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  if (!AI_ENABLED || !usage) return null
  const percent = Math.max(0, Math.min(100, Math.round(Number(usage.percent) || 0)))
  const usedUp = Boolean(usage.paused) || usage.level === 'full' || percent >= 100
  return { percent: usedUp ? 100 : percent, usedUp, near: !usedUp && (usage.level === 'near' || percent >= 80) }
}

const R = 7
const LENGTH = 2 * Math.PI * R

export default function UsageRing({ usage }) {
  const chat = useChat()
  const navigate = useNavigate()
  const location = useLocation()
  const [pinned, setPinned] = useState(false)   // opened by a press
  const [hover, setHover] = useState(false)     // opened by a mouse
  const wrap = useRef(null)
  const tipId = useId()
  const open = pinned || hover

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!wrap.current?.contains(e.target)) { setPinned(false); setHover(false) } }
    const onKey = (e) => { if (e.key === 'Escape') { setPinned(false); setHover(false) } }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  if (!usage) return null

  const { percent, usedUp, near } = usage
  const line = usedUp ? "Today's AI is used up" : `${percent}% of today's AI used`
  const tone = usedUp ? ' ck-ring-full' : near ? ' ck-ring-near' : ''
  const mouse = (on) => (e) => { if (e.pointerType === 'mouse') setHover(on) }

  function signIn() {
    // The chat is kept in this tab and carried into the account on sign-in.
    try { if (chat?.panelOpen) sessionStorage.setItem('cuna_chat_panel', '1') } catch { /* private mode */ }
    navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
  }

  return (
    <span className="ck-ring-wrap" ref={wrap} onPointerEnter={mouse(true)} onPointerLeave={mouse(false)}>
      <button
        type="button" className={'ck-ring' + tone}
        aria-label={line} aria-expanded={open} aria-describedby={open ? tipId : undefined}
        onClick={() => { setPinned(p => !(p || hover)); setHover(false) }}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <circle className="ck-ring-track" cx="9" cy="9" r={R} fill="none" strokeWidth="2.5" />
          <circle
            className="ck-ring-fill" cx="9" cy="9" r={R} fill="none" strokeWidth="2.5" strokeLinecap="round"
            strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - percent / 100)} transform="rotate(-90 9 9)"
          />
        </svg>
      </button>
      {open && (
        <span className="ck-ring-tip" id={tipId} role="tooltip">
          <span className="ck-ring-tip-main">{line}</span>
          <span className="ck-ring-tip-sub">Resets at midnight, New York time.</span>
          {!chat?.signedIn && <button type="button" className="ck-ring-tip-link" onClick={signIn}>Sign in for more</button>}
        </span>
      )}
    </span>
  )
}
