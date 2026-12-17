// A signed-out chat, carried across sign-up. Pure: no React, no supabase,
// no import.meta.env; the storage is handed in, so tests/ai-chat-carry.test.mjs
// runs every rule under plain Node.
//
// A signed-out chat lives in the browser TAB (sessionStorage, src/lib/chat.js).
// The link in a confirmation email opens a NEW tab, where that copy is not
// there. So when a visitor with a chat opens a sign-in or sign-up page, the
// chat is also copied here, into the browser's localStorage:
//
//   key       cuna_chat_carry
//   holds     { id, at, messages, panel }: a random id for this chat, the
//             time, the last 60 finished messages, and whether the chat
//             panel was open
//   read      only when the tab has no chat of its own, and only while the
//             copy is under 24 hours old
//   removed   when the chat has been added to the account, when the person
//             taps "New chat", when it is older than 24 hours, and when an
//             account is deleted (src/lib/deleteAccount.js clears the key).
//             After it is added to the account a note with no chat in it
//             ({ at, taken: id }) stays under the same key for up to 24
//             hours, so a second tab does not save the same chat twice
//
// It never leaves the browser: nothing here talks to a server. Privacy.jsx
// says the same in the Ask Cuna section and in section 10.

export const CARRY_KEY = 'cuna_chat_carry'
export const CARRY_MAX_MESSAGES = 60
export const CARRY_MAX_AGE_MS = 24 * 60 * 60 * 1000

// The pages where a visitor is on the way to an account.
const CARRY_PATHS = ['/login', '/register', '/auth/confirm']
export function isCarryPath(pathname) {
  const p = String(pathname || '').replace(/\/+$/, '') || '/'
  return CARRY_PATHS.some(base => p === base || p.startsWith(base + '/'))
}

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

// Writes the copy. `id` names this chat across tabs: the tab that first
// carries it makes one, and a tab that opened from the copy passes it back.
// Returns { id, at }, or null when there was nothing to keep or the browser
// would not store it.
export function writeCarry(storage, messages, { now = Date.now(), panel = false, id = '' } = {}) {
  const kept = carryable(messages)
  if (!storage || kept.length === 0) return null
  const entry = { id: id || newId(now), at: now, panel: panel === true, messages: kept }
  try {
    storage.setItem(CARRY_KEY, JSON.stringify(entry))
    return { id: entry.id, at: now }
  } catch { return null }   // private mode or full: the tab's own copy still works
}

// The copy, if there is one and it is under 24 hours old. An old or broken
// one is removed on the way.
export function readCarry(storage, now = Date.now()) {
  if (!storage) return null
  const v = raw(storage)
  if (!v) return null
  if (!fresh(v, now)) { clearCarry(storage); return null }
  if (!holdsChat(v)) return null   // the note that it was saved (claimCarry)
  return { id: v.id, at: v.at, panel: v.panel === true, messages: v.messages.slice(-CARRY_MAX_MESSAGES) }
}

export function clearCarry(storage) {
  try { storage?.removeItem(CARRY_KEY) } catch { /* nothing to clear */ }
}

// "New chat": the carried copy goes. A note that an earlier chat was saved
// holds no chat and is left to run out.
export function dropCarry(storage, now = Date.now()) {
  if (readCarry(storage, now)) clearCarry(storage)
}

// The panel opens again once, on the page the person comes back to. After
// that the copy no longer says so.
export function takeCarryPanel(storage, now = Date.now()) {
  const v = readCarry(storage, now)
  if (!v?.panel) return false
  try { storage.setItem(CARRY_KEY, JSON.stringify({ ...v, panel: false })) } catch { /* it opens once more at worst */ }
  return true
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
