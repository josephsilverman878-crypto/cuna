import { useEffect, useState } from 'react'
import { supabase } from './supabase'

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

export function fetchMessages(conversationId) {
  return supabase
    .from('conversation_messages')
    .select('id, sender_id, body, via, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(500)
}

// Tells the server to email the other person. The message is already saved,
// so a failed email is logged and never shown as a failed message.
async function notify(messageId) {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token || !messageId) return
    const resp = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'notify', messageId }),
    })
    if (!resp.ok) console.error('Message email was not sent:', resp.status)
  } catch (err) {
    console.error('Message email was not sent:', err)
  }
}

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
  return out
}

export function setBlocked(conversationId, blocked) {
  return supabase.rpc('set_conversation_block', { p_conversation: conversationId, p_blocked: blocked })
}

export function reportConversation(conversationId, reason, note) {
  return supabase.rpc('report_conversation', { p_conversation: conversationId, p_reason: reason, p_note: note || null })
}

// Message emails: on unless the person switched them off.
export async function messageEmailsOff(userId) {
  const { data, error } = await supabase.from('email_opt_outs').select('user_id').eq('user_id', userId).eq('kind', 'messages').maybeSingle()
  return { off: !!data, error }
}
export function setMessageEmailsOff(userId, off) {
  return off
    ? supabase.from('email_opt_outs').upsert({ user_id: userId, kind: 'messages' }, { onConflict: 'user_id,kind', ignoreDuplicates: true })
    : supabase.from('email_opt_outs').delete().eq('user_id', userId).eq('kind', 'messages')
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
// One count shared by the bell and the bottom bar, refreshed on demand and
// every two minutes while a page is open.
let unread = 0
let loadedFor = null
const listeners = new Set()

export async function refreshUnread() {
  if (!MESSAGING_ON || !loadedFor) return
  const { data, error } = await supabase.rpc('my_unread_conversations')
  if (error) { console.error('Unread messages failed:', error); return }
  unread = Number(data) || 0
  listeners.forEach(fn => fn(unread))
}

export function useUnreadMessages(userId) {
  const [count, setCount] = useState(userId && loadedFor === userId ? unread : 0)
  useEffect(() => {
    if (!MESSAGING_ON || !userId) { setCount(0); return }
    listeners.add(setCount)
    if (loadedFor !== userId) { loadedFor = userId; unread = 0 }
    refreshUnread()
    const timer = setInterval(() => { if (!document.hidden) refreshUnread() }, 120000)
    return () => { listeners.delete(setCount); clearInterval(timer) }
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
