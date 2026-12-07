// Messaging, server side. Two jobs, one route:
//
//   POST /api/messages  { action: 'notify', messageId }   (signed in)
//     Emails the other person in the conversation about a message the caller
//     just sent. The message is already saved: the browser saved it through
//     send_message() / start_conversation(), where the limits live. This
//     route only reads it back with the service role and sends the email, so
//     the email can never say something the database does not hold.
//
//   GET or POST /api/messages?u=<user>&t=<signature>
//     The unsubscribe link in those emails. GET shows a one-button page (so a
//     mail scanner that opens links cannot unsubscribe anyone); POST does it.
//
// Off unless MESSAGING_ENABLED=true. Outside Production, mail goes only to
// INQUIRY_TEST_RECIPIENT; with no test inbox set, nothing is sent.

import { checkUnsubscribe, esc, isUuid, messagingOn } from './_messaging.js'
import { deliverNotification, makeMailer, makeStore } from './_messaging-store.js'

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
  const { action, messageId } = req.body || {}
  if (action !== 'notify' || !isUuid(messageId)) return res.status(400).json({ error: 'Bad request' })

  const store = makeStore()
  const send = makeMailer()
  if (!store || !send) return res.status(503).json({ error: 'Email is not set up here', sent: false })

  const auth = String(req.headers?.authorization || '')
  const userId = await store.userFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
  if (!userId) return res.status(401).json({ error: 'Sign in first' })

  try {
    // senderId pins the message to the caller: nobody can trigger an email
    // about a message they did not write.
    const out = await deliverNotification({ messageId, senderId: userId }, { store, send })
    return res.status(200).json({ ok: true, sent: out.sent, reason: out.reason })
  } catch (err) {
    console.error('Message notify failed:', err.message)
    return res.status(500).json({ error: 'Could not send the email', sent: false })
  }
}
