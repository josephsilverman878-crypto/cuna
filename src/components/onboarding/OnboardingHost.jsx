import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { CHAT_ENABLED } from '../../lib/ai'
import { MESSAGING_ON } from '../../lib/messaging'
import {
  ownerKey, readOnboarding, subscribe, onboardingVersion, canRemember, carryAnonToUser,
  finishTour, markTipSeen, setTipsOff, shouldShowTour, tourAllowedOn,
} from '../../lib/onboarding'
import { pickTip, tipsFor } from '../../lib/tips'
import { nextView } from '../../lib/tipPlace'
import { browserStorage, takeReturn } from '../../lib/keepPlace'
import WelcomeTour from './WelcomeTour'
import Tip, { anchorReady, dialogOpen } from './Tip'

// Onboarding, mounted ONCE (src/main.jsx, inside AppShell). It decides:
//   - when the welcome tour shows: the first time a signed-in renter or
//     poster lands on an ordinary page. Never signed out, never on the
//     sign-in, sign-up, "finish your profile", /admin or legal pages, and
//     never on top of another dialog or the open chat panel. A person who
//     created an account to finish something (a tour request, a chat) is
//     back on that page with it open: the tour waits for their next visit
//     (takeReturn() in src/lib/keepPlace.js).
//   - which one-time tip shows: at most one at a time and one per page
//     view, only after the tour is finished or skipped, and only when the
//     page has the element the tip points at (data-tip="<id>").
// State is in src/lib/onboarding.js (this browser only, per person).
// Signed out, this component does nothing at all.

const OPEN_DELAY_MS = 700     // let the page settle (and redirects finish) first
const RETRY_MS = 1500         // while another dialog is in the way
const TIP_DELAY_MS = 900
const TIP_CHECK_MS = 400      // the least time between two looks for an anchor

export default function OnboardingHost() {
  const { user, profile, loading } = useAuth()
  const chat = useChat()
  const location = useLocation()
  const navigate = useNavigate()
  const { pathname } = location
  // One page view = one stay on a path, not the router's key: the feed rewrites
  // its own address in place (the map switch, a cleared filter), and that
  // must not bring a dismissed tip's neighbour up on the same visit.
  const view = useRef(null)
  view.current = nextView(view.current, pathname)
  const viewKey = view.current.no

  useSyncExternalStore(subscribe, onboardingVersion, onboardingVersion)

  const signedIn = Boolean(user && profile)
  // Signed out, nothing is read from or written to storage.
  const remembers = useMemo(() => (signedIn ? canRemember() : false), [signedIn])
  const role = signedIn ? profile.role : ''
  const owner = ownerKey(user?.id)
  const state = signedIn ? readOnboarding(owner) : null
  const panelOpen = Boolean(chat?.panelOpen)

  // A tour finished while signed out is not shown again after sign-in.
  useEffect(() => { if (user?.id) carryAnonToUser(user.id) }, [user?.id])

  // ------------------------------------------------------------ the tour
  // Read once per page load, the first time someone is signed in.
  const [cameBack, setCameBack] = useState(null)
  const askedReturn = useRef(false)
  useEffect(() => {
    if (!signedIn || askedReturn.current) return
    askedReturn.current = true
    setCameBack(Boolean(takeReturn(browserStorage())))
  }, [signedIn])
  const held = cameBack !== false
  const wantsTour = shouldShowTour({ signedIn, loading, role, pathname, owner, remembers, busy: held })
  const [tourOpen, setTourOpen] = useState(false)
  // One thing per page view: a view that showed the tour shows no tip.
  const usedView = useRef(null)

  useEffect(() => {
    if (!wantsTour) { setTourOpen(false); return }
    if (tourOpen) return
    let timer
    const tryOpen = () => {
      // Something else is open (a dialog, a menu, the tour request): wait.
      if (dialogOpen() || panelOpen) { timer = setTimeout(tryOpen, RETRY_MS); return }
      usedView.current = viewKey
      setTourOpen(true)
    }
    timer = setTimeout(tryOpen, OPEN_DELAY_MS)
    return () => clearTimeout(timer)
  }, [wantsTour, tourOpen, panelOpen, viewKey])

  function closeTour(how) {
    usedView.current = viewKey
    setTourOpen(false)
    finishTour(owner, how)
  }
  function finishAndGo(path) {
    closeTour('done')
    if (path && path !== pathname) navigate(path)
  }

  // ------------------------------------------------------------ the tips
  const [tip, setTip] = useState(null)   // { id, text, view }
  const tipsOn = signedIn && !loading && remembers && !tourOpen && !wantsTour
    && state.tour !== null && !state.tipsOff && tourAllowedOn(pathname)
  const seen = state?.tips
  const seenKey = seen ? Object.keys(seen).sort().join(',') : ''

  useEffect(() => {
    setTip(t => (t && t.view === viewKey && tipsOn && !seen?.[t.id] ? t : null))
    if (!tipsOn || usedView.current === viewKey) return
    if (tipsFor({ role, pathname }).every(t => seen[t.id])) return

    let last = 0
    let timer
    let done = false
    const look = () => {
      if (done) return
      last = Date.now()
      if (dialogOpen() || panelOpen) return
      const next = pickTip({ role, pathname, seen, hasAnchor: anchorReady })
      if (!next) return
      done = true
      usedView.current = viewKey
      watcher?.disconnect()
      setTip({ id: next.id, text: next.text, view: viewKey })
    }
    // The page may still be loading its rows: look again when it changes.
    const onChange = () => {
      if (done) return
      clearTimeout(timer)
      timer = setTimeout(look, Math.max(0, TIP_CHECK_MS - (Date.now() - last)))
    }
    const watcher = typeof MutationObserver !== 'undefined' ? new MutationObserver(onChange) : null
    watcher?.observe(document.body, { childList: true, subtree: true })
    timer = setTimeout(look, TIP_DELAY_MS)
    return () => { done = true; clearTimeout(timer); watcher?.disconnect() }
  }, [tipsOn, viewKey, pathname, role, seenKey, panelOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!signedIn) return null
  return (
    <>
      <WelcomeTour
        open={tourOpen && wantsTour} role={role} chat={CHAT_ENABLED} messaging={MESSAGING_ON}
        verified={Boolean(profile?.verified)} onClose={closeTour} onFinish={finishAndGo}
      />
      {tip && tipsOn && tip.view === viewKey && (
        <Tip
          key={tip.id} id={tip.id} text={tip.text} paused={panelOpen}
          onDismiss={(id) => { markTipSeen(owner, id); setTip(null) }}
          onTurnOff={() => { setTipsOff(owner, true); setTip(null) }}
        />
      )}
    </>
  )
}
