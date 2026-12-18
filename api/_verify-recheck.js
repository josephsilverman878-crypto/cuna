// Agent verification: the daily license re-check.
//
// Rides on the existing daily cron (api/alerts-digest.js, the stages are in
// api/_daily-job.js). Behind
// LICENSE_RECHECK_ENABLED, and a DRY RUN unless LICENSE_RECHECK_DRY_RUN is
// exactly 'false': it reads New York State's public list for the license
// numbers Cuna already stores, counts what is the same, changed or missing,
// and writes nothing. With the dry run off it records what it saw
// (verify_recheck_record). In this build nobody is emailed, paused or
// un-verified by a missing license.
//
// Never throws: the other stages must still run. A leading underscore keeps Vercel
// from exposing this file as a route.

import { makeState, makeStore } from './_verify-store.js'
import { licenseKey, recheckCompare, recheckSourceFault } from '../src/lib/verifyRules.js'

export const RECHECK_LIMIT = 2000
export const RECHECK_BATCH = 200
// The whole re-check gets this long at most. The daily job it rides on
// (api/_daily-job.js) has 60 seconds for everything, and a slow State could
// otherwise use all of it (each read may wait 8 seconds). The job hands in
// less when its own clock is nearly up.
export const RECHECK_DEADLINE_MS = 20000

// The only place these two names are read.
export function recheckOn(env = process.env) {
  return env.LICENSE_RECHECK_ENABLED === 'true'
}
export function recheckDryRun(env = process.env) {
  return env.LICENSE_RECHECK_DRY_RUN !== 'false'
}

export async function run({ store, state, env = process.env, expired = () => false }) {
  const dryRun = recheckDryRun(env)
  // Checked before every read and before the one write: past the deadline
  // nothing more is asked and nothing is recorded.
  const inTime = () => { if (expired()) throw new Error('timeout') }
  const version = await state.version()
  const count = await state.count()
  const list = await store.recheckList(RECHECK_LIMIT)
  const out = { dry_run: dryRun, version, checked: 0, same: 0, changed: 0, missing: 0, source_fault: false }

  // The State has not changed its file since the last recorded run.
  if (list?.dataset_version != null && Number(list.dataset_version) === version) return { ...out, unchanged: true }

  const stored = Array.isArray(list?.rows) ? list.rows : []
  const results = []
  for (let i = 0; i < stored.length; i += RECHECK_BATCH) {
    inTime()
    const batch = stored.slice(i, i + RECHECK_BATCH)
    const rows = await state.licenses(batch.map(r => r.license_number))
    const byKey = new Map()
    for (const r of rows) {
      const k = licenseKey(r?.license_number)
      if (!k) continue
      if (!byKey.has(k)) byKey.set(k, [])
      byKey.get(k).push(r)
    }
    for (const r of batch) {
      const outcome = recheckCompare(r, byKey.get(licenseKey(r.license_number)) || [])
      out.checked += 1
      out[outcome] += 1
      results.push({ profile_id: r.profile_id, outcome })
    }
  }

  out.source_fault = recheckSourceFault({ prevCount: list?.dataset_row_count, count, checked: out.checked, missing: out.missing })
  inTime()
  if (!dryRun && !out.source_fault) await store.recheckRecord(version, count, results)
  return out
}

// Called by the daily cron route. Null when the flag is off: then nothing is
// made and nothing is read.
export async function runFromCron(env = process.env, make = { store: makeStore, state: makeState }, deadlineMs = RECHECK_DEADLINE_MS) {
  if (!recheckOn(env)) return null
  let timer
  let late = false
  try {
    const store = make.store(env)
    if (!store) return { error: 'not_configured' }
    const work = run({ store, state: make.state(env), env, expired: () => late })
    // A read that is still waiting when the time is up fails by itself later.
    work.catch(() => {})
    const stop = new Promise(resolve => { timer = setTimeout(() => { late = true; resolve({ error: 'timeout' }) }, deadlineMs) })
    return await Promise.race([work, stop])
  } catch (err) {
    // The reason only. It never carries a license holder's data.
    console.error('License re-check failed:', err?.message)
    return { error: err?.message === 'timeout' ? 'timeout' : 'failed' }
  } finally {
    clearTimeout(timer)
  }
}
