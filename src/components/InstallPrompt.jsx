import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { X, Share, PlusSquare, Download } from 'lucide-react'
import {
  subscribe, getState, promptInstall, reloadForUpdate, isStandalone, platform, isQuietPath,
  dismissedRecently, readFlag, writeFlag, returnVisit, DISMISS_KEY, IOS_GUIDE_KEY,
} from '../lib/pwa'
import { hidesTabBar } from '../lib/nav'
import { Button } from './ui'
import '../styles/pwa.css'

// Everything a person sees about installing Cuna, mounted once in
// src/main.jsx:
//
// - Android and desktop Chrome or Edge: a small "Install Cuna" banner, shown
//   when the browser says the site can be installed. "Not now" hides it for
//   30 days (lib/pwa.js DISMISS_DAYS).
// - iPhone and iPad Safari, which has no install offer: a short "Add to
//   Home Screen" guide, shown once.
// - A "New version available" notice with a Refresh button. Cuna never
//   reloads the page by itself, so nothing a person is typing is lost.
//
// The banner and the iPhone guide show only from a SECOND visit (a new tab
// session at least 30 minutes after the first began, or on a later day:
// returnVisit() in lib/pwa.js), never on a first one.
// The "New version available" notice and <InstallButton /> do not wait.
//
// Never shown inside the installed app, inside the iOS wrapper app, or on
// the sign-in and sign-up pages (isQuietPath).
//
// <InstallButton /> below offers the same action as a plain button, for
// the Profile page.

const IOS_DELAY = 4000 // let the page settle before the guide slides in

function usePwa() { return useSyncExternalStore(subscribe, getState, getState) }

function IosGuide({ safari, onClose }) {
  return (
    <div className={'pw-card pw-ios'} role="dialog" aria-label="Add Cuna to your Home Screen">
      <button type="button" className="pw-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
      <div className="pw-head">
        <span className="pw-mark" aria-hidden="true">c</span>
        <div>
          <div className="pw-title">Add Cuna to your Home Screen</div>
          <div className="pw-text">Cuna, one tap away. It takes two steps.</div>
        </div>
      </div>
      <ol className="pw-steps">
        <li><Share size={18} aria-hidden="true" /><span>Tap the <strong>Share</strong> button. If you do not see it, tap the three dots first.</span></li>
        <li><PlusSquare size={18} aria-hidden="true" /><span>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
      </ol>
      {!safari && <div className="pw-note">No Add to Home Screen option? Open hellocuna.com in Safari and try there.</div>}
      <div className="pw-actions"><Button variant="text" onClick={onClose}>Got it</Button></div>
    </div>
  )
}

export default function InstallPrompt() {
  const { pathname } = useLocation()
  const pwa = usePwa()
  const device = useMemo(platform, [])
  const [dismissed, setDismissed] = useState(() => dismissedRecently(readFlag(DISMISS_KEY)))
  const [iosOpen, setIosOpen] = useState(false)
  const [updateClosed, setUpdateClosed] = useState(false)
  const returning = useMemo(returnVisit, [])

  const installedHere = pwa.installed || device.wrapper || isStandalone()
  // Also not inside one conversation (/inbox/<id>): on a phone the message
  // box owns the bottom of that screen and the card would sit over it.
  const quiet = isQuietPath(pathname) || hidesTabBar(pathname)

  // iPhone and iPad Safari: the guide, once ever on this device.
  useEffect(() => {
    if (!returning || installedHere || quiet || !device.iosSafari || readFlag(IOS_GUIDE_KEY)) return
    const t = setTimeout(() => setIosOpen(true), IOS_DELAY)
    return () => clearTimeout(t)
  }, [returning, installedHere, quiet, device.iosSafari])

  const notNow = () => { writeFlag(DISMISS_KEY, Date.now()); setDismissed(true) }
  const install = async () => {
    const outcome = await promptInstall()
    if (outcome !== 'accepted') notNow() // said no in the browser's dialog: same 30 days
  }

  const showUpdate = pwa.updateReady && !updateClosed && !quiet
  const showInstall = !showUpdate && returning && pwa.canInstall && !dismissed && !installedHere && !quiet
  const showIos = !showUpdate && iosOpen && !installedHere && !quiet
  const card = 'pw-card'

  // "Once" is counted from the moment the guide is really on screen, not
  // from the timer: the update notice or a sign-in page may be in its way.
  useEffect(() => { if (showIos) writeFlag(IOS_GUIDE_KEY, Date.now()) }, [showIos])

  if (showUpdate) {
    return (
      <div className={card + ' pw-update'} role="status">
        <div className="pw-title">New version available.</div>
        <Button variant="secondary" size="sm" onClick={reloadForUpdate}>Refresh</Button>
        <button type="button" className="pw-close pw-close-inline" onClick={() => setUpdateClosed(true)} aria-label="Close"><X size={18} /></button>
      </div>
    )
  }
  if (showInstall) {
    return (
      <div className={card} role="region" aria-label="Install Cuna">
        <button type="button" className="pw-close" onClick={notNow} aria-label="Close"><X size={18} /></button>
        <div className="pw-head">
          <span className="pw-mark" aria-hidden="true">c</span>
          <div>
            <div className="pw-title">Install Cuna</div>
            <div className="pw-text">Keep Cuna one tap away, full screen.</div>
          </div>
        </div>
        <div className="pw-actions">
          <Button variant="text" onClick={notNow}>Not now</Button>
          {/* Outlined, not solid: the page under the card keeps its one main action. */}
          <Button variant="secondary" onClick={install}>Install</Button>
        </div>
      </div>
    )
  }
  if (showIos) return <IosGuide safari={device.iosSafari} onClose={() => setIosOpen(false)} />
  return null
}

// The same action as a button, for a settings screen:
//
//   import { InstallButton } from '../components/InstallPrompt'
//   <InstallButton />
//
// It renders nothing when there is nothing to offer: Cuna is already
// installed, or this browser cannot install it. So it can be dropped into
// a page without any check around it.
export function InstallButton({ variant = 'secondary', className = '', children = 'Install Cuna' }) {
  const pwa = usePwa()
  const device = useMemo(platform, [])
  const [guide, setGuide] = useState(false)
  if (pwa.installed || device.wrapper || isStandalone()) return null
  if (!pwa.canInstall && !device.ios) return null
  const onClick = () => { if (pwa.canInstall) promptInstall(); else setGuide(true) }
  return (
    <>
      <Button variant={variant} icon={Download} className={className} onClick={onClick}>{children}</Button>
      {/* Into the app shell, not the body: the card's place above the tab
          bar comes from the shell's variables, which only exist inside it. */}
      {guide && createPortal(<IosGuide safari={device.iosSafari} onClose={() => setGuide(false)} />, document.querySelector('.app-shell') || document.body)}
    </>
  )
}
