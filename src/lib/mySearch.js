// The renter's "Saved" page is also their one place to keep track of the
// search: saved homes, homes viewed, conversations, and the tour requests
// and questions they sent. This file holds the reads and the pure rules
// for the two parts that come from elsewhere (conversations and requests).
//
// Pure on purpose: no React, no import.meta.env, and the Supabase client is
// passed in, so it runs in plain Node (tests/design-my-search.test.mjs).
//
// Requests: a renter may read their own rows of `inquiries` (the policy
// "Renters read own inquiries", captured in cuna-security/02 and kept since;
// 63-indexes.sql added inquiries (renter_id, created_at desc) for it). Only
// the columns this page shows are asked for: never the shared_* snapshot,
// never the poster's own status of the lead. A failed read (a policy that
// is gone, a dropped connection) hides the section; it never shows "none".

import { nyWallClockToIso, nyParts } from './nyTime.js'

export const REQUESTS_MAX = 50       // the newest this many are read
export const HUB_ROWS = 3            // rows shown before "Show all" / "Open Inbox"
export const REQUEST_COLUMNS = 'id, listing_id, kind, tour_type, preferred_times, message, created_at'
// What a request row shows of its home, and what tourTimeEvent() reads
// (src/lib/calendarFile.js: id, address, city). Nothing more.
export const HOME_COLUMNS = 'id, address, city, photos'

// RequestTour saves each picked time in the renter's own browser zone, with
// no zone in the words, and this page reads it as New York time. "Add to
// calendar" is offered only when this browser is on New York time, so a
// renter elsewhere never gets an event at the wrong hour.
export function inNewYorkZone(zone) {
  let z = zone
  if (z === undefined) {
    try { z = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { z = '' }
  }
  return z === 'America/New_York'
}

// -> { data, error }. `data` is newest first.
export async function myRequests(client, renterId, { limit = REQUESTS_MAX } = {}) {
  if (!client || !renterId) return { data: [], error: null }
  const { data, error } = await client
    .from('inquiries')
    .select(REQUEST_COLUMNS)
    .eq('renter_id', renterId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) return { data: [], error }
  return { data: Array.isArray(data) ? data : [], error: null }
}

// Conversations for the hub: unread first, then newest first. Rows are the
// shape of my_conversations() and myOutsideConversations() (both kinds).
export function hubConversations(rows, max = HUB_ROWS) {
  const t = (r) => Date.parse(r?.last_message_at || 0) || 0
  return [...(rows || [])]
    .filter(Boolean)
    .sort((a, b) => (Number(Boolean(b.unread)) - Number(Boolean(a.unread))) || (t(b) - t(a)))
    .slice(0, Math.max(0, max))
}

// ---------------------------------------------------------------- tour times
// RequestTour saves each time as the words the agent reads, for example
// "Sat, Dec 20, 2:00 PM" (toLocaleString en-US, weekday/month/day/hour/
// minute; newer browsers put a narrow space before PM). There is no year and
// no zone in it. The agent reads it as a New York time, so it is read here
// the same way. The year is the one, from the year the request was sent and
// the next, whose weekday matches; with no weekday, the first that is not
// before the request was sent. Anything else -> null (the words are still
// shown, without "Add to calendar").
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const PAD = n => String(n).padStart(2, '0')

export function parseRequestTime(text, sentAt) {
  const s = String(text ?? '').replace(/[  ]/g, ' ').trim()
  const m = /^(?:([A-Za-z]{3})[a-z]*,?\s+)?([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(?:(\d{4}),?\s+)?(?:at\s+)?(\d{1,2}):(\d{2})\s*([AaPp])\.?[Mm]\.?$/.exec(s)
  if (!m) return null
  const [, wd, mon, dayStr, yearStr, hourStr, minStr, ampm] = m
  const month = MONTHS.indexOf(mon.toLowerCase())
  const day = Number(dayStr)
  let hour = Number(hourStr)
  const minute = Number(minStr)
  if (month < 0 || day < 1 || day > 31 || hour < 1 || hour > 12 || minute > 59) return null
  if (/p/i.test(ampm) && hour !== 12) hour += 12
  if (/a/i.test(ampm) && hour === 12) hour = 0
  const weekday = wd ? DAYS.indexOf(wd.toLowerCase()) : -1
  if (wd && weekday < 0) return null

  const sent = new Date(sentAt)
  const sentOk = !Number.isNaN(sent.getTime())
  const baseYear = sentOk ? nyParts(sent).year : new Date().getFullYear()
  const at = (year) => {
    const iso = nyWallClockToIso(`${year}-${PAD(month + 1)}-${PAD(day)}`, `${PAD(hour)}:${PAD(minute)}`)
    if (!iso) return null
    const d = new Date(iso)
    // Feb 30 and the like roll into the next month: not a real date.
    const p = nyParts(d)
    return p.month === month + 1 && p.day === day ? d : null
  }
  const years = yearStr ? [Number(yearStr)] : [baseYear, baseYear + 1]
  if (weekday >= 0) {
    for (const y of years) {
      const d = at(y)
      if (d && new Date(Date.UTC(y, month, day)).getUTCDay() === weekday) return d
    }
    return null
  }
  const dayMs = 86400000
  for (const y of years) {
    const d = at(y)
    if (d && (!sentOk || d.getTime() >= sent.getTime() - dayMs)) return d
  }
  return null
}

// The times of one request, in the order asked: { text, at, upcoming }.
// `at` is a Date or null; `upcoming` is true for a time still to come.
export function requestTimes(row, now = new Date()) {
  const raw = Array.isArray(row?.preferred_times) ? row.preferred_times : []
  return raw
    .filter(t => typeof t === 'string' && t.trim())
    .map(text => {
      const at = parseRequestTime(text, row?.created_at)
      return { text: text.replace(/[  ]/g, ' ').trim(), at, upcoming: Boolean(at && at.getTime() > now.getTime()) }
    })
}

// What a request is, in a few words: "Tour request, in person",
// "Tour request, video chat", "Question".
export function requestKindLabel(row) {
  if (row?.kind === 'question') return 'Question'
  if (row?.tour_type === 'video') return 'Tour request, video chat'
  if (row?.tour_type === 'in_person') return 'Tour request, in person'
  return 'Tour request'
}

// "Sent Dec 12" (with the year when it is not this year).
export function sentLabel(iso, now = new Date()) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const opts = { month: 'short', day: 'numeric', timeZone: 'America/New_York' }
  if (nyParts(d).year !== nyParts(now).year) opts.year = 'numeric'
  return 'Sent ' + d.toLocaleDateString('en-US', opts)
}

// Requests with something still to come go first (soonest first); the rest
// keep newest first.
export function sortRequests(rows, now = new Date()) {
  const next = (r) => {
    const up = requestTimes(r, now).filter(t => t.upcoming).map(t => t.at.getTime())
    return up.length ? Math.min(...up) : null
  }
  const sent = (r) => Date.parse(r?.created_at || 0) || 0
  return [...(rows || [])].filter(Boolean).map(r => ({ r, n: next(r) })).sort((a, b) => {
    if (a.n !== null && b.n !== null) return a.n - b.n
    if (a.n !== null) return -1
    if (b.n !== null) return 1
    return sent(b.r) - sent(a.r)
  }).map(x => x.r)
}
