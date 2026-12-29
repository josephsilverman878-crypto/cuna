// Calls that leave Cuna for another company's server: the email provider
// (Resend) and the public data sites (NYC Open Data, data.ny.gov).
//
// One rule, kept in one place: every such call has a time limit. Without one,
// a provider that is slow holds the request open until the platform kills
// the function. The person waits on a spinner, the daily job never reaches
// its later steps, and whatever was half done stays half done.
//
//   timedFetch()    fetch() with an AbortController behind it. The limit
//                   covers the whole answer, the body included. Out of time
//                   it throws OutboundTimeout (code 'timeout'), exactly where
//                   a dropped connection would have thrown before.
//   resendEmail()   one email to Resend. Never throws. Says what happened:
//                   sent, refused (and why, by the provider's error NAME
//                   only), quota used up, a repeat, or no answer.
//
// Nothing here logs. A caller that logs writes the status and the provider's
// error name, never its message (which can repeat an address) and never a
// payload. A leading underscore keeps Vercel from exposing this file as a route.

import { budgetedSend } from './_email-budget.js'

// The same things under plain names, for the files that build lead emails
// (api/_messaging-store.js, api/_outside-store.js). Those files must never
// hold the word for what a renter can spend, in any spelling, and a test
// reads them for it (tests/lead-email.test.mjs). So they take the daily
// email count from here.
export {
  budgetedSend as countedSend, makeBudget as makeEmailCount, budgetOn as emailCountOn, leadClickUrl,
} from './_email-budget.js'

export const RESEND_TIMEOUT_MS = 10000
export const OPEN_DATA_TIMEOUT_MS = 10000

export class OutboundTimeout extends Error {
  constructor(label, ms) {
    // The name of the service and the limit. Never the address that was called.
    super(`${label} did not answer in ${ms} ms`)
    this.name = 'OutboundTimeout'
    this.code = 'timeout'
  }
}

const NO_BODY = new Set([101, 204, 205, 304])

// fetch(url, init) that gives up after timeoutMs.
//   fetchImpl  the tests hand in a fake; the default is looked up at call
//              time, so a test that swaps globalThis.fetch is honoured too.
//   label      who was called, for the error ("Resend", "NYC Open Data").
// The body is read in full before this returns, so the limit cannot be
// escaped by an answer that sends its headers and then stalls.
export async function timedFetch(url, init = {}, { timeoutMs = RESEND_TIMEOUT_MS, fetchImpl = fetch, label = 'The outside service' } = {}) {
  const ms = Math.max(1, Math.floor(Number(timeoutMs) || 0))
  const controller = new AbortController()
  let timer
  const gaveUp = new Promise((_, reject) => {
    // Reject first, then abort, so the caller always sees the timeout and
    // never the abort error the cancelled call throws a moment later.
    timer = setTimeout(() => { reject(new OutboundTimeout(label, ms)); controller.abort() }, ms)
  })
  const work = (async () => {
    const resp = await fetchImpl(url, { ...init, signal: controller.signal })
    if (typeof Response === 'undefined' || !(resp instanceof Response)) return resp // a test's stand-in
    const body = await resp.arrayBuffer()
    const empty = NO_BODY.has(resp.status) || body.byteLength === 0
    return new Response(empty ? null : body, { status: resp.status, statusText: resp.statusText, headers: resp.headers })
  })()
  // A call that fails after the limit fails into nothing: the caller already has its answer.
  work.catch(() => {})
  try {
    return await Promise.race([work, gaveUp])
  } finally {
    clearTimeout(timer)
  }
}

// ---------------------------------------------------------------- Resend
// Resend answers 429 for three different things. Two of them mean "no more
// email until the quota resets" (the free plan's 100 a day, or the month's
// allowance); the third is "slow down" and passes in a second. Names from
// resend.com/docs/api-reference/errors.
const QUOTA = { daily_quota_exceeded: 'daily', monthly_quota_exceeded: 'monthly' }

// The provider's error name, letters and underscores only.
export const resendErrorName = (body) => String(body?.name || '').replace(/[^a-z_]/gi, '').slice(0, 60)

// Which quota a refusal was about: 'daily', 'monthly' or null.
export function resendQuota(status, body) {
  return status === 429 ? QUOTA[resendErrorName(body)] || null : null
}

// One email. Never throws.
//   ok         Resend took it (or, with an idempotency key, took this very
//              email earlier: it answers 200 with the first one's id and
//              sends nothing more).
//   quota      'daily' | 'monthly' when the account's allowance is used up.
//   duplicate  409: the key is already used for a different email, or the
//              first request is still being handled. Nothing was sent by
//              THIS call, and it is not known here whether the other one went.
//   noAnswer   a timeout or a dropped connection. Not a "no": the email may
//              have gone out.
//   name       the provider's error name, or 'timeout' / 'no_answer'.
//
// The daily email budget (api/_email-budget.js), only when the caller hands
// one in: `budget` (makeBudget(), null when it is off) and `email`
// ({ kind, ref }). Then two more answers are possible, both with ok: false
// and nothing handed to the provider:
//   held       Cuna's own count says the day is full. A row is kept and the
//              email goes out with the next daily job. name is 'held'.
//   full       the same, for an email that is never held. name is 'full'.
// Without a budget this function is exactly what it was.
export async function resendEmail(payload, { budget = null, email = null, ...opts } = {}) {
  if (!budget) return resendNow(payload, opts)
  const out = await budgetedSend(budget, email, () => resendNow(payload, opts))
  if (out?.held || out?.full) {
    return { ok: false, id: null, status: 0, name: out.held ? 'held' : 'full', quota: null, duplicate: false, noAnswer: false, ...out }
  }
  return out
}

async function resendNow(payload, { apiKey, idempotencyKey = '', timeoutMs = RESEND_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const failed = (status, name, extra = {}) => ({ ok: false, id: null, status, name, quota: null, duplicate: false, noAnswer: false, ...extra })
  let resp
  try {
    resp = await timedFetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
    }, { timeoutMs, fetchImpl, label: 'Resend' })
  } catch (err) {
    return failed(0, err?.code === 'timeout' ? 'timeout' : 'no_answer', { noAnswer: true })
  }
  let body = {}
  try { body = (await resp.json()) || {} } catch { body = {} }
  if (resp.ok) return { ok: true, id: body.id || null, status: resp.status, name: '', quota: null, duplicate: false, noAnswer: false }
  return failed(resp.status, resendErrorName(body), { quota: resendQuota(resp.status, body), duplicate: resp.status === 409 })
}
