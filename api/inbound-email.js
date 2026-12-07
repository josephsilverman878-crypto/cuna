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
//   3. The sender: the From address must be the address of the person that
//      reply address was given to. Anyone else is dropped.
//   4. Automatic replies (out of office and the like) are dropped.
// Then the quoted original and the signature are cut off, and the rest goes
// through deliver_email_reply(), which applies the same limits as the app.
// A webhook delivered twice adds one message (email_id is checked there).

import {
  bareEmail, htmlToText, inboundDomain, messagingOn, parseReplyAddress, replyByEmailOn, stripQuotedReply, verifyWebhook,
} from './_messaging.js'
import { deliverNotification, makeMailer, makeStore } from './_messaging-store.js'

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

// The decision, with everything it touches passed in (tested with fakes).
export async function handleInbound(event, { store, send, fetchEmail, env = process.env }) {
  const type = event?.type
  const data = event?.data || {}

  if (type === 'email.bounced' || type === 'email.complained') {
    // Stop writing to an address that bounces or marks Cuna as spam.
    if (env.VERCEL_ENV !== 'production') return { ignored: 'not_production' }
    const address = bareEmail((data.to || [])[0])
    const userId = address ? await store.profileIdByEmail(address) : null
    if (!userId) return { ignored: 'unknown_address' }
    await store.optOut(userId)
    return { optedOut: true }
  }
  if (type !== 'email.received') return { ignored: 'event' }

  const candidates = [...(data.to || []), ...(data.received_for || [])].map(bareEmail)
  let target = null
  for (const a of candidates) { target = parseReplyAddress(a, env); if (target) break }
  if (!target) return { ignored: 'address' }
  if (!data.email_id) return { ignored: 'no_email_id' }

  const conv = await store.conversation(target.conversationId)
  if (!conv) return { ignored: 'conversation' }
  const senderId = target.side === 'renter' ? conv.renter_id : conv.poster_id
  const person = await store.profile(senderId)
  const from = bareEmail(data.from)
  const test = bareEmail(env.INQUIRY_TEST_RECIPIENT)
  const allowed = [bareEmail(person?.email)]
  if (test && env.VERCEL_ENV !== 'production') allowed.push(test)
  if (!from || !allowed.includes(from)) return { ignored: 'sender' }

  const email = await fetchEmail(data.email_id)
  if (!email) return { ignored: 'no_body' }
  if (isAutomatic(email.headers)) return { ignored: 'automatic' }
  const body = stripQuotedReply(email.text || htmlToText(email.html))
  if (!body) return { ignored: 'empty' }

  let messageId
  try {
    messageId = await store.deliverReply(conv.id, senderId, body, String(data.email_id))
  } catch (err) {
    // Closed conversation or a limit: the database said no. Nothing to retry.
    return { ignored: 'refused', detail: err.message }
  }
  const out = await deliverNotification({ messageId }, { store, send, env })
  return { delivered: true, notified: out.sent }
}

export default async function handler(req, res) {
  if (!messagingOn() || !replyByEmailOn() || !inboundDomain()) return res.status(404).json({ error: 'Not found' })
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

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

  const store = makeStore()
  const send = makeMailer()
  if (!store || !send) return res.status(503).json({ error: 'Not set up' })
  const fetchEmail = async (id) => {
    const r = await fetch('https://api.resend.com/emails/receiving/' + encodeURIComponent(id), {
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY },
    })
    return r.ok ? r.json() : null
  }

  try {
    const out = await handleInbound(event, { store, send, fetchEmail })
    // Counts and reasons only in the log: never an address or any text.
    console.log('Inbound email:', JSON.stringify({ type: event?.type, ...out, detail: undefined }))
    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('Inbound email failed:', err.message)
    return res.status(500).json({ error: 'Failed' })
  }
}
