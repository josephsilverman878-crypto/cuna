// Verification: the freshness check and the admin email-domain check, with
// a fake store and a fake mailer. No network, no database, no email.
// Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ANSWER_WITHIN_DAYS, ASK_EVERY_DAYS, answer, answerUrl, checkAnswer, freshnessOn, plan, renderAsk, renderExpired, run, runFromCron,
} from '../api/_freshness.js'
import { COMPANY_FOOTER } from '../api/_links.js'
import { checkEmailDomain, domainCore, emailDomain } from '../src/lib/emailDomainCheck.js'

const DAY = 86400000
const NOW = Date.parse('2026-12-07T15:00:00Z')
const ago = (days) => new Date(NOW - days * DAY).toISOString()
const ENV = { LISTING_FRESHNESS_ENABLED: 'true', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret', VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com' }
const L1 = '11111111-1111-4111-8111-111111111111'
const L2 = '22222222-2222-4222-8222-222222222222'
const L3 = '33333333-3333-4333-8333-333333333333'

function fakeStore(listings, fresh = {}) {
  const state = { listings: new Map(listings.map(l => [l.id, { poster_id: 'p1', address: l.id.slice(0, 4) + ' Example St', ...l }])), fresh: new Map(Object.entries(fresh)) }
  const row = (id) => { if (!state.fresh.has(id)) state.fresh.set(id, { listing_id: id }); return state.fresh.get(id) }
  return {
    state,
    async activeListings() { return [...state.listings.values()].filter(l => l.status === 'active') },
    async listing(id) { return state.listings.get(id) || null },
    async freshness(ids) { return new Map(ids.filter(id => state.fresh.has(id)).map(id => [id, state.fresh.get(id)])) },
    async poster() { return { id: 'p1', name: 'Pat Poster', email: 'pat@brokerage.example' } },
    async setAsked(id, at) { row(id).asked_at = at },
    async clearAsked(id) { row(id).asked_at = null },
    async confirm(id, at) { row(id).confirmed_at = at },
    async expire(id, at) { const l = state.listings.get(id); if (l.status === 'active') l.status = 'off_market'; row(id).expired_at = at },
    async reactivate(id, at) { state.listings.get(id).status = 'active'; row(id).confirmed_at = at },
  }
}
function fakeMailer(ok = true) { const sent = []; return { sent, send: async (p) => { sent.push(p); return ok } } }

test('plan: ask after 14 days, expire 4 days after an unanswered question', () => {
  const active = (days) => ({ status: 'active', created_at: ago(days) })
  assert.equal(plan(active(13), undefined, NOW), null)
  assert.equal(plan(active(14), undefined, NOW), 'ask')
  assert.equal(plan(active(40), { confirmed_at: ago(3) }, NOW), null)
  assert.equal(plan(active(40), { confirmed_at: ago(15) }, NOW), 'ask')
  assert.equal(plan(active(40), { asked_at: ago(3) }, NOW), null)
  assert.equal(plan(active(40), { asked_at: ago(4) }, NOW), 'expire')
  assert.equal(plan(active(40), { asked_at: ago(10), confirmed_at: ago(9) }, NOW), null)       // answered yes
  assert.equal(plan(active(40), { asked_at: ago(30), expired_at: ago(26) }, NOW), 'ask')        // relisted by hand 26 days ago
  assert.equal(plan(active(40), { asked_at: ago(30), expired_at: ago(2) }, NOW), null)
  assert.equal(plan({ status: 'off_market', created_at: ago(90) }, undefined, NOW), null)
  assert.equal(plan({ status: 'in_contract', created_at: ago(90) }, undefined, NOW), null)
  assert.equal(ASK_EVERY_DAYS, 14)
  assert.equal(ANSWER_WITHIN_DAYS, 4)
})

test('the run asks, expires and leaves fresh listings alone', async () => {
  const store = fakeStore(
    [{ id: L1, status: 'active', created_at: ago(20) }, { id: L2, status: 'active', created_at: ago(60) }, { id: L3, status: 'active', created_at: ago(2) }],
    { [L2]: { listing_id: L2, asked_at: ago(5) } })
  const { sent, send } = fakeMailer()
  const out = await run({ store, send, env: ENV, now: NOW })
  assert.deepEqual(out, { checked: 3, asked: 1, expired: 1, skipped: 0, failed: 0 })
  assert.equal(store.state.listings.get(L1).status, 'active')
  assert.equal(store.state.listings.get(L2).status, 'off_market')
  assert.equal(store.state.listings.get(L3).status, 'active')
  assert.equal(sent.length, 2)
  const ask = sent.find(m => m.subject.startsWith('Is this still available?'))
  assert.deepEqual(ask.to, ['pat@brokerage.example'])
  assert.ok(ask.html.includes('a=yes') && ask.html.includes('a=no'))
  assert.ok(ask.html.includes(COMPANY_FOOTER) && ask.text.includes(COMPANY_FOOTER))
  assert.ok(sent.some(m => m.subject.startsWith('Your listing is now Off-market')))
  // a second run the same day does nothing more
  const again = await run({ store, send, env: ENV, now: NOW })
  assert.equal(again.asked + again.expired, 0)
  assert.equal(sent.length, 2)
})

test('on a preview with no test inbox nobody is asked and no clock starts', async () => {
  const store = fakeStore([{ id: L1, status: 'active', created_at: ago(20) }])
  const { sent, send } = fakeMailer()
  const out = await run({ store, send, env: { ...ENV, VERCEL_ENV: 'preview' }, now: NOW })
  assert.equal(out.asked, 0)
  assert.equal(out.skipped, 1)
  assert.equal(sent.length, 0)
  assert.equal(store.state.fresh.size, 0)
  const test = await run({ store, send, env: { ...ENV, VERCEL_ENV: 'preview', INQUIRY_TEST_RECIPIENT: 'test@example.com' }, now: NOW })
  assert.equal(test.asked, 1)
  assert.deepEqual(sent[0].to, ['test@example.com'])
})

test('a failed send does not start the 4-day clock', async () => {
  const store = fakeStore([{ id: L1, status: 'active', created_at: ago(20) }])
  const { send } = fakeMailer(false)
  const out = await run({ store, send, env: ENV, now: NOW })
  assert.equal(out.failed, 1)
  // The question is sent BEFORE anything is written, so a failed send leaves
  // no row at all (it used to write asked_at first and take it back).
  assert.equal(store.state.fresh.has(L1), false)
})

test('answer links: signed, tied to one listing and one answer, and they expire', () => {
  const url = new URL(answerUrl(L1, 'yes', ago(0), ENV))
  const q = Object.fromEntries(url.searchParams)
  assert.equal(url.pathname, '/api/listing-freshness')
  assert.equal(checkAnswer(q, ENV, NOW), true)
  assert.equal(checkAnswer({ ...q, a: 'no' }, ENV, NOW), false)
  assert.equal(checkAnswer({ ...q, l: L2 }, ENV, NOW), false)
  assert.equal(checkAnswer({ ...q, d: String(Number(q.d) + 1) }, ENV, NOW), false)
  assert.equal(checkAnswer(q, { ...ENV, LINK_SIGNING_SECRET: 'another-secret-another-secret-xx' }, NOW), false)
  assert.equal(checkAnswer(q, ENV, NOW + 31 * DAY), false)
  assert.equal(answerUrl(L1, 'yes', ago(0), {}), '')
})

test('answers: yes confirms, no takes it down, yes after expiry puts it back', async () => {
  let store = fakeStore([{ id: L1, status: 'active', created_at: ago(20) }], { [L1]: { listing_id: L1, asked_at: ago(1) } })
  assert.equal(await answer({ listingId: L1, answer: 'yes' }, { store, now: NOW }), 'confirmed')
  assert.equal(plan(store.state.listings.get(L1), store.state.fresh.get(L1), NOW + DAY), null)

  store = fakeStore([{ id: L1, status: 'active', created_at: ago(20) }], { [L1]: { listing_id: L1, asked_at: ago(1) } })
  assert.equal(await answer({ listingId: L1, answer: 'no' }, { store, now: NOW }), 'taken_down')
  assert.equal(store.state.listings.get(L1).status, 'off_market')
  assert.equal(await answer({ listingId: L1, answer: 'no' }, { store, now: NOW }), 'already_down')

  store = fakeStore([{ id: L1, status: 'off_market', created_at: ago(40) }], { [L1]: { listing_id: L1, asked_at: ago(6), expired_at: ago(2) } })
  assert.equal(await answer({ listingId: L1, answer: 'yes' }, { store, now: NOW }), 'reactivated')
  assert.equal(store.state.listings.get(L1).status, 'active')

  // A listing the poster set to rented or off-market themself is never put back by a link.
  store = fakeStore([{ id: L1, status: 'rented', created_at: ago(40) }], { [L1]: { listing_id: L1, asked_at: ago(6) } })
  assert.equal(await answer({ listingId: L1, answer: 'yes' }, { store, now: NOW }), 'relist')
  assert.equal(store.state.listings.get(L1).status, 'rented')
  store = fakeStore([{ id: L1, status: 'off_market', created_at: ago(40) }])
  assert.equal(await answer({ listingId: L1, answer: 'yes' }, { store, now: NOW }), 'relist')
  assert.equal(await answer({ listingId: L2, answer: 'yes' }, { store, now: NOW }), 'gone')
})

test('emails escape the address, and the flag is off by default', async () => {
  const mail = renderAsk({ listing: { address: '<b>1 Main</b>' }, yesUrl: 'https://x/y', noUrl: 'https://x/n' })
  assert.ok(!mail.html.includes('<b>1 Main</b>'))
  assert.ok(mail.html.includes('&lt;b&gt;1 Main&lt;/b&gt;'))
  assert.ok(renderExpired({ listing: { address: 'A' }, yesUrl: '', dashboardUrl: 'https://x/dashboard' }).text.includes('Nothing was deleted'))
  assert.equal(freshnessOn({}), false)
  assert.equal(await runFromCron({}), null)
  assert.deepEqual(await runFromCron({ LISTING_FRESHNESS_ENABLED: 'true' }), { error: 'not_configured' })
})

test('email domain check: match, differs, free mail, owner', () => {
  const check = (email, brokerage_name, license_type = 'salesperson') => checkEmailDomain({ email, brokerage_name, license_type }).status
  assert.equal(check('jane@compass.com', 'Compass'), 'match')
  assert.equal(check('jane@corcoran.com', 'The Corcoran Group'), 'match')
  assert.equal(check('j.doe@elliman.com', 'Douglas Elliman Real Estate'), 'match')
  assert.equal(check('j@bhsusa.com', 'Brown Harris Stevens'), 'match')
  assert.equal(check('j@mail.exampleproperties.co.uk', 'Example Properties LLC'), 'match')
  assert.equal(check('jane@compass.com', 'Douglas Elliman'), 'differs')
  assert.equal(check('jane@janesells.nyc', 'Compass'), 'differs')
  assert.equal(check('jane@realty.com', 'Example Realty'), 'differs')   // a filler word alone is not a match
  assert.equal(check('Jane@Gmail.com', 'Compass'), 'free')
  assert.equal(check('owner@yahoo.com', '', 'owner'), 'free')
  assert.equal(check('owner@smithfamily.com', '', 'owner'), 'no_brokerage')
  assert.equal(check('', 'Compass'), 'no_email')
  assert.equal(emailDomain(' A@B.Example.com '), 'b.example.com')
  assert.equal(domainCore('mail.bhsusa.com'), 'bhsusa')
  assert.ok(checkEmailDomain({ email: 'a@gmail.com', brokerage_name: 'X', license_type: 'owner' }).detail.includes('owner'))
})
