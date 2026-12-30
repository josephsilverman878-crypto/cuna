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
//                                   database does not hold. Calling it again
//                                   while that email is still waiting and
//                                   nothing has changed does nothing, and
//                                   there is an hourly limit on queueing
//                                   (QUEUE_CHANGES_PER_HOUR), so the route
//                                   cannot be looped to use up the email
//                                   provider's rate limit.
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
//
// Messages to agents of homes found on the web (OUTSIDE_MESSAGING_ENABLED,
// api/_outside.js) use this route too, because Vercel Hobby allows 12
// functions:
//
//   GET or POST /api/messages?oa=<agent>&t=<signature>
//     "Don't email me again", the link in every email to an outside agent.
//     Checked BEFORE every flag, so it works with everything switched off
//     and while the feature is paused. POST does it at once (mail apps send
//     the one-click POST themselves); GET shows a one-button page, so a mail
//     scanner that opens links cannot put anyone on the list by accident.
//
//   POST /api/messages  { action, ... }   (signed in)
//     outside_send    { card, contact, proof, expiresAt, message }
//                     the renter tapped Send on the confirmation card
//     outside_notify  { messageId }       a follow-up was saved: queue the email
//     outside_read    { conversationId }  cancel the email waiting for me
//     outside_closed  { conversationId }  I blocked it: cancel both
//     outside_admin_stop { email | domain }  an admin adds an address or a
//                     whole domain to the do-not-contact list
//
// "Add your photos" (OUTSIDE_CLAIM_ENABLED, api/_claim.js) is here as well,
// for the same reason. Both answer 404 with the flag off:
//
//   POST /api/messages  { action: 'claim_check', token }
//                     what the /claim page shows. No sign-in: the agent has
//                     no account yet. It reads only.
//   POST /api/messages  { action: 'claim_finish', token, listing_id, authorized }
//                     (signed in) the agent's listing is live: record which
//                     conversation it was about. Works once per link.

import { checkUnsubscribe, esc, isUuid, messagingOn } from './_messaging.js'
import { cancelPending, makeMailer, makeStore, queueNotification } from './_messaging-store.js'
import { checkOutsideStop, outsideNo, outsideOn } from './_outside.js'
import { claimCheck, claimFinish, claimNo, claimOn, makeClaimStore, readClaimToken } from './_claim.js'
import { makeBudget, readLeadClick } from './_email-budget.js'
import { baseUrl, safeEqual, sign } from './_links.js'
import {
  cancelOutsidePending, makeOutsideStore, queueOutsideNotification, resolveMxDefault, sendFirstContact, stopAgent,
} from './_outside-store.js'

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
<p style="line-height:1.6;color:#6B5E57">You will stop getting an email when someone writes to you on Cuna. Messages still reach you on Cuna.</p>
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

// "Don't email me again" for an agent who is not on Cuna. Permanent, no
// account, no confirmation email. Everything it needs is passed in, so the
// tests run it with fakes and with every flag off.
export async function outsideStop(req, res, { outside = makeOutsideStore(), mail = makeMailer(), env = process.env } = {}) {
  const agentId = String(req.query?.oa || '')
  const t = String(req.query?.t || '')
  const contact = '<p style="line-height:1.6;color:#6B5E57">Write to support@hellocuna.com and Cuna will stop emailing you.</p>'
  if (!checkOutsideStop(agentId, t, env)) return page(res, 400, 'This link did not work', contact)
  if (req.method === 'GET') {
    return page(res, 200, 'Stop emails from Cuna?', `
<p style="line-height:1.6;color:#6B5E57">Cuna will never email this address again. This is permanent and takes effect at once.</p>
<form method="POST" action="/api/messages?oa=${esc(agentId)}&amp;t=${esc(t)}"><button type="submit" style="margin-top:12px;background:#C4714A;color:#fff;border:0;border-radius:10px;padding:12px 24px;font-size:15px;font-weight:bold;cursor:pointer">Don&#39;t email me again</button></form>`)
  }
  if (!outside) return page(res, 503, 'Not available right now', contact)
  let out
  try {
    out = await stopAgent({ agentId, reason: 'asked' }, { outside, mail })
  } catch (err) {
    console.error('Outside stop failed:', err.message)
    return page(res, 500, 'That did not work', contact)
  }
  // "Done" is said only when the address really went on the list.
  if (!out?.listed) return page(res, 404, 'Cuna could not find this address', contact)
  return page(res, 200, 'Done', '<p style="line-height:1.6;color:#6B5E57">Cuna will not email this address again.</p>')
}

// The signed-in actions for conversations with outside agents.
export async function outsideAction(action, body, userId, { outside, mail, env = process.env, now, resolveMx = resolveMxDefault, claims = null }) {
  if (action === 'outside_admin_stop') {
    // Works with the feature off: the list is permanent.
    if (!(await outside.isAdmin(userId))) return { status: 403, json: { error: 'Admins only' } }
    const email = String(body.email || '').trim().toLowerCase()
    const domain = String(body.domain || '').trim().toLowerCase().replace(/^@/, '')
    if (!email === !domain) return { status: 400, json: { error: 'Give an address or a domain' } }
    try {
      const out = await stopAgent({ email: email || null, domain: domain || null, reason: 'admin' }, { outside, mail })
      return { status: 200, json: { ok: true, listed: out.listed, agents: out.agents } }
    } catch (err) {
      if (err?.refusal) return { status: 400, json: { error: err.message } }
      throw err
    }
  }
  if (!outsideOn(env)) return { status: 404, json: { error: 'Not found' } }
  if (action === 'outside_send') {
    const out = await sendFirstContact({ userId, card: body.card, contact: body.contact, proof: body.proof, expiresAt: body.expiresAt, message: body.message }, { outside, mail, env, now, resolveMx, claims })
    return { status: 200, json: out }
  }
  if (action === 'outside_notify') {
    // The message must be the caller's own, in their own conversation.
    const message = await outside.message(body.messageId)
    const conv = message ? await outside.conversation(message.conversation_id) : null
    if (!conv || conv.renter_id !== userId || message.sender !== 'renter') return { status: 404, json: { error: 'Not found' } }
    await cancelOutsidePending({ conversationId: conv.id, sides: ['renter'], reason: 'read' }, { outside, mail, now })
    const out = await queueOutsideNotification({ conversationId: conv.id, toSide: 'agent' }, { outside, mail, env, now })
    // Email is the only way a message reaches an agent who is not on Cuna,
    // so "no email is going out" is told to the renter, not just logged.
    // ('nothing_unsent' is fine: an email already holds this message.)
    // Held by the daily email budget: an email IS on its way, tomorrow.
    const delivered = out.queued || out.reason === 'nothing_unsent' || out.heldForTomorrow === true
    return { status: 200, json: { ok: true, queued: !!out.queued, delivered, reason: out.reason || null, held: !!out.held, ...(out.heldForTomorrow ? { tomorrow: true } : {}) } }
  }
  // outside_read, outside_closed
  const conv = await outside.conversation(body.conversationId)
  if (!conv || conv.renter_id !== userId) return { status: 404, json: { error: 'Not found' } }
  const sides = action === 'outside_closed' ? ['renter', 'agent'] : ['renter']
  const out = await cancelOutsidePending({ conversationId: conv.id, sides, reason: action === 'outside_closed' ? 'closed' : 'read' }, { outside, mail, now })
  return { status: 200, json: { ok: true, cancelled: out.cancelled } }
}

// The two "Add your photos" actions. They do not wait for the messaging flag
// or the email provider: a link in an email that already went out must keep
// working while OUTSIDE_CLAIM_ENABLED is on, and stop when it is off.
//   deps: { claims, env, now }   claims: makeClaimStore(), or null
//         budget: the daily email budget, or null. With it, the first
//         look at a claim link counts as a click on "Post your Cuna free"
//         for that conversation's lead email (counted once, by Cuna's own
//         server; no link of another company is involved).
export async function claimAction(action, body, bearer, { claims, env = process.env, now, budget = null } = {}) {
  if (!claimOn(env)) return { status: 404, json: { error: 'Not found' } }
  const deps = { claims, env }
  if (now) deps.now = now
  const token = typeof body?.token === 'string' ? body.token.slice(0, 200) : ''
  if (!token) return { status: 400, json: claimNo('bad') }
  // The signature first: a token Cuna did not sign (or one past its day)
  // costs no database read and no sign-in lookup.
  const read = readClaimToken(token, env, now ? now() : Date.now())
  if (!read.ok) return { status: 200, json: claimNo(read.reason) }
  if (action === 'claim_check') {
    // Never in the way of the page: a count that fails is only not counted.
    if (budget) await Promise.resolve().then(() => budget.click(read.conversationId)).catch(() => false)
    return claimCheck({ token }, deps)
  }
  const userId = claims ? await claims.userFromToken(bearer) : null
  if (!userId) return { status: 401, json: claimNo('sign_in') }
  return claimFinish({ token, listingId: String(body?.listing_id || ''), userId, authorized: body?.authorized === true }, deps)
}
const CLAIM_ACTIONS = ['claim_check', 'claim_finish']

// "Post your Cuna free" in an email to an outside agent, when it leads to
// /for-brokers. GET /api/messages?lc=<conversation>&d=brokers&s=<signature>
// counts the click and sends the browser on. Where it goes is one of a
// fixed list (CLICK_DESTINATIONS in api/_email-budget.js), chosen by a short
// word the signature covers: the link cannot be made to lead anywhere else.
// A link that does not check out still lands on the same page, uncounted,
// so a mangled link in an old email is never a dead end. Works with every
// flag off, like the stop link: the email is already in someone's inbox.
export async function leadClick(req, res, { env = process.env, budget } = {}) {
  const read = readLeadClick(req.query, { signFn: sign, safeEqualFn: safeEqual, env })
  if (read) {
    const b = budget !== undefined ? budget : makeBudget(env)
    if (b) await Promise.resolve().then(() => b.click(read.ref)).catch(() => false)
  }
  res.statusCode = 302
  res.setHeader('Location', baseUrl(env) + (read ? read.path : '/for-brokers'))
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  return res.end()
}

const OUTSIDE_ACTIONS = {
  outside_send: (b) => !!b.card && !!b.contact && typeof b.message === 'string',
  outside_notify: (b) => isUuid(b.messageId),
  outside_read: (b) => isUuid(b.conversationId),
  outside_closed: (b) => isUuid(b.conversationId),
  outside_admin_stop: (b) => typeof (b.email || b.domain) === 'string',
}

export default async function handler(req, res) {
  // First, and with every flag off: an agent's "Don't email me again".
  if (req.query?.oa) {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end()
    return outsideStop(req, res)
  }
  // "Post your Cuna free" from a lead email: counted, then sent on.
  if (req.query?.lc) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end()
    return leadClick(req, res)
  }
  // "Add your photos": its own flag, checked inside. Nothing is read from the
  // address bar here, only from a POST body.
  if (req.method === 'POST' && CLAIM_ACTIONS.includes(String(req.body?.action || ''))) {
    try {
      const auth = String(req.headers?.authorization || '')
      const out = await claimAction(req.body.action, req.body, auth.startsWith('Bearer ') ? auth.slice(7).trim() : null, { claims: claimOn() ? makeClaimStore() : null, budget: claimOn() ? makeBudget() : null })
      res.setHeader('Cache-Control', 'no-store')
      return res.status(out.status).json(out.json)
    } catch (err) {
      console.error('Claim step failed:', req.body.action, String(err?.message || '').slice(0, 120))
      return res.status(500).json(claimNo('error'))
    }
  }
  if (!messagingOn()) return res.status(404).json({ error: 'Not found' })

  if (req.query?.u || req.query?.t) {
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end()
    return unsubscribe(req, res)
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const { action, messageId, conversationId } = req.body || {}
  const known = { notify: () => isUuid(messageId), read: () => isUuid(conversationId), closed: () => isUuid(conversationId), emails_off: () => true }
  const isOutside = Object.hasOwn(OUTSIDE_ACTIONS, String(action))
  if (isOutside ? !OUTSIDE_ACTIONS[action](req.body || {}) : (!known[action] || !known[action]())) return res.status(400).json({ error: 'Bad request' })

  const store = makeStore()
  const mail = makeMailer()
  if (!store || !mail) return res.status(503).json({ error: 'Email is not set up here', queued: false })

  const auth = String(req.headers?.authorization || '')
  const userId = await store.userFromToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : null)
  if (!userId) return res.status(401).json(isOutside ? outsideNo('sign_in') : { error: 'Sign in first' })

  if (isOutside) {
    try {
      const out = await outsideAction(action, req.body || {}, userId, { outside: makeOutsideStore(), mail, claims: claimOn() ? makeClaimStore() : null })
      return res.status(out.status).json(out.json)
    } catch (err) {
      console.error('Outside message step failed:', action, err.message)
      return res.status(500).json(outsideNo('error'))
    }
  }

  try {
    if (action === 'emails_off') {
      const out = await cancelPending({ userId, reason: 'opted_out' }, { store, mail })
      return res.status(200).json({ ok: true, cancelled: out.cancelled })
    }
    if (action === 'read' || action === 'closed') {
      const conv = await store.conversation(conversationId)
      if (!conv || (userId !== conv.renter_id && userId !== conv.poster_id)) return res.status(404).json({ error: 'Not found' })
      const people = action === 'closed' ? [conv.renter_id, conv.poster_id].filter(Boolean) : [userId]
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
    return res.status(200).json({ ok: true, queued: out.queued, reason: out.reason, held: !!out.held, ...(out.heldForTomorrow ? { tomorrow: true } : {}) })
  } catch (err) {
    console.error('Message email step failed:', action, err.message)
    return res.status(500).json({ error: 'Could not queue the email', queued: false })
  }
}
