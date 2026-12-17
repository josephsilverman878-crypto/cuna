// A signed-out chat, carried across sign-up. Pure: no React, no supabase,
// no import.meta.env; the storage is handed in, so tests/ai-chat-carry.test.mjs
// runs every rule under plain Node.
//
// A signed-out chat lives in the browser TAB (sessionStorage, src/lib/chat.js).
// The link in a confirmation email opens a NEW tab, where that copy is not
// there. So when a visitor with a chat CREATES AN ACCOUNT that needs its
// email confirmed, the chat is also copied here, into the browser's
// localStorage, stamped with the email address they typed:
//
//   key       cuna_chat_carry
//   holds     { id, at, email, messages, panel }: a random id for this chat,
//             the time, the address typed on the sign-up form (lower case),
//             the last 60 finished messages, and whether the chat panel was
//             open
//   written   only by the sign-up form, after the account was created and
//             a confirmation email is on its way. Opening a sign-in or
//             sign-up page writes nothing.
//   read      only by a SIGNED-IN tab that has no chat of its own, only for
//             the account whose address matches the stamp, and only while
//             the copy is under 24 hours old. A signed-out tab never reads
//             it, and neither does another account: on a shared computer
//             the next person does not get this chat.
//   removed   when the chat has been added to the account, when the person
//             taps "New chat" signed out, at sign-out, when it is older than
//             24 hours, and when an account is deleted
//             (src/lib/deleteAccount.js clears the key). After it is added
//             to the account a note with no chat in it ({ at, taken: id })
//             stays under the same key for up to 24 hours, so a second tab
//             does not save the same chat twice
//
// It never leaves the browser: nothing here talks to a server. Privacy.jsx
// says the same in the Ask Cuna section and in section 10.

export const CARRY_KEY = 'cuna_chat_carry'
export const CARRY_MAX_MESSAGES = 60
export const CARRY_MAX_AGE_MS = 24 * 60 * 60 * 1000

// One spelling of an address: the stamp and the account must agree exactly.
export const carryEmail = (email) => String(email || '').trim().toLowerCase()

// Finished messages only: nothing half-written, no error notice.
export function carryable(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter(m => m && !m.streaming && !m.error && (m.content || m.cards?.length))
    .slice(-CARRY_MAX_MESSAGES)
}

function raw(storage) {
  try { const v = JSON.parse(storage.getItem(CARRY_KEY) || 'null'); return v && typeof v === 'object' ? v : null } catch { return null }
}
const fresh = (v, now) => Number.isFinite(v?.at) && now - v.at >= 0 && now - v.at < CARRY_MAX_AGE_MS
const holdsChat = (v) => typeof v?.id === 'string' && Array.isArray(v.messages) && v.messages.length > 0
const newId = (now) => now.toString(36) + Math.random().toString(36).slice(2, 8)

// Writes the copy. `email` is the address typed on the sign-up form; with
// none, nothing is written (a copy nobody could be matched to is a copy
// anybody could get). `id` names this chat across tabs: the tab that first
// carries it makes one, and a later write passes it back.
// Returns { id, at }, or null when there was nothing to keep or the browser
// would not store it.
export function writeCarry(storage, messages, { now = Date.now(), panel = false, id = '', email = '' } = {}) {
  const kept = carryable(messages)
  const stamp = carryEmail(email)
  if (!storage || kept.length === 0 || !stamp) return null
  const entry = { id: id || newId(now), at: now, email: stamp, panel: panel === true, messages: kept }
  try {
    storage.setItem(CARRY_KEY, JSON.stringify(entry))
    return { id: entry.id, at: now }
  } catch { return null }   // private mode or full: the tab's own copy still works
}

// The copy, for the account with this address, if there is one and it is
// under 24 hours old. No address (a signed-out tab) or another address gets
// nothing. An old or broken copy is removed on the way; a copy that belongs
// to someone else is left for them.
export function readCarry(storage, { email = '', now = Date.now() } = {}) {
  if (!storage) return null
  const v = raw(storage)
  if (!v) return null
  if (!fresh(v, now)) { clearCarry(storage); return null }
  if (!holdsChat(v)) return null   // the note that it was saved (claimCarry)
  const who = carryEmail(email)
  if (!who || typeof v.email !== 'string' || v.email !== who) return null
  return { id: v.id, at: v.at, panel: v.panel === true, messages: v.messages.slice(-CARRY_MAX_MESSAGES) }
}

export function clearCarry(storage) {
  try { storage?.removeItem(CARRY_KEY) } catch { /* nothing to clear */ }
}

// "New chat" while signed out, and sign-out: a carried chat goes, whoever
// it was stamped for. A note that an earlier chat was saved holds no chat
// and is left to run out.
export function dropCarry(storage, now = Date.now()) {
  if (!storage) return
  const v = raw(storage)
  if (v && (holdsChat(v) || !fresh(v, now))) clearCarry(storage)
}

// Two tabs can hold the same carried chat: the one the person left on
// "Check your email", and the one the email's link opened. Only one of them
// may add it to the account. The tab that is about to save asks first:
//   true   yours to save. The copy is removed, and a short note with no
//          chat in it ({ at, taken: id }) is left for up to 24 hours so the
//          other tab can tell.
//   false  another tab already saved this chat: do not save it again.
// A chat that was never carried, a copy that ran out, or a different chat
// in the slot is no reason to hold back: true, and the slot is left alone.
export function claimCarry(storage, id, now = Date.now()) {
  if (!storage || !id) return true
  const v = raw(storage)
  if (!v || !fresh(v, now)) return true
  if (v.taken === id) return false
  if (holdsChat(v) && v.id === id) {
    try { storage.setItem(CARRY_KEY, JSON.stringify({ at: now, taken: id })) } catch { clearCarry(storage) }
  }
  return true
}
