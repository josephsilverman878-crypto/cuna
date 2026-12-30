// The daily email budget (api/_email-budget.js, api/_email-flush.js,
// sql/74-email-budget-and-tracking.sql) and the tracking of lead emails.
// A stand-in database that follows the SQL (tests/email-budget-fakes.mjs), a
// stand-in email provider, a test clock. No network, no database, no email.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

import {
  CLICK_DESTINATIONS, CLOSE_TRIES, EMAIL_KINDS, LEAD_KINDS, budgetLimits, budgetOn, budgetedSend, drainOn, flushHeld, leadClickUrl, makeBudget,
  makeDrain, nyDay, readLeadClick,
} from '../api/_email-budget.js'
import { makeFlushHandlers, queueOutcome } from '../api/_email-flush.js'
import { resendEmail } from '../api/_outbound.js'
import { cancelPending, makeMailer as makeMessageMailer, queueNotification } from '../api/_messaging-store.js'
import { makeMailer as makeInquiryMailer } from '../api/send-inquiry.js'
import { makeMailer as makeVerifyMailer } from '../api/_verify-email.js'
import { makeMailer as makeFreshnessMailer } from '../api/_freshness.js'
import { sendInquiryEmails } from '../api/_inquiry.js'
import { makeDigestMailer, runDaily, runDigest } from '../api/_daily-job.js'
import { handleInbound } from '../api/inbound-email.js'
import { claimAction, leadClick } from '../api/messages.js'
import { makeClaimToken } from '../api/_claim.js'
import { leadExtras } from '../api/_outside-store.js'
import { safeEqual, sign } from '../api/_links.js'
import { EMAIL_ALERT_SHARE, emailBudgetView, leadEmailRows, loadEmailBudget } from '../src/lib/adminEmailBudget.js'
import { fakeEmailDb, fakeProvider } from './email-budget-fakes.mjs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const DAY = 86400000
// 10:00 in New York on 29 December 2026.
const START = Date.parse('2026-12-29T15:00:00Z')
const BASE = {
  VERCEL_ENV: 'production', RESEND_API_KEY: 're_test', PUBLIC_BASE_URL: 'https://hellocuna.com',
  SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
  LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret', MESSAGING_ENABLED: 'true',
}
const ON = { ...BASE, EMAIL_BUDGET_ENABLED: 'true' }
const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`
const RENTER = '11111111-1111-4111-8111-111111111111'
const POSTER = '33333333-3333-4333-8333-333333333333'
const LISTING = '44444444-4444-4444-8444-444444444444'
const INQUIRY = '55555555-5555-4555-8555-555555555555'
const CONV = '66666666-6666-4666-8666-666666666666'

// Every stand-in database a test made, so the last test can read every call
// the server ever tried to write down.
const ALL = []
function world(envOver = {}, dbOver = {}) {
  const w = { t: START }
  w.now = () => w.t
  w.env = { ...ON, ...envOver }
  w.db = fakeEmailDb({ now: w.now, ...dbOver })
  ALL.push(w.db)
  w.provider = fakeProvider()
  w.budget = makeBudget(w.env, { client: w.db, now: w.now })
  return w
}
const PAYLOAD = { from: 'Cuna <team@hellocuna.com>', to: ['rita@example.com'], subject: 'A subject for the test', html: '<p>Hello from the test</p>', text: 'Hello from the test' }
function quiet() {
  const real = { error: console.error, log: console.log }
  const logged = []
  console.error = (...a) => logged.push(a.join(' '))
  console.log = (...a) => logged.push(a.join(' '))
  return { logged, restore() { console.error = real.error; console.log = real.log } }
}
async function hushed(fn) { const q = quiet(); try { return await fn(q.logged) } finally { q.restore() } }

// ---------------------------------------------------------------- the switch
test('off by default: no flag, no budget; the limits are 100 a day, 90 for leads, replies and codes, 70 for the rest', () => {
  assert.equal(budgetOn({}), false)
  assert.equal(budgetOn({ EMAIL_BUDGET_ENABLED: 'TRUE' }), false)
  assert.equal(budgetOn({ EMAIL_BUDGET_ENABLED: 'true' }), true)
  const spy = { asked: 0, rpc() { this.asked++; return Promise.resolve({ data: null, error: null }) } }
  assert.equal(makeBudget({ ...BASE }, { client: spy }), null)
  // On, but no way to reach the database: also nothing.
  assert.equal(makeBudget({ EMAIL_BUDGET_ENABLED: 'true' }), null)
  assert.equal(spy.asked, 0)

  assert.deepEqual(budgetLimits({}), { daily: 100, lead: 90, other: 70 })
  assert.deepEqual(budgetLimits({ EMAIL_DAILY_LIMIT: '3000' }), { daily: 3000, lead: 2990, other: 2970 })
  assert.deepEqual(budgetLimits({ EMAIL_DAILY_LIMIT: '100', EMAIL_LEAD_LIMIT: '95', EMAIL_OTHER_LIMIT: '50' }), { daily: 100, lead: 95, other: 50 })
  // A setting that makes no sense is held inside the day's limit.
  assert.deepEqual(budgetLimits({ EMAIL_DAILY_LIMIT: '100', EMAIL_LEAD_LIMIT: '500', EMAIL_OTHER_LIMIT: '500' }), { daily: 100, lead: 100, other: 100 })
  assert.deepEqual(budgetLimits({ EMAIL_DAILY_LIMIT: 'lots', EMAIL_LEAD_LIMIT: '-4' }), { daily: 100, lead: 90, other: 70 })

  // Leads first; a code is never held; nothing is held that cannot be built again.
  assert.deepEqual(LEAD_KINDS, ['inquiry_lead', 'message_lead', 'outside_lead'])
  assert.deepEqual(EMAIL_KINDS.verify_code, { priority: 2, mode: 'refuse' })
  assert.equal(EMAIL_KINDS.note.mode, 'count')
  for (const [kind, k] of Object.entries(EMAIL_KINDS)) {
    assert.match(kind, /^[a-z_]{1,40}$/)
    assert.ok(k.priority >= 1 && k.priority <= 3 && ['hold', 'refuse', 'count'].includes(k.mode), kind)
  }
})

// ---------------------------------------------------------------- off, and not applied: exactly as today
// One email through each of the four mailers. -> what each answered, and
// what the provider was handed.
async function throughAllFour(env, budget) {
  const provider = fakeProvider()
  const given = budget === undefined ? {} : { budget }
  const answers = {}
  answers.outbound = await resendEmail(PAYLOAD, { apiKey: env.RESEND_API_KEY, fetchImpl: provider.fetch, idempotencyKey: 'k1', ...(budget === undefined ? {} : { budget: budget, email: { kind: 'digest', ref: uuid(1) } }) })
  answers.freshness = await makeFreshnessMailer(env, { fetchImpl: provider.fetch, ...given })({ to: PAYLOAD.to, subject: PAYLOAD.subject, html: PAYLOAD.html, text: PAYLOAD.text }, { idempotencyKey: 'k2', email: { kind: 'freshness', ref: uuid(2) } })
  answers.digest = await makeDigestMailer(env, { fetchImpl: provider.fetch, ...given })(PAYLOAD, { idempotencyKey: 'k3', email: { kind: 'digest', ref: uuid(3) } })
  answers.message = await makeMessageMailer(env, { fetchImpl: provider.fetch, ...(budget === undefined ? {} : { counter: budget }) }).send(PAYLOAD, { email: { kind: 'message_lead', ref: uuid(4) } })
  answers.inquiry = await makeInquiryMailer(env, { fetchImpl: provider.fetch, ...given }).send(PAYLOAD, { idempotencyKey: 'k5', email: { kind: 'inquiry_lead', ref: uuid(5) } })
  answers.verify = await makeVerifyMailer(env, provider.fetch, undefined, ...(budget === undefined ? [] : [budget]))({ to: 'agent@brokerage.example', subject: 'Your Cuna confirmation code', html: '<p>123456</p>', text: '123456', idempotencyKey: 'k6', email: { kind: 'verify_code' } })
  return { answers, sent: provider.sent }
}
const TODAY = {
  outbound: { ok: true, id: 're_1', status: 200, name: '', quota: null, duplicate: false, noAnswer: false },
  freshness: { ok: true, id: 're_2', status: 200, name: '', quota: null, duplicate: false, noAnswer: false },
  digest: { ok: true, id: 're_3', status: 200, name: '', quota: null, duplicate: false, noAnswer: false },
  message: { ok: true, id: 're_4' },
  inquiry: { ok: true, duplicate: false },
  verify: { ok: true },
}

test('EMAIL_BUDGET_ENABLED unset: all four mailers answer and send exactly as before, and the database is never asked', async () => {
  // The flag decides by itself: a mailer made the ordinary way has no budget.
  const off = await throughAllFour({ ...BASE })
  assert.deepEqual(off.answers, TODAY)
  assert.equal(off.sent.length, 6)
  // The provider gets the payload and nothing more: what the budget is told
  // about an email never travels with it.
  for (const body of off.sent.slice(0, 5)) {
    assert.deepEqual(Object.keys(body).sort(), ['from', 'html', 'subject', 'text', 'to'])
    assert.equal(body.subject, PAYLOAD.subject); assert.equal(body.html, PAYLOAD.html)
  }
  assert.deepEqual(off.sent[5], { from: 'Cuna <team@hellocuna.com>', to: ['agent@brokerage.example'], subject: 'Your Cuna confirmation code', html: '<p>123456</p>', text: '123456' })
  // Handed "no budget" outright: the same again.
  const none = await throughAllFour({ ...BASE }, null)
  assert.deepEqual(none.answers, TODAY)
  assert.deepEqual(none.sent, off.sent)
})

for (const code of ['PGRST202', '42883']) {
  test(`flag on but script 74 not applied (${code}): every send is exactly as before, nothing is held, and the database is asked once`, async () => {
    const off = await throughAllFour({ ...BASE })
    const w = world({}, { missing: code })
    const out = await hushed(() => throughAllFour(w.env, w.budget))
    assert.deepEqual(out.answers, TODAY)
    assert.deepEqual(out.sent, off.sent)
    assert.equal(w.db.rows.length, 0)
    // Told once that the function is not there, it is not asked again for a minute.
    assert.equal(w.db.calls.length, 1)
    assert.equal(w.db.calls[0].name, 'email_reserve')
    w.t += 61000
    await hushed(() => resendEmail(PAYLOAD, { apiKey: 'k', fetchImpl: w.provider.fetch, budget: w.budget, email: { kind: 'digest' } }))
    assert.equal(w.db.calls.length, 2)
    // The flush has nothing to ask either, and says nothing.
    assert.equal(await hushed(() => flushHeld({ budget: w.budget, handlers: {} })), null)
    // The webhook and the click are only not counted.
    assert.equal(await hushed(() => w.budget.event('re_1', 'delivered')), false)
    assert.equal(await hushed(() => w.budget.click(CONV)), false)
  })
}

test('the database does not answer: the email still goes out, uncounted. An email is never lost to the counter.', async () => {
  const off = await throughAllFour({ ...BASE })
  const w = world({}, { broken: true })
  const out = await hushed(() => throughAllFour(w.env, w.budget))
  assert.deepEqual(out.answers, TODAY)
  assert.deepEqual(out.sent, off.sent)
  // A refusal with any other code: the same.
  const odd = world()
  odd.db.rpc = async () => ({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout for rita@example.com' } })
  await hushed(async (logged) => {
    const r = await resendEmail(PAYLOAD, { apiKey: 'k', fetchImpl: odd.provider.fetch, budget: odd.budget, email: { kind: 'digest' } })
    assert.equal(r.ok, true)
    // The code only: the database's own words are never logged.
    assert.ok(logged.some(l => l.includes('57014')))
    assert.ok(!logged.join('\n').includes('@'))
  })
})

// ---------------------------------------------------------------- the limits
test('the default limits: the 71st ordinary email is held, leads go on to 90, the 91st lead is held, and a code is refused, never held', async () => {
  const w = world()
  const digest = (n) => resendEmail(PAYLOAD, { apiKey: 'k', fetchImpl: w.provider.fetch, budget: w.budget, email: { kind: 'digest', ref: uuid(n) } })
  const lead = (n) => makeMessageMailer(w.env, { fetchImpl: w.provider.fetch, counter: w.budget }).send(PAYLOAD, { email: { kind: 'message_lead', ref: uuid(1000 + n) } })
  for (let i = 1; i <= 70; i++) assert.equal((await digest(i)).ok, true, 'ordinary email ' + i)
  const held = await digest(71)
  assert.deepEqual([held.ok, held.held, held.name, held.sendOn], [false, true, 'held', '2026-12-30'])
  assert.equal(w.provider.sent.length, 70)
  for (let i = 71; i <= 90; i++) assert.deepEqual(await lead(i), { ok: true, id: 're_' + i }, 'lead ' + i)
  assert.deepEqual(await lead(91), { ok: false, id: null, held: true, sendOn: '2026-12-30' })
  assert.equal(w.provider.sent.length, 90)

  // A verification code: sent or not, never kept for tomorrow.
  const code = await hushed(() => makeVerifyMailer(w.env, w.provider.fetch, undefined, w.budget)({ to: 'agent@brokerage.example', subject: 's', html: 'h', text: 't', email: { kind: 'verify_code' } }))
  assert.deepEqual(code, { ok: false, skipped: 'budget' })
  assert.equal(w.db.rows.filter(r => r.kind === 'verify_code').length, 0)
  assert.equal(w.provider.sent.length, 90)
  // The few emails that cannot be built again are counted and still go.
  const note = await makeVerifyMailer(w.env, w.provider.fetch, undefined, w.budget)({ to: 'agent@brokerage.example', subject: 'You are verified on Cuna', html: 'h', text: 't' })
  assert.deepEqual(note, { ok: true })
  assert.equal(w.db.usedOn('2026-12-29'), 91)
  assert.deepEqual(w.db.rows.filter(r => r.status === 'held').map(r => [r.kind, r.priority, r.send_on]), [['digest', 3, '2026-12-30'], ['message_lead', 1, '2026-12-30']])
  // The last places of the day are never used by Cuna's own queue: they are
  // for the sign-in emails, which do not pass through this code.
  assert.ok(w.db.usedOn('2026-12-29') < 100)
})

test('a refused email gives its place back; no answer keeps it; the provider id is kept so the email can be tracked', async () => {
  const w = world({ EMAIL_DAILY_LIMIT: '2', EMAIL_LEAD_LIMIT: '2', EMAIL_OTHER_LIMIT: '2' })
  const send = (fetchImpl) => hushed(() => resendEmail(PAYLOAD, { apiKey: 'k', fetchImpl, budget: w.budget, email: { kind: 'digest', ref: uuid(1) }, timeoutMs: 30 }))
  w.provider.refuse = true
  assert.equal((await send(w.provider.fetch)).ok, false)
  assert.deepEqual(w.db.rows.map(r => r.status), ['failed'])
  assert.equal(w.db.usedOn('2026-12-29'), 0)
  // No answer in time: it may have gone out, so the place stays taken.
  const never = await send(() => new Promise(() => {}))
  assert.equal(never.noAnswer, true)
  assert.deepEqual(w.db.rows.map(r => r.status), ['failed', 'reserved'])
  w.provider.refuse = false
  const ok = await send(w.provider.fetch)
  assert.equal(ok.ok, true)
  assert.deepEqual(w.db.rows.map(r => [r.status, r.provider_id]), [['failed', null], ['reserved', null], ['sent', 're_1']])
  // Full now.
  assert.equal((await send(w.provider.fetch)).held, true)
})

// ---------------------------------------------------------------- held, then sent the next day
test('the order of the next day: leads first, then replies, then the rest, each oldest first', async () => {
  const w = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  const order = ['digest', 'inquiry_copy', 'message_reply', 'outside_lead', 'freshness', 'inquiry_lead', 'outside_reply', 'message_lead']
  for (const [i, kind] of order.entries()) assert.equal((await w.budget.reserve({ kind, ref: uuid(i + 1) })).decision, 'held', kind)
  // Not due on the day they were held.
  assert.deepEqual(await w.budget.held(), [])
  w.t += DAY
  const seen = []
  const handlers = Object.fromEntries(Object.keys(EMAIL_KINDS).map(k => [k, async (row) => { seen.push(row.kind); return 'sent' }]))
  const out = await flushHeld({ budget: w.budget, handlers, now: w.now })
  assert.deepEqual(seen, ['outside_lead', 'inquiry_lead', 'message_lead', 'message_reply', 'outside_reply', 'digest', 'inquiry_copy', 'freshness'])
  assert.deepEqual(out, { due: 8, sent: 8, held: 0, nothing: 0, failed: 0, deferred: 0 })
  assert.equal(w.db.count('held'), 0)
})

test('a held email is never dropped: held again it stays, failed it is tried again, out of time it waits', async () => {
  const w = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  for (let i = 1; i <= 4; i++) await w.budget.reserve({ kind: 'message_lead', ref: uuid(i) })
  w.t += DAY
  const answers = { [uuid(1)]: 'held', [uuid(2)]: 'failed', [uuid(3)]: 'nothing' }
  let clock = 0
  const out = await hushed(() => flushHeld({
    budget: w.budget, now: () => clock++, deadline: 3,
    handlers: { message_lead: async (row) => { if (row.ref === uuid(2)) throw new Error('db down'); return answers[row.ref] } },
  }))
  assert.deepEqual(out, { due: 4, sent: 0, held: 1, nothing: 1, failed: 1, deferred: 1 })
  // Still held: the one the day had no room for, the one that failed, the one there was no time for.
  assert.deepEqual(w.db.rows.map(r => [r.ref_id === uuid(3) ? 'nothing left' : 'waiting', r.status, r.attempts]), [
    ['waiting', 'held', 0], ['waiting', 'held', 1], ['nothing left', 'cancelled', 0], ['waiting', 'held', 0],
  ])
  // A kind nobody can build is not thrown away either.
  await w.budget.reserve({ kind: 'freshness', ref: uuid(9) })
  w.t += DAY
  await hushed(() => flushHeld({ budget: w.budget, handlers: {}, now: w.now }))
  assert.equal(w.db.rows.filter(r => r.status === 'held').length, 4)
  // Tried on five days and failed on each: marked failed, where /admin counts it. Never deleted.
  for (let i = 0; i < 4; i++) { w.t += DAY; await hushed(() => flushHeld({ budget: w.budget, handlers: {}, now: w.now })) }
  assert.equal(w.db.count('held'), 0)
  assert.equal(w.db.rows.length, 5)
  assert.equal(w.db.count('failed'), 4)
})

// A tour request, its rows and its people, as the service role reads them.
function inquiryStore() {
  return {
    async inquiry(id) {
      return id !== INQUIRY ? null : {
        id: INQUIRY, listing_id: LISTING, renter_id: RENTER, poster_id: POSTER, created_at: new Date(START - 5000).toISOString(),
        kind: 'tour', tour_type: 'video', preferred_times: ['Sat, Jan 2, 2:00 PM'], message: 'Is the roof open?', status: 'new',
        shared_phone: null, shared_move_in_date: null, shared_has_pets: null, shared_pet_details: null, shared_credit_score_range: null,
      }
    },
    async listing() { return { id: LISTING, address: '12 Elm St #3', bedrooms: 2, price: 3200, listing_type: 'rental', status: 'active', poster_id: POSTER } },
    async profile(id) { return id === RENTER ? { id, name: 'Rita Renter', email: 'old@example.com' } : { id, name: 'Paula Poster', email: 'paula@brokerage.example' } },
    async signIn(id) { return id === RENTER ? { email: 'rita@example.com', emailConfirmed: true } : { email: 'paula@brokerage.example', emailConfirmed: true } },
  }
}

test('the 101st email of a day is held and goes out with the next day\'s job, the lead before the others; nothing is lost', async () => {
  // Every place of the day open to every kind, so the 101st is the first held.
  const w = world({ EMAIL_DAILY_LIMIT: '100', EMAIL_LEAD_LIMIT: '100', EMAIL_OTHER_LIMIT: '100' })
  const digest = (n) => resendEmail({ ...PAYLOAD, subject: 'Digest ' + n }, { apiKey: 'k', fetchImpl: w.provider.fetch, budget: w.budget, email: { kind: 'digest', ref: uuid(n) } })
  for (let i = 1; i <= 100; i++) assert.equal((await digest(i)).ok, true, 'email ' + i)
  assert.equal(w.provider.sent.length, 100)

  // The 101st: an ordinary email. Held.
  assert.equal((await digest(101)).held, true)
  // The 102nd: a tour request. Held too, and the renter is told the truth:
  // saved, the agent sees it on Cuna, no email yet (and no "copy sent").
  const store = inquiryStore()
  const mail = makeInquiryMailer(w.env, { fetchImpl: w.provider.fetch, budget: w.budget })
  const sent = new Map()
  const tour = await sendInquiryEmails({ caller: { id: RENTER, email: 'rita@example.com', emailConfirmed: true }, body: { inquiryId: INQUIRY } }, { store, mail, sent, now: w.now, env: w.env })
  assert.deepEqual(tour, { status: 200, json: { ok: true, held: true, renterCopy: false } })
  // Asked again the same minute: nothing more is queued.
  const again = await sendInquiryEmails({ caller: { id: RENTER, email: 'rita@example.com', emailConfirmed: true }, body: { inquiryId: INQUIRY } }, { store, mail, sent, now: w.now, env: w.env })
  assert.deepEqual(again.json, { ok: true, already: true })
  // The 103rd: a code. Not held.
  const code = await hushed(() => makeVerifyMailer(w.env, w.provider.fetch, undefined, w.budget)({ to: 'agent@brokerage.example', subject: 's', html: 'h', text: 't', email: { kind: 'verify_code' } }))
  assert.deepEqual(code, { ok: false, skipped: 'budget' })

  assert.equal(w.provider.sent.length, 100, 'nothing past the hundredth reached the provider')
  assert.deepEqual(w.db.rows.filter(r => r.status === 'held').map(r => [r.kind, r.ref_id, r.send_on]), [['digest', uuid(101), '2026-12-30'], ['inquiry_lead', INQUIRY, '2026-12-30']])

  // The next morning: the daily job, with its real handlers.
  w.t += DAY
  const run = await hushed(() => runDaily({
    env: w.env, now: w.now, emailBudget: w.budget,
    flushHandlers: makeFlushHandlers(w.env, { inquiryStore: store, inquiryMail: mail, now: w.now }),
    store: { async ping() { return true } }, send: null, freshness: async () => null, licenseRecheck: async () => null,
  }))
  assert.equal(run.status, 200)
  // due 2: the lead went out (sent), the digest is sent again by the digest stage itself (nothing to do here).
  assert.deepEqual(run.json.email_flush, { due: 2, sent: 1, held: 0, nothing: 1, failed: 0, deferred: 0 })
  assert.equal(w.provider.sent.length, 102)
  const [agent, copy] = w.provider.sent.slice(100)
  assert.deepEqual(agent.to, ['paula@brokerage.example'])
  assert.equal(agent.reply_to, 'rita@example.com')
  assert.match(agent.html, /Is the roof open\?/)
  assert.deepEqual(copy.to, ['rita@example.com'])
  assert.equal(w.db.count('held'), 0)
  // The lead that went out is its own row, with the provider's id, so it can
  // be counted as delivered and opened (item 20: inquiry emails keep their id).
  const day2 = w.db.rows.filter(r => r.send_on === '2026-12-30' && r.status === 'sent')
  assert.deepEqual(day2.map(r => [r.kind, r.ref_id, r.provider_id]), [['inquiry_lead', INQUIRY, 're_101'], ['inquiry_copy', INQUIRY, 're_102']])
})

test('a tour request on an ordinary day: both emails go, and the agent\'s keeps the provider id', async () => {
  const w = world()
  const mail = makeInquiryMailer(w.env, { fetchImpl: w.provider.fetch, budget: w.budget })
  const out = await sendInquiryEmails({ caller: { id: RENTER, email: 'rita@example.com', emailConfirmed: true }, body: { inquiryId: INQUIRY } }, { store: inquiryStore(), mail, sent: new Map(), now: w.now, env: w.env })
  assert.deepEqual(out, { status: 200, json: { ok: true, renterCopy: true } })
  assert.deepEqual(w.db.rows.map(r => [r.kind, r.priority, r.status, r.provider_id, r.ref_id]), [
    ['inquiry_lead', 1, 'sent', 're_1', INQUIRY], ['inquiry_copy', 3, 'sent', 're_2', INQUIRY],
  ])
  // Only the copy is held: the request still counts as sent, and the copy follows tomorrow.
  const tight = world({ EMAIL_DAILY_LIMIT: '2', EMAIL_LEAD_LIMIT: '2', EMAIL_OTHER_LIMIT: '0' })
  const store = inquiryStore()
  const tightMail = makeInquiryMailer(tight.env, { fetchImpl: tight.provider.fetch, budget: tight.budget })
  const held = await sendInquiryEmails({ caller: { id: RENTER, email: 'rita@example.com', emailConfirmed: true }, body: { inquiryId: INQUIRY } }, { store, mail: tightMail, sent: new Map(), now: tight.now, env: tight.env })
  assert.deepEqual(held, { status: 200, json: { ok: true, renterCopy: false, copyHeld: true } })
  assert.equal(tight.provider.sent.length, 1)
  tight.t += DAY
  tight.env.EMAIL_OTHER_LIMIT = '2'
  const roomy = makeBudget({ ...tight.env }, { client: tight.db, now: tight.now })
  const out2 = await flushHeld({ budget: roomy, now: tight.now, handlers: makeFlushHandlers(tight.env, { inquiryStore: store, inquiryMail: makeInquiryMailer(tight.env, { fetchImpl: tight.provider.fetch, budget: roomy }) }) })
  assert.equal(out2.sent, 1)
  // The copy alone: the agent is not emailed a second time.
  assert.equal(tight.provider.sent.length, 2)
  assert.deepEqual(tight.provider.sent[1].to, ['rita@example.com'])
})

// ---------------------------------------------------------------- messages
function chat(w) {
  const c = { batches: [], messages: [], seq: 0 }
  const iso = () => new Date(w.now()).toISOString()
  c.say = (senderId, body) => { c.messages.push({ id: 'm' + (++c.seq), conversation_id: CONV, sender_id: senderId, body, created_at: iso() }) }
  const mine = (rid, status) => c.batches.filter(b => b.recipient_id === rid && b.status === status)
  c.store = {
    async conversation(id) { return id === CONV ? { id: CONV, listing_id: LISTING, renter_id: RENTER, poster_id: POSTER, renter_blocked_at: null, poster_blocked_at: null } : null },
    async listing() { return { id: LISTING, address: '12 Elm St #3', bedrooms: 2, price: 3200, listing_type: 'rental', status: 'active' } },
    async profile(id) { return id === RENTER ? { id, name: 'Rita Renter', email: 'rita@example.com' } : { id, name: 'Paula Poster', email: 'paula@brokerage.example' } },
    async optedOut() { return false },
    async lastReadAt() { return null },
    async messagesAfter(cid, senderId, after) { return c.messages.filter(m => m.sender_id === senderId && (!after || Date.parse(m.created_at) > Date.parse(after))) },
    async pendingBatch(cid, rid) { return mine(rid, 'pending')[0] || null },
    async pendingBatchesFor(rid) { return mine(rid, 'pending') },
    async sentBatches(cid, rid) { return mine(rid, 'sent') },
    async insertBatch(row) { const b = { id: uuid(700 + (++c.seq)), provider_email_id: null, status: 'pending', created_at: iso(), ...row }; c.batches.push(b); return b },
    async closeBatch(id, status, reason) { const b = c.batches.find(x => x.id === id && x.status === 'pending'); if (!b) return null; b.status = status; b.reason = reason; return { id } },
    async setBatch(id, fields) { const b = c.batches.find(x => x.id === id); Object.assign(b, fields); return { id } },
    async batchesSince() { return 0 },
  }
  c.mail = makeMessageMailer(w.env, { fetchImpl: w.provider.fetch, counter: w.budget })
  return c
}

test('a message to a poster on a full day: held, nothing undone, and tomorrow one email carries everything still unread', async () => {
  const w = world({ EMAIL_DAILY_LIMIT: '2', EMAIL_LEAD_LIMIT: '2', EMAIL_OTHER_LIMIT: '2' })
  const c = chat(w)
  await w.budget.reserve({ kind: 'note' }); await w.budget.reserve({ kind: 'note' })
  c.say(RENTER, 'Is it still available?')
  const first = await queueNotification({ conversationId: CONV, recipientId: POSTER }, { store: c.store, mail: c.mail, env: w.env, now: w.now })
  assert.deepEqual(first, { queued: false, reason: 'held_for_tomorrow', heldForTomorrow: true, toSide: 'poster', count: 1, sendOn: '2026-12-30' })
  assert.equal(w.provider.sent.length, 0)
  // The row reserved for the email is closed, so the message still counts as not emailed.
  assert.deepEqual(c.batches.map(b => [b.status, b.reason]), [['cancelled', 'held']])
  w.t += 60000
  c.say(RENTER, 'I could come on Saturday.')
  await queueNotification({ conversationId: CONV, recipientId: POSTER }, { store: c.store, mail: c.mail, env: w.env, now: w.now })
  // One held row for the conversation, however many messages.
  assert.deepEqual(w.db.rows.filter(r => r.status === 'held').map(r => [r.kind, r.ref_id]), [['message_lead', CONV]])

  w.t += DAY
  const out = await flushHeld({ budget: w.budget, now: w.now, handlers: makeFlushHandlers(w.env, { store: c.store, mail: c.mail, now: w.now }) })
  assert.deepEqual(out, { due: 1, sent: 1, held: 0, nothing: 0, failed: 0, deferred: 0 })
  assert.equal(w.provider.sent.length, 1)
  const email = w.provider.sent[0]
  assert.deepEqual(email.to, ['paula@brokerage.example'])
  assert.match(email.html, /Is it still available\?/)
  assert.match(email.html, /I could come on Saturday\./)
  assert.equal(email.scheduled_at, undefined, 'a day late already: it goes at once')
  assert.equal(c.batches.at(-1).status, 'sent')
  assert.equal(w.db.count('held'), 0)

  // Read on Cuna before the next morning: then there is nothing left to email.
  assert.equal(queueOutcome({ queued: false, reason: 'nothing_unsent' }), 'nothing')
  assert.equal(queueOutcome({ queued: false, reason: 'closed' }), 'nothing')
  // The feature switched off meanwhile: kept, not thrown away.
  assert.equal(queueOutcome({ queued: false, reason: 'off' }), 'held')
  assert.equal(queueOutcome({ queued: false, reason: 'send_failed' }), 'failed')
  const offEnv = { ...w.env, MESSAGING_ENABLED: 'false' }
  assert.equal(await makeFlushHandlers(offEnv, { store: c.store, mail: c.mail }).message_lead({ kind: 'message_lead', ref: CONV }), 'held')
})

test('a scheduled email counts on the New York day it goes out, and gives its place back when it is withdrawn', async () => {
  const w = world({ EMAIL_DAILY_LIMIT: '2', EMAIL_LEAD_LIMIT: '2', EMAIL_OTHER_LIMIT: '2' })
  // 23:58 in New York on 29 December. Today is already full.
  w.t = Date.parse('2026-12-30T04:58:30Z')
  await w.budget.reserve({ kind: 'note' }); await w.budget.reserve({ kind: 'note' })
  const c = chat(w)
  c.say(RENTER, 'Is it still available?')
  // Two quiet minutes: it goes out at 00:00:30 on the 30th, which has room.
  const out = await queueNotification({ conversationId: CONV, recipientId: POSTER }, { store: c.store, mail: c.mail, env: w.env, now: w.now })
  assert.equal(out.queued, true); assert.equal(out.immediate, false)
  assert.equal(w.provider.sent[0].scheduled_at, '2026-12-30T05:00:30.000Z')
  const row = w.db.rows.at(-1)
  assert.deepEqual([row.kind, row.status, row.send_on, row.provider_id], ['message_lead', 'sent', '2026-12-30', 're_1'])
  assert.equal(w.db.calls.at(-2).args.p_send_on, '2026-12-30')
  assert.equal(w.db.usedOn('2026-12-29'), 2); assert.equal(w.db.usedOn('2026-12-30'), 1)
  // The poster reads the conversation first: the email is withdrawn and its place is free.
  const cancelled = await cancelPending({ userId: POSTER, conversationId: CONV, reason: 'read' }, { store: c.store, mail: c.mail, now: w.now })
  assert.deepEqual(cancelled, { cancelled: 1 })
  assert.equal(row.status, 'cancelled')
  assert.equal(w.db.usedOn('2026-12-30'), 0)
  // An email that goes at once carries no day: the database uses its own "today".
  const direct = world()
  await direct.budget.reserve({ kind: 'message_lead', ref: CONV })
  assert.equal(direct.db.calls[0].args.p_send_on, null)
})

test('flag on and script 74 missing: a message email is queued exactly as with the flag off', async () => {
  const run = async (w) => {
    const c = chat(w)
    c.say(RENTER, 'Is it still available?')
    const out = await hushed(() => queueNotification({ conversationId: CONV, recipientId: POSTER }, { store: c.store, mail: c.mail, env: w.env, now: w.now }))
    return { out, sent: w.provider.sent, batches: c.batches.map(b => [b.status, b.provider_email_id]) }
  }
  const off = { t: START, env: { ...BASE }, provider: fakeProvider(), budget: null }
  off.now = () => off.t
  const a = await run(off)
  const b = await run(world({}, { missing: 'PGRST202' }))
  assert.deepEqual(b, a)
  assert.equal(a.out.queued, true)
})

// ---------------------------------------------------------------- the digest
test('the digest on a full day: what is held is counted, its rows stay unsent, and the next person is still asked', async () => {
  const w = world({ EMAIL_DAILY_LIMIT: '10', EMAIL_LEAD_LIMIT: '10', EMAIL_OTHER_LIMIT: '1' })
  const U = [uuid(81), uuid(82), uuid(83)]
  const rows = U.map((u, i) => ({ id: 'n' + (i + 1), user_id: u, listing_id: LISTING, kind: 'price_drop', message: '12 Example St', line: 'Price dropped', detail_fields: null, created_at: new Date(START - 3600000).toISOString(), emailed_at: null }))
  const marked = []
  const store = {
    async unsent() { return rows.filter(r => !r.emailed_at) },
    async markEmailed(ids, at) { marked.push(...ids); for (const r of rows) if (ids.includes(r.id)) r.emailed_at = at },
    async profiles(ids) { return ids.map((id, i) => ({ id, name: 'Person ' + i, email: `person${i}@example.com` })) },
    async listings(ids) { return ids.map(id => ({ id, address: '12 Example St', neighborhood: 'Astoria', city: 'Queens', status: 'active' })) },
  }
  const send = makeDigestMailer(w.env, { fetchImpl: w.provider.fetch, budget: w.budget })
  const out = await hushed(() => runDigest({ store, send, env: { ...w.env, ALERT_EMAILS_ENABLED: 'true' }, now: w.now }))
  assert.equal(out.sent, 1); assert.equal(out.held, 2); assert.equal(out.failed, 0)
  assert.deepEqual(marked, ['n1'])
  assert.equal(w.provider.sent.length, 1)
  assert.deepEqual(w.db.rows.filter(r => r.status === 'held').map(r => [r.kind, r.ref_id]), [['digest', U[1]], ['digest', U[2]]])
  // Tomorrow the flush only closes the two rows; the digest stage sends the emails itself.
  w.t += DAY
  assert.deepEqual(await flushHeld({ budget: w.budget, handlers: makeFlushHandlers(w.env, {}), now: w.now }), { due: 2, sent: 0, held: 0, nothing: 2, failed: 0, deferred: 0 })
  const next = await hushed(() => runDigest({ store, send, env: { ...w.env, ALERT_EMAILS_ENABLED: 'true' }, now: w.now }))
  assert.equal(next.sent, 1); assert.equal(next.held, 1)
})

test('the daily job: with the flag off, or script 74 missing, the answer is exactly what it was', async () => {
  const deps = { store: { async ping() { return true } }, send: null, freshness: async () => null, licenseRecheck: async () => null, now: () => START }
  const off = await hushed(() => runDaily({ env: { ...BASE }, ...deps }))
  assert.equal('email_flush' in off.json, false)
  const w = world({}, { missing: '42883' })
  const missing = await hushed(() => runDaily({ env: w.env, emailBudget: w.budget, flushHandlers: {}, ...deps }))
  assert.deepEqual(missing, off)
  // On and applied, with nothing held: one small line of zeros, and the same stages.
  const on = world()
  const clean = await hushed(() => runDaily({ env: on.env, emailBudget: on.budget, flushHandlers: {}, ...deps }))
  assert.deepEqual(clean.json.email_flush, { due: 0, sent: 0, held: 0, nothing: 0, failed: 0, deferred: 0 })
  assert.deepEqual(clean.json.stages, off.json.stages)
  assert.equal(clean.status, off.status)
  // A flush that breaks does not fail the job: what it did not send is still held.
  const broken = world()
  broken.budget.held = async () => { throw new Error('boom') }
  const bad = await hushed(() => runDaily({ env: broken.env, emailBudget: broken.budget, flushHandlers: {}, ...deps }))
  assert.deepEqual(bad.json.email_flush, { error: 'error' })
  assert.deepEqual(bad.json.stages, off.json.stages)
  assert.equal(bad.status, off.status)
  // The flush runs before the digest, in the code as well.
  const job = read('api/_daily-job.js')
  const body = job.slice(job.indexOf('export async function runDaily('))
  assert.ok(body.indexOf('flushHeld({') > 0 && body.indexOf('flushHeld({') < body.indexOf('runDigest({ store, send'))
  assert.ok(body.indexOf('flushHeld({') > body.indexOf('store.ping()'))
})

// ---------------------------------------------------------------- switching the budget off again
// Review finding: with the flag off nothing sent what was still held, while
// the undo steps in OPERATIONS.md and the rollback script said the daily job
// would. A held tour request has no other way out.
test('the budget switched off: the daily job still sends what was held, through mailers that count nothing, and then has nothing to do', async () => {
  // Never set: nothing was ever held, nothing exists, the database is asked nothing.
  const spy = { asked: 0, rpc() { this.asked++; return Promise.resolve({ data: [], error: null }) } }
  for (const env of [{ ...BASE }, { ...BASE, EMAIL_BUDGET_ENABLED: '' }, { ...BASE, EMAIL_BUDGET_ENABLED: '  ' }]) {
    assert.equal(drainOn(env), false); assert.equal(makeDrain(env, { client: spy }), null)
  }
  assert.equal(makeDrain({ ...ON }, { client: spy }), null, 'on: the budget itself does the flush')
  assert.equal(spy.asked, 0)

  // A full day with the budget on: a tour request and a message are held.
  const w = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  await w.budget.reserve({ kind: 'inquiry_lead', ref: INQUIRY })
  await w.budget.reserve({ kind: 'message_lead', ref: CONV })
  assert.equal(w.db.count('held'), 2)
  // The owner switches it off (the setting says "false"), and the next day's job runs.
  const offEnv = { ...w.env, EMAIL_BUDGET_ENABLED: 'false' }
  assert.equal(makeBudget(offEnv, { client: w.db }), null)
  const drain = makeDrain(offEnv, { client: w.db, now: w.now })
  assert.deepEqual(Object.keys(drain).sort(), ['attempt', 'drain', 'held', 'settle', 'wentOut'], 'it can read, close and count a try, and nothing else')
  w.t += DAY
  const sentBy = []
  const deps = { store: { async ping() { return true } }, send: null, freshness: async () => null, licenseRecheck: async () => null, now: w.now }
  const handlers = { inquiry_lead: async (row) => { sentBy.push(row.ref); return 'sent' }, message_lead: async (row) => { sentBy.push(row.ref); return 'sent' } }
  const before = w.db.calls.length
  const job = await hushed(() => runDaily({ env: offEnv, drainBudget: drain, flushHandlers: handlers, ...deps }))
  assert.deepEqual(job.json.email_flush, { due: 2, sent: 2, held: 0, nothing: 0, failed: 0, deferred: 0 })
  assert.deepEqual(sentBy, [INQUIRY, CONV])
  assert.equal(w.db.count('held'), 0, 'nothing is left held, so the rollback script no longer refuses')
  // Nothing was reserved or counted on the way: only reads and the closing of the two rows.
  assert.deepEqual([...new Set(w.db.calls.slice(before).map(c => c.name))].sort(), ['email_held', 'email_settle'])
  // The day after: nothing held, and the answer is what it is with no budget at all.
  w.t += DAY
  const quietJob = await hushed(() => runDaily({ env: offEnv, drainBudget: drain, flushHandlers: handlers, ...deps }))
  assert.equal('email_flush' in quietJob.json, false)
  // Script 74 not applied (or rolled back): silent, and nothing changes.
  const gone = fakeEmailDb({ now: w.now, missing: 'PGRST202' })
  const none = await hushed(async (logged) => {
    const out = await runDaily({ env: offEnv, drainBudget: makeDrain(offEnv, { client: gone, now: w.now }), flushHandlers: handlers, ...deps })
    assert.deepEqual(logged.filter(l => /Email budget|Email flush/.test(l)), [])
    return out
  })
  assert.equal('email_flush' in none.json, false)
  // The real handlers, with the flag off, send without asking the budget: their mailers have none.
  const real = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  await real.budget.reserve({ kind: 'inquiry_lead', ref: INQUIRY })
  real.t += DAY
  const off2 = { ...real.env, EMAIL_BUDGET_ENABLED: 'off' }
  const provider = fakeProvider()
  const mailer = makeInquiryMailer(off2, { fetchImpl: provider.fetch })
  const out = await hushed(() => flushHeld({
    budget: makeDrain(off2, { client: real.db, now: real.now }), now: real.now,
    handlers: makeFlushHandlers(off2, { inquiryStore: inquiryStore(), inquiryMail: mailer }),
  }))
  assert.equal(out.sent, 1)
  assert.ok(provider.sent.length >= 1)
  assert.equal(real.db.calls.filter(c => c.name === 'email_reserve').length, 1, 'only the reserve of the day before')
  // The documents say what the code does.
  const undo = read('sql/74-email-budget-and-tracking-rollback.sql')
  assert.match(undo, /EMAIL_BUDGET_ENABLED to false/)
  assert.doesNotMatch(undo, /anything but true/)
  assert.match(read('docs/OPERATIONS.md'), /set `EMAIL_BUDGET_ENABLED` to `false` \(do not delete it\)/)
})

// Review finding: a held tour request could be emailed twice when the row
// could not be closed after the send.
test('a held email that went out is closed for certain: the close is retried, and a tour request is never built twice from one row', async () => {
  assert.equal(CLOSE_TRIES, 3)
  const w = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  await w.budget.reserve({ kind: 'inquiry_lead', ref: INQUIRY })
  const held = w.db.rows[0]
  const roomy = makeBudget({ ...ON }, { client: w.db, now: w.now })
  // Day 2: the email goes out (through the budget, as its own row), and the
  // database then does not answer the close. Twice. The third try works.
  w.t += DAY
  let sends = 0
  const handler = async (row) => { sends++; const r = await roomy.reserve({ kind: row.kind, ref: row.ref }); await roomy.settle(r.id, 'sent', 're_' + sends); return 'sent' }
  const flaky = (failures) => ({ ...roomy, settle: async (id, status, p) => (status === 'cancelled' && failures-- > 0 ? false : roomy.settle(id, status, p)) })
  const waits = []
  const ok = await hushed(() => flushHeld({ budget: flaky(2), now: w.now, handlers: { inquiry_lead: handler }, sleep: async (ms) => { waits.push(ms) } }))
  assert.deepEqual(ok, { due: 1, sent: 1, held: 0, nothing: 0, failed: 0, deferred: 0 })
  assert.equal(held.status, 'cancelled'); assert.equal(waits.length, 2); assert.equal(sends, 1)

  // The close never works on day 2: the row is still held on day 3.
  const x = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  await x.budget.reserve({ kind: 'inquiry_lead', ref: INQUIRY })
  const room = makeBudget({ ...ON }, { client: x.db, now: x.now })
  x.t += DAY
  let sent = 0
  const send = async (row) => { sent++; const r = await room.reserve({ kind: row.kind, ref: row.ref }); await room.settle(r.id, 'sent', 're_x' + sent); return 'sent' }
  const stuck = { ...room, settle: async (id, status, p) => (status === 'cancelled' ? false : room.settle(id, status, p)) }
  const day2 = await hushed(async (logged) => {
    const out = await flushHeld({ budget: stuck, now: x.now, handlers: { inquiry_lead: send }, sleep: async () => {} })
    assert.ok(logged.some(l => /could not be closed/.test(l)))
    return out
  })
  assert.deepEqual([day2.sent, day2.unclosed], [1, 1])
  assert.deepEqual([x.db.rows[0].status, x.db.rows[0].attempts], ['held', 1], 'still held, and the try is counted')
  // Day 3: the log says the email went out after it was held. It is NOT sent again; the row is closed.
  x.t += DAY
  const day3 = await hushed(() => flushHeld({ budget: room, now: x.now, handlers: { inquiry_lead: send }, sleep: async () => {} }))
  assert.deepEqual(day3, { due: 1, sent: 0, held: 0, nothing: 1, failed: 0, deferred: 0 })
  assert.equal(sent, 1, 'one email, not two')
  assert.equal(x.db.rows[0].status, 'cancelled')
  // The look reads ids, words and times, by kind and row. Nothing else.
  const look = { table: 'email_log', cols: 'id, status, created_at', eq: [['kind', 'inquiry_lead'], ['ref_id', INQUIRY]] }
  assert.deepEqual(x.db.reads, [look, look], 'once on each day, before the email is built')

  // A row that was held and never sent is sent: an older email about the same request does not count.
  const y = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '1', EMAIL_OTHER_LIMIT: '0' })
  const first = await y.budget.reserve({ kind: 'inquiry_lead', ref: INQUIRY })
  await y.budget.settle(first.id, 'sent', 're_old')
  assert.equal((await y.budget.reserve({ kind: 'inquiry_lead', ref: INQUIRY })).decision, 'held')
  y.t += DAY
  assert.equal(await y.budget.wentOut({ id: y.db.rows[1].id, kind: 'inquiry_lead', ref: INQUIRY }), false)
  // Any doubt is "no": the database down, a row that is not there, a client that cannot read.
  y.db.broken = true
  assert.equal(await y.budget.wentOut({ id: y.db.rows[1].id, kind: 'inquiry_lead', ref: INQUIRY }), false)
  y.db.broken = false
  assert.equal(await y.budget.wentOut({ id: uuid(404), kind: 'inquiry_lead', ref: INQUIRY }), false)
  assert.equal(await makeBudget({ ...ON }, { client: { rpc: y.db.rpc } }).wentOut({ id: y.db.rows[1].id, kind: 'inquiry_lead', ref: INQUIRY }), false)
  // A message is rebuilt from what is not yet emailed, so the log is not asked for one.
  const z = world({ EMAIL_DAILY_LIMIT: '1', EMAIL_LEAD_LIMIT: '0', EMAIL_OTHER_LIMIT: '0' })
  await z.budget.reserve({ kind: 'message_lead', ref: CONV })
  z.t += DAY
  await hushed(() => flushHeld({ budget: z.budget, now: z.now, handlers: { message_lead: async () => 'nothing' } }))
  assert.deepEqual(z.db.reads, [])
})

// ---------------------------------------------------------------- tracking
test('delivered and opened arrive by webhook and are written on the email\'s row; without the budget they are ignored as before', async () => {
  const w = world()
  await makeMessageMailer(w.env, { fetchImpl: w.provider.fetch, counter: w.budget }).send(PAYLOAD, { email: { kind: 'message_lead', ref: CONV } })
  const deps = { store: {}, mail: {}, fetchEmail: async () => null, env: w.env, now: w.now }
  const event = (type, id, at = '2026-12-29T15:01:00.000Z') => ({ type, created_at: at, data: { email_id: id, to: ['paula@brokerage.example'], subject: 'A subject for the test' } })

  assert.deepEqual(await handleInbound(event('email.delivered', 're_1'), deps), { ignored: 'event' })
  assert.equal(w.db.rows[0].delivered_at, null)

  assert.deepEqual(await handleInbound(event('email.delivered', 're_1'), { ...deps, budget: w.budget }), { tracked: true })
  assert.deepEqual(await handleInbound(event('email.opened', 're_1', '2026-12-29T15:07:00.000Z'), { ...deps, budget: w.budget }), { tracked: true })
  assert.deepEqual([w.db.rows[0].delivered_at, w.db.rows[0].opened_at], ['2026-12-29T15:01:00.000Z', '2026-12-29T15:07:00.000Z'])
  // A second "opened" keeps the first time.
  await handleInbound(event('email.opened', 're_1', '2026-12-29T18:00:00.000Z'), { ...deps, budget: w.budget })
  assert.equal(w.db.rows[0].opened_at, '2026-12-29T15:07:00.000Z')
  // An email Cuna did not count, and an event with no id.
  assert.deepEqual(await handleInbound(event('email.opened', 're_unknown'), { ...deps, budget: w.budget }), { tracked: false })
  assert.deepEqual(await handleInbound({ type: 'email.opened', data: {} }, { ...deps, budget: w.budget }), { ignored: 'event' })
  // Only the provider's id and the time were handed on: not who it went to, not its subject.
  for (const c of w.db.calls.filter(x => x.name === 'email_event')) assert.deepEqual(Object.keys(c.args).sort(), ['p_at', 'p_event', 'p_provider_id'])
  // The route lets these two events in only while the budget is on.
  const route = read('api/inbound-email.js')
  assert.match(route, /const tracking = \(event\?\.type === 'email\.delivered' \|\| event\?\.type === 'email\.opened'\) && budgetOn\(\)/)
  assert.match(route, /if \(!on && !outcome && !tracking\) return res\.status\(404\)/)
  // The signature check stays in front of it.
  assert.ok(route.indexOf('verifyWebhook({') < route.indexOf('const tracking ='))
})

function fakeRes() {
  const res = { statusCode: 0, headers: {}, ended: false, setHeader(k, v) { this.headers[k] = v }, end() { this.ended = true } }
  return res
}

test('"Post your Cuna free": the click is counted on Cuna\'s side, and the link can lead nowhere but /for-brokers', async () => {
  const w = world()
  await makeMessageMailer(w.env, { fetchImpl: w.provider.fetch, counter: w.budget }).send(PAYLOAD, { email: { kind: 'outside_lead', ref: CONV } })
  const url = leadClickUrl({ ref: CONV, base: 'https://hellocuna.com', signFn: sign, env: w.env })
  assert.match(url, /^https:\/\/hellocuna\.com\/api\/messages\?lc=66666666-6666-4666-8666-666666666666&d=brokers&s=[0-9a-f]{24}$/)
  const query = Object.fromEntries(new URL(url).searchParams)
  assert.deepEqual(readLeadClick(query, { signFn: sign, safeEqualFn: safeEqual, env: w.env }), { path: '/for-brokers', ref: CONV })
  assert.deepEqual(CLICK_DESTINATIONS, { brokers: '/for-brokers' })

  const res = fakeRes()
  await leadClick({ method: 'GET', query }, res, { env: w.env, budget: w.budget })
  assert.deepEqual([res.statusCode, res.headers.Location, res.ended], [302, 'https://hellocuna.com/for-brokers', true])
  assert.ok(w.db.rows[0].clicked_at)
  // Followed twice: still one click.
  const first = w.db.rows[0].clicked_at
  w.t += 5000
  await leadClick({ method: 'GET', query }, fakeRes(), { env: w.env, budget: w.budget })
  assert.equal(w.db.rows[0].clicked_at, first)

  // Altered links: never counted, and never sent anywhere else.
  const clicksBefore = w.db.calls.filter(c => c.name === 'email_click').length
  for (const bad of [
    { ...query, d: 'https://evil.example/' }, { ...query, d: '//evil.example' }, { ...query, s: 'f'.repeat(24) },
    { ...query, lc: uuid(5) }, { lc: CONV, d: 'brokers' }, { ...query, next: 'https://evil.example', url: 'https://evil.example' },
  ]) {
    const r = fakeRes()
    await leadClick({ method: 'GET', query: bad }, r, { env: w.env, budget: w.budget })
    assert.equal(r.statusCode, 302)
    assert.equal(r.headers.Location, 'https://hellocuna.com/for-brokers', JSON.stringify(bad))
  }
  // (The last one is a good link with extra words on it: counted, and the extra words go nowhere.)
  assert.equal(w.db.calls.filter(c => c.name === 'email_click').length, clicksBefore + 1)
  // With the budget off the link still lands, and nothing is asked.
  const r = fakeRes()
  await leadClick({ method: 'GET', query }, r, { env: { ...BASE }, budget: null })
  assert.equal(r.headers.Location, 'https://hellocuna.com/for-brokers')
  // No signing key, a bad id or an unknown place: no link is made, and the caller keeps the plain one.
  assert.equal(leadClickUrl({ ref: CONV, base: 'https://hellocuna.com', signFn: sign, env: {} }), '')
  assert.equal(leadClickUrl({ ref: 'x', base: 'https://hellocuna.com', signFn: sign, env: w.env }), '')
  assert.equal(leadClickUrl({ ref: CONV, dest: 'elsewhere', base: 'https://hellocuna.com', signFn: sign, env: w.env }), '')

  // The route answers it before any flag is read, and only for GET.
  const route = read('api/messages.js')
  const handler = route.slice(route.indexOf('export default async function handler('))
  assert.ok(handler.indexOf('req.query?.lc') > handler.indexOf('req.query?.oa'), 'the stop link stays first')
  assert.ok(handler.indexOf('req.query?.lc') < handler.indexOf('messagingOn()'))
  // Nothing of the claim token is ever put in a query string: it stays in the fragment.
  assert.match(read('api/_claim.js'), /\$\{CLAIM_PATH\}#t=\$\{token\}/)
  assert.doesNotMatch(read('api/_email-budget.js'), /claim|[?&]t=/i)
})

test('the email carries the counted link only with the budget on, and the first look at a claim link counts as the click', async () => {
  const conv = { id: CONV, renter_id: RENTER }
  const outside = { async agentSourceUrl() { return 'https://www.examplerealty.com/agents/jane' } }
  const plain = await leadExtras({ conv, agentId: uuid(7) }, { outside, env: { ...BASE, LEAD_EMAIL_V2: 'true' } })
  assert.equal(plain.brokersUrl, 'https://hellocuna.com/for-brokers')
  const counted = await leadExtras({ conv, agentId: uuid(7) }, { outside, env: { ...ON, LEAD_EMAIL_V2: 'true' } })
  assert.equal(counted.brokersUrl, leadClickUrl({ ref: CONV, base: 'https://hellocuna.com', signFn: sign, env: ON }))
  // Without the second design of the email nothing is added at all.
  assert.deepEqual(await leadExtras({ conv, agentId: uuid(7) }, { outside, env: { ...ON } }), {})

  const w = world({ OUTSIDE_CLAIM_ENABLED: 'true' })
  await makeMessageMailer(w.env, { fetchImpl: w.provider.fetch, counter: w.budget }).send(PAYLOAD, { email: { kind: 'outside_lead', ref: CONV } })
  const made = makeClaimToken({ agentId: uuid(7), conversationId: CONV }, w.env, w.now())
  const claims = { async check() { return { ok: true, agent_id: uuid(7), conversation_id: CONV, beds: '2 bed', area: 'Astoria', kind: 'rent' } } }
  const out = await claimAction('claim_check', { token: made.token }, null, { claims, env: w.env, now: w.now, budget: w.budget })
  assert.equal(out.json.ok, true)
  assert.ok(w.db.rows[0].clicked_at)
  assert.deepEqual(w.db.calls.at(-1), { name: 'email_click', args: { p_ref: CONV, p_at: null } })
  // A token Cuna did not sign counts nothing.
  const n = w.db.calls.length
  await claimAction('claim_check', { token: made.token.slice(0, -1) + (made.token.endsWith('0') ? '1' : '0') }, null, { claims, env: w.env, now: w.now, budget: w.budget })
  assert.equal(w.db.calls.length, n)
  // Without the budget the page works as it did.
  assert.equal((await claimAction('claim_check', { token: made.token }, null, { claims, env: w.env, now: w.now })).json.ok, true)
})

// ---------------------------------------------------------------- nothing about a person is written down
test('no address, subject or body is ever written to email_log: every call the server made in these tests is read', async () => {
  // One more, with a provider that hands back an address where an id belongs.
  const w = world()
  await budgetedSend(w.budget, { kind: 'message_lead', ref: 'rita@example.com', sendAt: 'not a time' }, async () => ({ ok: true, id: 'rita@example.com' }))
  await w.budget.event('paula@brokerage.example', 'opened', '2026-12-29T15:00:00Z')
  await w.budget.release('to: paula@brokerage.example')
  await w.budget.reserve({ kind: 'Hello from the test <rita@example.com>', ref: CONV, subject: 'A subject for the test', to: 'rita@example.com', html: '<p>Hello from the test</p>' })
  assert.deepEqual(w.db.rows.map(r => [r.kind, r.ref_id, r.provider_id]), [['message_lead', null, null], ['note', CONV, null]])

  const ALLOWED = new Set(['p_kind', 'p_priority', 'p_ref', 'p_mode', 'p_send_on', 'p_daily', 'p_lead', 'p_other', 'p_id', 'p_status', 'p_provider_id', 'p_event', 'p_at', 'p_limit', 'p_max'])
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  const calls = ALL.flatMap(db => db.calls)
  assert.ok(calls.length > 400, 'the tests above really went through the database stand-in: ' + calls.length)
  const writes = calls.filter(c => ['email_reserve', 'email_settle', 'email_event', 'email_click', 'email_attempt'].includes(c.name))
  for (const c of writes) {
    for (const [k, v] of Object.entries(c.args)) {
      assert.ok(ALLOWED.has(k), c.name + ' was handed ' + k)
      assert.ok(v === null || typeof v === 'number' || typeof v === 'string', k)
    }
    const text = JSON.stringify(c.args)
    assert.ok(!text.includes('@'), 'an address: ' + text)
    assert.doesNotMatch(text, /subject|Hello from the test|Is the roof open|still available|Saturday|rita|paula|brokerage|Elm St|Digest \d|<p>/i)
    if (c.args.p_ref != null) assert.match(c.args.p_ref, UUID)
    if (c.args.p_kind != null) assert.ok(Object.hasOwn(EMAIL_KINDS, c.args.p_kind), c.args.p_kind)
    if (c.args.p_provider_id != null) assert.match(c.args.p_provider_id, /^[A-Za-z0-9_-]{1,100}$/)
    if (c.args.p_send_on != null) assert.match(c.args.p_send_on, /^\d{4}-\d{2}-\d{2}$/)
  }
  // And every row the stand-in kept: ids, words from the list, dates, times.
  for (const row of ALL.flatMap(db => db.rows)) {
    assert.deepEqual(Object.keys(row).sort(), ['attempts', 'clicked_at', 'created_at', 'delivered_at', 'id', 'kind', 'opened_at', 'priority', 'provider_id', 'ref_id', 'send_on', 'seq', 'status'])
    assert.ok(!JSON.stringify(row).includes('@'))
  }

  // The code: the budget is told { kind, ref, sendAt } and nothing else, at every place that sends.
  const api = readdirSync(new URL('../api/', import.meta.url)).filter(f => f.endsWith('.js'))
  let told = 0
  for (const f of api) {
    for (const m of read('api/' + f).matchAll(/\bemail: \{([^{}]*)\}/g)) {
      told += 1
      const keys = m[1].split(',').map(p => p.trim().split(':')[0].trim()).filter(Boolean)
      for (const k of keys) assert.ok(['kind', 'ref', 'sendAt'].includes(k), `${f}: the budget is told "${k}"`)
    }
  }
  assert.ok(told >= 8, 'send sites that say what kind of email they send: ' + told)
  // The module builds its database calls from those three and its own settings.
  const mod = read('api/_email-budget.js')
  for (const m of mod.matchAll(/call\('(email_[a-z_]+)', \{([^}]*)\}/g)) {
    for (const k of m[2].split(',').map(p => p.trim().split(':')[0].trim()).filter(Boolean)) assert.ok(ALLOWED.has(k), m[1] + ': ' + k)
  }
  assert.doesNotMatch(mod, /payload|\.subject|\.html|\.text\b|\.to\b|reply_to/)

  // The table itself: no column for any of it, and every insert names five columns.
  const sql = read('sql/74-email-budget-and-tracking.sql')
  const table = sql.slice(sql.indexOf('create table public.email_log ('), sql.indexOf('create index email_log_day_idx'))
  const columns = [...table.matchAll(/^\s{2}([a-z_]+)\s+(uuid|text|smallint|date|timestamptz)\b/gm)].map(m => m[1])
  assert.deepEqual(columns, ['id', 'kind', 'priority', 'ref_id', 'status', 'send_on', 'provider_id', 'attempts', 'delivered_at', 'opened_at', 'clicked_at', 'created_at', 'updated_at'])
  assert.match(table, /kind\s+text not null check \(kind ~ '\^\[a-z_\]\{1,40\}\$'\)/)
  assert.match(table, /provider_id\s+text check \(provider_id is null or provider_id ~ '\^\[A-Za-z0-9_-\]\{1,100\}\$'\)/)
  assert.match(table, /status\s+text not null check \(status in \('reserved', 'sent', 'held', 'failed', 'cancelled'\)\)/)
  const inserts = [...sql.matchAll(/insert into public\.email_log \(([^)]*)\)/g)].map(m => m[1])
  assert.equal(inserts.length, 2)
  for (const cols of inserts) assert.equal(cols, 'kind, priority, ref_id, status, send_on')
})

// ---------------------------------------------------------------- the SQL files
test('script 74: additive, pure ASCII, service-role only, the admin function checks is_admin, and the test file holds the same change', () => {
  const names = ['', '-verify', '-rollback', '-test'].map(s => `sql/74-email-budget-and-tracking${s}.sql`)
  const [apply, verify, rollback, testSql] = names.map(read)
  for (const [i, text] of [apply, verify, rollback, testSql].entries()) {
    assert.doesNotMatch(text, /[^\x09\x0a\x20-\x7e]/, names[i] + ' is pure ASCII')
  }
  // Additive only.
  assert.doesNotMatch(apply, /\b(drop|alter table (?!public\.email_(log|budget_state) enable row level security)|truncate|delete from|create or replace)\b/i)
  assert.match(apply, /^begin;$/m); assert.match(apply, /^commit;$/m)
  for (const t of ['email_log', 'email_budget_state']) {
    assert.match(apply, new RegExp(`alter table public\\.${t} enable row level security;`))
    assert.match(apply, new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated, service_role;`))
    assert.match(apply, new RegExp(`grant select on table public\\.${t} to service_role;`))
  }
  assert.doesNotMatch(apply, /create policy/i)
  // Seven functions for the server only.
  const serverOnly = ['email_reserve', 'email_settle', 'email_event', 'email_click', 'email_held', 'email_attempt', 'email_lead_counts']
  for (const fn of serverOnly) {
    assert.match(apply, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated;`), fn)
    assert.doesNotMatch(apply, new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to (anon|authenticated)`), fn)
  }
  // The admin function: checked exactly as admin_outside_stats() checks (57-outside-messaging.sql).
  const admin = apply.slice(apply.indexOf('create function public.admin_email_budget()'), apply.indexOf('-- Self-check.'))
  assert.match(admin, /security definer\nset search_path = public/)
  assert.match(admin, /begin\n  if not exists \(select 1 from public\.profiles p where p\.id = auth\.uid\(\) and p\.is_admin\) then\n    raise exception 'Admins only\.' using errcode = '42501';\n  end if;/)
  assert.ok(admin.indexOf('Admins only.') < admin.indexOf('from public.email_log'), 'the check comes before anything is read')
  assert.match(admin, /revoke all on function public\.admin_email_budget\(\) from public, anon;\ngrant execute on function public\.admin_email_budget\(\) to authenticated;/)
  // The New York day, in the database as in the server.
  assert.ok((apply.match(/at time zone 'America\/New_York'\)::date/g) || []).length >= 3)
  // Every security definer function pins its search path.
  assert.equal((apply.match(/security definer/g) || []).length, (apply.match(/set search_path = public/g) || []).length)

  // The test file: the very same change, then checks, then an error that rolls everything back.
  const change = apply.slice(apply.indexOf('-- Guard: this script only adds things.'), apply.lastIndexOf('\ncommit;'))
  assert.ok(change.length > 15000)
  assert.ok(testSql.includes(change), 'the test file runs the change of the apply file, character for character')
  assert.match(testSql, /raise exception '%', format\('74-email-budget-and-tracking-test: %s lines, %s FAIL\. ROLLED BACK\.%s%s'/)
  assert.match(testSql.trimEnd(), /\$report\$;\nrollback;$/)
  assert.doesNotMatch(testSql, /^commit;$/m)
  for (const role of ['anon', 'authenticated', 'service_role']) assert.match(testSql, new RegExp(`set local role ${role};`))
  assert.match(testSql, /LIMITS OF THIS METHOD/)
  // Verify reads only; the rollback removes only what 74 made, and refuses while an email is held.
  // (Comments and quoted words aside: it asks whether a role MAY insert, which names the word.)
  const verifyCode = verify.replace(/^--.*$/gm, '').replace(/'[^']*'/g, "''")
  assert.doesNotMatch(verifyCode, /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate)\b/i)
  assert.match(verifyCode, /^\s*with fn as \(/)
  assert.match(verify, /'marker', 'cuna74verify'/)
  for (const fn of [...serverOnly, 'admin_email_budget']) assert.match(rollback, new RegExp(`drop function if exists public\\.${fn}\\(`), fn)
  assert.match(rollback, /emails are held for the next day and would never be sent/)
  assert.deepEqual([...rollback.matchAll(/drop table if exists public\.([a-z_]+);/g)].map(m => m[1]), ['email_budget_state', 'email_log'])
})

// ---------------------------------------------------------------- /admin
test('/admin: "Emails today: N of 100", held for tomorrow, an alert past 80, and the lead numbers; nothing at all until script 74 is there', async () => {
  const RAW = {
    marker: 'cuna74budget', day: '2026-12-29', used_today: 81, held: 3, failed_d7: 0, limit: 100, lead_limit: 90, other_limit: 70,
    leads: { d7: { sent: 12, delivered: 11, opened: 7, replied: 4, clicked: 2 }, d30: { sent: 40, delivered: 38, opened: 21, replied: 9, clicked: 5 } },
  }
  const client = (answer) => ({ calls: [], rpc(name, args) { this.calls.push([name, args]); return Promise.resolve(answer) } })
  const ok = client({ data: RAW, error: null })
  assert.deepEqual(await loadEmailBudget(ok), { state: 'ok', data: RAW })
  assert.deepEqual(ok.calls, [['admin_email_budget', undefined]])
  assert.deepEqual(await loadEmailBudget(client({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })), { state: 'missing' })
  assert.deepEqual(await loadEmailBudget(client({ data: null, error: { code: '42501', message: 'Admins only.' } })), { state: 'refused' })
  assert.deepEqual(await loadEmailBudget(client({ data: { marker: 'something else' }, error: null })), { state: 'error' })
  assert.deepEqual(await loadEmailBudget({ rpc() { throw new Error('offline') } }), { state: 'error' })

  const view = emailBudgetView(RAW)
  assert.deepEqual([view.used, view.limit, view.held, view.alertAt, view.alert], [81, 100, 3, 80, true])
  assert.equal(EMAIL_ALERT_SHARE, 0.8)
  assert.equal(emailBudgetView({ ...RAW, used_today: 79 }).alert, false)
  assert.equal(emailBudgetView({ ...RAW, used_today: 80 }).alert, true)
  // A number that is not known is null, never a made-up zero.
  assert.deepEqual([emailBudgetView({}).used, emailBudgetView({}).limit, emailBudgetView({}).alert], [null, null, false])
  assert.deepEqual(leadEmailRows(view).map(r => [r.label, r.week, r.month]), [
    ['Sent', 12, 40], ['Delivered', 11, 38], ['Opened (approximate)', 7, 21], ['Replied', 4, 9], ['Clicked "Post your Cuna free"', 2, 5],
  ])

  // The page: two cards on the Today tab, drawn only when the function answered. No new tab.
  const page = read('src/components/admin/AdminToday.jsx')
  assert.match(page, /setEmailBudget\(budget\.state === 'ok' \? emailBudgetView\(budget\.data\) : null\)/)
  assert.equal((page.match(/\{emailBudget && \(/g) || []).length, 2)
  assert.match(page, /Emails today: \{shown\(emailBudget\.used\)\} of \{shown\(emailBudget\.limit\)\}\. Held for tomorrow: \{shown\(emailBudget\.held\)\}\./)
  assert.match(page, /'ad-section' \+ \(emailBudget\.alert \? ' ad-alert' : ''\)/)
  assert.match(page, /<h2 className="ad-section-title">Lead emails<\/h2>/)
  // Counts only: the lib reads nothing that could be a person or a text.
  const lib = read('src/lib/adminEmailBudget.js')
  assert.doesNotMatch(lib, /\.from\(|import\.meta\.env/)
  assert.doesNotMatch(lib + page.slice(page.indexOf('{emailBudget && (')), /\.(name|full_name|address|subject|body|content)\b/)
  for (const text of [lib, page]) assert.doesNotMatch(text, /\u2014/)
})

// ---------------------------------------------------------------- where it is wired
test('all four mailers go through the budget, and nothing else in api/ hands email to the provider', () => {
  const src = Object.fromEntries(readdirSync(new URL('../api/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => [f, read('api/' + f)]))
  // Who POSTs an email to the provider.
  const posts = Object.keys(src).filter(f => /api\.resend\.com\/emails['"`]/.test(src[f])).sort()
  assert.deepEqual(posts, ['_messaging-store.js', '_outbound.js', '_verify-email.js', 'send-inquiry.js'])
  assert.match(src['_outbound.js'], /export async function resendEmail\(payload, \{ budget = null, email = null, \.\.\.opts \} = \{\}\) \{\n  if \(!budget\) return resendNow\(payload, opts\)\n  const out = await budgetedSend\(budget, email, \(\) => resendNow\(payload, opts\)\)/)
  assert.match(src['_messaging-store.js'], /return countedSend\(b, email, async \(\) => \{/)
  assert.match(src['send-inquiry.js'], /const out = await budgetedSend\(b, email, \(\) => mailer\.sendNow\(payload, \{ idempotencyKey \}\)\)/)
  assert.match(src['_verify-email.js'], /const out = await budgetedSend\(b, email\?\.kind === 'verify_code' \? email : \{ kind: 'note', ref: email\?\.ref \}/)
  // In each, the one POST sits inside the function the budget wraps.
  for (const f of posts) assert.equal((src[f].match(/api\.resend\.com\/emails['"`]/g) || []).length, 1, f)
  // Every caller of resendEmail() hands the budget in.
  for (const f of Object.keys(src)) {
    if (f === '_outbound.js') continue
    for (const m of src[f].matchAll(/await resendEmail\(([\s\S]*?)\n?\s*\}\)/g)) assert.match(m[1], /budget: b\b/, f)
  }
  // The code is the one kind that is refused, not held, and it is marked where it is sent.
  assert.match(src['_verify.js'], /\.\.\.renderCode\([\s\S]{0,420}email: \{ kind: 'verify_code' \},/)
  // A held first email to an outside agent is not undone.
  const first = src['_outside-store.js'].slice(src['_outside-store.js'].indexOf('export async function sendFirstContact('), src['_outside-store.js'].indexOf('export async function stopAgent('))
  const held = first.slice(first.indexOf('if (out?.held === true) {'), first.indexOf('if (!out?.ok) {'))
  assert.ok(held.length > 100)
  assert.ok(first.indexOf('if (out?.held === true) {') < first.indexOf('if (!out?.ok) {'), 'held is read before "refused"')
  assert.doesNotMatch(held.split('\n').filter(l => !l.trim().startsWith('//')).join('\n'), /abortSend/)
  // Its send row is not closed either: it stays pending, marked held, so the limits of script 57 still count it.
  assert.match(held, /setSend\(begun\.send_id, \{ reason: 'held' \}\)/)
  assert.doesNotMatch(held.split('\n').filter(l => !l.trim().startsWith('//')).join('\n'), /closeSend/)
  // The flush never reads an agent's row and never sends by itself.
  const flush = src['_email-flush.js']
  assert.doesNotMatch(flush, /outside_agents|\boutside\(\)\.agent\(|\.send\(|resendEmail\(|api\.resend\.com/)
  // No new route: the files Vercel serves are the ones there were.
  assert.equal(Object.keys(src).filter(f => !f.startsWith('_')).length, 12)
})

test('the New York day the budget counts by', () => {
  assert.equal(nyDay(START), '2026-12-29')
  assert.equal(nyDay('not a time'), '')
})
