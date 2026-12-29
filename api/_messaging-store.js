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
import { countedSend, makeEmailCount, resendErrorName, resendQuota, timedFetch } from './_outbound.js'
import { leadEmailV2On, leadSubjectV2, sharedMoveIn } from './_lead-email.js'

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
        .select('id, listing_id, renter_id, poster_id, renter_blocked_at, poster_blocked_at, created_at').eq('id', id).maybeSingle())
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
    // LEAD_EMAIL_SHARE only (sharedMoveIn() in api/_lead-email.js does not
    // call this with the flag off): the renter's own switch and date.
    renterMoveIn(renterId) {
      return one(db.from('renter_profiles').select('show_move_in, move_in_date').eq('id', renterId).maybeSingle())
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
    // How many emails were queued for this person about this conversation
    // since a moment in time, whatever became of them (sent, cancelled or
    // still waiting). A count only.
    async batchesSince(conversationId, recipientId, sinceIso) {
      const { count, error } = await db.from('conversation_email_batches').select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId).eq('recipient_id', recipientId).gt('created_at', sinceIso)
      if (error) throw new Error(error.message)
      return count || 0
    },
  }
}

// send(payload) -> { ok, id }.  cancel(id) -> true when the provider says the
// scheduled email will not go out.
//
// Both calls have a time limit (api/_outbound.js). Out of time they THROW,
// exactly as a dropped connection always did, and that difference is relied
// on: for a first email to an outside agent, a refusal ({ ok: false }) is
// undone, while no answer (a throw) keeps everything and is reported as
// unconfirmed (api/_outside-store.js). Do not turn a timeout into ok: false.
//
// The log gets the status and the provider's error NAME. Never its message,
// which can repeat an address.
// The second argument is for the tests: { fetchImpl, timeoutMs }.
//
// send() takes an optional { idempotencyKey }: the provider then sends an
// email once per key, however often it is asked (the short "your reply was
// not added" note uses it, api/inbound-email.js). A key already used for a
// different email is refused by the provider with 409, which is ok: false
// here like any other refusal.
//
// The daily email budget (api/_email-budget.js; null and without effect
// unless EMAIL_BUDGET_ENABLED is true, `counter` is for the tests). send()
// takes { email: { kind, ref, sendAt } }: what kind of email this is and the
// row it is about. When Cuna's own count says the day is full, nothing is
// handed to the provider and the answer is { ok: false, held: true }: the
// caller keeps everything, and the daily job sends it the next day. That is
// NOT a refusal by the provider and must not be treated as one (a first
// email to an outside agent is not undone, api/_outside-store.js). A
// scheduled email that is withdrawn gives its place in the day back.
export function makeMailer(env = process.env, { fetchImpl, timeoutMs, counter } = {}) {
  if (!env.RESEND_API_KEY) return null
  const limit = { fetchImpl, timeoutMs, label: 'Resend' }
  const auth = { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }
  const b = counter !== undefined ? counter : makeEmailCount(env)
  return {
    send(payload, { idempotencyKey = '', email = null } = {}) {
      return countedSend(b, email, async () => {
        const headers = idempotencyKey ? { ...auth, 'Idempotency-Key': idempotencyKey } : auth
        const resp = await timedFetch('https://api.resend.com/emails', { method: 'POST', headers, body: JSON.stringify(payload) }, limit)
        const out = await resp.json().catch(() => ({}))
        if (!resp.ok) {
          console.error('Message email failed:', resp.status, resendErrorName(out))
          const quota = resendQuota(resp.status, out)
          if (quota) console.error('Message email: the email provider says its ' + quota + ' quota is used up')
        }
        return { ok: resp.ok && !!out?.id, id: out?.id || null }
      })
    },
    async cancel(id) {
      const resp = await timedFetch(`https://api.resend.com/emails/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: auth }, limit)
      if (!resp.ok) {
        const out = await resp.json().catch(() => ({}))
        console.error('Cancelling a scheduled message email failed:', resp.status, resendErrorName(out))
      }
      if (resp.ok && b) await b.release(id)
      return resp.ok
    },
  }
}

// When a conversation began, for the subject its emails keep: the row's own
// time, or, for the very first email of a store that does not say, the
// first message. Not known (null) means the old subject.
export function conversationStart(conv, sent, messages) {
  if (conv?.created_at) return conv.created_at
  return Array.isArray(sent) && sent.length === 0 ? messages?.[0]?.created_at || null : null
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
  // The row already says "cancelled". Only a plain yes from the provider
  // makes that true. A no, and equally NO ANSWER (cancel() throws when its
  // time limit runs out or the connection drops), means the email may still
  // go out, so its messages count as emailed. Left as "cancelled" it would
  // go out anyway and then be sent a second time with the next email.
  let withdrawn = false
  try {
    withdrawn = (await mail.cancel(batch.provider_email_id)) === true
  } catch (err) {
    // The kind of failure only (the timeout's own message names no address).
    console.error('Cancelling a scheduled message email got no answer:', err?.code === 'timeout' ? 'timeout' : 'no_answer')
  }
  if (withdrawn) return 'cancelled'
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

// Queueing an email costs calls to the email provider (a cancel, a new
// scheduled send), and the provider allows the whole of Cuna only so many a
// second. Two things keep one signed-in person from spending that on purpose
// by calling the route over and over:
//
//   1. A call that changes nothing does nothing. If the email already
//      waiting holds exactly the messages a new one would hold, it is left
//      alone: no cancel, no second send.
//   2. At most QUEUE_CHANGES_PER_HOUR emails are queued for one person about
//      one conversation in an hour, counting the cancelled ones. Past that
//      the waiting email (if any) is left as it is and nothing new is
//      queued; the messages are saved and visible on Cuna all the same, and
//      the next message after the hour is emailed with them. The database
//      allows a sender 60 messages an hour, so ordinary use stays well under.
export const QUEUE_CHANGES_PER_HOUR = 120

// Called after a message was saved. Makes sure exactly one email is waiting
// for the other person, holding every message they have not been emailed
// about and have not read. Returns { queued, reason, ... }; never throws for
// an ordinary "nothing to send". `kept: true` means the email that was
// already waiting covers everything and was left untouched.
// Two optional hooks let another kind of conversation reuse the batching
// (api/_outside-store.js, where the "poster" side is an agent who is not on
// Cuna). Without them nothing here changes:
//   addressFor({ recipient, toSide, conv }) -> the address the email goes to
//   compose({ conv, toSide, recipient, sender, listing, messages, row, sent })
//     -> { from, subject, html, text, headers, reply_to? }
//   emailKind(toSide) -> the kind of email for the daily budget
//     (api/_email-budget.js). Left out: a message lead to the poster, a
//     reply to the renter.
//
// The daily email budget: when the mailer answers `held` (the day is full),
// the row reserved here is closed as cancelled with the reason 'held', so
// its messages still count as not emailed, and the answer is
// { queued: false, reason: 'held_for_tomorrow', heldForTomorrow: true }. The
// daily job calls this function again the next day, which sends every
// message that is by then neither emailed nor read. Nothing is lost.
export async function queueNotification({ conversationId, recipientId }, {
  store, mail, env = process.env, now = () => Date.now(), sleep = (ms) => new Promise(r => setTimeout(r, ms)),
  compose = null, addressFor = null, emailKind = null,
}) {
  // The hourly limit (rule 2 above) needs the store's count of queued
  // emails. A store without one is refused outright, so the limit cannot be
  // lost by leaving the method out of a new kind of store.
  if (typeof store?.batchesSince !== 'function') throw new Error('queueNotification: the store has no batchesSince(), which the hourly limit needs')
  const conv = await store.conversation(conversationId)
  if (!conv) return { queued: false, reason: 'no_conversation' }
  if (recipientId !== conv.renter_id && recipientId !== conv.poster_id) return { queued: false, reason: 'not_participant' }
  const toSide = recipientId === conv.poster_id ? 'poster' : 'renter'
  const senderId = toSide === 'poster' ? conv.renter_id : conv.poster_id
  const rules = batchRules(env)
  const closed = !!(conv.renter_blocked_at || conv.poster_blocked_at)

  // What an email written now would hold: every message that was neither
  // emailed (by an email that went out) nor read on Cuna.
  const unsent = async () => {
    const [sent, readAt] = await Promise.all([store.sentBatches(conv.id, recipientId), store.lastReadAt(conv.id, recipientId)])
    const emailedThrough = sent.reduce((acc, b) => laterOf(acc, b.through_message_at), null)
    const messages = await store.messagesAfter(conv.id, senderId, laterOf(emailedThrough, readAt))
    return { sent, messages }
  }
  // When that email would go out, and whether the hourly cap holds it back.
  const timing = ({ sent, messages }) => {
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
    return { sendAt, held }
  }
  // Rule 2 above. Asked of the database at most once per call.
  let changes = null
  const tooMany = async () => {
    if (changes === null) {
      changes = Number(await store.batchesSince(conv.id, recipientId, new Date(now() - 3600000).toISOString())) || 0
    }
    if (changes < QUEUE_CHANGES_PER_HOUR) return false
    // Counts only: no id, no address, no text.
    console.error('Message email: over ' + QUEUE_CHANGES_PER_HOUR + ' queued for one conversation this hour; nothing more is queued for now')
    return true
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const pending = await store.pendingBatch(conv.id, recipientId)
    // May this person be emailed at all? Asked before anything is kept, so a
    // waiting email is still withdrawn below when the answer is no.
    const optedOut = closed ? false : await store.optedOut(recipientId)
    let view = null
    if (pending && !closed && !optedOut && pending.provider_email_id && Date.parse(pending.scheduled_for) > now() + 5000) {
      // A real email is waiting at the provider and is not yet due.
      view = await unsent()
      const { messages } = view
      if (messages.length > 0 && messages.length === pending.message_count
        && Date.parse(messages[0].created_at) === Date.parse(pending.first_message_at)
        && Date.parse(messages[messages.length - 1].created_at) === Date.parse(pending.through_message_at)) {
        // Rule 1: it already holds exactly these messages. Nothing to do.
        return {
          queued: true, reason: null, kept: true, toSide, immediate: false, held: timing(view).held,
          count: pending.message_count, sendAt: pending.scheduled_for,
        }
      }
      // It is out of date, but replacing it is one change too many this hour.
      if (await tooMany()) return { queued: false, reason: 'too_many' }
    }
    if (pending) {
      const state = await settle(pending, 'superseded', { store, mail, now })
      if (state === 'busy') { await sleep(700); continue }
      if (state === 'gone') continue
      // Counted as sent after all (it was due, or could not be withdrawn):
      // what is left to send has changed, so it is read again.
      if (state !== 'cancelled') view = null
    }
    if (closed) return { queued: false, reason: 'closed' }
    if (optedOut) return { queued: false, reason: 'opted_out' }

    if (!view) view = await unsent()
    const { sent, messages } = view
    // Nothing left: every message was already emailed, or read on Cuna.
    if (!messages.length) return { queued: false, reason: 'nothing_unsent' }
    const { sendAt, held } = timing(view)

    const [recipient, sender, listing] = await Promise.all([
      store.profile(recipientId), store.profile(senderId), store.listing(conv.listing_id),
    ])
    const to = addressFor ? addressFor({ recipient, toSide, conv }) : recipientFor(recipient?.email, env)
    if (!to) return { queued: false, reason: 'no_recipient' }
    if (await tooMany()) return { queued: false, reason: 'too_many' }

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
      // LEAD_EMAIL_V2: the poster's email in the new design. Unset, the two
      // lines below add nothing and the email is what it always was.
      const v2 = leadEmailV2On(env) && toSide === 'poster'
      const lead = v2 ? { v2: true, inboxUrl: `${baseUrl(env)}/inbox`, moveIn: await sharedMoveIn(store, conv.renter_id, env) } : {}
      // The subject this conversation started with, whichever design the
      // email is in today: a subject that changes splits the thread in the
      // poster's mail app (LEAD_EMAIL_V2_SINCE, api/_lead-email.js).
      const subjectV2 = toSide === 'poster' && leadSubjectV2(env, conversationStart(conv, sent, messages))
      const mailBody = renderMessageEmail({
        to: toSide, listing, senderName: sender?.name, messages, subjectV2,
        threadUrl: `${baseUrl(env)}/inbox/${conv.id}`, unsubscribe,
        replyMode: threaded && replyTo ? 'thread' : replyTo ? 'direct' : 'app',
        ...lead,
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

    // What the daily email budget is told: the kind, the conversation and,
    // for a scheduled email, when it goes out. Never the payload.
    const email = {
      kind: emailKind ? emailKind(toSide) : (toSide === 'poster' ? 'message_lead' : 'message_reply'),
      ref: conv.id, sendAt: immediate ? null : scheduledFor,
    }
    let out
    try { out = await mail.send(payload, { email }) } catch (err) { out = { ok: false }; console.error('Message email failed:', err.message) }
    if (out?.held === true) {
      await store.closeBatch(row.id, 'cancelled', 'held').catch(() => {})
      return { queued: false, reason: 'held_for_tomorrow', heldForTomorrow: true, toSide, count: messages.length, sendOn: out.sendOn || null }
    }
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
