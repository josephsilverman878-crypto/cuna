// What the daily job says about itself afterwards (api/_daily-job.js):
//
//   jobReport()          the run as stage names, states and counts. Nothing
//                        else can get in: every value is a known state, a
//                        short code or a whole number.
//   renderOwnerAlert()   a short plain-text email for the owner, built from
//                        that report only. Sent ONLY when a stage failed.
//                        There is no "all fine" email.
//   ownerAlertKey()      one key per day and per set of failed steps (their
//                        names and codes, not the counts), so the same
//                        failure reported twice in a day is one email.
//   ownerRecipient()     where it goes: the owner address the site already
//                        has (VERIFY_ADMIN_EMAIL, or hello@hellocuna.com),
//                        and outside Production only ever the test inbox.
//
// Pure: no network, no database, no clock of its own. No address, no name,
// no listing, no text of any email, no dollar figure is ever in a report.
// A leading underscore keeps Vercel from exposing this file as a route.

import { createHash } from 'node:crypto'
import { recipientFor } from './_links.js'
import { verifySettings } from './_verify.js'

export const STAGES = ['keepalive', 'digest', 'freshness', 'license_recheck']
const STATES = new Set(['ok', 'failed', 'off', 'deferred'])
const LABEL = {
  keepalive: 'Database read',
  digest: 'Saved-home alert emails',
  freshness: '"Is this still available?" check',
  license_recheck: 'License re-check',
}
// What a code means, in plain words. An unknown code is shown as it is.
const MEANING = {
  error: 'it stopped with an error',
  timeout: 'it did not finish in time',
  failed: 'it stopped with an error',
  not_configured: 'a setting it needs is missing in Vercel',
  emails_failed: 'none of its emails got through',
  unmarked: 'an email went out but could not be marked as sent, so it may go out again',
}

const code = (v) => {
  const s = String(v || '')
  return !s ? '' : /^[a-z0-9_]{1,40}$/.test(s) ? s : 'error'
}
const count = (v) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? Math.min(n, 9999999) : 0
}
export const commitOf = (env = process.env) => {
  const sha = String(env.VERCEL_GIT_COMMIT_SHA || '').trim().toLowerCase()
  return /^[0-9a-f]{7,40}$/.test(sha) ? sha : ''
}

// The answer of runDaily(), reduced to what may be kept and mailed.
export function jobReport(json = {}, { startedAt = 0, ms = 0, env = process.env } = {}) {
  const stages = {}
  const codes = {}
  for (const name of STAGES) {
    const state = json.stages?.[name]
    // A stage with no state did not report: that is a failure, not a silence.
    stages[name] = STATES.has(state) ? state : 'failed'
    const c = code(json.errors?.[name]) || (STATES.has(state) ? '' : 'error')
    if (stages[name] === 'failed') codes[name] = c || 'error'
  }
  const f = json.freshness && typeof json.freshness === 'object' ? json.freshness : {}
  return {
    started_at: new Date(Number(startedAt) || 0).toISOString(),
    ms: count(ms),
    ok: !Object.values(stages).includes('failed'),
    stages,
    codes,
    counts: {
      digest_sent: count(json.sent), digest_failed: count(json.failed),
      digest_held: count(json.held), digest_unmarked: count(json.unmarked),
      freshness_asked: count(f.asked), freshness_expired: count(f.expired),
      freshness_failed: count(f.failed), freshness_untold: count(f.untold), freshness_held: count(f.held),
    },
    email_quota: json.email_quota === 'daily' || json.email_quota === 'monthly' ? json.email_quota : '',
    commit: commitOf(env),
  }
}

// The owner hears about a run only when a stage failed. Emails that failed
// while others got through are counted in the report and are not a reason.
export function needsOwnerAlert(report) {
  return !!report && report.ok === false
}

export function ownerRecipient(env = process.env) {
  return recipientFor(verifySettings(env).adminEmail, env)
}

// Plain text only. No time of day and no run time in it, so a second run
// that finds the same thing writes the same email.
export function renderOwnerAlert(report, { day = report.started_at.slice(0, 10) } = {}) {
  const failed = STAGES.filter(n => report.stages[n] === 'failed')
  const subject = `Cuna daily job: ${failed.length} of ${STAGES.length} steps failed on ${day}`
  const c = report.counts
  const lines = [
    `The daily job ran on ${day} and ${failed.length === 1 ? 'one step' : failed.length + ' steps'} failed.`,
    '',
    'Steps',
    ...STAGES.map(n => {
      const state = report.stages[n]
      const why = state === 'failed' ? ` (${report.codes[n]}: ${MEANING[report.codes[n]] || 'see the log'})` : ''
      return `- ${LABEL[n]} [${n}]: ${state}${why}`
    }),
    '',
    'Counts',
    `- Alert emails: ${c.digest_sent} sent, ${c.digest_failed} failed, ${c.digest_held} held, ${c.digest_unmarked} sent but not marked`,
    `- Availability emails: ${c.freshness_asked} asked, ${c.freshness_expired} set Off-market, ${c.freshness_failed} failed, ${c.freshness_untold} poster not told, ${c.freshness_held} held`,
    ...(report.email_quota ? [`- The email provider says its ${report.email_quota} quota is used up.`] : []),
    '',
    'Where to look: Vercel, the Cuna project, Logs, search for "Daily job". The job runs again tomorrow by itself. Anything held or failed is tried again then.',
    ...(report.commit ? ['', `Deployed commit: ${report.commit.slice(0, 7)}`] : []),
    '',
    'This email is sent only when a step fails. It holds step names, states and counts, nothing else.',
  ]
  return { subject, text: lines.join('\n') }
}

// The provider keeps a key for 24 hours and sends one email per key. The key
// is the day plus WHICH steps failed and with which code. The counts and the
// commit are left out on purpose: a second run the same day has other counts
// (the first run already sent its emails) and may follow a redeploy, and it
// is still the same failure. So a job that fires twice, or is run again by
// hand, reports one failure once. A different step failing, or the same step
// with a different code, is a new key and a new email.
export function ownerAlertKey(day, report) {
  const failed = STAGES.filter(n => report?.stages?.[n] === 'failed').map(n => n + ':' + (code(report?.codes?.[n]) || 'error'))
  return 'owner-alert/' + createHash('sha256').update(String(day) + '|' + failed.join(',')).digest('hex').slice(0, 40)
}
