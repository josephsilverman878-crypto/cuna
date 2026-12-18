// The daily job (api/_daily-job.js behind /api/alerts-digest) and the two
// things it must never do quietly: take a listing off the market over a
// question nobody was sent, and send the same email twice. Fake store, fake
// mailer, fake clock. No network, no database, no email.
// Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CRON_SEND_TIMEOUT_MS, DIGEST_ROWS, JOB_BUDGET_MS, RECHECK_LAST_START, digestEmailKey, makeDigestMailer, makeDigestStore, runDaily, runDigest,
} from '../api/_daily-job.js'
import { ANSWER_WITHIN_DAYS, freshnessEmailKey, plan, run as runFreshness, runFromCron as freshnessFromCron } from '../api/_freshness.js'
import { RECHECK_DEADLINE_MS } from '../api/_verify-recheck.js'
import { JOB_TAIL_MS, OWNER_ALERT_TIMEOUT_MS, RECORD_TIMEOUT_MS } from '../api/_daily-job.js'
import { STAGES, jobReport, needsOwnerAlert, ownerAlertKey, ownerRecipient, renderOwnerAlert } from '../api/_job-report.js'
import { HEALTH_CACHE_MS, HEALTH_FAIL_CACHE_MS, forgetSiteHealth, makeSitePing, siteHealth, siteHealthRoute } from '../api/_health.js'
import handler from '../api/alerts-digest.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const DAY = 86400000
const NOW = Date.parse('2026-12-17T14:05:00Z')
const ago = (days) => new Date(NOW - days * DAY).toISOString()
const ENV = {
  LISTING_FRESHNESS_ENABLED: 'true', ALERT_EMAILS_ENABLED: 'true', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret',
  VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com', RESEND_API_KEY: 're_test',
}
const L1 = '11111111-1111-4111-8111-111111111111'
const L2 = '22222222-2222-4222-8222-222222222222'
const L3 = '33333333-3333-4333-8333-333333333333'
const U1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const U2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const U3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

// The digest prints one line of counts per run. Kept out of the test output;
// the tests that read the log capture it with quiet().
const plainLog = console.log
console.log = (...a) => { if (!String(a[0]).startsWith('Alert digest: unemailed rows')) plainLog(...a) }

function quiet() {
  const logged = []
  const real = { error: console.error, log: console.log }
  console.error = (...a) => logged.push(a.join(' '))
  console.log = (...a) => logged.push(a.join(' '))
  return { logged, restore() { console.error = real.error; console.log = real.log } }
}

// ---------------------------------------------------------------- freshness fakes
// `events` records every write and every send in the order they happen.
function freshWorld(listings, fresh = {}, { setAskedFails = 0 } = {}) {
  const w = { events: [], listings: new Map(listings.map(l => [l.id, { poster_id: 'p1', address: l.id.slice(0, 4) + ' Example St', ...l }])), fresh: new Map(Object.entries(fresh)), setAskedFails }
  const row = (id) => { if (!w.fresh.has(id)) w.fresh.set(id, { listing_id: id }); return w.fresh.get(id) }
  w.store = {
    async activeListings() { return [...w.listings.values()].filter(l => l.status === 'active') },
    async freshness(ids) { return new Map(ids.filter(id => w.fresh.has(id)).map(id => [id, w.fresh.get(id)])) },
    async poster() { return { id: 'p1', name: 'Pat Poster', email: 'pat@brokerage.example' } },
    async setAsked(id, at) {
      if (w.setAskedFails > 0) { w.setAskedFails -= 1; w.events.push('setAsked-failed:' + id.slice(0, 1)); throw new Error('db down') }
      w.events.push('setAsked:' + id.slice(0, 1)); row(id).asked_at = at
    },
    async expire(id, at) { w.events.push('expire:' + id.slice(0, 1)); const l = w.listings.get(id); if (l.status === 'active') l.status = 'off_market'; row(id).expired_at = at },
  }
  w.sent = []
  // `answer(n)` decides what the provider says to the n-th email.
  w.mailer = (answer = () => ({ ok: true })) => async (payload, opts) => {
    const n = w.sent.length
    w.sent.push({ payload, opts })
    w.events.push('send:' + (payload.subject.startsWith('Is this') ? 'ask' : 'expired'))
    const out = answer(n)
    if (out instanceof Error) throw out
    return out
  }
  return w
}
const due = (id, days = 20) => ({ id, status: 'active', created_at: ago(days) })

// ---------------------------------------------------------------- the question before its clock
test('the question is SENT before its clock starts', async () => {
  const w = freshWorld([due(L1)])
  const out = await runFreshness({ store: w.store, send: w.mailer(), env: ENV, now: NOW })
  assert.equal(out.asked, 1)
  assert.deepEqual(w.events, ['send:ask', 'setAsked:1'])
  assert.equal(w.fresh.get(L1).asked_at, new Date(NOW).toISOString())
})

test('a question that was never sent can never take a listing off the market', async () => {
  // Refused, quota, no answer in time, a mailer that throws, a function cut
  // off during the send: in every case nothing was written.
  const never = new Promise(() => {})
  for (const [name, answer] of [
    ['refused', () => ({ ok: false })],
    ['plain false', () => false],
    ['no answer', () => ({ ok: false, noAnswer: true, name: 'timeout' })],
    ['a 409', () => ({ ok: false, duplicate: true })],
    ['throws', () => new Error('socket hang up')],
  ]) {
    const w = freshWorld([due(L1)])
    const { restore } = quiet()
    let out
    try { out = await runFreshness({ store: w.store, send: w.mailer(answer), env: ENV, now: NOW }) } finally { restore() }
    assert.equal(out.asked, 0, name)
    assert.equal(out.failed, 1, name)
    assert.deepEqual(w.events, ['send:ask'], name)
    assert.equal(w.fresh.has(L1), false, name)
    // Five days on (past the 4-day answer window) the plan is to ASK, not to expire.
    assert.equal(plan(w.listings.get(L1), w.fresh.get(L1), NOW + (ANSWER_WITHIN_DAYS + 1) * DAY), 'ask', name)
    const later = await runFreshness({ store: w.store, send: w.mailer(), env: ENV, now: NOW + (ANSWER_WITHIN_DAYS + 1) * DAY })
    assert.equal(later.expired, 0, name)
    assert.equal(later.asked, 1, name)
    assert.equal(w.listings.get(L1).status, 'active', name)
  }
  // The function is killed while the email is on its way: the run never
  // comes back, and still nothing was written.
  const w = freshWorld([due(L1)])
  const hung = runFreshness({ store: w.store, send: async () => { w.events.push('send:ask'); return never }, env: ENV, now: NOW })
  const first = await Promise.race([hung, new Promise(r => setTimeout(() => r('cut off'), 30))])
  assert.equal(first, 'cut off')
  assert.deepEqual(w.events, ['send:ask'])
  assert.equal(w.fresh.size, 0)
})

test('the email went out but its time could not be saved: one more try, and if that fails too the poster is asked again', async () => {
  const { restore } = quiet()
  try {
    // One failure: the retry writes it.
    const once = freshWorld([due(L1)], {}, { setAskedFails: 1 })
    const a = await runFreshness({ store: once.store, send: once.mailer(), env: ENV, now: NOW })
    assert.equal(a.asked, 1)
    assert.deepEqual(once.events, ['send:ask', 'setAsked-failed:1', 'setAsked:1'])

    // Two failures: no clock is running, so the listing cannot expire. A
    // second run THE SAME DAY hands the provider the same key and the same
    // email, which is what lets the provider refuse to send it twice.
    const twice = freshWorld([due(L1)], {}, { setAskedFails: 2 })
    const b = await runFreshness({ store: twice.store, send: twice.mailer(), env: ENV, now: NOW })
    assert.equal(b.asked, 0)
    assert.equal(b.failed, 1)
    assert.equal(twice.fresh.has(L1), false)
    const c = await runFreshness({ store: twice.store, send: twice.mailer(), env: ENV, now: NOW + 3 * 3600000 })
    assert.equal(c.asked, 1)
    assert.equal(twice.sent.length, 2)
    assert.equal(twice.sent[0].opts.idempotencyKey, freshnessEmailKey('ask', L1, '2026-12-17'))
    assert.equal(twice.sent[1].opts.idempotencyKey, twice.sent[0].opts.idempotencyKey)
    assert.deepEqual(twice.sent[1].payload, twice.sent[0].payload, 'byte for byte the same email, so the key matches it')
    // The next day it is a new question with a new key.
    const next = freshWorld([due(L1)])
    await runFreshness({ store: next.store, send: next.mailer(), env: ENV, now: NOW + DAY })
    assert.notEqual(next.sent[0].opts.idempotencyKey, twice.sent[0].opts.idempotencyKey)
  } finally { restore() }
})

test('the links in the question still check out, and the "now Off-market" email has its own key', async () => {
  const { checkAnswer } = await import('../api/_freshness.js')
  const w = freshWorld([due(L1), due(L2, 60)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
  await runFreshness({ store: w.store, send: w.mailer(), env: ENV, now: NOW })
  const ask = w.sent.find(m => m.payload.subject.startsWith('Is this'))
  for (const a of ['yes', 'no']) {
    const href = ask.payload.text.split('\n').find(l => l.includes('a=' + a)).split(': ')[1]
    const q = Object.fromEntries(new URL(href).searchParams)
    assert.equal(q.l, L1)
    assert.equal(checkAnswer(q, ENV, NOW), true)
    assert.equal(checkAnswer(q, ENV, NOW + 29 * DAY), true)
    assert.equal(checkAnswer(q, ENV, NOW + 31 * DAY), false)
    assert.equal(checkAnswer({ ...q, l: L2 }, ENV, NOW), false)
  }
  const gone = w.sent.find(m => m.payload.subject.startsWith('Your listing is now Off-market'))
  assert.equal(gone.opts.idempotencyKey, freshnessEmailKey('expired', L2, '2026-12-17'))
  // An expiry still happens only after the listing was set Off-market.
  assert.deepEqual(w.events.filter(e => e !== 'send:ask' && !e.startsWith('setAsked')), ['expire:2', 'send:expired'])
})

test('quota reached: nobody else is asked, no listing goes Off-market untold, and it is counted', async () => {
  // L1 and L3 are due a question, L2 is due to expire.
  const w = freshWorld([due(L1), due(L2, 60), due(L3, 30)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
  const mail = { quota: null }
  const { restore } = quiet()
  let out
  try {
    out = await runFreshness({ store: w.store, send: w.mailer(() => ({ ok: false, quota: 'daily', name: 'daily_quota_exceeded' })), env: ENV, now: NOW, mail })
  } finally { restore() }
  assert.equal(mail.quota, 'daily', 'the rest of the job is told')
  assert.equal(w.sent.length, 1, 'one refusal is enough: nobody tries again today')
  assert.deepEqual(out, { checked: 3, asked: 0, expired: 0, skipped: 0, failed: 0, held: 3, quota: 'daily' })
  assert.equal(w.listings.get(L2).status, 'active')
  assert.equal(w.fresh.has(L1), false)
  // Known before the stage starts (the digest hit it): nothing is even tried.
  const w2 = freshWorld([due(L1), due(L2, 60)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
  const out2 = await runFreshness({ store: w2.store, send: w2.mailer(), env: ENV, now: NOW, mail: { quota: 'monthly' } })
  assert.deepEqual(w2.events, [])
  assert.equal(out2.held, 2)
  assert.equal(out2.quota, 'monthly')
})

test('the one listing whose "now Off-market" email is where the quota is first met is counted as untold', async () => {
  // L2 is due to expire and comes first; L1 and L3 are due a question. The
  // order is unchanged (Off-market, then the email saying so), so this one
  // listing goes Off-market and its email is refused. It is counted under
  // its own name; everything after it is held and nothing else is written.
  const w = freshWorld([due(L2, 60), due(L1), due(L3, 30)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
  const mail = { quota: null }
  const { restore } = quiet()
  let out
  try {
    out = await runFreshness({ store: w.store, send: w.mailer(() => ({ ok: false, quota: 'daily', name: 'daily_quota_exceeded' })), env: ENV, now: NOW, mail })
  } finally { restore() }
  assert.deepEqual(out, { checked: 3, asked: 0, expired: 1, skipped: 0, failed: 1, quota: 'daily', untold: 1, held: 2 })
  assert.deepEqual(w.events, ['expire:2', 'send:expired'])
  assert.equal(w.listings.get(L2).status, 'off_market')
  assert.equal(mail.quota, 'daily')
  assert.equal(w.fresh.has(L1), false)
  // The same count for a plain refusal, and for a mailer that throws.
  for (const answer of [() => ({ ok: false, status: 422 }), () => new Error('socket hang up')]) {
    const v = freshWorld([due(L2, 60)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
    const q = quiet()
    let got
    try { got = await runFreshness({ store: v.store, send: v.mailer(answer), env: ENV, now: NOW }) } finally { q.restore() }
    assert.deepEqual(got, { checked: 1, asked: 0, expired: 1, skipped: 0, failed: 1, untold: 1 })
  }
  // An ordinary expiry has no such count.
  const fine = freshWorld([due(L2, 60)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
  assert.deepEqual(await runFreshness({ store: fine.store, send: fine.mailer(), env: ENV, now: NOW }), { checked: 1, asked: 0, expired: 1, skipped: 0, failed: 0 })
})

test('out of time: what is due waits for tomorrow, and nothing is half done', async () => {
  const w = freshWorld([due(L1), due(L2, 60), due(L3, 30)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
  let t = 1000
  const send = w.mailer(() => { t += 500; return { ok: true } }) // each email takes half a second
  const out = await runFreshness({ store: w.store, send, env: ENV, now: NOW, clock: () => t, deadline: 1400 })
  assert.deepEqual(out, { checked: 3, asked: 1, expired: 0, skipped: 0, failed: 0, held: 2, cut_off: true })
  assert.deepEqual(w.events, ['send:ask', 'setAsked:1'])
  assert.equal(w.listings.get(L2).status, 'active')
})

test('freshness from the daily job: off is null, and it passes the job\'s clock and quota on', async () => {
  assert.equal(await freshnessFromCron({}, { deadline: 0, mail: { quota: 'daily' } }), null)
  assert.deepEqual(await freshnessFromCron({ LISTING_FRESHNESS_ENABLED: 'true' }, { deadline: 0 }), { error: 'not_configured' })
  const code = read('api/_freshness.js')
  // The only write of asked_at comes after the send in run().
  const body = code.slice(code.indexOf('export async function run('), code.indexOf("// A poster's answer from the email."))
  assert.ok(body.indexOf('await send(') > 0 && body.indexOf('await send(') < body.indexOf('store.setAsked('))
  assert.ok(!code.includes('clearAsked'), 'nothing is written before the send, so there is nothing to take back')
})

// ---------------------------------------------------------------- digest fakes
const note = (id, user, listing, over = {}) => ({ id, user_id: user, listing_id: listing, kind: 'price', message: 'Price changed', line: 'Price dropped to $3,000', detail_fields: null, created_at: ago(1), ...over })
function digestWorld(rows, { profiles, markFails = 0, profilesFail = false } = {}) {
  const w = { events: [], rows: rows.map(r => ({ emailed_at: null, ...r })), markFails, sent: [] }
  w.profiles = profiles || [
    { id: U1, name: 'Rae Renter', email: 'rae@example.com' },
    { id: U2, name: 'Sam Saver', email: 'sam@example.com' },
    { id: U3, name: 'Tess Third', email: 'tess@example.com' },
  ]
  w.store = {
    async ping() { w.events.push('ping') },
    async unsent(limit) { w.events.push('unsent:' + limit); return w.rows.filter(r => !r.emailed_at).map(({ emailed_at, ...r }) => r) },
    async markEmailed(ids, at) {
      if (w.markFails > 0) { w.markFails -= 1; w.events.push('mark-failed'); throw new Error('db down') }
      w.events.push('mark:' + ids.join(','))
      for (const r of w.rows) if (ids.includes(r.id)) r.emailed_at = at
    },
    async profiles(ids) { if (profilesFail) throw new Error('57014 canceling statement due to statement timeout'); return w.profiles.filter(p => ids.includes(p.id)) },
    async listings(ids) { return ids.map(id => ({ id, address: '12 Example St', neighborhood: 'Astoria', city: 'Queens', status: 'active' })) },
  }
  w.mailer = (answer = () => ({ ok: true })) => async (payload, opts) => {
    const n = w.sent.length
    w.sent.push({ payload, opts })
    w.events.push('send:' + payload.to[0])
    return answer(n)
  }
  return w
}

test('the digest: one email per user, each with its own key, stamped only after the provider said yes', async () => {
  const w = digestWorld([note('n1', U1, L1), note('n2', U1, L2), note('n3', U2, L1)])
  const { logged, restore } = quiet()
  let out
  try { out = await runDigest({ store: w.store, send: w.mailer(), env: ENV, now: () => NOW }) } finally { restore() }
  assert.deepEqual(out, { users: 2, sent: 2, suppressed: 0, failed: 0, savedSearchSuppressed: 0 })
  assert.deepEqual(w.events, ['unsent:' + DIGEST_ROWS, 'send:rae@example.com', 'mark:n1,n2', 'send:sam@example.com', 'mark:n3'])
  assert.equal(w.sent[0].payload.from, 'Cuna <hello@hellocuna.com>')
  assert.equal(w.sent[0].payload.subject, 'Updates on homes you saved')
  assert.equal(w.sent[0].opts.idempotencyKey, digestEmailKey(U1, '2026-12-17', ['n1', 'n2']))
  assert.notEqual(w.sent[0].opts.idempotencyKey, w.sent[1].opts.idempotencyKey)
  assert.ok(w.rows.every(r => r.emailed_at === new Date(NOW).toISOString()))
  // Counts only in the log.
  assert.ok(!logged.join(' ').includes('@') && !logged.join(' ').includes('Rae'))
})

test('the digest key: this person, this day, exactly these rows, and it says nothing about anybody', () => {
  const k = digestEmailKey(U1, '2026-12-17', ['n2', 'n1'])
  assert.equal(k, digestEmailKey(U1, '2026-12-17', ['n1', 'n2']), 'the order of the rows does not matter')
  assert.notEqual(k, digestEmailKey(U2, '2026-12-17', ['n1', 'n2']))
  assert.notEqual(k, digestEmailKey(U1, '2026-12-18', ['n1', 'n2']))
  assert.notEqual(k, digestEmailKey(U1, '2026-12-17', ['n1', 'n2', 'n3']), 'a second run the same day with a NEW row is a new email')
  assert.match(k, /^alert-digest\/[0-9a-f]{40}$/)
  assert.ok(!k.includes(U1) && k.length <= 256)
})

test('a run that is repeated the same day cannot send a digest twice', async () => {
  // The provider took the email, then the stamp failed twice (or the
  // function was cut off): the rows still look unsent.
  const w = digestWorld([note('n1', U1, L1), note('n2', U1, L2)], { markFails: 2 })
  const { logged, restore } = quiet()
  // What Resend does with an Idempotency-Key: the same key with the same
  // email answers 200 again and sends nothing; a different email under a
  // used key answers 409.
  const delivered = []
  const keys = new Map()
  const provider = async (payload, { idempotencyKey }) => {
    const body = JSON.stringify(payload)
    if (keys.has(idempotencyKey)) return keys.get(idempotencyKey) === body ? { ok: true, id: 'e1' } : { ok: false, duplicate: true, status: 409 }
    keys.set(idempotencyKey, body)
    delivered.push(payload)
    return { ok: true, id: 'e1' }
  }
  try {
    const first = await runDigest({ store: w.store, send: provider, env: ENV, now: () => NOW })
    assert.deepEqual(first, { users: 1, sent: 1, suppressed: 0, failed: 0, savedSearchSuppressed: 0, unmarked: 1 })
    assert.ok(w.rows.every(r => r.emailed_at === null))
    // The retry, two hours later the same day.
    const again = await runDigest({ store: w.store, send: provider, env: ENV, now: () => NOW + 2 * 3600000 })
    assert.equal(again.sent, 1)
    assert.equal(delivered.length, 1, 'the renter got ONE email')
    assert.ok(w.rows.every(r => r.emailed_at), 'and this time the rows are stamped')
    // A third run has nothing left.
    assert.deepEqual(await runDigest({ store: w.store, send: provider, env: ENV, now: () => NOW + 3 * 3600000 }), { users: 0, sent: 0 })
  } finally { restore() }
  assert.equal(logged.filter(l => l.startsWith('Alert digest: an email went out but its rows could not be marked')).length, 1)
  // A 409 is not a yes: the rows stay unsent for the next run.
  const w2 = digestWorld([note('n1', U1, L1)])
  const out = await runDigest({ store: w2.store, send: w2.mailer(() => ({ ok: false, duplicate: true, status: 409 })), env: ENV, now: () => NOW })
  assert.equal(out.failed, 1)
  assert.equal(w2.rows[0].emailed_at, null)
})

test('quota reached in the digest: it stops asking, nothing is stamped, and the held emails are counted', async () => {
  const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1), note('n3', U3, L1)])
  const mail = { quota: null }
  const out = await runDigest({
    store: w.store, env: ENV, now: () => NOW, mail,
    send: w.mailer((n) => (n === 0 ? { ok: true } : { ok: false, quota: 'daily', status: 429, name: 'daily_quota_exceeded' })),
  })
  assert.deepEqual(out, { users: 3, sent: 1, suppressed: 0, failed: 0, savedSearchSuppressed: 0, held: 2 })
  assert.equal(w.sent.length, 2, 'the third user is not even tried')
  assert.equal(mail.quota, 'daily')
  assert.deepEqual(w.rows.map(r => !!r.emailed_at), [true, false, false])
})

test('a failed send, a timeout and a refusal leave the rows unsent for the next run', async () => {
  for (const answer of [{ ok: false, status: 422 }, { ok: false, noAnswer: true, name: 'timeout' }, undefined]) {
    const w = digestWorld([note('n1', U1, L1)])
    const out = await runDigest({ store: w.store, send: w.mailer(() => answer), env: ENV, now: () => NOW })
    assert.equal(out.failed, 1)
    assert.equal(out.sent, 0)
    assert.equal(w.rows[0].emailed_at, null)
  }
})

test('a database read that fails stops the digest; it does NOT mark every alert as handled', async () => {
  // Before: a failed profiles read looked like "nobody has an address", and
  // every row was stamped without an email.
  const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1)], { profilesFail: true })
  await assert.rejects(() => runDigest({ store: w.store, send: w.mailer(), env: ENV, now: () => NOW }), /statement timeout/)
  assert.equal(w.sent.length, 0)
  assert.ok(w.rows.every(r => r.emailed_at === null))
  assert.ok(!w.events.some(e => e.startsWith('mark')))
})

test('the digest keeps its older rules: no address, saved-search rows, the test inbox', async () => {
  const { restore } = quiet()
  try {
    // A user with no address is skipped and their rows are marked handled.
    const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1)], { profiles: [{ id: U1, name: 'Rae', email: '' }, { id: U2, name: 'Sam', email: 'sam@example.com' }] })
    assert.deepEqual(await runDigest({ store: w.store, send: w.mailer(), env: ENV, now: () => NOW }), { users: 2, sent: 1, suppressed: 1, failed: 0, savedSearchSuppressed: 0 })
    assert.ok(w.rows.every(r => r.emailed_at))
    // Saved-search rows: marked handled, not emailed, unless their flag is on.
    const ss = digestWorld([note('n1', U1, L1, { kind: 'saved_search' })])
    assert.deepEqual(await runDigest({ store: ss.store, send: ss.mailer(), env: ENV, now: () => NOW }), { users: 0, sent: 0, savedSearchSuppressed: 1 })
    assert.equal(ss.sent.length, 0)
    assert.ok(ss.rows[0].emailed_at)
    const on = digestWorld([note('n1', U1, L1, { kind: 'saved_search' })])
    const out = await runDigest({ store: on.store, send: on.mailer(), env: { ...ENV, SAVED_SEARCH_EMAILS_ENABLED: 'true' }, now: () => NOW })
    assert.equal(out.sent, 1)
    assert.equal(on.sent[0].payload.subject, 'New homes for your saved searches')
    // With a test inbox set, every email goes there.
    const t = digestWorld([note('n1', U1, L1)])
    await runDigest({ store: t.store, send: t.mailer(), env: { ...ENV, INQUIRY_TEST_RECIPIENT: 'owner@example.com' }, now: () => NOW })
    assert.deepEqual(t.sent[0].payload.to, ['owner@example.com'])
    // Nothing waiting.
    assert.deepEqual(await runDigest({ store: digestWorld([]).store, send: async () => ({ ok: true }), env: ENV, now: () => NOW }), { users: 0, sent: 0 })
  } finally { restore() }
})

test('the digest stops starting emails when its time is up; the rest go out with the next run', async () => {
  const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1), note('n3', U3, L1)])
  let t = 0
  const { restore } = quiet()
  let out
  try {
    out = await runDigest({ store: w.store, send: w.mailer(() => { t += 600; return { ok: true } }), env: ENV, now: () => NOW + t, deadline: NOW + 1000 })
  } finally { restore() }
  assert.deepEqual(out, { users: 3, sent: 2, suppressed: 0, failed: 0, savedSearchSuppressed: 0, deferred: 1 })
  assert.deepEqual(w.rows.map(r => !!r.emailed_at), [true, true, false])
})

test('the real digest mailer: a time limit, the key header, and a log with the status and error name only', async () => {
  const seen = []
  const { logged, restore } = quiet()
  try {
    const ok = makeDigestMailer(ENV, { fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response('{"id":"e1"}', { status: 200 }) } })
    assert.equal((await ok({ to: ['rae@example.com'], subject: 's' }, { idempotencyKey: 'alert-digest/abc' })).ok, true)
    assert.equal(seen[0].url, 'https://api.resend.com/emails')
    assert.equal(seen[0].init.headers['Idempotency-Key'], 'alert-digest/abc')
    assert.ok(seen[0].init.signal instanceof AbortSignal)
    const slow = makeDigestMailer(ENV, { timeoutMs: 20, fetchImpl: () => new Promise(() => {}) })
    assert.equal((await slow({ to: ['rae@example.com'] })).noAnswer, true)
    const full = makeDigestMailer(ENV, { fetchImpl: async () => new Response(JSON.stringify({ name: 'daily_quota_exceeded', message: 'rae@example.com: You have exceeded your daily email sending quota.' }), { status: 429 }) })
    assert.equal((await full({ to: ['rae@example.com'] })).quota, 'daily')
  } finally { restore() }
  assert.deepEqual(logged, ['Alert digest send failed: 0 timeout', 'Alert digest send failed: 429 daily_quota_exceeded'])
  assert.equal(makeDigestMailer({}), null)
  assert.equal(makeDigestStore({}), null)
  assert.ok(CRON_SEND_TIMEOUT_MS <= 10000)
})

// ---------------------------------------------------------------- the whole job
// A job with every stage faked. `order` records which stage ran when.
function job({ env = ENV, rows = [], freshness = async () => null, licenseRecheck = async () => null, send, store, budgetMs } = {}) {
  const w = digestWorld(rows)
  const order = []
  const wrapped = store !== undefined ? store : {
    ...w.store,
    async ping() { order.push('keepalive') },
    async unsent(limit) { order.push('digest'); return w.store.unsent(limit) },
  }
  const run = () => runDaily({
    env, store: wrapped, send: send !== undefined ? send : w.mailer(),
    freshness: async (...a) => { order.push('freshness'); return freshness(...a) },
    licenseRecheck: async (...a) => { order.push('license_recheck'); return licenseRecheck(...a) },
    ...(budgetMs ? { budgetMs } : {}),
  })
  return { w, order, run }
}

test('the daily job: the database read first, then the alert digest, then freshness, then the license re-check', async () => {
  const j = job({ rows: [note('n1', U1, L1)], freshness: async () => ({ checked: 4, asked: 1, expired: 0, skipped: 0, failed: 0 }), licenseRecheck: async () => ({ dry_run: true, checked: 2 }) })
  const { logged, restore } = quiet()
  let out
  try { out = await j.run() } finally { restore() }
  assert.deepEqual(j.order, ['keepalive', 'digest', 'freshness', 'license_recheck'])
  assert.equal(out.status, 200)
  assert.deepEqual(out.json, {
    ok: true,
    stages: { keepalive: 'ok', digest: 'ok', freshness: 'ok', license_recheck: 'ok' },
    users: 1, sent: 1, suppressed: 0, failed: 0, savedSearchSuppressed: 0,
    freshness: { checked: 4, asked: 1, expired: 0, skipped: 0, failed: 0 },
    license_recheck: { dry_run: true, checked: 2 },
  })
  // One summary line, counts and states only.
  const line = logged.find(l => l.startsWith('Daily job: {'))
  const summary = JSON.parse(line.slice('Daily job: '.length))
  assert.deepEqual(Object.keys(summary), ['ok', 'stages', 'ms'])
  assert.ok(!logged.join(' ').includes('@'))
})

test('the database is touched every day, whatever the flags say', async () => {
  const j = job({ env: { CRON_SECRET: 'x' } }) // every flag off
  const { restore } = quiet()
  let out
  try { out = await j.run() } finally { restore() }
  assert.deepEqual(j.order, ['keepalive', 'freshness', 'license_recheck'])
  assert.equal(out.status, 200)
  assert.deepEqual(out.json, {
    ok: true,
    stages: { keepalive: 'ok', digest: 'off', freshness: 'off', license_recheck: 'off' },
    skipped: 'ALERT_EMAILS_ENABLED is not true',
  })
  // It is the first thing the job does, and it is one small read.
  const code = read('api/_daily-job.js')
  assert.match(code, /db\.from\('listings'\)\.select\('id'\)\.limit\(1\)\.abortSignal\(AbortSignal\.timeout\(KEEPALIVE_TIMEOUT_MS\)\)/)
  const body = code.slice(code.indexOf('export async function runDaily('))
  assert.ok(body.indexOf('store.ping()') > 0 && body.indexOf('store.ping()') < body.indexOf('ALERT_EMAILS_ENABLED'))
})

test('a database that does not answer is reported, and the rest of the job still runs', async () => {
  const { logged, restore } = quiet()
  try {
    const j = job({ rows: [note('n1', U1, L1)], freshness: async () => ({ checked: 0, asked: 0, expired: 0, skipped: 0, failed: 0 }) })
    const real = j.w.store
    const out = await runDaily({
      env: ENV, send: j.w.mailer(),
      store: { ...real, async ping() { throw new Error('fetch failed') } },
      freshness: async () => ({ checked: 0, asked: 0, expired: 0, skipped: 0, failed: 0 }), licenseRecheck: async () => null,
    })
    assert.equal(out.status, 500)
    assert.equal(out.json.ok, false)
    assert.deepEqual(out.json.stages, { keepalive: 'failed', digest: 'ok', freshness: 'ok', license_recheck: 'off' })
    assert.deepEqual(out.json.errors, { keepalive: 'error' })
    assert.equal(out.json.sent, 1)
    // No database set up at all.
    const bare = await runDaily({ env: ENV, store: null, send: null, freshness: async () => null, licenseRecheck: async () => null })
    assert.equal(bare.status, 500)
    assert.deepEqual(bare.json.stages, { keepalive: 'failed', digest: 'failed', freshness: 'off', license_recheck: 'off' })
    assert.deepEqual(bare.json.errors, { keepalive: 'not_configured', digest: 'not_configured' })
    assert.equal(bare.json.error, 'Missing server configuration')
  } finally { restore() }
  assert.ok(logged.includes('Daily job: keepalive failed: fetch failed'))
})

test('one stage throwing does not stop the others, and the answer says which', async () => {
  const { logged, restore } = quiet()
  try {
    // The digest cannot read its rows.
    const a = job({ freshness: async () => ({ checked: 1, asked: 1, expired: 0, skipped: 0, failed: 0 }), licenseRecheck: async () => ({ dry_run: true, checked: 1 }) })
    a.w.store.unsent = async () => { throw new Error('PGRST000 could not connect') }
    const outA = await a.run()
    assert.deepEqual(a.order, ['keepalive', 'digest', 'freshness', 'license_recheck'])
    assert.equal(outA.status, 500)
    assert.deepEqual(outA.json.stages, { keepalive: 'ok', digest: 'failed', freshness: 'ok', license_recheck: 'ok' })
    assert.deepEqual(outA.json.errors, { digest: 'error' })
    assert.equal(outA.json.error, 'Could not read notifications')
    assert.equal(outA.json.freshness.asked, 1)

    // Freshness throws (its own runFromCron never does; this is the net under it).
    const b = job({ rows: [note('n1', U1, L1)], freshness: async () => { throw new Error('boom') }, licenseRecheck: async () => ({ dry_run: true, checked: 1 }) })
    const outB = await b.run()
    assert.deepEqual(outB.json.stages, { keepalive: 'ok', digest: 'ok', freshness: 'failed', license_recheck: 'ok' })
    assert.deepEqual(outB.json.freshness, { error: 'error' })
    assert.equal(outB.json.sent, 1)
    assert.equal(outB.status, 500)

    // A stage that answers with its own error is failed too, as reported.
    const c = job({ freshness: async () => ({ error: 'not_configured' }), licenseRecheck: async () => ({ error: 'timeout' }) })
    const outC = await c.run()
    assert.deepEqual(outC.json.stages, { keepalive: 'ok', digest: 'ok', freshness: 'failed', license_recheck: 'failed' })
    assert.deepEqual(outC.json.errors, { freshness: 'not_configured', license_recheck: 'timeout' })
    assert.equal(outC.json.ok, false)
  } finally { restore() }
  assert.ok(logged.includes('Daily job: digest failed: PGRST000 could not connect'))
  assert.ok(logged.includes('Daily job: freshness failed: boom'))
  assert.ok(logged.some(l => l.startsWith('Daily job: {"ok":false')))
})

test('emails that failed inside a stage are counted, and are not mistaken for the stage failing', async () => {
  const { logged, restore } = quiet()
  try {
    // One digest email refused, two freshness emails refused: both stages RAN.
    const j = job({
      rows: [note('n1', U1, L1), note('n2', U2, L1)],
      send: async (payload) => (payload.to[0] === 'rae@example.com' ? { ok: false, status: 422 } : { ok: true }),
      freshness: async () => ({ checked: 5, asked: 1, expired: 0, skipped: 0, failed: 2 }),
    })
    const out = await j.run()
    assert.equal(out.status, 200)
    assert.deepEqual(out.json.stages, { keepalive: 'ok', digest: 'ok', freshness: 'ok', license_recheck: 'off' })
    assert.equal(out.json.sent, 1)
    assert.equal(out.json.failed, 1)
    assert.deepEqual(out.json.freshness, { checked: 5, asked: 1, expired: 0, skipped: 0, failed: 2 })
    assert.equal('errors' in out.json, false)
  } finally { restore() }
  // The counts are on the summary line too: the function log is the only
  // place they can be read afterwards.
  const line = logged.find(l => l.startsWith('Daily job: {'))
  assert.deepEqual(JSON.parse(line.slice('Daily job: '.length)).emails_failed, { digest: 1, freshness: 2 })
})

test('a stage whose every email failed is a FAILED stage: the job answers 500, not a quiet 200', async () => {
  // Three users due a digest and the provider never answers; one freshness
  // question refused (a revoked key looks the same). Before, this was
  // status 200, ok true, every stage "ok".
  const { logged, restore } = quiet()
  let out
  try {
    const fw = freshWorld([due(L1)])
    const j = job({
      rows: [note('n1', U1, L1), note('n2', U2, L1), note('n3', U3, L1)],
      send: async () => ({ ok: false, name: 'timeout', noAnswer: true }),
      freshness: (env, opts) => runFreshness({ store: fw.store, send: fw.mailer(() => ({ ok: false, status: 401, name: 'invalid_api_key' })), env, now: NOW, ...opts }),
    })
    out = await j.run()
    assert.equal(fw.fresh.has(L1), false, 'and still no clock was started')
  } finally { restore() }
  assert.equal(out.status, 500)
  assert.equal(out.json.ok, false)
  assert.deepEqual(out.json.stages, { keepalive: 'ok', digest: 'failed', freshness: 'failed', license_recheck: 'off' })
  assert.deepEqual(out.json.errors, { digest: 'emails_failed', freshness: 'emails_failed' })
  // The counts are still there, and "error" still means a stage that could not run.
  assert.deepEqual([out.json.users, out.json.sent, out.json.failed], [3, 0, 3])
  assert.deepEqual(out.json.freshness, { checked: 1, asked: 0, expired: 0, skipped: 0, failed: 1 })
  assert.equal('error' in out.json, false)
  const line = logged.find(l => l.startsWith('Daily job: {"ok":false'))
  assert.deepEqual(JSON.parse(line.slice('Daily job: '.length)).emails_failed, { digest: 3, freshness: 1 })
  assert.ok(!logged.join(' ').includes('@'))

  const q = quiet()
  try {
    // Freshness: listings went Off-market and every "now Off-market" email was refused.
    const untold = await job({ freshness: async () => ({ checked: 2, asked: 0, expired: 2, skipped: 0, failed: 2, untold: 2 }) }).run()
    assert.deepEqual([untold.status, untold.json.stages.freshness, untold.json.errors], [500, 'failed', { freshness: 'emails_failed' }])
    // One of two got through: the stage ran, the count says the rest.
    const some = await job({ freshness: async () => ({ checked: 2, asked: 0, expired: 2, skipped: 0, failed: 1, untold: 1 }) }).run()
    assert.deepEqual([some.status, some.json.stages.freshness], [200, 'ok'])
    // Nothing was due, nothing failed: an ordinary quiet day.
    const idle = await job({ rows: [], freshness: async () => ({ checked: 9, asked: 0, expired: 0, skipped: 0, failed: 0 }) }).run()
    assert.deepEqual([idle.status, idle.json.stages.digest, idle.json.stages.freshness], [200, 'ok', 'ok'])
    // A user with no address is marked handled; that is not a failed email.
    const w = digestWorld([note('n1', U1, L1)], { profiles: [{ id: U1, name: 'Rae', email: '' }] })
    const none = await runDaily({ env: ENV, store: w.store, send: w.mailer(), freshness: async () => null, licenseRecheck: async () => null })
    assert.deepEqual([none.status, none.json.stages.digest, none.json.suppressed], [200, 'ok', 1])
  } finally { q.restore() }
})

test('an alert email that went out but could not be marked is a failed stage: it would go out again tomorrow', async () => {
  const { logged, restore } = quiet()
  let out
  try {
    const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1)], { markFails: 2 })
    out = await runDaily({ env: ENV, store: w.store, send: w.mailer(), freshness: async () => null, licenseRecheck: async () => null })
  } finally { restore() }
  assert.equal(out.status, 500)
  assert.deepEqual(out.json.stages, { keepalive: 'ok', digest: 'failed', freshness: 'off', license_recheck: 'off' })
  assert.deepEqual(out.json.errors, { digest: 'unmarked' })
  assert.deepEqual([out.json.sent, out.json.unmarked, out.json.failed], [2, 1, 0])
  assert.ok(logged.some(l => l.startsWith('Daily job: {"ok":false')))
})

test('a stage that never answers is given up on, and the later stages still run inside the job\'s clock', async () => {
  const { restore } = quiet()
  const started = Date.now()
  try {
    // The digest hangs on its first read.
    const j = job({ budgetMs: 200, freshness: async () => ({ checked: 0, asked: 0, expired: 0, skipped: 0, failed: 0 }), licenseRecheck: async () => ({ dry_run: true, checked: 0 }) })
    j.w.store.unsent = () => new Promise(() => {})
    const out = await j.run()
    assert.deepEqual(j.order, ['keepalive', 'digest', 'freshness', 'license_recheck'])
    assert.deepEqual(out.json.stages, { keepalive: 'ok', digest: 'failed', freshness: 'ok', license_recheck: 'ok' })
    assert.deepEqual(out.json.errors, { digest: 'timeout' })
    assert.equal(out.json.error, 'The alert digest did not finish in time')
    assert.equal(out.status, 500)
    // Freshness hangs until the clock is used up: the re-check is not started
    // with the scraps (it would only time out). It is put off, which is not
    // a failure of its own, and the job still answers.
    const k = job({ budgetMs: 200, freshness: () => new Promise(() => {}), licenseRecheck: async () => ({ dry_run: true, checked: 0 }) })
    const out2 = await k.run()
    assert.deepEqual(k.order, ['keepalive', 'digest', 'freshness'])
    assert.deepEqual(out2.json.stages, { keepalive: 'ok', digest: 'ok', freshness: 'failed', license_recheck: 'deferred' })
    assert.deepEqual(out2.json.freshness, { error: 'timeout' })
    assert.deepEqual(out2.json.license_recheck, { deferred: true })
    assert.deepEqual(out2.json.errors, { freshness: 'timeout' })
  } finally { restore() }
  assert.ok(Date.now() - started < 3000)
})

test('a busy day: the re-check is put off, not failed, when too little of the clock is left', async () => {
  // A fake clock: each stage "takes" what it is told to.
  const dayWith = async (freshnessTakes, env = ENV, licenseRecheck = async (e, ms) => ({ dry_run: true, checked: 1, ms })) => {
    let t = 1000000
    let ran = false
    const out = await runDaily({
      env, now: () => t,
      store: { ping: async () => {}, unsent: async () => [] }, send: async () => ({ ok: true }),
      freshness: async () => { t += freshnessTakes; return { checked: 100, asked: 100, expired: 0, skipped: 0, failed: 0 } },
      licenseRecheck: async (...a) => { ran = true; return licenseRecheck(...a) },
    })
    return { out, ran }
  }
  const { restore } = quiet()
  try {
    // 47 of the 50 seconds are gone: about 7 seconds would be left.
    const busy = await dayWith(47000)
    assert.equal(busy.ran, false)
    assert.equal(busy.out.status, 200)
    assert.equal(busy.out.json.ok, true)
    assert.deepEqual(busy.out.json.stages, { keepalive: 'ok', digest: 'ok', freshness: 'ok', license_recheck: 'deferred' })
    assert.deepEqual(busy.out.json.license_recheck, { deferred: true })
    assert.equal('errors' in busy.out.json, false)
    // 45 seconds gone: 9 are left, and it runs with exactly those.
    const tight = await dayWith(45000)
    assert.equal(tight.ran, true)
    assert.deepEqual([tight.out.json.stages.license_recheck, tight.out.json.license_recheck.ms], ['ok', 9000])
    // An ordinary day: its full 20 seconds.
    assert.equal((await dayWith(2000)).out.json.license_recheck.ms, RECHECK_DEADLINE_MS)
  } finally { restore() }
  // The line is drawn where less than 8 seconds would be left (one read of
  // the State's list may wait that long), the 4 seconds of grace included.
  assert.equal(Math.round(JOB_BUDGET_MS * (1 - RECHECK_LAST_START)) + 4000, 8000)
})

test('the job hands each stage its share of the clock', async () => {
  const seen = {}
  const { restore } = quiet()
  const t0 = Date.now()
  try {
    await runDaily({
      env: ENV, store: { ping: async () => {}, unsent: async () => [] }, send: async () => ({ ok: true }),
      freshness: async (env, opts) => { seen.freshness = opts; return null },
      licenseRecheck: async (env, ms) => { seen.recheckMs = ms; return null },
    })
  } finally { restore() }
  // Freshness stops starting work at 84% of the budget and shares the job's quota state.
  assert.ok(seen.freshness.deadline >= t0 + JOB_BUDGET_MS * 0.84 - 5 && seen.freshness.deadline <= Date.now() + JOB_BUDGET_MS * 0.84)
  assert.deepEqual(seen.freshness.mail, { quota: null })
  assert.equal(seen.freshness.timeoutMs, CRON_SEND_TIMEOUT_MS)
  assert.equal(typeof seen.freshness.clock, 'function')
  // The re-check never gets more than its own 20 seconds.
  assert.equal(seen.recheckMs, RECHECK_DEADLINE_MS)
})

test('"daily quota reached" is in the answer and on its own log line, with counts only', async () => {
  const { logged, restore } = quiet()
  let out
  try {
    const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1), note('n3', U3, L1)])
    const fw = freshWorld([due(L1), due(L2, 60)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
    out = await runDaily({
      env: ENV, store: w.store,
      send: w.mailer((n) => (n === 0 ? { ok: true } : { ok: false, quota: 'daily', status: 429, name: 'daily_quota_exceeded' })),
      // The real freshness run, told what the digest found out.
      freshness: (env, opts) => runFreshness({ store: fw.store, send: fw.mailer(), env, now: NOW, ...opts }),
      licenseRecheck: async () => null,
    })
    assert.equal(fw.sent.length, 0, 'freshness does not try once the digest was told the quota is used up')
    assert.equal(fw.listings.get(L2).status, 'active')
  } finally { restore() }
  assert.equal(out.status, 200)
  assert.equal(out.json.ok, true)
  assert.equal(out.json.email_quota, 'daily')
  assert.equal(out.json.held, 2)
  assert.deepEqual(out.json.freshness, { checked: 2, asked: 0, expired: 0, skipped: 0, failed: 0, held: 2, quota: 'daily' })
  const line = logged.find(l => l.startsWith('Daily job: the email provider says its daily quota is used up.'))
  assert.equal(line, 'Daily job: the email provider says its daily quota is used up. Held for the next run: {"digest":2,"freshness":2}')
  assert.ok(!logged.join(' ').includes('@'))
  // When the quota is first met by a "now Off-market" email, that listing is
  // already Off-market: the quota line says so, under its own name.
  const q2 = quiet()
  let met
  try {
    const fw = freshWorld([due(L2, 60), due(L1)], { [L2]: { listing_id: L2, asked_at: ago(5) } })
    met = await runDaily({
      env: { ...ENV, ALERT_EMAILS_ENABLED: 'false' }, store: { ping: async () => {} }, send: async () => ({ ok: true }),
      freshness: (env, opts) => runFreshness({ store: fw.store, send: fw.mailer(() => ({ ok: false, quota: 'daily', status: 429, name: 'daily_quota_exceeded' })), env, now: NOW, ...opts }),
      licenseRecheck: async () => null,
    })
  } finally { q2.restore() }
  assert.equal(met.json.email_quota, 'daily')
  assert.deepEqual(met.json.freshness, { checked: 2, asked: 0, expired: 1, skipped: 0, failed: 1, quota: 'daily', untold: 1, held: 1 })
  assert.ok(q2.logged.includes('Daily job: the email provider says its daily quota is used up. Held for the next run: {"digest":0,"freshness":1,"untold":1}'))
  // Its one email was refused and nothing else was tried: a failed stage.
  assert.deepEqual([met.status, met.json.stages.freshness, met.json.errors], [500, 'failed', { freshness: 'emails_failed' }])
  // An ordinary day says nothing about quota.
  const plain = job({ rows: [note('n1', U1, L1)] })
  const q = quiet()
  try { assert.equal('email_quota' in (await plain.run()).json, false) } finally { q.restore() }
})

test('the real store and mailer, against a fake database and a fake provider: the same reads as before, the small read first', async () => {
  const calls = []
  const realFetch = globalThis.fetch
  const rows = [note('n1', U1, L1)]
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  globalThis.fetch = async (u, init = {}) => {
    const url = decodeURIComponent(String(u)).replace('https://db.example.test', '')
    const method = init.method || 'GET'
    calls.push(method + ' ' + url)
    if (url.includes('api.resend.com')) {
      assert.match(init.headers['Idempotency-Key'], /^alert-digest\/[0-9a-f]{40}$/)
      assert.ok(init.signal instanceof AbortSignal)
      return json({ id: 'e1' })
    }
    if (url.startsWith('/rest/v1/rpc/job_run_record')) return json(true)
    if (url.startsWith('/rest/v1/notifications') && method === 'GET') return json(rows)
    if (url.startsWith('/rest/v1/notifications')) return new Response(null, { status: 204 })
    if (url.startsWith('/rest/v1/profiles')) return json([{ id: U1, name: 'Rae Renter', email: 'rae@example.com' }])
    return json([{ id: L1, address: '12 Example St', neighborhood: 'Astoria', city: 'Queens', status: 'active' }])
  }
  const { restore } = quiet()
  let out
  try {
    out = await runDaily({ env: { SUPABASE_URL: 'https://db.example.test', SUPABASE_SERVICE_ROLE_KEY: 'k', RESEND_API_KEY: 're_test', ALERT_EMAILS_ENABLED: 'true', PUBLIC_BASE_URL: 'https://hellocuna.com' } })
  } finally { restore(); globalThis.fetch = realFetch }
  assert.deepEqual(out.json, { ok: true, stages: { keepalive: 'ok', digest: 'ok', freshness: 'off', license_recheck: 'off' }, users: 1, sent: 1, suppressed: 0, failed: 0, savedSearchSuppressed: 0 })
  assert.deepEqual(calls, [
    'GET /rest/v1/listings?select=id&limit=1',
    'GET /rest/v1/notifications?select=id,user_id,listing_id,kind,message,line,detail_fields,created_at&emailed_at=is.null&order=created_at.asc&limit=500',
    `GET /rest/v1/profiles?select=id,name,email&id=in.(${U1})`,
    `GET /rest/v1/listings?select=id,address,neighborhood,city,status&id=in.(${L1})`,
    'POST https://api.resend.com/emails',
    'PATCH /rest/v1/notifications?id=in.(n1)',
    // Last of all, and after the answer is decided: the record of the run.
    'POST /rest/v1/rpc/job_run_record',
  ])
})

test('the route: the cron secret first, then the job, and a failed stage answers 500', async () => {
  const call = async (authorization, deps) => {
    const res = { code: 0, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
    await handler({ headers: authorization ? { authorization } : {} }, res, deps)
    return res
  }
  const { restore } = quiet()
  try {
    let ran = 0
    const deps = (env) => ({ env, store: { ping: async () => { ran += 1 }, unsent: async () => [] }, send: async () => ({ ok: true }), freshness: async () => null, licenseRecheck: async () => null })
    for (const auth of [undefined, 'Bearer wrong', 'Bearer ']) assert.equal((await call(auth, deps({ CRON_SECRET: 's3cret' }))).code, 401)
    // No secret configured: nobody gets in, not even with an empty header.
    assert.equal((await call('Bearer undefined', deps({}))).code, 401)
    assert.equal(ran, 0)
    const ok = await call('Bearer s3cret', deps({ CRON_SECRET: 's3cret' }))
    assert.equal(ok.code, 200)
    assert.equal(ran, 1)
    assert.deepEqual(ok.body.stages, { keepalive: 'ok', digest: 'off', freshness: 'off', license_recheck: 'off' })
    const bad = await call('Bearer s3cret', { ...deps({ CRON_SECRET: 's3cret' }), freshness: async () => ({ error: 'failed' }) })
    assert.equal(bad.code, 500)
    assert.equal(bad.body.ok, false)
  } finally { restore() }
})

test('the job\'s own clock ends before Vercel\'s, and the run time is one Hobby allows either way', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const max = vercel.functions['api/alerts-digest.js'].maxDuration
  // 60 seconds is valid on Hobby with or without Fluid compute. More (up to
  // 300) is only valid with Fluid compute on, and fails the deploy without it.
  assert.equal(max, 60)
  // The budget, the re-check's grace and one last email still in flight.
  assert.ok(JOB_BUDGET_MS + 4000 + 1000 < max * 1000, 'the job answers before the function is cut off')
  assert.ok(JOB_BUDGET_MS * 0.84 + CRON_SEND_TIMEOUT_MS <= JOB_BUDGET_MS, 'an email started at the last moment still ends inside the budget')
  assert.deepEqual(vercel.crons, [{ path: '/api/alerts-digest', schedule: '0 14 * * *' }])
})

// ---------------------------------------------------------------- the owner hears about a failure
// The same fakes as above: digestWorld's store and mailer, the job() helper.
const QUIET_DAY = { freshness: async () => ({ checked: 3, asked: 1, expired: 0, skipped: 0, failed: 0 }) }
const ownerMails = (w) => w.sent.filter(m => m.payload.subject.startsWith('Cuna daily job'))

test('a good day sends the owner nothing, and says nothing about an owner email', async () => {
  const { logged, restore } = quiet()
  try {
    const j = job({ rows: [note('n1', U1, L1)], ...QUIET_DAY })
    const out = await j.run()
    assert.equal(out.status, 200)
    assert.equal(j.w.sent.length, 1, 'the one alert email, and no other')
    assert.equal(ownerMails(j.w).length, 0)
    assert.equal('owner_alert' in out.json, false)
    // Emails that failed while others got through, the quota used up, a
    // re-check put off: counted, and still not a reason to write.
    const some = job({ rows: [note('n1', U1, L1), note('n2', U2, L1)], freshness: async () => ({ checked: 5, asked: 1, expired: 0, skipped: 0, failed: 2 }) })
    const send = some.w.mailer((n) => (n === 0 ? { ok: false, status: 422 } : { ok: true }))
    const outSome = await runDaily({ env: ENV, store: some.w.store, send, freshness: async () => ({ checked: 5, asked: 1, expired: 0, skipped: 0, failed: 2 }), licenseRecheck: async () => null })
    assert.deepEqual([outSome.status, outSome.json.failed, 'owner_alert' in outSome.json, ownerMails(some.w).length], [200, 1, false, 0])
  } finally { restore() }
  assert.ok(!logged.some(l => l.includes('owner email')))
})

test('a failed stage: ONE short plain-text email to the owner, with stage names, states and counts only', async () => {
  const { logged, restore } = quiet()
  let out, j
  try {
    j = job({
      rows: [note('n1', U1, L1)],
      freshness: async () => ({ error: 'not_configured' }),
      licenseRecheck: async () => ({ dry_run: true, checked: 2 }),
      env: { ...ENV, VERCEL_GIT_COMMIT_SHA: '18a8e32aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    })
    out = await j.run()
  } finally { restore() }
  assert.equal(out.status, 500)
  assert.equal(out.json.owner_alert, 'sent')
  const mails = ownerMails(j.w)
  assert.equal(mails.length, 1)
  const { payload, opts } = mails[0]
  // To the owner address the site already has, and to nobody else.
  assert.deepEqual(payload.to, ['hello@hellocuna.com'])
  assert.equal(payload.from, 'Cuna <hello@hellocuna.com>')
  assert.equal('html' in payload, false, 'plain text only')
  assert.equal(payload.subject, 'Cuna daily job: 1 of 4 steps failed on 2026-12-17'.replace('2026-12-17', new Date().toISOString().slice(0, 10)))
  assert.match(opts.idempotencyKey, /^owner-alert\/[0-9a-f]{40}$/)
  assert.equal(opts.label, 'Owner email')
  assert.ok(opts.timeoutMs > 0 && opts.timeoutMs <= OWNER_ALERT_TIMEOUT_MS)
  const text = payload.text
  for (const name of STAGES) assert.ok(text.includes(`[${name}]: `), name)
  assert.ok(text.includes('"Is this still available?" check [freshness]: failed (not_configured: a setting it needs is missing in Vercel)'))
  assert.ok(text.includes('Saved-home alert emails [digest]: ok'))
  assert.ok(text.includes('- Alert emails: 1 sent, 0 failed, 0 held, 0 sent but not marked'))
  assert.ok(text.includes('Deployed commit: 18a8e32'))
  assert.ok(text.split('\n').length <= 20, 'short')
  // Nothing about anybody: no address, no name, no listing, no price, no
  // text of an alert. (The renter, the listing and the alert line are all in
  // this run's data.)
  for (const never of ['@', 'Rae', 'rae', 'Example St', 'Astoria', '$', 'Price', L1, U1, 'n1', '—']) assert.ok(!text.includes(never) && !payload.subject.includes(never), never)
  assert.ok(logged.includes('Daily job: owner email sent'))
  assert.ok(!logged.join(' ').includes('@'))
})

test('the same failure reported twice in a day is one email: the same key and the same bytes', async () => {
  const { restore } = quiet()
  try {
    const first = job({ freshness: async () => ({ error: 'failed' }) })
    const second = job({ freshness: async () => ({ error: 'failed' }) })
    await first.run()
    await new Promise(r => setTimeout(r, 15)) // a later run: a different time of day, a different run time
    await second.run()
    const [a] = ownerMails(first.w), [b] = ownerMails(second.w)
    assert.equal(a.opts.idempotencyKey, b.opts.idempotencyKey)
    assert.deepEqual(a.payload, b.payload, 'byte for byte, so the provider takes the key as a repeat and sends nothing')
    // A different failure is a different email, and another day is another key.
    const other = job({ freshness: async () => ({ error: 'timeout' }) })
    await other.run()
    assert.notEqual(ownerMails(other.w)[0].opts.idempotencyKey, a.opts.idempotencyKey)
    const rep = jobReport({ stages: { keepalive: 'ok', digest: 'ok', freshness: 'failed', license_recheck: 'off' }, errors: { freshness: 'failed' } }, { startedAt: NOW, env: {} })
    assert.notEqual(ownerAlertKey('2026-12-18', rep), ownerAlertKey('2026-12-17', rep))
    assert.ok(!a.opts.idempotencyKey.includes('hello'))
  } finally { restore() }
  // The text has no clock in it: nothing that changes between two runs.
  const r = jobReport({ stages: { keepalive: 'failed', digest: 'ok', freshness: 'off', license_recheck: 'off' }, errors: { keepalive: 'timeout' } }, { startedAt: NOW, ms: 100, env: {} })
  const later = { ...r, started_at: new Date(NOW + 3 * 3600000).toISOString(), ms: 48000 }
  assert.deepEqual(renderOwnerAlert(r), renderOwnerAlert(later))
})

test('review: the same failed stage with different counts (or after a redeploy) is still one owner email', async () => {
  const { restore } = quiet()
  try {
    // The cron fires twice, or the job is run again by hand. The first run
    // sent the alert emails; the second finds them already marked and sends
    // none. Freshness fails both times. A redeploy happened in between.
    const world = digestWorld([note('n1', U1, L1), note('n2', U2, L1)])
    const keys = new Map() // what the provider does: one email per key, 409 for the key with another body
    let delivered = 0
    const provider = async (payload, opts) => {
      world.sent.push({ payload, opts })
      if (!payload.subject.startsWith('Cuna daily job')) return { ok: true }
      const body = JSON.stringify(payload)
      if (!keys.has(opts.idempotencyKey)) { keys.set(opts.idempotencyKey, body); delivered += 1; return { ok: true } }
      return keys.get(opts.idempotencyKey) === body ? { ok: true } : { ok: false, status: 409, name: 'invalid_idempotent_request', duplicate: true }
    }
    const failing = { freshness: async () => ({ error: 'failed' }), licenseRecheck: async () => null }
    const first = await runDaily({ env: { ...ENV, VERCEL_GIT_COMMIT_SHA: 'aaaaaaa1' }, store: world.store, send: provider, ...failing })
    const second = await runDaily({ env: { ...ENV, VERCEL_GIT_COMMIT_SHA: 'bbbbbbb2' }, store: world.store, send: provider, ...failing })
    assert.deepEqual([first.json.sent, second.json.sent], [2, 0], 'the two runs have different counts')
    const mails = ownerMails(world)
    assert.equal(mails.length, 2, 'the provider was asked twice')
    assert.notEqual(mails[0].payload.text, mails[1].payload.text)
    assert.equal(mails[0].opts.idempotencyKey, mails[1].opts.idempotencyKey, 'under one key')
    assert.equal(delivered, 1, 'so the owner gets one email')
    // The second run says the owner was told (already, today), not that telling failed.
    assert.deepEqual([first.json.owner_alert, second.json.owner_alert], ['sent', 'sent'])
    // The key is the day, the failed stages and their codes. Nothing else.
    const r = (over, counts = {}) => ({ ...jobReport({ stages: { keepalive: 'ok', digest: 'ok', freshness: 'failed', license_recheck: 'off', ...over.stages }, errors: { freshness: 'failed', ...over.errors }, ...counts }, { startedAt: NOW, env: {} }) })
    const k = ownerAlertKey('2026-12-17', r({}))
    assert.equal(ownerAlertKey('2026-12-17', r({}, { sent: 9, failed: 2 })), k)
    assert.equal(ownerAlertKey('2026-12-17', { ...r({}), commit: 'ccccccc3', ms: 5 }), k)
    assert.notEqual(ownerAlertKey('2026-12-17', r({ errors: { freshness: 'timeout' } })), k)
    assert.notEqual(ownerAlertKey('2026-12-17', r({ stages: { digest: 'failed' }, errors: { digest: 'failed' } })), k)
  } finally { restore() }
})

test('the owner email can fail, be held or have nowhere to go, and the job says which without changing its answer', async () => {
  const { logged, restore } = quiet()
  try {
    const failing = { freshness: async () => ({ error: 'failed' }), licenseRecheck: async () => null }
    const base = (over) => runDaily({ env: ENV, store: { ping: async () => {}, unsent: async () => [] }, send: async () => ({ ok: true }), ...failing, ...over })
    // Refused, no answer, a mailer that throws, one that never answers.
    for (const send of [async () => ({ ok: false, status: 401, name: 'invalid_api_key' }), async () => ({ ok: false, noAnswer: true, name: 'timeout' }), async () => { throw new Error('socket hang up') }]) {
      const out = await base({ send })
      assert.deepEqual([out.status, out.json.owner_alert, out.json.stages.freshness], [500, 'failed', 'failed'])
    }
    const t0 = Date.now()
    const hung = await base({ send: () => new Promise(() => {}), budgetMs: 100 - JOB_TAIL_MS + 1700 })
    assert.equal(hung.json.owner_alert, 'failed')
    assert.ok(Date.now() - t0 < 3000, 'given up on, not waited for')
    // No email key on this deployment.
    assert.equal((await base({ send: null })).json.owner_alert, 'not_configured')
    // The quota is used up: the provider is not asked again today.
    let asked = 0
    const quota = await base({ send: async () => { asked += 1; return { ok: false, quota: 'daily', status: 429, name: 'daily_quota_exceeded' } } })
    assert.deepEqual([quota.json.owner_alert, quota.json.email_quota, asked], ['held', 'daily', 1])
    const w = digestWorld([note('n1', U1, L1), note('n2', U2, L1)])
    const known = await runDaily({ env: ENV, store: w.store, send: w.mailer(() => ({ ok: false, quota: 'monthly', status: 429 })), ...failing })
    assert.deepEqual([known.json.owner_alert, w.sent.length], ['held', 1])
    // A preview: the test inbox, or nobody. Never the real address.
    const seen = []
    const preview = { ...ENV, VERCEL_ENV: 'preview' }
    assert.equal((await base({ env: preview, send: async (p) => { seen.push(p.to); return { ok: true } } })).json.owner_alert, 'no_recipient')
    assert.equal((await base({ env: { ...preview, INQUIRY_TEST_RECIPIENT: 'inbox@test.example' }, send: async (p) => { seen.push(p.to); return { ok: true } } })).json.owner_alert, 'sent')
    assert.deepEqual(seen, [['inbox@test.example']])
    assert.equal(ownerRecipient({ VERCEL_ENV: 'production', VERIFY_ADMIN_EMAIL: 'owner@cuna.example' }), 'owner@cuna.example')
    assert.equal(ownerRecipient({ VERCEL_ENV: 'production' }), 'hello@hellocuna.com')
    assert.equal(ownerRecipient({}), '')
  } finally { restore() }
  assert.ok(!logged.join(' ').includes('@'))
})

test('the report keeps states, short codes and whole numbers, and nothing else gets in', () => {
  const r = jobReport({
    ok: false,
    stages: { keepalive: 'ok', digest: 'failed', freshness: 'sent to rae@example.com', license_recheck: 'deferred' },
    errors: { digest: 'emails_failed', freshness: 'Could not reach rae@example.com at 12 Example St' },
    sent: 2, failed: '3', held: -4, unmarked: 'lots',
    freshness: { asked: 1.9, expired: 2, failed: 0, untold: 1, held: null, note: 'rae@example.com' },
    email_quota: 'weekly', error: 'Could not read notifications', skipped: 'text',
  }, { startedAt: NOW, ms: 1234.5, env: { VERCEL_GIT_COMMIT_SHA: 'not a sha; drop table' } })
  assert.deepEqual(r, {
    started_at: '2026-12-17T14:05:00.000Z', ms: 1234, ok: false,
    stages: { keepalive: 'ok', digest: 'failed', freshness: 'failed', license_recheck: 'deferred' },
    codes: { digest: 'emails_failed', freshness: 'error' },
    counts: { digest_sent: 2, digest_failed: 3, digest_held: 0, digest_unmarked: 0, freshness_asked: 1, freshness_expired: 2, freshness_failed: 0, freshness_untold: 1, freshness_held: 0 },
    email_quota: '', commit: '',
  })
  assert.ok(!JSON.stringify(r).includes('@'))
  assert.ok(!(renderOwnerAlert(r).text + renderOwnerAlert(r).subject).includes('@'))
  assert.equal(needsOwnerAlert(r), true)
  // Off and deferred are not failures. A stage that did not report is.
  const calm = jobReport({ stages: { keepalive: 'ok', digest: 'off', freshness: 'off', license_recheck: 'deferred' }, failed: 9, email_quota: 'daily' }, { startedAt: NOW })
  assert.deepEqual([calm.ok, needsOwnerAlert(calm), calm.email_quota], [true, false, 'daily'])
  assert.equal(jobReport({ stages: { keepalive: 'ok' } }, { startedAt: NOW }).ok, false)
  // Copy rules: plain English, no long dashes.
  const code = read('api/_job-report.js')
  assert.ok(!code.includes('—') && !code.includes('–'))
})

test('the run is recorded after the answer is decided; a missing table or a slow database changes nothing', async () => {
  const { logged, restore } = quiet()
  try {
    const recorded = []
    const w = digestWorld([note('n1', U1, L1)])
    const store = { ...w.store, async recordRun(run, ms) { w.events.push('record'); recorded.push({ run, ms }); return true } }
    const good = await runDaily({ env: ENV, store, send: w.mailer(), ...QUIET_DAY, licenseRecheck: async () => null })
    assert.deepEqual(Object.keys(good.json), ['ok', 'stages', 'users', 'sent', 'suppressed', 'failed', 'savedSearchSuppressed', 'freshness'], 'the answer is what it was')
    assert.equal(w.events.at(-1), 'record')
    assert.equal(recorded.length, 1)
    const run = recorded[0].run
    assert.deepEqual(run.stages, { keepalive: 'ok', digest: 'ok', freshness: 'ok', license_recheck: 'off' })
    assert.deepEqual([run.ok, run.counts.digest_sent, run.counts.freshness_asked, 'owner_alert' in run], [true, 1, 1, false])
    assert.ok(recorded[0].ms > 0 && recorded[0].ms <= RECORD_TIMEOUT_MS)
    assert.ok(!JSON.stringify(run).includes('@') && !JSON.stringify(run).includes('Example'))
    // A failed day: the record says whether the owner was told.
    const bad = await runDaily({ env: ENV, store, send: w.mailer(), freshness: async () => ({ error: 'failed' }), licenseRecheck: async () => null })
    assert.equal(bad.status, 500)
    assert.deepEqual([recorded[1].run.ok, recorded[1].run.owner_alert, recorded[1].run.codes.freshness], [false, 'sent', 'failed'])

    // 65-job-runs.sql is not applied: one calm line, the same answer, no error line.
    for (const over of [
      { async recordRun() { const e = new Error('PGRST202'); e.missing = true; throw e } },
      { async recordRun() { throw new Error('57014 canceling statement due to rae@example.com') } },
      { recordRun: () => new Promise(() => {}) },
      { async recordRun() { return false } },
    ]) {
      const t0 = Date.now()
      const out = await runDaily({ env: ENV, store: { ...w.store, ...over }, send: w.mailer(), ...QUIET_DAY, licenseRecheck: async () => null, budgetMs: 300 - JOB_TAIL_MS })
      assert.deepEqual([out.status, out.json.ok], [200, true])
      assert.ok(Date.now() - t0 < 2500)
    }
  } finally { restore() }
  assert.ok(logged.includes('Daily job: this run was not recorded (65-job-runs.sql is not applied yet).'))
  assert.ok(logged.some(l => l.startsWith('Daily job: record failed: 57014canceling')), 'a code, cut short')
  assert.ok(logged.includes('Daily job: record did not finish in time'))
  assert.ok(logged.includes('Daily job: this run was not recorded (the daily ceiling of job_runs was reached).'))
  assert.ok(!logged.join(' ').includes('@'))
  // The real store asks the database function and nothing else, with a time limit.
  const code = read('api/_daily-job.js')
  assert.match(code, /db\.rpc\('job_run_record', \{ p_run: run \}\)\.abortSignal\(AbortSignal\.timeout\(timeoutMs\)\)/)
  assert.ok(!code.includes("from('job_runs')"))
})

test('the owner email and the record end inside Vercel\'s limit, and the email goes through the shared sender', () => {
  const max = JSON.parse(read('vercel.json')).functions['api/alerts-digest.js'].maxDuration * 1000
  assert.ok(JOB_BUDGET_MS + JOB_TAIL_MS + 1000 <= max)
  assert.ok(OWNER_ALERT_TIMEOUT_MS + RECORD_TIMEOUT_MS <= JOB_TAIL_MS)
  // No fetch of its own anywhere in the new files: Resend through
  // resendEmail() (timedFetch), the health read through timedFetch.
  for (const f of ['api/_job-report.js', 'api/_daily-job.js', 'api/_health.js']) assert.ok(!/[^a-zA-Z]fetch\(/.test(read(f).replace(/timedFetch\(/g, '')), f)
  assert.match(read('api/_health.js'), /await timedFetch\(/)
})

// ---------------------------------------------------------------- the uptime check
test('the site check: 200 and ok when the database answers, 503 when it does not, and only ok and the commit', async () => {
  const { logged, restore } = quiet()
  try {
    const env = { VERCEL_GIT_COMMIT_SHA: '18A8E32aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', SUPABASE_SERVICE_ROLE_KEY: 'secret-key', CRON_SECRET: 's3cret', RESEND_API_KEY: 're_x' }
    let t = NOW, pings = 0
    const now = () => t
    forgetSiteHealth()
    const up = await siteHealth({ env, now, ping: async () => { pings += 1; return true } })
    assert.deepEqual(up, { status: 200, json: { ok: true, commit: '18a8e32aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, cached: false })
    // Kept for a minute: asking often is not load on the database.
    t += HEALTH_CACHE_MS - 1
    assert.equal((await siteHealth({ env, now, ping: async () => { pings += 1; return false } })).cached, true)
    assert.equal(pings, 1)
    // After the minute it looks again. Down in every way is the same 503.
    const late = Object.assign(new Error('The database did not answer in 4000 ms'), { code: 'timeout' })
    for (const ping of [async () => false, async () => { throw new Error('fetch failed: secret-key') }, async () => 'yes', null,
      async () => 'http_401', async () => 'http_540', async () => { throw late }, async () => 'http_200 secret-key']) {
      t += HEALTH_CACHE_MS
      const down = await siteHealth({ env, now, ping })
      assert.deepEqual(down, { status: 503, json: { ok: false, commit: '18a8e32aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, cached: false })
    }
    // A bad answer is kept for a few seconds only (not the minute), then it recovers.
    assert.ok(HEALTH_FAIL_CACHE_MS < HEALTH_CACHE_MS)
    t += HEALTH_FAIL_CACHE_MS - 1
    assert.deepEqual([(await siteHealth({ env, now, ping: async () => true })).status, (await siteHealth({ env, now, ping: async () => true })).cached], [503, true])
    t += 1
    assert.equal((await siteHealth({ env, now, ping: async () => true })).status, 200)
    // No commit known (a local run), or something that is not one: null.
    forgetSiteHealth()
    assert.deepEqual((await siteHealth({ env: { VERCEL_GIT_COMMIT_SHA: '<script>' }, now, ping: async () => true })).json, { ok: true, commit: null })
  } finally { restore(); forgetSiteHealth() }
  // review: the log says WHY, as one short word, so a wrong key or a lost
  // grant does not read as "the database is paused". Never more than the word.
  const why = logged.filter(l => l.startsWith('Site health: not ok ('))
  assert.deepEqual(why, ['not_ok', 'unreachable', 'not_ok', 'not_configured', 'http_401', 'http_540', 'timeout', 'not_ok'].map(w => `Site health: not ok (${w})`))
  assert.ok(!logged.join(' ').includes('secret-key'))
})

test('the site check reads one row through timedFetch, and the route sets what a monitor needs', async () => {
  const calls = []
  const ok = async (url, init) => { calls.push([String(url), init]); return new Response('[]', { status: 200 }) }
  const env = { VITE_SUPABASE_URL: 'https://db.example.test/', VITE_SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }
  assert.equal(await makeSitePing(env, { fetchImpl: ok })(), true)
  assert.equal(calls[0][0], 'https://db.example.test/rest/v1/listings?select=id&limit=1')
  assert.equal(calls[0][1].headers.apikey, 'anon', 'the public key when there is one')
  assert.ok(calls[0][1].signal instanceof AbortSignal)
  // A paused project answers, but not with a 2xx. One that never answers is given up on.
  assert.equal(await makeSitePing(env, { fetchImpl: async () => new Response('{}', { status: 540 }) })(), 'http_540')
  assert.equal(await makeSitePing(env, { fetchImpl: async () => new Response('{"message":"Invalid API key"}', { status: 401 }) })(), 'http_401')
  // The public key under either of its names comes before the server's own key.
  const other = []
  await makeSitePing({ SUPABASE_URL: 'https://db.example.test', SUPABASE_ANON_KEY: 'anon2', SUPABASE_SERVICE_ROLE_KEY: 'service' }, { fetchImpl: async (u, init) => { other.push(init.headers.apikey); return new Response('[]', { status: 200 }) } })()
  assert.deepEqual(other, ['anon2'])
  await assert.rejects(makeSitePing(env, { fetchImpl: () => new Promise(() => {}), timeoutMs: 20 })(), /did not answer/)
  assert.equal(makeSitePing({}), null)

  const res = () => ({ code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } })
  const { restore } = quiet()
  try {
    forgetSiteHealth()
    const good = res()
    await siteHealthRoute({ method: 'GET' }, good, { env: {}, ping: async () => true })
    assert.deepEqual([good.code, good.body, good.headers['Cache-Control']], [200, { ok: true, commit: null }, 'public, max-age=0, s-maxage=60'])
    forgetSiteHealth()
    const bad = res()
    await siteHealthRoute({ method: 'GET' }, bad, { env: {}, ping: async () => false })
    assert.deepEqual([bad.code, bad.body, bad.headers['Cache-Control']], [503, { ok: false, commit: null }, 'no-store'])
  } finally { restore(); forgetSiteHealth() }
  // It sits on the existing AI route, ahead of the assistant's switch, and is no new route file.
  const ai = read('api/ai.js')
  const at = ai.indexOf("req.query?.feature === 'site'")
  assert.ok(at > 0 && at < ai.indexOf("if (feature === 'health')"))
  assert.ok(at < ai.indexOf('if (!aiEnabled(env) || !featureAllowed(feature, env))'))
  // The answer is built in one place and has two keys.
  const health = read('api/_health.js')
  assert.equal((health.match(/json: \{/g) || []).length, 2)
  assert.ok(!/env\.(?!SUPABASE_URL|VITE_SUPABASE_URL|VITE_SUPABASE_ANON_KEY|SUPABASE_ANON_KEY|SUPABASE_SERVICE_ROLE_KEY)[A-Z_]+/.test(health), 'it reads the database settings and nothing else')
})

test('the digest: "stop saved-search matches" opens Saved on its Searches view', async () => {
  const { renderDigest } = await import('../api/_alerts-email.js')
  const listing = { id: 'l1', address: '1 Main St', neighborhood: 'Astoria', city: 'Queens' }
  const only = renderDigest({ name: 'A', groups: [], matches: [{ listing, line: 'New' }], base: 'https://x.test' })
  assert.match(only.html, /href="https:\/\/x\.test\/history\?view=searches"[^>]*>Saved<\/a>, under Searches/)
  assert.match(only.text, /under Searches: https:\/\/x\.test\/history\?view=searches/)
  assert.match(only.text, /See everything you saved: https:\/\/x\.test\/history\n/)
})
