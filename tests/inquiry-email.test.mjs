// The tour-request and question emails: api/send-inquiry.js (the route) and
// api/_inquiry.js (the decisions and the wording), with a fake store and a
// fake mailer. No network, no database, no email.
//   npm run test:inquiry
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import handler from '../api/send-inquiry.js'
import { INQUIRY_EMAIL_WINDOW_MS, renderInquiryEmails } from '../api/_inquiry.js'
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
function fakeStore({ inquiries = [tourRow()], tokens, profiles, listings } = {}) {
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
  const l = listings || { [LISTING]: { id: LISTING, address: '12 Elm St #3', price: 3200, listing_type: 'rental', status: 'active', poster_id: POSTER } }
  return {
    reads,
    async callerFromToken(token) { return t[token] || null },
    async inquiry(id) { reads.push('inquiries'); return inquiries.find(r => r.id === id) || null },
    async listing(id) { reads.push('listings'); return l[id] || null },
    async profile(id) { reads.push('profiles'); return p[id] || null },
  }
}

function fakeMail({ fail = [], explode = false } = {}) {
  const sent = []
  return {
    sent,
    async send(payload) {
      const n = sent.length
      sent.push(payload)
      if (explode) throw new Error('network down')
      return { ok: !fail.includes(n) }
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
  for (const bad of ['victim', 'Evil', 'EVIL', 'evil.example', '999 000', '2030-01-01', '800', 'Rental application', 'asked a question']) {
    assert.ok(!all.includes(bad), bad + ' must not reach an email')
  }
  assert.equal(broker.subject, 'Rita Renter requested a tour: 12 Elm St #3')
  assert.match(broker.html, /12 Elm St #3/)
  assert.match(broker.html, /\$3,200\/mo/)
  assert.match(broker.html, /Preferred tour:<\/strong> Video chat/)
  assert.match(broker.html, /<li>Sat, Dec 19, 2:00 PM<\/li><li>Sun, Dec 20, 11:30 AM<\/li>/)
  assert.match(broker.html, /Is the roof open\?/)
  assert.match(broker.html, /href="https:\/\/hellocuna\.com\/listing\/44444444-4444-4444-8444-444444444444"/)
  assert.match(renter.html, /was sent to Paula Poster/)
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

// ------------------------------------------------------- the privacy snapshot

test('a row with no shared_* value puts none of them in the email', async () => {
  const r = await call()
  const html = r.mail.sent[0].html
  for (const absent of ['Renter details', 'Target move-in', 'Pets', 'Credit score', 'Rental application', 'Shared voluntarily']) {
    assert.ok(!html.includes(absent), absent + ' must be absent')
  }
  // Contact block: name and sign-in address only, no third line.
  assert.match(html, /Rita Renter<br\/>rita@example\.com<\/p>/)
})

test('each shared_* field appears only when the row has it', async () => {
  const cases = [
    [{ shared_phone: '+12125550101' }, ['+12125550101'], ['Renter details', 'Target move-in', 'Pets', 'Credit score']],
    [{ shared_move_in_date: '2027-02-01' }, ['Target move-in: 2027-02-01'], ['+1212', 'Pets', 'Credit score']],
    [{ shared_has_pets: false }, ['Pets: No pets'], ['Target move-in', 'Credit score', 'Has pets']],
    [{ shared_has_pets: true, shared_pet_details: 'One calm cat' }, ['Pets: Has pets: One calm cat'], ['Target move-in', 'Credit score', 'No pets']],
    [{ shared_has_pets: true }, ['Pets: Has pets</p>'], ['One calm cat']],
    [{ shared_credit_score_range: '700_749' }, ['Credit score: 700-749'], ['Target move-in', 'Pets']],
    [{ shared_application: { income: 1 } }, ['Rental application'], ['income', 'Renter details']],
  ]
  for (const [over, present, absent] of cases) {
    const r = await call({ store: fakeStore({ inquiries: [tourRow(over)] }) })
    assert.equal(r.status, 200)
    const html = r.mail.sent[0].html
    for (const p of present) assert.ok(html.includes(p), JSON.stringify(over) + ' should show ' + p)
    for (const a of absent) assert.ok(!html.includes(a), JSON.stringify(over) + ' should not show ' + a)
    // The renter's own copy never carries the details.
    for (const p of present) assert.ok(!r.mail.sent[1].html.includes(p))
  }
})

test('pet details without the pets answer stay out (show_pets gates both)', async () => {
  const r = await call({ store: fakeStore({ inquiries: [tourRow({ shared_has_pets: null, shared_pet_details: 'One calm cat' })] }) })
  assert.ok(!r.mail.sent[0].html.includes('One calm cat'))
})

test('the server never reads renter_profiles, a sharing switch, or anything but three tables', async () => {
  const r = await call()
  assert.deepEqual([...new Set(r.store.reads)].sort(), ['inquiries', 'listings', 'profiles'])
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
  assert.match(ok.mail.sent[0].subject, /requested a tour/)
  assert.match(ok.mail.sent[1].subject, /^Your tour request was sent/)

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
  }
  assert.ok(r.mail.sent[0].html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
  assert.ok(r.mail.sent[0].html.includes('&lt;b&gt;noon&lt;/b&gt;'))
  assert.ok(!r.mail.sent[0].html.includes('42</li>'), 'a time that is not text is left out')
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
  assert.equal(broker.subject, 'Rita Renter asked a question: 12 Elm St #3')
  assert.equal(renter.subject, 'Your question was sent: 12 Elm St #3')
  assert.match(broker.html, /New question on Cuna/)
  assert.match(broker.html, /Is heat included\?/)
  assert.match(broker.html, /Rita Renter<br\/>rita@example\.com/)
  assert.match(renter.html, /Your question was sent/)
  assert.match(renter.html, /Is heat included\?/)
  for (const m of r.mail.sent) {
    for (const absent of ['+12125550101', '2027-02-01', 'cat', '700', 'Preferred tour', 'Renter details']) {
      assert.ok(!m.html.includes(absent), absent + ' must not be in a question email')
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
  assert.match(e.renter.html, /was sent to the listing agent/)
  assert.ok(!e.broker.html.includes('p@example.com'), "the agent's own address is not in their email body")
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

test('api/ still has exactly 12 routes', () => {
  const routes = readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12)
})
