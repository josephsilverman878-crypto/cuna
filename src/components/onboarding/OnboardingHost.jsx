import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import {
  ownerKey, readOnboarding, subscribe, onboardingVersion, canRemember,
  markTipSeen, setTipsOff, tipsAllowedOn,
} from '../../lib/onboarding'
import { pickTip, tipsFor } from '../../lib/tips'
import { nextView } from '../../lib/tipPlace'
import { browserStorage, takeReturn } from '../../lib/keepPlace'
import Tip, { anchorReady, dialogOpen } from './Tip'

// Onboarding, mounted ONCE (src/main.jsx, inside AppShell). There is no
// welcome tour: it only decides which one-time tip shows. At most one at a
// time and one per page view, only for a signed-in person, only when the
// page has the element the tip points at (data-tip="<id>"), never on the
// sign-in, sign-up, "finish your profile", /admin or legal pages, and never
// on top of another dialog or the open chat panel. A person who created an
// account to finish something (a tour request, a chat) is back on that page
// with it open: no tip on that page view (takeReturn() in
// src/lib/keepPlace.js).
// State is in src/lib/onboarding.js (this browser only, per person).
// Signed out, this component does nothing at all.

const TIP_DELAY_MS = 900
const TIP_CHECK_MS = 400      // the least time between two looks for an anchor

export default function OnboardingHost() {
  const { user, profile, loading } = useAuth()
  const chat = useChat()
  const location = useLocation()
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

  // One thing per page view. Read once per page load, the first time
  // someone is signed in: a person who came back to finish something gets
  // no tip on this view.
  const usedView = useRef(null)
  const [cameBack, setCameBack] = useState(null)
  const askedReturn = useRef(false)
  useEffect(() => {
    if (!signedIn || askedReturn.current) return
    askedReturn.current = true
    const back = Boolean(takeReturn(browserStorage()))
    if (back) usedView.current = viewKey
    setCameBack(back)
  }, [signedIn]) // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ the tips
  const [tip, setTip] = useState(null)   // { id, text, side, view }
  const tipsOn = signedIn && !loading && remembers && cameBack !== null
    && !state.tipsOff && tipsAllowedOn(pathname)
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
      setTip({ id: next.id, text: next.text, side: next.side, view: viewKey })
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
      {tip && tipsOn && tip.view === viewKey && (
        <Tip
          key={tip.id} id={tip.id} text={tip.text} side={tip.side} paused={panelOpen}
          onDismiss={(id) => { markTipSeen(owner, id); setTip(null) }}
          onTurnOff={() => { setTipsOff(owner, true); setTip(null) }}
        />
      )}
    </>
  )
}
