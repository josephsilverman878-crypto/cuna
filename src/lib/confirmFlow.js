// Sign-up confirmation: the pure parts of /auth/confirm and the "Check your
// email" screen, kept out of the components so they can be tested without a
// browser (tests/auth-confirm.test.mjs).
//
// The link in the confirmation email is
//   https://hellocuna.com/auth/confirm?token_hash=...&type=email&email=...&next=...
// Opening it verifies NOTHING. The page shows the address and one button, and
// only the button calls Supabase. Mail systems that open every link to scan
// it therefore cannot use the link up before the person gets to it.
import { safeNextPath } from './safeNext.js'

export const CONFIRM_TYPES = ['email', 'signup']
export const RESEND_COOLDOWN_SECONDS = 60
export const NEXT_KEY = 'cuna.signup_next'
export const RESEND_KEY = 'cuna.confirm_resent_at'

// Said after every "send me a new link", whatever happened on the server, so
// the page never tells anyone whether an address has an account.
export const RESEND_NEUTRAL = 'If that address has an account waiting to be confirmed, a new link is on its way. It can take a minute.'

const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[^\s@<>"']{2,}$/
export const looksLikeEmail = (v) => typeof v === 'string' && v.length <= 254 && EMAIL.test(v.trim())

// Reads the query string of the link. `ok` is false for a missing or
// malformed link; `email` and `next` are best-effort and never trusted for
// anything but display and a same-site redirect.
export function parseConfirmLink(search) {
  const q = new URLSearchParams(typeof search === 'string' ? search : '')
  const tokenHash = (q.get('token_hash') || '').trim()
  const type = (q.get('type') || '').trim().toLowerCase()
  const rawEmail = (q.get('email') || '').trim()
  const email = looksLikeEmail(rawEmail) ? rawEmail : ''
  const rawNext = q.get('next')
  const next = rawNext ? safeNextPath(rawNext, '') : ''
  const ok = /^[A-Za-z0-9_-]{20,200}$/.test(tokenHash) && CONFIRM_TYPES.includes(type)
  return { ok, tokenHash: ok ? tokenHash : '', type: ok ? type : '', email, next }
}

// Where to go once signed in. A destination carried by the link wins (it
// works on any device); then one remembered by this browser at sign-up; then
// the home route, which sends renters to the chat and posters to their
// dashboard (where an unverified poster sees the pending screen).
export function afterConfirmPath(linkNext, storedNext) {
  const fromLink = safeNextPath(linkNext, '')
  if (fromLink && !fromLink.startsWith('/auth/')) return fromLink
  const stored = safeNextPath(storedNext, '')
  if (stored && !stored.startsWith('/auth/')) return stored
  return '/'
}

// Why verifying failed, in the three ways the page can do something about.
export function confirmErrorKind(error) {
  const code = String(error?.code || '').toLowerCase()
  const msg = String(error?.message || '').toLowerCase()
  const status = Number(error?.status || 0)
  if (/failed to fetch|network|load failed|timeout/.test(msg) || error?.name === 'AuthRetryableFetchError') return 'network'
  if (code === 'otp_expired' || code === 'otp_disabled' || /expired|invalid|already|not found/.test(msg) || status === 401 || status === 403) return 'expired'
  return 'other'
}

// Which screen /auth/confirm shows.
//   phase: 'idle' | 'working' | 'done' | 'expired' | 'failed'
export function confirmView({ link, signedIn, authLoading, phase }) {
  if (phase === 'done') return 'done'
  if (authLoading) return 'loading'
  // Already confirmed and signed in on this browser: nothing to do.
  if (signedIn) return 'go'
  if (phase === 'expired') return 'expired'
  if (!link?.ok) return 'bad_link'
  if (phase === 'working') return 'working'
  if (phase === 'failed') return 'failed'
  return 'ask'
}

// Seconds left before "send again" may be pressed.
export function resendWaitSeconds(lastSentMs, nowMs, cooldown = RESEND_COOLDOWN_SECONDS) {
  const last = Number(lastSentMs)
  if (!Number.isFinite(last) || last <= 0) return 0
  const left = Math.ceil((last + cooldown * 1000 - nowMs) / 1000)
  return left > 0 ? Math.min(left, cooldown) : 0
}

// What to tell the person after asking for a new link. Only a network
// failure is reported; a refusal by the server (unknown address, already
// confirmed, asked too often) reads exactly like a success.
export function resendOutcome(error) {
  if (error && confirmErrorKind(error) === 'network') {
    return { sent: false, message: 'Could not reach Cuna. Check your connection and try again.' }
  }
  return { sent: true, message: RESEND_NEUTRAL }
}
