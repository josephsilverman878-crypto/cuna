import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { newestOf } from './bigReads.js'
import { MESSAGING_ON, REPLY_BY_EMAIL_ON, messageError } from './messaging'
import { isTypedUrl } from './webCards'
import { CLAIM_ON } from './claim.js'

// Messages to agents of homes found on the web (57-outside-messaging.sql).
// A renter finds a home on another site through Ask Cuna and asks Cuna to
// pass a question on to the agent named there. All browser reads and writes
// for that go through this file.
//
// The browser can only READ its own conversations (RLS). Every write is a
// database function or a server route, where the limits live: one first
// message per agent per listing, 5 a day, no second message until the agent
// answers, the do-not-contact list, and the automatic pause.

// Off unless VITE_OUTSIDE_MESSAGING_ENABLED=true, and only when messaging and
// replies by email are on too (the server needs both; see outsideOn() in
// api/_outside.js). Off means no "Ask if it's still available" button
// (or "Find the agent") anywhere.
export const OUTSIDE_ON = MESSAGING_ON && REPLY_BY_EMAIL_ON && import.meta.env.VITE_OUTSIDE_MESSAGING_ENABLED === 'true'

export const MAX_FIRST_MESSAGE = 1500
const GENERIC = 'That did not work just now. Please try again.'

async function token() {
  try {
    const { data } = await supabase.auth.getSession()
    return data?.session?.access_token || null
  } catch { return null }
}

async function post(path, payload) {
  const t = await token()
  if (!t) return { ok: false, reason: 'sign_in', message: 'Sign in to message this agent.' }
  try {
    const resp = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify(payload),
    })
    const out = await resp.json().catch(() => null)
    if (out && typeof out === 'object' && 'ok' in out) return out
    return { ok: false, reason: 'error', message: GENERIC }
  } catch (err) {
    console.error('Outside messaging request failed:', payload.action, err)
    return { ok: false, reason: 'error', message: GENERIC }
  }
}

// Looks for the agent's published email address. Sends nothing.
// -> { ok: true, contact: { name, brokerage, source_url, source_site, rule, ref }, proof, expires_at }
//    The address itself never reaches the browser: `ref` is the address
//    sealed by the server, handed back unchanged with the send. `rule` says
//    whose address it is: 'personal' (the agent's own) or 'brokerage_inbox'
//    (the inquiries inbox their brokerage publishes on its own website).
//  | { ok: false, reason, message, conversation_id?, alert? }
//
// intent 'availability' ("Ask if it's still available") is the same lookup
// with the same limits; a found contact then also carries `draft`, the
// question the confirmation card opens with. There is no second way to send.
export function findAgentContact(card, { intent = '' } = {}) {
  return post('/api/chat', { action: 'agent_contact', card, ...(intent === 'availability' ? { intent } : {}) })
}

// The renter tapped Send on the confirmation card.
// -> { ok: true, conversationId, dryRun } | { ok: false, reason, message, conversation_id? }
// dryRun: mail is redirected to a test inbox, so the agent got nothing.
// reason 'unconfirmed': the email provider did not answer, so Cuna does not
// know whether the email went out; the conversation is kept.
export async function sendOutsideFirst({ card, found, message }) {
  const out = await post('/api/messages', {
    action: 'outside_send', card, contact: found.contact, proof: found.proof, expiresAt: found.expires_at, message,
  })
  if (out.ok || out.conversation_id) refreshOutsideUnread()
  return out
}

// Tells the server about something that changes which email should go out.
// The message or the read mark is already saved, so a failure is only logged.
function tellServer(payload) {
  post('/api/messages', payload).then(out => { if (out && out.ok === false) console.error('Outside email step failed:', payload.action, out.reason) })
}

// ---------------------------------------------------------------- the inbox
// The renter's outside conversations, shaped like the rows of
// my_conversations() so the inbox list can show both kinds together:
//   { id, outside: true, other_name, brokerage, address, listing_url,
//     listing_site, preview, last_from_me, last_message_at, unread, waiting,
//     held_count, delivery_failed, do_not_contact, blocked_by_me, closed,
//     send_unconfirmed }
// Never the agent's email address.
export function outsideLabel(c) {
  const what = [c.beds, c.area].filter(Boolean).join(' · ')
  // A home the person typed in has no page: the label is what they typed.
  if (isTypedUrl(c.listing_url)) return what || 'A home you found on another site'
  return (what ? what + ', on ' : 'Found on ') + (c.listing_site || 'the web')
}
export async function myOutsideConversations() {
  if (!OUTSIDE_ON) return { data: [], error: null }
  const { data, error } = await supabase.rpc('my_outside_conversations')
  if (error) return { data: [], error }
  return { data: (Array.isArray(data) ? data : []).map(c => ({ ...c, outside: true, address: outsideLabel(c), photo: null })), error: null }
}

// The newest 500 of the thread, oldest first (see fetchMessages in
// messaging.js). -> { data, error, earlier }
export function fetchOutsideMessages(conversationId) {
  return newestOf(supabase, 'outside_messages', {
    columns: 'id, sender, body, via, created_at',
    match: { conversation_id: conversationId },
    limit: 500,
  })
}

// A follow-up, after the agent has answered.
// -> { messageId, error, notEmailed }
// Email is the only way a message reaches an agent who is not on Cuna. So
// this waits for the server's answer, and `notEmailed` is true when the
// message was saved but no email is on its way to the agent (the thread says
// so; see NOT_EMAILED). It is never left looking sent when it was not.
// A follow-up kept for the next morning by the day's email limit.
export const EMAILED_TOMORROW = 'Saved. Cuna emails this to the agent tomorrow morning.'
export const NOT_EMAILED = 'This message is saved here, but Cuna could not email it to the agent just now.'
export async function sendOutsideMessage(conversationId, body) {
  const { data, error } = await supabase.rpc('outside_send_message', { p_conversation: conversationId, p_body: body })
  if (error) return { messageId: null, error, notEmailed: false }
  if (!data) return { messageId: data, error: null, notEmailed: false }
  const out = await post('/api/messages', { action: 'outside_notify', messageId: data })
  const emailed = !!out && out.ok === true && out.delivered !== false
  if (!emailed) console.error('Outside follow-up was saved but not emailed:', out?.reason || 'error')
  // Held by the day's email limit: it goes out tomorrow morning.
  return { messageId: data, error: null, notEmailed: !emailed, tomorrow: emailed && out.tomorrow === true }
}

// Asks the server once more to email a follow-up that was saved but not
// emailed. Safe to repeat: one email holds everything not yet sent.
export async function retryOutsideEmail(messageId) {
  const out = await post('/api/messages', { action: 'outside_notify', messageId })
  const ok = !!out && out.ok === true && out.delivered !== false
  // Held by the day's email limit: on its way, tomorrow morning.
  return { ok, tomorrow: ok && out.tomorrow === true }
}

export async function markOutsideRead(conversationId) {
  const out = await supabase.rpc('outside_mark_read', { p_conversation: conversationId })
  refreshOutsideUnread()
  if (!out.error) tellServer({ action: 'outside_read', conversationId })
  return out
}

export async function setOutsideBlocked(conversationId, blocked) {
  const out = await supabase.rpc('outside_set_block', { p_conversation: conversationId, p_blocked: blocked })
  if (!out.error && blocked) tellServer({ action: 'outside_closed', conversationId })
  return out
}

// "A reply came from a different address. Show it?"
export function releaseHeld(conversationId) {
  return supabase.rpc('outside_release_held', { p_conversation: conversationId })
}

export const outsideError = messageError

// "This home is now on Cuna" (69-claim-listing.sql, behind the claim
// switch, CLAIM_ON in src/lib/claim.js): the agent of a conversation posted that home
// on Cuna. -> the Cuna listing's id for this conversation, or ''.
// Before 69 is applied the function does not exist: the answer is '' and
// the line never shows.
export async function outsideListingLink(conversationId) {
  if (!OUTSIDE_ON || !CLAIM_ON || !conversationId) return ''
  try {
    const { data, error } = await supabase.rpc('my_outside_listing_links')
    if (error || !Array.isArray(data)) return ''
    const hit = data.find(r => r && r.conversation_id === conversationId)
    return hit && /^[0-9a-f-]{36}$/.test(String(hit.listing_id || '')) ? hit.listing_id : ''
  } catch { return '' }
}

// /admin: how many "Add your photos" links were made, used and ran out.
// Counts only. null before 69 is applied or with the flag off.
export async function adminOutsideClaimStats() {
  if (!CLAIM_ON) return null
  try {
    const { data, error } = await supabase.rpc('admin_outside_claim_stats')
    return error || !data || typeof data !== 'object' ? null : data
  } catch { return null }
}

// ---------------------------------------------------------------- unread count
// Conversations with an outside agent that hold something new. Added to the
// Messages count by whoever shows it (see the integration notes in
// docs/messaging-web-listings.md).
let unread = 0
let loadedFor = null
const listeners = new Set()
export async function refreshOutsideUnread() {
  if (!OUTSIDE_ON || !loadedFor) return
  const { data, error } = await supabase.rpc('my_outside_unread')
  if (error) return   // before 57 is applied the function does not exist: count stays 0
  unread = Number(data) || 0
  listeners.forEach(fn => fn(unread))
}
export function useOutsideUnread(userId) {
  const [count, setCount] = useState(userId && loadedFor === userId ? unread : 0)
  useEffect(() => {
    if (!OUTSIDE_ON || !userId) { setCount(0); return }
    listeners.add(setCount)
    if (loadedFor !== userId) { loadedFor = userId; unread = 0 }
    refreshOutsideUnread()
    const timer = setInterval(() => { if (!document.hidden) refreshOutsideUnread() }, 60000)
    return () => { listeners.delete(setCount); clearInterval(timer) }
  }, [userId])
  return count
}

// ---------------------------------------------------------------- admin
// Counts and the pause state only. No name, no address, no message text.
export function adminOutsideStats() {
  return supabase.rpc('admin_outside_stats')
}
export function adminOutsideResume(note) {
  return supabase.rpc('admin_outside_resume', { p_note: note || null })
}
// Adds an address or a whole domain to the do-not-contact list, through the
// server so an email already waiting to go there is withdrawn as well.
export async function adminOutsideStop({ email, domain }) {
  const t = await token()
  if (!t) return { ok: false, error: 'Sign in first' }
  try {
    const resp = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
      body: JSON.stringify({ action: 'outside_admin_stop', email: email || undefined, domain: domain || undefined }),
    })
    const out = await resp.json().catch(() => ({}))
    return resp.ok && out.ok ? { ok: true, agents: out.agents || 0 } : { ok: false, error: out.error || GENERIC }
  } catch { return { ok: false, error: GENERIC } }
}
