// Messaging, server side. Two jobs, one route:
//
//   POST /api/messages  { action, ... }   (signed in)
//     notify    { messageId }       the caller just sent this message: queue
//                                   ONE email to the other person for the
//                                   whole burst (see _messaging-store.js).
//                                   The message is already saved through
//                                   send_message() / start_conversation(),
//                                   where the limits live; this route reads
//                                   it back with the service role, so the
//                                   email can never say something the
//                                   database does not hold.
//     read      { conversationId }  the caller read the conversation: the
//                                   email waiting to go to them is cancelled.
//     closed    { conversationId }  the caller blocked it: both waiting
//                                   emails are cancelled.
//     emails_off                    the caller switched message emails off.
//
//   GET or POST /api/messages?u=<user>&t=<signature>
//     The unsubscribe link in those emails. GET shows a one-button page (so a
//     mail scanner that opens links cannot unsubscribe anyone); POST does it.
//
// Off unless MESSAGING_ENABLED=true. Outside Production, mail goes only to
// INQUIRY_TEST_RECIPIENT; with no test inbox set, nothing is sent.

import { checkUnsubscribe, esc, isUuid, messagingOn } from './_messaging.js'
import { cancelPending, makeMailer, makeStore, queueNotification } from './_messaging-store.js'

function page(res, status, title, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · Cuna</title></head>
<body style="margin:0;background:#F5F0E8;font-family:Arial,sans-serif;color:#2C2420">
<div style="max-width:440px;margin:0 auto;padding:56px 24px;text-align:center">
<p style="font-size:28px;font-family:Georgia,serif;color:#C4714A;margin:0 0 24px">Cuna</p>
<h1 style="font-size:22px;margin:0 0 12px">${esc(title)}</h1>
${body}
</div></body></html>`)
}

async function unsubscribe(req, res) {
  const u = String(req.query?.u || '')
  const t = String(req.query?.t || '')
  if (!checkUnsubscribe(u, t)) {
    return page(res, 400, 'This link did not work', '<p style="line-height:1.6;color:#6B5E57">Sign in to Cuna and switch message emails off under Profile.</p>')
  }
  if (req.method === 'GET') {
    return page(res, 200, 'Stop message emails?', `
<p style="line-height:1.6;color:#6B5E57">You will stop getting an email when someone writes to you on Cuna. Messages still reach your Cuna inbox.</p>
<form method="POST" action="/api/messages?u=${esc(u)}&amp;t=${esc(t)}"><button type="submit" style="margin-top:12px;background:#C4714A;color:#fff;border:0;border-radius:10px;padding:12px 24px;font-size:15px;font-weight:bold;cursor:pointer">Unsubscribe</button></form>`)
  }
  const store = makeStore()
  if (!store) return page(res, 503, 'Not available right now', '<p style="line-height:1.6;color:#6B5E57">Please try again later, or switch message emails off under Profile.</p>')
  try {
    await store.optOut(u)
    // An email already waiting to go to them is stopped too.
    const mail = makeMailer()
    if (mail) await cancelPending({ userId: u, reason: 'opted_out' }, { store, mail }).catch(err => console.error('Cancel after unsubscribe failed:', err.message))
  } catch (err) {
    console.error('Unsubscribe failed:', err.message)
    return page(res, 500, 'That did not work', '<p style="line-height:1.6;color:#6B5E57">Please try again, or switch message emails off under Profile.</p>')
  }
  return page(res, 200, 'You are unsubscribed', '<p style="line-height:1.6;color:#6B5E57">Cuna will no longer email you about new messages. You can switch them back on under Profile.</p>')
}

export default async function handler(req, res) {
  if (!messagingOn()) return res.status(404).json({ error: 'Not found' })

  if (req.query?.u || req.query?.t) {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end()
    return unsubscribe(req, res)
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const { action, messageId, conversationId } = req.body || {}
  const known = { notify: () => isUuid(messageId), read: () => isUuid(conversationId), closed: () => isUuid(conversationId), emails_off: () => true }
  if (!known[action] || !known[action]()) return res.status(400).json({ error: 'Bad request' })

  const store = makeStore()
  const mail = makeMailer()
  if (!store || !mail) return res.status(503).json({ error: 'Email is not set up here', queued: false })

  const auth = String(req.headers?.authorization || '')
  const userId = await store.userFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
  if (!userId) return res.status(401).json({ error: 'Sign in first' })

  try {
    if (action === 'emails_off') {
      const out = await cancelPending({ userId, reason: 'opted_out' }, { store, mail })
      return res.status(200).json({ ok: true, cancelled: out.cancelled })
    }
    if (action === 'read' || action === 'closed') {
      const conv = await store.conversation(conversationId)
      if (!conv || (userId !== conv.renter_id && userId !== conv.poster_id)) return res.status(404).json({ error: 'Not found' })
      const people = action === 'closed' ? [conv.renter_id, conv.poster_id] : [userId]
      let cancelled = 0
      for (const p of people) cancelled += (await cancelPending({ userId: p, conversationId, reason: action }, { store, mail })).cancelled
      return res.status(200).json({ ok: true, cancelled })
    }
    // notify. The message must be the caller's own: nobody can trigger an
    // email about a message they did not write.
    const message = await store.message(messageId)
    if (!message || message.sender_id !== userId) return res.status(404).json({ error: 'Not found' })
    const conv = await store.conversation(message.conversation_id)
    if (!conv) return res.status(404).json({ error: 'Not found' })
    // Writing in a conversation means having read it.
    await cancelPending({ userId, conversationId: conv.id, reason: 'read' }, { store, mail })
    const recipientId = userId === conv.renter_id ? conv.poster_id : conv.renter_id
    const out = await queueNotification({ conversationId: conv.id, recipientId }, { store, mail })
    return res.status(200).json({ ok: true, queued: out.queued, reason: out.reason, held: !!out.held })
  } catch (err) {
    console.error('Message email step failed:', action, err.message)
    return res.status(500).json({ error: 'Could not queue the email', queued: false })
  }
}
