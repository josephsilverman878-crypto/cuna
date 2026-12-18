import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { newestOf } from './bigReads.js'

// Messaging between a renter and the poster of a Cuna listing
// (53-growth.sql). Every write goes through a database function, where the
// limits, the confirmed-email check and the block live; the browser has no
// insert or update on the tables. Reads are the caller's own conversations
// only (RLS). All messaging reads and writes go through this file.

// Off unless VITE_MESSAGING_ENABLED=true. Off means no Message button, no
// inbox, no routes: the site is exactly what it was.
export const MESSAGING_ON = import.meta.env.VITE_MESSAGING_ENABLED === 'true'

// True once replies by email land in the Cuna conversation. Until then the
// email's Reply-To is the sender's own address, and the app says so before
// the first message is sent.
export const REPLY_BY_EMAIL_ON = MESSAGING_ON && import.meta.env.VITE_MESSAGING_REPLY_BY_EMAIL === 'true'

export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam' },
  { value: 'scam', label: 'Looks like a scam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'discriminatory', label: 'Discriminatory language' },
  { value: 'other', label: 'Something else' },
]
export function reportReasonLabel(value) {
  return REPORT_REASONS.find(r => r.value === value)?.label || value
}

export function myConversations() {
  return supabase.rpc('my_conversations')
}

export async function conversationForListing(userId, listingId) {
  return supabase.from('conversations').select('id').eq('renter_id', userId).eq('listing_id', listingId).maybeSingle()
}

// The newest THREAD_MESSAGES of a conversation, oldest first. (Asked oldest
// first with a limit, a long thread would never show its newest message.)
// -> { data, error, earlier }: `earlier` is true when older messages exist
// that were not read.
export const THREAD_MESSAGES = 500
// The one line a thread shows at its top when `earlier` is true.
export const EARLIER_LINE = 'Earlier messages are not shown.'

export function fetchMessages(conversationId) {
  return newestOf(supabase, 'conversation_messages', {
    columns: 'id, sender_id, body, via, created_at',
    match: { conversation_id: conversationId },
    limit: THREAD_MESSAGES,
  })
}

// Tells the server about something that changes which email should go out.
// The message or the read mark is already saved, so a failure here is logged
// and never shown as a failed message. Actions (api/messages.js):
//   notify      a message was sent: queue ONE email for the whole burst
//   read        I read this conversation: cancel the email waiting for me
//   closed      I blocked it: cancel the emails waiting on both sides
//   emails_off  I switched message emails off: cancel what is waiting for me
async function tellServer(payload) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return
    const resp = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(payload),
    })
    if (!resp.ok) console.error('Message email step failed:', payload.action, resp.status)
  } catch (err) {
    console.error('Message email step failed:', payload.action, err)
  }
}
const notify = (messageId) => { if (messageId) tellServer({ action: 'notify', messageId }) }
// For a message saved by another database function (share_contact()).
export const notifyMessage = notify

// Returns { conversationId, error }.
export async function startConversation(listingId, body) {
  const { data, error } = await supabase.rpc('start_conversation', { p_listing: listingId, p_body: body })
  if (error) return { conversationId: null, error }
  notify(data?.message_id)
  refreshUnread()
  return { conversationId: data?.conversation_id || null, error: null }
}

export async function sendMessage(conversationId, body) {
  const { data, error } = await supabase.rpc('send_message', { p_conversation: conversationId, p_body: body })
  if (error) return { messageId: null, error }
  notify(data)
  return { messageId: data, error: null }
}

export async function markRead(conversationId) {
  const out = await supabase.rpc('mark_conversation_read', { p_conversation: conversationId })
  refreshUnread()
  // Read here, so no email about these messages is needed.
  if (!out.error) tellServer({ action: 'read', conversationId })
  return out
}

export async function setBlocked(conversationId, blocked) {
  const out = await supabase.rpc('set_conversation_block', { p_conversation: conversationId, p_blocked: blocked })
  if (!out.error && blocked) tellServer({ action: 'closed', conversationId })
  return out
}

export function reportConversation(conversationId, reason, note) {
  return supabase.rpc('report_conversation', { p_conversation: conversationId, p_reason: reason, p_note: note || null })
}

// Message emails: on unless the person switched them off.
export async function messageEmailsOff(userId) {
  const { data, error } = await supabase.from('email_opt_outs').select('user_id').eq('user_id', userId).eq('kind', 'messages').maybeSingle()
  return { off: !!data, error }
}
export async function setMessageEmailsOff(userId, off) {
  const out = off
    ? await supabase.from('email_opt_outs').upsert({ user_id: userId, kind: 'messages' }, { onConflict: 'user_id,kind', ignoreDuplicates: true })
    : await supabase.from('email_opt_outs').delete().eq('user_id', userId).eq('kind', 'messages')
  if (!out.error && off) tellServer({ action: 'emails_off' })
  return out
}

export function adminConversationReports(open) {
  return supabase.rpc('admin_conversation_reports', { p_open: open })
}
export function adminResolveConversationReport(id, note) {
  return supabase.rpc('admin_resolve_conversation_report', { p_id: id, p_note: note || null })
}

// A database function raises a plain sentence (errcode P0001) written for the
// person. Anything else is a fault and gets a neutral line.
export function messageError(error, fallback = 'That did not work. Please try again.') {
  if (!error) return fallback
  if (error.code === 'P0001' && error.message) return error.message
  return fallback
}

// ---------------------------------------------------------------- unread count
// Two counts. `unread` is instant and feeds the Messages tab: a message shows
// the moment it is sent. `bell` is held back the way the email is (one
// notification for a burst: 2 minutes after the last message, 5 minutes at
// most after the first), through my_message_bell() (54-message-batches.sql).
// Both refresh on demand and every minute while a page is open.
const seconds = (v, fallback) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : fallback }
const BELL_QUIET = seconds(import.meta.env.VITE_MESSAGING_BATCH_QUIET_SECONDS, 120)
const BELL_CEILING = seconds(import.meta.env.VITE_MESSAGING_BATCH_CEILING_SECONDS, 300)
let bell = 0
const bellListeners = new Set()
let unread = 0
let loadedFor = null
const listeners = new Set()

export async function refreshUnread() {
  if (!MESSAGING_ON || !loadedFor) return
  const { data, error } = await supabase.rpc('my_unread_conversations')
  if (error) { console.error('Unread messages failed:', error); return }
  unread = Number(data) || 0
  listeners.forEach(fn => fn(unread))
  if (!bellListeners.size) return
  if (unread === 0) { bell = 0 } else {
    const held = await supabase.rpc('my_message_bell', { p_quiet_seconds: BELL_QUIET, p_ceiling_seconds: BELL_CEILING })
    // Before 54 is applied the function does not exist: the bell then shows
    // the instant count, as it did before.
    bell = held.error ? unread : Number(held.data) || 0
  }
  bellListeners.forEach(fn => fn(bell))
}

export function useUnreadMessages(userId) {
  const [count, setCount] = useState(userId && loadedFor === userId ? unread : 0)
  useEffect(() => {
    if (!MESSAGING_ON || !userId) { setCount(0); return }
    listeners.add(setCount)
    if (loadedFor !== userId) { loadedFor = userId; unread = 0 }
    refreshUnread()
    const timer = setInterval(() => { if (!document.hidden) refreshUnread() }, 60000)
    return () => { listeners.delete(setCount); clearInterval(timer) }
  }, [userId])
  return count
}

// The bell's count of conversations with new messages (held back, see above).
export function useMessageBell(userId) {
  const [count, setCount] = useState(userId && loadedFor === userId ? bell : 0)
  useEffect(() => {
    if (!MESSAGING_ON || !userId) { setCount(0); return }
    bellListeners.add(setCount)
    if (loadedFor !== userId) { loadedFor = userId; unread = 0; bell = 0 }
    refreshUnread()
    const timer = setInterval(() => { if (!document.hidden) refreshUnread() }, 60000)
    return () => { bellListeners.delete(setCount); clearInterval(timer) }
  }, [userId])
  return count
}

export function timeLabel(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (now - d < 6 * 86400000) return d.toLocaleDateString('en-US', { weekday: 'short' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
