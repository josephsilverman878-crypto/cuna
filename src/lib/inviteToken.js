// A brokerage's invitation link: its token, the link itself, and where the
// token is kept while a person signs up. Pure and import-free on purpose
// (src/main.jsx reads a link on every page, so this file is in the first
// download; the rest of the rules are in teamRules.js, which re-exports
// these). Storage is passed in, so it runs under plain Node.
// Tests: tests/team-invites.test.mjs.

export const INVITE_PARAM = 'invite'
export const INVITE_KEY = 'cuna_team_invite'
export const INVITE_KEEP_DAYS = 30
const INVITE_KEEP_MS = INVITE_KEEP_DAYS * 24 * 60 * 60 * 1000

// A token is 64 lower-case hex characters (two random UUIDs, made by the
// database). Anything else is not a token.
export function cleanInviteToken(value) {
  const s = String(value ?? '').trim().toLowerCase()
  return /^[0-9a-f]{64}$/.test(s) ? s : ''
}

// The link the team owner copies and sends themselves. The token is in the
// FRAGMENT (after #), which a browser never sends to a server: it is not in
// Vercel's request log, not in a Referer header, and not in a link preview
// fetched by a chat app.
export function inviteLink(origin, token) {
  const t = cleanInviteToken(token)
  if (!t) return ''
  return `${String(origin || '').replace(/\/+$/, '')}/register/pro#${INVITE_PARAM}=${t}`
}

// The token in a location's hash ('#invite=...'), or ''. Only the fragment
// is read: a token in the query string (?invite=) is ignored on purpose.
export function inviteTokenFromHash(hash) {
  const h = String(hash || '').replace(/^#/, '')
  if (!h) return ''
  try { return cleanInviteToken(new URLSearchParams(h).get(INVITE_PARAM)) } catch { return '' }
}

// Open a link: keep its token, then say what the address bar should show
// (the same page without the fragment), so the token does not stay in the
// address bar, the history or a copied link. -> { kept, url }. `url` is ''
// when there was no token, or it could not be kept (then nothing is
// stripped, and the next page load tries again).
export function takeInviteFromLocation(storage, { hash, pathname = '/', search = '' } = {}, now = Date.now()) {
  const t = inviteTokenFromHash(hash)
  if (!t || !keepInvite(storage, t, now)) return { kept: false, url: '' }
  return { kept: true, url: String(pathname || '/') + String(search || '') }
}

// The token is kept in this browser (one localStorage key) from the moment
// the link is opened until the account that signs in has it tied to itself,
// so it survives sign-up, the confirmation email and verification. It holds
// the token and a time, nothing else. Removed once used, at sign-out, and
// after 30 days. A link alone does nothing: it never joins anyone.
export function keepInvite(storage, token, now = Date.now()) {
  const t = cleanInviteToken(token)
  if (!t) return false
  if (!storage) return false
  try { storage.setItem(INVITE_KEY, JSON.stringify({ t, at: now })); return true } catch { return false }
}

export function keptInvite(storage, now = Date.now()) {
  try {
    const v = JSON.parse(storage?.getItem(INVITE_KEY) || 'null')
    const t = cleanInviteToken(v?.t)
    if (!t || !Number.isFinite(v.at) || now - v.at < 0 || now - v.at > INVITE_KEEP_MS) { if (v) storage?.removeItem(INVITE_KEY); return '' }
    return t
  } catch { return '' }
}

export function forgetInvite(storage) {
  try { storage?.removeItem(INVITE_KEY) } catch { /* private mode */ }
}

// After brokerage_invite_claim(): keep the token only when trying again
// later could still work (the request failed, or 70 is not applied yet).
export function forgetAfterClaim(code) {
  return ['ok', 'confirm', 'gone', 'taken', 'own', 'renter'].includes(code)
}
