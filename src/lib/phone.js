import { supabase } from './supabase'

// Phone verification and contact sharing (55-phone.sql), behind
// VITE_PHONE_VERIFY_ENABLED. A phone number is optional and private: the
// browser can read only its owner's row (RLS). Saving, sending a code and
// checking it go through /api/phone, where the limits and the SMS provider
// live. All phone reads and writes go through this file; the pure rules are
// in phoneShare.js.

// Off unless VITE_PHONE_VERIFY_ENABLED=true. Off means no phone card, no
// Share button and tour requests work exactly as before.
export const PHONE_ON = import.meta.env.VITE_PHONE_VERIFY_ENABLED === 'true'

// Off by default. On: a poster needs a verified phone to publish a NEW
// listing. Listings already published are not touched.
export const POSTER_PHONE_REQUIRED = PHONE_ON && import.meta.env.VITE_POSTER_PHONE_REQUIRED === 'true'

// My own number: { e164, country, verified_at } or null.
export async function myPhone(userId) {
  if (!PHONE_ON || !userId) return { phone: null, error: null }
  const { data, error } = await supabase.from('phone_numbers').select('e164, country, verified_at').eq('user_id', userId).maybeSingle()
  return { phone: data || null, error }
}

// Returns the server's answer: { ok: true, ... } or { ok: false, code, message }.
async function call(payload) {
  const fail = { ok: false, code: 'provider_down', message: 'That did not work. Please try again in a few minutes.' }
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return { ok: false, code: 'sign_in', message: 'Sign in first.' }
    const resp = await fetch('/api/phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(payload),
    })
    const out = await resp.json().catch(() => null)
    if (!out || typeof out.ok !== 'boolean') { console.error('Phone step failed:', payload.action, resp.status); return fail }
    return out
  } catch (err) {
    console.error('Phone step failed:', payload.action, err)
    return fail
  }
}

export const savePhone = (number, country) => call({ action: 'set', number, country })
export const sendPhoneCode = (channel) => call({ action: 'send', channel })
export const checkPhoneCode = (code) => call({ action: 'check', code })
export const removePhone = () => call({ action: 'remove' })

// Contact shares in one conversation: { [messageId]: { phone, email } }.
// Readable by the two people in the conversation only (RLS).
export async function contactShares(conversationId) {
  if (!PHONE_ON) return {}
  const { data, error } = await supabase.from('conversation_contact_shares').select('message_id, phone, email').eq('conversation_id', conversationId)
  if (error) { console.error('Contact shares failed:', error); return {} }
  const map = {}
  for (const r of data || []) map[r.message_id] = { phone: r.phone, email: r.email }
  return map
}

// Shares my contact info in this conversation only. The database reads the
// values itself (my verified number, my account email); the browser sends
// two ticks, never the values. Returns { messageId, error }.
export async function shareContact(conversationId, { phone, email }) {
  const { data, error } = await supabase.rpc('share_contact', { p_conversation: conversationId, p_phone: !!phone, p_email: !!email })
  return { messageId: error ? null : data, error }
}

export function adminPhoneStats(days = 14) {
  return supabase.rpc('admin_phone_stats', { p_days: days })
}
