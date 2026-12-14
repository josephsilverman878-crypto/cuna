import { supabase } from './supabase'
import { CHAT_ENABLED, AI_LABEL, reportUsage } from './ai'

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
export const CHAT_SMALL_PRINT = 'Cuna is an AI and can be wrong. It recommends homes from Cuna and the web.'
export const CHAT_FULL_PRINT = [CHAT_DISCLAIMER, CHAT_LABEL, `${WEB_LABEL} ${WEB_WARNING}`]
// Shown while Cuna has not written anything yet and no tool is running.
export const CHAT_WAITING = 'Cuna is thinking'
// When today's allowance is used up or Ask Cuna is paused for everyone.
export const CHAT_RESTING = 'Ask Cuna is resting until midnight, New York time.'
export const MAX_INPUT = 4000

const GENERIC = 'Cuna could not answer just now. Please try again in a moment.'

export const STARTERS = {
  home: [
    '2 bed under $4,000 near the L',
    'Which neighborhoods fit a $3,500 budget and a Midtown commute?',
    "I'm new to New York, where should I look?",
    'What do one-bedrooms rent for in Astoria?',
    'Homes for sale under $800,000 in Brooklyn',
    'Rentals that allow cats and have a dishwasher',
  ],
  neighborhoods: [
    "I'm new to New York, where should I look?",
    'Which neighborhoods fit a $3,500 budget and a Midtown commute?',
    'Compare Astoria and Park Slope for renting a one-bedroom',
    'Which neighborhoods have the G train?',
    'I want to buy a co-op for under $700,000. Where should I look?',
  ],
  poster: [
    'How many photos does a listing need?',
    'Which fees do I have to disclose on a rental?',
    'Check one of my listings',
    'Draft a description for a 2 bed, 1 bath rental in Astoria with a dishwasher',
  ],
  listing: [
    'What does it cost to move in?',
    'Are pets allowed?',
    'Which subway stations are nearby?',
    'I would like to tour this home',
  ],
}
// Starters that fill the box instead of sending, because the person has to add to them.
export const POSTER_NOTES_STARTER = 'Fill a listing from my notes:\n'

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
// Resolves when the stream ends. Never throws.
export async function streamChat({ messages, listingId, signal, onEvent }) {
  if (!CHAT_ENABLED) { onEvent({ t: 'error', message: GENERIC }); return }
  let res
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify({ messages, listing_id: listingId || undefined }),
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
const TAB_KEY = 'cuna_chat_tab'
export function loadTabChat() {
  try { const v = JSON.parse(sessionStorage.getItem(TAB_KEY) || 'null'); return Array.isArray(v?.messages) ? v : null } catch { return null }
}
export function saveTabChat(messages) {
  try {
    if (!messages.length) sessionStorage.removeItem(TAB_KEY)
    else sessionStorage.setItem(TAB_KEY, JSON.stringify({ messages: messages.slice(-60) }))
  } catch { /* private mode or full: the chat still works for this page */ }
}
export function clearTabChat() {
  try { sessionStorage.removeItem(TAB_KEY) } catch { /* nothing to clear */ }
}
