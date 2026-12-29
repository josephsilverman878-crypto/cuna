// Phone verification and contact sharing: the decisions in api/_phone.js
// with a fake store and a fake provider (no network, no cost, no texts),
// and the pure rules in src/lib/phoneShare.js.
//   npm run test:phone
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  PHONE_MESSAGES, checkCode, estimateCost, normalizePhone, numberKey, phoneRules, phoneVerifyOn,
  removeNumber, sendCode, setNumber,
} from '../api/_phone.js'
import { makeProvider } from '../api/_phone-provider.js'
import { posterMayPublish, prettyPhone, resendLeft, shareOptions, shareSelection, tourPhone, tourMoveIn } from '../src/lib/phoneShare.js'
import { nyToday } from '../src/lib/nyTime.js'

const ENV = { LINK_SIGNING_SECRET: 'test-secret-for-phone-tests-0123456789', PHONE_VERIFY_ENABLED: 'true' }

// A store that counts the way 55-phone.sql does, in memory.
function fakeStore({ emailConfirmed = true, now = () => Date.now() } = {}) {
  const s = { numbers: new Map(), events: [], nextId: 1, emailConfirmed, now }
  const DAY = 86400000
  return {
    s,
    async phone(u) { return s.numbers.get(u) || null },
    async setNumber(u, e164, country) {
      const old = s.numbers.get(u)
      if (old && old.e164 === e164) return 'same'
      s.numbers.set(u, { e164, country, verified_at: null })
      return old ? 'changed' : 'set'
    },
    async removeNumber(u) { s.numbers.delete(u) },
    async beginSend(a) {
      const row = s.numbers.get(a.userId)
      if (!s.emailConfirmed) return 'email_unconfirmed'
      if (!row) return 'no_number'
      if (row.verified_at) return 'already_verified'
      const t = s.now()
      const sends = s.events.filter(e => e.kind === 'send' && ['sent', 'pending'].includes(e.result))
      if (sends.some(e => e.user_id === a.userId && t - e.at < a.waitSeconds * 1000)) return 'wait'
      if (sends.filter(e => e.number_key === a.key && t - e.at < 3600000).length >= a.perNumberHour) return 'number_limit'
      if (sends.filter(e => e.user_id === a.userId && t - e.at < DAY).length >= a.perAccountDay) return 'account_limit'
      const spent = s.events.filter(e => t - e.at < DAY).reduce((n, e) => n + (e.cost_estimate || 0), 0)
      if (spent + a.cost > a.dailyCap) {
        s.events.push({ id: s.nextId++, user_id: a.userId, number_key: a.key, country: a.country, channel: a.channel, kind: 'send', result: 'cap', cost_estimate: 0, at: t })
        return 'cap'
      }
      const id = s.nextId++
      s.events.push({ id, user_id: a.userId, number_key: a.key, country: a.country, channel: a.channel, kind: 'send', result: 'pending', cost_estimate: a.cost, at: t })
      return 'ok:' + id
    },
    async setEvent(id, fields) { Object.assign(s.events.find(e => e.id === id), fields) },
    async logEvent(row) { s.events.push({ id: s.nextId++, ...row, at: s.now() }) },
    async checkGate(a) {
      const t = s.now()
      const last = s.events.filter(e => e.kind === 'send' && e.result === 'sent' && e.user_id === a.userId && e.number_key === a.key).pop()
      if (!last) return 'no_code'
      if (t - last.at > a.expirySeconds * 1000) return 'expired'
      const wrong = s.events.filter(e => e.kind === 'check' && e.result === 'wrong' && e.user_id === a.userId && e.number_key === a.key && e.at >= last.at).length
      return wrong >= a.maxWrong ? 'too_many' : 'ok'
    },
    async finishVerify(u, e164, maxAccounts) {
      const row = s.numbers.get(u)
      if (!row || row.e164 !== e164) return 'changed'
      const others = [...s.numbers.entries()].filter(([id, r]) => id !== u && r.e164 === e164 && r.verified_at).length
      if (others >= maxAccounts) return 'too_many_accounts'
      row.verified_at = new Date(s.now()).toISOString()
      return 'ok'
    },
  }
}

// A provider that "sends" a known code and remembers what it was asked.
function fakeProvider({ code = '123456', startError = null, checkStatus = null } = {}) {
  const calls = []
  return {
    calls, name: 'fake', channels: ['sms', 'call', 'whatsapp'],
    async start(e164, channel) { calls.push(['start', e164, channel]); return startError ? { ok: false, error: startError } : { ok: true } },
    async check(e164, typed) { calls.push(['check', e164]); return { status: checkStatus || (typed === code ? 'approved' : 'wrong') } },
  }
}

const deps = (store, provider, env = ENV) => ({ store, provider, env })
async function withNumber(store, userId = 'u1', number = '(212) 555-0142', country = 'US') {
  const out = await setNumber({ userId, number, country }, { store })
  assert.equal(out.ok, true)
  return out
}

test('B2: numbers are validated and stored as E.164, for any country', () => {
  assert.deepEqual(normalizePhone('(212) 555-0142', 'US'), { e164: '+12125550142', country: 'US' })
  assert.deepEqual(normalizePhone('020 7946 0958', 'GB'), { e164: '+442079460958', country: 'GB' })
  assert.equal(normalizePhone('+91 98765 43210', 'US').e164, '+919876543210', 'a typed +code wins over the picker')
  assert.equal(normalizePhone('+91 98765 43210', 'US').country, 'IN')
  assert.equal(normalizePhone('0812 3456 7890', 'ID').e164, '+6281234567890')
  for (const bad of ['', '12345', 'call me', '212-555-0142 ext 4', '+1 212 555 01', '5'.repeat(40)]) {
    assert.equal(normalizePhone(bad, 'US'), null, bad)
  }
})

test('B2: verifying a US number marks it verified with a date', async () => {
  const store = fakeStore(), provider = fakeProvider()
  const set = await withNumber(store)
  assert.equal(set.e164, '+12125550142'); assert.equal(set.verified, false)
  const sent = await sendCode({ userId: 'u1', channel: 'sms' }, deps(store, provider))
  assert.equal(sent.ok, true); assert.equal(sent.channel, 'sms')
  const ok = await checkCode({ userId: 'u1', code: '123 456' }, deps(store, provider))
  assert.deepEqual(ok, { ok: true, verified: true })
  assert.match(store.s.numbers.get('u1').verified_at, /^\d{4}-\d\d-\d\dT/)
})

test('B2: a non-US number, and the call and WhatsApp fallbacks', async () => {
  for (const channel of ['call', 'whatsapp']) {
    const store = fakeStore(), provider = fakeProvider()
    await withNumber(store, 'u1', '020 7946 0958', 'GB')
    const sent = await sendCode({ userId: 'u1', channel }, deps(store, provider))
    assert.equal(sent.ok, true)
    assert.deepEqual(provider.calls[0], ['start', '+442079460958', channel])
    assert.equal(store.s.events[0].country, 'GB'); assert.equal(store.s.events[0].channel, channel)
  }
  const out = await sendCode({ userId: 'u1', channel: 'pigeon' }, deps(fakeStore(), fakeProvider()))
  assert.equal(out.code, 'channel')
})

test('B2: changing the number makes it unverified; removing it deletes it', async () => {
  const store = fakeStore(), provider = fakeProvider()
  await withNumber(store)
  await sendCode({ userId: 'u1' }, deps(store, provider))
  await checkCode({ userId: 'u1', code: '123456' }, deps(store, provider))
  const same = await setNumber({ userId: 'u1', number: '+1 212 555 0142', country: 'US' }, { store })
  assert.equal(same.state, 'same'); assert.equal(same.verified, true, 'saving the same number keeps it verified')
  const changed = await setNumber({ userId: 'u1', number: '(646) 555-0188', country: 'US' }, { store })
  assert.equal(changed.state, 'changed'); assert.equal(changed.verified, false)
  assert.equal(store.s.numbers.get('u1').verified_at, null)
  await removeNumber({ userId: 'u1' }, { store })
  assert.equal(await store.phone('u1'), null)
  assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).code, 'no_number')
})

test('B2: clear states for wrong code, expired code and too many attempts', async () => {
  let t = 1_700_000_000_000
  const store = fakeStore({ now: () => t }), provider = fakeProvider()
  await withNumber(store)
  assert.equal((await checkCode({ userId: 'u1', code: '123456' }, deps(store, provider))).code, 'no_code')
  await sendCode({ userId: 'u1' }, deps(store, provider))
  const wrong = await checkCode({ userId: 'u1', code: '000000' }, deps(store, provider))
  assert.equal(wrong.ok, false); assert.equal(wrong.code, 'wrong'); assert.equal(wrong.message, PHONE_MESSAGES.wrong)
  // Not digits: a wrong try, and the provider is not asked.
  const before = provider.calls.length
  assert.equal((await checkCode({ userId: 'u1', code: 'abc' }, deps(store, provider))).code, 'wrong')
  assert.equal(provider.calls.length, before)
  for (let i = 0; i < 3; i++) await checkCode({ userId: 'u1', code: '000000' }, deps(store, provider))
  // Five wrong tries: even the right code is refused now.
  const locked = await checkCode({ userId: 'u1', code: '123456' }, deps(store, provider))
  assert.equal(locked.code, 'too_many')
  assert.equal(store.s.numbers.get('u1').verified_at, null)
  // A new code works again; then it expires after ten minutes.
  t += 31_000
  assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).ok, true)
  t += 601_000
  assert.equal((await checkCode({ userId: 'u1', code: '123456' }, deps(store, provider))).code, 'expired')
  // The provider's own "expired" answer reads the same.
  t += 1000
  await sendCode({ userId: 'u1' }, deps(store, provider))
  const p2 = fakeProvider({ checkStatus: 'expired' })
  assert.equal((await checkCode({ userId: 'u1', code: '123456' }, deps(store, p2))).code, 'expired')
})

test('B2: a number that cannot get texts, and the provider being down', async () => {
  for (const [error, code] of [['cannot_receive', 'cannot_receive'], ['invalid_number', 'invalid_number'], ['provider_limit', 'provider_limit'], ['down', 'provider_down']]) {
    const store = fakeStore()
    await withNumber(store)
    const out = await sendCode({ userId: 'u1' }, deps(store, fakeProvider({ startError: error })))
    assert.equal(out.ok, false); assert.equal(out.code, code); assert.ok(out.message.length > 10)
    // A code that never left costs nothing and does not use up the limits.
    assert.equal(store.s.events[0].cost_estimate, 0); assert.equal(store.s.events[0].result, code)
    assert.equal((await sendCode({ userId: 'u1' }, deps(store, fakeProvider()))).ok, true)
  }
  const store = fakeStore(); await withNumber(store)
  await sendCode({ userId: 'u1' }, deps(store, fakeProvider()))
  assert.equal((await checkCode({ userId: 'u1', code: '123456' }, deps(store, fakeProvider({ checkStatus: 'down' })))).code, 'provider_down')
})

test('B3: no code without a confirmed email address', async () => {
  const store = fakeStore({ emailConfirmed: false }), provider = fakeProvider()
  await withNumber(store)
  const out = await sendCode({ userId: 'u1' }, deps(store, provider))
  assert.equal(out.code, 'email_unconfirmed')
  assert.equal(provider.calls.length, 0, 'nothing was sent')
})

test('B3: a short wait before "send again", 3 codes per number an hour, 5 per account a day', async () => {
  let t = 1_700_000_000_000
  const store = fakeStore({ now: () => t }), provider = fakeProvider()
  await withNumber(store)
  assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).ok, true)
  const soon = await sendCode({ userId: 'u1' }, deps(store, provider))
  assert.equal(soon.code, 'wait'); assert.equal(soon.waitSeconds, 30)
  t += 31_000; assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).ok, true)
  t += 31_000; assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).ok, true)
  t += 31_000
  assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).code, 'number_limit')
  assert.equal(provider.calls.filter(c => c[0] === 'start').length, 3)
  // Other numbers on the same account: the account's daily limit of 5.
  await setNumber({ userId: 'u1', number: '(646) 555-0188', country: 'US' }, { store })
  assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).ok, true)
  t += 31_000; assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).ok, true)
  t += 31_000
  await setNumber({ userId: 'u1', number: '(718) 555-0111', country: 'US' }, { store })
  assert.equal((await sendCode({ userId: 'u1' }, deps(store, provider))).code, 'account_limit')
  // The limits come from the environment.
  const r = phoneRules({ PHONE_CODES_PER_NUMBER_HOUR: '2', PHONE_CODES_PER_ACCOUNT_DAY: '9', PHONE_MAX_WRONG_ATTEMPTS: '3', PHONE_RESEND_WAIT_SECONDS: '45', PHONE_MAX_ACCOUNTS_PER_NUMBER: '1', PHONE_DAILY_COST_CAP: '12.5' })
  assert.deepEqual([r.perNumberHour, r.perAccountDay, r.maxWrong, r.waitSeconds, r.maxAccounts, r.dailyCap], [2, 9, 3, 45, 1, 12.5])
  const d = phoneRules({})
  assert.deepEqual([d.perNumberHour, d.perAccountDay, d.maxWrong, d.maxAccounts, d.dailyCap], [3, 5, 5, 2, 5])
})

test('B3: one number can be verified on at most 2 accounts', async () => {
  const store = fakeStore(), provider = fakeProvider()
  let t = 1_700_000_000_000; store.s.now = () => t
  for (const u of ['a', 'b', 'c']) {
    t += 3_700_000   // an hour apart, so the per-number limit is not what stops it
    await withNumber(store, u)
    assert.equal((await sendCode({ userId: u }, deps(store, provider))).ok, true)
    const out = await checkCode({ userId: u, code: '123456' }, deps(store, provider))
    if (u === 'c') { assert.equal(out.ok, false); assert.equal(out.code, 'too_many_accounts') } else assert.equal(out.ok, true)
  }
  assert.equal(store.s.numbers.get('c').verified_at, null)
})

test('B3: the daily cost cap stops sending with a friendly message, and is recorded', async () => {
  const store = fakeStore(), provider = fakeProvider()
  await withNumber(store, 'u1', '0812 3456 7890', 'ID')
  const env = { ...ENV, PHONE_DAILY_COST_CAP: '0.4' }
  const out = await sendCode({ userId: 'u1' }, deps(store, provider, env))
  assert.equal(out.ok, false); assert.equal(out.code, 'cap')
  assert.match(out.message, /try again tomorrow/i)
  assert.equal(provider.calls.length, 0)
  assert.equal(store.s.events.filter(e => e.result === 'cap').length, 1, 'the admin panel can flag it')
  assert.equal(estimateCost('US', 'sms'), 0.0583)
  assert.ok(estimateCost('ID', 'sms') > 0.4)
  assert.ok(estimateCost('ZZ', 'sms') >= 0.2, 'unknown countries are assumed expensive')
})

test('B3: neither the code nor the full number is stored in the events', async () => {
  const store = fakeStore(), provider = fakeProvider()
  await withNumber(store)
  await sendCode({ userId: 'u1' }, deps(store, provider))
  await checkCode({ userId: 'u1', code: '654321' }, deps(store, provider))
  await checkCode({ userId: 'u1', code: '123456' }, deps(store, provider))
  const dump = JSON.stringify(store.s.events)
  assert.ok(!dump.includes('2125550142') && !dump.includes('123456') && !dump.includes('654321'), dump)
  for (const e of store.s.events) {
    assert.deepEqual(Object.keys(e).sort(), ['at', 'channel', 'cost_estimate', 'country', 'id', 'kind', 'number_key', 'result', 'user_id'])
  }
  const key = numberKey('+12125550142', ENV)
  assert.match(key, /^[0-9a-f]{40}$/)
  assert.notEqual(key, numberKey('+12125550143', ENV))
  assert.equal(numberKey('+12125550142', {}), null, 'no secret, no key: verification refuses to run')
  // The server code has no console call that could carry a number or a code.
  for (const f of ['api/_phone.js', 'api/_phone-provider.js']) {
    assert.ok(!/console\.(log|info|debug|warn)/.test(readFileSync(new URL('../' + f, import.meta.url), 'utf8')), f)
  }
})

test('B1: the flag, and the Twilio adapter behind it (fake fetch, no network)', async () => {
  assert.equal(phoneVerifyOn({}), false)
  assert.equal(phoneVerifyOn({ PHONE_VERIFY_ENABLED: 'true' }), true)
  assert.equal(makeProvider({}), null, 'no keys, no provider')
  const seen = []
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
  let next = reply(201, { status: 'pending' })
  const fetchImpl = async (url, opts) => { seen.push({ url, body: String(opts.body), auth: opts.headers.Authorization }); return next }
  const p = makeProvider({ TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'tok', TWILIO_VERIFY_SERVICE_SID: 'VAtest' }, fetchImpl)
  assert.deepEqual(p.channels, ['sms', 'call', 'whatsapp'])
  assert.deepEqual(await p.start('+12125550142', 'sms'), { ok: true })
  assert.match(seen[0].url, /verify\.twilio\.com\/v2\/Services\/VAtest\/Verifications$/)
  assert.match(seen[0].body, /Channel=sms/); assert.match(seen[0].auth, /^Basic /)
  next = reply(400, { code: 60205 }); assert.equal((await p.start('+12125550142', 'sms')).error, 'cannot_receive')
  next = reply(429, { code: 60203 }); assert.equal((await p.start('+12125550142', 'sms')).error, 'provider_limit')
  next = reply(500, {}); assert.equal((await p.start('+12125550142', 'sms')).error, 'down')
  next = reply(200, { status: 'approved' }); assert.equal((await p.check('+12125550142', '123456')).status, 'approved')
  next = reply(200, { status: 'pending' }); assert.equal((await p.check('+12125550142', '000000')).status, 'wrong')
  next = reply(404, { code: 20404 }); assert.equal((await p.check('+12125550142', '123456')).status, 'expired')
  next = reply(429, { code: 60202 }); assert.equal((await p.check('+12125550142', '123456')).status, 'too_many')
})

test('B4: the share card offers the phone only when it is verified, and sends only what is ticked', () => {
  const verified = { e164: '+12125550142', verified_at: '2026-12-08T00:00:00Z' }
  const unverified = { e164: '+12125550142', verified_at: null }
  const email = 'renter@example.com'
  assert.deepEqual(shareOptions({ phoneRow: verified, email }), { phone: '+12125550142', phoneReason: null, email })
  assert.equal(shareOptions({ phoneRow: unverified, email }).phone, null)
  assert.equal(shareOptions({ phoneRow: unverified, email }).phoneReason, 'unverified')
  assert.equal(shareOptions({ phoneRow: null, email }).phoneReason, 'none')
  // Nothing ticked: nothing can be sent.
  assert.equal(shareSelection({ phoneRow: verified, email, wantPhone: false, wantEmail: false }).canSend, false)
  assert.deepEqual(shareSelection({ phoneRow: verified, email, wantPhone: true, wantEmail: false }).lines, ['Phone: +12125550142'])
  assert.deepEqual(shareSelection({ phoneRow: verified, email, wantPhone: true, wantEmail: true }).lines, ['Phone: +12125550142', 'Email: renter@example.com'])
  // Ticking an unverified phone sends no phone.
  const s = shareSelection({ phoneRow: unverified, email, wantPhone: true, wantEmail: true })
  assert.equal(s.phone, false); assert.deepEqual(s.lines, ['Email: renter@example.com'])
  assert.equal(shareSelection({ phoneRow: unverified, email, wantPhone: true, wantEmail: false }).canSend, false)
})

test('B4: a tour request carries the phone only when the switch is on and the number is verified', () => {
  const verified = { e164: '+12125550142', verified_at: '2026-12-08T00:00:00Z' }
  const base = { verifyOn: true, profilePhone: '212-555-0142' }
  assert.deepEqual(tourPhone({ ...base, showPhone: true, phoneRow: verified }), { phone: '+12125550142', note: null })
  const un = tourPhone({ ...base, showPhone: true, phoneRow: { e164: '+12125550142', verified_at: null } })
  assert.equal(un.phone, null); assert.match(un.note, /not verified/)
  assert.equal(tourPhone({ ...base, showPhone: true, phoneRow: null }).phone, null, 'the old unverified profile phone is not sent')
  assert.equal(tourPhone({ ...base, showPhone: true, phoneRow: undefined }).phone, null, 'still loading: nothing shared')
  // Switch off, or not exactly true: nothing, and no note.
  for (const showPhone of [false, null, undefined, 'true', 1]) {
    assert.deepEqual(tourPhone({ ...base, showPhone, phoneRow: verified }), { phone: null, note: null })
  }
  // Phone verification off: exactly the old behaviour.
  assert.deepEqual(tourPhone({ verifyOn: false, showPhone: true, profilePhone: '212-555-0142', phoneRow: null }), { phone: '212-555-0142', note: null })
})

test('a tour request never carries a move-in date that has passed', () => {
  const today = '2026-12-29'
  // On, and today or later: shared as saved.
  assert.deepEqual(tourMoveIn({ showMoveIn: true, moveInDate: '2027-02-01', today }), { date: '2027-02-01', past: false })
  assert.deepEqual(tourMoveIn({ showMoveIn: true, moveInDate: today, today }), { date: today, past: false })
  // A date already gone is treated as not set, and the form can say why.
  assert.deepEqual(tourMoveIn({ showMoveIn: true, moveInDate: '2026-08-01', today }), { date: null, past: true })
  assert.deepEqual(tourMoveIn({ showMoveIn: true, moveInDate: '2026-12-28', today }), { date: null, past: true })
  assert.deepEqual(tourMoveIn({ showMoveIn: true, moveInDate: '2026-08-01T00:00:00Z', today }), { date: null, past: true })
  // Fails closed: the switch off or not a boolean, no date, an unreadable date, no "today".
  for (const showMoveIn of [false, null, undefined, 'true', 1]) {
    assert.deepEqual(tourMoveIn({ showMoveIn, moveInDate: '2027-02-01', today }), { date: null, past: false })
  }
  for (const moveInDate of [null, undefined, '', 'soon', '8/1/2027']) {
    assert.deepEqual(tourMoveIn({ showMoveIn: true, moveInDate, today }), { date: null, past: false })
  }
  for (const t of [undefined, '', 'today']) assert.equal(tourMoveIn({ showMoveIn: true, moveInDate: '2027-02-01', today: t }).date, null)
  // "Today" is New York's date, whatever the clock of the computer.
  assert.equal(nyToday(new Date('2026-12-30T03:30:00Z')), '2026-12-29')
  assert.equal(nyToday(new Date('2026-12-30T05:00:00Z')), '2026-12-30')
  assert.equal(nyToday(new Date('2026-07-01T03:59:00Z')), '2026-06-30')
  // RequestTour.jsx builds the payload from this rule, in its one place, and the
  // form's row and the inquiries row both read that same object.
  const form = readFileSync(new URL('../src/components/RequestTour.jsx', import.meta.url), 'utf8')
  assert.match(form, /const moveIn = tourMoveIn\(\{ showMoveIn: rp\.show_move_in, moveInDate: rp\.move_in_date, today: nyToday\(\) \}\)\.date\n\s+if \(moveIn\) shared\.moveInDate = moveIn/)
  assert.ok(!form.includes('shared.moveInDate = rp.move_in_date'))
  assert.equal((form.match(/shared\.moveInDate = /g) || []).length, 1)
  assert.match(form, /shared_move_in_date: shared\.moveInDate \|\| null/)
  // The server only renders what it is handed: no date filtering there.
  assert.ok(!readFileSync(new URL('../api/send-inquiry.js', import.meta.url), 'utf8').includes('nyToday'))
})

test('B4: POSTER_PHONE_REQUIRED, the small helpers, and no verified-phone label for other people', () => {
  assert.equal(posterMayPublish({ required: false, phoneRow: null }), true)
  assert.equal(posterMayPublish({ required: true, phoneRow: null }), false)
  assert.equal(posterMayPublish({ required: true, phoneRow: { e164: '+12125550142', verified_at: null } }), false)
  assert.equal(posterMayPublish({ required: true, phoneRow: { e164: '+12125550142', verified_at: '2026-12-08T00:00:00Z' } }), true)
  assert.equal(prettyPhone('+12125550142'), '+1 (212) 555-0142')
  assert.equal(prettyPhone('+442079460958'), '+442079460958')
  assert.equal(resendLeft(1000, 30, 11_000), 20); assert.equal(resendLeft(1000, 30, 40_000), 0); assert.equal(resendLeft(null, 30), 0)
  // Only the owner's own phone card and the admin counts may say "verified"
  // about a phone. The inbox, agent page, listing and feed read no phone row
  // of another person: phone_numbers is read in src/lib/phone.js only, and
  // always filtered to the signed-in person's own id.
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
  const lib = read('src/lib/phone.js')
  assert.equal((lib.match(/from\('phone_numbers'\)/g) || []).length, 1)
  assert.match(lib, /from\('phone_numbers'\)\.select\([^)]*\)\.eq\('user_id', userId\)/)
  for (const f of ['src/pages/Inbox.jsx', 'src/components/inbox/Thread.jsx', 'src/components/inbox/ShareContact.jsx', 'src/pages/AgentPage.jsx', 'src/pages/ListingDetail.jsx', 'src/pages/Feed.jsx', 'src/components/MessageButton.jsx', 'src/components/RequestTour.jsx']) {
    const src = read(f)
    assert.ok(!src.includes("from('phone_numbers')"), f)
    assert.ok(!/phone (is )?verified|verified phone|Phone verified/i.test(src), f + ' must not label a phone as verified')
  }
  // The share goes through the database function with two ticks, never the values.
  assert.match(lib, /rpc\('share_contact', \{ p_conversation: conversationId, p_phone: !!phone, p_email: !!email \}\)/)
})
