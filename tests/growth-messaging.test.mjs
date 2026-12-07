// Messaging: the server pieces, with a fake store and a fake mailer. No
// network, no database, no email.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  COMPANY_FOOTER, bareEmail, bedsLabel, checkUnsubscribe, htmlToText, parseReplyAddress, recipientFor,
  renderMessageEmail, replyAddress, replyByEmailOn, stripQuotedReply, unsubscribeUrl, verifyWebhook,
} from '../api/_messaging.js'
import { deliverNotification } from '../api/_messaging-store.js'
import { handleInbound, isAutomatic } from '../api/inbound-email.js'

const CONV = '11111111-2222-4333-8444-555555555555'
const RENTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const POSTER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ENV = {
  MESSAGING_ENABLED: 'true', MESSAGING_REPLY_BY_EMAIL: 'true', MESSAGING_INBOUND_DOMAIN: 'leads.hellocuna.com',
  LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret', VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com',
}
const DIRECT = { ...ENV, MESSAGING_REPLY_BY_EMAIL: 'false' }

function fakeStore(over = {}) {
  const state = {
    message: { id: 'm1', conversation_id: CONV, sender_id: RENTER, body: 'Is it still available?', created_at: '2026-12-07T15:00:00Z', notified_at: null },
    conv: { id: CONV, listing_id: 'l1', renter_id: RENTER, poster_id: POSTER, renter_blocked_at: null, poster_blocked_at: null },
    optedOut: new Set(), delivered: [], ...over,
  }
  return {
    state,
    async claimMessage(id, senderId) {
      const m = state.message
      if (!m || m.id !== id || m.notified_at || (senderId && m.sender_id !== senderId)) return null
      m.notified_at = 'now'
      return m
    },
    async unclaimMessage() { state.message.notified_at = null },
    async conversation(id) { return id === CONV ? state.conv : null },
    async listing() { return { id: 'l1', address: '12 Example St #3', bedrooms: 2, price: 3400, listing_type: 'rental' } },
    async profile(id) {
      return id === RENTER ? { id, name: 'Rae Renter', email: 'rae@example.com' } : { id, name: 'Pat Poster', email: 'pat@brokerage.example' }
    },
    async profileIdByEmail(email) { return email === 'pat@brokerage.example' ? POSTER : null },
    async optedOut(id) { return state.optedOut.has(id) },
    async optOut(id) { state.optedOut.add(id) },
    async deliverReply(conv, sender, body, emailId) {
      state.delivered.push({ conv, sender, body, emailId })
      state.message = { id: 'm2', conversation_id: conv, sender_id: sender, body, notified_at: null }
      return 'm2'
    },
  }
}
function fakeMailer(ok = true) {
  const sent = []
  const send = async (p) => { sent.push(p); return ok }
  return { sent, send }
}

test('the lead email has the required subject, line, footer and unsubscribe link', async () => {
  const store = fakeStore(); const { sent, send } = fakeMailer()
  const out = await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: DIRECT })
  assert.equal(out.sent, true)
  assert.equal(sent.length, 1)
  const mail = sent[0]
  assert.equal(mail.subject, 'New lead from Cuna: 2 bed at 12 Example St #3')
  assert.deepEqual(mail.to, ['pat@brokerage.example'])
  for (const part of [mail.html, mail.text]) {
    assert.ok(part.includes('Reply to this email, or answer on Cuna.'))
    assert.ok(part.includes(COMPANY_FOOTER))
    assert.ok(part.includes('Is it still available?'))
    assert.ok(part.includes('https://hellocuna.com/inbox/' + CONV))
    assert.ok(/[Uu]nsubscribe/.test(part))
  }
  assert.ok(mail.headers['List-Unsubscribe'].startsWith('<https://hellocuna.com/api/messages?u=' + POSTER))
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
})

test('reply-by-email off: Reply-To is the renter and the email says so', async () => {
  const store = fakeStore(); const { sent, send } = fakeMailer()
  await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: DIRECT })
  assert.equal(sent[0].reply_to, 'rae@example.com')
  assert.ok(sent[0].text.includes("goes straight to the renter's own email address"))
})

test('reply-by-email on: Reply-To is the signed address for the poster side', async () => {
  const store = fakeStore(); const { sent, send } = fakeMailer()
  await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: ENV })
  const parsed = parseReplyAddress(sent[0].reply_to, ENV)
  assert.deepEqual(parsed, { conversationId: CONV, side: 'poster' })
  assert.ok(sent[0].text.includes('added to the conversation on Cuna'))
  assert.ok(!sent[0].text.includes('rae@example.com'))
})

test('one message is one email, and only its sender can trigger it', async () => {
  const store = fakeStore(); const { sent, send } = fakeMailer()
  const other = await deliverNotification({ messageId: 'm1', senderId: POSTER }, { store, send, env: DIRECT })
  assert.equal(other.sent, false)
  await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: DIRECT })
  const again = await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: DIRECT })
  assert.equal(again.reason, 'already_handled')
  assert.equal(sent.length, 1)
})

test('no email to someone who opted out, or in a blocked conversation', async () => {
  let store = fakeStore({ optedOut: new Set([POSTER]) }); let m = fakeMailer()
  assert.equal((await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send: m.send, env: DIRECT })).reason, 'opted_out')
  store = fakeStore(); store.state.conv.poster_blocked_at = 'x'; m = fakeMailer()
  assert.equal((await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send: m.send, env: DIRECT })).reason, 'closed')
  assert.equal(m.sent.length, 0)
})

test('outside Production mail goes only to the test inbox, or nowhere', async () => {
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'preview' }), '')
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'preview', INQUIRY_TEST_RECIPIENT: 'test@example.com' }), 'test@example.com')
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'production', INQUIRY_TEST_RECIPIENT: 'test@example.com' }), 'test@example.com')
  assert.equal(recipientFor('real@example.com', { VERCEL_ENV: 'production' }), 'real@example.com')
  const store = fakeStore(); const { sent, send } = fakeMailer()
  const out = await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: { ...DIRECT, VERCEL_ENV: 'preview' } })
  assert.equal(out.reason, 'no_recipient')
  assert.equal(sent.length, 0)
})

test('a failed send releases the message so it can be tried again', async () => {
  const store = fakeStore(); const { send } = fakeMailer(false)
  const out = await deliverNotification({ messageId: 'm1', senderId: RENTER }, { store, send, env: DIRECT })
  assert.equal(out.reason, 'send_failed')
  assert.equal(store.state.message.notified_at, null)
})

test('the message body is escaped in the HTML email', () => {
  const mail = renderMessageEmail({ to: 'poster', listing: { address: 'A <b>', bedrooms: 0 }, senderName: '<i>x</i>', body: '<script>1</script>', threadUrl: 'https://x/inbox/1', unsubscribe: 'https://x/u', replyMode: 'direct' })
  assert.ok(!mail.html.includes('<script>'))
  assert.ok(mail.html.includes('&lt;script&gt;'))
  assert.equal(mail.subject, 'New lead from Cuna: Studio at A <b>')
  assert.equal(bedsLabel(null), 'Home')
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

function inbound(over = {}) {
  return { type: 'email.received', data: { email_id: 'em_123456', from: 'Pat Poster <pat@brokerage.example>', to: [replyAddress(CONV, 'poster', ENV)], ...over } }
}
const emailBody = async () => ({ text: 'Yes it is.\n\nOn Mon Cuna <hello@hellocuna.com> wrote:\n> Is it still available?', headers: {} })

test('an email reply from the right person is added and the other side is told', async () => {
  const store = fakeStore(); const { sent, send } = fakeMailer()
  const out = await handleInbound(inbound(), { store, send, fetchEmail: emailBody, env: ENV })
  assert.equal(out.delivered, true)
  assert.deepEqual(store.state.delivered, [{ conv: CONV, sender: POSTER, body: 'Yes it is.', emailId: 'em_123456' }])
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].to, ['rae@example.com'])
  assert.deepEqual(parseReplyAddress(sent[0].reply_to, ENV), { conversationId: CONV, side: 'renter' })
})

test('an email reply is dropped when the sender, address or content is wrong', async () => {
  const run = async (event, fetchEmail = emailBody) => {
    const store = fakeStore(); const { sent, send } = fakeMailer()
    const out = await handleInbound(event, { store, send, fetchEmail, env: ENV })
    assert.equal(store.state.delivered.length, 0)
    assert.equal(sent.length, 0)
    return out.ignored
  }
  assert.equal(await run(inbound({ from: 'someone@else.example' })), 'sender')
  assert.equal(await run(inbound({ from: 'rae@example.com' })), 'sender') // the renter cannot post as the poster
  assert.equal(await run(inbound({ to: ['hello@leads.hellocuna.com'] })), 'address')
  assert.equal(await run(inbound({ to: [replyAddress(CONV, 'poster', ENV).replace(/(.)@/, (m, c) => (c === 'f' ? 'e' : 'f') + '@')] })), 'address')
  assert.equal(await run(inbound(), async () => ({ text: '> quoted only', headers: {} })), 'empty')
  assert.equal(await run(inbound(), async () => ({ text: 'I am away.', headers: { 'Auto-Submitted': 'auto-replied' } })), 'automatic')
  assert.equal(await run({ type: 'email.sent', data: {} }), 'event')
  assert.equal(isAutomatic([{ name: 'Precedence', value: 'bulk' }]), true)
  assert.equal(isAutomatic({ 'auto-submitted': 'no' }), false)
})

test('a bounce or spam complaint switches message emails off for that address', async () => {
  const store = fakeStore(); const { send } = fakeMailer()
  const out = await handleInbound({ type: 'email.bounced', data: { to: ['pat@brokerage.example'] } }, { store, send, fetchEmail: emailBody, env: ENV })
  assert.equal(out.optedOut, true)
  assert.ok(store.state.optedOut.has(POSTER))
  const preview = await handleInbound({ type: 'email.complained', data: { to: ['pat@brokerage.example'] } }, { store: fakeStore(), send, fetchEmail: emailBody, env: { ...ENV, VERCEL_ENV: 'preview' } })
  assert.equal(preview.ignored, 'not_production')
})
