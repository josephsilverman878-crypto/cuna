// "Add to calendar" for an open house or a tour time the renter asked for.
// Pure: no network, no React, no browser globals, so it runs in plain Node
// (tests/listings-renter-tools.test.mjs).
//
// Two ways out, both made in the browser from what is already on the page:
//   buildIcs(events)        the text of a .ics file (Apple Calendar, Outlook,
//                           most phones). The page saves it as a Blob.
//   googleCalendarUrl(ev)   a link that opens Google Calendar's own "new
//                           event" screen, filled in. Nothing is saved until
//                           the person presses Save there.
// Nothing is fetched and nothing is stored by Cuna.
//
// Times are written in UTC (the trailing Z), so the event lands at the right
// moment whatever zone the calendar is in. An open house is stored as a UTC
// instant already (listing_open_houses.starts_at).
//
// Only facts about the home go in: its address, its Cuna link and the time.
// Never the renter's name, message or anything they shared.

const CRLF = '\r\n'
const PAD = n => String(n).padStart(2, '0')
export const SITE_ORIGIN = 'https://hellocuna.com'
export const TOUR_MINUTES = 30

function toDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (value === null || value === undefined || value === '') return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

// 20261219T170000Z
export function icsDate(value) {
  const d = toDate(value)
  if (!d) return ''
  return `${d.getUTCFullYear()}${PAD(d.getUTCMonth() + 1)}${PAD(d.getUTCDate())}T${PAD(d.getUTCHours())}${PAD(d.getUTCMinutes())}${PAD(d.getUTCSeconds())}Z`
}

// RFC 5545 text: backslash, semicolon, comma and line breaks are escaped.
export function icsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

// Lines longer than 75 bytes are folded: CRLF and one space, never inside a
// character that takes more than one byte.
export function foldLine(line) {
  const enc = new TextEncoder()
  const out = []
  let current = ''
  let bytes = 0
  for (const ch of line) {
    const size = enc.encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // a folded line starts with a space
    if (bytes + size > limit) {
      out.push(current)
      current = ''
      bytes = 0
    }
    current += ch
    bytes += size
  }
  out.push(current)
  return out.join(CRLF + ' ')
}

function cleanUid(value) {
  return String(value || '').replace(/[^A-Za-z0-9._@-]/g, '-')
}

// One VEVENT. Returns '' when the event has no usable start and end.
function vevent(ev, stamp) {
  const start = icsDate(ev.start)
  const end = icsDate(ev.end)
  if (!start || !end || toDate(ev.end) <= toDate(ev.start)) return ''
  const lines = [
    'BEGIN:VEVENT',
    `UID:${cleanUid(ev.uid)}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${icsText(ev.title)}`,
  ]
  if (ev.location) lines.push(`LOCATION:${icsText(ev.location)}`)
  if (ev.description) lines.push(`DESCRIPTION:${icsText(ev.description)}`)
  if (ev.url) lines.push(`URL:${String(ev.url).replace(/[\r\n]/g, '')}`)
  if (ev.tentative) lines.push('STATUS:TENTATIVE')
  lines.push('END:VEVENT')
  return lines.map(foldLine).join(CRLF)
}

// The whole file. `now` only fixes DTSTAMP for tests.
export function buildIcs(events, { now = new Date() } = {}) {
  const stamp = icsDate(now)
  const body = (events || []).map(ev => vevent(ev, stamp)).filter(Boolean)
  if (body.length === 0) return ''
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cuna//hellocuna.com//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...body,
    'END:VCALENDAR',
  ].join(CRLF) + CRLF
}

// Google Calendar's "new event" screen, filled in. '' when the times are bad.
export function googleCalendarUrl(ev) {
  const start = icsDate(ev?.start)
  const end = icsDate(ev?.end)
  if (!start || !end) return ''
  const params = new URLSearchParams({ action: 'TEMPLATE', text: String(ev.title || ''), dates: `${start}/${end}` })
  const details = [ev.description, ev.url].filter(Boolean).join('\n\n')
  if (details) params.set('details', details)
  if (ev.location) params.set('location', String(ev.location))
  return 'https://calendar.google.com/calendar/render?' + params.toString()
}

// "342 9th Street #3, Brooklyn, NY" (the unit, when there is one, is part
// of the address the poster typed)
export function placeOf(listing) {
  if (!listing) return ''
  const parts = [listing.address, listing.city, listing.state]
    .map(p => String(p || '').trim()).filter(Boolean)
  return [...new Set(parts)].join(', ')
}

export function listingUrl(listing, origin = SITE_ORIGIN) {
  return listing?.id ? `${String(origin || SITE_ORIGIN).replace(/\/$/, '')}/listing/${listing.id}` : ''
}

// An open-house slot (listing_open_houses row) as an event.
export function openHouseEvent(listing, slot, origin = SITE_ORIGIN) {
  if (!listing || !slot) return null
  return {
    uid: `open-house-${slot.id || icsDate(slot.starts_at)}-${listing.id}@hellocuna.com`,
    start: slot.starts_at,
    end: slot.ends_at,
    title: `Open house: ${listing.address || 'home on Cuna'}`,
    location: placeOf(listing),
    description: 'Open house listed on Cuna. No appointment needed.',
    url: listingUrl(listing, origin),
  }
}

// A time the renter asked for in a tour request. It is NOT booked: the
// title and the note say so, and the event is marked tentative.
// `when` is what the form held (a datetime-local string, read in the
// browser's own zone) or a Date.
export function tourTimeEvent(listing, when, origin = SITE_ORIGIN, minutes = TOUR_MINUTES) {
  const start = toDate(when)
  if (!listing || !start) return null
  return {
    uid: `tour-${listing.id}-${icsDate(start)}@hellocuna.com`,
    start,
    end: new Date(start.getTime() + minutes * 60000),
    title: `Tour request (not confirmed): ${listing.address || 'home on Cuna'}`,
    location: placeOf(listing),
    description: 'You asked for this time on Cuna. Nothing is booked until you and the agent agree on a time.',
    url: listingUrl(listing, origin),
    tentative: true,
  }
}

// A safe file name: "cuna-open-house-123-main-st.ics"
export function icsFileName(prefix, listing) {
  const slug = String(listing?.address || 'home').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'home'
  return `cuna-${prefix}-${slug}.ics`
}
