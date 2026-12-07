// Messaging: the database and email side shared by api/messages.js and
// api/inbound-email.js. The decisions live in deliverNotification(), which
// takes its store and its mailer as arguments so the tests can hand it fakes.
// A leading underscore keeps Vercel from exposing this file as a route.

import { createClient } from '@supabase/supabase-js'
import {
  DEFAULT_FROM, baseUrl, recipientFor, renderMessageEmail, replyAddress, replyByEmailOn, unsubscribeUrl,
} from './_messaging.js'

// Service-role access. Everything here is a read, except: the notified_at
// stamp on a message, an opt-out row, and a reply that arrived by email
// (through deliver_email_reply, which applies the same limits as the app).
export function makeStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  return {
    async userFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      return error ? null : data?.user?.id || null
    },
    // Atomic: only one caller ever gets the row, so one message is one email.
    claimMessage(id, senderId) {
      let q = db.from('conversation_messages').update({ notified_at: new Date().toISOString() })
        .eq('id', id).is('notified_at', null)
      if (senderId) q = q.eq('sender_id', senderId)
      return one(q.select('id, conversation_id, sender_id, body, created_at').maybeSingle())
    },
    unclaimMessage(id) {
      return one(db.from('conversation_messages').update({ notified_at: null }).eq('id', id).select('id').maybeSingle())
    },
    conversation(id) {
      return one(db.from('conversations')
        .select('id, listing_id, renter_id, poster_id, renter_blocked_at, poster_blocked_at').eq('id', id).maybeSingle())
    },
    listing(id) {
      return one(db.from('listings').select('id, address, bedrooms, price, listing_type').eq('id', id).maybeSingle())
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
  }
}

export function makeMailer(env = process.env) {
  if (!env.RESEND_API_KEY) return null
  return async (payload) => {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}))
      console.error('Message email failed:', resp.status, err?.name || '', err?.message || '')
    }
    return resp.ok
  }
}

// One message -> at most one email to the other person in the conversation.
// Returns { sent, reason }. Never throws for an ordinary "nothing to send".
export async function deliverNotification({ messageId, senderId = null }, { store, send, env = process.env }) {
  const message = await store.claimMessage(messageId, senderId)
  if (!message) return { sent: false, reason: 'already_handled' }
  try {
    const conv = await store.conversation(message.conversation_id)
    if (!conv) return { sent: false, reason: 'no_conversation' }
    if (conv.renter_blocked_at || conv.poster_blocked_at) return { sent: false, reason: 'closed' }
    const toSide = message.sender_id === conv.renter_id ? 'poster' : 'renter'
    const recipientId = toSide === 'poster' ? conv.poster_id : conv.renter_id
    if (await store.optedOut(recipientId)) return { sent: false, reason: 'opted_out' }
    const [recipient, sender, listing] = await Promise.all([
      store.profile(recipientId), store.profile(message.sender_id), store.listing(conv.listing_id),
    ])
    const to = recipientFor(recipient?.email, env)
    if (!to) return { sent: false, reason: 'no_recipient' }

    const threaded = replyByEmailOn(env)
    const replyTo = threaded ? replyAddress(conv.id, toSide, env) : sender?.email
    const unsubscribe = unsubscribeUrl(recipientId, env)
    const mail = renderMessageEmail({
      to: toSide, listing, senderName: sender?.name, body: message.body,
      threadUrl: `${baseUrl(env)}/inbox/${conv.id}`, unsubscribe,
      replyMode: threaded && replyTo ? 'thread' : 'direct',
    })
    const headers = { 'List-Unsubscribe': `<${unsubscribe}>` }
    if (unsubscribe.includes('/api/messages?')) headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
    const payload = {
      from: (threaded && env.MESSAGING_FROM) || DEFAULT_FROM,
      to: [to], subject: mail.subject, html: mail.html, text: mail.text, headers,
    }
    if (replyTo) payload.reply_to = replyTo
    const ok = await send(payload)
    if (!ok) {
      await store.unclaimMessage(message.id).catch(() => {})
      return { sent: false, reason: 'send_failed' }
    }
    return { sent: true, reason: null, toSide }
  } catch (err) {
    await store.unclaimMessage(message.id).catch(() => {})
    throw err
  }
}
