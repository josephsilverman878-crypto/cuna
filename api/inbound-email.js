// Replies by email. Resend calls this route when mail arrives at the leads
// subdomain (webhook event email.received). The reply is added to the Cuna
// conversation it answers, and the other person is told as for any message.
//
// Off unless MESSAGING_ENABLED=true AND MESSAGING_REPLY_BY_EMAIL=true, with
// MESSAGING_INBOUND_DOMAIN and RESEND_WEBHOOK_SECRET set.
//
// What is checked, in order:
//   1. The webhook signature, over the raw body (so only Resend can call).
//   2. The address the mail was sent to: r.<conversation>.<side>.<signature>.
//      The signature is ours, so the address cannot be made up or altered.
//      Each person in a conversation has their own address; a reply that
//      came through the renter's address is filed as the renter and nobody else.
//   3. The sender: the From address must be the address of the person that
//      reply address was given to.
//   4. Automatic replies (out of office and the like) are dropped silently.
//   5. The conversation is not blocked and its listing is still open.
// Then the quoted original and the signature are cut off, an attachment is
// replaced by one line saying it was not included, and the rest goes through
// deliver_email_reply(), which applies the same limits as the app. A webhook
// delivered twice adds one message (email_id is checked there).
//
// A reply that fails 2, 3 or 5 is rejected: the log gets the reason and
// nothing else, and the sender gets a short note pointing them to Cuna (never
// to a robot address, never for an automatic reply).

import {
  ATTACHMENT_LINE, DEFAULT_FROM, baseUrl, bareEmail, fromLine, htmlToText, inboundDomain, messagingOn, parseReplyAddress,
  recipientFor, renderRejectionNote, replyByEmailOn, stripQuotedReply, verifyWebhook,
} from './_messaging.js'
import { cancelPending, makeMailer, makeStore, queueNotification } from './_messaging-store.js'
import { looksLikeOutsideReply, parseOutsideReplyAddress } from './_outside.js'
import { handleOutsideInbound, makeOutsideStore, recordOutsideOutcome } from './_outside-store.js'

// The signature covers the exact bytes, so the body must not be parsed first.
export const config = { api: { bodyParser: false } }

async function rawBody(req) {
  if (typeof req.rawBody === 'string') return req.rawBody
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString('utf8')
  const chunks = []
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  return Buffer.concat(chunks).toString('utf8')
}

function headerValue(headers, name) {
  if (!headers) return ''
  if (Array.isArray(headers)) {
    const h = headers.find(x => String(x?.name || '').toLowerCase() === name)
    return String(h?.value || '')
  }
  const key = Object.keys(headers).find(k => k.toLowerCase() === name)
  return key ? String(headers[key]) : ''
}

export function isAutomatic(headers) {
  const auto = headerValue(headers, 'auto-submitted').toLowerCase()
  if (auto && auto !== 'no') return true
  if (/^(bulk|junk|auto_reply|list)$/i.test(headerValue(headers, 'precedence').trim())) return true
  return !!(headerValue(headers, 'x-autoreply') || headerValue(headers, 'x-autorespond') || headerValue(headers, 'x-auto-response-suppress'))
}

// Replies by email are fully switched on.
const inboundOn = (env = process.env) => messagingOn(env) && replyByEmailOn(env) && !!inboundDomain(env)

const ROBOT = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?|notifications?)([+.-]|@)/i
const OPEN_LISTING = ['active', 'in_contract']

// The decision, with everything it touches passed in (tested with fakes).
// `mail` is { send, cancel } as in _messaging-store.js. `outside` is the
// store for conversations with agents who are not on Cuna
// (api/_outside-store.js); without it this function is exactly stage 1.
export async function handleInbound(event, { store, mail, fetchEmail, env = process.env, now = () => Date.now(), outside = null }) {
  const type = event?.type
  const data = event?.data || {}

  if (type === 'email.bounced' || type === 'email.complained') {
    // An email to an outside agent bounced or was marked as spam: that
    // address is never written to again, and the auto-pause counts it.
    // A failure here is THROWN, never swallowed: the route then answers 500
    // and the provider delivers the event again (recording it twice changes
    // nothing). Answering 200 would lose the bounce for good: the address
    // would stay in use and the auto-pause would never count it.
    //
    // It must not hold up the older job below, though: an address of a
    // person ON Cuna that bounces still stops getting message emails first,
    // as it did before outside messaging existed, and then the failure is
    // thrown.
    let outsideError = null
    if (outside) {
      try {
        const out = await recordOutsideOutcome(event, { outside, mail, env })
        if (out.matched) return { outside: true, outcome: out.outcome, paused: out.paused }
      } catch (err) {
        outsideError = err
      }
    }
    const result = await (async () => {
      // Replies by email are off (see the handler): only the part above runs.
      if (!inboundOn(env)) return { ignored: 'off' }
      // Stop writing to an address that bounces or marks Cuna as spam.
      if (env.VERCEL_ENV !== 'production') return { ignored: 'not_production' }
      const address = bareEmail((data.to || [])[0])
      const userId = address ? await store.profileIdByEmail(address) : null
      if (!userId) return { ignored: 'unknown_address' }
      await store.optOut(userId)
      await cancelPending({ userId, reason: 'opted_out' }, { store, mail, now }).catch(() => {})
      return { optedOut: true }
    })()
    if (outsideError) throw outsideError
    return result
  }
  if (type !== 'email.received') return { ignored: 'event' }
  if (!inboundOn(env)) return { ignored: 'off' }

  const domain = inboundDomain(env)
  const candidates = [...(data.to || []), ...(data.received_for || [])].map(bareEmail)
  let target = null
  for (const a of candidates) { target = parseReplyAddress(a, env); if (target) break }
  // A reply in a conversation with an agent who is not on Cuna.
  if (!target && outside) {
    let outsideTarget = null
    for (const a of candidates) { outsideTarget = parseOutsideReplyAddress(a, env); if (outsideTarget) break }
    if (outsideTarget) {
      if (!data.email_id) return { ignored: 'no_email_id' }
      const rejectRenter = async (reason) => {
        const sender = bareEmail(data.from)
        const to = sender && !ROBOT.test(sender) ? recipientFor(sender, env) : ''
        if (!to) return { rejected: reason, noted: false }
        const note = renderRejectionNote({ inboxUrl: baseUrl(env) + '/inbox' })
        const sent = await mail.send({
          from: replyByEmailOn(env) ? fromLine('', env) : DEFAULT_FROM,
          to: [to], subject: note.subject, html: note.html, text: note.text,
          headers: { 'Auto-Submitted': 'auto-replied', 'X-Auto-Response-Suppress': 'All' },
        }).catch(() => ({ ok: false }))
        return { rejected: reason, noted: !!sent?.ok }
      }
      return handleOutsideInbound(event, outsideTarget, { outside, mail, fetchEmail, env, now, isAutomatic, reject: rejectRenter })
    }
    // Shaped like one but altered or made up: dropped without a note.
    if (candidates.some(a => looksLikeOutsideReply(a, env))) return { rejected: 'token', noted: false }
  }
  // An address shaped like a reply address that does not check out was made
  // up or altered. Mail to any other address here is not a reply at all.
  const looksLikeReply = candidates.some(a => domain && a.startsWith('r.') && a.endsWith('@' + domain))
  if (!target && !looksLikeReply) return { ignored: 'address' }
  if (!data.email_id) return { ignored: 'no_email_id' }

  const from = bareEmail(data.from)
  let email
  const loadEmail = async () => { if (email === undefined) email = (await fetchEmail(data.email_id)) || null; return email }

  // Rejected: the reason is all that is kept. The sender is told where to go.
  const reject = async (reason) => {
    let noted = false
    const body = await loadEmail()
    const to = from && !ROBOT.test(from) && body && !isAutomatic(body.headers) ? recipientFor(from, env) : ''
    if (to) {
      const note = renderRejectionNote({ inboxUrl: baseUrl(env) + '/inbox' })
      const out = await mail.send({
        from: replyByEmailOn(env) ? fromLine('', env) : DEFAULT_FROM,
        to: [to], subject: note.subject, html: note.html, text: note.text,
        headers: { 'Auto-Submitted': 'auto-replied', 'X-Auto-Response-Suppress': 'All' },
      }).catch(() => ({ ok: false }))
      noted = !!out?.ok
    }
    return { rejected: reason, noted }
  }

  if (!target) return reject('token')
  const conv = await store.conversation(target.conversationId)
  if (!conv) return reject('conversation')
  const senderId = target.side === 'renter' ? conv.renter_id : conv.poster_id
  const person = await store.profile(senderId)
  const test = bareEmail(env.INQUIRY_TEST_RECIPIENT)
  const allowed = [bareEmail(person?.email)]
  if (test && env.VERCEL_ENV !== 'production') allowed.push(test)
  if (!from || !allowed.includes(from)) return reject('sender')
  if (conv.renter_blocked_at || conv.poster_blocked_at) return reject('blocked')
  const listing = await store.listing(conv.listing_id)
  if (!listing || !OPEN_LISTING.includes(listing.status)) return reject('listing_closed')

  if (!(await loadEmail())) return { ignored: 'no_body' }
  if (isAutomatic(email.headers)) return { ignored: 'automatic' }
  let body = stripQuotedReply(email.text || htmlToText(email.html))
  const hadAttachment = (data.attachments || email.attachments || []).length > 0
  if (hadAttachment) body = (body ? body.slice(0, 3900) + '\n\n' : '') + ATTACHMENT_LINE
  if (!body) return { ignored: 'empty' }

  let messageId
  try {
    messageId = await store.deliverReply(conv.id, senderId, body, String(data.email_id))
  } catch {
    // A limit, or the conversation closed meanwhile: the database said no.
    return reject('refused')
  }
  // Replying means having read it; then the other person is told the usual way.
  await cancelPending({ userId: senderId, conversationId: conv.id, reason: 'read' }, { store, mail, now }).catch(() => {})
  const recipientId = senderId === conv.renter_id ? conv.poster_id : conv.renter_id
  const out = await queueNotification({ conversationId: conv.id, recipientId }, { store, mail, env, now })
  return { delivered: true, messageId, attachment: hadAttachment, queued: out.queued }
}

export default async function handler(req, res) {
  // With replies by email off this route does not exist, with one exception:
  // a bounce or a spam complaint for an email that went to an agent who is
  // not on Cuna is still recorded (signature checked as always), so that
  // address is never written to again and the auto-pause still counts it,
  // even after messaging or replies by email were switched off.
  const on = inboundOn()
  if (!on && !process.env.RESEND_WEBHOOK_SECRET) return res.status(404).json({ error: 'Not found' })
  if (req.method !== 'POST') return on ? res.status(405).json({ error: 'Method not allowed' }) : res.status(404).json({ error: 'Not found' })

  const raw = await rawBody(req)
  const ok = verifyWebhook({
    secret: process.env.RESEND_WEBHOOK_SECRET,
    id: req.headers['svix-id'], timestamp: req.headers['svix-timestamp'], signature: req.headers['svix-signature'],
    rawBody: raw,
  })
  // `bytes` says whether the raw body was readable here, which is the one
  // thing about this route that only a deployed function can show.
  if (!ok) return res.status(401).json({ error: 'Bad signature', bytes: Buffer.byteLength(raw) })

  let event
  try { event = JSON.parse(raw) } catch { return res.status(400).json({ error: 'Bad body' }) }

  const outcome = event?.type === 'email.bounced' || event?.type === 'email.complained'
  if (!on && !outcome) return res.status(404).json({ error: 'Not found' })
  const store = makeStore()
  const mail = makeMailer()
  if (!store || !mail) return res.status(503).json({ error: 'Not set up' })
  const outside = makeOutsideStore()
  const fetchEmail = async (id) => {
    const r = await fetch('https://api.resend.com/emails/receiving/' + encodeURIComponent(id), {
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY },
    })
    return r.ok ? r.json() : null
  }

  try {
    const out = await handleInbound(event, { store, mail, fetchEmail, outside })
    // Reasons only in the log: never an address, a message id or any text.
    console.log('Inbound email:', JSON.stringify({ type: event?.type, ...out, messageId: undefined }))
    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('Inbound email failed:', err.message)
    return res.status(500).json({ error: 'Failed' })
  }
}
