// The time limit on every call that leaves Cuna (api/_outbound.js), and the
// places that use it: the email provider and the public data sites. Fake
// fetch only. No network, no database, no email.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  OPEN_DATA_TIMEOUT_MS, OutboundTimeout, RESEND_TIMEOUT_MS, resendEmail, resendErrorName, resendQuota, timedFetch,
} from '../api/_outbound.js'
import { makeMailer as makeMessageMailer } from '../api/_messaging-store.js'
import { makeFetchEmail } from '../api/inbound-email.js'
import { makeMailer as makeFreshnessMailer } from '../api/_freshness.js'
import { makeMailer as makeVerifyMailer } from '../api/_verify-email.js'
import { makeState } from '../api/_verify-store.js'
import market from '../api/market.js'
import recordedSales, { LOOKUP_BUDGET_MS } from '../api/recorded-sales.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const ENV = { RESEND_API_KEY: 're_test', VERCEL_ENV: 'production' }

// A server that never answers. It honours the abort signal the way fetch does.
function silent() {
  const seen = []
  const fetchImpl = (url, init) => new Promise((_, reject) => {
    seen.push({ url, init })
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })))
  })
  return { seen, fetchImpl }
}
// A server that answers at once with JSON.
const answers = (status, body, seen = []) => async (url, init) => {
  seen.push({ url, init })
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}
function quiet() {
  const logged = []
  const real = { error: console.error, log: console.log }
  console.error = (...a) => logged.push(a.join(' '))
  console.log = (...a) => logged.push(a.join(' '))
  return { logged, restore() { console.error = real.error; console.log = real.log } }
}
function fakeRes() {
  return {
    code: 0, body: null, headers: {},
    status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, setHeader(k, v) { this.headers[k] = v },
  }
}

// ---------------------------------------------------------------- the helper
test('timedFetch gives up on a server that never answers, and cancels the call', async () => {
  const { seen, fetchImpl } = silent()
  const started = Date.now()
  await assert.rejects(
    () => timedFetch('https://api.resend.com/emails?secret=abc', { method: 'POST' }, { timeoutMs: 30, fetchImpl, label: 'Resend' }),
    (err) => {
      assert.ok(err instanceof OutboundTimeout)
      assert.equal(err.code, 'timeout')
      assert.equal(err.message, 'Resend did not answer in 30 ms')
      return true
    },
  )
  assert.ok(Date.now() - started < 1000)
  assert.ok(seen[0].init.signal instanceof AbortSignal)
  assert.equal(seen[0].init.signal.aborted, true, 'the call itself is cancelled, not just abandoned')
  assert.equal(seen[0].init.method, 'POST')
})

test('timedFetch also gives up on a fetch that ignores the signal, and on a body that stalls after the headers', async () => {
  // Ignores the abort signal completely.
  await assert.rejects(() => timedFetch('https://x.example/', {}, { timeoutMs: 20, fetchImpl: () => new Promise(() => {}) }), OutboundTimeout)
  // Headers arrive, then the body never ends.
  const stalled = async (url, init) => new Response(new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode('{"id":'))
      init.signal.addEventListener('abort', () => c.error(new Error('aborted')))
    },
  }), { status: 200 })
  await assert.rejects(() => timedFetch('https://x.example/', {}, { timeoutMs: 20, fetchImpl: stalled }), OutboundTimeout)
})

test('timedFetch hands back an answer that came in time, with its status and its whole body', async () => {
  const ok = await timedFetch('https://x.example/', {}, { timeoutMs: 1000, fetchImpl: answers(200, { id: 'e1' }) })
  assert.equal(ok.ok, true)
  assert.deepEqual(await ok.json(), { id: 'e1' })
  const refused = await timedFetch('https://x.example/', {}, { timeoutMs: 1000, fetchImpl: answers(429, { name: 'daily_quota_exceeded' }) })
  assert.equal(refused.ok, false)
  assert.equal(refused.status, 429)
  assert.deepEqual(await refused.json(), { name: 'daily_quota_exceeded' })
  // An answer with no body.
  const empty = await timedFetch('https://x.example/', {}, { timeoutMs: 1000, fetchImpl: async () => new Response(null, { status: 204 }) })
  assert.equal(empty.status, 204)
  // A dropped connection is thrown as it always was, not turned into a timeout.
  await assert.rejects(() => timedFetch('https://x.example/', {}, { timeoutMs: 1000, fetchImpl: async () => { throw new Error('socket hang up') } }), /socket hang up/)
  // The default fetch is looked up when the call is made.
  const real = globalThis.fetch
  globalThis.fetch = answers(200, { swapped: true })
  try { assert.deepEqual(await (await timedFetch('https://x.example/')).json(), { swapped: true }) } finally { globalThis.fetch = real }
  assert.ok(RESEND_TIMEOUT_MS <= 10000 && OPEN_DATA_TIMEOUT_MS <= 10000)
})

// ---------------------------------------------------------------- Resend
test('resendEmail: the key header, and "quota used up" told apart from every other no', async () => {
  const seen = []
  const sent = await resendEmail({ to: ['a@example.com'], subject: 's' }, { apiKey: 're_test', idempotencyKey: 'k1', fetchImpl: answers(200, { id: 'e1' }, seen) })
  assert.deepEqual(sent, { ok: true, id: 'e1', status: 200, name: '', quota: null, duplicate: false, noAnswer: false })
  assert.equal(seen[0].url, 'https://api.resend.com/emails')
  assert.equal(seen[0].init.headers['Idempotency-Key'], 'k1')
  assert.equal(seen[0].init.headers.Authorization, 'Bearer re_test')
  await resendEmail({}, { apiKey: 're_test', fetchImpl: answers(200, { id: 'e2' }, seen) })
  assert.equal('Idempotency-Key' in seen[1].init.headers, false)

  const say = (status, name) => resendEmail({}, { apiKey: 're_test', fetchImpl: answers(status, { name, message: 'a@example.com has used its quota' }) })
  assert.deepEqual(await say(429, 'daily_quota_exceeded'), { ok: false, id: null, status: 429, name: 'daily_quota_exceeded', quota: 'daily', duplicate: false, noAnswer: false })
  assert.equal((await say(429, 'monthly_quota_exceeded')).quota, 'monthly')
  // "Slow down" is a 429 too, and it is not a quota.
  assert.equal((await say(429, 'rate_limit_exceeded')).quota, null)
  assert.equal((await say(422, 'validation_error')).quota, null)
  assert.equal((await say(422, 'daily_quota_exceeded')).quota, null)
  // A used key: nothing was sent by this call.
  const dup = await say(409, 'invalid_idempotent_request')
  assert.equal(dup.ok, false)
  assert.equal(dup.duplicate, true)
  // The provider's message (which can repeat an address) is never carried.
  assert.ok(!JSON.stringify([await say(429, 'daily_quota_exceeded'), dup]).includes('example.com'))
  assert.equal(resendErrorName({ name: 'x@y.com <b>' }), 'xycomb')
  assert.equal(resendQuota(429, { name: 'daily_quota_exceeded' }), 'daily')
  assert.equal(resendQuota(429, null), null)
})

test('resendEmail never throws: no answer in time is its own outcome, not a refusal', async () => {
  const late = await resendEmail({}, { apiKey: 're_test', timeoutMs: 20, fetchImpl: silent().fetchImpl })
  assert.deepEqual(late, { ok: false, id: null, status: 0, name: 'timeout', quota: null, duplicate: false, noAnswer: true })
  const dropped = await resendEmail({}, { apiKey: 're_test', fetchImpl: async () => { throw new Error('a@example.com socket hang up') } })
  assert.deepEqual(dropped, { ok: false, id: null, status: 0, name: 'no_answer', quota: null, duplicate: false, noAnswer: true })
  // An answer that is not JSON.
  const odd = await resendEmail({}, { apiKey: 're_test', fetchImpl: async () => new Response('<html>bad gateway</html>', { status: 502 }) })
  assert.equal(odd.ok, false)
  assert.equal(odd.status, 502)
})

// ---------------------------------------------------------------- the mailers
test('message emails: out of time THROWS (no answer is not a refusal), and the log has no provider message', async () => {
  const { logged, restore } = quiet()
  try {
    // The outside-agent path undoes a first email the provider REFUSED and
    // keeps one it got no answer for. That difference is a throw.
    const slow = makeMessageMailer(ENV, { fetchImpl: silent().fetchImpl, timeoutMs: 20 })
    await assert.rejects(() => slow.send({ to: ['agent@example.com'] }), OutboundTimeout)
    await assert.rejects(() => slow.cancel('e1'), OutboundTimeout)

    const refused = makeMessageMailer(ENV, { fetchImpl: answers(429, { name: 'daily_quota_exceeded', message: 'agent@example.com is over quota' }) })
    assert.deepEqual(await refused.send({ to: ['agent@example.com'] }), { ok: false, id: null })
    assert.equal(await refused.cancel('e1'), false)
    const seen = []
    const fine = makeMessageMailer(ENV, { fetchImpl: answers(200, { id: 'e9' }, seen) })
    assert.deepEqual(await fine.send({ to: ['agent@example.com'] }), { ok: true, id: 'e9' })
    assert.equal(await fine.cancel('e 9'), true)
    assert.equal(seen[1].url, 'https://api.resend.com/emails/e%209/cancel')
  } finally { restore() }
  assert.deepEqual(logged, [
    'Message email failed: 429 daily_quota_exceeded',
    'Message email: the email provider says its daily quota is used up',
    'Cancelling a scheduled message email failed: 429 daily_quota_exceeded',
  ])
  assert.equal(makeMessageMailer({}), null)
  assert.match(read('api/_outside-store.js'), /try \{ out = await mail\.send\(\{ \.\.\.payload, to: \[to\] \}, \{ email: \{ kind: 'outside_lead', ref: begun\.conversation_id \} \}\) \} catch \(err\) \{/)
})

test('reading a received email: out of time throws, so the route answers 500 and the provider delivers again', async () => {
  await assert.rejects(() => makeFetchEmail(ENV, { fetchImpl: silent().fetchImpl, timeoutMs: 20 })('em_1'), OutboundTimeout)
  const seen = []
  assert.deepEqual(await makeFetchEmail(ENV, { fetchImpl: answers(200, { text: 'hello' }, seen) })('em 1'), { text: 'hello' })
  assert.equal(seen[0].url, 'https://api.resend.com/emails/receiving/em%201')
  assert.equal(seen[0].init.headers.Authorization, 'Bearer re_test')
  assert.equal(await makeFetchEmail(ENV, { fetchImpl: answers(404, {}) })('em_1'), null)
  // The route still turns a throw into a 500.
  const route = read('api/inbound-email.js')
  assert.match(route, /const fetchEmail = makeFetchEmail\(\)/)
  assert.match(route, /catch \(err\) \{\s+console\.error\('Inbound email failed:', err\.message\)\s+return res\.status\(500\)/)
})

test('freshness and verification mailers: out of time is a failed send, never a hang and never a throw', async () => {
  const { logged, restore } = quiet()
  try {
    const fresh = makeFreshnessMailer(ENV, { fetchImpl: silent().fetchImpl, timeoutMs: 20 })
    const out = await fresh({ to: ['pat@brokerage.example'], subject: 's' }, { idempotencyKey: 'k' })
    assert.equal(out.ok, false)
    assert.equal(out.noAnswer, true)
    const verify = makeVerifyMailer(ENV, silent().fetchImpl, 20)
    assert.deepEqual(await verify({ to: 'jpublic@compass.com', subject: 's', html: 'h', text: 't' }), { ok: false })
  } finally { restore() }
  assert.deepEqual(logged, ['Freshness email failed: 0 timeout', 'Verify email failed: no answer'])
})

test('the State license lookup keeps its time limit', async () => {
  const { seen, fetchImpl } = silent()
  await assert.rejects(() => makeState({}, fetchImpl, 20).license('10401234567'), OutboundTimeout)
  assert.equal(seen[0].init.signal.aborted, true)
})

// ---------------------------------------------------------------- NYC Open Data
test('/api/market: a city server that never answers ends in a 502, quickly', async () => {
  const { logged, restore } = quiet()
  const started = Date.now()
  try {
    const { seen, fetchImpl } = silent()
    const res = fakeRes()
    await market({ query: { borough: '1' } }, res, { fetchImpl, timeoutMs: 30 })
    assert.equal(res.code, 502)
    assert.deepEqual(res.body, { error: 'NYC Open Data did not answer' })
    assert.equal(seen.length, 3)
    // The three queries run side by side; a moment later none is left open.
    await new Promise(r => setTimeout(r, 40))
    assert.ok(seen.every(c => c.init.signal.aborted))
    // In time: the answer is today's.
    const ok = fakeRes()
    await market({ query: {} }, ok, { fetchImpl: answers(200, [{ borough: '1', neighborhood: 'CHELSEA', n: '12', median_price: '900000.4', latest: '2026-11-30T00:00:00.000' }]) })
    assert.equal(ok.code, 200)
    assert.equal(ok.body.rows.length, 3)
    assert.deepEqual(ok.body.rows[0], { borough: '1', neighborhood: 'CHELSEA', group: 'houses', n: 12, median: 900000, latest: '2026-11-30' })
  } finally { restore() }
  assert.ok(Date.now() - started < 2000)
  assert.deepEqual(logged, ['market fetch failed: NYC Open Data did not answer in 30 ms'])
})

test('/api/recorded-sales: every call is limited, and all of them share one budget', async () => {
  const { logged, restore } = quiet()
  try {
    // Never answers: both sources fail, quickly, and nothing is stored.
    const { seen, fetchImpl } = silent()
    const res = fakeRes()
    const started = Date.now()
    await recordedSales({ query: { bbl: '1000010001' } }, res, { supabase: null, fetchImpl, timeoutMs: 30 })
    assert.equal(res.code, 502)
    assert.equal(seen.length, 2)
    assert.ok(Date.now() - started < 2000)

    // Slow but answering: once the shared budget is spent no further call is made.
    const calls = []
    const slowly = async (url, init) => {
      calls.push(url)
      await new Promise(r => setTimeout(r, 40))
      return answers(200, url.includes('8h5j-fqxa') ? Array.from({ length: 300 }, (_, i) => ({ document_id: 'D' + i })) : [])(url, init)
    }
    const partial = fakeRes()
    await recordedSales({ query: { bbl: '1000010001' } }, partial, { supabase: null, fetchImpl: slowly, timeoutMs: 1000, budgetMs: 100 })
    // DOF, the ACRIS list, then at most one of the three document batches.
    assert.ok(calls.length >= 2 && calls.length <= 3, String(calls.length))
    assert.equal(partial.code, 200)
    assert.deepEqual(partial.body.partial, ['acris'])
  } finally { restore() }
  assert.ok(logged.some(l => l === 'ACRIS fetch failed: NYC Open Data: out of time' || l.startsWith('ACRIS fetch failed: NYC Open Data did not answer in')))
  assert.ok(LOOKUP_BUDGET_MS < 30000)
})

// ---------------------------------------------------------------- nothing left out
test('no file in api/ calls Resend or a public data site without the time limit', () => {
  const outside = /api\.resend\.com|data\.cityofnewyork\.us|data\.ny\.gov/
  for (const f of readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js') && f !== '_outbound.js')) {
    const code = read('api/' + f)
    if (!outside.test(code)) continue
    assert.match(code, /from '\.\/_outbound\.js'/, f + ' reaches an outside service and must go through api/_outbound.js')
    // The only bare fetch( left is as a default the tests replace.
    const bare = code.split('\n').filter(l => /(^|[^.\w])fetch\(/.test(l) && !/^\s*\/\//.test(l))
    assert.deepEqual(bare, [], f)
  }
})

test('every route has a run-time cap that is valid on the Hobby plan with or without Fluid compute', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const routes = readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js') && !f.startsWith('_')).sort()
  assert.deepEqual(Object.keys(vercel.functions).sort(), routes.map(f => 'api/' + f))
  for (const [name, cfg] of Object.entries(vercel.functions)) {
    // 60 seconds is the most Hobby allows without Fluid compute; with it the
    // ceiling is 300. A value above 60 fails the deploy if Fluid is off.
    assert.ok(Number.isInteger(cfg.maxDuration) && cfg.maxDuration >= 1 && cfg.maxDuration <= 60, name)
  }
})
