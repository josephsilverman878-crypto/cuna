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
import { cancelPending, queueNotification } from '../api/_messaging-store.js'
import { handleInbound, isAutomatic } from '../api/inbound-email.js'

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
    conv: { id: CONV, listing_id: 'l1', renter_id: RENTER, poster_id: POSTER, renter_blocked_at: null, poster_blocked_at: null },
    listing: { id: 'l1', address: '12 Example St #3', bedrooms: 2, price: 3400, listing_type: 'rental', status: 'active' },
    messages: [], reads: new Map(), batches: [], optedOut: new Set(), mails: [], cancelled: [], delivered: [],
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
  }
  w.mail = {
    async send(payload) {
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
const emailBody = async () => ({ text: 'Yes it is.\n\nOn Mon Cuna <hello@hellocuna.com> wrote:\n> Is it still available?', headers: {} })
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

// ---------------------------------------------------------------- what the emails say
test('a message to an agent on Cuna: the home and the person in the subject, the message first, one way to answer', async () => {
  const w = world({ env: DIRECT })
  await w.say(RENTER, 'Is it still available?')
  w.wait(3 * MIN)
  const mail = w.inbox()[0]
  assert.equal(mail.subject, 'Message about 2 bed at 12 Example St #3 from Rae Renter')
  assert.deepEqual(mail.to, [POSTER_EMAIL])
  assert.equal(mail.from, 'Cuna <hello@hellocuna.com>')
  const unsubscribe = mail.headers['List-Unsubscribe'].slice(1, -1)
  // Replies by email off: Reply-To is the renter's own address, and the
  // email says that is where a reply goes.
  assert.equal(mail.reply_to, RENTER_EMAIL)
  assert.equal(mail.text, [
    'Rae Renter wrote about the 2 bed at 12 Example St #3 ($3,400/mo):',
    '',
    'Is it still available?',
    '',
    "Reply to this email to answer Rae. Your reply goes straight to Rae's own email address and will not show in Messages on Cuna.",
    '',
    'Answer on Cuna: https://hellocuna.com/inbox/' + CONV,
    '',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
    'You get this email because someone wrote to you on Cuna. Unsubscribe from message emails: ' + unsubscribe,
    'Messages still reach you on Cuna, under Messages.',
  ].join('\n'))
  for (const part of [mail.html, mail.text]) {
    assert.ok(part.includes('Reply to this email to answer Rae.'))
    assert.ok(part.includes(COMPANY_FOOTER))
    assert.ok(part.includes('Is it still available?'))
    assert.ok(part.includes('https://hellocuna.com/inbox/' + CONV))
    assert.ok(/[Uu]nsubscribe/.test(part))
    assert.ok(!part.includes('!') && !part.includes('—'))
  }
  assert.doesNotMatch(mail.html, /<h[1-6]|display:inline-block/, 'no banner and no button')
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
    'Pat Poster replied about the 2 bed at 12 Example St #3 ($3,400/mo):',
    '',
    'Yes. Saturday at 11 works.',
    '',
    'Reply to this email to answer Pat. Your reply is added to the conversation on Cuna. Attachments are not passed on.',
    '',
    'View on Cuna: https://hellocuna.com/inbox/' + CONV,
    '',
    'Stay alert: never send money or personal financial information before independently verifying who you are dealing with. Cuna never processes payments.',
    '',
    'Cuna LLC, 433 Broadway, New York, NY 10013',
    'You get this email because someone wrote to you on Cuna. Unsubscribe from message emails: ' + unsubscribe,
    'Messages still reach you on Cuna, under Messages.',
  ].join('\n'))
  for (const part of [mail.html, mail.text]) {
    assert.ok(part.includes('Yes. Saturday at 11 works.'))
    assert.ok(part.includes('12 Example St #3'))
    assert.ok(part.includes('($3,400/mo)'))
    assert.ok(part.includes('View on Cuna'))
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
    assert.ok(!everything.includes('hello@hellocuna.com'))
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
  assert.equal(mail.subject, 'Message about studio at A <b> from i x /i')
  assert.ok(typeof mail.text === 'string' && mail.text.includes('<script>1</script>'), 'the plain-text part is plain text')
  assert.equal(bedsLabel(null), 'Home')
})

test('the subject of a message email is worked out one way, so a conversation threads', () => {
  const listing = { address: '123 Main St #4B', bedrooms: 2, price: 3200, listing_type: 'rental' }
  assert.equal(messageSubject({ to: 'poster', listing, senderName: 'Jane Roe' }), 'Message about 2 bed at 123 Main St #4B from Jane Roe')
  assert.equal(messageSubject({ to: 'poster', listing: { ...listing, bedrooms: 0 }, senderName: 'Jane Roe' }), 'Message about studio at 123 Main St #4B from Jane Roe')
  assert.equal(messageSubject({ to: 'poster', listing: { ...listing, bedrooms: null }, senderName: '' }), 'Message about 123 Main St #4B')
  // the renter's side keeps the subject it always had: old conversations go on threading
  assert.equal(messageSubject({ to: 'renter', listing, senderName: 'Pat Poster' }), 'Pat Poster replied about 2 bed at 123 Main St #4B')
  assert.equal(messageSubject({ to: 'renter', listing: { ...listing, bedrooms: 0 }, senderName: 'Pat Poster' }), 'Pat Poster replied about Studio at 123 Main St #4B')
  // no bedrooms saved, no name: no "Home at" placeholder, and the same word for the sender as the body uses
  assert.equal(messageSubject({ to: 'renter', listing: { ...listing, bedrooms: null }, senderName: '' }), 'The agent replied about 123 Main St #4B')
  const nameless = renderMessageEmail({ to: 'renter', listing: { ...listing, bedrooms: null }, senderName: '', messages: [{ body: 'Yes', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'direct' })
  assert.match(nameless.text, /^The agent replied about 123 Main St #4B \(\$3,200\/mo\):/)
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
  assert.match(b.text, /10:00 AM\ntwo\n\n10:01 AM\nthree\n/)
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
  assert.match(named.text, /^Jane Roe wrote about the 3 bed at 9 Oak Ave #2 \(\$1,250,000\):/)
  assert.match(anon.text, /^A buyer wrote about the 3 bed at 9 Oak Ave #2/)
  assert.match(anon.text, /Reply to this email to answer the buyer\. Your reply goes straight to the buyer's own email address/)
  // a rental with no name on the profile says "renter"
  const rent = renderMessageEmail({ ...base, listing: { ...listing, listing_type: 'rental', price: 3200 }, to: 'poster', senderName: '', replyMode: 'direct' })
  assert.match(rent.text, /^A renter wrote about the 3 bed at 9 Oak Ave #2 \(\$3,200\/mo\):/)
})

test('an email never says "Reply to this email" when a reply would reach nobody', async () => {
  const mail = renderMessageEmail({ to: 'poster', listing: { address: 'A', bedrooms: 1 }, senderName: 'Jane Roe', messages: [{ body: 'Hi', created_at: '2026-12-08T15:00:00Z' }], threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'app' })
  assert.doesNotMatch(mail.html + mail.text, /Reply to this email/)
  assert.ok(mail.text.includes('Answer on Cuna: https://x/inbox/1'))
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
  assert.equal(stripQuotedReply('Yes, Saturday at 2 works.\n\nOn Mon, Dec 7, 2026 at 10:01 AM Cuna <hello@hellocuna.com> wrote:\n> New lead from Cuna\n> text'), 'Yes, Saturday at 2 works.')
  assert.equal(stripQuotedReply('Sure.\r\n\r\nOn Mon, Dec 7, 2026 at 10:01 AM Cuna\r\n<hello@hellocuna.com> wrote:\r\n> q'), 'Sure.')
  assert.equal(stripQuotedReply('It is available.\n-- \nPat Poster\nLicensed salesperson'), 'It is available.')
  assert.equal(stripQuotedReply('Come by at 5.\n\nSent from my iPhone'), 'Come by at 5.')
  assert.equal(stripQuotedReply('Ok\n\n________________________________\nFrom: Cuna <hello@hellocuna.com>\nSent: Monday\nTo: Pat\nSubject: New lead'), 'Ok')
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

test('a reply that fails a check is rejected, nothing is added, and the sender gets a short note', async () => {
  const flip = (a) => a.replace(/(.)@/, (m, c) => (c === 'f' ? 'e' : 'f') + '@')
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
    ['token', { to: [flip(replyAddress(CONV, 'poster', ENV))] }],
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
