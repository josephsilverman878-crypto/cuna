import { supabase } from './supabase'
import { CHAT_ENABLED, AI_LABEL, reportUsage } from './ai'
import { writeCarry, readCarry, dropCarry, claimCarry } from './chatCarry.js'
import { cardsForSaving } from './webCards.js'

// Ask Cuna, browser side. The model is only ever called from the server
// (/api/chat); the browser holds no key.
//
// Flags (Vercel env, baked in at build time):
//   VITE_AI_ENABLED    the kill switch for every AI surface
//   VITE_CHAT_ENABLED  'true' shows Ask Cuna and hides the older AI boxes
//                      it replaces (feed search box, suggestions panel, "Ask
//                      about this listing", the guide page, Posting help)
// The server has its own pair (AI_ENABLED, AI_CHAT_ENABLED).
export { CHAT_ENABLED }

export const CHAT_LABEL = AI_LABEL
export const CHAT_DISCLAIMER = 'Cuna is an AI and can be wrong. Check details before you rely on them.'
export const WEB_LABEL = 'Found on the web, not verified by Cuna.'
export const WEB_WARNING = "Confirm a home is real and available, and never send money before you've seen it."
// The ONE line under the composer. The full wording (the three lines below)
// is one tap away, behind "More".
export const CHAT_SMALL_PRINT = 'Cuna is an AI and can be wrong. It recommends Cunas and homes from the web.'
export const CHAT_FULL_PRINT = [CHAT_DISCLAIMER, CHAT_LABEL, `${WEB_LABEL} ${WEB_WARNING}`]
// Shown while Cuna has not written anything yet and no tool is running.
export const CHAT_WAITING = 'Cuna is thinking'
// When today's allowance is used up or Ask Cuna is paused for everyone.
export const CHAT_RESTING = 'Ask Cuna is resting until midnight, New York time.'
export const MAX_INPUT = 4000

const GENERIC = 'Cuna could not answer just now. Please try again in a moment.'

export const STARTERS = {
  home: [
    '2 bed with a doorman in Tribeca',
    '3 bed in a full-service building on the Upper West Side',
    '1 bed with outdoor space in the West Village under $7,000',
    'What do two-bedrooms rent for in Tribeca?',
    'Which neighborhoods fit a $7,000 budget and a Midtown commute?',
    '2 bed condo for sale in Brooklyn Heights',
  ],
  neighborhoods: [
    "I'm new to New York, where should I look?",
    'Which neighborhoods fit a $7,000 budget and a Midtown commute?',
    'Compare the Upper West Side and the Upper East Side for renting a 2 bed',
    'Which neighborhoods have the 1, 2 and 3 trains?',
    'Which subway lines run through the West Village?',
  ],
  poster: [
    'How many photos does a Cuna need?',
    'Which fees do I have to disclose on a Cuna for rent?',
    'Check one of my Cunas',
    'Draft a description for a 2 bed, 1 bath rental in Astoria with a dishwasher',
  ],
  listing: [
    'What does it cost to move in?',
    'Are pets allowed?',
    'Which subway stations are nearby?',
    'I would like to tour this Cuna',
  ],
}
// Starters that fill the box instead of sending, because the person has to add to them.
export const POSTER_NOTES_STARTER = 'Fill a Cuna from my notes:\n'

async function authHeader() {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    return token ? { Authorization: 'Bearer ' + token } : {}
  } catch {
    return {}
  }
}

// Sends the conversation and reads the answer as it is written.
//   messages   [{ role, content, context }]  (the last one is the person's)
//   onEvent    called for each event from the server (api/_chat.js lists them)
//   useProfile false leaves the person's saved search out of this message
//              ("Start fresh"). It can only switch it OFF: the browser never
//              sends a preference, the server reads the saved search itself.
// Resolves when the stream ends. Never throws.
export async function streamChat({ messages, listingId, useProfile = true, signal, onEvent }) {
  if (!CHAT_ENABLED) { onEvent({ t: 'error', message: GENERIC }); return }
  let res
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ messages, listing_id: listingId || undefined, use_profile: useProfile === false ? false : undefined }),
      signal,
    })
  } catch (err) {
    if (err?.name !== 'AbortError') onEvent({ t: 'error', message: GENERIC })
    return
  }
  const type = res.headers.get('content-type') || ''
  if (!res.ok || !res.body || !type.includes('ndjson')) {
    const body = await res.json().catch(() => null)
    onEvent({ t: 'error', message: body?.message || GENERIC })
    return
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const handle = (line) => {
    if (!line.trim()) return
    let event
    try { event = JSON.parse(line) } catch { return }
    if (event.t === 'usage') reportUsage(event.usage)
    else if (event.t === 'limit') {
      reportUsage(event.limit === 'global' ? { percent: 0, level: 'ok', paused: true } : { percent: 100, level: 'full', paused: false })
      onEvent(event)
    } else onEvent(event)
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let nl
      while ((nl = buffer.indexOf('\n')) >= 0) {
        handle(buffer.slice(0, nl))
        buffer = buffer.slice(nl + 1)
      }
    }
    handle(buffer)
  } catch (err) {
    if (err?.name !== 'AbortError') onEvent({ t: 'error', message: GENERIC })
  }
}

// Does Ask Cuna use this person's saved search, and which one? The server
// decides and answers (POST /api/chat { action: 'saved_search' }): there is
// no browser switch for it, so the line at the top of a chat can only say
// what the server really does. Nothing is sent but the sign-in.
// -> { on, prefs }. Signed out, the chat off, any failure: { on: false }.
// Never throws.
export async function fetchSavedSearch() {
  const off = { on: false, prefs: null }
  if (!CHAT_ENABLED) return off
  try {
    const auth = await authHeader()
    if (!auth.Authorization) return off
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ action: 'saved_search' }),
    })
    const body = await res.json().catch(() => null)
    if (body?.ok === true && body.on === true) return { on: true, prefs: body.prefs || null }
    return off
  } catch {
    return off
  }
}

export function titleFrom(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  return (t.length > 60 ? t.slice(0, 57).trimEnd() + '…' : t) || 'New chat'
}

// "Today", "Yesterday", "Previous 7 days", "Earlier": the sidebar's groups.
export function dateGroup(iso, now = new Date()) {
  const d = new Date(iso)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (d.getTime() >= start) return 'Today'
  if (d.getTime() >= start - 86400000) return 'Yesterday'
  if (d.getTime() >= start - 7 * 86400000) return 'Previous 7 days'
  return 'Earlier'
}
export const DATE_GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Earlier']

// A search the chat offered, handed to the feed. Kept for the tab only, so
// it survives a sign-in on the way.
const SEARCH_KEY = 'cuna_chat_search'
export function stashSearch(search) {
  try { sessionStorage.setItem(SEARCH_KEY, JSON.stringify(search)) } catch { /* private mode */ }
}
export function takeSearch() {
  try {
    const raw = sessionStorage.getItem(SEARCH_KEY)
    sessionStorage.removeItem(SEARCH_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

// The signed-out conversation: this browser tab only, never the server.
//
// One exception, for signing up: when a visitor with a chat creates an
// account that needs its email confirmed, a copy stamped with that email
// address is also kept in this browser's localStorage for up to 24 hours
// (src/lib/chatCarry.js), because the link in a confirmation email opens a
// new tab where the tab's own copy is not there. Only that account, once
// signed in, gets it back.
const TAB_KEY = 'cuna_chat_tab'
const CARRIED_KEY = 'cuna_chat_carried'   // this tab's chat was carried, under this id
const local = () => { try { return window.localStorage } catch { return null } }

// The tab's own copy, and nothing else. A signed-out tab never reads the
// carried copy. `carriedId` is set when this tab's chat has a carried copy.
export function loadTabChat() {
  try {
    const v = JSON.parse(sessionStorage.getItem(TAB_KEY) || 'null')
    if (Array.isArray(v?.messages)) return { messages: v.messages, carriedId: sessionStorage.getItem(CARRIED_KEY) || null }
  } catch { /* no chat */ }
  return null
}
// A signed-out chat is kept in the browser the way a saved chat is kept in
// the account: a web card's broker line and bath count are shown live and
// never stored (cardsForSaving in src/lib/webCards.js).
const forKeeping = (messages) => messages.map(m => (Array.isArray(m?.cards) ? { ...m, cards: cardsForSaving(m.cards) } : m))
export function saveTabChat(messages) {
  try {
    if (!messages.length) sessionStorage.removeItem(TAB_KEY)
    else sessionStorage.setItem(TAB_KEY, JSON.stringify({ messages: forKeeping(messages.slice(-60)) }))
  } catch { /* private mode or full: the chat still works for this page */ }
}
export function clearTabChat() {
  try { sessionStorage.removeItem(TAB_KEY); sessionStorage.removeItem(CARRIED_KEY) } catch { /* nothing to clear */ }
}
// The sign-up form, once a confirmation email is on its way: keep the copy
// that survives a new tab, for that address only.
// Returns the chat's carry id, or null when nothing was kept.
export function carryTabChat(messages, { panel = false, id = '', email = '' } = {}) {
  const kept = writeCarry(local(), forKeeping(messages), { id, panel, email })
  if (!kept) return null
  try { sessionStorage.setItem(CARRIED_KEY, kept.id) } catch { /* private mode */ }
  return kept.id
}
// A signed-in tab with no chat of its own: the copy carried for this
// account's address, or null.
export function readCarriedChat(email) { return readCarry(local(), { email }) }
// "New chat" while signed out, and sign-out: the carried copy goes.
export function dropCarriedChat() { dropCarry(local()) }
// Before the chat is added to the account: false means another tab of this
// browser already saved it.
export function claimCarriedChat(id) { return claimCarry(local(), id) }
