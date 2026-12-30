// The next-day send for email that the daily email budget held
// (api/_email-budget.js). Run by the daily job, first, leads first.
//
// A held row holds a kind and the id of Cuna's own row the email was about,
// and nothing else: no address, no subject, no text. So each email is built
// again here from the saved rows, through the very code path that would
// have sent it yesterday. That path asks the budget again, so a day that is
// full once more holds it once more, and nothing is ever dropped.
//
//   message_lead, message_reply   queueNotification(): every message of the
//                                 conversation that is by now neither
//                                 emailed nor read on Cuna, in one email
//   outside_lead, outside_reply   queueOutsideNotification(): the same, for
//                                 a conversation with an agent who is not on
//                                 Cuna. Every rule of that function holds
//                                 (the feature switch, do not contact, the
//                                 pause, a dry run). This file never reads
//                                 an agent's row. While the feature is
//                                 paused a held lead STAYS held: the renter
//                                 was told it goes out, and it does once an
//                                 admin clears the pause. A first email goes
//                                 out with the claim link made for it.
//   inquiry_lead, inquiry_copy    flushInquiry(): the tour request or the
//                                 question, from its saved row
//   digest, freshness             nothing to do here: the daily job's own
//                                 stages send these again by themselves
//
// Each handler answers 'sent' | 'held' | 'nothing' | 'failed' (flushHeld()).
// A leading underscore keeps Vercel from exposing this file as a route.

import { messagingOn } from './_messaging.js'
import { makeMailer, makeStore, queueNotification } from './_messaging-store.js'
import { makeOutsideStore, queueOutsideNotification } from './_outside-store.js'
import { flushInquiry } from './_inquiry.js'
import { makeMailer as makeInquiryMailer, makeStore as makeInquiryStore } from './send-inquiry.js'

// queueNotification()'s answer, as the flush reads it.
const NOTHING_LEFT = new Set(['nothing_unsent', 'no_conversation', 'not_participant', 'closed', 'opted_out', 'no_recipient'])
export function queueOutcome(out) {
  if (out?.queued) return 'sent'
  if (out?.heldForTomorrow) return 'held'
  // The feature is switched off, or paused: the message stays held, and
  // goes out when the feature is back on.
  if (out?.reason === 'off' || out?.reason === 'paused') return 'held'
  if (NOTHING_LEFT.has(out?.reason)) return 'nothing'
  return 'failed'
}

// deps (for the tests): { store, mail, outside, inquiryStore, inquiryMail, timeoutMs, now }
export function makeFlushHandlers(env = process.env, deps = {}) {
  // Made on first use, so a day with nothing held opens no connection.
  const lazy = (given, make) => { let v; let made = false; return () => { if (!made) { v = given !== undefined ? given : make(); made = true } return v } }
  const limit = deps.timeoutMs ? { timeoutMs: deps.timeoutMs } : {}
  const clock = deps.now ? { now: deps.now } : {}
  const store = lazy(deps.store, () => makeStore(env))
  const mail = lazy(deps.mail, () => makeMailer(env, limit))
  const outside = lazy(deps.outside, () => makeOutsideStore(env))
  const inquiryStore = lazy(deps.inquiryStore, () => makeInquiryStore(env))
  const inquiryMail = lazy(deps.inquiryMail, () => makeInquiryMailer(env, limit))

  const message = async (row) => {
    if (!messagingOn(env)) return 'held'
    if (!store() || !mail()) return 'failed'
    const conv = await store().conversation(row.ref)
    if (!conv) return 'nothing'
    const recipientId = row.kind === 'message_lead' ? conv.poster_id : conv.renter_id
    if (!recipientId) return 'nothing'
    return queueOutcome(await queueNotification({ conversationId: conv.id, recipientId }, { store: store(), mail: mail(), env, ...clock }))
  }
  const outsideMessage = async (row) => {
    if (!outside() || !mail()) return 'failed'
    const toSide = row.kind === 'outside_lead' ? 'agent' : 'renter'
    return queueOutcome(await queueOutsideNotification({ conversationId: row.ref, toSide }, { outside: outside(), mail: mail(), env, ...clock }))
  }
  const inquiry = async (row) => {
    if (!inquiryStore() || !inquiryMail()) return 'failed'
    return flushInquiry({ inquiryId: row.ref, part: row.kind === 'inquiry_copy' ? 'copy' : 'both' }, { store: inquiryStore(), mail: inquiryMail(), env })
  }
  // The digest and the availability check run after the flush and pick up
  // everything not yet sent by themselves. The held row only kept count.
  const itself = async () => 'nothing'

  return {
    message_lead: message, message_reply: message,
    outside_lead: outsideMessage, outside_reply: outsideMessage,
    inquiry_lead: inquiry, inquiry_copy: inquiry,
    digest: itself, freshness: itself,
  }
}
