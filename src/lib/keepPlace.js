// Signing up keeps your place. A visitor taps something that needs an
// account (Save, Request a tour, Ask a question, Message), creates one, and
// comes back to the same page with the same thing open.
//
// What is remembered, in this browser only (one localStorage key):
//   tap     the page and ONE word for what was tapped, plus the listing id
//   return  the page the person will come back to, so the welcome tour
//           waits instead of covering it
// Never anything a person typed. An entry is used once, ignored after an
// hour, and removed at sign-out (so it never acts for the next person). Nothing here sends or saves anything by itself: the page that
// takes a tap only opens the form, and the form still waits for its own
// Send (a private save of a home is the one thing done directly).
//
// A link alone can do nothing: there is no action in the address bar, only
// a tap remembered by this browser counts.
//
// Pure on purpose (no React, no import.meta.env); storage is passed in.
// Tests: tests/auth-keep-place.test.mjs (npm run test:auth).
import { safeNextPath } from './safeNext.js'

export const KEEP_PLACE_KEY = 'cuna_keep_place'
// Set whenever this browser has held a Cuna sign-in. It only decides which
// door a signed-out tap opens: sign-in for someone who has an account,
// sign-up for someone new. It holds no id and no address.
export const HAS_ACCOUNT_KEY = 'cuna_has_account'
export const KEEP_PLACE_HOURS = 1
export const TAP_ACTIONS = ['tour', 'save', 'question', 'message', 'report']

const MAX_AGE_MS = KEEP_PLACE_HOURS * 60 * 60 * 1000
const MAX_PATH = 300

const pathOnly = (p) => String(p || '').split(/[?#]/)[0]

function cleanPath(path) {
  const safe = safeNextPath(path, '')
  if (!safe || safe.length > MAX_PATH) return ''
  // The sign-in pages are never a place to come back to.
  if (/^\/(login|register|auth|forgot-password|reset-password)(\/|$|\?)/.test(safe)) return ''
  return safe
}

function read(storage) {
  try {
    const raw = storage?.getItem(KEEP_PLACE_KEY)
    const v = raw ? JSON.parse(raw) : null
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

function write(storage, value) {
  try {
    if (!value.tap && !value.back) storage?.removeItem(KEEP_PLACE_KEY)
    else storage?.setItem(KEEP_PLACE_KEY, JSON.stringify(value))
  } catch { /* private mode: nothing is remembered, and nothing breaks */ }
}

const fresh = (entry, now) => Boolean(entry) && Number.isFinite(entry.at) && now - entry.at >= 0 && now - entry.at <= MAX_AGE_MS

// The thing a signed-out visitor tapped. Returns true when it was kept.
export function rememberTap(storage, { path, action, id } = {}, now = Date.now()) {
  const p = cleanPath(path)
  if (!p || !TAP_ACTIONS.includes(action)) return false
  const tap = { path: pathOnly(p), action, at: now }
  if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)) tap.id = id
  const all = read(storage)
  write(storage, { ...all, tap, back: { path: p, at: now } })
  return true
}

// The tap remembered for this page, once. `only` narrows it to some actions
// (and one listing), so a component takes only what it can reopen itself;
// a tap that is not taken stays for the component that can.
export function takeTap(storage, path, { actions = TAP_ACTIONS, id } = {}, now = Date.now()) {
  const all = read(storage)
  const tap = all.tap
  if (!tap) return null
  if (!fresh(tap, now) || !TAP_ACTIONS.includes(tap.action)) {
    write(storage, { ...all, tap: undefined })
    return null
  }
  if (tap.path !== pathOnly(path)) return null
  if (!actions.includes(tap.action)) return null
  if (id !== undefined && tap.id !== id) return null
  write(storage, { ...all, tap: undefined })
  return { action: tap.action, id: tap.id || '' }
}

// The page a new person will come back to after creating an account.
export function rememberReturn(storage, path, now = Date.now()) {
  const p = cleanPath(path)
  if (!p || p === '/') return false
  write(storage, { ...read(storage), back: { path: p, at: now } })
  return true
}

// That page, once ('' when there is none or it is older than an hour).
export function takeReturn(storage, now = Date.now()) {
  const all = read(storage)
  if (!all.back) return ''
  write(storage, { ...all, back: undefined })
  return fresh(all.back, now) && typeof all.back.path === 'string' ? all.back.path : ''
}

// Sign-out: a remembered tap or page belongs to the person who left.
export function forgetPlace(storage) {
  try { storage?.removeItem(KEEP_PLACE_KEY) } catch { /* nothing to forget */ }
}

export function markHasAccount(storage) {
  try { storage?.setItem(HAS_ACCOUNT_KEY, '1') } catch { /* private mode */ }
}

export function hasAccount(storage) {
  try { return storage?.getItem(HAS_ACCOUNT_KEY) === '1' } catch { return false }
}

// Where a signed-out tap goes: the sign-up page, coming back to `path`.
// (Register.jsx forwards to sign-in for a browser that has had an account.)
export function signUpDoor(path) {
  const p = cleanPath(path)
  return p && p !== '/' ? '/register?next=' + encodeURIComponent(p) : '/register'
}

// Which page /register?next=... should really be for this browser:
// 'login' when the person has had an account here and did not ask for a new
// one (Login's "Sign up" link adds new=1), otherwise 'register'.
export function doorFor({ hasNext = false, known = false, wantsNew = false } = {}) {
  return hasNext && known && !wantsNew ? 'login' : 'register'
}

// The browser's own storage, or null where it is blocked.
export function browserStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null }
}
