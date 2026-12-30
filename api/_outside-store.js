// Messages to agents of homes found on the web: the database and email side.
// The decisions live in the exported functions below, which take their
// store and their mailer as arguments so the tests can hand them fakes
// (tests/outside-*.test.mjs). The pure pieces are in api/_outside.js.
// A leading underscore keeps Vercel from exposing this file as a route.
//
// Tables and functions: 57-outside-messaging.sql. Every limit is enforced
// there (outside_begin_send and friends); this file passes the numbers in and
// does what the database says. Nothing here stores text or photos from
// another site's listing: a conversation keeps the listing's link and two
// short labels for the subject line, and an agent row keeps business contact
// details only (name, brokerage, email, the page it was read on, a status).

import { createClient } from '@supabase/supabase-js'
import { baseUrl, recipientFor, sign } from './_links.js'
import { emailCountOn, leadClickUrl } from './_outbound.js'
import { ATTACHMENT_LINE, bareEmail, fromLine, htmlToText, threadHeaders, unsubscribeUrl } from './_messaging.js'
import { cleanReply, hasRealAttachment } from './_reply-clean.js'
import { cancelPending, conversationStart, queueNotification } from './_messaging-store.js'
import {
  MAX_FIRST_MESSAGE, OUTSIDE_MESSAGES, addressProblem, personalPageProblem, checkCardToken, checkProof, cleanCard, contactRule, hostOf, inboxProblem, openAddress, outsideLimits, outsideNo,
  outsideOn, outsideReplyAddress, outsideStopUrl, renderOutsideLeadEmail, renderOutsideReplyEmail, sourceSiteOf,
} from './_outside.js'
import { urlKey } from './_chat-check.js'
import { claimLinkAgain, claimLinkFor } from './_claim.js'
import { leadEmailV2On, leadSubjectV2, sharedMoveIn } from './_lead-email.js'
import { FREE_MAIL } from '../src/lib/emailDomainCheck.js'

// A database function refused, with a sentence written for the person.
// The site calls the message list "Inbox"; script 57 was written when it was
// "Messages", so its one sentence that names the place is reworded here.
// Applied in the Refusal constructor and again where sendFirstContact hands
// a refusal back, so a store that throws its own refusal is covered too.
export function refusalText(message) {
  return String(message || '').replace(/show up in Messages\./, 'show up in your Inbox.')
}
class Refusal extends Error {
  constructor(message) { super(refusalText(message)); this.refusal = true }
}

// Service-role access to the outside_ tables. Needs only the service-role
// key, not the feature flag: the "Don't email me again" link, bounces and
// spam complaints must keep working when the feature is switched off.
export function makeOutsideStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const one = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data }
  const rpc = async (fn, args) => {
    const { data, error } = await db.rpc(fn, args)
    if (error) {
      if (error.code === 'P0001') throw new Refusal(error.message)
      const err = new Error(error.message); err.code = error.code; throw err
    }
    return data
  }
  const SEND = 'id, conversation_id, renter_id, agent_id, to_side, kind, first_message_at, through_message_at, message_count, scheduled_for, provider_email_id, status, dry_run, reason, created_at'
  return {
    async userFromToken(token) {
      if (!token) return null
      const { data, error } = await db.auth.getUser(token)
      return error ? null : data?.user?.id || null
    },
    profile(id) { return one(db.from('profiles').select('id, name, email').eq('id', id).maybeSingle()) },
    async isAdmin(id) { return (await one(db.from('profiles').select('is_admin').eq('id', id).maybeSingle()))?.is_admin === true },
    async renterOptedOut(userId) {
      return !!(await one(db.from('email_opt_outs').select('user_id').eq('user_id', userId).eq('kind', 'messages').maybeSingle()))
    },

    // ---- the rules, all in the database
    precheck(userId, listingKey, limits) {
      return rpc('outside_precheck', { p_renter: userId, p_listing_key: listingKey, p_renter_daily: limits.renterDaily, p_site_daily: limits.siteDaily })
    },
    beginSend({ userId, contact, card, message, limits, dryRun }) {
      return rpc('outside_begin_send', {
        p_renter: userId, p_email: contact.email, p_name: contact.name, p_brokerage: contact.brokerage || null,
        p_source_url: contact.source_url, p_source_site: contact.source_site,
        p_listing_url: card.url, p_listing_key: urlKey(card.url), p_listing_site: card.source,
        p_beds: card.beds || null, p_area: card.area || null, p_body: message,
        p_renter_daily: limits.renterDaily, p_site_daily: limits.siteDaily, p_agent_weekly: limits.agentWeekly, p_dry_run: !!dryRun,
      })
    },
    abortSend(sendId) { return rpc('outside_abort_send', { p_send: sendId }) },
    blocked(email) { return rpc('outside_blocked', { p_email: email }) },
    stop({ agentId = null, email = null, domain = null, reason }) {
      return rpc('outside_stop', { p_agent: agentId, p_email: email, p_domain: domain, p_reason: reason })
    },
    async recordOutcome(providerEmailId, outcome, limits) {
      try {
        return await rpc('outside_record_outcome', {
          p_provider_email_id: providerEmailId, p_outcome: outcome,
          p_bounce_rate: limits.bounceRate, p_complaint_rate: limits.complaintRate, p_min_sends: limits.minSends,
        })
      } catch (err) {
        // 57-outside-messaging.sql is not applied: no email to an outside
        // agent can exist, so this one was not one. Every other failure is
        // thrown, so the provider delivers the event again.
        if (err?.code === 'PGRST202' || err?.code === '42883') return { matched: false }
        throw err
      }
    },
    deliverReply(conversationId, side, body, emailId, held, confirmAgent) {
      return rpc('outside_deliver_reply', {
        p_conversation: conversationId, p_side: side, p_body: body, p_email_id: emailId, p_held: !!held, p_confirm_agent: !!confirmAgent,
      })
    },
    async paused() { return !!(await one(db.from('outside_state').select('paused_at').maybeSingle()))?.paused_at },

    // ---- reads
    conversation(id) {
      return one(db.from('outside_conversations')
        .select('id, renter_id, agent_id, listing_url, listing_site, listing_beds, listing_area, dry_run, agent_confirmed_at, renter_blocked_at, renter_last_read_at, created_at')
        .eq('id', id).maybeSingle())
    },
    agent(id) {
      return one(db.from('outside_agents').select('id, name, brokerage, email, email_domain, status').eq('id', id).maybeSingle())
    },
    // LEAD_EMAIL_V2 only: the page the agent's address was read on, for the
    // "You got this because" line. A column of script 57, nothing new.
    async agentSourceUrl(id) {
      return (await one(db.from('outside_agents').select('source_url').eq('id', id).maybeSingle()))?.source_url || ''
    },
    // LEAD_EMAIL_SHARE only (sharedMoveIn() in api/_lead-email.js does not
    // call this with the flag off): the renter's own switch and date.
    renterMoveIn(renterId) {
      return one(db.from('renter_profiles').select('show_move_in, move_in_date').eq('id', renterId).maybeSingle())
    },
    message(id) {
      return one(db.from('outside_messages').select('id, conversation_id, sender, body, created_at').eq('id', id).maybeSingle())
    },
    // What the database keeps of the claim made for a conversation (script
    // 69): two ids, the SHA-256 of its token (never the token), rent or
    // sale, and times. Read only. null when there is none, or 69 is not
    // applied.
    async claimRow(conversationId) {
      const { data, error } = await db.from('outside_claims')
        .select('agent_id, token_hash, listing_kind, created_at, expires_at, used_at').eq('conversation_id', conversationId).maybeSingle()
      if (error) {
        if (['42P01', 'PGRST205', 'PGRST202', '42883'].includes(String(error.code || ''))) return null
        throw new Error(error.message)
      }
      return data || null
    },
    messagesAfter(conversationId, sender, afterIso) {
      let q = db.from('outside_messages').select('id, body, created_at').eq('conversation_id', conversationId).eq('sender', sender).eq('held', false)
      if (afterIso) q = q.gt('created_at', afterIso)
      return one(q.order('created_at', { ascending: true }).limit(50))
    },

    // ---- outside_sends: the log the caps count from, and the batch rows
    pendingSend(conversationId, toSide) {
      return one(db.from('outside_sends').select(SEND).eq('conversation_id', conversationId).eq('to_side', toSide).eq('status', 'pending').maybeSingle())
    },
    pendingSendsToRenter(renterId) {
      return one(db.from('outside_sends').select(SEND).eq('renter_id', renterId).eq('to_side', 'renter').eq('status', 'pending').limit(200))
    },
    sentSends(conversationId, toSide, limit = 12) {
      return one(db.from('outside_sends').select('id, through_message_at, scheduled_for')
        .eq('conversation_id', conversationId).eq('to_side', toSide).eq('status', 'sent')
        .order('scheduled_for', { ascending: false }).limit(limit))
    },
    async insertSend(row) {
      const { data, error } = await db.from('outside_sends').insert(row).select(SEND).maybeSingle()
      if (error) { if (error.code === '23505') return null; throw new Error(error.message) }
      return data
    },
    closeSend(id, status, reason) {
      return one(db.from('outside_sends').update({ status, reason: reason || null, closed_at: new Date().toISOString() })
        .eq('id', id).eq('status', 'pending').select('id').maybeSingle())
    },
    setSend(id, fields) { return one(db.from('outside_sends').update(fields).eq('id', id).select('id').maybeSingle()) },
    // How many emails were queued for one side of a conversation since a
    // moment in time, whatever became of them. A count only.
    async sendsSince(conversationId, toSide, sinceIso) {
      const { count, error } = await db.from('outside_sends').select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId).eq('to_side', toSide).gt('created_at', sinceIso)
      if (error) throw new Error(error.message)
      return count || 0
    },
  }
}

// ---------------------------------------------------------------- one email per burst, reused
// queueNotification() and cancelPending() (api/_messaging-store.js) do the
// batching for stage 1: one email for a burst, two quiet minutes, five at
// most, six an hour, cancelled when the conversation is read. This adapter
// lets them work on an outside conversation unchanged. The agent stands in
// the "poster" seat under the id 'agent:<agent id>'.
export const agentKey = (agentId) => 'agent:' + agentId
const isAgentKey = (id) => String(id || '').startsWith('agent:')
const sideOf = (id) => (isAgentKey(id) ? 'agent' : 'renter')
const asBatch = (s) => (s ? { ...s, recipient_id: s.to_side === 'agent' ? agentKey(s.agent_id) : s.renter_id } : null)

// A FIRST email that Cuna's own daily email budget held (sendFirstContact):
// its send row is left 'pending' with the reason 'held' and no provider id.
// It stays pending on purpose. Every limit on outside messaging in script 57
// counts the rows that are 'pending' or 'sent' (5 a day per renter, the
// site-wide first messages of a day, 3 first messages a week to one agent),
// so a held first email keeps counting exactly as a sent one does, on the
// day the renter tapped Send. Closed as 'cancelled' it would count toward
// nothing, and a renter could queue any number of strangers for tomorrow.
// The next day's send goes out ON THIS SAME ROW, still kind 'first'.
export const heldFirst = (s) => !!s && s.to_side === 'agent' && s.kind === 'first' && s.status === 'pending' && s.reason === 'held' && !s.provider_email_id

export function batchStore(outside) {
  // The held first rows this store handed out as the row to send on.
  const reused = new Set()
  return {
    async conversation(id) {
      const c = await outside.conversation(id)
      if (!c) return null
      return { id: c.id, listing_id: c.id, renter_id: c.renter_id, poster_id: agentKey(c.agent_id), renter_blocked_at: c.renter_blocked_at, poster_blocked_at: null }
    },
    // The "listing" of an outside conversation: its link and two short labels.
    async listing(conversationId) {
      const c = await outside.conversation(conversationId)
      return c ? { url: c.listing_url, site: c.listing_site, beds: c.listing_beds, area: c.listing_area } : null
    },
    async profile(id) {
      if (!isAgentKey(id)) return outside.profile(id)
      const a = await outside.agent(String(id).slice(6))
      return a ? { id, name: a.name, email: a.email, status: a.status } : null
    },
    // May this person be emailed? An agent: never once they asked to stop,
    // bounced, are on the do-not-contact list, or while the feature is paused.
    async optedOut(id) {
      if (!isAgentKey(id)) return outside.renterOptedOut(id)
      const a = await outside.agent(String(id).slice(6))
      if (!a?.email || a.status === 'bounced' || a.status === 'do_not_contact') return true
      if (await outside.blocked(a.email)) return true
      return outside.paused()
    },
    async lastReadAt(conversationId, id) {
      if (isAgentKey(id)) return null
      return (await outside.conversation(conversationId))?.renter_last_read_at || null
    },
    messagesAfter(conversationId, senderId, afterIso) { return outside.messagesAfter(conversationId, sideOf(senderId), afterIso) },
    // A held first email is not "an email waiting at the provider": there is
    // nothing to withdraw, and it must not be closed as abandoned. It is
    // picked up again by insertBatch() below.
    async pendingBatch(conversationId, id) {
      const s = await outside.pendingSend(conversationId, sideOf(id))
      return heldFirst(s) ? null : asBatch(s)
    },
    async pendingBatchesFor(id) { return isAgentKey(id) ? [] : (await outside.pendingSendsToRenter(id)).map(asBatch) },
    sentBatches(conversationId, id, limit) { return outside.sentSends(conversationId, sideOf(id), limit) },
    async insertBatch(row) {
      const c = await outside.conversation(row.conversation_id)
      if (!c) return null
      if (sideOf(row.recipient_id) === 'agent') {
        const waiting = await outside.pendingSend(c.id, 'agent')
        if (heldFirst(waiting)) {
          const fields = {
            first_message_at: row.first_message_at, through_message_at: row.through_message_at,
            message_count: row.message_count, scheduled_for: row.scheduled_for,
          }
          if (!(await outside.setSend(waiting.id, fields))) return null
          reused.add(waiting.id)
          return asBatch({ ...waiting, ...fields })
        }
      }
      return asBatch(await outside.insertSend({
        conversation_id: c.id, renter_id: c.renter_id, agent_id: c.agent_id, to_side: sideOf(row.recipient_id), kind: 'followup',
        first_message_at: row.first_message_at, through_message_at: row.through_message_at, message_count: row.message_count,
        scheduled_for: row.scheduled_for, dry_run: !!c.dry_run,
      }))
    },
    // The held first email that is held once more, or that the provider
    // refused today, stays what it was: pending, held, counted. It goes with
    // the next daily job.
    closeBatch(id, status, reason) {
      if (reused.has(id) && status === 'cancelled' && (reason === 'held' || reason === 'send_failed')) return Promise.resolve({ id })
      return outside.closeSend(id, status, reason)
    },
    setBatch(id, fields) { return outside.setSend(id, reused.has(id) && fields?.status === 'sent' ? { ...fields, reason: null } : fields) },
    // For the hourly limit on queued emails (QUEUE_CHANGES_PER_HOUR).
    batchesSince(conversationId, id, sinceIso) { return outside.sendsSince(conversationId, sideOf(id), sinceIso) },
  }
}

// Where an email for the agent of this conversation really goes. A dry run
// (a conversation started while mail was redirected) never reaches the agent.
function agentAddress(conv, agentEmail, env) {
  if (conv?.dry_run) return outsideLimits(env).dryRunTo || String(env.INQUIRY_TEST_RECIPIENT || '').trim()
  return recipientFor(agentEmail, env)
}

// What the second design of the lead email (LEAD_EMAIL_V2) needs on top of
// today's: the site the agent's address was read on, where "Post your Cuna
// free" goes without a claim link, and the renter's move-in date when they
// share it (LEAD_EMAIL_SHARE). With the flag unset this answers {} and asks
// the database nothing, so the email is exactly what it always was. A read
// that fails leaves its line out; it never holds a lead up.
// kind: 'sale' | 'rent' for the first email (the card says which); left out
// for a later email, where the conversation does not say.
export async function leadExtras({ conv, agentId, kind = '' }, { outside, env = process.env }) {
  if (!leadEmailV2On(env)) return {}
  let sourceSite = ''
  try {
    const sourceUrl = typeof outside?.agentSourceUrl === 'function' ? await outside.agentSourceUrl(agentId) : ''
    sourceSite = sourceUrl ? sourceSiteOf(sourceUrl) : ''
  } catch { sourceSite = '' }
  // With the daily email budget on, the link to /for-brokers goes through
  // Cuna's own server once, so the click can be counted (leadClick() in
  // api/messages.js). It holds the conversation's id and a signature, and
  // can lead nowhere but /for-brokers. Off, it is the plain link.
  const plain = `${baseUrl(env)}/for-brokers`
  const counted = emailCountOn(env) ? leadClickUrl({ ref: conv?.id, base: baseUrl(env), signFn: sign, env }) : ''
  return {
    v2: true, kind, sourceSite,
    brokersUrl: counted || plain,
    moveIn: await sharedMoveIn(outside, conv?.renter_id, env),
  }
}

function leadEmail({ conv, agentId, renterName, listing, messages, sendId, previousIds, env, claimUrl = '', extras = {}, startedAt = null }) {
  const stopUrl = outsideStopUrl(agentId, env)
  // "[Renter name] via Cuna" at the leads subdomain. The reply address is the
  // agent's own signed relay address: the renter's address appears nowhere.
  // The email's Reply button opens a new email to that same relay address.
  const replyTo = outsideReplyAddress(conv.id, 'agent', env)
  // The subject this conversation started with, whichever design the email
  // is in today (LEAD_EMAIL_V2_SINCE, api/_lead-email.js): a subject that
  // changes splits the thread in the agent's mail app.
  const subjectV2 = leadSubjectV2(env, conv?.created_at || startedAt)
  const body = renderOutsideLeadEmail({ renterName, messages, listing, stopUrl, replyTo, claimUrl, ...extras, subjectV2 })
  return {
    from: fromLine(renterName, env),
    reply_to: replyTo,
    subject: body.subject, html: body.html, text: body.text,
    headers: {
      ...threadHeaders({ conversationId: conv.id, side: 'poster', batchId: sendId, previousBatchIds: previousIds }, env),
      'List-Unsubscribe': `<${stopUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  }
}

// After a message was saved in an outside conversation: make sure exactly one
// email is waiting for the other side. toSide: 'agent' | 'renter'.
// With the feature switched off (outsideOn) nothing is queued, to either
// side, whichever path asked: the app or a reply that arrived by email.
export async function queueOutsideNotification({ conversationId, toSide }, { outside, mail, env = process.env, now, sleep }) {
  if (!outsideOn(env)) return { queued: false, reason: 'off' }
  const c = await outside.conversation(conversationId)
  if (!c) return { queued: false, reason: 'no_conversation' }
  const recipientId = toSide === 'agent' ? agentKey(c.agent_id) : c.renter_id
  const deps = { store: batchStore(outside), mail, env }
  if (now) deps.now = now
  if (sleep) deps.sleep = sleep
  const out = await queueNotification({ conversationId, recipientId }, {
    ...deps,
    // For the daily email budget: the agent's email is a lead, the renter's a reply.
    emailKind: (seat) => (seat === 'poster' ? 'outside_lead' : 'outside_reply'),
    addressFor: ({ recipient, toSide: seat }) => (seat === 'poster' ? agentAddress(c, recipient?.email, env) : recipientFor(recipient?.email, env)),
    compose: async ({ toSide: seat, sender, listing, messages, row, sent }) => {
      const previousIds = sent.map(b => b.id).reverse()
      if (seat === 'poster') {
        // The first email, held yesterday (the row is the held 'first' row,
        // see batchStore): the claim made for it then is read back, so the
        // button opens the page that was prepared and the email can say
        // "renter" or "buyer". The claim row keeps rent or sale; nothing
        // else does. No claim (the feature is off): as any later email.
        // A read that fails leaves the button as in any later email; it
        // never holds a lead up.
        let again = { url: '', kind: '' }
        if (row?.kind === 'first' && sent.length === 0 && typeof outside.claimRow === 'function') {
          try {
            again = claimLinkAgain({ agentId: c.agent_id, conversationId: c.id, row: await outside.claimRow(c.id) }, now ? { env, now } : { env })
          } catch (err) {
            console.error('Claim link could not be read again:', String(err?.message || '').slice(0, 120))
          }
        }
        const extras = await leadExtras({ conv: c, agentId: c.agent_id, kind: again.kind }, { outside, env })
        return leadEmail({
          conv: c, agentId: c.agent_id, renterName: sender?.name, listing, messages, sendId: row.id, previousIds, env, extras,
          claimUrl: again.url, startedAt: conversationStart(c, sent, messages),
        })
      }
      const unsubscribe = unsubscribeUrl(c.renter_id, env)
      const body = renderOutsideReplyEmail({ agentName: sender?.name, messages, listing, threadUrl: `${baseUrl(env)}/inbox/${c.id}`, unsubscribe })
      const headers = {
        ...threadHeaders({ conversationId: c.id, side: 'renter', batchId: row.id, previousBatchIds: previousIds }, env),
        'List-Unsubscribe': `<${unsubscribe}>`,
      }
      if (unsubscribe.includes('/api/messages?')) headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
      return {
        from: fromLine(sender?.name, env), reply_to: outsideReplyAddress(c.id, 'renter', env),
        subject: body.subject, html: body.html, text: body.text, headers,
      }
    },
  })
  // A held first email that will never go out (the conversation was closed,
  // the agent asked not to be contacted or the address bounced, the message
  // was read some other way): its row is closed, so it stops counting.
  // While the feature is only PAUSED it is kept: the pause is cleared by an
  // admin and the email goes out then.
  if (toSide === 'agent' && !out?.queued && ['closed', 'opted_out', 'nothing_unsent', 'no_recipient'].includes(out?.reason)) {
    try {
      // "May not be emailed" covers the pause too (batchStore.optedOut). The
      // answer says which it was: the daily job keeps a held lead through a
      // pause, and drops it only for an agent who may never be written to.
      if (out.reason === 'opted_out' && await outside.paused()) return { ...out, reason: 'paused' }
      const waiting = await outside.pendingSend(c.id, 'agent')
      if (heldFirst(waiting)) await outside.closeSend(waiting.id, 'cancelled', 'not_sent')
    } catch (err) {
      console.error('Outside held send could not be closed:', String(err?.message || '').slice(0, 120))
    }
  }
  return out
}

// Stops the email waiting for one side (or both) of an outside conversation.
export async function cancelOutsidePending({ conversationId, sides, reason }, { outside, mail, now }) {
  const c = await outside.conversation(conversationId)
  if (!c) return { cancelled: 0 }
  const deps = { store: batchStore(outside), mail }
  if (now) deps.now = now
  let cancelled = 0
  for (const side of sides) {
    const userId = side === 'agent' ? agentKey(c.agent_id) : c.renter_id
    cancelled += (await cancelPending({ userId, conversationId, reason }, deps)).cancelled
  }
  return { cancelled }
}

// ---------------------------------------------------------------- the first email
// The renter tapped Send on the confirmation card.
//   input: { userId, card, contact, proof, expiresAt, message }
//   deps:  { outside, mail, env, now, resolveMx, claims }
//          claims: the store of api/_claim.js, or nothing. With it, the
//          claim flag on and script 69 applied, the first email carries the
//          "Add your photos" button; in every other case it does not.
// -> { ok: true, conversationId } | { ok: false, reason, message }
export async function sendFirstContact(input, { outside, mail, env = process.env, now = () => Date.now(), resolveMx, claims = null }) {
  if (!outsideOn(env)) return outsideNo('off')
  const { userId } = input
  if (!userId) return outsideNo('sign_in')
  const card = cleanCard(input.card)
  if (!card || !checkCardToken(card, env, now())) return outsideNo('card')
  // The message is looked at first. Its two answers ('empty', 'too_long')
  // depend on nothing but the message, so they say nothing about the
  // contact: asked after the proof, an empty message would answer "the
  // proof is good" or "it is not" for free, with nothing sent or counted.
  const message = String(input.message || '').trim()
  if (!message) return outsideNo('empty')
  if (message.length > MAX_FIRST_MESSAGE) return outsideNo('too_long')
  // The address comes back sealed (contact.ref): the browser was never given
  // it and cannot read or change it. ONLY the sealed address is read. A
  // plain `email` in the request is ignored: taking one would let anybody
  // try addresses against a proof until one fits. A page that was open
  // before the address was sealed just looks the agent up again.
  const contact = {
    name: String(input.contact?.name || '').slice(0, 80), brokerage: String(input.contact?.brokerage || '').slice(0, 120),
    email: openAddress(input.contact?.ref, env),
    source_url: String(input.contact?.source_url || '').slice(0, 600),
  }
  if (!contact.email) return outsideNo('proof')
  // The site's name is worked out here from the page's link (which the proof
  // covers). It is never taken from the request: other renters see it later.
  contact.source_site = sourceSiteOf(contact.source_url)
  // The contact must be the one the server verified for this person and card.
  if (!checkProof({ userId, contact, cardUrl: card.url, expiresAt: input.expiresAt, proof: input.proof }, env, now())) return outsideNo('proof')
  // The address itself, checked again at send time under the rule that
  // accepted it. The rule is worked out here from the address, never taken
  // from the request: a shared mailbox passes only as the inquiries inbox of
  // the very page it was read on (the proof covers that page's link). An
  // agent's own address is refused when its page is on a refused host
  // (personalPageProblem); WHICH kind of page it was is trusted from the
  // signed proof, which lasts as long as the card token.
  const rule = contactRule(contact.email)
  const problem = rule === 'brokerage_inbox' ? inboxProblem(contact.email, contact.source_url) : (addressProblem(contact.email) || personalPageProblem(contact.source_url))
  if (problem || !hostOf(contact.source_url)) return outsideNo('not_found')

  // The domain must be able to receive mail. No mailbox is probed.
  let mx = false
  try { mx = await resolveMx(contact.email.split('@')[1]) } catch { mx = false }
  if (!mx) return outsideNo('no_mail_server')

  const limits = outsideLimits(env)
  const to = limits.dryRunTo || recipientFor(contact.email, env)
  if (!to) return outsideNo('no_recipient')
  const dryRun = to.toLowerCase() !== contact.email

  const renter = await outside.profile(userId)
  let begun
  try {
    begun = await outside.beginSend({ userId, contact, card, message, limits, dryRun })
  } catch (err) {
    if (err?.refusal) return { ok: false, reason: 'refused', message: refusalText(err.message) }
    throw err
  }

  // The email is built from what the database now holds, never from the request.
  let payload
  try {
    const saved = await outside.message(begun.message_id)
    const conv = await outside.conversation(begun.conversation_id)
    // The "Add your photos" link, for this first email only. '' (no button)
    // unless the claim feature is on, 69 is applied and the database agreed.
    // The database refused the send above for an agent on the do-not-contact
    // list, so this line is never reached for one. If the email is refused
    // below, the conversation goes and its claim goes with it.
    const claimUrl = await claimLinkFor({ agentId: begun.agent_id, conversationId: conv.id, kind: card.kind }, { claims, env, now })
    const extras = await leadExtras({ conv, agentId: begun.agent_id, kind: card.kind === 'sale' ? 'sale' : 'rent' }, { outside, env })
    payload = leadEmail({
      conv, agentId: begun.agent_id, renterName: renter?.name, sendId: begun.send_id, previousIds: [], env, claimUrl, extras,
      startedAt: saved.created_at,
      listing: { url: conv.listing_url, site: conv.listing_site, beds: conv.listing_beds, area: conv.listing_area },
      messages: [{ body: saved.body, created_at: saved.created_at }],
    })
  } catch (err) {
    // Nothing was handed to the provider: nothing is kept, nothing counts.
    console.error('Outside first email could not be built:', String(err?.message || '').slice(0, 120))
    await outside.abortSend(begun.send_id).catch(e => console.error('Outside abort failed:', String(e?.message || '').slice(0, 120)))
    return outsideNo('send_failed')
  }

  let out = null
  let threw = false
  try { out = await mail.send({ ...payload, to: [to] }, { email: { kind: 'outside_lead', ref: begun.conversation_id } }) } catch (err) {
    threw = true
    console.error('Outside first email: no answer from the provider:', String(err?.message || '').slice(0, 120))
  }
  if (threw) {
    // No answer (a timeout, a dropped connection) is NOT a "no": the provider
    // may have taken the email. So everything is kept: the "Don't email me
    // again" link and the reply address in that email keep working, and the
    // renter cannot send the same thing twice. The send is marked failed,
    // which is the honest state: Cuna does not know.
    await outside.closeSend(begun.send_id, 'failed', 'unconfirmed').catch(e => console.error('Outside send could not be marked:', String(e?.message || '').slice(0, 120)))
    return outsideNo('unconfirmed', { conversation_id: begun.conversation_id })
  }
  if (out?.held === true) {
    // Cuna's own daily email budget is full (api/_email-budget.js). That is
    // not a refusal: NOTHING is undone. The conversation and the message
    // stay. The send row stays 'pending', marked 'held': it is not 'sent',
    // so the message still counts as not emailed, and it is not closed, so
    // it still counts toward every limit of script 57 (see heldFirst above).
    // The daily job emails the agent tomorrow through
    // queueOutsideNotification(), on this same row. The renter is told so.
    await outside.setSend(begun.send_id, { reason: 'held' }).catch(e => console.error('Outside send could not be marked:', String(e?.message || '').slice(0, 120)))
    return { ok: true, conversationId: begun.conversation_id, dryRun, tomorrow: true, message: OUTSIDE_MESSAGES.tomorrow }
  }
  if (!out?.ok) {
    // The provider answered and refused: nothing left Cuna. The conversation
    // and the message go, and the send counts toward nothing. The agent's
    // row stays (outside_abort_send never deletes one).
    await outside.abortSend(begun.send_id).catch(err => console.error('Outside abort failed:', String(err?.message || '').slice(0, 120)))
    return outsideNo('send_failed')
  }
  // The email is out. Writing down the provider's id must not turn that into
  // "it did not work": try twice, and say "sent" either way. Without the id a
  // later bounce cannot be matched to this send, so the failure is logged.
  const fields = { provider_email_id: out.id, status: 'sent', closed_at: new Date(now()).toISOString() }
  let noted = false
  for (let attempt = 0; attempt < 2 && !noted; attempt++) {
    try { noted = !!(await outside.setSend(begun.send_id, fields)) } catch (err) {
      console.error('Outside send id could not be saved:', String(err?.message || '').slice(0, 120))
    }
  }
  if (!noted) console.error('Outside send left without its provider id: a bounce for it cannot be matched.')
  return { ok: true, conversationId: begun.conversation_id, dryRun }
}

// ---------------------------------------------------------------- stop, bounce, complaint
// Adds the do-not-contact entry and withdraws the emails still waiting.
export async function stopAgent({ agentId = null, email = null, domain = null, reason }, { outside, mail }) {
  const out = await outside.stop({ agentId, email, domain, reason })
  let cancelled = 0
  for (const id of Array.isArray(out?.provider_ids) ? out.provider_ids : []) {
    if (mail && await mail.cancel(id).catch(() => false)) cancelled++
  }
  return { listed: !!out?.listed, agents: Number(out?.agents) || 0, cancelled }
}

// A bounce or a spam complaint from the email provider. Returns
// { matched: false } when the email was not one to an outside agent, so the
// caller can go on to its stage 1 handling.
export async function recordOutsideOutcome(event, { outside, mail, env = process.env }) {
  const data = event?.data || {}
  const outcome = event?.type === 'email.bounced' ? 'bounced' : event?.type === 'email.complained' ? 'complained' : null
  if (!outcome || !data.email_id) return { matched: false }
  // Only a permanent bounce stops an address; the provider retries the rest.
  const kind = String(data.bounce?.type || '').toLowerCase()
  if (outcome === 'bounced' && kind && kind !== 'permanent' && kind !== 'hard') return { matched: false, soft: true }
  const out = await outside.recordOutcome(String(data.email_id), outcome, outsideLimits(env))
  if (!out?.matched) return { matched: false }
  for (const id of Array.isArray(out.provider_ids) ? out.provider_ids : []) await mail.cancel(id).catch(() => false)
  return { matched: true, outcome, paused: !!out.paused, dryRun: !!out.dry_run, repeat: !!out.repeat }
}

// ---------------------------------------------------------------- replies by email
// Mail that arrived at an outside conversation's signed reply address.
//   target        { conversationId, side } from parseOutsideReplyAddress
//   isAutomatic   the caller's check for out-of-office mail
//   reject        the caller's "send a short note" helper, used ONLY toward
//                 the renter. An agent who is not on Cuna never gets a note.
export async function handleOutsideInbound(event, target, { outside, mail, fetchEmail, env = process.env, now, isAutomatic, reject }) {
  const data = event?.data || {}
  const from = bareEmail(data.from)
  const conv = await outside.conversation(target.conversationId)
  if (!conv) return { ignored: 'conversation' }
  const email = (await fetchEmail(data.email_id)) || null
  if (!email) return { ignored: 'no_body' }
  // An automatic reply is never a message and never confirms an address.
  if (isAutomatic(email.headers)) return { ignored: 'automatic' }

  // The quoted original, the signature and its logo come off (api/_reply-clean.js).
  let body = cleanReply(email.text || htmlToText(email.html))
  const files = data.attachments || email.attachments || []
  // A signature's logo is not mentioned, unless it is all the email held.
  const hadAttachment = hasRealAttachment(files) || (!body && files.length > 0)
  if (hadAttachment) body = (body ? body.slice(0, 3900) + '\n\n' : '') + ATTACHMENT_LINE
  if (!body) return { ignored: 'empty' }
  const test = env.VERCEL_ENV !== 'production' ? bareEmail(env.INQUIRY_TEST_RECIPIENT) : ''

  if (target.side === 'renter') {
    const renter = await outside.profile(conv.renter_id)
    const allowed = [bareEmail(renter?.email), test].filter(Boolean)
    if (!from || !allowed.includes(from)) return reject('sender')
    if (conv.renter_blocked_at) return reject('blocked')
    // Switched off: no email goes to an outside agent by any path, so the
    // renter's reply is not taken (they get the short note).
    if (!outsideOn(env)) return reject('off')
    let messageId
    try { messageId = await outside.deliverReply(conv.id, 'renter', body, String(data.email_id), false, false) } catch { return reject('refused') }
    await cancelOutsidePending({ conversationId: conv.id, sides: ['renter'], reason: 'read' }, { outside, mail, now }).catch(() => {})
    const out = await queueOutsideNotification({ conversationId: conv.id, toSide: 'agent' }, { outside, mail, env, now })
    return { delivered: true, outside: true, messageId, attachment: hadAttachment, queued: out.queued }
  }

  // The agent's side. A blocked conversation takes nothing, silently.
  if (conv.renter_blocked_at) return { ignored: 'blocked' }
  const agent = await outside.agent(conv.agent_id)
  const dryTo = conv.dry_run ? [outsideLimits(env).dryRunTo, test].filter(Boolean) : []
  const fromDomain = from.split('@')[1] || ''
  // From the address Cuna wrote to: delivered, and the address is confirmed.
  // From a colleague at the same firm (never a free-mail domain): delivered.
  // From anywhere else: kept back until the renter taps Show.
  const own = !!from && ((!!agent?.email && from === agent.email) || dryTo.includes(from))
  const colleague = !own && !!fromDomain && fromDomain === agent?.email_domain && !FREE_MAIL.has(fromDomain) && !!agent?.email
  const held = !own && !colleague
  let messageId
  try { messageId = await outside.deliverReply(conv.id, 'agent', body, String(data.email_id), held, own) } catch { return { ignored: 'refused' } }
  if (held) return { delivered: true, outside: true, held: true, messageId, attachment: hadAttachment, queued: false }
  // Switched off: an agent's answer is still kept (it is never thrown away),
  // but the renter is not emailed about it until the feature is back on.
  const out = await queueOutsideNotification({ conversationId: conv.id, toSide: 'renter' }, { outside, mail, env, now })
  return { delivered: true, outside: true, held: false, confirmed: own, messageId, attachment: hadAttachment, queued: out.queued }
}

// node:dns, behind a function so the tests can replace it.
export async function resolveMxDefault(domain) {
  const { resolveMx } = await import('node:dns/promises')
  const records = await resolveMx(domain)
  return Array.isArray(records) && records.some(r => r?.exchange && r.exchange !== '.')
}
