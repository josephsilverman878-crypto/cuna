// The tour-request and question emails: api/send-inquiry.js (the route) and
// api/_inquiry.js (the decisions and the wording), with a fake store and a
// fake mailer. No network, no database, no email.
//   npm run test:inquiry
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import handler, { makeMailer } from '../api/send-inquiry.js'
import { INQUIRY_EMAIL_WINDOW_MS, readableCredit, readableDate, readablePhone, renderInquiryEmails } from '../api/_inquiry.js'
import { questionSubject, tourSubject } from '../src/lib/leadSubjects.js'
import { inquiryEmailRequest, newInquiryId } from '../src/lib/inquiryEmail.js'

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

const RENTER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const POSTER = '33333333-3333-4333-8333-333333333333'
const LISTING = '44444444-4444-4444-8444-444444444444'
const INQUIRY = '55555555-5555-4555-8555-555555555555'
const NOW = Date.parse('2026-12-17T15:00:00Z')
const ENV = { VERCEL_ENV: 'production' }

function tourRow(over = {}) {
  return {
    id: INQUIRY, listing_id: LISTING, renter_id: RENTER, poster_id: POSTER,
    created_at: new Date(NOW - 5000).toISOString(),
    kind: 'tour', tour_type: 'video', preferred_times: ['Sat, Dec 19, 2:00 PM', 'Sun, Dec 20, 11:30 AM'],
    message: 'Is the roof open?', status: 'new',
    shared_phone: null, shared_move_in_date: null, shared_has_pets: null,
    shared_pet_details: null, shared_credit_score_range: null,
    ...over,
  }
}

// What the service role would read. `reads` records every table asked for.
function fakeStore({ inquiries = [tourRow()], tokens, profiles, listings, signIns, slow = 0 } = {}) {
  const reads = []
  const t = tokens || {
    'good-token': { id: RENTER, email: 'rita@example.com', emailConfirmed: true },
    'other-token': { id: OTHER, email: 'oscar@example.com', emailConfirmed: true },
    'unconfirmed-token': { id: RENTER, email: 'rita@example.com', emailConfirmed: false },
  }
  const p = profiles || {
    [RENTER]: { id: RENTER, name: 'Rita Renter', email: 'old-profile-address@example.com' },
    [OTHER]: { id: OTHER, name: 'Oscar Other', email: 'oscar@example.com' },
    [POSTER]: { id: POSTER, name: 'Paula Poster', email: 'paula@brokerage.example' },
  }
  const l = listings || { [LISTING]: { id: LISTING, address: '12 Elm St #3', bedrooms: 2, price: 3200, listing_type: 'rental', status: 'active', poster_id: POSTER } }
  // The poster's sign-in record: the same address as their profile, confirmed.
  const a = signIns || { [POSTER]: { email: 'Paula@Brokerage.example', emailConfirmed: true } }
  const wait = () => slow ? new Promise(r => setTimeout(r, slow)) : null
  return {
    reads,
    async callerFromToken(token) { return t[token] || null },
    async inquiry(id) { reads.push('inquiries'); await wait(); return inquiries.find(r => r.id === id) || null },
    async listing(id) { reads.push('listings'); await wait(); return l[id] || null },
    async profile(id) { reads.push('profiles'); await wait(); return p[id] || null },
    async signIn(id) { reads.push('sign-in record'); await wait(); return a[id] || null },
  }
}

// `keys` holds the idempotency key of each send, in order. `provider`, when
// given, is a Set standing in for the provider's own memory of keys: a key it
// already holds is not sent again, as a second server instance would find.
function fakeMail({ fail = [], explode = false, provider = null } = {}) {
  const sent = []
  const keys = []
  return {
    sent,
    keys,
    async send(payload, opts = {}) {
      if (provider && provider.has(opts.idempotencyKey)) return { ok: false, duplicate: true }
      const n = sent.length
      sent.push(payload)
      keys.push(opts.idempotencyKey)
      if (explode) throw new Error('network down')
      if (fail.includes(n)) return { ok: false, duplicate: false }
      if (provider) provider.add(opts.idempotencyKey)
      return { ok: true, duplicate: false }
    },
  }
}

async function call({ token = 'good-token', body = { inquiryId: INQUIRY }, store = fakeStore(), mail = fakeMail(), env = ENV, sent = new Map(), now = () => NOW, method = 'POST' } = {}) {
  const req = { method, headers: token ? { authorization: 'Bearer ' + token } : {}, body }
  const out = { status: null, json: null }
  const res = { status(c) { out.status = c; return this }, json(j) { out.json = j; return this } }
  await handler(req, res, { store, mail, env, sent, now })
  return { ...out, store, mail, sent }
}

// ------------------------------------------------------------ who may ask

test('no token: 401 and the provider is never called', async () => {
  const r = await call({ token: null })
  assert.equal(r.status, 401)
  assert.equal(r.mail.sent.length, 0)
  assert.deepEqual(r.store.reads, [], 'nothing is read for a stranger')
})

test('a token Supabase does not know: 401, nothing sent', async () => {
  const r = await call({ token: 'made-up' })
  assert.equal(r.status, 401)
  assert.equal(r.mail.sent.length, 0)
})

test('the old open payload, with no token, sends nothing', async () => {
  const r = await call({
    token: null,
    body: { listingAddress: 'Anywhere', posterEmail: 'victim@example.org', renterName: 'X', renterEmail: 'victim2@example.org', message: 'spam' },
  })
  assert.equal(r.status, 401)
  assert.equal(r.mail.sent.length, 0)
})

test('signed in, but no inquiry id or a bad one: 400, nothing sent', async () => {
  for (const body of [{}, { inquiryId: 'nope' }, { inquiryId: 7 }, { inquiryId: { id: INQUIRY } }, null]) {
    const r = await call({ body })
    assert.equal(r.status, 400)
    assert.equal(r.mail.sent.length, 0)
  }
})

test("somebody else's inquiry is refused, and answers like one that does not exist", async () => {
  const theirs = await call({ token: 'other-token' })
  const missing = await call({ body: { inquiryId: '99999999-9999-4999-8999-999999999999' } })
  assert.equal(theirs.status, 404)
  assert.equal(theirs.mail.sent.length, 0)
  assert.deepEqual(theirs.json, missing.json)
  assert.equal(missing.mail.sent.length, 0)
})

test('an old inquiry is refused; one inside the window is sent', async () => {
  const old = await call({ store: fakeStore({ inquiries: [tourRow({ created_at: new Date(NOW - INQUIRY_EMAIL_WINDOW_MS - 1000).toISOString() })] }) })
  assert.equal(old.status, 410)
  assert.equal(old.mail.sent.length, 0)
  const fresh = await call({ store: fakeStore({ inquiries: [tourRow({ created_at: new Date(NOW - INQUIRY_EMAIL_WINDOW_MS + 1000).toISOString() })] }) })
  assert.equal(fresh.status, 200)
  assert.equal(fresh.mail.sent.length, 2)
  for (const created_at of [null, 'not a date', new Date(NOW + 3600000).toISOString()]) {
    const bad = await call({ store: fakeStore({ inquiries: [tourRow({ created_at })] }) })
    assert.equal(bad.status, 410)
    assert.equal(bad.mail.sent.length, 0)
  }
  assert.ok(INQUIRY_EMAIL_WINDOW_MS <= 15 * 60 * 1000, 'the window stays short')
})

test('an address that was never confirmed gets nothing sent in its name', async () => {
  const r = await call({ token: 'unconfirmed-token' })
  assert.equal(r.status, 403)
  assert.equal(r.mail.sent.length, 0)
})

test('the same inquiry is emailed once by one server instance', async () => {
  const sent = new Map()
  const first = await call({ sent })
  const second = await call({ sent })
  assert.equal(first.mail.sent.length, 2)
  assert.equal(second.status, 200)
  assert.equal(second.json.already, true)
  assert.equal(second.mail.sent.length, 0)
})

test('ten calls at once on one server instance send one pair of emails', async () => {
  const sent = new Map()
  const mail = fakeMail()
  const store = fakeStore({ slow: 5 })
  const all = await Promise.all(Array.from({ length: 10 }, () => call({ sent, mail, store })))
  assert.equal(mail.sent.length, 2, 'one agent email and one renter copy')
  assert.ok(all.every(r => r.status === 200))
  assert.equal(all.filter(r => r.json.already).length, 9)
})

test('a refusal after the claim, or a store that breaks, gives the claim back', async () => {
  const sent = new Map()
  const refused = await call({ sent, store: fakeStore({ listings: {} }) })
  assert.equal(refused.status, 422)
  assert.equal(sent.size, 0)
  const store = fakeStore()
  store.listing = async () => { throw new Error('boom') }
  const broke = await call({ sent, store })
  assert.equal(broke.status, 500)
  assert.equal(sent.size, 0)
  const ok = await call({ sent })
  assert.equal(ok.mail.sent.length, 2, 'the same inquiry can still be emailed afterwards')
  assert.equal(sent.size, 1)
})

test('each email carries its own idempotency key, the same on every server instance', async () => {
  const one = await call()
  const two = await call() // a fresh Map: what another instance sees
  assert.deepEqual(one.mail.keys, ['inquiry-email/' + INQUIRY + '/agent', 'inquiry-email/' + INQUIRY + '/renter'])
  assert.deepEqual(two.mail.keys, one.mail.keys)
  assert.ok(one.mail.keys.every(k => k.length <= 256))
})

test('twenty calls on twenty server instances: the provider is handed one pair, the rest are told "already"', async () => {
  const provider = new Set()
  const mails = []
  for (let i = 0; i < 20; i += 1) {
    const r = await call({ mail: fakeMail({ provider }) }) // fresh Map each time
    assert.equal(r.status, 200)
    if (i > 0) assert.deepEqual(r.json, { ok: true, already: true })
    mails.push(r.mail)
  }
  assert.equal(mails.reduce((n, m) => n + m.sent.length, 0), 2)
})

test('the real mailer sends the Idempotency-Key header, reports a 409 as a duplicate, and logs no provider message', async () => {
  const realFetch = globalThis.fetch
  const realError = console.error
  const seen = []
  const logged = []
  let status = 200
  globalThis.fetch = async (url, init) => {
    seen.push({ url, init })
    return { ok: status < 300, status, json: async () => ({ name: 'invalid_idempotent_request', message: 'secret@example.org was already used' }) }
  }
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const mail = makeMailer({ RESEND_API_KEY: 'test-key' })
    const ok = await mail.send({ to: ['a@example.com'] }, { idempotencyKey: 'inquiry-email/x/agent' })
    assert.deepEqual(ok, { ok: true, duplicate: false })
    assert.equal(seen[0].url, 'https://api.resend.com/emails')
    assert.equal(seen[0].init.headers['Idempotency-Key'], 'inquiry-email/x/agent')
    status = 409
    assert.deepEqual(await mail.send({ to: ['a@example.com'] }, { idempotencyKey: 'inquiry-email/x/agent' }), { ok: false, duplicate: true })
    status = 422
    assert.deepEqual(await mail.send({ to: ['a@example.com'] }), { ok: false, duplicate: false })
    assert.equal(seen[2].init.headers['Idempotency-Key'], undefined)
    assert.equal(logged.length, 2)
    assert.ok(!logged.join(' ').includes('example'), 'no address and no provider message in the log')
  } finally { globalThis.fetch = realFetch; console.error = realError }
  assert.equal(makeMailer({}), null)
})

// ------------------------------------------------- a provider that is slow
// Review finding (2026-12-17): the call to the email provider had no time
// limit, so a provider that did not answer left the renter on a spinner
// until the platform killed the function.

test('a provider that never answers: the renter is told the email failed, quickly, and trying again works', async () => {
  const never = (url, init) => new Promise((_, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))) })
  const realError = console.error
  const logged = []
  console.error = (...a) => logged.push(a.join(' '))
  const sent = new Map()
  const started = Date.now()
  try {
    const slow = await call({ mail: makeMailer({ RESEND_API_KEY: 'test-key' }, { fetchImpl: never, timeoutMs: 30 }), sent })
    assert.equal(slow.status, 502)
    assert.deepEqual(slow.json, { ok: false, code: 'email_failed', error: 'Email send failed' })
    assert.ok(Date.now() - started < 2000)
    assert.equal(sent.size, 0, 'the claim is given back, so a retry is not answered "already"')

    // The retry reaches a provider that answers. It carries the same key, so
    // if the first email did go out after all, the provider sends no second one.
    const seen = []
    const answers = async (url, init) => { seen.push(init); return new Response('{"id":"e1"}', { status: 200 }) }
    const again = await call({ mail: makeMailer({ RESEND_API_KEY: 'test-key' }, { fetchImpl: answers }), sent })
    assert.equal(again.status, 200)
    assert.deepEqual(again.json, { ok: true, renterCopy: true })
    assert.equal(seen[0].headers['Idempotency-Key'], 'inquiry-email/' + INQUIRY + '/agent')
    assert.ok(seen[0].signal instanceof AbortSignal, 'every call to the provider carries the time limit')
  } finally { console.error = realError }
  assert.deepEqual(logged, ['Agent email failed: Resend did not answer in 30 ms'])
})

test('the provider\'s quota being used up is said in its own log line, with no address', async () => {
  const realError = console.error
  const logged = []
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const full = async () => new Response(JSON.stringify({ name: 'daily_quota_exceeded', message: 'paula@brokerage.example: You have exceeded your daily email sending quota.' }), { status: 429 })
    const r = await call({ mail: makeMailer({ RESEND_API_KEY: 'test-key' }, { fetchImpl: full }) })
    assert.equal(r.status, 502)
    assert.equal(r.json.code, 'email_failed')
    // "Slow down" is a 429 as well, and is not a quota.
    const busy = async () => new Response(JSON.stringify({ name: 'rate_limit_exceeded', message: 'Too many requests' }), { status: 429 })
    await call({ mail: makeMailer({ RESEND_API_KEY: 'test-key' }, { fetchImpl: busy }) })
  } finally { console.error = realError }
  assert.deepEqual(logged, [
    'Inquiry email refused: 429 daily_quota_exceeded',
    'Inquiry email: the email provider says its daily quota is used up',
    'Inquiry email refused: 429 rate_limit_exceeded',
  ])
})

// ------------------------------------------------- where the values come from

test('addresses, names, text and links in the body are ignored', async () => {
  const r = await call({
    body: {
      inquiryId: INQUIRY,
      posterEmail: 'victim@example.org', renterEmail: 'victim2@example.org',
      renterName: 'Evil Name', posterName: 'Evil Poster', listingAddress: 'Evil Address', listingPrice: 1,
      listingUrl: 'https://evil.example/phish', message: 'EVIL TEXT', kind: 'question',
      renterPhone: '+1 999 000 0000', moveInDate: '2030-01-01', hasPets: true, petDetails: 'EVIL PET',
      creditScoreRange: '800_850', applicationShared: true, times: ['EVIL TIME'], tourType: 'in_person',
    },
  })
  assert.equal(r.status, 200)
  const [broker, renter] = r.mail.sent
  assert.deepEqual(broker.to, ['paula@brokerage.example'])
  assert.equal(broker.reply_to, 'rita@example.com')
  assert.deepEqual(renter.to, ['rita@example.com'])
  assert.equal(renter.reply_to, 'paula@brokerage.example')
  const all = JSON.stringify(r.mail.sent)
  for (const bad of ['victim', 'Evil', 'EVIL', 'evil.example', '999 000', '2030-01-01', '2030', '800', 'application', 'asked about', 'Question about']) {
    assert.ok(!all.includes(bad), bad + ' must not reach an email')
  }
  assert.equal(broker.subject, 'Tour request: 12 Elm St #3 · Rita Renter · Sat, Dec 19, 2:00 PM (+1 more)')
  for (const part of [broker.html, broker.text]) {
    assert.match(part, /12 Elm St #3/)
    assert.match(part, /\(2 bed, \$3,200\/mo\)/)
    assert.match(part, /By video chat/)
    assert.match(part, /Is the roof open\?/)
  }
  assert.match(broker.html, /<strong>Sat, Dec 19, 2:00 PM<\/strong><br\/><strong>Sun, Dec 20, 11:30 AM<\/strong>/)
  assert.match(broker.html, /href="https:\/\/hellocuna\.com\/listing\/44444444-4444-4444-8444-444444444444"/)
  assert.match(renter.html, /is with Paula Poster\./)
})

test("the renter's address is the one on the sign-in record, not the profile row", async () => {
  const r = await call()
  const all = JSON.stringify(r.mail.sent)
  assert.ok(all.includes('rita@example.com'))
  assert.ok(!all.includes('old-profile-address@example.com'))
})

test('the agent is the poster of the listing; a row naming another poster is refused', async () => {
  const r = await call({ store: fakeStore({ inquiries: [tourRow({ poster_id: OTHER })] }) })
  assert.equal(r.status, 422)
  assert.equal(r.mail.sent.length, 0)
  const gone = await call({ store: fakeStore({ listings: {} }) })
  assert.equal(gone.status, 422)
  assert.equal(gone.mail.sent.length, 0)
  const noAddress = await call({ store: fakeStore({ profiles: { [RENTER]: { name: 'Rita Renter' }, [POSTER]: { name: 'Paula Poster', email: null } } }) })
  assert.equal(noAddress.status, 422)
  assert.equal(noAddress.mail.sent.length, 0)
})

test("the poster's address gets mail only when their sign-in record confirmed that same address", async () => {
  const cases = [
    { [POSTER]: { email: 'paula@brokerage.example', emailConfirmed: false } }, // typed, never confirmed
    { [POSTER]: { email: 'someone-else@example.org', emailConfirmed: true } }, // the profile holds another address
    { [POSTER]: { email: null, emailConfirmed: true } },
    {}, // no sign-in record
  ]
  for (const signIns of cases) {
    const r = await call({ store: fakeStore({ signIns }) })
    assert.equal(r.status, 422, JSON.stringify(signIns))
    assert.equal(r.json.code, 'no_poster')
    assert.equal(r.mail.sent.length, 0)
  }
  const ok = await call({ store: fakeStore({ signIns: { [POSTER]: { email: ' PAULA@brokerage.example ', emailConfirmed: true } } }) })
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.mail.sent[0].to, ['paula@brokerage.example'], 'the address used is still the profile one')
})

test('a sale never says /mo; a rental still does', async () => {
  const sale = { [LISTING]: { id: LISTING, address: '9 Oak Ave', price: 1250000, listing_type: 'sale', status: 'active', poster_id: POSTER } }
  const tour = await call({ store: fakeStore({ listings: sale }) })
  const question = await call({ store: fakeStore({ listings: sale, inquiries: [tourRow({ kind: 'question', message: 'Any assessments?' })] }) })
  for (const r of [tour, question]) {
    assert.equal(r.mail.sent.length, 2)
    for (const m of r.mail.sent) {
      for (const part of [m.html, m.text]) {
        assert.ok(part.includes('$1,250,000'))
        assert.ok(!part.includes('/mo'), 'a sale price is not monthly')
      }
    }
  }
  const rent = await call()
  for (const m of rent.mail.sent) for (const part of [m.html, m.text]) assert.ok(part.includes('$3,200/mo'))
})

test('a subject is one line of plain text and not an endless one', async () => {
  const r = await call({
    store: fakeStore({
      profiles: {
        [RENTER]: { name: 'Rita\u000b\u0000\u0085\u2028Renter ' + 'x'.repeat(5000) },
        [POSTER]: { name: 'Paula Poster', email: 'paula@brokerage.example' },
      },
      listings: { [LISTING]: { id: LISTING, address: '12\fElm\u2029St', price: 3200, poster_id: POSTER } },
    }),
  })
  assert.equal(r.status, 200)
  for (const m of r.mail.sent) {
    assert.ok(!/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(m.subject), 'no control character in a subject')
    assert.ok(m.subject.length <= 200)
  }
  // The home leads, and a very long name cannot push the time out.
  assert.ok(r.mail.sent[0].subject.startsWith('Tour request: 12 Elm St · Rita Renter x'))
  assert.ok(r.mail.sent[0].subject.endsWith(' · Sat, Dec 19, 2:00 PM (+1 more)'))
  assert.equal(r.mail.sent[1].subject, 'Sent: your tour request for 12 Elm St')
  assert.ok(!/[\u0000-\u001f\u007f-\u009f"<>\r\n]/.test(r.mail.sent[0].from.replace(/ <team@hellocuna\.com>$/, '')), 'the From name is one plain line too')
})

// ------------------------------------------------------- the privacy snapshot

test('a row with no shared_* value puts none of them in the email', async () => {
  const r = await call()
  for (const part of [r.mail.sent[0].html, r.mail.sent[0].text]) {
    for (const absent of ['chose to share', 'Move-in', 'Pets', 'Credit score', 'Phone', 'application']) {
      assert.ok(!part.includes(absent), absent + ' must be absent')
    }
    // The way to reach them: a reply to the email, and nothing else of theirs.
    assert.ok(part.includes('Or just reply to this email. It goes straight to Rita.'))
  }
  // That reply goes to the sign-in address (the Reply-To), which the agent sees there.
  assert.equal(r.mail.sent[0].reply_to, 'rita@example.com')
  // Their own copy says what the agent sees: name and address, and no more.
  assert.ok(r.mail.sent[1].text.includes('The agent sees your name and your email address.'))
})

test('each shared_* field appears only when the row has it', async () => {
  const cases = [
    // [the row, what the agent sees, what must stay out, what the renter's own copy names]
    [{ shared_phone: '+12125550101' }, ['Phone: (212) 555-0101'], ['Move-in', 'Pets', 'Credit score', 'application'], 'phone number'],
    [{ shared_move_in_date: '2027-02-01' }, ['Move-in: Feb 1, 2027'], ['Phone', 'Pets', 'Credit score', '2027-02-01'], 'move-in date'],
    [{ shared_has_pets: false }, ['Pets: none'], ['Move-in', 'Credit score', 'Pets: yes'], 'pets'],
    [{ shared_has_pets: true, shared_pet_details: 'One calm cat' }, ['Pets: One calm cat'], ['Move-in', 'Credit score', 'Pets: none'], 'pets'],
    [{ shared_has_pets: true }, ['Pets: yes'], ['One calm cat'], 'pets'],
    [{ shared_credit_score_range: '700_749' }, ['Credit score: 700 to 749'], ['Move-in', 'Pets', '700_749'], 'credit score range'],
    [{ shared_application: { income: 1 } }, ['shared a rental application. Read it in your Inbox.'], ['income', 'chose to share'], 'your application'],
  ]
  for (const [over, present, absent, named] of cases) {
    const r = await call({ store: fakeStore({ inquiries: [tourRow(over)] }) })
    assert.equal(r.status, 200)
    for (const part of [r.mail.sent[0].html, r.mail.sent[0].text]) {
      for (const p of present) assert.ok(part.includes(p), JSON.stringify(over) + ' should show ' + p)
      for (const a of absent) assert.ok(!part.includes(a), JSON.stringify(over) + ' should not show ' + a)
    }
    // The renter's own copy names what was shared and never carries the values.
    for (const part of [r.mail.sent[1].html, r.mail.sent[1].text]) {
      for (const p of present) assert.ok(!part.includes(p))
      assert.ok(part.includes('and what you chose to share: ' + named + '.'), part)
    }
  }
})

test('a date and a credit range read plainly, and anything unexpected is printed as saved', () => {
  assert.equal(readableDate('2027-02-01'), 'Feb 1, 2027')
  assert.equal(readableDate('2026-12-31'), 'Dec 31, 2026')
  assert.equal(readableDate('2027-13-01'), '2027-13-01')
  assert.equal(readableDate('early February'), 'early February')
  assert.equal(readableDate('2027-02-01T05:00:00Z'), '2027-02-01T05:00:00Z', 'a time is never converted or guessed at')
  assert.equal(readableCredit('700_749'), '700 to 749')
  assert.equal(readableCredit('750_plus'), '750 or more')
  assert.equal(readableCredit('below_600'), 'below 600')
  assert.equal(readableCredit('excellent'), 'excellent')
})

test('pet details without the pets answer stay out (show_pets gates both)', async () => {
  const r = await call({ store: fakeStore({ inquiries: [tourRow({ shared_has_pets: null, shared_pet_details: 'One calm cat' })] }) })
  assert.ok(!r.mail.sent[0].html.includes('One calm cat'))
})

test("the server never reads renter_profiles, a sharing switch, or anything but three tables and the poster's sign-in record", async () => {
  const r = await call()
  assert.deepEqual([...new Set(r.store.reads)].sort(), ['inquiries', 'listings', 'profiles', 'sign-in record'])
  const code = (f) => src(f).split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  for (const f of ['api/send-inquiry.js', 'api/_inquiry.js']) {
    for (const banned of ['renter_profiles', 'show_phone', 'show_move_in', 'show_pets', 'show_credit', 'phone_numbers']) {
      assert.ok(!code(f).includes(banned), f + ' must not contain ' + banned)
    }
  }
  // The route reads. It writes nothing, and the rules file has no database.
  for (const write of ['.insert(', '.update(', '.upsert(', '.delete(', '.rpc(']) {
    assert.ok(!code('api/send-inquiry.js').includes(write), 'api/send-inquiry.js must not contain ' + write)
  }
  for (const db of ['createClient', '.from(', 'fetch(']) assert.ok(!code('api/_inquiry.js').includes(db), 'api/_inquiry.js must not contain ' + db)
})

// ------------------------------------------------------------- the two emails

test("the agent's email goes first; the renter's copy only after it was accepted", async () => {
  const ok = await call()
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.json, { ok: true, renterCopy: true })
  assert.match(ok.mail.sent[0].subject, /^Tour request: /)
  assert.match(ok.mail.sent[1].subject, /^Sent: your tour request for /)

  const refused = await call({ mail: fakeMail({ fail: [0] }) })
  assert.equal(refused.status, 502)
  assert.equal(refused.mail.sent.length, 1, 'no renter copy after a refused agent email')
  assert.equal(refused.sent.size, 0, 'a failed send may be tried again')

  const down = await call({ mail: fakeMail({ explode: true }) })
  assert.equal(down.status, 502)
  assert.equal(down.mail.sent.length, 1)
})

test('a failed renter copy is reported, not hidden, and the request still counts as sent', async () => {
  const r = await call({ mail: fakeMail({ fail: [1] }) })
  assert.equal(r.status, 200)
  assert.deepEqual(r.json, { ok: true, renterCopy: false })
})

test('INQUIRY_TEST_RECIPIENT redirects both emails', async () => {
  const r = await call({ env: { ...ENV, INQUIRY_TEST_RECIPIENT: 'owner@example.net' } })
  assert.equal(r.status, 200)
  assert.deepEqual(r.mail.sent.map(m => m.to), [['owner@example.net'], ['owner@example.net']])
})

test('a hostile message, name and address are escaped everywhere', async () => {
  const hostile = '<script>alert(1)</script><img src=x onerror="steal()"> & \'quoted\''
  const r = await call({
    store: fakeStore({
      inquiries: [tourRow({ message: hostile, preferred_times: ['<b>noon</b>', 42, { x: 1 }], shared_phone: '<i>1</i>', shared_pet_details: '<u>cat</u>', shared_has_pets: true, shared_move_in_date: '<em>', shared_credit_score_range: '<s>' })],
      profiles: {
        [RENTER]: { name: 'Rita <script>x</script>\r\nBcc: a@b.c' },
        [POSTER]: { name: '<h1>Paula</h1>', email: 'paula@brokerage.example' },
      },
      listings: { [LISTING]: { id: LISTING, address: '12 <Elm> St', price: '3200); drop', poster_id: POSTER } },
    }),
  })
  assert.equal(r.status, 200)
  for (const m of r.mail.sent) {
    for (const raw of ['<script', '<img', '<b>noon', '<i>1', '<u>cat', '<h1>', '<Elm>', '<em>', '<s>', 'onerror="']) {
      assert.ok(!m.html.includes(raw), raw + ' must be escaped')
    }
    assert.ok(!/[\r\n]/.test(m.subject), 'a subject is one line')
    assert.ok(!/[\r\n"<>]/.test(m.from.replace(/ <team@hellocuna\.com>$/, '')), 'the From name cannot carry a header or a second address')
    assert.ok(m.from.endsWith(' <team@hellocuna.com>'))
  }
  assert.ok(r.mail.sent[0].html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(r.mail.sent[0].html.includes('&lt;b&gt;noon&lt;/b&gt;'))
  assert.ok(r.mail.sent[0].html.includes('&lt;i&gt;1&lt;/i&gt;') && r.mail.sent[0].html.includes('&lt;u&gt;cat&lt;/u&gt;'))
  assert.ok(!/\b42\b/.test(r.mail.sent[0].html + r.mail.sent[0].text), 'a time that is not text is left out')
  assert.equal((r.mail.sent[0].text.match(/noon/g) || []).length, 1, 'one time, printed once')
})

test('a question: its own wording, the message, and none of the tour details', async () => {
  const row = tourRow({
    kind: 'question', tour_type: null, preferred_times: [], message: 'Is heat included?',
    // A question never carries these; if a row somehow did, they still stay out.
    shared_phone: '+12125550101', shared_move_in_date: '2027-02-01', shared_has_pets: true, shared_pet_details: 'cat', shared_credit_score_range: '700_749',
  })
  const r = await call({ store: fakeStore({ inquiries: [row] }) })
  assert.equal(r.status, 200)
  const [broker, renter] = r.mail.sent
  assert.equal(broker.subject, 'Question about 12 Elm St #3 from Rita Renter')
  assert.equal(renter.subject, 'Sent: your question about 12 Elm St #3')
  assert.equal(broker.text, [
    'New question on Cuna',
    '',
    'From: Rita Renter',
    'Cuna: 12 Elm St #3 (2 bed, $3,200/mo)',
    '',
    'Question:',
    'Is heat included?',
    '',
    'See this lead on Cuna: https://hellocuna.com/inbox?tab=requests',
    'Or just reply to this email. It goes straight to Rita.',
    '',
    'The Cuna: https://hellocuna.com/listing/' + LISTING,
    '',
    'Sent by Cuna for Rita Renter.',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  assert.match(broker.html, /^<div[^>]*><p[^>]*>New question on Cuna<\/p><table role="presentation"[^>]*><tr><td[^>]*><p[^>]*>From<\/p><div[^>]*>Rita Renter<\/div><p[^>]*>Cuna<\/p>/)
  assert.ok(broker.html.includes('<a href="https://hellocuna.com/inbox?tab=requests" style="display:inline-block;') && broker.html.includes('>See this lead on Cuna</a>'))
  assert.ok(broker.html.includes('<p style="margin:0 0 14px;line-height:1.5">Or just reply to this email. It goes straight to Rita.</p>'))
  assert.match(broker.html, /Is heat included\?/)
  assert.match(renter.text, /^Your question about 12 Elm St #3 \(2 bed, \$3,200\/mo\) is with Paula Poster\./)
  assert.match(renter.html, /Is heat included\?/)
  for (const m of r.mail.sent) {
    for (const part of [m.html, m.text]) {
      for (const absent of ['+12125550101', '555-0101', '2027', 'Feb 1', 'cat', '700', 'would like to see', 'chose to share', 'Pets', 'Phone']) {
        assert.ok(!part.includes(absent), absent + ' must not be in a question email')
      }
    }
  }
  const empty = await call({ store: fakeStore({ inquiries: [{ ...row, message: '   ' }] }) })
  assert.equal(empty.status, 400)
  assert.equal(empty.mail.sent.length, 0)
})

test('renderInquiryEmails only knows what it is handed', () => {
  const e = renderInquiryEmails({
    inquiry: tourRow(), listing: { id: LISTING, address: 'A', price: 10 },
    poster: { name: '', email: 'p@example.com' }, renter: { name: 'R', email: 'r@example.com' }, siteUrl: 'https://hellocuna.com',
  })
  assert.match(e.renter.html, /is with the listing agent\./)
  assert.match(e.broker.text, /^New tour request on Cuna\n\nFrom: R\nCuna: A \(\$10\/mo\)\nTour: By video chat\n/, 'no bedrooms on the row: none are shown')
  assert.ok(!e.broker.html.includes('p@example.com'), "the agent's own address is not in their email body")
})

// ------------------------------------------------------------- the wording

const SALE = { [LISTING]: { id: LISTING, address: '9 Oak Ave #2', bedrooms: 3, price: 1250000, listing_type: 'sale', status: 'active', poster_id: POSTER } }
const PEOPLE = {
  [RENTER]: { id: RENTER, name: 'Jane Roe', email: 'old-profile-address@example.com' },
  [POSTER]: { id: POSTER, name: 'Paula Poster', email: 'paula@brokerage.example' },
}
const FULL = {
  tour_type: 'in_person', preferred_times: ['Tue, Dec 22, 6:00 PM', 'Wed, Dec 23, 12:30 PM', 'Sat, Dec 26, 11:00 AM'],
  message: 'Is the roof deck shared?',
  shared_phone: '+19175550100', shared_move_in_date: '2027-02-01', shared_has_pets: true, shared_pet_details: 'One cat',
  shared_credit_score_range: '700_749',
}

test('a tour request with times: the whole email, word for word', async () => {
  const r = await call({ store: fakeStore({ profiles: PEOPLE, inquiries: [tourRow(FULL)] }) })
  const [broker, renter] = r.mail.sent
  assert.equal(broker.from, 'Jane Roe via Cuna <team@hellocuna.com>')
  assert.equal(broker.reply_to, 'rita@example.com', 'a reply goes to the renter and nobody else')
  assert.equal(broker.subject, 'Tour request: 12 Elm St #3 · Jane Roe · Tue, Dec 22, 6:00 PM (+2 more)')
  assert.equal(broker.text, [
    'New tour request on Cuna',
    '',
    'From: Jane Roe',
    'Cuna: 12 Elm St #3 (2 bed, $3,200/mo)',
    'Tour: In person',
    '',
    'Times that work for Jane:',
    'Tue, Dec 22, 6:00 PM',
    'Wed, Dec 23, 12:30 PM',
    'Sat, Dec 26, 11:00 AM',
    '',
    "Jane's note:",
    'Is the roof deck shared?',
    '',
    'What Jane chose to share:',
    'Move-in: Feb 1, 2027',
    'Pets: One cat',
    'Credit score: 700 to 749',
    'Phone: (917) 555-0100',
    '',
    'See this lead on Cuna: https://hellocuna.com/inbox?tab=requests',
    'Or just reply to this email. It goes straight to Jane.',
    '',
    'The Cuna: https://hellocuna.com/listing/' + LISTING,
    '',
    'Sent by Cuna for Jane Roe.',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  // The first thing in the HTML is the lead card: who, which home, how.
  assert.match(broker.html, /^<div[^>]*><p[^>]*>New tour request on Cuna<\/p><table role="presentation"[^>]*><tr><td[^>]*><p[^>]*>From<\/p><div[^>]*>Jane Roe<\/div><p[^>]*>Cuna<\/p><div[^>]*><a href="https:\/\/hellocuna\.com\/listing\/[0-9a-f-]+"[^>]*><strong>12 Elm St #3<\/strong><\/a> \(2 bed, \$3,200\/mo\)<\/div><p[^>]*>Tour<\/p><div[^>]*>In person<\/div>/)
  // ONE button, to the lead in the agent's Inbox (an Outlook-safe one-cell table), and one
  // line under it: a reply to the email goes straight to the person (the Reply-To).
  assert.equal((broker.html.match(/display:inline-block/g) || []).length, 1)
  assert.match(broker.html, /<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td bgcolor="#C4714A" style="background:#C4714A;border-radius:10px;padding:12px 24px"><a href="https:\/\/hellocuna\.com\/inbox\?tab=requests" style="display:inline-block;color:#ffffff;[^"]*">See this lead on Cuna<\/a><\/td><\/tr><\/table><p[^>]*>Or just reply to this email\. It goes straight to Jane\.<\/p><div style="border-top/)
  assert.equal((broker.html.match(/<a /g) || []).length, 2, 'two links: the listing in the card and the button')
  // The person's address is the Reply-To; it is no longer printed in the body.
  assert.ok(!broker.html.includes('rita@example.com') && !broker.text.includes('rita@example.com'))
  // Only what was shared is in the card, under its own heading.
  assert.match(broker.html, /<p[^>]*>What Jane chose to share<\/p><div[^>]*>Move-in: Feb 1, 2027<br\/>Pets: One cat<br\/>Credit score: 700 to 749<br\/>Phone: \(917\) 555-0100<\/div>/)
  // The times are printed as the browser saved them. No time zone is named,
  // because the row does not say which one they are in.
  assert.doesNotMatch(broker.html + broker.text + renter.html + renter.text, /New York time|\bE[SD]?T\b|GMT|UTC/)

  assert.equal(renter.from, 'Cuna <team@hellocuna.com>')
  assert.equal(renter.reply_to, 'paula@brokerage.example')
  assert.equal(renter.subject, 'Sent: your tour request for 12 Elm St #3')
  assert.equal(renter.text, [
    'Your tour request for 12 Elm St #3 (2 bed, $3,200/mo) is with Paula Poster.',
    '',
    'You asked to see it in person. Times you offered:',
    'Tue, Dec 22, 6:00 PM',
    'Wed, Dec 23, 12:30 PM',
    'Sat, Dec 26, 11:00 AM',
    '',
    'Your note:',
    'Is the roof deck shared?',
    '',
    'The agent sees your name and your email address, and what you chose to share: move-in date, pets, credit score range, phone number.',
    '',
    'Nothing is booked until you both agree on a time. Reply to this email to reach the agent.',
    '',
    'Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.',
    '',
    'See it on Cuna: https://hellocuna.com/listing/' + LISTING,
    '',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  // Their own copy names what was shared; the values are not repeated in it.
  for (const value of ['+19175550100', '555-0100', 'Feb 1', 'One cat', '700']) assert.ok(!(renter.html + renter.text).includes(value))
})

test('a tour request without times asks the agent to offer some', async () => {
  const r = await call({ store: fakeStore({ profiles: PEOPLE, inquiries: [tourRow({ preferred_times: [], message: null })] }) })
  const [broker, renter] = r.mail.sent
  assert.equal(broker.subject, 'Tour request: 12 Elm St #3 · Jane Roe')
  assert.equal(broker.text, [
    'New tour request on Cuna',
    '',
    'From: Jane Roe',
    'Cuna: 12 Elm St #3 (2 bed, $3,200/mo)',
    'Tour: By video chat',
    '',
    'Jane did not pick a time. Reply with two or three that work for you.',
    '',
    'See this lead on Cuna: https://hellocuna.com/inbox?tab=requests',
    'Or just reply to this email. It goes straight to Jane.',
    '',
    'The Cuna: https://hellocuna.com/listing/' + LISTING,
    '',
    'Sent by Cuna for Jane Roe.',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
  ].join('\n'))
  assert.ok(broker.html.includes('Jane did not pick a time. Reply with two or three that work for you.'))
  for (const part of [broker.html, broker.text]) assert.ok(!part.includes('note:') && !part.includes('note<') && !part.includes('Times that work') && !part.includes('chose to share'))
  assert.ok(renter.text.includes('You asked to see it by video chat. You did not pick a time, so the agent was asked to offer some.'))
  // preferred_times that is not a list is the same as none
  const odd = await call({ store: fakeStore({ profiles: PEOPLE, inquiries: [tourRow({ preferred_times: 'Tuesday', message: null })] }) })
  assert.equal(odd.mail.sent[0].subject, 'Tour request: 12 Elm St #3 · Jane Roe')
})

test('a home for sale has a buyer: no "renter", no "/mo", in either email of a tour or a question', async () => {
  const tour = await call({ store: fakeStore({ profiles: PEOPLE, listings: SALE, inquiries: [tourRow({ ...FULL, shared_application: { income: 1 } })] }) })
  const question = await call({ store: fakeStore({ profiles: PEOPLE, listings: SALE, inquiries: [tourRow({ kind: 'question', message: 'Any assessments?' })] }) })
  // with no name on the profile the email has to call the person something
  const nameless = { ...PEOPLE, [RENTER]: { id: RENTER, name: '  ' } }
  const anonTour = await call({ store: fakeStore({ profiles: nameless, listings: SALE, inquiries: [tourRow(FULL)] }) })
  const anonQuestion = await call({ store: fakeStore({ profiles: nameless, listings: SALE, inquiries: [tourRow({ kind: 'question', message: 'Any assessments?' })] }) })
  for (const r of [tour, question, anonTour, anonQuestion]) {
    assert.equal(r.status, 200)
    for (const m of r.mail.sent) {
      for (const part of [m.subject, m.html, m.text, m.from]) {
        assert.doesNotMatch(part, /renter|rental|\/mo|per month/i)
      }
    }
  }
  assert.equal(tour.mail.sent[0].subject, 'Tour request: 9 Oak Ave #2 · Jane Roe · Tue, Dec 22, 6:00 PM (+2 more)')
  assert.match(tour.mail.sent[0].text, /^New tour request on Cuna\n\nFrom: Jane Roe\nCuna: 9 Oak Ave #2 \(3 bed, \$1,250,000\)\nTour: In person\n/)
  assert.match(tour.mail.sent[0].text, /Jane shared an application\. Read it in your Inbox\./)
  assert.match(question.mail.sent[0].text, /^New question on Cuna\n\nFrom: Jane Roe\nCuna: 9 Oak Ave #2 \(3 bed, \$1,250,000\)\n/)
  assert.equal(anonTour.mail.sent[0].from, 'Cuna <team@hellocuna.com>')
  assert.equal(anonTour.mail.sent[0].subject, 'Tour request: 9 Oak Ave #2 · Tue, Dec 22, 6:00 PM (+2 more)')
  assert.match(anonTour.mail.sent[0].text, /^New tour request on Cuna\n\nFrom: A buyer on Cuna\nCuna: 9 Oak Ave #2/)
  assert.match(anonTour.mail.sent[0].text, /Times that work for the buyer:/)
  assert.match(anonTour.mail.sent[0].text, /The buyer's note:/)
  assert.match(anonTour.mail.sent[0].text, /Or just reply to this email\. It goes straight to the buyer\./)
  assert.equal(anonQuestion.mail.sent[0].subject, 'Question about 9 Oak Ave #2')
  assert.match(anonQuestion.mail.sent[0].text, /Or just reply to this email\. It goes straight to the buyer\./)
  // the same person asking about a rental is a renter
  const rent = await call({ store: fakeStore({ profiles: nameless, inquiries: [tourRow(FULL)] }) })
  assert.match(rent.mail.sent[0].text, /^New tour request on Cuna\n\nFrom: A renter on Cuna\nCuna: 12 Elm St #3 \(2 bed, \$3,200\/mo\)/)
})

test('every email has a plain-text part that says what the HTML says; the agent gets a lead card and one button, the sender a note', async () => {
  const runs = [
    await call({ store: fakeStore({ profiles: PEOPLE, inquiries: [tourRow(FULL)] }) }),
    await call({ store: fakeStore({ profiles: PEOPLE, inquiries: [tourRow({ kind: 'question', message: 'Is heat included?' })] }) }),
  ]
  const words = (html) => html.replace(/<br\/>/g, '\n').replace(/<\/(p|div|td)>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  for (const r of runs) {
    assert.equal(r.mail.sent.length, 2)
    for (const m of r.mail.sent) {
      assert.equal(typeof m.text, 'string')
      assert.ok(m.text.length > 100)
      assert.doesNotMatch(m.text, /<[a-z/][^>]*>|&amp;|&#39;|undefined|null|NaN/)
      assert.doesNotMatch(m.html, /undefined|null|NaN/)
      // every sentence of the HTML is in the text
      for (const line of words(m.html).split('\n').map(l => l.trim()).filter(l => l.length > 12)) {
        if (/^See it on Cuna$/.test(line)) continue // a link: the text spells out its address
        assert.ok(m.text.replace(/\s+/g, ' ').includes(line.replace(/\s+/g, ' ')), 'missing from the text part: ' + line)
      }
      for (const part of [m.subject, m.html, m.text]) {
        assert.ok(!part.includes('—') && !part.includes('–'), 'no dashes used as punctuation')
        assert.ok(!part.includes('!'), 'no exclamation marks')
        assert.doesNotMatch(part, /Cuna(?:'s)? (?:is|as) (?:a|your|the) (?:broker|agent)/i)
      }
      assert.doesNotMatch(m.html, /<h[1-6]|<img/, 'no banner, no heading, no picture')
      // The agent's email: one card and ONE button. The sender's own copy: a plain note.
      const toAgent = m === r.mail.sent[0]
      assert.equal((m.html.match(/<table/g) || []).length, toAgent ? 2 : 0, 'the card and the one button')
      assert.equal((m.html.match(/display:inline-block/g) || []).length, toAgent ? 1 : 0)
      assert.ok(m.text.endsWith('Cuna LLC, 433 Broadway, New York, NY 10013'), 'one quiet line at the foot')
    }
    assert.ok(r.mail.sent[0].text.includes('Or just reply to this email. It goes straight to '))
    assert.equal(r.mail.sent[0].reply_to, 'rita@example.com')
  }
})

test('the subject is made in one place, and the "Email" link in the Inbox uses the same one', () => {
  assert.equal(tourSubject({ address: '123 Main St #4B', name: 'Jane Roe', times: ['Tue, Dec 22, 6:00 PM', 'Wed, Dec 23, 12:30 PM', 'Sat, Dec 26, 11:00 AM'] }), 'Tour request: 123 Main St #4B · Jane Roe · Tue, Dec 22, 6:00 PM (+2 more)')
  assert.equal(tourSubject({ address: '123 Main St #4B', name: 'Jane Roe', times: ['Tue, Dec 22, 6:00 PM'] }), 'Tour request: 123 Main St #4B · Jane Roe · Tue, Dec 22, 6:00 PM')
  assert.equal(tourSubject({ address: '123 Main St #4B', name: 'Jane Roe', times: [] }), 'Tour request: 123 Main St #4B · Jane Roe')
  assert.equal(tourSubject({ address: '', name: '', times: null }), 'Tour request: your Cuna')
  assert.equal(questionSubject({ address: '123 Main St #4B', name: 'Jane Roe' }), 'Question about 123 Main St #4B from Jane Roe')
  assert.equal(questionSubject({ address: '123 Main St #4B', name: '' }), 'Question about 123 Main St #4B')
  assert.equal(tourSubject({ address: 'A\r\nBcc: x@y.z', name: 'N\u2028M', times: ['T\u0000T'] }), 'Tour request: A Bcc: x@y.z · N M · T T')
  assert.ok(tourSubject({ address: 'a'.repeat(500), name: 'n'.repeat(500), times: ['t'.repeat(500)] }).length <= 200)
  const leads = src('src/lib/leads.js')
  assert.match(leads, /import \{ questionSubject, tourSubject \} from '\.\/leadSubjects\.js'/)
  assert.match(leads, /questionSubject\(\{ address, name \}\)/)
  assert.match(leads, /tourSubject\(\{ address, name, times: lead\.preferred_times \}\)/)
  assert.doesNotMatch(src('src/lib/leadSubjects.js'), /^import /m, 'no imports: the browser and the server run the same file')
  const rules = src('api/_inquiry.js')
  assert.match(rules, /const subject = questionSubject\(\{ address, name \}\)/)
  assert.match(rules, /const subject = tourSubject\(\{ address, name, times: inquiry\.preferred_times \}\)/)
  assert.equal((rules.match(/broker: \{ subject, html: brokerHtml, text: brokerText \}/g) || []).length, 2)
})

// ------------------------------------------------------------- failing closed

test('no service-role key, or no mail key: 503 and nothing sent', async () => {
  const mail = fakeMail()
  const noStore = await call({ store: null, mail })
  assert.equal(noStore.status, 503)
  assert.equal(noStore.json.ok, false)
  assert.equal(mail.sent.length, 0)
  const noMail = await call({ mail: null })
  assert.equal(noMail.status, 503)
})

test('with no keys in the environment the real route answers 503 without any network call', async () => {
  const realFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls += 1; throw new Error('the tests must not use the network') }
  try {
    const out = {}
    const res = { status(c) { out.status = c; return this }, json(j) { out.json = j; return this } }
    await handler({ method: 'POST', headers: { authorization: 'Bearer x' }, body: { inquiryId: INQUIRY } }, res, { env: {} })
    assert.equal(out.status, 503)
    assert.equal(calls, 0)
  } finally { globalThis.fetch = realFetch }
})

test('a store that breaks is a 500 and nothing is sent', async () => {
  const store = fakeStore()
  store.inquiry = async () => { throw new Error('permission denied for table inquiries') }
  const r = await call({ store })
  assert.equal(r.status, 500)
  assert.equal(r.mail.sent.length, 0)
  assert.ok(!JSON.stringify(r.json).includes('permission denied'))
})

test('only POST', async () => {
  const r = await call({ method: 'GET' })
  assert.equal(r.status, 405)
  assert.equal(r.mail.sent.length, 0)
})

// ----------------------------------------------------------------- the browser

test('the browser sends the token and the inquiry id, and nothing else', () => {
  const init = inquiryEmailRequest(INQUIRY, 'tok')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers.Authorization, 'Bearer tok')
  assert.deepEqual(JSON.parse(init.body), { inquiryId: INQUIRY })
  assert.equal(inquiryEmailRequest(INQUIRY, null).headers.Authorization, undefined)
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  assert.match(newInquiryId(), UUID)
  assert.notEqual(newInquiryId(), newInquiryId())
})

test('RequestTour.jsx: one fetch to /api/, one insert into inquiries, and the id it saved is the id it sends', () => {
  const code = src('src/components/RequestTour.jsx')
  assert.equal(code.match(/fetch\(/g).length, 1)
  assert.equal(code.match(/fetch\('\/api\//g).length, 1)
  assert.equal(code.match(/from\('inquiries'\)/g).length, 1)
  assert.match(code, /id: inquiryId,/)
  assert.match(code, /fetch\('\/api\/send-inquiry', inquiryEmailRequest\(inquiryId, /)
})

test('no file in src/ hands the server an address or text for these emails', () => {
  const walk = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name])
  const callers = walk('src').filter(f => /\.(js|jsx)$/.test(f) && /fetch\([^)]*send-inquiry/.test(src(f)))
  assert.deepEqual(callers.sort(), ['src/components/AskQuestion.jsx', 'src/components/RequestTour.jsx'])
  for (const f of callers) {
    const code = src(f)
    assert.match(code, /fetch\('\/api\/send-inquiry', inquiryEmailRequest\(inquiryId, /)
    for (const old of ['posterEmail', 'renterEmail', 'listingUrl', 'listingAddress', 'emailPayload']) {
      assert.ok(!code.includes(old), f + ' still mentions ' + old)
    }
  }
})

test('with no name on the profile the foot line reads as a sentence', () => {
  const base = { poster: { name: 'Paula Poster', email: 'p@example.com' }, renter: { name: '', email: 'r@example.com' }, siteUrl: 'https://hellocuna.com' }
  const row = { kind: 'tour', tour_type: 'in_person', preferred_times: [], message: 'Hi' }
  const rent = renderInquiryEmails({ ...base, inquiry: row, listing: { id: LISTING, address: '12 Elm St #3', bedrooms: 2, price: 3200, listing_type: 'rental' } })
  const sale = renderInquiryEmails({ ...base, inquiry: { ...row, kind: 'question' }, listing: { id: LISTING, address: '9 Oak Ave #2', bedrooms: 3, price: 1250000, listing_type: 'sale' } })
  for (const part of [rent.broker.text, rent.broker.html]) {
    assert.ok(part.includes('Sent by Cuna for a renter.')); assert.ok(!part.includes('for A renter'))
  }
  for (const part of [sale.broker.text, sale.broker.html]) {
    assert.ok(part.includes('Sent by Cuna for a buyer.')); assert.ok(!/for A buyer|renter/.test(part))
  }
})

test('an address or a name with a line break in it stays one line in the body', () => {
  const e = renderInquiryEmails({
    inquiry: { kind: 'tour', tour_type: 'video', preferred_times: [], message: '' },
    listing: { id: LISTING, address: '88 Franklin\r\nBcc: z@z.z', bedrooms: 1, price: 3000, listing_type: 'rental' },
    poster: { name: 'Paula\nPoster', email: 'p@example.com' }, renter: { name: 'Jane\u2028Roe', email: 'r@example.com' }, siteUrl: 'https://hellocuna.com',
  })
  assert.deepEqual(e.broker.text.split('\n').slice(2, 5), ['From: Jane Roe', 'Cuna: 88 Franklin Bcc: z@z.z (1 bed, $3,000/mo)', 'Tour: By video chat'])
  assert.equal(e.renter.text.split('\n')[0], 'Your tour request for 88 Franklin Bcc: z@z.z (1 bed, $3,000/mo) is with Paula Poster.')
})

test('a phone number reads like one only when it is a US number in the saved shape', () => {
  assert.equal(readablePhone('+12125550142'), '(212) 555-0142')
  for (const asSaved of ['+442071234567', '212-555-0142', '+1212555014', '+10125550142', 'call me']) assert.equal(readablePhone(asSaved), asSaved)
})

test('the longest tour subject keeps its time whole', () => {
  const s = tourSubject({ address: 'a'.repeat(300), name: 'n'.repeat(300), times: ['Tue, Dec 22, 6:00 PM', 'x', 'y'] })
  assert.ok(s.length <= 200)
  assert.ok(s.endsWith(' · Tue, Dec 22, 6:00 PM (+2 more)'), s)
})

test('api/ still has exactly 12 routes', () => {
  const routes = readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12)
})

// ---------------------------------------------------------------- LEAD_EMAIL_V2 (the second design)
test('LEAD_EMAIL_V2 unset: both emails handed to the provider are exactly the old ones', async () => {
  const old = renderInquiryEmails({
    inquiry: tourRow(), listing: { id: LISTING, address: '12 Elm St #3', bedrooms: 2, price: 3200, listing_type: 'rental', status: 'active', poster_id: POSTER },
    poster: { name: 'Paula Poster', email: 'paula@brokerage.example' }, renter: { name: 'Rita Renter', email: 'rita@example.com' }, siteUrl: 'https://hellocuna.com',
  })
  for (const over of [{}, { LEAD_EMAIL_V2: 'false' }, { LEAD_EMAIL_V2: '1' }, { LEAD_EMAIL_SHARE: 'true' }]) {
    const r = await call({ env: { ...ENV, ...over } })
    assert.equal(r.status, 200)
    const [agent, copy] = r.mail.sent
    assert.equal(agent.subject, 'Tour request: 12 Elm St #3 · Rita Renter · Sat, Dec 19, 2:00 PM (+1 more)')
    assert.equal(agent.html, old.broker.html, JSON.stringify(over))
    assert.equal(agent.text, old.broker.text)
    assert.equal(copy.html, old.renter.html)
    assert.equal(copy.text, old.renter.text)
  }
})

test('LEAD_EMAIL_V2 on: the agent gets the new design, the person\'s copy and every address stay as they were, and nothing more is read', async () => {
  const off = await call()
  const r = await call({ env: { ...ENV, LEAD_EMAIL_V2: 'true', LEAD_EMAIL_SHARE: 'true' } })
  assert.equal(r.status, 200)
  const [agent, copy] = r.mail.sent
  for (const k of ['from', 'to', 'reply_to']) assert.deepEqual(agent[k], off.mail.sent[0][k], k)
  assert.equal(agent.subject, 'New lead from Cuna: 2 bed at 12 Elm St #3')
  assert.ok(agent.text.startsWith('Rita is interested in 12 Elm St #3\n2 bed\nRita asked for a tour.\n\nIs the roof open?\n\nTour: By video chat\n'))
  assert.ok(agent.html.startsWith('<html lang="en">') && !agent.html.includes('<img') && !agent.html.includes('!'))
  assert.equal(agent.html.split('class="btn-primary"').length - 1, 1)
  // "Or just hit reply" is true here: the Reply-To is the person's own address.
  assert.equal(agent.reply_to, 'rita@example.com')
  assert.ok(agent.text.includes('Or just hit reply. Your answer goes straight to them.'))
  // The person's own copy: untouched.
  assert.deepEqual({ subject: copy.subject, html: copy.html, text: copy.text },
    { subject: off.mail.sent[1].subject, html: off.mail.sent[1].html, text: off.mail.sent[1].text })
  // The same three tables and the sign-in record. Never renter_profiles: a
  // tour request shows the snapshot row, whatever LEAD_EMAIL_SHARE says.
  assert.deepEqual([...new Set(r.store.reads)].sort(), ['inquiries', 'listings', 'profiles', 'sign-in record'])
})
