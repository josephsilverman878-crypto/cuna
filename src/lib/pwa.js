// Cuna as an installable app: registers the service worker (public/sw.js),
// keeps the browser's "install" offer until the person wants it, and
// notices when a newer version of the site is out.
//
// Imported once from src/main.jsx for its side effects. The UI is
// src/components/InstallPrompt.jsx; nothing else should talk to
// navigator.serviceWorker or beforeinstallprompt.
//
// The service worker is registered only in a production build and only
// where the browser has one. Kill switch: build with VITE_PWA_ENABLED=false
// and every visitor's worker is unregistered and its caches deleted on
// their next visit. (Not a secret, so a VITE_ name is fine.)

const ENV = import.meta.env || {} // undefined under plain Node (the tests)
const HAS_WINDOW = typeof window !== 'undefined' && typeof document !== 'undefined'

export const SW_URL = '/sw.js'
export const SHELL_URL = '/app.html'
export const CACHE_PREFIX = 'cuna-'
export const DISMISS_KEY = 'cuna_install_dismissed'
export const IOS_GUIDE_KEY = 'cuna_ios_guide_seen'
export const DISMISS_DAYS = 30
export const VISITS_KEY = 'cuna_visits'
export const VISITS_BEFORE_PROMPT = 2
export const VISIT_GAP_MINUTES = 30
export const VISIT_SESSION_KEY = 'cuna_visit_counted' // sessionStorage: this tab's visit is already counted
const DAY = 24 * 60 * 60 * 1000
const UPDATE_CHECK_EVERY = 5 * 60 * 1000

// ---- pure helpers (tests/pwa-install.test.mjs) ---------------------------

// `stored` is what localStorage holds under DISMISS_KEY: the time of the
// last "Not now", in milliseconds. True while the 30 days are running.
export function dismissedRecently(stored, now = Date.now()) {
  const at = Number(stored)
  if (!stored || !Number.isFinite(at) || at <= 0) return false
  return now - at < DISMISS_DAYS * DAY
}

// Visits, so the install banner and the iPhone guide wait for a SECOND
// visit: a first-time visitor is never asked to install anything.
// `stored` is what localStorage holds under VISITS_KEY:
// '{"count":1,"day":"2026-12-25","at":1798200000000}' (`at`: when the
// visit last counted began). A visit is a new SESSION: a tab opened on a
// later calendar day, or at least VISIT_GAP_MINUTES after the last counted
// visit began. Reloads and page changes in the same tab are the same visit
// (`newSession` false: start() marks the tab in sessionStorage), and so is
// a second tab opened minutes later. Anything unreadable starts again at
// the first visit.
export function dayKey(now = Date.now()) {
  const d = new Date(now)
  const two = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
export function readVisits(stored) {
  try {
    const v = JSON.parse(stored || 'null')
    const count = Math.floor(Number(v?.count))
    if (v && Number.isFinite(count) && count > 0 && typeof v.day === 'string') {
      const at = Number(v.at)
      return { count, day: v.day, at: Number.isFinite(at) && at > 0 ? at : 0 }
    }
  } catch { /* not ours: start again */ }
  return { count: 0, day: '', at: 0 }
}
export function nextVisit(stored, { now = Date.now(), newSession = true } = {}) {
  const v = readVisits(stored)
  if (v.count > 0 && !newSession) return v
  const today = dayKey(now)
  const later = v.day !== today || now - v.at >= VISIT_GAP_MINUTES * 60 * 1000
  return v.count > 0 && !later ? v : { count: v.count + 1, day: today, at: now }
}
// True from the second visit on. Nothing stored (a first visit, or a
// browser that cannot remember) is false: no banner.
export function isReturnVisit(stored) {
  return readVisits(stored).count >= VISITS_BEFORE_PROMPT
}

// iPhone, iPod, iPad. An iPad says it is a Mac, so touch points decide.
export function isIosDevice(ua = '', platform = '', maxTouchPoints = 0) {
  return /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)
}

// Safari itself: only Safari is sure to offer "Add to Home Screen". Other
// iPhone browsers and the browsers inside apps (Instagram, Facebook and so
// on) name themselves in the user agent.
export function isIosSafari(ua = '', platform = '', maxTouchPoints = 0) {
  return isIosDevice(ua, platform, maxTouchPoints) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|Snapchat|LinkedInApp|CunaApp/.test(ua)
}

// The iOS wrapper app (phase 5.3) marks its web view with "CunaApp".
export function inWrapperApp(ua = '') { return /CunaApp/.test(ua) }

// Pages where nothing should interrupt: signing in, signing up, password
// reset, the links from emails, and the admin screen.
const QUIET = ['/login', '/register', '/forgot-password', '/reset-password', '/auth/', '/admin']
export function isQuietPath(pathname = '') { return QUIET.some(p => pathname === p || pathname.startsWith(p.endsWith('/') ? p : p + '/')) }

// True when `shellHtml` (a fresh /app.html) starts a different build from
// the one this page is running. `currentEntry` is this page's own entry
// script, e.g. /assets/index-abc123.js.
export function isNewBuild(shellHtml, currentEntry) {
  if (!currentEntry || typeof shellHtml !== 'string') return false
  if (!/<script[^>]+src="\/assets\//.test(shellHtml)) return false // not the shell: say nothing
  return !shellHtml.includes(currentEntry)
}

// ---- state shared with the UI --------------------------------------------

let deferredPrompt = null
let state = { canInstall: false, installed: false, updateReady: false }
const listeners = new Set()

function set(patch) {
  state = { ...state, ...patch }
  listeners.forEach(fn => { try { fn() } catch { /* a listener must not stop the rest */ } })
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) }
export function getState() { return state }

export function isStandalone() {
  if (!HAS_WINDOW) return false
  try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true } catch { return false }
}

export function platform() {
  if (!HAS_WINDOW) return { ios: false, iosSafari: false, wrapper: false }
  const n = window.navigator
  return {
    ios: isIosDevice(n.userAgent, n.platform, n.maxTouchPoints),
    iosSafari: isIosSafari(n.userAgent, n.platform, n.maxTouchPoints),
    wrapper: inWrapperApp(n.userAgent),
  }
}

// Shows the browser's own install dialog. Resolves to 'accepted',
// 'dismissed', or 'unavailable' when the browser made no offer.
export async function promptInstall() {
  const event = deferredPrompt
  if (!event) return 'unavailable'
  deferredPrompt = null // the browser allows one prompt() per offer
  set({ canInstall: false })
  try {
    await event.prompt()
    const choice = await event.userChoice
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed'
  } catch { return 'dismissed' }
}

export function readFlag(key) { try { return window.localStorage.getItem(key) } catch { return null } }
export function writeFlag(key, value) { try { window.localStorage.setItem(key, String(value)) } catch { /* private mode: it will simply ask again */ } }

export function reloadForUpdate() { window.location.reload() }

// Is this at least the second visit on this device? (Counted once per tab session in start().)
export function returnVisit() { return isReturnVisit(readFlag(VISITS_KEY)) }

// ---- wiring (browser only) -----------------------------------------------

let lastCheck = 0
// `force`: look now, even if the last look was a moment ago. Used when a
// part of the app failed to download, which is the one moment the answer
// matters at once.
async function checkForNewBuild(force = false) {
  if (state.updateReady) return
  if (!force && (document.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_EVERY)) return
  lastCheck = Date.now()
  const entry = document.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute('src')
  if (!entry) return
  try {
    const res = await fetch(SHELL_URL, { cache: 'no-store' })
    if (res.ok && isNewBuild(await res.text(), entry)) set({ updateReady: true })
  } catch { /* offline: ask again later */ }
}

// A part of the app that loads when it is opened did not arrive
// (src/components/ChunkBoundary.jsx). If that is because Cuna was deployed
// while this tab was open, the "New version available. Refresh" card shows.
// Offline, or the same build: nothing changes and the page offers a retry.
export function checkAfterLoadFailure() {
  if (!HAS_WINDOW) return Promise.resolve()
  return checkForNewBuild(true)
}

async function removeWorker() {
  try {
    const regs = await navigator.serviceWorker.getRegistrations()
    await Promise.all(regs.filter(r => (r.active || r.waiting || r.installing)?.scriptURL?.endsWith(SW_URL)).map(r => r.unregister()))
    if ('caches' in window) {
      const names = await caches.keys()
      await Promise.all(names.filter(n => n.startsWith(CACHE_PREFIX)).map(n => caches.delete(n)))
    }
  } catch { /* nothing to remove */ }
}

function start() {
  // One visit per tab session; without sessionStorage every load is taken
  // as the same session, so the banner can only come later, never sooner.
  let newSession = false
  try { newSession = !window.sessionStorage.getItem(VISIT_SESSION_KEY); window.sessionStorage.setItem(VISIT_SESSION_KEY, '1') } catch { /* blocked */ }
  writeFlag(VISITS_KEY, JSON.stringify(nextVisit(readFlag(VISITS_KEY), { newSession })))

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // no browser mini-bar; Cuna shows its own banner
    deferredPrompt = event
    set({ canInstall: true })
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    set({ canInstall: false, installed: true })
  })

  // Vite says this when any late download fails (a page group, the map, a
  // stylesheet). Not stopped here: the error still reaches whoever asked.
  window.addEventListener('vite:preloadError', () => { checkForNewBuild(true) })

  if (!ENV.PROD || !('serviceWorker' in navigator)) return
  if (ENV.VITE_PWA_ENABLED === 'false') { removeWorker(); return }

  // A page that already had a worker and gets a new one is running old
  // code next to new rules. Say so; never reload under the person's hands.
  const hadWorker = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker) set({ updateReady: true }) })

  const register = () => {
    navigator.serviceWorker.register(SW_URL, { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState !== 'visible') return
          reg.update().catch(() => {})
          checkForNewBuild()
        })
      })
      .catch((err) => { console.warn('[pwa] service worker not registered:', err?.message || err) })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

if (HAS_WINDOW) start()
