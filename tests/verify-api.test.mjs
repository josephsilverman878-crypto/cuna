// Agent verification: POST /api/verify with a fake store, a fake State
// lookup and a fake mailer. No network, no database.
//   npm run test:verify
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  VERIFY_ACTIONS, VERIFY_MESSAGES, handleVerify, hashSecret, verificationFromRow, verifyHash, verifyOn, verifySettings,
  workEmailOn,
} from '../api/_verify.js'
import { makeState, makeStore } from '../api/_verify-store.js'
import { ADMIN_ID, ENV, JANE_ID, JANE_ROW, OTHER_ID, fakeMailer, fakeRes, fakeState, fakeStore } from './verify-fakes.mjs'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

function world({ env = ENV, rows } = {}) {
  const store = fakeStore()
  const state = fakeState(rows)
  const mailer = fakeMailer()
  store.addUser(JANE_ID, { name: 'Jane Public', email: 'jane.reader@gmail.com' })
  store.addUser(OTHER_ID, { name: 'Jane Public', email: 'other@gmail.com' })
  store.addUser(ADMIN_ID, { name: 'Admin', email: 'admin@hellocuna.com', is_admin: true })
  store.addDomain('compass.com', 'COMPASS')
  const made = { store: 0 }
  const make = { store: () => { made.store += 1; return store }, state: () => state, mailer: () => mailer }
  const post = async (body, who = JANE_ID, over = {}) => {
    const res = fakeRes()
    await handleVerify({ method: 'POST', headers: who ? { authorization: 'Bearer token-' + who } : {}, body, ...over }, res, make, env)
    return res
  }
  return { store, state, mailer, made, make, post }
}
const codeIn = (mail) => /code is (\d{6})/.exec(mail.text)[1]

// ---------------------------------------------------------------- flags
test('flags: off unless exactly "true", and work email needs both', () => {
  assert.equal(verifyOn({}), false)
  assert.equal(verifyOn({ POSTER_VERIFY_ENABLED: '1' }), false)
  assert.equal(verifyOn({ POSTER_VERIFY_ENABLED: 'true' }), true)
  assert.equal(workEmailOn({ POSTER_WORK_EMAIL_ENABLED: 'true' }), false)
  assert.equal(workEmailOn({ POSTER_VERIFY_ENABLED: 'true', POSTER_WORK_EMAIL_ENABLED: 'true' }), true)
})

test('flag off: 404 before the body, the token or the store', async () => {
  for (const env of [{}, { ...ENV, POSTER_VERIFY_ENABLED: 'false' }]) {
    const w = world({ env })
    const boom = new Proxy({}, { get() { throw new Error('touched the request') } })
    for (const method of ['POST', 'GET']) {
      const res = fakeRes()
      await handleVerify({ method, get headers() { return boom }, get body() { return boom } }, res, w.make, env)
      assert.equal(res.code, 404)
      assert.deepEqual(res.body, { error: 'Not found' })
    }
    assert.equal(w.made.store, 0)
    assert.deepEqual(w.store.s.calls, [])
    assert.deepEqual(w.state.st.asked, [])
  }
})

test('the flag names are read in api/_verify.js and api/_verify-recheck.js only', () => {
  const files = readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js'))
  const reading = (name) => files.filter(f => read('api/' + f).includes('env.' + name)).sort()
  assert.deepEqual(reading('POSTER_VERIFY_ENABLED'), ['_verify.js'])
  assert.deepEqual(reading('POSTER_WORK_EMAIL_ENABLED'), ['_verify.js'])
  assert.deepEqual(reading('LICENSE_RECHECK_ENABLED'), ['_verify-recheck.js'])
  assert.deepEqual(reading('LICENSE_RECHECK_DRY_RUN'), ['_verify-recheck.js'])
})

test('the route file: 12 routes, the stub is gone, nothing secret is VITE_', () => {
  const routes = readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12)
  assert.ok(routes.includes('verify.js') && !routes.includes('feed-import.js'))
  const vercel = JSON.parse(read('vercel.json'))
  assert.equal(vercel.functions['api/verify.js'].maxDuration, 30)
  assert.equal(vercel.functions['api/alerts-digest.js'].maxDuration, 60)
  for (const f of ['api/verify.js', 'api/_verify.js', 'api/_verify-email.js', 'api/_verify-recheck.js']) {
    assert.ok(!/VITE_/.test(read(f)), f)
  }
  // The store calls the database by the contract's names only.
  const store = read('api/_verify-store.js')
  const rpcs = [...store.matchAll(/rpc\('([a-z_]+)'/g)].map(m => m[1]).sort()
  assert.deepEqual(rpcs, ['verify_admin_decide', 'verify_claim_gate', 'verify_event', 'verify_license_store', 'verify_recheck_list',
    'verify_recheck_record', 'verify_review_request', 'verify_work_email_begin', 'verify_work_email_check', 'verify_work_email_pass'])
  // Three plain reads: my row, my profile, and how many accounts are waiting.
  assert.deepEqual([...store.matchAll(/\.from\('([a-z_]+)'\)/g)].map(m => m[1]).sort(), ['poster_verification', 'poster_verification', 'profiles'])
  // The queue count reads times only: no name, no license, no address.
  assert.match(store, /from\('poster_verification'\)\.select\('review_requested_at'\)\s*\.eq\('state', 'in_review'\)/)
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(store), 'the store writes only through functions')
})

test('nothing logs an address, a code or a hash', () => {
  for (const f of ['api/verify.js', 'api/_verify.js', 'api/_verify-email.js', 'api/_verify-recheck.js', 'api/_verify-store.js']) {
    for (const m of read(f).matchAll(/console\.(log|error|warn)\(([^\n]*)\)/g)) {
      assert.ok(!/email\b|address|code\b|hash|\bto\b|gate\.|user\.|rows?\b/i.test(m[2].replace(/'[^']*'/g, '')), f + ': ' + m[0])
    }
  }
  assert.ok(!/console\.log/.test(read('api/_verify.js')))
})

// ---------------------------------------------------------------- route order
test('route order: 405, 400, 503, 401', async () => {
  const w = world()
  let res = fakeRes()
  await handleVerify({ method: 'GET', headers: {} }, res, w.make, ENV)
  assert.equal(res.code, 405)
  assert.equal((await w.post({ action: 'status' })).code, 400)
  assert.equal((await w.post({ action: 'constructor' })).code, 400)
  assert.equal((await w.post(null)).code, 400)
  assert.equal(w.made.store, 0)

  res = fakeRes()
  await handleVerify({ method: 'POST', headers: {}, body: { action: 'review_request' } }, res, { ...w.make, store: () => null }, ENV)
  assert.equal(res.code, 503)
  // No key to hash with: 503, and the store is not even made.
  res = fakeRes()
  await handleVerify({ method: 'POST', headers: {}, body: { action: 'review_request' } }, res, w.make, { POSTER_VERIFY_ENABLED: 'true' })
  assert.equal(res.code, 503)
  assert.equal(w.made.store, 0)

  assert.equal((await w.post({ action: 'review_request' }, null)).code, 401)
  assert.equal((await w.post({ action: 'review_request' }, 'nobody')).code, 401)
  assert.equal(makeStore({}), null)
})

test('an exception is 500 "down" and the log line has no values', async () => {
  const w = world()
  w.make.store = () => ({ ...w.store, claimGate: async () => { throw new Error('boom') } })
  const logged = []
  const real = console.error
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
    assert.equal(res.code, 500)
    assert.deepEqual(res.body, { ok: false, code: 'down', message: VERIFY_MESSAGES.down })
  } finally { console.error = real }
  assert.deepEqual(logged, ['Verify failed: license_claim boom'])
})

test('a database answer this code does not know fails closed', async () => {
  const w = world()
  w.make.store = () => ({ ...w.store, claimGate: async () => ({ ok: false, code: 'something_new' }) })
  const real = console.error; console.error = () => {}
  try { assert.equal((await w.post({ action: 'license_claim', license_number: '10401234567' })).code, 500) } finally { console.error = real }
})

// ---------------------------------------------------------------- hashing
test('verifyHash: keyed, 40 hex, separate per kind, and the key is derived or set', () => {
  const a = verifyHash('address', 'jpublic@compass.com', ENV)
  assert.match(a, /^[0-9a-f]{40}$/)
  assert.equal(a, verifyHash('address', 'jpublic@compass.com', ENV))
  assert.notEqual(a, verifyHash('code', 'jpublic@compass.com', ENV))
  assert.notEqual(a, verifyHash('address', 'jpublic@compass.com', { SUPABASE_SERVICE_ROLE_KEY: 'another-key' }))
  assert.equal(hashSecret({ VERIFY_HASH_SECRET: 'short', SUPABASE_SERVICE_ROLE_KEY: 'k' }), hashSecret({ SUPABASE_SERVICE_ROLE_KEY: 'k' }))
  assert.equal(hashSecret({ VERIFY_HASH_SECRET: 'x'.repeat(24) }), 'x'.repeat(24))
  assert.notEqual(hashSecret({ SUPABASE_SERVICE_ROLE_KEY: 'k' }), 'k')
  assert.equal(hashSecret({}), '')
  assert.throws(() => verifyHash('code', 'x', {}))
})

test('settings: defaults, and nonsense falls back', () => {
  assert.deepEqual(verifySettings({}), {
    claimsPerDay: 10, codesPerAccountDay: 5, codesPerAddressDay: 3, codesPerDomainDay: 20, maxWrong: 5,
    codeTtlSeconds: 600, resendWaitSeconds: 60, adminEmail: 'team@hellocuna.com',
  })
  assert.equal(verifySettings({ VERIFY_CLAIMS_PER_DAY: '-4' }).claimsPerDay, 10)
  assert.equal(verifySettings({ WORK_EMAIL_MAX_WRONG: 'lots' }).maxWrong, 5)
  assert.equal(verifySettings({ WORK_EMAIL_MAX_WRONG: '3' }).maxWrong, 3)
})

test('every refusal code in the contract has a message, with the house wording rules', () => {
  const codes = ['bad_number', 'email_unconfirmed', 'not_poster', 'refused', 'limit', 'not_found', 'office', 'no_brokerage', 'state_down',
    'off', 'bad_email', 'free_mail', 'individual_broker', 'referral', 'surname', 'not_l1', 'unknown_domain', 'address_used',
    'license_taken', 'wait', 'account_limit', 'address_limit', 'domain_limit', 'send_failed', 'wrong', 'expired', 'too_many', 'no_code',
    'already', 'verified', 'no_license', 'not_admin', 'bad_request', 'no_check', 'bad_reason', 'down']
  for (const c of codes) assert.ok(VERIFY_MESSAGES[c], c)
  for (const [c, m] of Object.entries(VERIFY_MESSAGES)) {
    assert.ok(!/—|–|licence|suspended|revoked|background|vetted|trusted|guarantee|phone/i.test(m), c)
  }
  assert.deepEqual(Object.keys(VERIFY_ACTIONS), ['license_claim', 'work_email_send', 'work_email_check', 'review_request', 'admin_decide'])
})

// ---------------------------------------------------------------- license_claim
test('license_claim: a bad number fetches nothing and counts nothing', async () => {
  const w = world()
  for (const n of ['', '123', "1040123456' or 1=1", 12345678]) {
    const res = await w.post({ action: 'license_claim', license_number: n })
    assert.equal(res.code, 200)
    assert.equal(res.body.code, 'bad_number')
  }
  assert.deepEqual(w.state.st.asked, [])
  assert.deepEqual(w.store.s.calls.filter(c => c !== 'userFromToken'), [])
})

test('license_claim: matched goes to level 1 and nothing is verified', async () => {
  const w = world()
  const res = await w.post({ action: 'license_claim', license_number: '1040 1234-567' })
  assert.equal(res.code, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.result, 'matched')
  assert.equal(res.body.auto, null)
  assert.deepEqual(w.state.st.asked, ['10401234567'])
  const v = res.body.verification
  assert.equal(v.level, 1)
  assert.equal(v.license_tail, '4567')
  assert.equal(v.holder_name, 'PUBLIC JANE Q')
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  assert.equal(w.mailer.sent.length, 0)
  assert.equal(w.store.s.calls.includes('workEmailPass'), false, 'a gmail sign-up address proves nothing')
})

test('license_claim: a different name stays at level 0', async () => {
  const w = world()
  w.store.s.users.get(JANE_ID).name = 'Janet Smith'
  const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal(res.body.ok, true)
  assert.equal(res.body.result, 'name_differs')
  assert.equal(res.body.verification.level, 0)
  assert.equal(w.store.s.calls.includes('workEmailPass'), false)
})

test('license_claim: gate refusals, and the State is not asked', async () => {
  const cases = [
    ['email_unconfirmed', (u) => { u.confirmed = false }],
    ['not_poster', (u) => { u.role = 'renter' }],
  ]
  for (const [code, change] of cases) {
    const w = world()
    change(w.store.s.users.get(JANE_ID))
    const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
    assert.deepEqual([res.code, res.body.ok, res.body.code], [200, false, code])
    assert.ok(res.body.message)
    assert.deepEqual(w.state.st.asked, [])
  }
  const w = world({ env: { ...ENV, VERIFY_CLAIMS_PER_DAY: '2' } })
  await w.post({ action: 'license_claim', license_number: '10401234567' })
  await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal((await w.post({ action: 'license_claim', license_number: '10401234567' })).body.code, 'limit')
  assert.equal(w.state.st.asked.length, 2)
})

test('license_claim: not found, office, no brokerage store nothing', async () => {
  const cases = [
    ['not_found', []],
    ['office', [{ ...JANE_ROW, license_holder_name: '', license_type: 'REAL ESTATE PRINCIPAL OFFICE' }]],
    ['no_brokerage', [{ ...JANE_ROW, business_name: '' }]],
  ]
  for (const [code, rows] of cases) {
    const w = world({ rows })
    const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
    assert.equal(res.body.code, code)
    assert.equal(w.store.s.rows.size, 0)
    assert.equal(w.store.s.calls.includes('licenseStore'), false)
    assert.ok(w.store.s.events.some(e => e.kind === 'license_check' && e.result === code))
  }
})

test('license_claim: the State not answering verifies nothing and stores nothing', async () => {
  const w = world()
  w.state.st.down = true
  const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.deepEqual([res.code, res.body.code], [200, 'state_down'])
  assert.equal(w.store.s.rows.size, 0)
  // Not a list is the same as no answer.
  const w2 = world()
  w2.make.state = () => ({ license: async () => ({ error: true }) })
  assert.equal((await w2.post({ action: 'license_claim', license_number: '10401234567' })).body.code, 'state_down')
})

test('license_claim: rows for another number are ignored', async () => {
  const w = world()
  w.make.state = () => ({ license: async () => [{ ...JANE_ROW, license_number: '10409999999' }] })
  assert.equal((await w.post({ action: 'license_claim', license_number: '10401234567' })).body.code, 'not_found')
})

test('license_claim: a sign-up address at the firm, with the surname, verifies at once', async () => {
  const w = world()
  w.store.s.users.get(JANE_ID).email = 'JPublic@compass.com'
  const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal(res.body.auto, 'work_email')
  assert.equal(res.body.verification.level, 2)
  assert.equal(res.body.verification.person_proof, 'work_email')
  assert.equal(res.body.verification.taken, false)
  assert.equal(w.store.s.verified.get(JANE_ID), true)
  assert.equal(w.mailer.sent.length, 1)
  assert.equal(w.mailer.sent[0].subject, 'You are verified on Cuna')
  assert.equal(w.mailer.sent[0].to, 'JPublic@compass.com')
  assert.match(w.mailer.sent[0].idempotencyKey, new RegExp('^verify-ok-' + JANE_ID + '-\\d+$'))
  assert.equal(w.store.s.rows.get(JANE_ID).proof_address_hash, verifyHash('address', 'jpublic@compass.com', ENV))
})

test('license_claim: the sign-up address does NOT verify without the surname, an unknown firm, or the flag', async () => {
  const cases = [
    [{}, (w) => { w.store.s.users.get(JANE_ID).email = 'jane@compass.com' }],
    [{}, (w) => { w.store.s.users.get(JANE_ID).email = 'leasing@compass.com' }],
    [{}, (w) => { w.store.s.users.get(JANE_ID).email = 'jpublic@corcoran.com' }],
    [{}, (w) => { w.store.s.users.get(JANE_ID).email = 'jpublic@compass.com'; w.store.s.domains.length = 0 }],
    [{ POSTER_WORK_EMAIL_ENABLED: 'false' }, (w) => { w.store.s.users.get(JANE_ID).email = 'jpublic@compass.com' }],
  ]
  for (const [over, change] of cases) {
    const w = world({ env: { ...ENV, ...over } })
    change(w)
    const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
    assert.equal(res.body.ok, true)
    assert.equal(res.body.auto, null)
    assert.equal(res.body.verification.level, 1)
    assert.equal(w.store.s.verified.get(JANE_ID), false)
    assert.equal(w.mailer.sent.length, 0)
  }
})

test('license_claim: a failure in the sign-up address step is not an error and verifies nothing', async () => {
  const w = world()
  w.store.s.users.get(JANE_ID).email = 'jpublic@compass.com'
  w.make.store = () => ({ ...w.store, workEmailPass: async () => { throw new Error('boom') } })
  const real = console.error; console.error = () => {}
  let res
  try { res = await w.post({ action: 'license_claim', license_number: '10401234567' }) } finally { console.error = real }
  assert.deepEqual([res.code, res.body.ok, res.body.auto, res.body.verification.level], [200, true, null, 1])
})

// ---------------------------------------------------------------- work email
async function atLevelOne(w) {
  const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal(res.body.verification.level, 1)
}

test('work email: send a code, a wrong try, then the right code verifies', async () => {
  const w = world()
  await atLevelOne(w)
  const send = await w.post({ action: 'work_email_send', email: 'JPublic+x@Compass.com' })
  assert.deepEqual(send.body, { ok: true, sent_to: 'j***@compass.com', expires_in_seconds: 600, wait_seconds: 60 })
  const mail = w.mailer.sent[0]
  assert.equal(mail.to, 'jpublic@compass.com', 'the mailbox that is hashed is the mailbox that is mailed')
  assert.equal(mail.subject, 'Your Cuna confirmation code')
  assert.match(mail.text, /license ending 4567/)
  assert.match(mail.idempotencyKey, new RegExp('^verify-code-' + JANE_ID + '-[0-9a-f]{16}$'))
  const code = codeIn(mail)
  // The store never sees the code or the address, only keyed hashes.
  const saved = w.store.s.codes.get(JANE_ID)
  assert.match(saved.code_hash, /^[0-9a-f]{40}$/)
  assert.ok(!JSON.stringify([saved, w.store.s.events]).includes(code))
  assert.ok(!JSON.stringify([saved, w.store.s.events]).includes('jpublic'))

  const wrongCode = code === '000000' ? '000001' : '000000'
  const wrong = await w.post({ action: 'work_email_check', code: wrongCode })
  assert.deepEqual([wrong.body.ok, wrong.body.code, wrong.body.tries_left], [false, 'wrong', 4])
  assert.equal(wrong.body.message, 'That code did not match. You have 4 tries left.')
  for (const junk of ['12345', 'abcdef', '', '1234567']) {
    assert.equal((await w.post({ action: 'work_email_check', code: junk })).body.code, 'wrong', 'junk counts as a wrong try')
  }
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  assert.equal((await w.post({ action: 'work_email_check', code })).body.code, 'too_many', 'five wrong tries end the code')
  assert.equal(w.store.s.verified.get(JANE_ID), false)
})

test('work email: the right code verifies and emails the account address', async () => {
  const w = world()
  await atLevelOne(w)
  await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })
  const code = codeIn(w.mailer.sent[0])
  const res = await w.post({ action: 'work_email_check', code: Number(code) >= 100000 ? Number(code) : code })
  assert.equal(res.body.ok, true)
  assert.equal(res.body.verification.level, 2)
  assert.equal(res.body.verification.person_proof, 'work_email')
  assert.equal(w.store.s.verified.get(JANE_ID), true)
  assert.equal(w.mailer.sent[1].subject, 'You are verified on Cuna')
  assert.equal(w.mailer.sent[1].to, 'jane.reader@gmail.com')
  // The code is gone: it cannot be used twice.
  assert.equal((await w.post({ action: 'work_email_check', code })).body.code, 'no_code')
  assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })).body.code, 'not_l1')
})

test('work email: refusals before anything is sent', async () => {
  const w = world()
  assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })).body.code, 'not_l1')
  await atLevelOne(w)
  const cases = [
    ['nope', 'bad_email'], ['jpublic@gmail.com', 'free_mail'], ['jpublic@kw.com', 'free_mail'],
    ['jane@compass.com', 'surname'], ['info@compass.com', 'surname'], ['jpublic@corcoran.com', 'unknown_domain'],
  ]
  for (const [email, code] of cases) {
    const res = await w.post({ action: 'work_email_send', email })
    assert.deepEqual([res.code, res.body.ok, res.body.code], [200, false, code], email)
  }
  assert.equal(w.mailer.sent.length, 0)
  assert.equal(w.store.s.codes.size, 0)
})

test('work email: individual brokers and referral firms go to a person', async () => {
  for (const [row, code] of [
    [{ ...JANE_ROW, license_type: 'INDIVIDUAL BROKER' }, 'individual_broker'],
    [{ ...JANE_ROW, business_name: 'COMPASS REFERRAL LLC' }, 'referral'],
  ]) {
    const w = world({ rows: [row] })
    await atLevelOne(w)
    assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })).body.code, code)
    assert.equal(w.mailer.sent.length, 0)
  }
})

test('work email: wait, and a provider refusal is send_failed with the count kept', async () => {
  const w = world()
  await atLevelOne(w)
  w.mailer.fail = true
  assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })).body.code, 'send_failed')
  assert.equal(w.store.s.events.filter(e => e.kind === 'work_email' && e.result === 'sent').length, 1)
  w.mailer.fail = false
  assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })).body.code, 'wait')
})

test('work email: one address cannot verify two accounts, one license cannot verify two people', async () => {
  const w = world({ rows: [JANE_ROW, { ...JANE_ROW, license_number: '10407777777' }] })
  await atLevelOne(w)
  await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })
  await w.post({ action: 'work_email_check', code: codeIn(w.mailer.sent[0]) })
  assert.equal(w.store.s.verified.get(JANE_ID), true)

  // The other account claims the SAME license: told it is taken, no code.
  let res = await w.post({ action: 'license_claim', license_number: '10401234567' }, OTHER_ID)
  assert.equal(res.body.verification.taken, true)
  assert.equal((await w.post({ action: 'work_email_send', email: 'j.public@compass.com' }, OTHER_ID)).body.code, 'license_taken')
  // A different license, the same mailbox (with a +tag): refused.
  res = await w.post({ action: 'license_claim', license_number: '10407777777' }, OTHER_ID)
  assert.equal(res.body.verification.level, 1)
  assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic+two@compass.com' }, OTHER_ID)).body.code, 'address_used')
  assert.equal(w.store.s.verified.get(OTHER_ID), false)
})

test('work email flag off: both actions answer "off" and touch nothing', async () => {
  const w = world({ env: { ...ENV, POSTER_WORK_EMAIL_ENABLED: '' } })
  await atLevelOne(w)
  const before = w.store.s.calls.length
  assert.equal((await w.post({ action: 'work_email_send', email: 'jpublic@compass.com' })).body.code, 'off')
  assert.equal((await w.post({ action: 'work_email_check', code: '123456' })).body.code, 'off')
  assert.equal(w.store.s.calls.length - before, 2, 'only the two token checks')
})

// ---------------------------------------------------------------- review and admin
test('review_request: the admin is told, with no address of the person waiting', async () => {
  const w = world({ env: { ...ENV, VERIFY_ADMIN_EMAIL: 'reviews@hellocuna.com' } })
  assert.equal((await w.post({ action: 'review_request' })).body.code, 'no_license')
  await atLevelOne(w)
  const res = await w.post({ action: 'review_request' })
  assert.deepEqual(res.body, { ok: true, state: 'in_review' })
  const mail = w.mailer.sent[0]
  assert.equal(mail.to, 'reviews@hellocuna.com')
  assert.equal(mail.subject, 'Cuna: someone is waiting for review')
  assert.match(mail.text, /Jane Public/)
  assert.match(mail.text, /PUBLIC JANE Q/)
  assert.ok(!(mail.text + mail.html).includes('jane.reader'))
  assert.match(mail.idempotencyKey, new RegExp('^verify-review-' + JANE_ID + '-\\d+$'))
  assert.equal((await w.post({ action: 'review_request' })).body.code, 'already')
  assert.equal(w.mailer.sent.length, 1)
})

test('review_request: a lost admin email does not undo the request', async () => {
  const w = world()
  await atLevelOne(w)
  w.make.mailer = () => async () => { throw new Error('boom') }
  const real = console.error; console.error = () => {}
  let res
  try { res = await w.post({ action: 'review_request' }) } finally { console.error = real }
  assert.deepEqual(res.body, { ok: true, state: 'in_review' })
})

test('review_request: the notice counts everyone waiting, so a lost one is made up for', async () => {
  const w = world()
  await atLevelOne(w)
  await w.post({ action: 'review_request' })
  assert.equal(w.mailer.sent[0].subject, 'Cuna: someone is waiting for review', 'one waiting: the plain subject')
  assert.doesNotMatch(w.mailer.sent[0].text, /accounts are waiting/)
  assert.match(w.mailer.sent[0].text, /This person was told: we usually answer within 1 business day\./)
  // A second person asks. The notice names the whole queue and the first day.
  w.store.addUser('33333333-3333-4333-8333-333333333333', { name: 'Olive Owner', email: 'olive.owner@gmail.com', license_type: 'owner' })
  assert.equal((await w.post({ action: 'review_request' }, '33333333-3333-4333-8333-333333333333')).body.ok, true)
  const second = w.mailer.sent[1]
  assert.equal(second.subject, 'Cuna: 2 accounts are waiting for review')
  assert.match(second.text, /2 accounts are waiting for review in all\. The longest has waited since December 17\./)
  assert.match(second.text, /Account name: Olive Owner/)
  // Counts and a day only: neither person's address, and not the first person's name.
  assert.ok(!/gmail|olive\.owner|jane\.reader|Jane Public/.test(second.text + second.html))
})

test('review_request: the notice still goes when the queue cannot be counted, and a refused send is logged without a name', async () => {
  const w = world()
  await atLevelOne(w)
  w.store.waiting = async () => { throw new Error('boom') }
  w.mailer.fail = true
  const lines = []
  const real = console.error; console.error = (...a) => lines.push(a.join(' '))
  let res
  try { res = await w.post({ action: 'review_request' }) } finally { console.error = real }
  assert.deepEqual(res.body, { ok: true, state: 'in_review' }, 'the request stands')
  assert.equal(w.mailer.sent.length, 1, 'the notice was tried')
  assert.equal(w.mailer.sent[0].subject, 'Cuna: someone is waiting for review')
  assert.deepEqual(lines, ['Verify: review notice not sent: failed waiting: unknown'])
})

test('review_request: an owner gets a row and the queue', async () => {
  const w = world()
  w.store.s.users.get(JANE_ID).license_type = 'owner'
  assert.deepEqual((await w.post({ action: 'review_request' })).body, { ok: true, state: 'in_review' })
  assert.match(w.mailer.sent[0].text, /Owner or property manager/)
})

test('admin_decide: only an admin, and the id comes from the token', async () => {
  const w = world()
  await atLevelOne(w)
  await w.post({ action: 'review_request' })
  w.mailer.sent.length = 0
  const res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'approve', actor: ADMIN_ID, user: { id: ADMIN_ID } })
  assert.equal(res.code, 403)
  assert.equal(res.body.code, 'not_admin')
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  assert.equal(w.mailer.sent.length, 0)
})

test('admin_decide: approve verifies and emails; refuse needs a real reason and emails it', async () => {
  const w = world()
  await atLevelOne(w)
  await w.post({ action: 'review_request' })
  w.mailer.sent.length = 0

  for (const body of [{ profile_id: 'x', decision: 'approve' }, { profile_id: JANE_ID, decision: 'maybe' }, { decision: 'approve' }]) {
    assert.equal((await w.post({ action: 'admin_decide', ...body }, ADMIN_ID)).body.code, 'bad_request')
  }
  for (const reason of [undefined, '', 'because', 'toString']) {
    assert.equal((await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'refuse', reason }, ADMIN_ID)).body.code, 'bad_reason')
  }
  assert.equal((await w.post({ action: 'admin_decide', profile_id: OTHER_ID, decision: 'approve' }, ADMIN_ID)).body.code, 'no_check')
  assert.equal(w.store.s.calls.filter(c => c === 'adminDecide').length, 1)

  let res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'approve' }, ADMIN_ID)
  assert.deepEqual(res.body, { ok: true, result: 'approved', emailed: true })
  assert.equal(w.store.s.verified.get(JANE_ID), true)
  assert.equal(w.mailer.sent[0].to, 'jane.reader@gmail.com')
  assert.equal(w.mailer.sent[0].subject, 'You are verified on Cuna')

  res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'refuse', reason: 'name_mismatch' }, ADMIN_ID)
  assert.deepEqual(res.body, { ok: true, result: 'refused', emailed: true })
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  assert.equal(w.mailer.sent[1].subject, 'About your Cuna verification')
  assert.match(w.mailer.sent[1].text, /because the name on the account does not match the license\./)
  assert.match(w.mailer.sent[1].idempotencyKey, new RegExp('^verify-no-' + JANE_ID + '-\\d+$'))

  // Refused accounts cannot start again by themselves.
  assert.equal((await w.post({ action: 'license_claim', license_number: '10401234567' })).body.code, 'refused')
  assert.equal((await w.post({ action: 'review_request' })).body.code, 'refused')
})

test('admin_decide: the decision stands when the email cannot go out', async () => {
  const w = world()
  await atLevelOne(w)
  w.mailer.fail = true
  const res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'approve' }, ADMIN_ID)
  assert.deepEqual(res.body, { ok: true, result: 'approved', emailed: false })
  assert.equal(w.store.s.verified.get(JANE_ID), true)
})

test('admin_decide: approve on a refused account with no license only puts it back to the start', async () => {
  const w = world()
  // An account approved under the old flow, with no verification row yet.
  w.store.s.verified.set(JANE_ID, true)
  let res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'refuse', reason: 'no_answer' }, ADMIN_ID)
  assert.equal(res.body.result, 'refused')
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  const mails = w.mailer.sent.length

  res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'approve' }, ADMIN_ID)
  assert.deepEqual(res.body, { ok: true, result: 'reopened', emailed: false })
  // Nobody is verified by that, and no email says so.
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  assert.equal(w.mailer.sent.length, mails)
  // The person can check a license again.
  assert.equal((await w.post({ action: 'license_claim', license_number: '10401234567' })).body.ok, true)
})

test('an old-flow verified poster keeps publishing after a claim', async () => {
  const w = world()
  w.store.s.verified.set(JANE_ID, true)
  const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.ok(res.body.verification.l2_due_by)
  assert.equal(w.store.s.verified.get(JANE_ID), true)
})

// ---------------------------------------------------------------- shapes
test('verificationFromRow has exactly the keys of V', () => {
  assert.equal(verificationFromRow(null), null)
  const v = verificationFromRow({
    track: 'agent', level: 2, state: 'open', dos_license_number: '10401234567', dos_holder_name: 'PUBLIC JANE Q',
    dos_license_type: 'REAL ESTATE SALESPERSON', dos_business_name: 'COMPASS', dos_expires_on: '2027-05-01', name_match: true,
    person_proof: 'work_email', person_proved_at: '2026-12-17T15:00:00+00:00', proof_address_hash: 'secret', dos_business_key: 'COMPASS',
  })
  assert.deepEqual(v, {
    track: 'agent', level: 2, state: 'open', state_reason: null, license_tail: '4567', holder_name: 'PUBLIC JANE Q',
    license_type: 'REAL ESTATE SALESPERSON', business_name: 'COMPASS', expires_on: '2027-05-01', name_match: true,
    person_proof: 'work_email', proved_on: '2026-12-17', review_requested_at: null, l2_due_by: null, taken: false,
  })
})

// ---------------------------------------------------------------- the State lookup
test('the State lookup: one number, letters and digits only, a token when set, errors thrown', async () => {
  const seen = []
  const ok = (data) => async (url, init) => { seen.push({ url, init }); return { ok: true, json: async () => data } }
  const state = makeState({ SOCRATA_APP_TOKEN: 'tok' }, ok([JANE_ROW]))
  assert.deepEqual(await state.license('10401234567'), [JANE_ROW])
  assert.equal(seen[0].url, "https://data.ny.gov/resource/yg7h-zjbf.json?$where=upper(license_number)%3D'10401234567'&$limit=20")
  assert.equal(seen[0].init.headers['X-App-Token'], 'tok')
  assert.ok(seen[0].init.signal instanceof AbortSignal)
  await assert.rejects(() => state.license("1' or '1'='1"))
  assert.equal(seen.length, 1, 'a bad key is never sent')

  const plain = makeState({}, ok([]))
  await plain.license('10401234567')
  assert.equal('X-App-Token' in seen[1].init.headers, false)

  await assert.rejects(() => makeState({}, async () => ({ ok: false, status: 503 })).license('10401234567'))
  await assert.rejects(() => makeState({}, async () => { throw new Error('timeout') }).license('10401234567'))
  await assert.rejects(() => makeState({}, ok({ error: true })).license('10401234567'))

  const many = makeState({}, ok([]))
  await many.licenses(['10401234567', "bad'key", '10401234567', '1040-7777-777'])
  assert.equal(decodeURIComponent(seen.at(-1).url), "https://data.ny.gov/resource/yg7h-zjbf.json?$where=upper(license_number) in ('10401234567','10407777777')&$limit=5000")
  assert.deepEqual(await many.licenses(['nope']), [])
  assert.equal(await makeState({}, ok({ rowsUpdatedAt: 1765900000 })).version(), 1765900000)
  await assert.rejects(() => makeState({}, ok({})).version())
  assert.equal(await makeState({}, ok([{ count: '412345' }])).count(), 412345)
  await assert.rejects(() => makeState({}, ok([])).count())
})

// ---------------------------------------------------------------- review findings

test('review: a colleague at the firm is not verified as the license holder by typing the name backwards', async () => {
  // Sign-up address, no code.
  const w = world()
  Object.assign(w.store.s.users.get(JANE_ID), { name: 'Public Jane', email: 'janet.doe@compass.com' })
  const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal(res.body.result, 'matched')
  assert.equal(res.body.auto, null)
  assert.equal(res.body.auto_code, 'surname')
  assert.equal(res.body.verification.level, 1)
  assert.equal(w.store.s.verified.get(JANE_ID), false)
  assert.ok(!w.store.s.calls.includes('workEmailPass'))
  // The code path, after renaming the profile.
  const w2 = world()
  await w2.post({ action: 'license_claim', license_number: '10401234567' })
  w2.store.s.users.get(JANE_ID).name = 'Public Jane'
  const send = await w2.post({ action: 'work_email_send', email: 'janet.doe@compass.com' })
  assert.equal(send.body.code, 'surname')
  assert.equal(send.body.message, 'We could not match this address to your name. A person at Cuna can check you instead.')
  assert.equal(w2.mailer.sent.length, 0)
  assert.equal(w2.store.s.codes.size, 0)
})

test('review: the claim says why the sign-up address did not confirm the person', async () => {
  const cases = [
    ['jane@compass.com', {}, 'surname'],
    ['jpublic@corcoran.com', {}, 'unknown_domain'],
    ['jpublic@compass.com', { license_type: 'INDIVIDUAL BROKER' }, 'individual_broker'],
    // Free mail is the ordinary case: nothing to say, the agent types a work address next.
    ['jane.reader@gmail.com', {}, undefined],
  ]
  for (const [email, rowOver, code] of cases) {
    const w = world({ rows: [{ ...JANE_ROW, ...rowOver }] })
    w.store.s.users.get(JANE_ID).email = email
    const res = await w.post({ action: 'license_claim', license_number: '10401234567' })
    assert.equal(res.body.ok, true, email)
    assert.equal(res.body.auto, null, email)
    assert.equal(res.body.auto_code, code, email)
    assert.equal(res.body.auto_message, code ? VERIFY_MESSAGES[code] : undefined, email)
    assert.doesNotMatch(JSON.stringify(res.body), /@/, 'no address in the answer')
  }
  // Verified at once: nothing to explain.
  const ok = world()
  ok.store.s.users.get(JANE_ID).email = 'jpublic@compass.com'
  const res = await ok.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal(res.body.auto, 'work_email')
  assert.equal('auto_code' in res.body, false)
  // With the work-email flag off nothing is said either.
  const off = world({ env: { ...ENV, POSTER_WORK_EMAIL_ENABLED: 'false' } })
  off.store.s.users.get(JANE_ID).email = 'jane@compass.com'
  assert.equal('auto_code' in (await off.post({ action: 'license_claim', license_number: '10401234567' })).body, false)
})

test('review: the license on file cannot be swapped while a person at Cuna is looking', async () => {
  const OTHER_ROW = { ...JANE_ROW, license_number: '10407654321', license_holder_name: 'SOMEONE ELSE', business_name: 'CORCORAN' }
  const w = world({ rows: [JANE_ROW, OTHER_ROW] })
  await w.post({ action: 'license_claim', license_number: '10401234567' })
  assert.equal((await w.post({ action: 'review_request' })).body.ok, true)
  const asked = w.state.st.asked.length
  const swap = await w.post({ action: 'license_claim', license_number: '10407654321' })
  assert.deepEqual([swap.code, swap.body.ok, swap.body.code], [200, false, 'already'])
  assert.equal(swap.body.message, VERIFY_MESSAGES.already)
  // The State was not asked and the stored license is the one the admin saw.
  assert.equal(w.state.st.asked.length, asked)
  assert.equal(w.store.s.rows.get(JANE_ID).dos_license_number, '10401234567')
  const res = await w.post({ action: 'admin_decide', profile_id: JANE_ID, decision: 'approve' }, ADMIN_ID)
  assert.equal(res.body.result, 'approved')
  assert.equal(w.store.s.rows.get(JANE_ID).proof_license_key, '10401234567')
})

test('review: a license that is not listed yet says what to do next', () => {
  assert.match(VERIFY_MESSAGES.not_found, /Try again in a few days, or write to support@hellocuna\.com\.$/)
})
