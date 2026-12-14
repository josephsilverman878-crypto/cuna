import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { X, Share, PlusSquare, Download } from 'lucide-react'
import {
  subscribe, getState, promptInstall, reloadForUpdate, isStandalone, platform, isQuietPath,
  dismissedRecently, readFlag, writeFlag, DISMISS_KEY, IOS_GUIDE_KEY,
} from '../lib/pwa'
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
// Never shown inside the installed app, inside the iOS wrapper app, or on
// the sign-in and sign-up pages (isQuietPath).
//
// <InstallButton /> below offers the same action as a plain button, for
// the Profile page.

const IOS_DELAY = 4000 // let the page settle before the guide slides in
// Pages where the Ask Cuna button sits higher (the same list as HIGH in
// src/components/chat/AskCunaLauncher.jsx). The card moves up with it.
const HIGH = ['/listing/', '/post-listing', '/edit-listing/']

function usePwa() { return useSyncExternalStore(subscribe, getState, getState) }

function IosGuide({ safari, onClose, high = false }) {
  return (
    <div className={'pw-card pw-ios' + (high ? ' pw-card-high' : '')} role="dialog" aria-label="Add Cuna to your Home Screen">
      <button type="button" className="pw-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
      <div className="pw-head">
        <span className="pw-mark" aria-hidden="true">c</span>
        <div>
          <div className="pw-title">Add Cuna to your Home Screen</div>
          <div className="pw-text">Your AI home-finder, one tap away. It takes two steps.</div>
        </div>
      </div>
      <ol className="pw-steps">
        <li><Share size={18} aria-hidden="true" /><span>Tap the <strong>Share</strong> button. If you do not see it, tap the three dots first.</span></li>
        <li><PlusSquare size={18} aria-hidden="true" /><span>Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
      </ol>
      {!safari && <div className="pw-note">No Add to Home Screen option? Open hellocuna.com in Safari and try there.</div>}
      <div className="pw-actions"><button type="button" className="pw-btn pw-btn-quiet" onClick={onClose}>Got it</button></div>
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

  const installedHere = pwa.installed || device.wrapper || isStandalone()
  const quiet = isQuietPath(pathname)

  // iPhone and iPad Safari: the guide, once ever on this device.
  useEffect(() => {
    if (installedHere || quiet || !device.iosSafari || readFlag(IOS_GUIDE_KEY)) return
    const t = setTimeout(() => setIosOpen(true), IOS_DELAY)
    return () => clearTimeout(t)
  }, [installedHere, quiet, device.iosSafari])

  const notNow = () => { writeFlag(DISMISS_KEY, Date.now()); setDismissed(true) }
  const install = async () => {
    const outcome = await promptInstall()
    if (outcome !== 'accepted') notNow() // said no in the browser's dialog: same 30 days
  }

  const showUpdate = pwa.updateReady && !updateClosed && !quiet
  const showInstall = !showUpdate && pwa.canInstall && !dismissed && !installedHere && !quiet
  const showIos = !showUpdate && iosOpen && !installedHere && !quiet
  const card = 'pw-card' + (HIGH.some(p => pathname.startsWith(p)) ? ' pw-card-high' : '')

  // "Once" is counted from the moment the guide is really on screen, not
  // from the timer: the update notice or a sign-in page may be in its way.
  useEffect(() => { if (showIos) writeFlag(IOS_GUIDE_KEY, Date.now()) }, [showIos])

  if (showUpdate) {
    return (
      <div className={card + ' pw-update'} role="status">
        <div className="pw-title">New version available.</div>
        <button type="button" className="pw-btn" onClick={reloadForUpdate}>Refresh</button>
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
            <div className="pw-text">Keep your AI home-finder one tap away, full screen.</div>
          </div>
        </div>
        <div className="pw-actions">
          <button type="button" className="pw-btn pw-btn-quiet" onClick={notNow}>Not now</button>
          <button type="button" className="pw-btn" onClick={install}>Install</button>
        </div>
      </div>
    )
  }
  if (showIos) return <IosGuide safari={device.iosSafari} high={card !== 'pw-card'} onClose={() => setIosOpen(false)} />
  return null
}

// The same action as a button, for a settings screen:
//
//   import { InstallButton } from '../components/InstallPrompt'
//   <InstallButton className="btn-secondary" />
//
// It renders nothing when there is nothing to offer: Cuna is already
// installed, or this browser cannot install it. So it can be dropped into
// a page without any check around it.
export function InstallButton({ className = '', children = 'Install Cuna' }) {
  const pwa = usePwa()
  const device = useMemo(platform, [])
  const [guide, setGuide] = useState(false)
  if (pwa.installed || device.wrapper || isStandalone()) return null
  if (!pwa.canInstall && !device.ios) return null
  const onClick = () => { if (pwa.canInstall) promptInstall(); else setGuide(true) }
  return (
    <>
      <button type="button" className={'pw-install-btn ' + className} onClick={onClick}>
        <Download size={17} aria-hidden="true" /> {children}
      </button>
      {guide && createPortal(<IosGuide safari={device.iosSafari} onClose={() => setGuide(false)} />, document.body)}
    </>
  )
}
