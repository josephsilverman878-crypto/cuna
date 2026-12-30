// "Add your photos": an agent who is not on Cuna got a lead through Cuna and
// turns that home into a full Cuna listing they control. This file is the
// link in the first email, the check behind the /claim page and the step
// that ties the finished listing back to the renter's conversation.
// A leading underscore keeps Vercel from exposing this file as a route; the
// actions are on POST /api/messages (claim_check, claim_finish).
//
// Flags: OUTSIDE_CLAIM_ENABLED (server) and VITE_OUTSIDE_CLAIM_ENABLED
// (browser). Off in Production until the owner switches them on. With the
// server flag off, no claim is made, the email carries no button and both
// actions answer 404.
//
// The database side is 69-claim-listing.sql (outside_claims and its
// functions, service role only). Until it is applied, every call here finds
// the function missing and answers "not applied": the email goes out as it
// does today, without the button, and the page says the link cannot be used.
//
// The rules:
//   - The link carries a signed token tied to ONE agent and ONE conversation,
//     good for CLAIM_DAYS days. The token itself is never stored: the
//     database keeps its SHA-256 only.
//   - A token works once. Looking at the page uses nothing up; finishing does.
//   - The link is tied to that one agent: finishing needs a sign-in whose
//     confirmed address is the address the lead was emailed to, or one at
//     the same firm's domain (never a shared free-mail domain). The database
//     decides (outside_claim_finish). A forwarded email is not enough.
//   - A link held by an agent who has since asked not to be contacted (or
//     whose address bounced) is inert: "stopped".
//   - Nothing here publishes anything, verifies anyone or changes a listing.
//     The agent signs up at /register/pro, is verified the usual way, and
//     posts through the usual form. claim_finish only records, for a listing
//     that is ALREADY live and owned by a verified poster, that it is the
//     home a conversation was about. The database function checks all of it.
//   - Nothing from the other site is used: the page shows the bedrooms, the
//     area and rent or sale, which is all Cuna holds.

import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { baseUrl, isUuid, linkSecret, safeEqual, sign } from './_links.js'

export const CLAIM_DAYS = 14
export const CLAIM_PATH = '/claim'
const DAY_MS = 86400000

export function claimOn(env = process.env) {
  return env.OUTSIDE_CLAIM_ENABLED === 'true' && !!env.SUPABASE_SERVICE_ROLE_KEY && !!linkSecret(env)
}

// ---------------------------------------------------------------- the token
// c1.<agent id, 32 hex>.<conversation id, 32 hex>.<last good day, base 36>.<32 hex signature>
// Everything in it is covered by the signature, so changing the agent, the
// conversation or the day makes it worthless.
const TOKEN = /^c1\.([0-9a-f]{32})\.([0-9a-f]{32})\.([0-9a-z]{1,8})\.([0-9a-f]{32})$/
const dashed = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
const bare = (id) => String(id).replace(/-/g, '')
const claimParts = (agentId, conversationId, until) => ['outside-claim', agentId, conversationId, String(until)]

// -> { token, hash, expiresAt } or null (no signing key, or not two ids)
export function makeClaimToken({ agentId, conversationId }, env = process.env, now = Date.now()) {
  if (!isUuid(agentId) || !isUuid(conversationId)) return null
  const until = Math.floor(now / DAY_MS) + CLAIM_DAYS
  const sig = sign(claimParts(agentId, conversationId, until), env, 32)
  if (!sig) return null
  const token = `c1.${bare(agentId)}.${bare(conversationId)}.${until.toString(36)}.${sig}`
  return { token, hash: claimHash(token), expiresAt: new Date((until + 1) * DAY_MS).toISOString() }
}

// -> { ok: true, agentId, conversationId } | { ok: false, reason: 'bad' | 'expired' }
// The signature is checked before the day, so an altered token is always
// "bad" and never "expired".
export function readClaimToken(token, env = process.env, now = Date.now()) {
  const m = TOKEN.exec(String(token || '').trim())
  if (!m) return { ok: false, reason: 'bad' }
  const agentId = dashed(m[1]); const conversationId = dashed(m[2])
  const until = Number.parseInt(m[3], 36)
  if (!Number.isFinite(until) || !safeEqual(m[4], sign(claimParts(agentId, conversationId, until), env, 32))) return { ok: false, reason: 'bad' }
  const today = Math.floor(now / DAY_MS)
  if (until < today) return { ok: false, reason: 'expired' }
  if (until > today + CLAIM_DAYS) return { ok: false, reason: 'bad' }
  return { ok: true, agentId, conversationId }
}

// What the database keeps instead of the token.
export const claimHash = (token) => createHash('sha256').update(String(token || '')).digest('hex')

export function claimUrl(token, env = process.env) {
  // The token rides in the fragment (after #), not the query string: a
  // fragment is never sent to a server, so it is in no access log and no
  // Referer header. The page reads it and clears it (src/pages/Claim.jsx).
  return token ? `${baseUrl(env)}${CLAIM_PATH}#t=${token}` : ''
}

// ---------------------------------------------------------------- what people are told
const STILL = 'You can still create an agent account and post your Cuna.'
export const CLAIM_MESSAGES = {
  off: 'This link cannot be used.',
  bad: `This link cannot be used. ${STILL}`,
  not_applied: `This link cannot be used. ${STILL}`,
  unknown: `This link cannot be used. ${STILL}`,
  expired: `This link is more than ${CLAIM_DAYS} days old, so it cannot be used. ${STILL}`,
  used: 'This link has already been used.',
  // The agent it was sent to asked not to be contacted, or the address bounced.
  stopped: 'This link cannot be used.',
  sign_in: 'Sign in to your agent account first.',
  not_poster: 'This link is for an agent account.',
  not_verified: 'Your account has to be verified before a Cuna can go live.',
  // The signed-in account's confirmed address is not the one the lead was
  // emailed to (or one at the same firm), or the listing is someone else's.
  not_yours: 'This link was sent to a different email address, or that Cuna is not yours. Sign in with the address the lead came to.',
  not_live: 'The Cuna has to be live first.',
  not_authorized: 'Tick "I am authorized to advertise this home" first.',
  too_old: 'That Cuna was posted before this lead came in, so it cannot be tied to it.',
  error: 'That did not work just now. Please try again.',
}
export const claimNo = (reason) => ({ ok: false, reason, message: CLAIM_MESSAGES[reason] || CLAIM_MESSAGES.error })

// ---------------------------------------------------------------- the database
// Script 69 is not applied when the function (or its table) is not there.
const NOT_APPLIED = new Set(['PGRST202', '42883', '42P01', 'PGRST205'])
export const notApplied = (err) => NOT_APPLIED.has(String(err?.code || ''))

// Service-role access to the three functions of 69. Each answers null when
// 69 is not applied, and throws for anything else.
export function makeClaimStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const rpc = async (fn, args) => {
    const { data, error } = await db.rpc(fn, args)
    if (error) {
      if (notApplied(error)) return null
      const err = new Error(error.message); err.code = error.code; throw err
    }
    return data
  }
  return {
    async userFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      return error ? null : data?.user?.id || null
    },
    create({ conversationId, tokenHash, kind, days }) {
      return rpc('outside_claim_create', { p_conversation: conversationId, p_token_hash: tokenHash, p_kind: kind, p_days: days })
    },
    check(tokenHash) { return rpc('outside_claim_check', { p_token_hash: tokenHash }) },
    finish({ tokenHash, userId, listingId, authorized }) {
      return rpc('outside_claim_finish', { p_token_hash: tokenHash, p_user: userId, p_listing: listingId, p_authorized: !!authorized })
    },
  }
}

// ---------------------------------------------------------------- the link for the first email
// Makes the claim for a conversation that was just started and answers the
// link for the button, or '' when there must be no button: the feature is
// off, script 69 is not applied, the database said no (the agent asked not
// to be contacted, or the address bounced), or anything failed. It never
// throws: a lead email is never held up by this.
export async function claimLinkFor({ agentId, conversationId, kind }, { claims, env = process.env, now = () => Date.now() } = {}) {
  if (!claimOn(env) || !claims) return ''
  try {
    const made = makeClaimToken({ agentId, conversationId }, env, now())
    if (!made) return ''
    const out = await claims.create({ conversationId, tokenHash: made.hash, kind: kind === 'sale' ? 'sale' : 'rent', days: CLAIM_DAYS })
    return out?.ok === true ? claimUrl(made.token, env) : ''
  } catch (err) {
    console.error('Claim link could not be made:', String(err?.message || '').slice(0, 120))
    return ''
  }
}

// The same link once more, for a first email that could not go out on the
// day its claim was made (the daily email budget held it,
// api/_outside-store.js). A conversation has ONE claim and the database
// keeps only the SHA-256 of its token, so the link cannot be read back. It
// is worked out again instead: the token is made from the two ids and the
// day the claim was made, and it is used only if its SHA-256 is the one the
// database holds.
//   row  what the database keeps of the claim (read by the caller's store):
//        { agent_id, token_hash, listing_kind, created_at, expires_at, used_at }
// Anything else (no claim, a used or expired one, the feature off, a signing
// key that changed) answers no link. Pure, and never throws.
// -> { url, kind }   kind: 'rent' | 'sale' | ''
export function claimLinkAgain({ agentId, conversationId, row }, { env = process.env, now = () => Date.now() } = {}) {
  const none = { url: '', kind: '' }
  try {
    if (!claimOn(env) || !row || row.agent_id !== agentId || !/^[0-9a-f]{64}$/.test(String(row.token_hash || ''))) return none
    const kind = row.listing_kind === 'sale' ? 'sale' : 'rent'
    const made = Date.parse(row.created_at)
    if (row.used_at || !Number.isFinite(made) || !(Date.parse(row.expires_at) > now())) return { url: '', kind }
    // The server's clock and the database's can sit on two sides of
    // midnight, so the day before and the day after are tried as well.
    for (const at of [made, made - DAY_MS, made + DAY_MS]) {
      const again = makeClaimToken({ agentId, conversationId }, env, at)
      if (again && again.hash === row.token_hash && readClaimToken(again.token, env, now()).ok) return { url: claimUrl(again.token, env), kind }
    }
    return { url: '', kind }
  } catch {
    return none
  }
}

// ---------------------------------------------------------------- the two actions
const label = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

// A token as the database sees it: signed by Cuna, not past its day, and
// about the same agent and conversation the row holds.
async function lookUp(token, { claims, env, now }) {
  const read = readClaimToken(token, env, now())
  if (!read.ok) return { no: read.reason }
  const row = await claims.check(claimHash(String(token).trim()))
  if (row === null) return { no: 'not_applied' }
  if (!row?.ok) return { no: ['expired', 'used', 'stopped'].includes(row?.reason) ? row.reason : 'unknown' }
  if (row.agent_id !== read.agentId || row.conversation_id !== read.conversationId) return { no: 'unknown' }
  return { row }
}

// claim_check: what the /claim page shows. No sign-in: the agent has no
// account yet. It reads, and uses nothing up.
// -> { status, json: { ok: true, home: { beds, area, kind } } | { ok: false, reason, message } }
export async function claimCheck({ token }, { claims, env = process.env, now = () => Date.now() }) {
  if (!claimOn(env)) return { status: 404, json: { error: 'Not found' } }
  if (!claims) return { status: 200, json: claimNo('not_applied') }
  const found = await lookUp(token, { claims, env, now })
  if (found.no) return { status: 200, json: claimNo(found.no) }
  return {
    status: 200,
    json: {
      ok: true,
      // Only what Cuna holds: two short labels and rent or sale.
      home: { beds: label(found.row.beds, 30), area: label(found.row.area, 60), kind: found.row.kind === 'sale' ? 'sale' : 'rent' },
    },
  }
}

// claim_finish: the agent's listing is live; tie it to the conversation.
// The database function decides (outside_claim_finish): the caller is a
// verified poster, the listing is theirs and active, the claim is unused and
// in date. It marks the claim used in the same step, so it works once.
// -> { status, json: { ok: true } | { ok: false, reason, message } }
export async function claimFinish({ token, listingId, userId, authorized }, { claims, env = process.env, now = () => Date.now() }) {
  if (!claimOn(env)) return { status: 404, json: { error: 'Not found' } }
  if (!userId) return { status: 401, json: claimNo('sign_in') }
  if (!isUuid(listingId)) return { status: 400, json: claimNo('error') }
  if (authorized !== true) return { status: 200, json: claimNo('not_authorized') }
  if (!claims) return { status: 200, json: claimNo('not_applied') }
  const found = await lookUp(token, { claims, env, now })
  if (found.no) return { status: 200, json: claimNo(found.no) }
  const out = await claims.finish({ tokenHash: claimHash(String(token).trim()), userId, listingId, authorized: true })
  if (out === null) return { status: 200, json: claimNo('not_applied') }
  if (!out?.ok) return { status: 200, json: claimNo(Object.hasOwn(CLAIM_MESSAGES, String(out?.reason)) ? out.reason : 'error') }
  return { status: 200, json: { ok: true } }
}
