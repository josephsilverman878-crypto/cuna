// Agent verification: the four emails and the mailer. No network.
//   npm run test:verify
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeMailer, renderCode, renderRefused, renderReview, renderVerified, waitingLine } from '../api/_verify-email.js'
import { COMPANY_FOOTER } from '../api/_links.js'

const PROD = { VERCEL_ENV: 'production', RESEND_API_KEY: 're_test' }
const all = () => [
  renderCode({ code: '123456', licenseTail: '4567', minutes: 10 }),
  renderVerified(PROD),
  renderRefused({ reason: 'the name on the account does not match the license' }),
  renderReview({ name: 'Jane Public', holderName: 'PUBLIC JANE Q', licenseType: 'REAL ESTATE SALESPERSON', businessName: 'COMPASS', nameMatch: true }, PROD),
]

test('subjects are the contract\'s', () => {
  assert.deepEqual(all().map(m => m.subject), [
    'Your Cuna confirmation code', 'You are verified on Cuna', 'About your Cuna verification', 'Cuna: someone is waiting for review',
  ])
})

test('the bodies say what the contract says', () => {
  const [code, ok, no, review] = all()
  assert.match(code.text, /^Your Cuna code is 123456\. It works for 10 minutes\.\nSomeone asked Cuna to confirm New York real estate license ending 4567 with this address\. If that was not you, ignore this email\. Nothing happens without the code\./)
  assert.match(code.html, /123456/)
  assert.match(ok.text, /^You are verified on Cuna\. You can publish now\./)
  assert.match(ok.text, /https:\/\/hellocuna\.com\/post-listing/)
  assert.match(ok.html, /href="https:\/\/hellocuna\.com\/post-listing"/)
  assert.match(no.text, /^We could not verify your Cuna account because the name on the account does not match the license\.\nIf this is wrong, reply to this email and a person will look again\./)
  assert.match(review.text, /Account name: Jane Public/)
  assert.match(review.text, /Licensed Real Estate Salesperson/)
  assert.match(review.text, /The name matches\./)
  assert.match(review.text, /https:\/\/hellocuna\.com\/admin/)
  assert.match(renderReview({ name: 'J', holderName: 'X Y', nameMatch: false }, PROD).text, /does NOT match/)
  assert.match(renderReview({ name: 'J', holderName: 'X Y', nameMatch: null }, PROD).text, /does NOT match/, 'unknown is not a match')
})

test('the review notice: how many are waiting, and since when', () => {
  assert.equal(waitingLine(1, '2026-12-15T15:00:00Z'), '', 'one waiting is this notice itself')
  assert.equal(waitingLine(undefined, null), '')
  assert.equal(waitingLine('many', null), '')
  assert.equal(waitingLine(3, '2026-12-15T15:00:00Z'), '3 accounts are waiting for review in all. The longest has waited since December 15.')
  // New York's day, not the server's: 03:00 UTC on the 16th is still the 15th there.
  assert.match(waitingLine(2, '2026-12-16T03:00:00Z'), /since December 15\./)
  assert.equal(waitingLine(2, 'not a time'), '2 accounts are waiting for review in all.')
  const m = renderReview({ name: 'J', owner: true, waiting: 4, oldest: '2026-12-10T15:00:00Z' }, PROD)
  assert.equal(m.subject, 'Cuna: 4 accounts are waiting for review')
  assert.match(m.text, /Owner or property manager \(no license\)\./)
  assert.match(m.html, /4 accounts are waiting for review in all\. The longest has waited since December 10\./)
  assert.ok(!/—|–/.test(m.subject + m.text + m.html))
})

test('every email: footer, plain wording, no em dash, nothing Cuna must not say', () => {
  for (const m of all()) {
    for (const part of [m.subject, m.text, m.html]) {
      assert.ok(!/—|–|licence|suspended|revoked|background check|vetted|trusted|guarantee|phone|Cuna is (a|your) (broker|agent)/i.test(part), m.subject)
    }
    assert.ok(m.text.includes(COMPANY_FOOTER) && m.html.includes(COMPANY_FOOTER), m.subject)
  }
})

test('every value is escaped', () => {
  const bad = '<img src=x onerror=1>"&'
  const mails = [
    renderCode({ code: bad, licenseTail: bad }),
    renderRefused({ reason: bad }),
    renderReview({ name: bad, holderName: bad, licenseType: bad, businessName: bad, nameMatch: true }, PROD),
    renderReview({ name: bad, owner: true }, PROD),
  ]
  for (const m of mails) {
    assert.ok(!m.html.includes('<img'), m.subject)
    assert.ok(m.html.includes('&lt;img src=x onerror=1&gt;&quot;&amp;'), m.subject)
  }
})

test('mailer: Resend, from Cuna, Idempotency-Key, and the status only on failure', async () => {
  const calls = []
  const send = makeMailer(PROD, async (url, init) => { calls.push({ url, init }); return { ok: true } })
  const out = await send({ to: 'jpublic@compass.com', subject: 's', html: '<p>h</p>', text: 't', idempotencyKey: 'verify-code-x' })
  assert.deepEqual(out, { ok: true })
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  assert.equal(calls[0].init.headers['Idempotency-Key'], 'verify-code-x')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test')
  assert.deepEqual(JSON.parse(calls[0].init.body), { from: 'Cuna <hello@hellocuna.com>', to: ['jpublic@compass.com'], subject: 's', html: '<p>h</p>', text: 't' })

  const logged = []
  const real = console.error
  console.error = (...a) => logged.push(a.join(' '))
  try {
    assert.deepEqual(await makeMailer(PROD, async () => ({ ok: false, status: 422, text: async () => 'jpublic@compass.com' }))({ to: 'jpublic@compass.com' }), { ok: false })
    assert.deepEqual(await makeMailer(PROD, async () => { throw new Error('jpublic@compass.com') })({ to: 'jpublic@compass.com' }), { ok: false })
  } finally { console.error = real }
  assert.deepEqual(logged, ['Verify email failed: 422', 'Verify email failed: no answer'])
})

test('mailer: outside Production only the test inbox, or nothing at all', async () => {
  const calls = []
  const f = async (url, init) => { calls.push(JSON.parse(init.body)); return { ok: true } }
  assert.deepEqual(await makeMailer({ VERCEL_ENV: 'preview', RESEND_API_KEY: 'k' }, f)({ to: 'jpublic@compass.com' }), { ok: false, skipped: 'no_recipient' })
  assert.deepEqual(await makeMailer({ RESEND_API_KEY: 'k' }, f)({ to: 'jpublic@compass.com' }), { ok: false, skipped: 'no_recipient' })
  assert.equal(calls.length, 0)
  await makeMailer({ VERCEL_ENV: 'preview', RESEND_API_KEY: 'k', INQUIRY_TEST_RECIPIENT: 'owner@example.com' }, f)({ to: 'jpublic@compass.com' })
  await makeMailer({ VERCEL_ENV: 'production', RESEND_API_KEY: 'k', INQUIRY_TEST_RECIPIENT: 'owner@example.com' }, f)({ to: 'jpublic@compass.com' })
  assert.deepEqual(calls.map(c => c.to), [['owner@example.com'], ['owner@example.com']])
  assert.deepEqual(await makeMailer({ VERCEL_ENV: 'production' }, f)({ to: 'a@b.co' }), { ok: false, skipped: 'no_key' })
  assert.deepEqual(await makeMailer(PROD, f)({ to: '' }), { ok: false, skipped: 'no_recipient' })
})
