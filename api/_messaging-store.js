// Messaging: the database and email side shared by api/messages.js and
// api/inbound-email.js. The decisions live in queueNotification() and
// cancelPending(), which take their store and their mailer as arguments so
// the tests can hand them fakes.
// A leading underscore keeps Vercel from exposing this file as a route.
//
// How one email covers a burst of messages (54-message-batches.sql):
//   Vercel Hobby runs cron once a day, so nothing here can "wake up" two
//   minutes later. Instead the email is handed to the email provider at once
//   with a send time in the future (a scheduled send). When another message
//   arrives, or the recipient reads the conversation, switches message
//   emails off or the conversation is closed, the scheduled email is
//   cancelled; a new one is scheduled with every unsent message if there is
//   still something to say. conversation_email_batches remembers which
//   messages each email covered (by time), when it is due and the provider's
//   id. It never holds message text or an address.

import { createClient } from '@supabase/supabase-js'
import {
  baseUrl, batchRules, fromLine, recipientFor, renderMessageEmail, replyAddress, replyByEmailOn, threadHeaders, unsubscribeUrl,
} from './_messaging.js'

// Service-role access. Everything here is a read, except: rows in
// conversation_email_batches, an opt-out row, and a reply that arrived by
// email (through deliver_email_reply, which applies the same limits as the app).
export function makeStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  const BATCH = 'id, conversation_id, recipient_id, first_message_at, through_message_at, message_count, scheduled_for, provider_email_id, status, created_at'
  return {
    async userFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      return error ? null : data?.user?.id || null
    },
    message(id) {
      return one(db.from('conversation_messages').select('id, conversation_id, sender_id, created_at').eq('id', id).maybeSingle())
    },
    conversation(id) {
      return one(db.from('conversations')
        .select('id, listing_id, renter_id, poster_id, renter_blocked_at, poster_blocked_at').eq('id', id).maybeSingle())
    },
    listing(id) {
      return one(db.from('listings').select('id, address, bedrooms, price, listing_type, status').eq('id', id).maybeSingle())
    },
    profile(id) {
      return one(db.from('profiles').select('id, name, email').eq('id', id).maybeSingle())
    },
    async profileIdByEmail(email) {
      const rows = await one(db.from('profiles').select('id').ilike('email', email.replace(/[%_\\]/g, '\\$&')).limit(2))
      return rows?.length === 1 ? rows[0].id : null
    },
    async optedOut(userId) {
      const row = await one(db.from('email_opt_outs').select('user_id').eq('user_id', userId).eq('kind', 'messages').maybeSingle())
      return !!row
    },
    optOut(userId) {
      return one(db.from('email_opt_outs').upsert({ user_id: userId, kind: 'messages' }, { onConflict: 'user_id,kind', ignoreDuplicates: true }))
    },
    async deliverReply(conversationId, senderId, body, emailId) {
      const { data, error } = await db.rpc('deliver_email_reply', {
        p_conversation: conversationId, p_sender: senderId, p_body: body, p_email_id: emailId,
      })
      if (error) throw new Error(error.message)
      return data
    },

    // ---- what has been read and what has been emailed
    async lastReadAt(conversationId, userId) {
      const row = await one(db.from('conversation_reads').select('last_read_at').eq('conversation_id', conversationId).eq('user_id', userId).maybeSingle())
      return row?.last_read_at || null
    },
    // Messages written by senderId after a moment in time, oldest first.
    messagesAfter(conversationId, senderId, afterIso) {
      let q = db.from('conversation_messages').select('id, body, created_at')
        .eq('conversation_id', conversationId).eq('sender_id', senderId)
      if (afterIso) q = q.gt('created_at', afterIso)
      return one(q.order('created_at', { ascending: true }).limit(50))
    },

    // ---- conversation_email_batches
    pendingBatch(conversationId, recipientId) {
      return one(db.from('conversation_email_batches').select(BATCH)
        .eq('conversation_id', conversationId).eq('recipient_id', recipientId).eq('status', 'pending').maybeSingle())
    },
    pendingBatchesFor(recipientId) {
      return one(db.from('conversation_email_batches').select(BATCH).eq('recipient_id', recipientId).eq('status', 'pending').limit(200))
    },
    // Emails that went out (or will: a cancel that failed), newest first.
    sentBatches(conversationId, recipientId, limit = 12) {
      return one(db.from('conversation_email_batches').select('id, through_message_at, scheduled_for')
        .eq('conversation_id', conversationId).eq('recipient_id', recipientId).eq('status', 'sent')
        .order('scheduled_for', { ascending: false }).limit(limit))
    },
    // Returns the new row, or null when another call got there first (the
    // unique index allows one pending email per conversation per recipient).
    async insertBatch(row) {
      const { data, error } = await db.from('conversation_email_batches').insert(row).select(BATCH).maybeSingle()
      if (error) { if (error.code === '23505') return null; throw new Error(error.message) }
      return data
    },
    // Atomic: only one caller ever closes a pending row.
    closeBatch(id, status, reason) {
      return one(db.from('conversation_email_batches')
        .update({ status, reason: reason || null, closed_at: new Date().toISOString() })
        .eq('id', id).eq('status', 'pending').select('id').maybeSingle())
    },
    setBatch(id, fields) {
      return one(db.from('conversation_email_batches').update(fields).eq('id', id).select('id').maybeSingle())
    },
  }
}

// send(payload) -> { ok, id }.  cancel(id) -> true when the provider says the
// scheduled email will not go out.
export function makeMailer(env = process.env) {
  if (!env.RESEND_API_KEY) return null
  const auth = { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }
  return {
    async send(payload) {
      const resp = await fetch('https://api.resend.com/emails', { method: 'POST', headers: auth, body: JSON.stringify(payload) })
      const out = await resp.json().catch(() => ({}))
      if (!resp.ok) console.error('Message email failed:', resp.status, out?.name || '', out?.message || '')
      return { ok: resp.ok && !!out?.id, id: out?.id || null }
    },
    async cancel(id) {
      const resp = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: auth })
      if (!resp.ok) {
        const out = await resp.json().catch(() => ({}))
        console.error('Cancelling a scheduled message email failed:', resp.status, out?.name || '', out?.message || '')
      }
      return resp.ok
    },
  }
}

const laterOf = (a, b) => (!a ? b : !b ? a : (Date.parse(a) >= Date.parse(b) ? a : b))

// Takes a pending email out of the queue. Returns 'cancelled', 'sent' (it was
// already due, or the provider could not cancel it, so it counts as sent),
// 'busy' (another call is still creating it) or 'gone'.
async function settle(batch, reason, { store, mail, now }) {
  if (!batch.provider_email_id) {
    // Reserved by a call that has not reached the provider yet.
    if (now() - Date.parse(batch.created_at) < 15000) return 'busy'
    return (await store.closeBatch(batch.id, 'cancelled', 'abandoned')) ? 'cancelled' : 'gone'
  }
  if (Date.parse(batch.scheduled_for) <= now() + 5000) {
    return (await store.closeBatch(batch.id, 'sent', null)) ? 'sent' : 'gone'
  }
  if (!(await store.closeBatch(batch.id, 'cancelled', reason))) return 'gone'
  if (await mail.cancel(batch.provider_email_id)) return 'cancelled'
  // The provider did not cancel it: it will go out, so its messages count as emailed.
  await store.setBatch(batch.id, { status: 'sent', reason: 'cancel_failed' })
  return 'sent'
}

// Stops the email that is waiting to go to this person: they read the
// conversation, switched message emails off, or the conversation was closed.
// conversationId omitted = every conversation of theirs.
export async function cancelPending({ userId, conversationId = null, reason }, { store, mail, now = () => Date.now() }) {
  const batches = conversationId
    ? [await store.pendingBatch(conversationId, userId)].filter(Boolean)
    : await store.pendingBatchesFor(userId)
  let cancelled = 0
  for (const b of batches) {
    if ((await settle(b, reason, { store, mail, now })) === 'cancelled') cancelled++
  }
  return { cancelled }
}

// Called after a message was saved. Makes sure exactly one email is waiting
// for the other person, holding every message they have not been emailed
// about and have not read. Returns { queued, reason, ... }; never throws for
// an ordinary "nothing to send".
// Two optional hooks let another kind of conversation reuse the batching
// (api/_outside-store.js, where the "poster" side is an agent who is not on
// Cuna). Without them nothing here changes:
//   addressFor({ recipient, toSide, conv }) -> the address the email goes to
//   compose({ conv, toSide, recipient, sender, listing, messages, row, sent })
//     -> { from, subject, html, text, headers, reply_to? }
export async function queueNotification({ conversationId, recipientId }, {
  store, mail, env = process.env, now = () => Date.now(), sleep = (ms) => new Promise(r => setTimeout(r, ms)),
  compose = null, addressFor = null,
}) {
  const conv = await store.conversation(conversationId)
  if (!conv) return { queued: false, reason: 'no_conversation' }
  if (recipientId !== conv.renter_id && recipientId !== conv.poster_id) return { queued: false, reason: 'not_participant' }
  const toSide = recipientId === conv.poster_id ? 'poster' : 'renter'
  const senderId = toSide === 'poster' ? conv.renter_id : conv.poster_id
  const rules = batchRules(env)

  for (let attempt = 0; attempt < 5; attempt++) {
    const pending = await store.pendingBatch(conv.id, recipientId)
    if (pending) {
      const state = await settle(pending, 'superseded', { store, mail, now })
      if (state === 'busy') { await sleep(700); continue }
      if (state === 'gone') continue
    }
    if (conv.renter_blocked_at || conv.poster_blocked_at) return { queued: false, reason: 'closed' }
    if (await store.optedOut(recipientId)) return { queued: false, reason: 'opted_out' }

    const [sent, readAt] = await Promise.all([store.sentBatches(conv.id, recipientId), store.lastReadAt(conv.id, recipientId)])
    const emailedThrough = sent.reduce((acc, b) => laterOf(acc, b.through_message_at), null)
    const messages = await store.messagesAfter(conv.id, senderId, laterOf(emailedThrough, readAt))
    // Nothing left: every message was already emailed, or read on Cuna.
    if (!messages.length) return { queued: false, reason: 'nothing_unsent' }

    const first = Date.parse(messages[0].created_at)
    const last = Date.parse(messages[messages.length - 1].created_at)
    let sendAt = Math.min(last + rules.quietMs, first + rules.ceilingMs)
    // The hourly cap: the email waits until the oldest of the last PER_HOUR
    // emails is an hour old. The messages are saved and visible meanwhile.
    const windowStart = Math.max(sendAt, now()) - 3600000
    const recent = sent.filter(b => Date.parse(b.scheduled_for) > windowStart)
    let held = false
    if (recent.length >= rules.perHour) {
      held = true
      sendAt = Math.max(sendAt, Date.parse(recent[rules.perHour - 1].scheduled_for) + 3600000 + 1000)
    }

    const [recipient, sender, listing] = await Promise.all([
      store.profile(recipientId), store.profile(senderId), store.listing(conv.listing_id),
    ])
    const to = addressFor ? addressFor({ recipient, toSide, conv }) : recipientFor(recipient?.email, env)
    if (!to) return { queued: false, reason: 'no_recipient' }

    const immediate = sendAt <= now() + 15000
    const scheduledFor = new Date(immediate ? now() : sendAt).toISOString()
    const row = await store.insertBatch({
      conversation_id: conv.id, recipient_id: recipientId,
      first_message_at: messages[0].created_at, through_message_at: messages[messages.length - 1].created_at,
      message_count: messages.length, scheduled_for: scheduledFor,
    })
    if (!row) { await sleep(500); continue } // another call reserved the slot first

    let payload
    if (compose) {
      const custom = await compose({ conv, toSide, recipient, sender, listing, messages, row, sent })
      payload = { ...custom, to: [to] }
    } else {
      const threaded = replyByEmailOn(env)
      const replyTo = threaded ? replyAddress(conv.id, toSide, env) : sender?.email
      const unsubscribe = unsubscribeUrl(recipientId, env)
      const mailBody = renderMessageEmail({
        to: toSide, listing, senderName: sender?.name, messages,
        threadUrl: `${baseUrl(env)}/inbox/${conv.id}`, unsubscribe,
        replyMode: threaded && replyTo ? 'thread' : replyTo ? 'direct' : 'app',
      })
      const headers = {
        ...threadHeaders({ conversationId: conv.id, side: toSide, batchId: row.id, previousBatchIds: sent.map(b => b.id).reverse() }, env),
        'List-Unsubscribe': `<${unsubscribe}>`,
      }
      if (unsubscribe.includes('/api/messages?')) headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
      payload = {
        from: fromLine(sender?.name, env),
        to: [to], subject: mailBody.subject, html: mailBody.html, text: mailBody.text, headers,
      }
      if (replyTo) payload.reply_to = replyTo
    }
    if (!immediate) payload.scheduled_at = scheduledFor

    let out
    try { out = await mail.send(payload) } catch (err) { out = { ok: false }; console.error('Message email failed:', err.message) }
    if (!out?.ok) {
      await store.closeBatch(row.id, 'cancelled', 'send_failed').catch(() => {})
      return { queued: false, reason: 'send_failed' }
    }
    await store.setBatch(row.id, immediate
      ? { provider_email_id: out.id, status: 'sent', closed_at: new Date(now()).toISOString() }
      : { provider_email_id: out.id })
    return { queued: true, reason: null, toSide, immediate, held, count: messages.length, sendAt: scheduledFor }
  }
  return { queued: false, reason: 'busy' }
}
