// Agent verification: the decisions behind POST /api/verify.
//
// The store (database), the State lookup and the mailer are passed in, so
// the tests hand in fakes. The rules themselves are in src/lib/verifyRules.js
// and the counting is in the database (60-verify-agents.sql). Contract:
// docs/verification-build-contract.md, section 4.
//
// Nothing here logs an email address, a code, or a hash of either. A leading
// underscore keeps Vercel from exposing this file as a route.

import { createHmac, randomInt } from 'node:crypto'
import { isUuid } from './_links.js'
import {
  REFUSE_REASONS, emailParts, licenseKey, maskEmail, pickLicenseRow, snapshotFromRow, typedNameMatches,
  workEmailVerdict,
} from '../src/lib/verifyRules.js'
import { renderCode, renderRefused, renderReview, renderVerified } from './_verify-email.js'

// ---------------------------------------------------------------- flags
// The only place these two names are read.
export function verifyOn(env = process.env) {
  return env.POSTER_VERIFY_ENABLED === 'true'
}
export function workEmailOn(env = process.env) {
  return verifyOn(env) && env.POSTER_WORK_EMAIL_ENABLED === 'true'
}

// ---------------------------------------------------------------- settings
function whole(value, fallback, min, max) {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback
}

export function verifySettings(env = process.env) {
  return {
    claimsPerDay: whole(env.VERIFY_CLAIMS_PER_DAY, 10, 1, 1000),
    codesPerAccountDay: whole(env.WORK_EMAIL_CODES_PER_ACCOUNT_DAY, 5, 1, 100),
    codesPerAddressDay: whole(env.WORK_EMAIL_CODES_PER_ADDRESS_DAY, 3, 1, 100),
    codesPerDomainDay: whole(env.WORK_EMAIL_CODES_PER_DOMAIN_DAY, 20, 1, 10000),
    maxWrong: whole(env.WORK_EMAIL_MAX_WRONG, 5, 1, 20),
    codeTtlSeconds: whole(env.WORK_EMAIL_CODE_TTL_SECONDS, 600, 60, 3600),
    resendWaitSeconds: whole(env.WORK_EMAIL_RESEND_WAIT_SECONDS, 60, 0, 3600),
    adminEmail: String(env.VERIFY_ADMIN_EMAIL || '').trim() || 'team@hellocuna.com',
  }
}

// ---------------------------------------------------------------- hashing
// VERIFY_HASH_SECRET when it is long enough, otherwise a key derived from
// the service-role key (the _links.js pattern). Server only.
export function hashSecret(env = process.env) {
  if (env.VERIFY_HASH_SECRET && env.VERIFY_HASH_SECRET.length >= 24) return env.VERIFY_HASH_SECRET
  if (env.SUPABASE_SERVICE_ROLE_KEY) {
    return createHmac('sha256', env.SUPABASE_SERVICE_ROLE_KEY).update('cuna-verify-hash-v1').digest('hex')
  }
  return ''
}

export function verifyHash(kind, value, env = process.env) {
  const secret = hashSecret(env)
  if (!secret) throw new Error('no hash key')
  return createHmac('sha256', secret).update('verify:' + kind + ':' + value).digest('hex').slice(0, 40)
}

// ---------------------------------------------------------------- messages
const PERSON = 'A person at Cuna can check you instead.'
export const VERIFY_MESSAGES = {
  // route
  sign_in: 'Please sign in again.',
  not_set_up: 'Verification is not set up yet. Please try again later.',
  down: 'Something went wrong on our side. Nothing was changed. Please try again.',
  bad_request: 'Bad request',
  // license_claim
  bad_number: 'That does not look like a New York license number. It is 8 to 12 letters and digits. Check the number on your license.',
  email_unconfirmed: 'Confirm your email address first. Open the email we sent you and tap the link.',
  not_poster: 'Only agent and owner accounts can be verified.',
  refused: 'We could not verify this account. If this is wrong, write to support@hellocuna.com and a person will look again.',
  limit: 'That is a lot of tries for one day. Please try again tomorrow.',
  not_found: 'We could not find an active New York license with this number. Check the number on your license. A license issued or renewed in the last few days may not be listed yet. Try again in a few days, or write to support@hellocuna.com.',
  office: 'This number belongs to an office, not a person. Enter your own license number.',
  no_brokerage: 'New York State lists this license without a brokerage. Ask your broker to add you with the State, then try again.',
  state_down: "We cannot reach the State's records right now. Nothing was changed. Please try again in a few minutes.",
  // work email
  off: 'This way of confirming is not available right now. ' + PERSON,
  bad_email: 'That does not look like an email address. Check it and try again.',
  free_mail: 'We need an address at your brokerage, not a personal or franchise-wide one. ' + PERSON,
  individual_broker: 'Brokers licensed in their own name are checked by a person at Cuna.',
  referral: 'Agents at a referral company are checked by a person at Cuna.',
  surname: 'We could not match this address to your name. ' + PERSON,
  not_l1: 'Check your license first, then confirm it is you.',
  unknown_domain: 'We do not have this address on file for your brokerage yet. ' + PERSON,
  address_used: 'This address already confirmed another Cuna account. ' + PERSON,
  license_taken: 'Another Cuna account is using this license. If it is yours, ask a person at Cuna to look.',
  wait: 'We just sent a code. Give it a minute, then ask for a new one.',
  account_limit: 'That is a lot of codes for one day. Try again tomorrow, or pick another way.',
  address_limit: 'That is a lot of codes for this address today. Try again tomorrow, or pick another way.',
  domain_limit: 'We cannot send more codes to this brokerage today. Try again tomorrow, or pick another way.',
  send_failed: 'We could not send the email. Please try again in a few minutes.',
  wrong: 'That code did not match.',
  expired: 'That code has run out. Ask for a new one.',
  too_many: 'Too many tries. Ask for a new code, or pick another way.',
  no_code: 'Ask for a code first.',
  // review_request
  already: 'A person at Cuna is already looking at your account.',
  verified: 'You are already verified.',
  no_license: 'Check your license first, then ask for a review.',
  // admin_decide
  not_admin: 'Not authorized',
  no_check: 'This account has no license check to approve yet.',
  bad_reason: 'Pick a reason.',
}

const refuse = (code, extra = {}) => {
  // A code this file does not know is a fault, not a refusal: fail closed.
  if (!VERIFY_MESSAGES[code]) throw new Error('unexpected answer')
  return { ok: false, code, message: VERIFY_MESSAGES[code], ...extra }
}

// ---------------------------------------------------------------- shapes
// V, the verification object, from a poster_verification row. After a proof
// the row is level 2, where "taken" cannot be true (unique index).
export function verificationFromRow(row, taken = false) {
  if (!row) return null
  const day = (v) => (v ? String(v).slice(0, 10) : null)
  return {
    track: row.track,
    level: row.level,
    state: row.state,
    state_reason: row.state_reason ?? null,
    license_tail: row.dos_license_number ? String(row.dos_license_number).slice(-4) : null,
    holder_name: row.dos_holder_name ?? null,
    license_type: row.dos_license_type ?? null,
    business_name: row.dos_business_name ?? null,
    expires_on: day(row.dos_expires_on),
    name_match: row.name_match ?? null,
    person_proof: row.person_proof ?? null,
    proved_on: day(row.person_proved_at),
    review_requested_at: row.review_requested_at ?? null,
    l2_due_by: row.l2_due_by ?? null,
    taken: !!taken,
  }
}

const snapshotOfRow = (row) => ({
  holder_name: row.dos_holder_name,
  license_type: row.dos_license_type,
  business_name: row.dos_business_name,
})

const seconds = (at, now) => Math.floor((Date.parse(at || '') || now()) / 1000)

// Level 2 reached: tell the agent. Never throws; a lost email is not a
// reason to undo a proof.
async function sendVerified({ profileId, to, at }, { mailer, env, now }) {
  try {
    if (!to) return false
    const out = await mailer({ to, ...renderVerified(env), idempotencyKey: `verify-ok-${profileId}-${seconds(at, now)}` })
    return !!out?.ok
  } catch { return false }
}

// The sign-up address answers that are told to the screen. A free-mail
// address is the ordinary case (the agent types a work address next) and is
// not one of them.
const AUTO_CODES = new Set(['surname', 'unknown_domain', 'individual_broker', 'referral'])

// ---------------------------------------------------------------- actions
// Each takes ({ user: { id, email }, ...fields }, { store, state, mailer, env, now })
// and returns the JSON answer. A refusal is an answer, not an error.

export async function licenseClaim({ user, license_number: typed }, deps) {
  const { store, state, env } = deps
  const key = licenseKey(typed)
  if (!key) return refuse('bad_number')

  const gate = await store.claimGate(user.id, verifySettings(env).claimsPerDay)
  if (!gate?.ok) return refuse(gate?.code)

  let rows
  try { rows = await state.license(key) } catch { return refuse('state_down') }
  if (!Array.isArray(rows)) return refuse('state_down')
  // Only rows for the number that was typed, whatever came back.
  const picked = pickLicenseRow(rows.filter(r => licenseKey(r?.license_number) === key))
  if (picked.status !== 'found') {
    await store.event(user.id, 'license_check', picked.status, {})
    return refuse(picked.status)
  }

  const snapshot = snapshotFromRow(picked.row)
  const nameMatch = typedNameMatches(gate.name, snapshot.holder_name)
  let verification = await store.licenseStore(user.id, snapshot, nameMatch, null)
  let auto = null
  // Why the sign-up address did not confirm the person, when that is worth
  // saying: the screen then leads with "Have a person at Cuna check"
  // instead of asking for the same address again.
  let autoCode = null

  // The sign-up address may already prove the person. Anything short of a
  // clean "ok" leaves the account where it is and is not an error.
  if (workEmailOn(env) && verification?.level === 1 && verification.state === 'open' && !verification.taken) {
    try {
      const parts = emailParts(gate.email)
      const verdict = workEmailVerdict({ address: gate.email, typedName: gate.name, snapshot })
      if (parts && AUTO_CODES.has(verdict)) autoCode = verdict
      if (parts && verdict === 'ok') {
        const address = parts.local + '@' + parts.domain
        const pass = await store.workEmailPass(user.id, verifyHash('address', address, env), parts.domain)
        if (AUTO_CODES.has(pass)) autoCode = pass
        if (pass === 'ok') {
          const row = await store.row(user.id)
          if (row?.level === 2) {
            verification = verificationFromRow(row)
            auto = 'work_email'
            await sendVerified({ profileId: user.id, to: gate.email, at: row.person_proved_at }, deps)
          }
        }
      }
    } catch (err) {
      console.error('Verify: sign-up address step failed:', err.message)
    }
  }
  return {
    ok: true, result: nameMatch ? 'matched' : 'name_differs', auto, verification,
    ...(autoCode && !auto ? { auto_code: autoCode, auto_message: VERIFY_MESSAGES[autoCode] } : {}),
  }
}

export async function workEmailSend({ user, email }, deps) {
  const { store, mailer, env } = deps
  if (!workEmailOn(env)) return refuse('off')
  const s = verifySettings(env)

  const row = await store.row(user.id)
  if (!row || row.track !== 'agent' || row.level !== 1 || row.state !== 'open') return refuse('not_l1')
  const profile = await store.profile(user.id)
  const verdict = workEmailVerdict({ address: email, typedName: profile?.name, snapshot: snapshotOfRow(row) })
  if (verdict !== 'ok') return refuse(verdict)

  const parts = emailParts(email)
  // The mailbox that is hashed is the mailbox that is mailed.
  const address = parts.local + '@' + parts.domain
  const code = String(randomInt(0, 1000000)).padStart(6, '0')
  const codeHash = verifyHash('code', user.id + ':' + code, env)
  const begin = await store.workEmailBegin({
    profileId: user.id, addressHash: verifyHash('address', address, env), domain: parts.domain, codeHash,
    ttlSeconds: s.codeTtlSeconds, waitSeconds: s.resendWaitSeconds,
    perAccountDay: s.codesPerAccountDay, perAddressDay: s.codesPerAddressDay, perDomainDay: s.codesPerDomainDay,
  })
  if (begin !== 'ok') return refuse(begin)

  let sent = false
  try {
    const out = await mailer({
      to: address,
      ...renderCode({ code, licenseTail: String(row.dos_license_number || '').slice(-4), minutes: Math.round(s.codeTtlSeconds / 60) }),
      idempotencyKey: `verify-code-${user.id}-${codeHash.slice(0, 16)}`,
      // Never held for tomorrow: a code works for minutes (api/_email-budget.js).
      email: { kind: 'verify_code' },
    })
    sent = !!out?.ok
  } catch { sent = false }
  // The count stays: that is the safe side.
  if (!sent) return refuse('send_failed')
  return { ok: true, sent_to: maskEmail(address), expires_in_seconds: s.codeTtlSeconds, wait_seconds: s.resendWaitSeconds }
}

export async function workEmailCheck({ user, code }, deps) {
  const { store, env } = deps
  if (!workEmailOn(env)) return refuse('off')
  const typed = String(code ?? '').replace(/\s+/g, '')
  // Anything that is not six digits can never match, and the database
  // counts it as a wrong try.
  const codeHash = verifyHash('code', user.id + ':' + (/^\d{6}$/.test(typed) ? typed : 'not-a-code'), env)
  const out = String(await store.workEmailCheck(user.id, codeHash, verifySettings(env).maxWrong) || '')
  if (out.startsWith('wrong:')) {
    const left = Math.max(0, Number.parseInt(out.slice(6), 10) || 0)
    const tries = left === 1 ? '1 try' : left + ' tries'
    return refuse('wrong', { tries_left: left, message: `${VERIFY_MESSAGES.wrong} You have ${tries} left.` })
  }
  if (out !== 'ok') return refuse(out)
  const row = await store.row(user.id)
  if (!row || row.level !== 2) throw new Error('proof not stored')
  await sendVerified({ profileId: user.id, to: user.email, at: row.person_proved_at }, deps)
  return { ok: true, verification: verificationFromRow(row) }
}

export async function reviewRequest({ user }, deps) {
  const { store, mailer, env, now } = deps
  const out = await store.reviewRequest(user.id)
  if (out?.code !== 'ok') return refuse(out?.code)
  // Tell the admin someone is waiting, the moment they ask. The request
  // stands either way. The notice also counts everyone in the queue, so one
  // that was lost earlier is made up for by the next.
  try {
    const [row, profile, queue] = await Promise.all([
      store.row(user.id), store.profile(user.id),
      // The count is extra: without it the notice still goes.
      typeof store.waiting === 'function' ? store.waiting().catch(() => null) : null,
    ])
    const sent = await mailer({
      to: verifySettings(env).adminEmail,
      ...renderReview({
        name: profile?.name, owner: row?.track === 'owner', holderName: row?.dos_holder_name,
        licenseType: row?.dos_license_type, businessName: row?.dos_business_name, nameMatch: row?.name_match,
        waiting: queue?.count, oldest: queue?.oldest,
      }, env),
      idempotencyKey: `verify-review-${user.id}-${seconds(out.requested_at, now)}`,
    })
    // Why only, and how many are waiting. Never who, and never an address.
    // (A double call with the same key and a different count is refused by
    // the provider as a repeat and lands here too: the first one went.)
    if (!sent?.ok) console.error('Verify: review notice not sent:', sent?.skipped || 'failed', 'waiting:', queue?.count ?? 'unknown')
  } catch (err) {
    console.error('Verify: review notice failed:', err.message)
  }
  return { ok: true, state: 'in_review' }
}

export async function adminDecide({ user, profile_id: profileId, decision, reason }, deps) {
  const { store, mailer, env, now } = deps
  if (!isUuid(profileId) || !['approve', 'refuse'].includes(decision)) return refuse('bad_request')
  if (decision === 'refuse' && !Object.hasOwn(REFUSE_REASONS, String(reason || ''))) return refuse('bad_reason')

  // The database decides who is an admin; the id comes from the token.
  const out = await store.adminDecide(user.id, profileId, decision, decision === 'refuse' ? reason : null)
  // Approve on a refused account that has no license check only puts it back
  // to the start (the person can check a license again). Nobody is verified
  // by that, so no email says so.
  if (out?.code === 'reopened') return { ok: true, result: 'reopened', emailed: false }
  if (out?.code !== 'approved' && out?.code !== 'refused') return refuse(out?.code)

  let emailed = false
  try {
    if (out.code === 'approved') {
      emailed = await sendVerified({ profileId, to: out.email, at: out.at }, deps)
    } else if (out.email) {
      const sent = await mailer({
        to: out.email,
        ...renderRefused({ reason: REFUSE_REASONS[out.reason] || REFUSE_REASONS[reason] }, env),
        idempotencyKey: `verify-no-${profileId}-${seconds(out.at, now)}`,
      })
      emailed = !!sent?.ok
    }
  } catch { emailed = false }
  return { ok: true, result: out.code, emailed }
}

export const VERIFY_ACTIONS = {
  license_claim: licenseClaim,
  work_email_send: workEmailSend,
  work_email_check: workEmailCheck,
  review_request: reviewRequest,
  admin_decide: adminDecide,
}

// ---------------------------------------------------------------- the route
// make = { store(env), state(env), mailer(env) }. Order matters: with the
// flag off this answers 404 before the body, the token or the database is
// touched, and before any of the three is made.
export async function handleVerify(req, res, make, env = process.env) {
  if (!verifyOn(env)) return res.status(404).json({ error: 'Not found' })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const body = req.body && typeof req.body === 'object' ? req.body : {}
  const action = typeof body.action === 'string' ? body.action : ''
  const run = Object.hasOwn(VERIFY_ACTIONS, action) ? VERIFY_ACTIONS[action] : null
  if (!run) return res.status(400).json({ ok: false, code: 'bad_request', message: VERIFY_MESSAGES.bad_request })

  const store = hashSecret(env) ? make.store(env) : null
  if (!store) return res.status(503).json({ ok: false, code: 'not_set_up', message: VERIFY_MESSAGES.not_set_up })

  const text = (v) => (typeof v === 'string' ? v : '')
  try {
    const auth = text(req.headers?.authorization)
    const user = await store.userFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
    if (!user?.id) return res.status(401).json({ ok: false, code: 'sign_in', message: VERIFY_MESSAGES.sign_in })

    const out = await run({
      user,
      license_number: text(body.license_number),
      email: text(body.email),
      code: typeof body.code === 'number' ? String(body.code) : text(body.code),
      profile_id: text(body.profile_id),
      decision: text(body.decision),
      reason: text(body.reason),
    }, { store, state: make.state(env), mailer: make.mailer(env), env, now: () => Date.now() })
    return res.status(out.code === 'not_admin' ? 403 : 200).json(out)
  } catch (err) {
    // The action and the reason only. Never an address or a code.
    console.error('Verify failed:', action, err?.message)
    return res.status(500).json({ ok: false, code: 'down', message: VERIFY_MESSAGES.down })
  }
}
