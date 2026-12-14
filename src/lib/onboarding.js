// Onboarding state: has this person finished the welcome tour, which
// one-time tips have they dismissed, and have they switched tips off.
//
// Everything lives in ONE localStorage key, with one entry per owner:
//   cuna_onboarding_v1 = { "<user id>": { tour: 'done', tips: { 'feed-heart': 1 }, tipsOff: false }, "anon": { ... } }
// The owner is the signed-in person's id, or 'anon' for a visitor. One
// person's entry is never read for another: two people sharing a browser
// each get their own tour and tips. Nothing is sent anywhere and there is
// no database table behind this.
//
// Pure on purpose (no React, no import.meta.env): every function takes the
// storage as its last argument, so tests pass a fake one. npm run test:onboarding.
//
// Private mode: every read and write is wrapped. When nothing can be stored,
// canRemember() is false and the app shows no tour and no tips at all,
// rather than showing the same ones again on every page.

export const ONBOARDING_KEY = 'cuna_onboarding_v1'
export const ANON = 'anon'
export const TOUR_STATES = ['done', 'skipped']

function defaultStorage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

// Who the state belongs to.
export function ownerKey(userId) {
  return userId ? String(userId) : ANON
}

// A write that failed (storage full, or blocked after the page loaded) is
// kept here for the rest of the page's life, so a tour that was just closed
// does not come straight back.
const unsaved = new Map()

function readAll(storage) {
  if (!storage) return {}
  try {
    const parsed = JSON.parse(storage.getItem(ONBOARDING_KEY) || '{}')
    return isObject(parsed) ? parsed : {}
  } catch { return {} }
}

function clean(entry) {
  const e = isObject(entry) ? entry : {}
  const tips = {}
  if (isObject(e.tips)) for (const id of Object.keys(e.tips)) if (e.tips[id]) tips[id] = 1
  return { tour: TOUR_STATES.includes(e.tour) ? e.tour : null, tips, tipsOff: e.tipsOff === true }
}

// The owner's state, always in full shape: { tour, tips, tipsOff }.
export function readOnboarding(owner, storage = defaultStorage()) {
  const key = ownerKey(owner)
  if (unsaved.has(key)) return clean(unsaved.get(key))
  return clean(readAll(storage)[key])
}

const listeners = new Set()
let version = 0

// Components re-render when the state changes:
//   useSyncExternalStore(subscribe, onboardingVersion)
// That includes a change made in another tab of this browser (a tour
// finished there does not show again here): the browser's "storage" event
// is listened to while anything is subscribed. `target` is the window; in
// Node there is none and nothing is listened to.
function defaultTarget() {
  return typeof globalThis.addEventListener === 'function' && typeof globalThis.removeEventListener === 'function' ? globalThis : null
}
function onStorage(e) {
  // key is null when the whole storage was cleared.
  if (!e || e.key === ONBOARDING_KEY || e.key === null) changed()
}
let listeningOn = null
export function subscribe(fn, target = defaultTarget()) {
  listeners.add(fn)
  if (!listeningOn && target) {
    try { target.addEventListener('storage', onStorage); listeningOn = target } catch { listeningOn = null }
  }
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0 && listeningOn) {
      try { listeningOn.removeEventListener('storage', onStorage) } catch { /* nothing to undo */ }
      listeningOn = null
    }
  }
}
export function onboardingVersion() {
  return version
}
function changed() {
  version += 1
  listeners.forEach(fn => { try { fn() } catch { /* one listener must not stop the others */ } })
}

// Writes ONLY this owner's entry; every other entry is put back untouched.
function writeOwner(owner, next, storage) {
  const key = ownerKey(owner)
  let saved = false
  if (storage) {
    try {
      const all = readAll(storage)
      all[key] = next
      storage.setItem(ONBOARDING_KEY, JSON.stringify(all))
      saved = true
    } catch { saved = false }
  }
  if (saved) unsaved.delete(key)
  else unsaved.set(key, next)
  changed()
  return saved
}

// True when this browser can keep the state between visits.
export function canRemember(storage = defaultStorage()) {
  if (!storage) return false
  try {
    const probe = ONBOARDING_KEY + '_probe'
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return true
  } catch { return false }
}

// ---------------------------------------------------------------- tour
export function tourDone(owner, storage = defaultStorage()) {
  return readOnboarding(owner, storage).tour !== null
}

// how: 'done' (reached the last screen) or 'skipped'. Either way the tour
// is never shown to this owner again, until "Show tips again".
export function finishTour(owner, how = 'done', storage = defaultStorage()) {
  const state = readOnboarding(owner, storage)
  return writeOwner(owner, { ...state, tour: how === 'skipped' ? 'skipped' : 'done' }, storage)
}

// ---------------------------------------------------------------- tips
export function tipSeen(owner, id, storage = defaultStorage()) {
  return Boolean(readOnboarding(owner, storage).tips[id])
}

export function markTipSeen(owner, id, storage = defaultStorage()) {
  if (!id) return false
  const state = readOnboarding(owner, storage)
  if (state.tips[id]) return true
  return writeOwner(owner, { ...state, tips: { ...state.tips, [id]: 1 } }, storage)
}

export function tipsOff(owner, storage = defaultStorage()) {
  return readOnboarding(owner, storage).tipsOff
}

export function setTipsOff(owner, off, storage = defaultStorage()) {
  const state = readOnboarding(owner, storage)
  return writeOwner(owner, { ...state, tipsOff: Boolean(off) }, storage)
}

// May this owner be shown this tip right now? Tips wait for the welcome
// tour: nobody gets a coach mark before they have seen (or skipped) it.
export function tipAllowed(owner, id, storage = defaultStorage()) {
  const state = readOnboarding(owner, storage)
  return state.tour !== null && !state.tipsOff && !state.tips[id]
}

// ---------------------------------------------------------------- sign-in
// A visitor who already finished or skipped a tour while signed out does not
// get it a second time after signing in. Only the tour state is carried;
// the account's own entry always wins, and anon's entry is left as it is.
export function carryAnonToUser(userId, storage = defaultStorage()) {
  if (!userId || ownerKey(userId) === ANON) return false
  const anon = readOnboarding(ANON, storage)
  const mine = readOnboarding(userId, storage)
  if (anon.tour === null || mine.tour !== null) return false
  writeOwner(userId, { ...mine, tour: anon.tour }, storage)
  return true
}

// ---------------------------------------------------------------- reset
// "Show tips again": the welcome tour and every tip come back for THIS
// owner, and tips are switched back on. Nobody else's entry changes.
export function resetOnboarding(owner, storage = defaultStorage()) {
  return writeOwner(owner, { tour: null, tips: {}, tipsOff: false }, storage)
}

// ---------------------------------------------------------------- where
// The welcome tour stays away from the quiet pages (sign in, sign up,
// password and email links), "finish your profile", /admin and the legal
// pages. Tips stay away from the same places.
export const TOUR_QUIET_PATHS = [
  '/login', '/register', '/forgot-password', '/reset-password', '/auth',
  '/complete-profile', '/admin', '/terms', '/privacy',
]
export function tourAllowedOn(pathname = '') {
  return !TOUR_QUIET_PATHS.some(p => pathname === p || pathname.startsWith(p + '/'))
}

// One decision, so it can be tested: does the welcome tour show now?
//   signedIn  a user AND their profile row are loaded
//   busy      another dialog, sheet or the chat panel is open
export function shouldShowTour({ signedIn = false, loading = false, role = '', pathname = '', owner = '', busy = false, remembers = true } = {}, storage = defaultStorage()) {
  if (!signedIn || loading || busy || !remembers) return false
  if (role !== 'renter' && role !== 'poster') return false
  if (!tourAllowedOn(pathname)) return false
  return !tourDone(owner, storage)
}

// For tests only: forget the writes that could not be stored.
export function _forgetUnsaved() {
  unsaved.clear()
}
