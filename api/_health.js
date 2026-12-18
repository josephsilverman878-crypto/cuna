// GET /api/ai?feature=site    is the site up? For a free uptime monitor.
//
// It answers two things and nothing else:
//   { ok: true | false, commit: '<the deployed commit>' | null }
// with status 200 when the database answered one small read, and 503 when
// it did not (paused, restoring, unreachable, or not set up). A monitor
// that watches the status code needs nothing more.
//
// What it never says: why it is not ok, a count of anything, a flag, a
// setting, an address, a version of anything but the commit. The commit is
// VERCEL_GIT_COMMIT_SHA, which Vercel sets on every deploy; it is what
// "which code is live?" needs and it opens nothing.
//
// One read a minute at most per running copy of the function while all is
// well: a good answer is kept for HEALTH_CACHE_MS, so a monitor (or anybody
// else) asking often cannot turn this into load on the database. A bad
// answer is kept for HEALTH_FAIL_CACHE_MS only, so the recovery shows
// quickly and a down database is still asked at most six times a minute.
//
// WHY it is not ok goes to the function log only, as one short word:
// not_configured (no address or key on this deployment), timeout,
// unreachable, or http_ and the status number (401 or 403: the key or the
// grants; 5xx: paused or restoring). Never a body, a key or an address.
//
// It lives on the existing /api/ai route (12 route files is the limit) but
// has nothing to do with the assistant: it answers the same with AI_ENABLED
// off. /api/ai?feature=health is a different thing and is unchanged: that
// one says whether the ASSISTANT is set up.
// A leading underscore keeps Vercel from exposing this file as a route.

import { timedFetch } from './_outbound.js'
import { commitOf } from './_job-report.js'

export const HEALTH_CACHE_MS = 60000
export const HEALTH_FAIL_CACHE_MS = 10000
export const HEALTH_TIMEOUT_MS = 4000

// One small read through the database's public door, with the public key
// when there is one (it needs no more than a visitor has; both of its names
// are tried before the server's own key, as api/_ai-store.js does).
// Answers true, or the word for the log: 'http_' and the status number.
export function makeSitePing(env = process.env, { fetchImpl, timeoutMs = HEALTH_TIMEOUT_MS } = {}) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return async () => {
    const resp = await timedFetch(url + '/rest/v1/listings?select=id&limit=1', {
      headers: { apikey: key, Authorization: 'Bearer ' + key },
    }, { timeoutMs, label: 'The database', ...(fetchImpl ? { fetchImpl } : {}) })
    const status = Math.floor(Number(resp?.status)) || 0
    return status >= 200 && status < 300 ? true : 'http_' + status
  }
}

let kept = null // { at, ok }
export function forgetSiteHealth() { kept = null }

// Never throws. Returns { status, json, cached }.
export async function siteHealth({ env = process.env, now = Date.now, ping } = {}) {
  const commit = commitOf(env) || null
  const t = now()
  if (kept && t - kept.at >= 0 && t - kept.at < (kept.ok ? HEALTH_CACHE_MS : HEALTH_FAIL_CACHE_MS)) {
    return { status: kept.ok ? 200 : 503, json: { ok: kept.ok, commit }, cached: true }
  }
  let ok = false
  let why = 'not_ok'
  try {
    const run = ping !== undefined ? ping : makeSitePing(env)
    if (!run) why = 'not_configured'
    else {
      const got = await run()
      ok = got === true
      if (!ok && typeof got === 'string' && /^http_[0-9]{1,3}$/.test(got)) why = got
    }
  } catch (err) {
    ok = false
    why = err?.code === 'timeout' ? 'timeout' : 'unreachable'
  }
  kept = { at: t, ok }
  // The reason stays in the function log, and only as one of the words above.
  if (!ok) console.error('Site health: not ok (' + why + ')')
  return { status: ok ? 200 : 503, json: { ok, commit }, cached: false }
}

// The route part. GET or HEAD.
export async function siteHealthRoute(req, res, deps = {}) {
  const out = await siteHealth(deps)
  // A good answer may be kept by Vercel's edge for the same minute. A bad
  // one is never kept there (and only HEALTH_FAIL_CACHE_MS here), so the
  // monitor sees the recovery within seconds.
  res.setHeader('Cache-Control', out.status === 200 ? 'public, max-age=0, s-maxage=60' : 'no-store')
  return res.status(out.status).json(out.json)
}
