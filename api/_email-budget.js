// The daily email budget, and the record lead emails are tracked from.
//
// The email provider's free plan stops at 100 emails a day. Every mailer of
// Cuna asks here before it hands an email over (api/_outbound.js,
// api/_messaging-store.js, api/send-inquiry.js, api/_verify-email.js):
//
//   send   there is room today: the email goes out and is counted
//   held   the day is full: nothing goes out now. A row is kept (the kind of
//          email and the id of Cuna's own row it is about) and the daily job
//          builds and sends it the next day, leads first (flushHeld() below,
//          the handlers in api/_email-flush.js). Nothing is dropped.
//   full   only for a verification code, which is worthless tomorrow: it is
//          not held. The person is told it could not be sent.
//
// The counting is in the database (74-email-budget-and-tracking.sql:
// email_reserve and friends), by New York day, so every server instance
// sees the same count.
//
// OFF unless EMAIL_BUDGET_ENABLED=true. And inert until script 74 is
// applied: a missing function is noticed (PGRST202 / 42883) and every email
// is sent exactly as before. The same when the database does not answer:
// an email is never lost because the counter could not be reached.
//
// What is written down: a kind, a priority, an id, a state, a date, the
// provider's id for the email, and times. NEVER an address, a subject or a
// body. Nothing here is handed one: reserve() takes { kind, ref, sendAt }
// and nothing else, and a test reads every call.
//
// A leading underscore keeps Vercel from exposing this file as a route.

import { createClient } from '@supabase/supabase-js'
import { nyParts } from '../src/lib/nyTime.js'

export function budgetOn(env = process.env) {
  return env.EMAIL_BUDGET_ENABLED === 'true'
}

// EMAIL_DAILY_LIMIT   the provider's limit for a day (100)
// EMAIL_LEAD_LIMIT    leads, replies to renters and verification codes stop
//                     here (90). The rest is left for the sign-in emails
//                     Supabase sends, which do not pass through this code.
// EMAIL_OTHER_LIMIT   everything else stops here (70)
export function budgetLimits(env = process.env) {
  const whole = (v, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 ? n : d }
  const daily = Math.max(1, whole(env.EMAIL_DAILY_LIMIT, 100))
  const lead = Math.min(whole(env.EMAIL_LEAD_LIMIT, Math.max(0, daily - 10)), daily)
  const other = Math.min(whole(env.EMAIL_OTHER_LIMIT, Math.max(0, daily - 30)), lead)
  return { daily, lead, other }
}

// Every kind of email, its place in the queue and what happens when the day
// is full. Priority 1 goes first.
//   hold    held for the next day (it can be built again from its row)
//   refuse  never held: sent now or not at all
//   count   counted and always sent (see 'note')
export const EMAIL_KINDS = {
  // A lead: someone wants a home, and an agent should hear about it.
  inquiry_lead: { priority: 1, mode: 'hold' },   // tour request or question, to the poster
  message_lead: { priority: 1, mode: 'hold' },   // a renter's message, to the poster
  outside_lead: { priority: 1, mode: 'hold' },   // a renter's message, to an agent who is not on Cuna
  // An answer on its way back to the renter, and the code a person is waiting for.
  message_reply: { priority: 2, mode: 'hold' },
  outside_reply: { priority: 2, mode: 'hold' },
  verify_code: { priority: 2, mode: 'refuse' },
  // Everything else.
  inquiry_copy: { priority: 3, mode: 'hold' },   // the renter's own copy of a tour request
  digest: { priority: 3, mode: 'hold' },         // the daily job sends these again by itself
  freshness: { priority: 3, mode: 'hold' },      // "Is this still available?", the same
  // The few emails that cannot be built again from a row (a verification
  // verdict, "your reply was not added", the owner's note about the daily
  // job). There are a handful a day at most. They are counted, so the count
  // is true, and always sent, so none is lost.
  note: { priority: 3, mode: 'count' },
}
export const LEAD_KINDS = Object.keys(EMAIL_KINDS).filter(k => EMAIL_KINDS[k].priority === 1)

// ---------------------------------------------------------------- New York days
// The budget's day is a New York day, whatever clock the server keeps. Both
// go through nyParts() (src/lib/nyTime.js), the project's one conversion,
// and are covered by `npm run test:tz`.
const PAD = (n) => String(n).padStart(2, '0')

// A moment (ms or ISO) -> 'YYYY-MM-DD' in New York. '' for a moment that
// cannot be read.
export function nyDay(at = Date.now()) {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ''
  const p = nyParts(d)
  return `${p.year}-${PAD(p.month)}-${PAD(p.day)}`
}

// The day after a 'YYYY-MM-DD'. Calendar arithmetic only: no clock, no zone.
export function nyDayAfter(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''))
  if (!m) return ''
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1))
  return `${d.getUTCFullYear()}-${PAD(d.getUTCMonth() + 1)}-${PAD(d.getUTCDate())}`
}

// ---------------------------------------------------------------- the budget
const MISSING = new Set(['PGRST202', '42883', 'PGRST205', '42P01'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
// The provider's id for an email. Anything else (an address, say) is not kept.
const PROVIDER_ID = /^[A-Za-z0-9_-]{1,100}$/
const providerId = (v) => (PROVIDER_ID.test(String(v || '')) ? String(v) : null)
export const BUDGET_TIMEOUT_MS = 4000
// After the database says a function of 74 is not there, it is not asked
// again for this long on this server instance.
export const MISSING_PAUSE_MS = 60000

// The budget, or null when it is switched off or cannot be reached at all.
// null means: every mailer does exactly what it did before this file existed.
//   client  for the tests: anything with rpc(name, args) -> { data, error }
//   quiet   say nothing when script 74 is not there (makeDrain below)
export function makeBudget(env = process.env, { client = null, now = Date.now, quiet = false } = {}) {
  if (!budgetOn(env)) return null
  let db = client
  if (!db) {
    const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
    const key = env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return null
    db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  }
  const limits = budgetLimits(env)
  let missingUntil = 0

  // Never throws. -> { data } | { missing: true } | { error: code }
  const call = async (fn, args) => {
    if (missingUntil > now()) return { missing: true }
    try {
      const q = db.rpc(fn, args)
      const out = await (typeof q?.abortSignal === 'function' ? q.abortSignal(AbortSignal.timeout(BUDGET_TIMEOUT_MS)) : q)
      if (out?.error) {
        const code = String(out.error.code || 'error')
        if (MISSING.has(code)) {
          missingUntil = now() + MISSING_PAUSE_MS
          if (!quiet) console.log('Email budget: script 74 is not applied yet. Email is sent as before.')
          return { missing: true }
        }
        // The code only.
        console.error('Email budget: the database refused ' + fn + ':', code.replace(/[^A-Za-z0-9_]/g, '').slice(0, 20))
        return { error: code }
      }
      return { data: out?.data }
    } catch {
      console.error('Email budget: no answer from the database for ' + fn)
      return { error: 'no_answer' }
    }
  }

  return {
    limits,
    // May this email go out now?
    //   kind    one of EMAIL_KINDS (anything else is counted as a 'note')
    //   ref     the id of Cuna's own row the email is about, or nothing
    //   sendAt  for an email handed over now with a later send time: it
    //           counts on the New York day it goes out
    // -> { decision: 'send' | 'held' | 'full', id, sendOn, inert }
    // `inert`: the counter could not be asked, so the email goes as before
    // and is not counted.
    async reserve({ kind, ref = null, sendAt = null } = {}) {
      const k = Object.hasOwn(EMAIL_KINDS, String(kind)) ? String(kind) : 'note'
      const { priority, mode } = EMAIL_KINDS[k]
      const out = await call('email_reserve', {
        p_kind: k, p_priority: priority, p_ref: UUID.test(String(ref || '')) ? String(ref) : null, p_mode: mode,
        p_send_on: sendAt ? nyDay(sendAt) || null : null,
        p_daily: limits.daily, p_lead: limits.lead, p_other: limits.other,
      })
      const d = out.data
      if (!d || !['send', 'held', 'full'].includes(d.decision)) return { decision: 'send', id: null, sendOn: null, inert: true }
      return { decision: d.decision, id: d.id || null, sendOn: d.send_on || null, inert: false }
    },
    // What became of a reserved email: 'sent' | 'failed' | 'cancelled'.
    async settle(id, status, provider = null) {
      if (!id) return false
      return (await call('email_settle', { p_id: id, p_status: status, p_provider_id: providerId(provider) })).data === true
    },
    // A scheduled email was withdrawn at the provider: its place is free.
    async release(provider) {
      const pid = providerId(provider)
      if (!pid) return false
      return (await call('email_settle', { p_id: null, p_status: 'cancelled', p_provider_id: pid })).data === true
    },
    // 'delivered' | 'opened', from the provider's webhook.
    async event(provider, event, at = null) {
      const pid = providerId(provider)
      if (!pid || (event !== 'delivered' && event !== 'opened')) return false
      const when = at && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : null
      return (await call('email_event', { p_provider_id: pid, p_event: event, p_at: when })).data === true
    },
    // "Post your Cuna free" was followed, for this conversation's lead email.
    async click(ref) {
      if (!UUID.test(String(ref || ''))) return false
      return (await call('email_click', { p_ref: ref, p_at: null })).data === true
    },
    // The held emails that are due, leads first. null when it cannot be read
    // (74 not applied, or no answer): the flush then does nothing.
    async held(limit = FLUSH_ROWS) {
      const out = await call('email_held', { p_limit: limit })
      return Array.isArray(out.data) ? out.data : null
    },
    // A held email could not be sent on its day. It stays held.
    async attempt(id) {
      return (await call('email_attempt', { p_id: id, p_max: FLUSH_TRIES })).data || null
    },
    // Did the email a held row stands for go out after all? True when the
    // log holds an email of the same kind about the same row that was
    // handed to the provider AFTER this one was held. That happens when a
    // held email was sent and its row could then not be closed (the
    // database did not answer): without this look the next daily job would
    // send it a second time. Reads ids, words and times only. Any doubt
    // (no answer, a client that cannot read the table) is "no": an email is
    // sent twice before it is dropped.
    async wentOut(row) {
      if (!row?.id || !UUID.test(String(row.ref || '')) || typeof db?.from !== 'function') return false
      try {
        const { data, error } = await db.from('email_log').select('id, status, created_at').eq('kind', row.kind).eq('ref_id', row.ref)
          .order('created_at', { ascending: true }).limit(200)
        if (error || !Array.isArray(data)) return false
        const held = data.find(r => r.id === row.id)
        if (!held) return false
        const since = Date.parse(held.created_at)
        return data.some(r => r.id !== row.id && (r.status === 'sent' || r.status === 'reserved') && Date.parse(r.created_at) > since)
      } catch { return false }
    },
  }
}

// What is left when the budget is switched OFF: only the three calls the
// next-day send needs (read what is held, close a row, count a failed try).
// Without it, email that was held on the day the switch went off would stay
// held for good: nothing else ever sends a held tour request. The daily job
// uses it to send what is still held, through mailers that no longer count
// or hold anything, and then there is nothing left for it to do.
// It reserves nothing and counts nothing. Silent, and null in effect, when
// script 74 is not applied (held() answers null, the flush does nothing).
//
// Only when EMAIL_BUDGET_ENABLED is SET to something other than 'true'
// ("false", "off"). That is how the budget is switched off. A site where the
// setting was never made has never held an email, so with it absent nothing
// here exists and the daily job asks the database nothing new.
export const drainOn = (env = process.env) => !budgetOn(env) && String(env.EMAIL_BUDGET_ENABLED ?? '').trim() !== ''
export function makeDrain(env = process.env, opts = {}) {
  if (!drainOn(env)) return null
  const b = makeBudget({ ...env, EMAIL_BUDGET_ENABLED: 'true' }, { ...opts, quiet: true })
  if (!b) return null
  return { drain: true, held: b.held, settle: b.settle, attempt: b.attempt, wentOut: async () => false }
}

// One email through the budget. `send` is the mailer's own call to the
// provider, unchanged.
//   budget   makeBudget(), or null: then this IS send(), and nothing else
//   meta     { kind, ref, sendAt }. Missing: counted as a 'note'.
// -> what send() answers, or without calling it:
//      { ok: false, held: true, sendOn }   kept for the next day
//      { ok: false, full: true }           a code, and the day is full
// A send() that throws is passed on as it is. Its place stays taken: no
// answer from the provider is not a "no", the email may have gone out.
export async function budgetedSend(budget, meta, send) {
  if (!budget) return send()
  const r = await budget.reserve(meta && meta.kind ? meta : { kind: 'note' })
  if (r.decision === 'held') return { ok: false, id: null, held: true, sendOn: r.sendOn }
  if (r.decision === 'full') return { ok: false, id: null, full: true }
  const out = await send()
  if (r.id) {
    const ok = out === true || out?.ok === true
    // No answer (a timeout): not known. The place stays taken.
    if (ok) await budget.settle(r.id, 'sent', out?.id)
    else if (!out?.noAnswer) await budget.settle(r.id, 'failed')
  }
  return out
}

// ---------------------------------------------------------------- the next day
export const FLUSH_ROWS = 60
export const FLUSH_TRIES = 5
// Closing a held row after its email went out: how often, and the wait.
export const CLOSE_TRIES = 3
export const CLOSE_WAIT_MS = 400
// The kinds that are one email from one row (api/_inquiry.js).
const ONE_SHOT = new Set(['inquiry_lead', 'inquiry_copy'])

// Sends what was held, leads first (the database orders them). Run by the
// daily job before anything else that sends email.
//   handlers  { [kind]: async (row) -> 'sent' | 'held' | 'nothing' | 'failed' }
//             sent     it went out now (through the budget, as a new row)
//             held     the day is full again: it stays held, nothing lost
//             nothing  there is nothing left to send (it was read on Cuna,
//                      the conversation closed, or another part of the job
//                      sends it by itself)
//             failed   it could not be sent. It stays held and is tried
//                      again tomorrow, FLUSH_TRIES times in all, and is then
//                      marked failed, which /admin counts.
//   deadline  the real time after which no new email is started
// -> counts, or null when there is nothing to ask (74 not applied).
export async function flushHeld({ budget, handlers = {}, now = Date.now, deadline = Infinity, limit = FLUSH_ROWS, sleep = (ms) => new Promise(r => setTimeout(r, ms)) }) {
  if (!budget) return null
  const rows = await budget.held(limit)
  if (rows === null) return null
  const out = { due: rows.length, sent: 0, held: 0, nothing: 0, failed: 0, deferred: 0 }
  for (const row of rows) {
    // Out of time: it stays held and goes with the next run.
    if (now() >= deadline) { out.deferred += 1; continue }
    let result = 'failed'
    try {
      const handler = handlers[row.kind]
      // A tour request or a question is one email built from one row:
      // nothing but this held row says whether it went out. So before it
      // is sent, the log is asked whether it already did (see wentOut()).
      // A message needs no such look: it is rebuilt from the messages that
      // are not yet emailed, and answers "nothing left" by itself.
      const already = ONE_SHOT.has(row.kind) && typeof budget.wentOut === 'function' && await budget.wentOut(row)
      result = already ? 'nothing' : handler ? await handler(row) : 'failed'
    } catch (err) {
      // The reason only.
      console.error('Email flush: one held email failed:', String(err?.message || '').slice(0, 120))
      result = 'failed'
    }
    if (result === 'sent' || result === 'nothing') {
      // The email that went out has its own row. This one is closed, and
      // the answer is read: a row that could not be closed is still held,
      // and would be sent again by the next run. It is tried three times.
      let closed = false
      for (let i = 0; i < CLOSE_TRIES && !closed; i++) {
        if (i > 0) await sleep(CLOSE_WAIT_MS * i)
        closed = (await budget.settle(row.id, 'cancelled')) === true
      }
      if (!closed) {
        // Counted as a try, so it cannot come back every day for ever.
        await budget.attempt(row.id)
        out.unclosed = (out.unclosed || 0) + 1
        console.error('Email flush: a held email was handled but its row could not be closed')
      }
      out[result] += 1
    } else if (result === 'held') {
      out.held += 1
    } else {
      await budget.attempt(row.id)
      out.failed += 1
    }
  }
  return out
}

// ---------------------------------------------------------------- the click
// "Post your Cuna free" in an email to an outside agent, when it goes to
// /for-brokers: a link to Cuna's own server, which counts the click and
// sends the browser on. The destination is one of a fixed list, named by a
// short word: never an address taken from the link. The link holds the
// conversation's id and a signature over both, nothing secret.
export const CLICK_DESTINATIONS = { brokers: '/for-brokers' }

// signFn: sign() of api/_links.js. -> the link, or '' (then the caller keeps
// the plain link it had).
export function leadClickUrl({ ref, dest = 'brokers', base, signFn, env = process.env }) {
  if (!UUID.test(String(ref || '')) || !Object.hasOwn(CLICK_DESTINATIONS, dest) || !base) return ''
  const sig = signFn(['lead-click', dest, ref], env, 24)
  return sig ? `${base}/api/messages?lc=${ref}&d=${dest}&s=${sig}` : ''
}

// -> { path, ref } for a link Cuna signed, else null.
export function readLeadClick(query, { signFn, safeEqualFn, env = process.env }) {
  const ref = String(query?.lc || '')
  const dest = String(query?.d || '')
  if (!UUID.test(ref) || !Object.hasOwn(CLICK_DESTINATIONS, dest)) return null
  const want = signFn(['lead-click', dest, ref], env, 24)
  if (!want || !safeEqualFn(String(query?.s || ''), want)) return null
  return { path: CLICK_DESTINATIONS[dest], ref }
}
