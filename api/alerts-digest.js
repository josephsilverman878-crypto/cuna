// The daily job's route. Vercel Cron (vercel.json) calls it once a day; the
// work itself is in api/_daily-job.js, in this order:
//
//   1. one small database read, whatever the flags say
//   2. the saved-listing alert digest: each user gets ONE email summarising
//      their notifications that have not been emailed yet (everything since
//      that user's last summary), grouped by listing, then emailed_at is
//      stamped. Every saver gets them: the emails come with the save;
//      unsaving a listing stops them (and the bell rows) for that listing.
//   3. the "Is this still available?" check (api/_freshness.js)
//   4. the license re-check (api/_verify-recheck.js)
//
// One stage failing does not stop the next. The answer says, per stage, ok,
// failed or off (and, for the re-check, deferred when the job had no time
// left to start it), with counts only. The status is 500 when a stage
// failed, so a bad day shows up as an error in Vercel instead of passing
// quietly. "Failed" includes a stage that ran but got no email through at
// all, and an alert email that went out but could not be marked as sent.
//
// SCHEDULE. Built for twice a day (about 9 AM and 7 PM New York). The project
// is on Vercel's Hobby plan, which only accepts once-a-day cron schedules and
// would refuse the deploy otherwise, so vercel.json ships "0 14 * * *". On
// Pro, change that one line to "0 0,14 * * *" (see launch-runbook.md).
//
// OFF BY DEFAULT: no alert email is sent unless ALERT_EMAILS_ENABLED=true. The
// in-app bell works regardless -- this route only decides whether rows also go
// out by email.
//
// Env vars (Vercel, server-side only; never VITE_):
//   CRON_SECRET                 Vercel sends "Authorization: Bearer <CRON_SECRET>"
//   ALERT_EMAILS_ENABLED        'true' to send; anything else = skip
//   SAVED_SEARCH_EMAILS_ENABLED 'true' to include "new listing matches your saved
//                               search" rows (kind saved_search) in the email.
//                               Anything else: those rows are marked handled
//                               without being emailed, so they never pile up
//                               into one giant first email later. The bell
//                               shows them regardless. DEFAULT OFF.
//   SUPABASE_URL                project URL
//   SUPABASE_SERVICE_ROLE_KEY   service role (bypasses RLS: reads notifications
//                               for every user and writes emailed_at)
//   RESEND_API_KEY              already set for tour emails
//   INQUIRY_TEST_RECIPIENT      on Preview: every email goes here instead
//   PUBLIC_BASE_URL             e.g. https://hellocuna.com (links)
//   LISTING_FRESHNESS_ENABLED   'true' to also run the "Is this still available?"
//                               check (api/_freshness.js). DEFAULT OFF.
//   LICENSE_RECHECK_ENABLED     'true' to also run the daily license re-check
//                               (api/_verify-recheck.js). DEFAULT OFF, and a
//                               dry run unless LICENSE_RECHECK_DRY_RUN=false.
import { runDaily } from './_daily-job.js'

// `deps` is for the tests; Vercel calls the route with (req, res) only.
export default async function handler(req, res, deps = {}) {
  const env = deps.env || process.env
  const auth = req.headers?.authorization || ''
  if (!env.CRON_SECRET || auth !== 'Bearer ' + env.CRON_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  try {
    const out = await runDaily({ ...deps, env })
    return res.status(out.status).json(out.json)
  } catch (err) {
    // runDaily() catches what its stages throw; this is the last net.
    console.error('Daily job failed:', String(err?.message || '').slice(0, 160))
    return res.status(500).json({ ok: false, error: 'Daily job failed' })
  }
}
