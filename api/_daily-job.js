// The daily job: everything Cuna does once a day, run by Vercel Cron through
// api/alerts-digest.js. Four stages, in this order:
//
//   1. keepalive        one small database read, whatever the flags say, so
//                       the database is touched every day (a free Supabase
//                       project pauses after a week with no activity).
//      email_flush      only with EMAIL_BUDGET_ENABLED=true and script 74
//                       applied: the email the daily email budget held
//                       yesterday goes out now, leads first, before any
//                       other stage sends (api/_email-budget.js,
//                       api/_email-flush.js). It is not one of the four
//                       stages: with the flag off or the script missing it
//                       leaves no trace in the answer, and a flush that
//                       fails is logged and never fails the job (what it
//                       did not send stays held for tomorrow).
//   2. digest           the saved-listing alert emails (ALERT_EMAILS_ENABLED).
//                       First, because renters wait for these.
//   3. freshness        "Is this still available?" (api/_freshness.js,
//                       LISTING_FRESHNESS_ENABLED).
//   4. license_recheck  the license re-check (api/_verify-recheck.js).
//
// Each stage is on its own: one that throws, or never answers, is reported
// as failed and the next one still runs. The job keeps its own clock and
// stops starting new work before Vercel's limit for the function
// (vercel.json), so it is never cut off in the middle of a step.
//
// A stage that RAN is still reported as failed when what it was for did not
// happen: it tried to send email and not one got through (emails_failed), or
// an alert email went out and its rows could not be marked, so it will go
// out again tomorrow (unmarked). Some emails failing while others got
// through is not a failed stage; the count is in the answer and on the
// summary line. A re-check there was no time left to start is 'deferred',
// not failed: it runs with tomorrow's job.
//
// The answer and the log line hold counts and states only: no address, no
// name, no text of any email.
//
// AFTER the four stages, two small things (api/_job-report.js), neither of
// which can change the answer's status or stop the other:
//   - When a stage failed, the owner gets one short plain-text email with
//     the stage names, states and counts. Never on a good day. A run that
//     repeats the same failure the same day sends nothing more (one key per
//     day and set of failed stages, whatever the counts).
//   - The run is recorded in job_runs through job_run_record()
//     (65-job-runs.sql): times, states and counts. Until that script is
//     applied the call is refused, one calm line is logged and the job
//     carries on exactly as before.
//
// A leading underscore keeps Vercel from exposing this file as a route.

import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { renderDigest } from './_alerts-email.js'
import { ROUTES } from '../src/lib/nav.js'
import { freshnessOn, runFromCron as runFreshness } from './_freshness.js'
import { RECHECK_DEADLINE_MS, recheckOn, runFromCron as runLicenseRecheck } from './_verify-recheck.js'
import { resendEmail } from './_outbound.js'
import { jobReport, needsOwnerAlert, ownerAlertKey, ownerRecipient, renderOwnerAlert } from './_job-report.js'
import { flushHeld, makeBudget, makeDrain } from './_email-budget.js'
import { makeFlushHandlers } from './_email-flush.js'

// The job's own clock. vercel.json gives api/alerts-digest.js 60 seconds, the
// most the Hobby plan allows whether or not Fluid compute is on, so the job
// plans for 50 and keeps the rest for the last step in flight and the
// answer. If maxDuration is ever raised, raise this with it (a test holds
// the two together).
export const JOB_BUDGET_MS = 50000
// One email in the job may wait this long for the provider.
export const CRON_SEND_TIMEOUT_MS = 8000
export const KEEPALIVE_TIMEOUT_MS = 5000
// After the stages: the owner's email (only when a stage failed) and the
// record of the run. Together they end at most JOB_TAIL_MS after the budget,
// which is still inside Vercel's limit (a test holds the sum). The last
// stage may itself end 5 seconds after the budget, so on the worst day each
// of the two gets under two seconds, and gives up rather than be cut off.
export const JOB_TAIL_MS = 8500
export const OWNER_ALERT_TIMEOUT_MS = 4000
export const RECORD_TIMEOUT_MS = 3000
// The license re-check is the last stage and gets what is left of the clock.
// It is not started in the last 8% of the budget: by then less than 8
// seconds are left (the 4 seconds of grace included), which is not enough
// for its first reads of the State's list (each may wait 8 seconds). It
// would only time out and turn an ordinary busy day into a failed job.
export const RECHECK_LAST_START = 0.92
// The flush of held email: no new email is started after this share of the
// budget, and the stage is given up on at the second.
export const FLUSH_DEADLINE = 0.22
export const FLUSH_HARD_END = 0.3
// Not-yet-emailed rows read per run. A user with more gets the rest next run.
export const DIGEST_ROWS = 500
const CHUNK = 100

// ---------------------------------------------------------------- the digest
// One key per email: this person, this day, exactly these rows. The provider
// keeps it for 24 hours. A run that is repeated the same day (a retry, or the
// job fired twice) hands over the same key with the same email and nothing
// goes out again. Hashed, so the key itself says nothing about anybody.
export function digestEmailKey(userId, day, ids) {
  const hash = createHash('sha256').update([userId, day, ...[...ids].sort()].join('|')).digest('hex').slice(0, 40)
  return 'alert-digest/' + hash
}

// Sends each user ONE email with their notifications that were not emailed
// yet, then stamps emailed_at. Returns counts. Throws only when it cannot
// read what it needs: then nothing was sent and nothing was stamped.
//   store     { unsent, markEmailed, profiles, listings }
//   send      (payload, { idempotencyKey }) -> { ok, quota }
//   deadline  the real time after which no new email is started
//   mail      shared with the other stages: { quota }
export async function runDigest({ store, send, env = process.env, now = Date.now, deadline = Infinity, mail = { quota: null } }) {
  // Everything not yet emailed, oldest first, capped per run.
  const rows = await store.unsent(DIGEST_ROWS)
  if (!rows || rows.length === 0) return { users: 0, sent: 0 }
  const stamp = new Date(now()).toISOString()

  // Saved-search matches go out only behind their own flag (default off).
  // Otherwise they are marked handled, so they never pile up into one giant
  // first email later. The bell shows them regardless.
  let savedSearchSuppressed = 0
  let live = rows
  if (env.SAVED_SEARCH_EMAILS_ENABLED !== 'true') {
    const ssIds = rows.filter(r => r.kind === 'saved_search').map(r => r.id)
    if (ssIds.length) {
      try {
        await store.markEmailed(ssIds, stamp)
        savedSearchSuppressed = ssIds.length
      } catch (err) {
        // They stay in the queue for the next run. Still never emailed.
        console.error('Alert digest: saved-search rows could not be marked handled:', String(err?.message || '').slice(0, 120))
      }
    }
    live = rows.filter(r => r.kind !== 'saved_search')
    if (live.length === 0) return { users: 0, sent: 0, savedSearchSuppressed }
  }

  const byUser = new Map()
  for (const r of live) {
    if (!byUser.has(r.user_id)) byUser.set(r.user_id, [])
    byUser.get(r.user_id).push(r)
  }
  const userIds = [...byUser.keys()]
  const listingIds = [...new Set(live.map(r => r.listing_id).filter(Boolean))]

  // A read that fails throws. It must: an empty answer here would look like
  // "nobody has an address", and every row would be marked handled unsent.
  const [profiles, listings] = await Promise.all([
    store.profiles(userIds),
    listingIds.length ? store.listings(listingIds) : [],
  ])
  console.log('Alert digest: unemailed rows', rows.length, 'emailable', live.length, 'users', userIds.length, 'listings', listingIds.length, 'saved-search rows suppressed', savedSearchSuppressed)
  const emailOf = new Map((profiles || []).map(p => [p.id, p]))
  const listingOf = new Map((listings || []).map(l => [l.id, l]))

  const base = String(env.PUBLIC_BASE_URL || '').replace(/\/$/, '')
  const testRecipient = env.INQUIRY_TEST_RECIPIENT
  const day = stamp.slice(0, 10)
  let sent = 0, suppressed = 0, failed = 0, held = 0, deferred = 0, unmarked = 0

  for (const [userId, items] of byUser) {
    // Out of time: what is left stays unsent and goes out with the next run.
    if (now() >= deadline) { deferred += 1; continue }
    const prof = emailOf.get(userId)
    const ids = items.map(i => i.id)
    try {
      // Emails follow the save itself (no per-user switch): a renter stops them
      // by unsaving the listing, which stops the notifications too. Only a user
      // with no email address is skipped; their rows are marked handled so the
      // queue does not grow forever.
      if (!prof?.email) {
        await store.markEmailed(ids, stamp)
        suppressed += 1
        continue
      }
      // The provider said its quota is used up: do not ask again today.
      if (mail.quota) { held += 1; continue }

      // Saved-search matches are their own section: one entry per new listing.
      const matches = items
        .filter(r => r.kind === 'saved_search')
        .map(r => ({ listing: listingOf.get(r.listing_id) || { id: r.listing_id, address: r.message, status: null }, line: r.line || r.message }))

      // Group this user's saved-listing rows by listing, in the order the listings first changed.
      const groups = []
      const byListing = new Map()
      for (const r of items) {
        if (r.kind === 'saved_search') continue
        const lid = r.listing_id || 'none'
        if (!byListing.has(lid)) {
          const listing = listingOf.get(r.listing_id) || { id: r.listing_id, address: r.message, status: null }
          const g = { listing, rows: [] }
          byListing.set(lid, g)
          groups.push(g)
        }
        byListing.get(lid).rows.push(r)
      }

      const savedUrl = `${base}${ROUTES.saved}`
      const { subject, html, text } = renderDigest({ name: prof.name, groups, matches, base, savedUrl })
      const out = await send(
        { from: 'Cuna <team@hellocuna.com>', to: [testRecipient || prof.email], subject, html, text },
        // `email`: what the daily email budget is told. The kind and whose
        // digest it is, never the payload.
        { idempotencyKey: digestEmailKey(userId, day, ids), email: { kind: 'digest', ref: userId } },
      )
      if (out?.quota) { mail.quota = out.quota; held += 1; continue }
      // Cuna's own count says the day is full. Like a quota, the rows stay
      // unsent and tomorrow's run sends them; unlike a quota, the next
      // person is still asked, so every held digest is counted.
      if (out?.held) { held += 1; continue }
      // Refused, a repeat the provider would not take, or no answer: the rows
      // stay unsent and the next run tries again.
      if (!out?.ok) { failed += 1; continue }
      sent += 1
      // One more try if the stamp fails: until it is written these rows look
      // unsent. The key above stops a second email today either way.
      try {
        try { await store.markEmailed(ids, stamp) } catch { await store.markEmailed(ids, stamp) }
      } catch (err) {
        unmarked += 1
        console.error('Alert digest: an email went out but its rows could not be marked:', String(err?.message || '').slice(0, 120))
      }
    } catch (err) {
      failed += 1
      console.error('Alert digest failed for one user:', String(err?.message || '').slice(0, 120))
    }
  }
  return {
    users: byUser.size, sent, suppressed, failed, savedSearchSuppressed,
    // Only present when they happened, so an ordinary answer reads as before.
    ...(held ? { held } : {}), ...(deferred ? { deferred } : {}), ...(unmarked ? { unmarked } : {}),
  }
}

// ---------------------------------------------------------------- real store / mailer
// Service role: it reads notifications for every user and writes emailed_at.
export function makeDigestStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  // The code and the message only: details and hints can carry row values.
  const must = async (q) => {
    const { data, error } = await q
    if (error) throw new Error([error.code, error.message].filter(Boolean).join(' '))
    return data
  }
  const inChunks = async (ids, each) => {
    const all = []
    for (let i = 0; i < ids.length; i += CHUNK) all.push(...((await each(ids.slice(i, i + CHUNK))) || []))
    return all
  }
  return {
    // The keepalive: the smallest read there is, with its own time limit so a
    // database that is waking up cannot hold the job.
    async ping() {
      await must(db.from('listings').select('id').limit(1).abortSignal(AbortSignal.timeout(KEEPALIVE_TIMEOUT_MS)))
      return true
    },
    unsent(limit) {
      return must(db.from('notifications')
        .select('id, user_id, listing_id, kind, message, line, detail_fields, created_at')
        .is('emailed_at', null).order('created_at', { ascending: true }).limit(limit))
    },
    async markEmailed(ids, at) {
      await inChunks(ids, (part) => must(db.from('notifications').update({ emailed_at: at }).in('id', part)))
    },
    // The record of one run: states, short codes and counts (jobReport() in
    // api/_job-report.js). The database function checks every value again.
    // Throws when it is refused; `missing` says the function is not there yet.
    async recordRun(run, timeoutMs = RECORD_TIMEOUT_MS) {
      const { data, error } = await db.rpc('job_run_record', { p_run: run }).abortSignal(AbortSignal.timeout(timeoutMs))
      if (error) {
        const err = new Error(String(error.code || 'error'))
        err.missing = ['PGRST202', '42883', 'PGRST205', '42P01'].includes(error.code)
        throw err
      }
      return data === true
    },
    profiles: (ids) => inChunks(ids, (part) => must(db.from('profiles').select('id, name, email').in('id', part))),
    listings: (ids) => inChunks(ids, (part) => must(db.from('listings').select('id, address, neighborhood, city, status').in('id', part))),
  }
}

// `budget`: the daily email budget, shared with the flush. Left out, it is
// made here; null (and without effect) unless EMAIL_BUDGET_ENABLED is true.
export function makeDigestMailer(env = process.env, { fetchImpl, timeoutMs = CRON_SEND_TIMEOUT_MS, budget } = {}) {
  if (!env.RESEND_API_KEY) return null
  const b = budget !== undefined ? budget : makeBudget(env)
  // `timeoutMs` per email is for the owner's email at the end of the job,
  // which has less time than the others; `label` names it in the log.
  return async (payload, { idempotencyKey, timeoutMs: ms, label = 'Alert digest', email } = {}) => {
    const out = await resendEmail(payload, { apiKey: env.RESEND_API_KEY, idempotencyKey, timeoutMs: ms || timeoutMs, fetchImpl, budget: b, email })
    // The status and the provider's error name. Never its message, never the address.
    if (!out.ok && !out.held) console.error(label + ' send failed:', out.status, out.name)
    return out
  }
}

// ---------------------------------------------------------------- the stages
// Runs one stage so that nothing it does can stop the job: a throw is caught,
// and a stage that never answers is given up on at `hardEnd`. Returns what
// the stage returned, or { stageFailed: 'error' | 'timeout' }. (Not "failed":
// the digest and the freshness check both COUNT failed emails under that name.)
async function isolated(name, hardEnd, now, work) {
  let timer
  const late = new Promise(resolve => {
    timer = setTimeout(() => resolve({ stageFailed: 'timeout' }), Math.max(0, hardEnd - now()))
  })
  const run = (async () => {
    try { return await work() } catch (err) {
      // The reason only.
      console.error(`Daily job: ${name} failed:`, String(err?.message || '').slice(0, 160))
      return { stageFailed: 'error' }
    }
  })()
  try {
    const out = await Promise.race([run, late])
    if (out?.stageFailed === 'timeout') console.error(`Daily job: ${name} did not finish in time`)
    return out
  } finally {
    clearTimeout(timer)
  }
}

// The whole job. Never throws. Returns { status, json }.
//   deps (for the tests; the route passes none):
//     store            the digest store, or null for "not set up"
//     send             the digest mailer, or null
//     freshness        (env, opts) -> what runFromCron of _freshness.js answers
//     licenseRecheck   (env, deadlineMs) -> what runFromCron of _verify-recheck.js answers
//     emailBudget      the daily email budget (makeBudget()), or null for off
//     drainBudget      with the budget off: what sends email that is still
//                      held (makeDrain()), or null for none
//     flushHandlers    { [kind]: (row) -> 'sent' | 'held' | 'nothing' | 'failed' }
//     now, budgetMs
export async function runDaily({ env = process.env, now = Date.now, budgetMs = JOB_BUDGET_MS, ...deps } = {}) {
  const started = now()
  const at = (share) => started + budgetMs * share
  const mail = { quota: null }
  const stages = {}
  const errors = {}
  const answer = {}
  const fail = (name, code) => { stages[name] = 'failed'; errors[name] = code }

  const store = deps.store !== undefined ? deps.store : makeDigestStore(env)
  // null unless EMAIL_BUDGET_ENABLED is true: then nothing below is new.
  const emailBudget = deps.emailBudget !== undefined ? deps.emailBudget : makeBudget(env)
  const send = deps.send !== undefined ? deps.send : makeDigestMailer(env, { budget: emailBudget })

  // 1. The database is touched every day, whatever the flags say.
  if (!store) fail('keepalive', 'not_configured')
  else {
    const out = await isolated('keepalive', started + KEEPALIVE_TIMEOUT_MS + 1000, now, async () => { await store.ping(); return {} })
    if (out?.stageFailed) fail('keepalive', out.stageFailed); else stages.keepalive = 'ok'
  }

  // Yesterday's held email goes out before any other stage sends, leads
  // first, so a lead never waits behind a digest for a place in the day.
  // Silent when script 74 is missing.
  // With the flag OFF the stage still runs, as a drain: email that was held
  // while the flag was on is sent (by mailers that no longer count or hold
  // anything), so switching the budget off never strands a held lead. With
  // nothing held, or 74 not applied, it does nothing and says nothing.
  const drain = emailBudget ? null
    : deps.drainBudget !== undefined ? deps.drainBudget
      : deps.emailBudget !== undefined ? null : makeDrain(env)
  const flushWith = emailBudget || drain
  if (flushWith) {
    const out = await isolated('email_flush', at(FLUSH_HARD_END), now, () => flushHeld({
      budget: flushWith, now, deadline: at(FLUSH_DEADLINE),
      handlers: deps.flushHandlers || makeFlushHandlers(env, { timeoutMs: CRON_SEND_TIMEOUT_MS }),
    }))
    if (out?.stageFailed) {
      // Not a failed job: what was not sent is still held, and tomorrow's
      // run tries again. /admin -> Today shows how many are held.
      answer.email_flush = { error: out.stageFailed }
    } else if (out && (emailBudget || out.due > 0)) {
      answer.email_flush = out
    }
    // Counts only.
    if (answer.email_flush) console.log('Email flush:', JSON.stringify(answer.email_flush))
  }

  // 2. The alert digest. With nothing else switched on it may use the time
  // the other stages would have had.
  const others = freshnessOn(env) || recheckOn(env)
  if (env.ALERT_EMAILS_ENABLED !== 'true') {
    stages.digest = 'off'
    answer.skipped = 'ALERT_EMAILS_ENABLED is not true'
  } else if (!store || !send) {
    fail('digest', 'not_configured')
    answer.error = 'Missing server configuration'
  } else {
    // No new email is started after `deadline`; the stage is given up on at
    // the later time, which leaves room for one email still on its way.
    const out = await isolated('digest', at(others ? 0.8 : 1), now, () => runDigest({ store, send, env, now, deadline: at(others ? 0.6 : 0.84), mail }))
    if (out?.stageFailed) {
      fail('digest', out.stageFailed)
      answer.error = out.stageFailed === 'timeout' ? 'The alert digest did not finish in time' : 'Could not read notifications'
    } else {
      Object.assign(answer, out)
      // It ran, but: every email it tried failed, or one went out and its
      // rows could not be marked (so it is sent again tomorrow).
      if (out.failed > 0 && !out.sent) fail('digest', 'emails_failed')
      else if (out.unmarked > 0) fail('digest', 'unmarked')
      else stages.digest = 'ok'
    }
  }

  // 3. "Is this still available?" Its own flag; null and untouched when off.
  {
    const run = deps.freshness || runFreshness
    const out = await isolated('freshness', at(1) + 2000, now, () => run(env, { deadline: at(0.84), clock: now, mail, timeoutMs: CRON_SEND_TIMEOUT_MS }))
    if (out == null) stages.freshness = 'off'
    else {
      // Emails that reached the provider: the questions, and the "now
      // Off-market" emails that were not refused.
      const through = (out.asked || 0) + (out.expired || 0) - (out.untold || 0)
      const code = out.stageFailed || out.error || (out.failed > 0 && through <= 0 ? 'emails_failed' : '')
      if (code) fail('freshness', code); else stages.freshness = 'ok'
      answer.freshness = out.stageFailed ? { error: out.stageFailed } : out
      console.log('Listing freshness:', JSON.stringify(answer.freshness))
    }
  }

  // 4. The license re-check. Its own flag, and a dry run unless told
  // otherwise. It gets what is left of the clock, 20 seconds at most.
  {
    const run = deps.licenseRecheck || ((e, ms) => runLicenseRecheck(e, undefined, ms))
    const left = Math.max(1000, Math.min(RECHECK_DEADLINE_MS, at(1) + 4000 - now()))
    const isOn = deps.licenseRecheck ? true : recheckOn(env)
    // Too late to start it (see RECHECK_LAST_START). It reads, compares and
    // at most records counts; nobody is emailed, paused or un-verified by
    // it, so a day's wait loses nothing.
    const out = isOn && now() > at(RECHECK_LAST_START)
      ? { deferred: true }
      : await isolated('license_recheck', now() + left + 1000, now, () => run(env, left))
    if (out == null) stages.license_recheck = 'off'
    else if (out.deferred === true) {
      stages.license_recheck = 'deferred'
      answer.license_recheck = { deferred: true }
      console.log('License re-check: not started, the job was out of time. It runs with the next job.')
    } else {
      const code = out.stageFailed || out.error
      if (code) fail('license_recheck', code); else stages.license_recheck = 'ok'
      answer.license_recheck = out.stageFailed ? { error: out.stageFailed } : out
      console.log('License re-check:', JSON.stringify(answer.license_recheck))
    }
  }

  const ok = !Object.values(stages).includes('failed')
  const json = {
    ok, stages, ...answer,
    ...(Object.keys(errors).length ? { errors } : {}),
    // 'daily' or 'monthly': the email provider said its allowance is used up.
    ...(mail.quota ? { email_quota: mail.quota } : {}),
  }
  // Emails that did not get through, per stage, when there were any: the
  // function log is the only place a person can read this afterwards.
  const emailsFailed = {
    ...(answer.failed > 0 ? { digest: answer.failed } : {}),
    ...(answer.freshness?.failed > 0 ? { freshness: answer.freshness.failed } : {}),
  }
  const summary = {
    ok, stages, ...(Object.keys(errors).length ? { errors } : {}),
    ...(Object.keys(emailsFailed).length ? { emails_failed: emailsFailed } : {}),
    ms: now() - started,
  }
  if (mail.quota) {
    // Its own line, so it cannot be read as an ordinary failed send.
    // `untold`: listings this run set Off-market whose "now Off-market" email
    // the provider then refused (the one whose email met the quota first).
    console.error('Daily job: the email provider says its ' + mail.quota + ' quota is used up. Held for the next run:', JSON.stringify({
      digest: answer.held || 0, freshness: answer.freshness?.held || 0,
      ...(answer.freshness?.untold ? { untold: answer.freshness.untold } : {}),
    }))
  }
  if (ok) console.log('Daily job:', JSON.stringify(summary)); else console.error('Daily job:', JSON.stringify(summary))

  // ---- after the stages. Nothing below changes `ok` or the status.
  const tailEnd = started + budgetMs + JOB_TAIL_MS
  const report = jobReport(json, { startedAt: started, ms: now() - started, env })

  // 5. The owner hears about a failed stage, once.
  if (needsOwnerAlert(report)) {
    json.owner_alert = await ownerAlert({ report, send, env, mail, now, hardEnd: tailEnd - 1500 })
    report.owner_alert = json.owner_alert
    // The owner's email is where the quota was first met: say so in the answer.
    if (mail.quota && !json.email_quota) { json.email_quota = mail.quota; report.email_quota = mail.quota }
    console.log('Daily job: owner email', json.owner_alert)
  }

  // 6. The run is recorded, when there is somewhere to record it.
  if (typeof store?.recordRun === 'function') {
    const left = Math.max(500, Math.min(RECORD_TIMEOUT_MS, tailEnd - now()))
    let missing = false
    const out = await isolated('record', now() + left + 250, now, async () => {
      try { return { recorded: await store.recordRun(report, left) } } catch (err) {
        if (err?.missing) { missing = true; return { recorded: false } }
        throw new Error(String(err?.message || 'error').replace(/[^A-Za-z0-9_]/g, '').slice(0, 20))
      }
    })
    if (missing) console.log('Daily job: this run was not recorded (65-job-runs.sql is not applied yet).')
    else if (!out?.stageFailed && out?.recorded === false) console.error('Daily job: this run was not recorded (the daily ceiling of job_runs was reached).')
  }
  return { status: ok ? 200 : 500, json }
}

// One short plain-text email to the owner. Never throws. Answers one word:
//   sent            the provider took it, or already took an email about
//                   this same failure earlier today and sends nothing more
//                   (it answers 409 when the counts differ from that one)
//   held            the provider's quota is used up: not asked again today
//   failed          refused, or no answer in time
//   not_configured  no email key on this deployment
//   no_recipient    not Production and no test inbox: nowhere to send it
async function ownerAlert({ report, send, env, mail, now, hardEnd }) {
  if (!send) return 'not_configured'
  const to = ownerRecipient(env)
  if (!to) return 'no_recipient'
  if (mail.quota) return 'held'
  const day = report.started_at.slice(0, 10)
  const { subject, text } = renderOwnerAlert(report, { day })
  const timeoutMs = Math.max(1000, Math.min(OWNER_ALERT_TIMEOUT_MS, hardEnd - now()))
  const out = await isolated('owner email', now() + timeoutMs + 250, now, () => send(
    { from: 'Cuna <team@hellocuna.com>', to: [to], subject, text },
    { idempotencyKey: ownerAlertKey(day, report), timeoutMs, label: 'Owner email' },
  ))
  if (out?.quota) { mail.quota = out.quota; return 'held' }
  // A repeat of today's key with other counts in the text: the owner was
  // already told about this failure today. Not a failure to send.
  if (out?.duplicate) return 'sent'
  return out?.ok ? 'sent' : 'failed'
}
