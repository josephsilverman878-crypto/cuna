// "Add your photos": the browser side (the server side is api/_claim.js, the
// database side 69-claim-listing.sql). An agent who is not on Cuna got a lead
// through Cuna, tapped the button in that email and landed on /claim. This
// file keeps the link's token through sign-up and verification, says what
// the post form may be filled with, and asks the server to tie the finished
// listing to the renter's conversation.
//
// Off unless VITE_OUTSIDE_CLAIM_ENABLED=true (its server twin is
// OUTSIDE_CLAIM_ENABLED). Off means /claim is "Page not found", the post
// form never looks for a claim, the renter's thread never asks for the
// line, and nothing here talks to the server.
//
// What is remembered, in this browser only (one key, never the database):
// the token, the three things Cuna holds about the home (bedrooms, area,
// rent or sale), and later the id of the listing the agent posted for it.
// It is forgotten when the claim is finished, when the link turns out to be
// used or too old, after CLAIM_KEEP_DAYS, and at sign-out.
//
// Pure on purpose: storage and fetch are passed in, and the flag is read
// behind a guard, so this file loads under plain Node
// (tests/claim-listing.test.mjs).

const ENV = import.meta.env || {}
export const CLAIM_ON = String(ENV.VITE_OUTSIDE_CLAIM_ENABLED || '') === 'true'

export const CLAIM_KEY = 'cuna_claim'
export const CLAIM_KEEP_DAYS = 14
const KEEP_MS = CLAIM_KEEP_DAYS * 86400000
const TOKEN = /^c1\.[0-9a-f]{32}\.[0-9a-f]{32}\.[0-9a-z]{1,8}\.[0-9a-f]{32}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const AUTHORIZED_LABEL = 'I am authorized to advertise this home'
export const POST_NOTE = 'Add the address, your photos and your description.'
export const NOW_ON_CUNA = 'This home is now on Cuna'
const GENERIC = 'That did not work just now. Please try again.'

const short = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

// The home as Cuna holds it: two short labels and rent or sale. Anything
// else handed in is dropped here, so nothing more can reach the form.
export function cleanHome(home) {
  return { beds: short(home?.beds, 30), area: short(home?.area, 60), kind: home?.kind === 'sale' ? 'sale' : 'rent' }
}

// "2 bed in Astoria, for rent" | "Studio, for sale" | "A home for rent"
export function homeLine(home) {
  const h = cleanHome(home)
  const what = [h.beds, h.area].filter(Boolean).join(' in ')
  const how = h.kind === 'sale' ? 'for sale' : 'for rent'
  return what ? `${what}, ${how}` : `A home ${how}`
}

// "2 bed" -> '2', "Studio" -> '0', anything else -> '' (left for the agent).
export function bedsToField(beds) {
  const s = short(beds, 30).toLowerCase()
  if (/^studio\b/.test(s)) return '0'
  const m = /^(\d{1,2})\s*(?:bed|bd|br)/.exec(s)
  return m && Number(m[1]) <= 20 ? String(Number(m[1])) : ''
}

// What the post form is filled with: the number of bedrooms and rent or
// sale. Nothing else. The area is NOT a form field (the neighborhood comes
// from the address the agent types, through the map); it is shown as a
// hint in the note above the form.
export function claimPrefill(home) {
  const h = cleanHome(home)
  const patch = { listing_type: h.kind }
  const beds = bedsToField(h.beds)
  if (beds) patch.bedrooms = beds
  return patch
}

// ---------------------------------------------------------------- remembered in this browser
function read(storage) {
  try {
    const v = JSON.parse(storage?.getItem(CLAIM_KEY) || 'null')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch { return null }
}
function write(storage, value) {
  try { storage?.setItem(CLAIM_KEY, JSON.stringify(value)); return true } catch { return false }
}

export function rememberClaim(storage, { token, home } = {}, now = Date.now()) {
  if (!TOKEN.test(String(token || ''))) return false
  const kept = read(storage)
  // A claim that already has its listing posted is waiting to be finished:
  // another link opened meanwhile never takes its place.
  if (kept && kept.token !== token && UUID.test(String(kept.listingId || '')) && pendingClaim(storage, now)) return false
  // The same link opened again keeps what is already known about it.
  const same = kept?.token === token ? kept : {}
  return write(storage, { ...same, token, home: cleanHome(home), at: same.at || now })
}

// -> { token, home, listingId, authorized } or null
export function pendingClaim(storage, now = Date.now()) {
  const v = read(storage)
  if (!v) return null
  const age = now - Number(v.at)
  if (!TOKEN.test(String(v.token || '')) || !Number.isFinite(age) || age < 0 || age > KEEP_MS) { forgetClaim(storage); return null }
  return { token: v.token, home: cleanHome(v.home), listingId: UUID.test(String(v.listingId || '')) ? v.listingId : '', authorized: v.authorized === true }
}

// The agent posted a listing for this claim and ticked the box: remembered,
// so the claim can be finished later if the listing is not live yet (a
// first listing waiting for a check, for example).
export function attachListing(storage, listingId) {
  const v = read(storage)
  if (!v || !UUID.test(String(listingId || ''))) return false
  return write(storage, { ...v, listingId, authorized: true })
}

export function forgetClaim(storage) {
  try { storage?.removeItem(CLAIM_KEY) } catch { /* nothing to forget */ }
}

// ---------------------------------------------------------------- the server
async function post(fetcher, payload, accessToken) {
  try {
    const resp = await fetcher('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}) },
      body: JSON.stringify(payload),
    })
    const out = await resp.json().catch(() => null)
    if (out && typeof out === 'object' && 'ok' in out) return out
    // 404: the feature is off on the server.
    return { ok: false, reason: resp.status === 404 ? 'off' : 'error', message: resp.status === 404 ? 'This link cannot be used.' : GENERIC }
  } catch {
    return { ok: false, reason: 'error', message: GENERIC }
  }
}

// What /claim shows. -> { ok: true, home } | { ok: false, reason, message }
export async function checkClaim(token, { fetcher = globalThis.fetch } = {}) {
  if (!CLAIM_ON) return { ok: false, reason: 'off', message: 'This link cannot be used.' }
  if (!TOKEN.test(String(token || ''))) return { ok: false, reason: 'bad', message: 'This link cannot be used. You can still create an agent account and post your listing.' }
  const out = await post(fetcher, { action: 'claim_check', token })
  return out.ok ? { ok: true, home: cleanHome(out.home) } : out
}

// A claim that will never work again is forgotten; one that may work later
// (the listing is not live yet, the network failed) is kept.
const FINAL = ['used', 'expired', 'unknown', 'bad', 'stopped', 'not_applied', 'too_old', 'not_yours', 'not_poster']

// Ties the live listing to the conversation. The listing is already posted
// whatever this answers, so the caller only logs a "no".
// -> { ok, reason }
export async function finishClaim(storage, { accessToken, fetcher = globalThis.fetch } = {}) {
  if (!CLAIM_ON) return { ok: false, reason: 'off' }
  const claim = pendingClaim(storage)
  if (!claim || !claim.listingId || !claim.authorized) return { ok: false, reason: 'nothing' }
  if (!accessToken) return { ok: false, reason: 'sign_in' }
  const out = await post(fetcher, { action: 'claim_finish', token: claim.token, listing_id: claim.listingId, authorized: true }, accessToken)
  if (out.ok || FINAL.includes(out.reason)) forgetClaim(storage)
  return { ok: !!out.ok, reason: out.ok ? '' : out.reason || 'error' }
}

// The browser's storage, or null where it is blocked. The same store the
// keep-your-place helper uses (src/lib/keepPlace.js): confirming an email
// address opens a new tab, and the claim has to be there too.
export function claimStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null } catch { return null }
}
