// Messaging: the server pieces, with a fake store, a fake mailer and a fake
// clock. No network, no database, no email.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  ATTACHMENT_LINE, COMPANY_FOOTER, bareEmail, batchRules, bedsLabel, checkUnsubscribe, fromLine, htmlToText,
  messageSubject, parseReplyAddress, recipientFor, renderMessageEmail, replyAddress, replyByEmailOn, stripQuotedReply, threadHeaders,
  unsubscribeUrl, verifyWebhook,
} from '../api/_messaging.js'
import { QUEUE_CHANGES_PER_HOUR, cancelPending, makeMailer, queueNotification } from '../api/_messaging-store.js'
import { handleInbound, isAutomatic, noteKey } from '../api/inbound-email.js'
import { cleanReply } from '../api/_reply-clean.js'
import { leadSubjectV2 } from '../api/_lead-email.js'

const CONV = '11111111-2222-4333-8444-555555555555'
const RENTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const POSTER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const RENTER_EMAIL = 'rae@example.com'
const POSTER_EMAIL = 'pat@brokerage.example'
const ENV = {
  MESSAGING_ENABLED: 'true', MESSAGING_REPLY_BY_EMAIL: 'true', MESSAGING_INBOUND_DOMAIN: 'leads.hellocuna.com',
  LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret', VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com',
}
const DIRECT = { ...ENV, MESSAGING_REPLY_BY_EMAIL: 'false' }
const T0 = Date.parse('2026-12-08T15:00:00Z')
const SEC = 1000
const MIN = 60 * SEC

// A small world: one conversation, its messages, who read what, the batch
// rows, the mail handed to the provider, and a clock the test moves.
function world({ env = ENV, cancelWorks = true, sendWorks = true } = {}) {
  const w = {
    t: T0, env,
    conv: { id: CONV, listing_id: 'l1', renter_id: RENTER, poster_id: POSTER, renter_blocked_at: null, poster_blocked_at: null, created_at: new Date(T0).toISOString() },
    listing: { id: 'l1', address: '12 Example St #3', bedrooms: 2, price: 3400, listing_type: 'rental', status: 'active' },
    messages: [], reads: new Map(), batches: [], optedOut: new Set(), mails: [], cancelled: [], delivered: [], keys: [],
  }
  const iso = (ms) => new Date(ms).toISOString()
  const now = () => w.t
  w.now = now
  w.store = {
    async conversation(id) { return id === CONV ? w.conv : null },
    async listing() { return w.listing },
    async profile(id) {
      return id === RENTER ? { id, name: 'Rae Renter', email: RENTER_EMAIL } : { id, name: 'Pat Poster', email: POSTER_EMAIL }
    },
    async profileIdByEmail(email) { return email === POSTER_EMAIL ? POSTER : email === RENTER_EMAIL ? RENTER : null },
    async optedOut(id) { return w.optedOut.has(id) },
    async optOut(id) { w.optedOut.add(id) },
    async deliverReply(conv, sender, body, emailId) {
      if (w.delivered.some(d => d.emailId === emailId)) return w.delivered.find(d => d.emailId === emailId).id
      const id = 'm' + (w.messages.length + 1)
      w.messages.push({ id, conversation_id: conv, sender_id: sender, body, created_at: iso(w.t) })
      w.delivered.push({ id, conv, sender, body, emailId })
      return id
    },
    async lastReadAt(conv, user) { return w.reads.get(user) || null },
    async messagesAfter(conv, sender, after) {
      return w.messages.filter(m => m.sender_id === sender && (!after || Date.parse(m.created_at) > Date.parse(after)))
        .map(m => ({ id: m.id, body: m.body, created_at: m.created_at }))
    },
    async pendingBatch(conv, user) { return w.batches.find(b => b.recipient_id === user && b.status === 'pending') || null },
    async pendingBatchesFor(user) { return w.batches.filter(b => b.recipient_id === user && b.status === 'pending') },
    async sentBatches(conv, user, limit = 12) {
      return w.batches.filter(b => b.recipient_id === user && b.status === 'sent')
        .sort((a, b) => Date.parse(b.scheduled_for) - Date.parse(a.scheduled_for)).slice(0, limit)
    },
    async insertBatch(row) {
      if (w.batches.some(b => b.recipient_id === row.recipient_id && b.status === 'pending')) return null
      const n = String(w.batches.length + 1).padStart(12, '0')
      const b = { id: `cccccccc-cccc-4ccc-8ccc-${n}`, status: 'pending', provider_email_id: null, created_at: iso(w.t), ...row }
      w.batches.push(b)
      return b
    },
    async closeBatch(id, status, reason) {
      const b = w.batches.find(x => x.id === id && x.status === 'pending')
      if (!b) return null
      Object.assign(b, { status, reason: reason || null })
      return { id }
    },
    async setBatch(id, fields) { const b = w.batches.find(x => x.id === id); Object.assign(b, fields); return { id } },
    async batchesSince(conv, user, since) { return w.batches.filter(b => b.recipient_id === user && Date.parse(b.created_at) > Date.parse(since)).length },
  }
  w.mail = {
    // keys: the do-not-send-twice key each email was handed over with, or null.
    async send(payload, opts) {
      w.keys.push(opts?.idempotencyKey || null)
      if (!sendWorks) return { ok: false, id: null }
      const id = 're_' + (w.mails.length + 1)
      w.mails.push({ id, handedAt: w.t, ...payload })
      return { ok: true, id }
    },
    async cancel(id) { if (cancelWorks) w.cancelled.push(id); return cancelWorks },
  }
  const deps = () => ({ store: w.store, mail: w.mail, env: w.env, now, sleep: async () => {} })
  // What the app does when a person sends: save, then tell the server.
  w.say = async (sender, body) => {
    w.messages.push({ id: 'm' + (w.messages.length + 1), conversation_id: CONV, sender_id: sender, body, created_at: iso(w.t) })
    await cancelPending({ userId: sender, conversationId: CONV, reason: 'read' }, deps())
    return queueNotification({ conversationId: CONV, recipientId: sender === RENTER ? POSTER : RENTER }, deps())
  }
  // What the app does when a person opens the conversation.
  w.read = async (user) => {
    w.reads.set(user, iso(w.t))
    return cancelPending({ userId: user, conversationId: CONV, reason: 'read' }, deps())
  }
  w.wait = (ms) => { w.t += ms }
  // The emails that really reach an inbox by now: sent at once, or scheduled,
  // not cancelled, and due.
  w.inbox = () => w.mails.filter(m => !w.cancelled.includes(m.id) && (!m.scheduled_at || Date.parse(m.scheduled_at) <= w.t))
  w.inbound = (over = {}, extra = {}) => handleInbound(
    { type: 'email.received', data: { email_id: 'em_123456', from: `Pat Poster <${POSTER_EMAIL}>`, to: [replyAddress(CONV, 'poster', w.env)], ...over } },
    { store: w.store, mail: w.mail, env: w.env, now, fetchEmail: extra.fetchEmail || emailBody },
  )
  return w
}
const emailBody = async () => ({ text: 'Yes it is.\n\nOn Mon Cuna <team@hellocuna.com> wrote:\n> Is it still available?', headers: {} })
const order = (text, parts) => parts.map(p => text.indexOf(p))

// ---------------------------------------------------------------- one email for a burst
test('three messages within a minute produce exactly one email with all three, in order, each with its time', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(20 * SEC); await w.say(RENTER, 'I can see it this weekend.')
  w.wait(20 * SEC); const last = await w.say(RENTER, 'Does it allow a cat?')
  assert.equal(last.queued, true)
  assert.equal(last.count, 3)
  // Nothing has gone out yet: the email waits for two quiet minutes.
  assert.equal(w.inbox().length, 0)
  w.wait(2 * MIN - SEC); assert.equal(w.inbox().length, 0)
  w.wait(2 * SEC)
  const got = w.inbox()
  assert.equal(got.length, 1)
  assert.deepEqual(got[0].to, [POSTER_EMAIL])
  for (const part of [got[0].html, got[0].text]) {
    const at = order(part, ['Is it still available?', 'I can see it this weekend.', 'Does it allow a cat?'])
    assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2])
    assert.equal(part.split('10:00 AM').length - 1, 3) // New York time, once per message
  }
  w.wait(30 * MIN)
  assert.equal(w.inbox().length, 1)
  assert.equal(w.cancelled.length, 2) // the two earlier scheduled emails were withdrawn
})

test('the email goes out five minutes after the first message even if the sender keeps typing', async () => {
  const w = world()
  for (let i = 0; i < 6; i++) { await w.say(RENTER, 'line ' + i); w.wait(55 * SEC) } // a message every 55 s
  // 5 min 30 s in: the ceiling passed at 5 min.
  const got = w.inbox()
  assert.equal(got.length, 1)
  assert.equal(Date.parse(got[0].scheduled_at), T0 + 5 * MIN)
  assert.ok(got[0].text.includes('line 5'))
  assert.deepEqual(batchRules({ MESSAGING_BATCH_QUIET_SECONDS: '30', MESSAGING_BATCH_CEILING_SECONDS: '90', MESSAGING_EMAILS_PER_HOUR: '3' }),
    { quietMs: 30000, ceilingMs: 90000, perHour: 3 })
  assert.deepEqual(batchRules({}), { quietMs: 120000, ceilingMs: 300000, perHour: 6 })
})

test('a message ten minutes later produces a second email in the same thread', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(10 * MIN)
  await w.say(RENTER, 'Still interested.')
  w.wait(3 * MIN)
  const got = w.inbox()
  assert.equal(got.length, 2)
  assert.equal(got[0].subject, got[1].subject)
  assert.ok(got[1].text.includes('Still interested.'))
  assert.ok(!got[1].text.includes('Is it still available?')) // already emailed
  const [a, b] = got.map(m => m.headers)
  assert.match(a['Message-ID'], /^<b\.[0-9a-f]+@leads\.hellocuna\.com>$/)
  assert.notEqual(a['Message-ID'], b['Message-ID'])
  assert.equal(b['In-Reply-To'], a['Message-ID'])
  const root = a['In-Reply-To']
  assert.match(root, /^<c\.[0-9a-f]+\.p@leads\.hellocuna\.com>$/)
  assert.equal(a.References, root)
  assert.equal(b.References, `${root} ${a['Message-ID']}`)
  // The renter's thread has its own root.
  assert.notEqual(threadHeaders({ conversationId: CONV, side: 'renter', batchId: 'x' }, ENV)['In-Reply-To'], root)
})

test('a message read on Cuna before the email is due produces no email', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(30 * SEC)
  const out = await w.read(POSTER)
  assert.equal(out.cancelled, 1)
  w.wait(30 * MIN)
  assert.equal(w.inbox().length, 0)
  // A later message is emailed alone: the read one is not repeated.
  await w.say(RENTER, 'Thanks!')
  w.wait(3 * MIN)
  assert.equal(w.inbox().length, 1)
  assert.ok(!w.inbox()[0].text.includes('Is it still available?'))
})

test('if the provider cannot withdraw an email, its messages count as emailed and are not sent twice', async () => {
  const w = world({ cancelWorks: false })
  await w.say(RENTER, 'one')
  w.wait(30 * SEC)
  await w.say(RENTER, 'two')
  w.wait(10 * MIN)
  const got = w.inbox()
  assert.equal(got.length, 2)
  // whole words: the footer of every email says "someone wrote to you"
  assert.ok(/\bone\b/.test(got[0].text) && !/\btwo\b/.test(got[0].text))
  assert.ok(/\btwo\b/.test(got[1].text) && !/\bone\b/.test(got[1].text))
})

test('a cancel the provider never answers counts as "not withdrawn": the row never says cancelled while the email may still go out', async () => {
  // The real mailer's cancel() throws when its time limit runs out or the
  // connection drops. The batch was already marked cancelled by then.
  const real = console.error
  const logged = []
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const timeout = Object.assign(new Error('Resend did not answer in 10000 ms'), { code: 'timeout' })
    for (const failure of [timeout, new Error(`connect ECONNRESET for ${POSTER_EMAIL}`)]) {
      // A new message supersedes the waiting email.
      const w = world()
      w.mail.cancel = async () => { throw failure }
      await w.say(RENTER, 'one')
      w.wait(30 * SEC)
      const second = await w.say(RENTER, 'two')
      assert.deepEqual([second.queued, second.count], [true, 1], 'only the new message is queued')
      assert.deepEqual(w.batches.map(b => [b.status, b.reason || null]), [['sent', 'cancel_failed'], ['pending', null]])
      w.wait(10 * MIN)
      const got = w.inbox()
      assert.equal(got.length, 2)
      assert.ok(/\bone\b/.test(got[0].text) && !/\btwo\b/.test(got[0].text))
      assert.ok(/\btwo\b/.test(got[1].text) && !/\bone\b/.test(got[1].text), 'not sent a second time')

      // The person switches message emails off (or reads, or blocks): the call
      // does not throw, and the row is honest about the email.
      const v = world()
      v.mail.cancel = async () => { throw failure }
      await v.say(RENTER, 'one')
      const out = await cancelPending({ userId: POSTER, reason: 'opted_out' }, { store: v.store, mail: v.mail, now: v.now })
      assert.equal(out.cancelled, 0)
      assert.deepEqual(v.batches.map(b => [b.status, b.reason]), [['sent', 'cancel_failed']])
    }
  } finally { console.error = real }
  // The log names the kind of failure and nothing from the error itself.
  assert.deepEqual([...new Set(logged)], ['Cancelling a scheduled message email got no answer: timeout', 'Cancelling a scheduled message email got no answer: no_answer'])
  // A cancel that answers anything but a plain yes is "not withdrawn" too.
  const odd = world()
  odd.mail.cancel = async () => undefined
  await odd.say(RENTER, 'one')
  assert.equal((await cancelPending({ userId: POSTER, reason: 'read' }, { store: odd.store, mail: odd.mail, now: odd.now })).cancelled, 0)
  assert.equal(odd.batches[0].reason, 'cancel_failed')
})

test('the seventh email in an hour is held, and its messages go out with the next one', async () => {
  const w = world()
  for (let i = 1; i <= 6; i++) { await w.say(RENTER, 'burst ' + i); w.wait(5 * MIN) }
  assert.equal(w.inbox().length, 6) // 30 minutes in
  const seventh = await w.say(RENTER, 'burst 7')
  assert.equal(seventh.queued, true)
  assert.equal(seventh.held, true)
  assert.equal(w.messages.length, 7) // saved and visible on Cuna all the same
  w.wait(10 * MIN)
  const eighth = await w.say(RENTER, 'burst 8')
  assert.equal(eighth.held, true)
  assert.equal(eighth.count, 2)
  w.wait(15 * MIN) // 55 minutes in
  assert.equal(w.inbox().length, 6)
  w.wait(10 * MIN) // an hour after the first email went out
  const got = w.inbox()
  assert.equal(got.length, 7)
  assert.ok(got[6].text.includes('burst 7') && got[6].text.includes('burst 8'))
  assert.ok(Date.parse(got[6].scheduled_at) >= Date.parse(got[0].scheduled_at) + 60 * MIN)
  // Never more than six in any hour.
  const times = got.map(m => Date.parse(m.scheduled_at || new Date(m.handedAt).toISOString()))
  for (const t of times) assert.ok(times.filter(x => x > t - 60 * MIN && x <= t).length <= 6)
})

// ---------------------------------------------------------------- calls that change nothing
// What /api/messages does for { action: 'notify' }, without a new message.
const notifyAgain = (w, recipientId = POSTER) => queueNotification({ conversationId: CONV, recipientId }, { store: w.store, mail: w.mail, env: w.env, now: w.now, sleep: async () => {} })
const closedCall = async (w) => {
  for (const userId of [RENTER, POSTER]) await cancelPending({ userId, conversationId: CONV, reason: 'closed' }, { store: w.store, mail: w.mail, now: w.now })
}
function hush() {
  const logged = []
  const real = console.error
  console.error = (...a) => logged.push(a.join(' '))
  return { logged, restore() { console.error = real } }
}

test('"notify" again for a message whose email is already waiting does nothing at the email provider', async () => {
  const w = world()
  const first = await w.say(RENTER, 'Is it still available?')
  assert.equal(first.kept, undefined)
  // A script calling the route five hundred times.
  for (let i = 0; i < 500; i++) {
    const out = await notifyAgain(w)
    assert.deepEqual(out, { queued: true, reason: null, kept: true, toSide: 'poster', immediate: false, held: false, count: 1, sendAt: first.sendAt })
  }
  assert.equal(w.mails.length, 1) // one send in all
  assert.equal(w.cancelled.length, 0) // and not one cancel
  assert.equal(w.batches.length, 1)
  // It still goes out when it was due, with the message in it.
  w.wait(2 * MIN + SEC)
  assert.equal(w.inbox().length, 1)
  assert.ok(w.inbox()[0].text.includes('Is it still available?'))
  // Once it has gone there is nothing left to send, as before.
  assert.equal((await notifyAgain(w)).reason, 'nothing_unsent')
  assert.equal(w.mails.length, 1)
})

test('the waiting email is still replaced or withdrawn whenever something really changed', async () => {
  // A new message: one cancel, one new email holding both.
  let w = world()
  await w.say(RENTER, 'one')
  w.wait(20 * SEC)
  const two = await w.say(RENTER, 'two')
  assert.deepEqual([two.queued, two.kept, two.count], [true, undefined, 2])
  assert.deepEqual([w.mails.length, w.cancelled.length], [2, 1])
  assert.equal((await notifyAgain(w)).kept, true) // and now that one is the email to keep
  assert.deepEqual([w.mails.length, w.cancelled.length], [2, 1])

  // The recipient switched message emails off: the waiting one is withdrawn.
  w = world()
  await w.say(RENTER, 'one')
  w.optedOut.add(POSTER)
  assert.equal((await notifyAgain(w)).reason, 'opted_out')
  assert.equal(w.cancelled.length, 1)

  // The conversation was blocked: withdrawn.
  w = world()
  await w.say(RENTER, 'one')
  w.conv.poster_blocked_at = 'x'
  assert.equal((await notifyAgain(w)).reason, 'closed')
  assert.equal(w.cancelled.length, 1)

  // Read on Cuna meanwhile: withdrawn, and nothing new is sent.
  w = world()
  await w.say(RENTER, 'one')
  w.wait(10 * SEC)
  w.reads.set(POSTER, new Date(w.t).toISOString())
  assert.equal((await notifyAgain(w)).reason, 'nothing_unsent')
  assert.deepEqual([w.mails.length, w.cancelled.length], [1, 1])

  // The same NUMBER of messages but not the same ones (the first was read on
  // Cuna, another came in): the waiting email is out of date and is replaced.
  w = world()
  await w.say(RENTER, 'one')
  w.wait(10 * SEC)
  w.reads.set(POSTER, new Date(w.t).toISOString())
  w.wait(10 * SEC)
  w.messages.push({ id: 'm2', conversation_id: CONV, sender_id: RENTER, body: 'two', created_at: new Date(w.t).toISOString() })
  const swapped = await notifyAgain(w)
  assert.deepEqual([swapped.queued, swapped.kept, swapped.count], [true, undefined, 1])
  assert.deepEqual([w.mails.length, w.cancelled.length], [2, 1])
  assert.ok(/\btwo\b/.test(w.mails[1].text) && !/\bone\b/.test(w.mails[1].text))

  // An email that is due is not "waiting" any more: it counts as sent.
  w = world()
  await w.say(RENTER, 'one')
  w.wait(2 * MIN)
  assert.equal((await notifyAgain(w)).reason, 'nothing_unsent')
  assert.equal(w.cancelled.length, 0)
  assert.equal(w.batches[0].status, 'sent')

  // A row another call is still creating (no provider id yet) is never taken for a waiting email.
  w = world()
  await w.say(RENTER, 'one')
  w.batches[0].provider_email_id = null
  assert.equal((await notifyAgain(w)).reason, 'busy')

  // The held-back state is reported the same on a repeat.
  w = world()
  for (let i = 1; i <= 6; i++) { await w.say(RENTER, 'burst ' + i); w.wait(5 * MIN) }
  const seventh = await w.say(RENTER, 'burst 7')
  const again = await notifyAgain(w)
  assert.deepEqual([again.kept, again.held, again.sendAt], [true, true, seventh.sendAt])
  assert.equal(w.mails.length, 7)
})

test('queueing and withdrawing in a loop stops at the hourly limit, and the limit lifts by itself', async () => {
  // "notify" then "closed", over and over: each round used to cost the email
  // provider a send and a cancel, with no end.
  const { logged, restore } = hush()
  const w = world()
  try {
    w.messages.push({ id: 'm1', conversation_id: CONV, sender_id: RENTER, body: 'one', created_at: new Date(w.t).toISOString() })
    const reasons = []
    for (let i = 0; i < 300; i++) {
      const out = await notifyAgain(w)
      reasons.push(out.queued ? 'queued' : out.reason)
      await closedCall(w)
    }
    assert.equal(reasons.filter(r => r === 'queued').length, QUEUE_CHANGES_PER_HOUR)
    assert.deepEqual([...new Set(reasons.slice(QUEUE_CHANGES_PER_HOUR))], ['too_many'])
    assert.equal(w.mails.length, QUEUE_CHANGES_PER_HOUR)
    assert.equal(w.cancelled.length, QUEUE_CHANGES_PER_HOUR)
    assert.ok(QUEUE_CHANGES_PER_HOUR >= 100, 'far above the 60 messages an hour the database allows a sender')
    // Nothing was lost: the message is saved, and an hour later it is emailed.
    w.wait(61 * MIN)
    const later = await notifyAgain(w)
    assert.deepEqual([later.queued, later.count], [true, 1])
    // The other direction was never touched.
    assert.equal(w.batches.filter(b => b.recipient_id === RENTER).length, 0)
  } finally { restore() }
  // The log line has a count and nothing else: no id, no address, no text.
  assert.equal(logged.length, 300 - QUEUE_CHANGES_PER_HOUR)
  assert.deepEqual([...new Set(logged)], [`Message email: over ${QUEUE_CHANGES_PER_HOUR} queued for one conversation this hour; nothing more is queued for now`])
})

test('at the hourly limit a waiting email is left alone, and what it lacks goes out with the next one', async () => {
  const { restore } = hush()
  const w = world()
  try {
    w.messages.push({ id: 'm1', conversation_id: CONV, sender_id: RENTER, body: 'one', created_at: new Date(w.t).toISOString() })
    for (let i = 0; i < QUEUE_CHANGES_PER_HOUR - 1; i++) { await notifyAgain(w); await closedCall(w) }
    // The last one the hour allows: it stays waiting.
    assert.equal((await notifyAgain(w)).queued, true)
    const before = [w.mails.length, w.cancelled.length]
    // A new message now: the waiting email is out of date, but it is not
    // withdrawn, because nothing could be queued in its place.
    w.wait(20 * SEC)
    const out = await w.say(RENTER, 'two')
    assert.deepEqual(out, { queued: false, reason: 'too_many' })
    assert.deepEqual([w.mails.length, w.cancelled.length], before)
    w.wait(3 * MIN)
    const got = w.inbox()
    assert.equal(got.length, 1)
    assert.ok(/\bone\b/.test(got[0].text) && !/\btwo\b/.test(got[0].text))
    // The message is on Cuna all the same, and the next one after the hour carries it.
    assert.equal(w.messages.length, 2)
    w.wait(60 * MIN)
    const next = await w.say(RENTER, 'three')
    assert.deepEqual([next.queued, next.count], [true, 2])
    w.wait(3 * MIN)
    const last = w.inbox().at(-1)
    assert.ok(/\btwo\b/.test(last.text) && /\bthree\b/.test(last.text) && !/\bone\b/.test(last.text))
  } finally { restore() }
})

test('an ordinary hour never reaches the hourly limit, and a store that cannot count queued emails is refused', async () => {
  // Sixty messages in an hour is the most the database lets one person send.
  const w = world()
  for (let i = 0; i < 60; i++) { assert.notEqual((await w.say(RENTER, 'line ' + i)).reason, 'too_many'); w.wait(59 * SEC) }
  // A store without the count would have no limit at all, and nothing would
  // say so. It is refused before anything is read or sent, so the limit
  // cannot be lost by leaving the method out of a new kind of store.
  const plain = world()
  delete plain.store.batchesSince
  plain.messages.push({ id: 'm1', conversation_id: CONV, sender_id: RENTER, body: 'one', created_at: new Date(plain.t).toISOString() })
  let reads = 0
  const conversation = plain.store.conversation
  plain.store.conversation = async (id) => { reads++; return conversation(id) }
  await assert.rejects(() => notifyAgain(plain), /the store has no batchesSince\(\), which the hourly limit needs/)
  assert.deepEqual([reads, plain.mails.length, plain.batches.length], [0, 0, 0])
})

// ---------------------------------------------------------------- what the emails say
test('a message to an agent on Cuna: a lead card (who, which home, the message), one button to answer, the small print last', async () => {
  const w = world({ env: DIRECT })
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  const mail = w.inbox()[0]
  assert.equal(mail.subject, 'New lead: 2 bed at 12 Example St #3 from Rae')
  assert.deepEqual(mail.to, [POSTER_EMAIL])
  assert.equal(mail.from, 'Cuna <team@hellocuna.com>')
  const unsubscribe = mail.headers['List-Unsubscribe'].slice(1, -1)
  // Replies by email off: Reply-To is the renter's own address, and the
  // email says that is where a reply goes.
  assert.equal(mail.reply_to, RENTER_EMAIL)
  assert.equal(mail.text, [
    'New lead on Cuna',
    '',
    'From: Rae Renter',
    'Cuna: 2 bed at 12 Example St #3 ($3,400/mo)',
    '',
    'Message:',
    'Is it still available?',
    '',
    'Reply on Cuna: https://hellocuna.com/inbox/' + CONV,
    "Reply to this email to answer Rae. Your reply goes to Rae's own email, not to Cuna.",
    '',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
    'You get this email because someone wrote to you on Cuna. Unsubscribe from message emails: ' + unsubscribe,
    'Messages still reach you on Cuna, in your Inbox.',
  ].join('\n'))
  for (const part of [mail.html, mail.text]) {
    assert.ok(part.includes('Reply to this email to answer Rae.'))
    assert.ok(part.includes(COMPANY_FOOTER))
    assert.ok(part.includes('Is it still available?'))
    assert.ok(part.includes('https://hellocuna.com/inbox/' + CONV))
    assert.ok(/[Uu]nsubscribe/.test(part))
    assert.ok(!part.includes('!') && !part.includes('—'))
  }
  assert.doesNotMatch(mail.html, /<h[1-6]|<img/, 'no banner and no picture')
  // The card first, then ONE button, to the conversation on Cuna.
  assert.match(mail.html, /^<div[^>]*><p[^>]*>New lead on Cuna<\/p><table role="presentation"[^>]*><tr><td[^>]*><p[^>]*>From<\/p><div[^>]*>Rae Renter<\/div><p[^>]*>Cuna<\/p><div[^>]*>2 bed at 12 Example St #3 \(\$3,400\/mo\)<\/div><p[^>]*>Message<\/p><div[^>]*><span[^>]*>Is it still available\?<\/span>/)
  assert.equal((mail.html.match(/display:inline-block/g) || []).length, 1)
  assert.ok(mail.html.includes(`<a href="https://hellocuna.com/inbox/${CONV}" style="display:inline-block;`) && mail.html.includes('>Reply on Cuna</a>'))
  assert.equal((mail.html.match(/<a /g) || []).length, 2, 'two links only: the button and Unsubscribe')
  assert.ok(mail.headers['List-Unsubscribe'].startsWith('<https://hellocuna.com/api/messages?u=' + POSTER))
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')

  // Replies by email on: the same email, and a reply lands in the conversation.
  const t = world()
  await t.say(RENTER, 'Is it still available?')
  t.wait(3 * MIN)
  const threaded = t.inbox()[0]
  assert.equal(threaded.subject, mail.subject)
  assert.equal(threaded.from, 'Rae Renter via Cuna <messages@leads.hellocuna.com>')
  assert.deepEqual(parseReplyAddress(threaded.reply_to, ENV), { conversationId: CONV, side: 'poster' })
  for (const part of [threaded.html, threaded.text]) {
    assert.ok(part.includes('Reply to this email to answer Rae. Your reply is added to the conversation on Cuna. Attachments are not passed on.') ||
      part.includes('Reply to this email to answer Rae.</strong> Your reply is added to the conversation on Cuna. Attachments are not passed on.'))
    assert.ok(!part.includes(RENTER_EMAIL))
  }
})

test('a poster reply reaches the renter in the app and by email', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  await w.read(POSTER)
  await w.say(POSTER, 'Yes. Saturday at 11 works.')
  assert.equal(w.messages.at(-1).sender_id, POSTER) // in the thread on Cuna
  w.wait(3 * MIN)
  const mail = w.inbox().find(m => m.to[0] === RENTER_EMAIL)
  assert.ok(mail)
  assert.equal(mail.subject, 'Pat Poster replied about 2 bed at 12 Example St #3')
  assert.equal(mail.from, 'Pat Poster via Cuna <messages@leads.hellocuna.com>')
  assert.deepEqual(parseReplyAddress(mail.reply_to, ENV), { conversationId: CONV, side: 'renter' })
  const unsubscribe = mail.headers['List-Unsubscribe'].slice(1, -1)
  assert.equal(mail.text, [
    'New reply on Cuna',
    '',
    'From: Pat Poster',
    'Cuna: 2 bed at 12 Example St #3 ($3,400/mo)',
    '',
    'Message:',
    'Yes. Saturday at 11 works.',
    '',
    'Reply on Cuna: https://hellocuna.com/inbox/' + CONV,
    'Reply to this email to answer Pat. Your reply is added to the conversation on Cuna. Attachments are not passed on.',
    '',
    'Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.',
    '',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
    'You get this email because someone wrote to you on Cuna. Unsubscribe from message emails: ' + unsubscribe,
    'Messages still reach you on Cuna, in your Inbox.',
  ].join('\n'))
  for (const part of [mail.html, mail.text]) {
    assert.ok(part.includes('Yes. Saturday at 11 works.'))
    assert.ok(part.includes('12 Example St #3'))
    assert.ok(part.includes('($3,400/mo)'))
    assert.ok(part.includes('Reply on Cuna'))
    assert.ok(part.includes('https://hellocuna.com/inbox/' + CONV))
    assert.ok(part.includes('Reply to this email to answer Pat.'))
    assert.ok(part.includes(COMPANY_FOOTER))
    assert.ok(/[Uu]nsubscribe/.test(part))
  }
  assert.ok(mail.headers['List-Unsubscribe'].includes('u=' + RENTER))
  assert.match(mail.headers['In-Reply-To'], /^<c\.[0-9a-f]+\.r@/)
})

test('no real email address appears in any relayed email', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  await w.say(POSTER, 'Yes it is.')
  w.wait(3 * MIN)
  await w.inbound({ email_id: 'em_a', from: RENTER_EMAIL, to: [replyAddress(CONV, 'renter', ENV)] })
  w.wait(3 * MIN)
  const got = w.inbox()
  assert.equal(got.length, 3)
  for (const mail of got) {
    const { to, ...rest } = mail
    const everything = JSON.stringify(rest)
    assert.ok(!everything.includes(RENTER_EMAIL))
    assert.ok(!everything.includes(POSTER_EMAIL))
    assert.ok(!everything.includes('team@hellocuna.com'))
    assert.match(mail.from, / via Cuna <messages@leads\.hellocuna\.com>$/)
    assert.ok(parseReplyAddress(mail.reply_to, ENV))
    assert.equal(to.length, 1)
  }
  // Each person has their own relay address, and one does not work as the other.
  assert.notEqual(replyAddress(CONV, 'renter', ENV), replyAddress(CONV, 'poster', ENV))
  assert.equal(fromLine('Evil" <x@y.z>, Name', ENV), 'Evil x y.z Name via Cuna <messages@leads.hellocuna.com>')
  assert.equal(fromLine('Rae', { ...ENV, MESSAGING_FROM_ADDRESS: 'notes@leads.hellocuna.com' }), 'Rae via Cuna <notes@leads.hellocuna.com>')
})

test('"Email me new messages" off: no email, in either direction, and a waiting one is withdrawn', async () => {
  let w = world(); w.optedOut.add(POSTER)
  assert.equal((await w.say(RENTER, 'Is it still available?')).reason, 'opted_out')
  w.optedOut.add(RENTER)
  assert.equal((await w.say(POSTER, 'Yes.')).reason, 'opted_out')
  w.wait(30 * MIN)
  assert.equal(w.mails.length, 0)
  assert.equal(w.messages.length, 2) // both still reach the Cuna inbox

  // Switched off while an email is waiting (Profile, or the unsubscribe link).
  w = world()
  await w.say(RENTER, 'Is it still available?')
  w.optedOut.add(POSTER)
  const out = await cancelPending({ userId: POSTER, reason: 'opted_out' }, { store: w.store, mail: w.mail, now: w.now })
  assert.equal(out.cancelled, 1)
  w.wait(30 * MIN)
  assert.equal(w.inbox().length, 0)
})

test('no email in a blocked conversation, and blocking withdraws a waiting one', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.conv.poster_blocked_at = 'x'
  for (const userId of [RENTER, POSTER]) await cancelPending({ userId, conversationId: CONV, reason: 'closed' }, { store: w.store, mail: w.mail, now: w.now })
  assert.equal((await w.say(RENTER, 'Hello?')).reason, 'closed')
  w.wait(30 * MIN)
  assert.equal(w.inbox().length, 0)
})

test('outside Production mail goes only to the test inbox, or nowhere', async () => {
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'preview' }), '')
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'preview', INQUIRY_TEST_RECIPIENT: 'test@example.com' }), 'test@example.com')
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'production', INQUIRY_TEST_RECIPIENT: 'test@example.com' }), 'test@example.com')
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'production' }), 'real@example.com')
  let w = world({ env: { ...ENV, VERCEL_ENV: 'preview' } })
  assert.equal((await w.say(RENTER, 'Hi')).reason, 'no_recipient')
  assert.equal(w.mails.length, 0)
  w = world({ env: { ...ENV, VERCEL_ENV: 'preview', INQUIRY_TEST_RECIPIENT: 'test@example.com' } })
  await w.say(RENTER, 'Hi'); await w.say(POSTER, 'Hello')
  assert.deepEqual(w.mails.map(m => m.to), [['test@example.com'], ['test@example.com']])
})

test('a failed send leaves nothing waiting, so the next message tries again with both', async () => {
  const w = world({ sendWorks: false })
  assert.equal((await w.say(RENTER, 'one')).reason, 'send_failed')
  assert.equal(w.batches.filter(b => b.status === 'pending').length, 0)
  w.mail.send = async (p) => { w.mails.push({ id: 're_ok', ...p }); return { ok: true, id: 're_ok' } }
  w.wait(10 * SEC)
  const out = await w.say(RENTER, 'two')
  assert.equal(out.count, 2)
})

// ---------------------------------------------------------------- pure pieces
test('the message body is escaped in the HTML email', () => {
  const mail = renderMessageEmail({ to: 'poster', listing: { address: 'A <b>', bedrooms: 0 }, senderName: '<i>x</i>', messages: [{ body: '<script>1</script>', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'direct' })
  assert.ok(!mail.html.includes('<script>'))
  assert.ok(mail.html.includes('&lt;script&gt;'))
  assert.ok(!mail.html.includes('<i>') && !mail.html.includes('<b>'))
  assert.ok(mail.html.includes('A &lt;b&gt;'))
  // the name loses what could break a header; the address is escaped where it is HTML
  assert.equal(mail.subject, 'New lead: Studio at A <b> from i')
  assert.ok(typeof mail.text === 'string' && mail.text.includes('<script>1</script>'), 'the plain-text part is plain text')
  assert.equal(bedsLabel(null), 'Home')
})

test('the subject of a message email is worked out one way, so a conversation threads', () => {
  const listing = { address: '123 Main St #4B', bedrooms: 2, price: 3200, listing_type: 'rental' }
  assert.equal(messageSubject({ to: 'poster', listing, senderName: 'Jane Roe' }), 'New lead: 2 bed at 123 Main St #4B from Jane')
  assert.equal(messageSubject({ to: 'poster', listing: { ...listing, bedrooms: 0 }, senderName: 'Dr. Jane Roe' }), 'New lead: Studio at 123 Main St #4B from Jane')
  assert.equal(messageSubject({ to: 'poster', listing: { ...listing, bedrooms: null }, senderName: '' }), 'New lead: 123 Main St #4B')
  // the renter's side keeps the subject it always had: old conversations go on threading
  assert.equal(messageSubject({ to: 'renter', listing, senderName: 'Pat Poster' }), 'Pat Poster replied about 2 bed at 123 Main St #4B')
  assert.equal(messageSubject({ to: 'renter', listing: { ...listing, bedrooms: 0 }, senderName: 'Pat Poster' }), 'Pat Poster replied about Studio at 123 Main St #4B')
  // no bedrooms saved, no name: no "Home at" placeholder, and the same word for the sender as the body uses
  assert.equal(messageSubject({ to: 'renter', listing: { ...listing, bedrooms: null }, senderName: '' }), 'The agent replied about 123 Main St #4B')
  const nameless = renderMessageEmail({ to: 'renter', listing: { ...listing, bedrooms: null }, senderName: '', messages: [{ body: 'Yes', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'direct' })
  assert.match(nameless.text, /^New reply on Cuna\n\nFrom: The agent\nCuna: 123 Main St #4B \(\$3,200\/mo\)\n/)
  assert.ok(nameless.text.includes('Reply to this email to answer the agent.'))
  assert.ok(!/poster|Home at/.test(nameless.subject + nameless.text + nameless.html))
  // a title is not a first name
  const dr = renderMessageEmail({ to: 'renter', listing, senderName: 'Dr. Pat Poster', messages: [{ body: 'Yes', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'thread' })
  assert.ok(dr.text.includes('Reply to this email to answer Pat.'))
  // one line, whatever the row holds
  const odd = messageSubject({ to: 'poster', listing: { address: '1 A St\r\nBcc: x@y.z', bedrooms: 1 }, senderName: 'J\nR' })
  assert.ok(!/[\r\n]/.test(odd)); assert.ok(odd.length <= 200)
  // the email renders the same subject, and it does not depend on the messages in it
  const a = renderMessageEmail({ to: 'poster', listing, senderName: 'Jane Roe', messages: [{ body: 'one', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'thread' })
  const b = renderMessageEmail({ to: 'poster', listing, senderName: 'Jane Roe', messages: [{ body: 'two', created_at: '2026-12-09T15:00:00Z' }, { body: 'three', created_at: '2026-12-09T15:01:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'thread' })
  assert.equal(a.subject, b.subject)
  assert.equal(a.subject, messageSubject({ to: 'poster', listing, senderName: 'Jane Roe' }))
  // several messages in one email each carry their time (New York time)
  assert.match(b.text, /Message:\n10:00 AM\ntwo\n\n10:01 AM\nthree\n/)
  assert.doesNotMatch(a.text, /10:00 AM/)
})

test('a message about a home for sale: a buyer, and a price with no /mo', () => {
  const listing = { address: '9 Oak Ave #2', bedrooms: 3, price: 1250000, listing_type: 'sale' }
  const base = { listing, messages: [{ body: 'Any assessments?', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u' }
  const named = renderMessageEmail({ ...base, to: 'poster', senderName: 'Jane Roe', replyMode: 'thread' })
  const anon = renderMessageEmail({ ...base, to: 'poster', senderName: '', replyMode: 'direct' })
  const back = renderMessageEmail({ ...base, to: 'renter', senderName: 'Pat Poster', replyMode: 'thread' })
  for (const m of [named, anon, back]) {
    for (const part of [m.subject, m.html, m.text]) assert.doesNotMatch(part, /renter|\/mo/i)
    assert.ok(m.text.includes('($1,250,000)') && m.html.includes('($1,250,000)'))
  }
  assert.match(named.text, /^New lead on Cuna\n\nFrom: Jane Roe\nCuna: 3 bed at 9 Oak Ave #2 \(\$1,250,000\)\n/)
  assert.match(anon.text, /^New lead on Cuna\n\nFrom: A buyer\nCuna: 3 bed at 9 Oak Ave #2/)
  assert.match(anon.text, /Reply to this email to answer the buyer\. Your reply goes to the buyer's own email, not to Cuna\./)
  // a rental with no name on the profile says "renter"
  const rent = renderMessageEmail({ ...base, listing: { ...listing, listing_type: 'rental', price: 3200 }, to: 'poster', senderName: '', replyMode: 'direct' })
  assert.match(rent.text, /^New lead on Cuna\n\nFrom: A renter\nCuna: 3 bed at 9 Oak Ave #2 \(\$3,200\/mo\)\n/)
})

test('an email never says "Reply to this email" when a reply would reach nobody', async () => {
  const mail = renderMessageEmail({ to: 'poster', listing: { address: 'A', bedrooms: 1 }, senderName: 'Jane Roe', messages: [{ body: 'Hi', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'app' })
  assert.doesNotMatch(mail.html + mail.text, /Reply to this email/)
  assert.ok(mail.text.includes('Reply on Cuna: https://x/inbox/1'))
  // replies by email off and the sender has no address on file: no Reply-To is set, so no promise is made
  const w = world({ env: DIRECT })
  const profile = w.store.profile
  w.store.profile = async (id) => (id === RENTER ? { id, name: 'Rae Renter', email: null } : profile(id))
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  const sent = w.inbox()[0]
  assert.equal(sent.reply_to, undefined)
  assert.doesNotMatch(sent.html + sent.text, /Reply to this email/)
})

test('reply addresses: signed, tied to one side, and not forgeable', () => {
  const a = replyAddress(CONV, 'renter', ENV)
  assert.ok(a.endsWith('@leads.hellocuna.com'))
  assert.ok(a.split('@')[0].length <= 64)
  assert.deepEqual(parseReplyAddress(a.toUpperCase(), ENV), { conversationId: CONV, side: 'renter' })
  assert.equal(parseReplyAddress(a.replace('.r.', '.p.'), ENV), null)
  assert.equal(parseReplyAddress(a.replace('leads.hellocuna.com', 'evil.example'), ENV), null)
  assert.equal(parseReplyAddress(a, { ...ENV, LINK_SIGNING_SECRET: 'another-secret-another-secret-xx' }), null)
  assert.equal(parseReplyAddress('hello@leads.hellocuna.com', ENV), null)
  assert.equal(replyByEmailOn({ ...ENV, MESSAGING_INBOUND_DOMAIN: '' }), false)
})

test('unsubscribe links verify only for the user they were made for', () => {
  const url = new URL(unsubscribeUrl(POSTER, ENV))
  assert.equal(checkUnsubscribe(url.searchParams.get('u'), url.searchParams.get('t'), ENV), true)
  assert.equal(checkUnsubscribe(RENTER, url.searchParams.get('t'), ENV), false)
  assert.equal(checkUnsubscribe(POSTER, '', ENV), false)
  assert.equal(unsubscribeUrl(POSTER, { PUBLIC_BASE_URL: 'https://hellocuna.com' }), 'https://hellocuna.com/profile#emails')
})

test('quoted text and signatures are stripped from a reply', () => {
  assert.equal(stripQuotedReply('Yes, Saturday at 2 works.\n\nOn Mon, Dec 7, 2026 at 10:01 AM Cuna <team@hellocuna.com> wrote:\n> New lead from Cuna\n> text'), 'Yes, Saturday at 2 works.')
  assert.equal(stripQuotedReply('Sure.\r\n\r\nOn Mon, Dec 7, 2026 at 10:01 AM Cuna\r\n<team@hellocuna.com> wrote:\r\n> q'), 'Sure.')
  assert.equal(stripQuotedReply('It is available.\n-- \nPat Poster\nLicensed salesperson'), 'It is available.')
  // "Sent from my iPhone" is cleanReply()'s job now (api/_reply-clean.js): cutting
  // here lost whatever the person wrote under that line.
  assert.equal(stripQuotedReply('Come by at 5.\n\nSent from my iPhone'), 'Come by at 5.\n\nSent from my iPhone')
  assert.equal(cleanReply('Come by at 5.\n\nSent from my iPhone'), 'Come by at 5.')
  // Outlook's header block in Spanish and French, and as Gmail shows it.
  assert.equal(stripQuotedReply('Sí, mañana.\n\nDe: Cuna <m@hellocuna.com>\nEnviado: lunes\nPara: Pat\nAsunto: Nuevo\n\nhola'), 'Sí, mañana.')
  assert.equal(stripQuotedReply('Oui.\n\nDe : Cuna <m@hellocuna.com>\nEnvoyé : lundi\nÀ : Pat\nObjet : Nouveau\n\nbonjour'), 'Oui.')
  assert.equal(stripQuotedReply('Yes.\n\n*From:* Cuna <m@hellocuna.com>\n*Sent:* Monday\n*To:* Pat\n*Subject:* New lead\n\nhi'), 'Yes.')
  assert.equal(stripQuotedReply('De: la oficina, sí puede.\nNos vemos.'), 'De: la oficina, sí puede.\nNos vemos.')
  assert.equal(stripQuotedReply('Ok\n\n________________________________\nFrom: Cuna <team@hellocuna.com>\nSent: Monday\nTo: Pat\nSubject: New lead'), 'Ok')
  assert.equal(stripQuotedReply('From: the owner, yes you can.\nSee you then.'), 'From: the owner, yes you can.\nSee you then.')
  assert.equal(stripQuotedReply('On Saturday I am free.\nDoes 2 work?'), 'On Saturday I am free.\nDoes 2 work?')
  assert.equal(stripQuotedReply('> only quoted'), '')
  assert.equal(stripQuotedReply(htmlToText('<div>Yes &amp; thanks</div><blockquote>old</blockquote>')), 'Yes & thanks')
  assert.equal(bareEmail('Pat Poster <Pat@Brokerage.Example>'), 'pat@brokerage.example')
})

test('webhook signature: right secret and fresh timestamp only', () => {
  const key = Buffer.from('super-secret-key-bytes')
  const secret = 'whsec_' + key.toString('base64')
  const now = 1765000000000
  const ts = String(Math.floor(now / 1000))
  const rawBody = '{"type":"email.received"}'
  const sig = createHmac('sha256', key).update(`msg_1.${ts}.${rawBody}`).digest('base64')
  const base = { secret, id: 'msg_1', timestamp: ts, signature: 'v1,' + sig, rawBody, now }
  assert.equal(verifyWebhook(base), true)
  assert.equal(verifyWebhook({ ...base, signature: 'v1,AAAA v1,' + sig }), true)
  assert.equal(verifyWebhook({ ...base, rawBody: rawBody + ' ' }), false)
  assert.equal(verifyWebhook({ ...base, secret: 'whsec_' + Buffer.from('other').toString('base64') }), false)
  assert.equal(verifyWebhook({ ...base, now: now + 10 * 60 * 1000 }), false)
  assert.equal(verifyWebhook({ ...base, secret: '' }), false)
})

// ---------------------------------------------------------------- replies by email
test('an email reply from the poster is added and the renter is told', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  const out = await w.inbound()
  assert.equal(out.delivered, true)
  assert.deepEqual(w.delivered.map(d => [d.sender, d.body, d.emailId]), [[POSTER, 'Yes it is.', 'em_123456']])
  w.wait(3 * MIN)
  const mail = w.inbox().find(m => m.to[0] === RENTER_EMAIL)
  assert.ok(mail.text.includes('Yes it is.'))
  assert.deepEqual(parseReplyAddress(mail.reply_to, ENV), { conversationId: CONV, side: 'renter' })
  // The same webhook delivered twice adds one message.
  await w.inbound()
  assert.equal(w.delivered.length, 1)
})

test("a renter's email reply lands in the thread and the poster is told", async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  await w.say(POSTER, 'Yes. Saturday at 11?')
  w.wait(3 * MIN)
  const out = await w.inbound({ email_id: 'em_r1', from: `Rae <${RENTER_EMAIL}>`, to: [replyAddress(CONV, 'renter', ENV)] },
    { fetchEmail: async () => ({ text: 'Saturday works.\n-- \nRae\n212 555 0100', headers: {} }) })
  assert.equal(out.delivered, true)
  assert.deepEqual(w.messages.at(-1), { id: w.messages.at(-1).id, conversation_id: CONV, sender_id: RENTER, body: 'Saturday works.', created_at: w.messages.at(-1).created_at })
  w.wait(3 * MIN)
  const toPoster = w.inbox().filter(m => m.to[0] === POSTER_EMAIL)
  assert.equal(toPoster.length, 2)
  assert.ok(toPoster[1].text.includes('Saturday works.'))
  assert.equal(toPoster[1].subject, toPoster[0].subject)
  assert.equal(toPoster[1].headers['In-Reply-To'], toPoster[0].headers['Message-ID'])
})

test('an attachment is dropped and the thread says so', async () => {
  const w = world()
  let out = await w.inbound({ attachments: [{ filename: 'lease.pdf' }] })
  assert.equal(out.attachment, true)
  assert.equal(w.messages.at(-1).body, 'Yes it is.\n\n' + ATTACHMENT_LINE)
  out = await w.inbound({ email_id: 'em_2', attachments: [{ filename: 'photo.jpg' }] }, { fetchEmail: async () => ({ text: '', headers: {} }) })
  assert.equal(w.messages.at(-1).body, ATTACHMENT_LINE)
  assert.ok(!JSON.stringify(w.messages).includes('lease.pdf'))
})

// The live test: an agent answered from Outlook and the whole signature,
// with a phone number and a real address, landed in the renter's thread.
test('a reply by email is saved without the signature, its logo or its address', async () => {
  const w = world()
  const text = 'Hi, please available times to below\n\nBest,\nJoseph M. Silverman\n[SilverLine_Logo_Redrawn_HD_White_1.png]\nCell: (646) 270-7396\nEmail: Joseph@slrgrp.com<mailto:Joseph@slrgrp.com>\n433 Broadway\nNew York, New York 10013'
  let out = await w.inbound({ attachments: [{ filename: 'SilverLine_Logo_Redrawn_HD_White_1.png', content_type: 'image/png', content_disposition: 'inline', content_id: '<image001.png@01DB>', size: 41200 }] },
    { fetchEmail: async () => ({ text, headers: {} }) })
  assert.equal(out.delivered, true)
  assert.equal(out.attachment, false)
  assert.equal(w.messages.at(-1).body, 'Hi, please available times to below')
  for (const leak of ['slrgrp', '270-7396', 'Broadway', 'mailto', '.png', 'attachment']) assert.ok(!w.messages.at(-1).body.includes(leak), leak)
  // A real file next to the logo still gets the line.
  out = await w.inbound({ email_id: 'em_2', attachments: [{ filename: 'image001.png', size: 900 }, { filename: 'lease.pdf' }] }, { fetchEmail: async () => ({ text, headers: {} }) })
  assert.equal(out.attachment, true)
  assert.equal(w.messages.at(-1).body, 'Hi, please available times to below\n\n' + ATTACHMENT_LINE)
  // A picture with no words at all is still mentioned, so nothing vanishes.
  out = await w.inbound({ email_id: 'em_3', attachments: [{ filename: 'image001.png', size: 900 }] }, { fetchEmail: async () => ({ text: '[image001.png]', headers: {} }) })
  assert.equal(w.messages.at(-1).body, ATTACHMENT_LINE)
})

test('a reply to a real reply address that fails a check is rejected, nothing is added, and the sender gets a short note', async () => {
  const run = async (over, change = () => {}, extra) => {
    const w = world(); change(w)
    const out = await w.inbound(over, extra)
    assert.equal(w.delivered.length, 0)
    assert.equal(w.messages.length, 0)
    return { out, w }
  }
  const cases = [
    ['sender', { from: 'someone@else.example' }],
    ['sender', { from: RENTER_EMAIL }], // the renter cannot post through the poster's address
    ['blocked', {}, (w) => { w.conv.renter_blocked_at = 'x' }],
    ['listing_closed', {}, (w) => { w.listing.status = 'off_market' }],
    ['listing_closed', {}, (w) => { w.listing.status = 'rented' }],
    ['refused', {}, (w) => { w.store.deliverReply = async () => { throw new Error('limit') } }],
  ]
  for (const [reason, over, change] of cases) {
    const { out, w } = await run(over, change)
    assert.equal(out.rejected, reason)
    assert.equal(out.noted, true)
    assert.equal(w.mails.length, 1)
    const note = w.mails[0]
    assert.deepEqual(note.to, [bareEmail(over.from || POSTER_EMAIL)])
    assert.equal(note.subject, 'Your reply was not added on Cuna')
    assert.ok(note.text.includes('https://hellocuna.com/inbox'))
    assert.ok(!note.text.includes('Yes it is.') && !note.text.includes(CONV)) // nothing they wrote, nothing about the conversation
    assert.equal(note.headers['Auto-Submitted'], 'auto-replied')
    assert.equal(note.reply_to, undefined)
    // What the route logs: the reason and a boolean, no address and no text.
    assert.deepEqual(Object.keys(out).sort(), ['noted', 'rejected'])
  }
  // No note to a robot address or to an automatic reply.
  let r = await run({ from: 'MAILER-DAEMON@mail.example' })
  assert.deepEqual([r.out.rejected, r.out.noted, r.w.mails.length], ['sender', false, 0])
  r = await run({ from: 'someone@else.example' }, () => {}, { fetchEmail: async () => ({ text: 'Away.', headers: { 'Auto-Submitted': 'auto-replied' } }) })
  assert.deepEqual([r.out.rejected, r.out.noted, r.w.mails.length], ['sender', false, 0])
})

test('mail to a made-up or altered reply address is rejected with no note: nobody can make Cuna email an address of their choosing', async () => {
  const flip = (a) => a.replace(/(.)@/, (m, c) => (c === 'f' ? 'e' : 'f') + '@')
  const forged = [
    // One letter of a real address changed, with a victim in the From line.
    { to: [flip(replyAddress(CONV, 'poster', ENV))], from: 'Victim <victim@elsewhere.example>' },
    // The same, and the From line names the OTHER person in the conversation.
    { to: [flip(replyAddress(CONV, 'poster', ENV))], from: RENTER_EMAIL },
    // Made up from nothing, in the right shape, with a victim in the From line.
    { to: ['r.' + '0'.repeat(32) + '.p.' + 'a'.repeat(24) + '@leads.hellocuna.com'], from: 'Victim <victim@elsewhere.example>' },
    // Made up for a conversation that does not exist, From a real member.
    { to: ['r.' + '0'.repeat(32) + '.p.' + 'a'.repeat(24) + '@leads.hellocuna.com'], from: POSTER_EMAIL },
    // A real address moved to the other side of the conversation.
    { to: [replyAddress(CONV, 'poster', ENV).replace('.p.', '.r.')], from: POSTER_EMAIL },
    // Not even the right shape after "r.".
    { to: ['r.anything-at-all@leads.hellocuna.com'], from: 'victim@elsewhere.example' },
    // The right shape with a signature of the wrong length, from the right person.
    { to: [replyAddress(CONV, 'poster', ENV).replace(/\.[0-9a-f]{24}@/, '.abc@')] },
    // In the list of addresses the mail was received for.
    { to: ['someone@elsewhere.example'], received_for: [flip(replyAddress(CONV, 'renter', ENV))], from: 'victim@elsewhere.example' },
    // With no email id at all.
    { to: [flip(replyAddress(CONV, 'poster', ENV))], email_id: undefined },
    // From a robot address.
    { to: [flip(replyAddress(CONV, 'poster', ENV))], from: 'mailer-daemon@brokerage.example' },
  ]
  for (const over of forged) {
    const w = world()
    let fetched = 0
    const out = await w.inbound(over, { fetchEmail: async () => { fetched++; return { text: 'Yes it is.', headers: {} } } })
    // Still rejected, and the reason still reaches the log.
    assert.deepEqual(out, { rejected: 'token', noted: false })
    // No note, to anyone. The email is not even read from the provider.
    assert.equal(w.mails.length, 0)
    assert.equal(fetched, 0)
    assert.equal(w.delivered.length, 0)
    assert.equal(w.messages.length, 0)
  }
  // A hundred of them cost the email provider nothing.
  const w = world()
  for (let i = 0; i < 100; i++) await w.inbound({ to: [flip(replyAddress(CONV, 'poster', ENV))], from: `victim${i}@elsewhere.example`, email_id: 'em_' + i })
  assert.equal(w.mails.length, 0)
  // The real address still works, and still gets its note when the sender is wrong.
  assert.equal((await world().inbound()).delivered, true)
  assert.equal((await world().inbound({ from: 'someone@else.example' })).noted, true)
})

test('a reply to an address that stopped checking out (the signing key was changed) is not left in silence: one note, to the address on file', async () => {
  // Every reply address already in people's inboxes was signed with the old
  // key. A real person answers last week's email from their own address.
  const NEW_KEY = { ...ENV, LINK_SIGNING_SECRET: 'another-secret-another-secret-another' }
  const old = (side) => replyAddress(CONV, side, ENV)
  const stale = async (over = {}, change = () => {}, fetchEmail) => {
    const w = world({ env: NEW_KEY }); change(w)
    let fetched = 0
    const out = await w.inbound({ to: [old('poster')], ...over }, { fetchEmail: fetchEmail || (async () => { fetched++; return { text: 'Yes it is.', headers: {} } }) })
    // Never filed, whatever else happens: the signature is the only way in.
    assert.equal(out.rejected, 'token')
    assert.equal(w.delivered.length, 0)
    assert.equal(w.messages.length, 0)
    return { out, w, fetched: () => fetched }
  }
  assert.equal(parseReplyAddress(old('poster'), NEW_KEY), null)

  // The poster, from the poster's own address: told, at the address on file.
  let r = await stale()
  assert.deepEqual(r.out, { rejected: 'token', noted: true })
  assert.equal(r.w.mails.length, 1)
  assert.deepEqual(r.w.mails[0].to, [POSTER_EMAIL])
  assert.equal(r.w.mails[0].subject, 'Your reply was not added on Cuna')
  assert.equal(r.w.mails[0].headers['Auto-Submitted'], 'auto-replied')
  assert.ok(!r.w.mails[0].text.includes('Yes it is.') && !r.w.mails[0].text.includes(CONV))
  // Held to one a day by the same key as every other note about that address.
  assert.deepEqual(r.w.keys, [`reply-note/listing/${CONV}/poster/2026-12-08`])
  // The renter's old address, from the renter.
  r = await stale({ to: [old('renter')], from: `Rae Renter <${RENTER_EMAIL}>` })
  assert.deepEqual([r.out.noted, r.w.mails[0].to, r.w.keys], [true, [RENTER_EMAIL], [`reply-note/listing/${CONV}/renter/2026-12-08`]])

  // Everything else stays silent, and the email is not even read:
  for (const [why, over, change] of [
    ['From is somebody else', { from: 'victim@elsewhere.example' }],
    ['From is the other person in the conversation', { from: RENTER_EMAIL }],
    ['the conversation is blocked', {}, (w) => { w.conv.poster_blocked_at = 'x' }],
    ['the conversation is blocked by the other side', {}, (w) => { w.conv.renter_blocked_at = 'x' }],
    ['no address on file', {}, (w) => { w.store.profile = async (id) => ({ id, name: 'Pat Poster', email: '' }) }],
    ['the address on file is a robot address', { from: 'no-reply@brokerage.example' }, (w) => { w.store.profile = async (id) => ({ id, name: 'Pat Poster', email: 'no-reply@brokerage.example' }) }],
    ['the database cannot say', {}, (w) => { w.store.conversation = async () => { throw new Error('db down') } }],
    ['no email id', { email_id: undefined }],
  ]) {
    r = await stale(over, change)
    assert.deepEqual([r.out.noted, r.w.mails.length, r.fetched()], [false, 0, 0], why)
  }
  // An out-of-office answer, or an email the provider cannot hand over: read, and no note.
  r = await stale({}, () => {}, async () => ({ text: 'Away.', headers: { 'Auto-Submitted': 'auto-replied' } }))
  assert.deepEqual([r.out.noted, r.w.mails.length], [false, 0])
  r = await stale({}, () => {}, async () => null)
  assert.deepEqual([r.out.noted, r.w.mails.length], [false, 0])
  // The provider not answering never makes this route fail (no retry storm for mail that did not check out).
  r = await stale({}, () => {}, async () => { throw new Error('Resend did not answer') })
  assert.deepEqual(r.out, { rejected: 'token', noted: false })
  r = await stale({}, (w) => { w.mail.send = async () => { throw new Error('timeout') } })
  assert.deepEqual(r.out, { rejected: 'token', noted: false })

  // The note never goes to the From line: outside Production it goes to the
  // test inbox like every other email, or nowhere.
  const PREVIEW = { ...NEW_KEY, VERCEL_ENV: 'preview' }
  let w = world({ env: PREVIEW })
  assert.equal((await w.inbound({ to: [replyAddress(CONV, 'poster', ENV)] })).noted, false)
  assert.equal(w.mails.length, 0)
  w = world({ env: { ...PREVIEW, INQUIRY_TEST_RECIPIENT: 'owner@example.com' } })
  assert.equal((await w.inbound({ to: [replyAddress(CONV, 'poster', ENV)] })).noted, true)
  assert.deepEqual(w.mails[0].to, ['owner@example.com'])
})

test('the short note goes out at most once a day per reply address', async () => {
  // Every note carries a key made of the conversation, the side and the day.
  // The email provider sends once per key, so a second bad reply the same day
  // sends nothing more, whoever its From line names.
  const w = world()
  await w.inbound({ from: 'someone@else.example', email_id: 'em_a' })
  await w.inbound({ from: 'victim@elsewhere.example', email_id: 'em_b' })
  w.listing.status = 'off_market'
  await w.inbound({ email_id: 'em_c' })
  const today = `reply-note/listing/${CONV}/poster/2026-12-08`
  assert.deepEqual(w.keys, [today, today, today])
  assert.equal(noteKey('listing', { conversationId: CONV, side: 'poster' }, T0), today)
  // The next day, and the other person's address, have their own.
  w.wait(24 * 60 * MIN)
  await w.inbound({ from: 'someone@else.example', email_id: 'em_d' })
  assert.equal(w.keys[3], `reply-note/listing/${CONV}/poster/2026-12-09`)
  await w.inbound({ from: 'someone@else.example', email_id: 'em_e', to: [replyAddress(CONV, 'renter', ENV)] })
  assert.equal(w.keys[4], `reply-note/listing/${CONV}/renter/2026-12-09`)
  assert.notEqual(noteKey('outside', { conversationId: CONV, side: 'renter' }, T0), noteKey('listing', { conversationId: CONV, side: 'renter' }, T0))
  // No key holds an address or anything a person wrote.
  assert.ok(w.keys.every(k => /^reply-note\/listing\/[0-9a-f-]{36}\/(renter|poster)\/\d{4}-\d{2}-\d{2}$/.test(k)))
  // An ordinary message email carries no key: it is never held back this way.
  const m = world()
  await m.say(RENTER, 'Is it still available?')
  assert.deepEqual(m.keys, [null])

  // The mailer hands the key to the provider as a header, and only when given one.
  const seen = []
  const answers = (status, body) => async (url, init) => { seen.push(init); return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }) }
  const mailer = makeMailer({ RESEND_API_KEY: 're_test' }, { fetchImpl: answers(200, { id: 'e1' }) })
  assert.deepEqual(await mailer.send({ to: ['a@example.com'] }, { idempotencyKey: today }), { ok: true, id: 'e1' })
  assert.equal(seen[0].headers['Idempotency-Key'], today)
  assert.equal(seen[0].headers.Authorization, 'Bearer re_test')
  await mailer.send({ to: ['a@example.com'] })
  assert.equal('Idempotency-Key' in seen[1].headers, false)
  // A key already used for a note to someone else: the provider refuses, and that is a plain "not sent".
  const real = console.error
  const logged = []
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const refused = makeMailer({ RESEND_API_KEY: 're_test' }, { fetchImpl: answers(409, { name: 'invalid_idempotent_request', message: 'victim@elsewhere.example' }) })
    assert.deepEqual(await refused.send({ to: ['victim@elsewhere.example'] }, { idempotencyKey: today }), { ok: false, id: null })
  } finally { console.error = real }
  assert.deepEqual(logged, ['Message email failed: 409 invalid_idempotent_request'])
})

test('mail that is not a reply, is empty or is automatic is dropped silently', async () => {
  const quiet = async (over, extra) => {
    const w = world()
    const out = await w.inbound(over, extra)
    assert.equal(w.messages.length, 0)
    assert.equal(w.mails.length, 0)
    return out.ignored
  }
  assert.equal(await quiet({ to: ['hello@leads.hellocuna.com'] }), 'address')
  assert.equal(await quiet({}, { fetchEmail: async () => ({ text: '> quoted only', headers: {} }) }), 'empty')
  assert.equal(await quiet({}, { fetchEmail: async () => ({ text: 'I am away.', headers: { 'Auto-Submitted': 'auto-replied' } }) }), 'automatic')
  const w = world()
  assert.equal((await handleInbound({ type: 'email.sent', data: {} }, { store: w.store, mail: w.mail, fetchEmail: emailBody, env: ENV })).ignored, 'event')
  assert.equal(isAutomatic([{ name: 'Precedence', value: 'bulk' }]), true)
  assert.equal(isAutomatic({ 'auto-submitted': 'no' }), false)
})

test('a bounce or spam complaint switches message emails off for that address', async () => {
  const w = world()
  await w.say(RENTER, 'Is it still available?')
  const out = await handleInbound({ type: 'email.bounced', data: { to: [POSTER_EMAIL] } }, { store: w.store, mail: w.mail, fetchEmail: emailBody, env: ENV, now: w.now })
  assert.equal(out.optedOut, true)
  assert.ok(w.optedOut.has(POSTER))
  w.wait(30 * MIN)
  assert.equal(w.inbox().length, 0)
  const p = world()
  const preview = await handleInbound({ type: 'email.complained', data: { to: [POSTER_EMAIL] } }, { store: p.store, mail: p.mail, fetchEmail: emailBody, env: { ...ENV, VERCEL_ENV: 'preview' } })
  assert.equal(preview.ignored, 'not_production')
  // With outside messaging in the code: when ITS record of the bounce cannot
  // be written, this address still stops getting message emails first, as it
  // always did, and only then is the failure thrown (so the provider retries).
  const q = world()
  await q.say(RENTER, 'Is it still available?')
  const broken = { recordOutcome: async () => { throw new Error('database unreachable') } }
  await assert.rejects(
    () => handleInbound({ type: 'email.bounced', data: { email_id: 'em_1', to: [POSTER_EMAIL] } }, { store: q.store, mail: q.mail, fetchEmail: emailBody, env: ENV, now: q.now, outside: broken }),
    /database unreachable/,
  )
  assert.ok(q.optedOut.has(POSTER))
})

// ---------------------------------------------------------------- LEAD_EMAIL_V2 (the second design)
// The new subject starts with LEAD_EMAIL_V2_SINCE; the conversation here began after it.
const V2 = { ...ENV, LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: '2026-01-01T00:00:00Z' }
const SHARE = { ...V2, LEAD_EMAIL_SHARE: 'true' }
// The world, with a renter_profiles row the store can be asked for.
function worldWithProfile(env, row = { show_move_in: true, move_in_date: '2027-02-01' }) {
  const w = world({ env })
  w.profileReads = []
  w.store.renterMoveIn = async (id) => { w.profileReads.push(id); return row }
  return w
}

test('LEAD_EMAIL_V2 unset: the email handed to the provider is exactly the old one, and renter_profiles is never read', async () => {
  // Every way the flag can be "not on", with sharing asked for or not.
  for (const over of [{}, { LEAD_EMAIL_V2: 'false' }, { LEAD_EMAIL_V2: '1' }, { LEAD_EMAIL_SHARE: 'true' }]) {
    const w = worldWithProfile({ ...ENV, ...over })
    await w.say(RENTER, 'Is it still available?')
    const mail = w.mails[0]
    const old = renderMessageEmail({
      to: 'poster', listing: w.listing, senderName: 'Rae Renter', messages: [{ body: 'Is it still available?', created_at: new Date(T0).toISOString() }],
      threadUrl: `https://hellocuna.com/inbox/${CONV}`, unsubscribe: unsubscribeUrl(POSTER, ENV), replyMode: 'thread',
    })
    assert.equal(mail.subject, 'New lead: 2 bed at 12 Example St #3 from Rae')
    assert.equal(mail.html, old.html, JSON.stringify(over))
    assert.equal(mail.text, old.text)
    assert.ok(!mail.html.includes('<html') && mail.html.includes('New lead on Cuna'))
    assert.deepEqual(w.profileReads, [], 'nothing is read from renter_profiles')
  }
})

test('LEAD_EMAIL_V2 on: the poster gets the new design; who it goes to, who it is from, where a reply goes and the thread do not change', async () => {
  const off = world()
  await off.say(RENTER, 'Is it still available?')
  const w = worldWithProfile(V2)
  await w.say(RENTER, 'Is it still available?')
  const mail = w.mails[0]; const base = off.mails[0]
  for (const k of ['to', 'from', 'reply_to', 'headers', 'scheduled_at']) assert.deepEqual(mail[k], base[k], k)
  assert.equal(mail.subject, 'New lead from Cuna: 2 bed at 12 Example St #3')
  assert.ok(mail.text.startsWith('Rae is interested in 12 Example St #3\n2 bed\n\nIs it still available?\n\n'))
  assert.ok(mail.text.includes(`Reply to Rae: https://hellocuna.com/inbox/${CONV}\nOr just hit reply. Your answer goes straight to them.\n\nSee all your leads: https://hellocuna.com/inbox\n`))
  assert.ok(mail.html.startsWith('<html lang="en">') && mail.html.includes('>cuna</td>') && !mail.html.includes('<img'))
  assert.equal(mail.html.split('class="btn-primary"').length - 1, 1)
  // The renter's address is in neither part; a reply goes to the relay.
  assert.ok(!(mail.html + mail.text).includes(RENTER_EMAIL))
  assert.equal(mail.reply_to, replyAddress(CONV, 'poster', V2))
  // Sharing is its own switch: with it off nothing is read, nothing is said.
  assert.deepEqual(w.profileReads, [])
  assert.ok(!mail.text.includes('move-in'))

  // A second email in the conversation: the same subject, and it points at
  // the first one, so a mail app shows one thread.
  w.wait(10 * MIN)
  await w.say(RENTER, 'Could I see it on Saturday?')
  w.wait(10 * MIN)
  const [first, second] = w.inbox()
  assert.equal(second.subject, first.subject)
  assert.equal(second.headers['In-Reply-To'], first.headers['Message-ID'])
  assert.ok(second.headers.References.includes(first.headers['Message-ID']))

  // The poster's answer to the renter is the old email, untouched.
  w.wait(30 * MIN)
  await w.say(POSTER, 'Yes, Saturday works.')
  off.wait(50 * MIN)
  await off.say(POSTER, 'Yes, Saturday works.')
  const back = w.mails[w.mails.length - 1]; const backOld = off.mails[off.mails.length - 1]
  assert.equal(back.subject, 'Pat Poster replied about 2 bed at 12 Example St #3')
  assert.equal(back.html, backOld.html)
  assert.equal(back.text, backOld.text)
})

// Review finding: the subject followed the flag on the day an email went
// out, so switching the design on (or off) split every open conversation in
// the poster's mail app. Now a conversation keeps the subject it began with.
test('switching LEAD_EMAIL_V2 on or off never changes the subject of a conversation that is already going', async () => {
  const OLD = 'New lead: 2 bed at 12 Example St #3 from Rae'
  const NEW = 'New lead from Cuna: 2 bed at 12 Example St #3'
  const since = new Date(T0 + 15 * MIN).toISOString()
  // One conversation, begun with the flag unset; the flag goes on, and off again.
  for (const steps of [
    [{}, { LEAD_EMAIL_V2: 'true' }, { LEAD_EMAIL_V2: 'true' }],                                             // on, and the date forgotten
    [{}, { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: since }, { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: since }],
    [{}, { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: since }, { LEAD_EMAIL_V2_SINCE: since }],              // and off again
    [{}, { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: 'not a date' }, { LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: '1' }],
  ]) {
    const w = worldWithProfile({ ...ENV, ...steps[0] })
    for (const [i, over] of steps.entries()) {
      w.env = { ...ENV, ...over }
      await w.say(RENTER, 'Message ' + (i + 1))
      w.wait(20 * MIN)
    }
    const mails = w.inbox()
    assert.equal(mails.length, 3, JSON.stringify(steps))
    assert.deepEqual(mails.map(m => m.subject), [OLD, OLD, OLD], JSON.stringify(steps))
    // The design did change with the flag; only the subject is kept.
    assert.ok(!mails[0].text.startsWith('Rae is interested in'))
    assert.ok(mails[1].text.startsWith('Rae is interested in 12 Example St #3'))
    assert.equal(mails[2].headers['In-Reply-To'], mails[1].headers['Message-ID'])
    assert.ok(mails[2].headers.References.includes(mails[0].headers['Message-ID']))
  }
  // A conversation that began after the date has the new subject in every
  // email, and keeps it when the design is switched off again.
  const on = { ...ENV, LEAD_EMAIL_V2: 'true', LEAD_EMAIL_V2_SINCE: new Date(T0 - 60 * MIN).toISOString() }
  const w = worldWithProfile(on)
  await w.say(RENTER, 'First')
  w.wait(20 * MIN)
  w.env = { ...ENV, LEAD_EMAIL_V2_SINCE: on.LEAD_EMAIL_V2_SINCE }
  await w.say(RENTER, 'Second')
  w.wait(20 * MIN)
  w.env = on
  await w.say(RENTER, 'Third')
  w.wait(20 * MIN)
  assert.deepEqual(w.inbox().map(m => m.subject), [NEW, NEW, NEW])
  assert.ok(!w.inbox()[1].text.startsWith('Rae is interested in'), 'the old design, under the subject the thread began with')
  // The renter's emails never had the new subject.
  await w.say(POSTER, 'Yes.')
  assert.match(w.mails[w.mails.length - 1].subject, /^Pat Poster replied about /)
  // With neither setting, nothing is new at all.
  assert.equal(leadSubjectV2({}, T0), false)
  assert.equal(leadSubjectV2({ LEAD_EMAIL_V2: 'true' }, T0), false)
  assert.equal(leadSubjectV2({ LEAD_EMAIL_V2_SINCE: '2026-12-08T15:00:00Z' }, T0), true)
  assert.equal(leadSubjectV2({ LEAD_EMAIL_V2_SINCE: '2026-12-08T15:00:01Z' }, T0), false)
  assert.equal(leadSubjectV2({ LEAD_EMAIL_V2_SINCE: '2026-12-08' }, T0), true)
  assert.equal(leadSubjectV2({ LEAD_EMAIL_V2_SINCE: '2026-12-08T15:00:00Z' }, null), false, 'a start that is not known keeps the old subject')
})

test('LEAD_EMAIL_V2 on, replies by email off: "Or just hit reply" only when a reply reaches somebody', async () => {
  // Direct mode: the Reply-To is the renter's own address, so the line is true.
  const direct = worldWithProfile({ ...DIRECT, LEAD_EMAIL_V2: 'true' })
  await direct.say(RENTER, 'Hi')
  assert.equal(direct.mails[0].reply_to, RENTER_EMAIL)
  assert.ok(direct.mails[0].text.includes('Or just hit reply. Your answer goes straight to them.'))
  // No address at all for the sender: nothing is promised.
  const none = worldWithProfile({ ...DIRECT, LEAD_EMAIL_V2: 'true' })
  none.store.profile = async (id) => (id === RENTER ? { id, name: 'Rae Renter', email: '' } : { id, name: 'Pat Poster', email: POSTER_EMAIL })
  await none.say(RENTER, 'Hi')
  assert.equal(none.mails[0].reply_to, undefined)
  assert.doesNotMatch(none.mails[0].html + none.mails[0].text, /hit reply|Reply to this email|straight to them/i)
  assert.ok(none.mails[0].text.includes(`Reply to Rae: https://hellocuna.com/inbox/${CONV}`))
})

test('LEAD_EMAIL_SHARE on: the move-in date is in the lead only when the renter shares it, read at send time, and never for the renter\'s own email', async () => {
  const w = worldWithProfile(SHARE)
  await w.say(RENTER, 'Is it still available?')
  assert.deepEqual(w.profileReads, [RENTER], 'read once, for the renter of this conversation')
  assert.ok(w.mails[0].text.startsWith('Rae is interested in 12 Example St #3\nLooking for: 2 bed, move-in Feb 1, 2027\n'))
  assert.ok(w.mails[0].html.includes('>Looking for: 2 bed, move-in Feb 1, 2027</p>'))
  // The poster's answer: nothing is read for it.
  w.wait(30 * MIN)
  await w.say(POSTER, 'Yes.')
  assert.deepEqual(w.profileReads, [RENTER])
  assert.ok(!w.mails[w.mails.length - 1].text.includes('move-in'))

  for (const row of [{ show_move_in: false, move_in_date: '2027-02-01' }, { show_move_in: true, move_in_date: null }, null]) {
    const off = worldWithProfile(SHARE, row)
    await off.say(RENTER, 'Hi')
    assert.ok(off.mails[0].text.startsWith('Rae is interested in 12 Example St #3\n2 bed\n\nHi\n'), JSON.stringify(row))
    assert.doesNotMatch(off.mails[0].html + off.mails[0].text, /move-in|2027|Feb/)
  }
  // The read fails (the column is missing, the database is slow): the lead
  // still goes out, without the line.
  const broken = worldWithProfile(SHARE)
  broken.store.renterMoveIn = async () => { throw new Error('column does not exist') }
  const out = await broken.say(RENTER, 'Hi')
  assert.equal(out.queued, true)
  assert.ok(broken.mails[0].text.startsWith('Rae is interested in 12 Example St #3\n2 bed\n'))
  // A store that has no such method at all (an older one).
  const older = world({ env: SHARE })
  await older.say(RENTER, 'Hi')
  assert.ok(older.mails[0].text.startsWith('Rae is interested in 12 Example St #3\n2 bed\n'))
  // No budget, whatever the row holds.
  const rich = worldWithProfile(SHARE, { show_move_in: true, move_in_date: '2027-02-01', budget_min: 3000, budget_max: 4100 })
  await rich.say(RENTER, 'Hi')
  assert.doesNotMatch(rich.mails[0].html + rich.mails[0].text, /budget|4100|4,100|3000|3,000|\$/i)
})
