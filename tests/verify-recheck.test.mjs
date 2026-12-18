// Agent verification: the daily license re-check. Fake store, fake State.
//   npm run test:verify
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RECHECK_BATCH, RECHECK_DEADLINE_MS, recheckDryRun, recheckOn, run, runFromCron } from '../api/_verify-recheck.js'
import cronRoute from '../api/alerts-digest.js'

const num = (i) => '104' + String(i).padStart(8, '0')
const stateRow = (i, over = {}) => ({ license_number: num(i), license_holder_name: 'PUBLIC JANE ' + i, license_type: 'REAL ESTATE SALESPERSON', business_name: 'COMPASS', ...over })
const stored = (i) => ({ profile_id: 'p' + i, license_number: num(i), holder_name: 'PUBLIC JANE ' + i, license_type: 'REAL ESTATE SALESPERSON', business_key: 'COMPASS' })

function world({ n = 3, version = 200, prevVersion = 100, prevCount = 1000, count = 1000, change = (r) => r } = {}) {
  const w = { recorded: [], batches: [], made: 0 }
  w.store = {
    recheckList: async (limit) => { w.limit = limit; return { dataset_version: prevVersion, dataset_row_count: prevCount, rows: Array.from({ length: n }, (_, i) => stored(i)) } },
    recheckRecord: async (...a) => { w.recorded.push(a); return { ok: true } },
  }
  w.state = {
    version: async () => version,
    count: async () => count,
    licenses: async (numbers) => { w.batches.push(numbers.length); return numbers.map(k => change(stateRow(Number(k.slice(3))))).filter(Boolean) },
  }
  w.make = { store: () => { w.made += 1; return w.store }, state: () => w.state }
  return w
}
const ON = { LICENSE_RECHECK_ENABLED: 'true' }
const LIVE = { ...ON, LICENSE_RECHECK_DRY_RUN: 'false' }

test('flags: off by default, and a dry run unless exactly "false"', () => {
  assert.equal(recheckOn({}), false)
  assert.equal(recheckOn({ LICENSE_RECHECK_ENABLED: 'yes' }), false)
  assert.equal(recheckOn(ON), true)
  for (const v of [undefined, '', 'true', 'FALSE', '0', 'no']) assert.equal(recheckDryRun({ LICENSE_RECHECK_DRY_RUN: v }), true, String(v))
  assert.equal(recheckDryRun({ LICENSE_RECHECK_DRY_RUN: 'false' }), false)
})

test('flag off: null, and nothing is made or read', async () => {
  const w = world()
  assert.equal(await runFromCron({}, w.make), null)
  assert.equal(await runFromCron({ LICENSE_RECHECK_DRY_RUN: 'false' }, w.make), null)
  assert.equal(w.made, 0)
  assert.equal(await runFromCron({}), null)
})

test('dry run (the default): counts, and nothing is written', async () => {
  const w = world({ change: (r) => (r.license_number === num(1) ? { ...r, business_name: 'CORCORAN' } : r.license_number === num(2) ? null : r) })
  const out = await runFromCron(ON, w.make)
  assert.deepEqual(out, { dry_run: true, version: 200, checked: 3, same: 1, changed: 1, missing: 1, source_fault: false })
  assert.equal(w.recorded.length, 0)
  assert.equal(w.limit, 2000)
})

test('dry run off: records what it saw, by profile, with the version and row count', async () => {
  const w = world({ change: (r) => (r.license_number === num(2) ? null : r) })
  const out = await runFromCron(LIVE, w.make)
  assert.equal(out.dry_run, false)
  assert.deepEqual(w.recorded, [[200, 1000, [
    { profile_id: 'p0', outcome: 'same' }, { profile_id: 'p1', outcome: 'same' }, { profile_id: 'p2', outcome: 'missing' },
  ]]])
})

test('same version as last time: stop', async () => {
  const w = world({ version: 100, prevVersion: '100' })
  const out = await runFromCron(LIVE, w.make)
  assert.deepEqual(out, { dry_run: false, version: 100, checked: 0, same: 0, changed: 0, missing: 0, source_fault: false, unchanged: true })
  assert.deepEqual(w.batches, [])
  assert.equal(w.recorded.length, 0)
})

test('batches of 200', async () => {
  const w = world({ n: 450 })
  const out = await runFromCron(ON, w.make)
  assert.equal(RECHECK_BATCH, 200)
  assert.deepEqual(w.batches, [200, 200, 50])
  assert.equal(out.checked, 450)
  assert.equal(out.same, 450)
})

test('a source fault records nothing, even with the dry run off', async () => {
  // The file shrank.
  let w = world({ count: 900 })
  let out = await runFromCron(LIVE, w.make)
  assert.equal(out.source_fault, true)
  assert.equal(w.recorded.length, 0)
  // Too many of our licenses vanished at once.
  w = world({ n: 40, change: (r) => (Number(r.license_number.slice(3)) < 10 ? null : r) })
  out = await runFromCron(LIVE, w.make)
  assert.deepEqual([out.missing, out.source_fault], [10, true])
  assert.equal(w.recorded.length, 0)
})

test('never throws: any failure is { error }, and the log has the reason only', async () => {
  const logged = []
  const real = console.error
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const w = world()
    w.state.version = async () => { throw new Error('data.ny.gov answered 503') }
    assert.deepEqual(await runFromCron(LIVE, w.make), { error: 'failed' })
    assert.equal(w.recorded.length, 0)
    assert.deepEqual(await runFromCron(ON, { store: () => { throw new Error('boom') }, state: () => ({}) }), { error: 'failed' })
    assert.deepEqual(await runFromCron(ON, { store: () => null, state: () => ({}) }), { error: 'not_configured' })
    const w2 = world()
    w2.store.recheckRecord = async () => { throw new Error('db down') }
    assert.deepEqual(await runFromCron(LIVE, w2.make), { error: 'failed' })
  } finally { console.error = real }
  assert.deepEqual(logged, ['License re-check failed: data.ny.gov answered 503', 'License re-check failed: boom', 'License re-check failed: db down'])
})

test('run() needs nothing from process.env', async () => {
  const w = world()
  assert.equal((await run({ store: w.store, state: w.state, env: {} })).dry_run, true)
})

// The daily job (api/_daily-job.js) now runs in stages: the alert digest
// first, then the freshness check, then this re-check. What this test always
// stood for is unchanged: the re-check runs after the freshness check, it
// runs whether or not alert emails are on, its counts are in the answer as
// license_recheck, and the cron secret is checked before anything.
test('the cron calls it after the freshness check, whether or not alert emails are on', async () => {
  const cron = async ({ env, secret = 'Bearer s3cret' }) => {
    const order = []
    const res = { code: 0, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
    await cronRoute({ headers: { authorization: secret } }, res, {
      env: { CRON_SECRET: 's3cret', ...env },
      store: { ping: async () => { order.push('keepalive') }, unsent: async () => { order.push('digest'); return [] } },
      send: async () => ({ ok: true }),
      freshness: async () => { order.push('freshness'); return null },
      licenseRecheck: async (e) => { order.push('recheck'); return recheckOn(e) ? { dry_run: true, checked: 3 } : null },
    })
    return { order, res }
  }
  const real = { log: console.log, error: console.error }
  console.log = () => {}
  console.error = () => {}
  try {
    // Alert emails off: the re-check still runs, after the freshness check.
    const off = await cron({ env: ON })
    assert.deepEqual(off.order, ['keepalive', 'freshness', 'recheck'])
    assert.equal(off.res.code, 200)
    assert.deepEqual(off.res.body.license_recheck, { dry_run: true, checked: 3 })
    assert.equal(off.res.body.stages.license_recheck, 'ok')
    assert.equal(off.res.body.skipped, 'ALERT_EMAILS_ENABLED is not true')
    // Alert emails on: the digest goes first, the re-check is still last.
    const on = await cron({ env: { ...ON, ALERT_EMAILS_ENABLED: 'true', RESEND_API_KEY: 're_test' } })
    assert.deepEqual(on.order, ['keepalive', 'digest', 'freshness', 'recheck'])
    assert.deepEqual(on.res.body.license_recheck, { dry_run: true, checked: 3 })
    // Flag off: null, and the answer does not mention it.
    const none = await cron({ env: {} })
    assert.equal('license_recheck' in none.res.body, false)
    assert.equal(none.res.body.stages.license_recheck, 'off')
    // The cron secret check still comes first: nothing runs without it.
    for (const secret of ['', 'Bearer wrong']) {
      const refused = await cron({ env: ON, secret })
      assert.equal(refused.res.code, 401)
      assert.deepEqual(refused.order, [])
    }
  } finally { console.log = real.log; console.error = real.error }
  // The route still reads the secret before it starts the job.
  const code = readFileSync(new URL('../api/alerts-digest.js', import.meta.url), 'utf8')
  assert.ok(code.indexOf('CRON_SECRET') > 0 && code.indexOf('CRON_SECRET', code.indexOf('export default')) < code.indexOf('runDaily({'))
})

// Review finding: a slow State (each read may wait 8 seconds, twelve reads
// in a row) could use up the cron's 60 seconds, and the alerts digest after
// it would never run.
test('a State that does not answer ends the re-check at its deadline, and nothing is recorded', async () => {
  const w = world()
  let release
  w.state.licenses = () => new Promise((resolve) => { release = () => resolve([]) })
  const real = console.error
  console.error = () => {}
  try {
    const started = Date.now()
    assert.deepEqual(await runFromCron(LIVE, w.make, 30), { error: 'timeout' })
    assert.ok(Date.now() - started < 2000)
    // The read answers late: still nothing is written.
    release()
    await new Promise(r => setTimeout(r, 20))
    assert.equal(w.recorded.length, 0)
  } finally { console.error = real }
  assert.ok(RECHECK_DEADLINE_MS <= 25000)
  // In time: the deadline changes nothing.
  const ok = world()
  assert.equal((await runFromCron(LIVE, ok.make, 5000)).checked, 3)
  assert.equal(ok.recorded.length, 1)
})
