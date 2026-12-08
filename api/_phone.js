// Phone verification: settings, the pure parts and the decisions, shared by
// api/phone.js and the tests. The store (database) and the provider (SMS)
// are passed in, so the tests hand in fakes.
// A leading underscore keeps Vercel from exposing this file as a route.
//
// Rules this file keeps (55-phone.sql holds the counting):
//   - A phone number is optional and private. It is only ever used to send
//     the person their own code, and shown to someone else only when its
//     owner shares it inside one conversation (share_contact()).
//   - A signed-in account with a confirmed email is needed before a code is sent.
//   - Limits: codes per number per hour, codes per account per day, wrong
//     attempts per code, a wait before "send again", accounts per number,
//     and a daily cost cap. All settings below.
//   - Nothing here logs or stores a code or a full number. The events table
//     gets a keyed hash of the number (to count), the country, the channel,
//     the result and an estimated cost.
//
// Env (server only; none is a VITE_ variable):
//   PHONE_VERIFY_ENABLED            "true" switches the route on
//   PHONE_CODES_PER_NUMBER_HOUR     default 3
//   PHONE_CODES_PER_ACCOUNT_DAY     default 5
//   PHONE_MAX_WRONG_ATTEMPTS        default 5
//   PHONE_RESEND_WAIT_SECONDS       default 30
//   PHONE_CODE_EXPIRY_SECONDS       default 600 (the provider's own expiry is 10 minutes)
//   PHONE_MAX_ACCOUNTS_PER_NUMBER   default 2
//   PHONE_DAILY_COST_CAP            default 5 (US dollars, estimated)
//   PHONE_PROVIDER                  default twilio (see _phone-provider.js)

import { createHmac } from 'node:crypto'
import { parsePhoneNumberFromString } from 'libphonenumber-js/max'
import { linkSecret } from './_messaging.js'
import { CHANNELS } from './_phone-provider.js'

export function phoneVerifyOn(env = process.env) {
  return String(env.PHONE_VERIFY_ENABLED || '').toLowerCase() === 'true'
}

const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? Math.min(hi, Math.max(lo, n)) : d }
export function phoneRules(env = process.env) {
  return {
    perNumberHour: Math.round(num(env.PHONE_CODES_PER_NUMBER_HOUR, 3, 1, 50)),
    perAccountDay: Math.round(num(env.PHONE_CODES_PER_ACCOUNT_DAY, 5, 1, 100)),
    maxWrong: Math.round(num(env.PHONE_MAX_WRONG_ATTEMPTS, 5, 1, 20)),
    waitSeconds: Math.round(num(env.PHONE_RESEND_WAIT_SECONDS, 30, 0, 600)),
    expirySeconds: Math.round(num(env.PHONE_CODE_EXPIRY_SECONDS, 600, 60, 3600)),
    maxAccounts: Math.round(num(env.PHONE_MAX_ACCOUNTS_PER_NUMBER, 2, 1, 20)),
    dailyCap: num(env.PHONE_DAILY_COST_CAP, 5, 0, 10000),
  }
}

// Estimated cost of one code, in US dollars: the provider's verification fee
// plus what the message costs in that country. Estimates for the cap and the
// admin panel, from the provider's price pages on 2026-12-08; the provider's
// invoice is what counts. Unknown countries are assumed expensive.
const VERIFY_FEE = 0.05
const SMS_COST = { US: 0.0083, CA: 0.0083, GB: 0.056, IN: 0.0832, DE: 0.112, FR: 0.08, ES: 0.1, IT: 0.09, MX: 0.06, BR: 0.06, AU: 0.05, ID: 0.4414, NG: 0.3868 }
const OTHER_SMS = 0.2
const CHANNEL_COST = { call: 0.03, whatsapp: 0.015 }
export function estimateCost(country, channel) {
  const per = channel === 'sms' ? (SMS_COST[String(country || '').toUpperCase()] ?? OTHER_SMS) : (CHANNEL_COST[channel] ?? OTHER_SMS)
  return Math.round((VERIFY_FEE + per) * 10000) / 10000
}

// "+12125550101" from whatever the person typed, or null. The country is the
// one picked in the form; a number typed with its own +code wins.
export function normalizePhone(input, country) {
  const raw = String(input || '').trim()
  if (!raw || raw.length > 32 || /[^\d\s()+.\-]/.test(raw)) return null
  const iso = /^[A-Za-z]{2}$/.test(String(country || '')) ? String(country).toUpperCase() : undefined
  let parsed
  try { parsed = parsePhoneNumberFromString(raw, iso) } catch { return null }
  if (!parsed || !parsed.isValid() || !/^\+[1-9]\d{6,14}$/.test(parsed.number)) return null
  return { e164: parsed.number, country: parsed.country || iso || null }
}

// What the logs and the events table get in place of a number.
export function numberKey(e164, env = process.env) {
  const secret = linkSecret(env)
  if (!secret) return null
  return createHmac('sha256', secret).update('phone:' + e164).digest('hex').slice(0, 40)
}

// One sentence per refusal, safe to show. `code` is what the app switches on.
export const PHONE_MESSAGES = {
  off: 'Phone verification is not available right now.',
  sign_in: 'Sign in first.',
  invalid_number: 'That does not look like a phone number. Check the country and the digits.',
  no_number: 'Add your phone number first.',
  email_unconfirmed: 'Confirm your email address first, then verify your phone.',
  already_verified: 'This number is already verified.',
  wait: 'Give it a moment before asking for another code.',
  number_limit: 'Too many codes were sent to this number. Try again in an hour.',
  account_limit: 'You have asked for the most codes allowed today. Try again tomorrow.',
  cap: 'Phone verification is paused for today. Please try again tomorrow.',
  cannot_receive: 'This number cannot receive the code this way. Try a call instead, or use a mobile number.',
  provider_limit: 'Too many codes were sent to this number. Wait ten minutes and try again.',
  provider_down: 'We could not send a code just now. Please try again in a few minutes.',
  channel: 'That way of getting a code is not available.',
  no_code: 'Ask for a code first.',
  wrong: 'That code is not right. Check it and try again.',
  expired: 'That code has expired. Ask for a new one.',
  too_many: 'Too many wrong tries. Ask for a new code.',
  too_many_accounts: 'This number is already verified on other Cuna accounts. Use a different number.',
  changed: 'Your number changed while this was being checked. Ask for a new code.',
  not_set_up: 'Phone verification is not set up here yet.',
}
const refuse = (code, extra = {}) => ({ ok: false, code, message: PHONE_MESSAGES[code] || PHONE_MESSAGES.provider_down, ...extra })

// ---------------------------------------------------------------- the actions
// Every action takes { userId } already established from the session token.

export async function setNumber({ userId, number, country }, { store }) {
  const parsed = normalizePhone(number, country)
  if (!parsed) return refuse('invalid_number')
  const state = await store.setNumber(userId, parsed.e164, parsed.country)
  const row = await store.phone(userId)
  return { ok: true, state, e164: parsed.e164, country: parsed.country, verified: !!row?.verified_at }
}

export async function removeNumber({ userId }, { store }) {
  await store.removeNumber(userId)
  return { ok: true }
}

export async function sendCode({ userId, channel = 'sms' }, { store, provider, env = process.env }) {
  if (!CHANNELS.includes(channel) || !provider?.channels?.includes(channel)) return refuse('channel')
  const row = await store.phone(userId)
  if (!row) return refuse('no_number')
  const key = numberKey(row.e164, env)
  if (!key) return refuse('not_set_up')
  const rules = phoneRules(env)
  const cost = estimateCost(row.country, channel)
  const gate = await store.beginSend({
    userId, key, country: row.country, channel, cost,
    perNumberHour: rules.perNumberHour, perAccountDay: rules.perAccountDay, waitSeconds: rules.waitSeconds, dailyCap: rules.dailyCap,
  })
  if (!String(gate).startsWith('ok:')) return refuse(PHONE_MESSAGES[gate] ? gate : 'provider_down', gate === 'wait' ? { waitSeconds: rules.waitSeconds } : {})
  const eventId = Number(String(gate).slice(3))

  const out = await provider.start(row.e164, channel)
  if (!out?.ok) {
    const error = out?.error === 'down' || !out?.error ? 'provider_down' : out.error
    // A code that never left costs nothing and does not count against the limits.
    await store.setEvent(eventId, { result: error, cost_estimate: 0 })
    return refuse(error)
  }
  await store.setEvent(eventId, { result: 'sent' })
  return { ok: true, channel, waitSeconds: rules.waitSeconds, expiresInSeconds: rules.expirySeconds }
}

export async function checkCode({ userId, code }, { store, provider, env = process.env }) {
  const row = await store.phone(userId)
  if (!row) return refuse('no_number')
  if (row.verified_at) return { ok: true, verified: true }
  const key = numberKey(row.e164, env)
  if (!key) return refuse('not_set_up')
  const rules = phoneRules(env)
  const gate = await store.checkGate({ userId, key, maxWrong: rules.maxWrong, expirySeconds: rules.expirySeconds })
  if (gate !== 'ok') return refuse(PHONE_MESSAGES[gate] ? gate : 'provider_down')

  const log = (result) => store.logEvent({ user_id: userId, number_key: key, country: row.country, channel: 'sms', kind: 'check', result, cost_estimate: 0 })
  const typed = String(code || '').replace(/\s+/g, '')
  // Not a code at all: counted as a wrong try without asking the provider.
  if (!/^\d{4,10}$/.test(typed)) { await log('wrong'); return refuse('wrong') }

  const out = await provider.check(row.e164, typed)
  if (out?.status === 'approved') {
    const done = await store.finishVerify(userId, row.e164, rules.maxAccounts)
    if (done !== 'ok') { await log(done); return refuse(PHONE_MESSAGES[done] ? done : 'provider_down') }
    await log('approved')
    return { ok: true, verified: true }
  }
  const result = out?.status === 'wrong' ? 'wrong' : out?.status === 'expired' ? 'expired' : out?.status === 'too_many' ? 'too_many' : 'provider_down'
  await log(result)
  return refuse(result)
}
