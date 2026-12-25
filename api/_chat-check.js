// Ask Cuna: the pure checks. No network, no model, no database, so every
// rule here is tested directly (tests/ai-chat.test.mjs).
//
//   trimHistory     keeps a long conversation affordable
//   SentenceGate    releases streamed text one sentence at a time, after the
//                   fair-housing scan and the dollar-figure check
//   webCards        a web link card is kept only if its URL came back in
//                   this message's search results, the page is one home
//                   (api/_chat-pages.js), and its details stand in that
//                   page's own title or cited passages. The price and any
//                   fee are read from the cited passages by listedPrice()
//                   and listedFees(), never taken from the model; with no
//                   clear price the card says "See the price on [site]"
//   homeCandidates  the single-home pages of this message's search results
//                   that are not on a card yet, handed back to the model
//                   once so it can make cards for the ones that fit. The
//                   server never makes a card from this list by itself
import { scanAssistantOutput } from '../src/lib/fairHousing.js'
// (api/_outside.js imports this file too. Neither uses the other while
// loading, only inside functions, so the circle is harmless.)
import { outsideOn, isPortalHost, hostOf } from './_outside.js'
import { pageKind, buildingPage, titleAddress, saysGone } from './_chat-pages.js'
import { WEB_AVAILABILITY, DATE_NOT_SHOWN, PRICE_ON_SITE } from '../src/lib/chatNotes.js'

export { WEB_AVAILABILITY, DATE_NOT_SHOWN, PRICE_ON_SITE }

// ------------------------------------------------------------- history
export const MAX_MESSAGE_CHARS = 4000
const HISTORY_CHAR_BUDGET = 24_000   // about 6,000 tokens of earlier turns
const DROP_STEP = 6                  // older turns leave in blocks, so the
                                     // prompt cache keeps matching between cuts

function clean(v, max) {
  return String(v ?? '').replace(/\u0000/g, '').slice(0, max)
}

// Text the person typed can never pose as a note from Cuna's server.
export function stripServerTags(text) {
  return String(text || '').replace(/<\/?\s*cuna_context[^>]*>/gi, '')
}

// What the browser sent -> a bounded, well-formed list that ends with the
// person's new message. Returns null when there is nothing to answer.
//   [{ role: 'user' | 'assistant', content, context? }]
export function normalizeMessages(raw) {
  const out = []
  for (const m of Array.isArray(raw) ? raw.slice(-80) : []) {
    const role = m?.role === 'assistant' ? 'assistant' : m?.role === 'user' ? 'user' : null
    if (!role) continue
    const content = role === 'user' ? stripServerTags(clean(m.content, MAX_MESSAGE_CHARS)).trim() : clean(m.content, 6000).trim()
    const context = role === 'assistant' ? clean(m.context, 2500).trim() : ''
    if (!content && !context) continue
    const prev = out[out.length - 1]
    if (prev && prev.role === role) {            // two in a row: join them
      prev.content = (prev.content + '\n\n' + content).trim()
      if (context) prev.context = (prev.context ? prev.context + '\n' : '') + context
    } else out.push({ role, content, context })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  if (!out.length || out[out.length - 1].role !== 'user' || !out[out.length - 1].content) return null
  return out
}

// Drops the oldest turns, DROP_STEP messages at a time, until the earlier
// turns fit the budget. The first message always stays (it usually holds
// what the person is looking for), cut short if it is long.
export function trimHistory(messages) {
  const size = (list) => list.reduce((n, m) => n + m.content.length + (m.context || '').length, 0)
  if (messages.length <= 3 || size(messages) <= HISTORY_CHAR_BUDGET) return { messages, trimmed: false }
  const first = { ...messages[0], content: messages[0].content.slice(0, 1200) }
  let rest = messages.slice(1)
  while (rest.length > 4 && size([first, ...rest]) > HISTORY_CHAR_BUDGET) {
    rest = rest.slice(Math.min(DROP_STEP, rest.length - 4))
  }
  while (rest.length && rest[0].role !== 'assistant') rest = rest.slice(1)   // keep user/assistant alternating
  if (!rest.length) return { messages: [messages[messages.length - 1]], trimmed: true }
  return { messages: [first, { role: 'assistant', content: '(Earlier messages in this chat are not shown here.)', context: '' }, { role: 'user', content: '(continuing)', context: '' }, ...rest], trimmed: true }
}

// The conversation as the model reads it. What Cuna showed with an earlier
// answer (cards, search results) rides at the top of the NEXT user turn in
// a <cuna_context> block, so the model can follow "the second one" without
// the note looking like something the assistant itself wrote.
export function toModelMessages(messages) {
  const out = []
  let carry = ''
  for (const m of messages) {
    if (m.role === 'assistant') {
      out.push({ role: 'assistant', content: m.content || '(Shown as cards.)' })
      carry = m.context || ''
    } else {
      out.push({ role: 'user', content: carry ? `<cuna_context>\n${carry}\n</cuna_context>\n\n${m.content}` : m.content })
      carry = ''
    }
  }
  return out
}

// ------------------------------------------------------------- dollars
// Every dollar figure in a text, as plain numbers. "$4k" is 4000, "$1.2M"
// is 1200000, "$3,500" is 3500.
export function dollarAmounts(text) {
  const out = []
  for (const m of String(text || '').matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|million|thousand)?\b/gi)) {
    let n = Number(m[1].replace(/,/g, ''))
    const unit = (m[2] || '').toLowerCase()
    if (unit === 'k' || unit === 'thousand') n *= 1000
    if (unit === 'm' || unit === 'million') n *= 1_000_000
    if (Number.isFinite(n)) out.push({ raw: m[0].trim(), value: Math.round(n) })
  }
  return out
}

// Every number a body of facts holds, plain and with k / m expanded.
export function knownNumbers(text, into = new Set()) {
  for (const m of String(text || '').matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(k|m|million|thousand)?\b/gi)) {
    let n = Number(m[1].replace(/,/g, ''))
    if (!Number.isFinite(n)) continue
    into.add(Math.round(n))
    const unit = (m[2] || '').toLowerCase()
    if (unit === 'k' || unit === 'thousand') into.add(Math.round(n * 1000))
    if (unit === 'm' || unit === 'million') into.add(Math.round(n * 1_000_000))
  }
  return into
}

// A dollar figure of $100 or more that none of the facts hold, or null.
// Small amounts are left alone: they are fees and arithmetic, not the
// prices and statistics this check is for.
export function ungroundedDollar(text, known) {
  for (const d of dollarAmounts(text)) {
    if (d.value >= 100 && !known.has(d.value)) return d.raw
  }
  return null
}

// ------------------------------------------------------------- the gate
export class GateStop extends Error {
  constructor(kind, detail) { super(kind); this.kind = kind; this.detail = detail }
}

const OVERLAP = 160   // a phrase split across two sentences is still seen
const SOFT_LIMIT = 280

// Streams text out one sentence at a time. Before a sentence is released:
//   - the fair-housing scan runs on it together with the tail of what was
//     already released; a hit throws GateStop('fair_housing')
//   - every dollar figure in it must be one the facts hold; a miss throws
//     GateStop('grounding'), or (strip: true) the sentence is left out
// `known` is a live Set the caller keeps adding facts to. With hold: true
// (after a web search, where each cited piece arrives as its own block)
// nothing is released until endBlock(), so the piece's citation is known.
//
// Two more rules, both about the web:
//   - `cited` is a second live Set: figures that rest only on a cited web
//     passage. Such a figure is fine in a general answer, but a sentence
//     that uses one to describe a home (bedrooms, apartment, listing, for
//     rent ...) is left out: a home found on the web is shown as a link
//     card or not at all, and a card's own price is in `known`.
//   - a sentence that contains a web address is left out. Cited pages are
//     linked under the answer by the app, never typed out by the model.
const HOME_WORDS = /\b(?:bed(?:room)?s?|\d\s?br|studio|apartment|apt|unit|listing|listed|for rent|for sale|rent-stabilized|condo|co-?op|townhouse|sublet)\b/i
const WEB_ADDRESS = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i
// With messaging to outside agents on (outsideOn() in api/_outside.js: the
// flag AND everything the feature needs), a sentence
// that holds an email address is left out too: an agent's address reaches the
// person only through the checked lookup behind "Message agent", never from
// the model's own words. Cuna's own addresses (hello@hellocuna.com) stay.
const EMAIL_ADDRESS = /[a-z0-9._%+-]+@(?!(?:[a-z0-9-]+\.)*hellocuna\.com\b)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/i

export class SentenceGate {
  constructor({ emit, known, cited = new Set(), strip = false, noEmails = outsideOn(process.env) }) {
    this.emit = emit; this.known = known; this.cited = cited; this.strip = strip; this.noEmails = noEmails
    this.released = ''; this.pending = ''; this.hold = false; this.dropped = 0
  }
  push(delta) {
    this.pending += delta
    if (this.hold) return
    let cut = -1
    for (const m of this.pending.matchAll(/[.!?:](?=\s)|\n/g)) cut = m.index + 1
    if (cut <= 0 && this.pending.length > SOFT_LIMIT) cut = this.pending.lastIndexOf(' ') + 1
    if (cut > 0) this.#release(cut)
  }
  endBlock() {
    if (this.pending) this.#release(this.pending.length)
  }
  #release(cut) {
    const text = this.pending.slice(0, cut)
    this.pending = this.pending.slice(cut)
    // One sentence at a time, so a sentence that is left out takes nothing
    // else with it.
    // Split after sentence punctuation that is followed by a space, and after
    // a line break. Every character lands in exactly one piece (a decimal
    // point, as in "0.3 miles", is not a break).
    for (const chunk of text.split(/(?<=[.!?:]\s)|(?<=\n)/)) {
      if (!chunk) continue
      const fh = scanAssistantOutput(this.released.slice(-OVERLAP) + chunk)
      if (!fh.ok) throw new GateStop('fair_housing', fh.hits.map(h => h.phrase).slice(0, 6))
      if (WEB_ADDRESS.test(chunk)) { this.dropped++; continue }
      if (this.noEmails && EMAIL_ADDRESS.test(chunk)) { this.dropped++; continue }
      const amounts = dollarAmounts(chunk).filter(d => d.value >= 100)
      const bad = amounts.find(d => !this.known.has(d.value) && !this.cited.has(d.value))
      if (bad) {
        if (!this.strip) throw new GateStop('grounding', bad.raw)
        this.dropped++
        continue
      }
      if (HOME_WORDS.test(chunk) && amounts.some(d => !this.known.has(d.value))) { this.dropped++; continue }
      this.released += chunk
      this.emit(chunk)
    }
  }
}

// ------------------------------------------------------------- web cards
// The card's labels (WEB_LABEL, WEB_WARNING) are browser copy, in
// src/lib/chat.js.

const SITE_NAMES = {
  'streeteasy.com': 'StreetEasy', 'zillow.com': 'Zillow', 'apartments.com': 'Apartments.com', 'renthop.com': 'RentHop',
  'trulia.com': 'Trulia', 'realtor.com': 'Realtor.com', 'craigslist.org': 'Craigslist', 'compass.com': 'Compass',
  'corcoran.com': 'Corcoran', 'elliman.com': 'Douglas Elliman', 'zumper.com': 'Zumper', 'hotpads.com': 'HotPads',
  'redfin.com': 'Redfin', 'nakedapartments.com': 'Naked Apartments', 'brownstoner.com': 'Brownstoner', 'rent.com': 'Rent.com',
  'cityrealty.com': 'CityRealty', 'nestseekers.com': 'Nest Seekers', 'bhsusa.com': 'Brown Harris Stevens', 'rentcafe.com': 'RentCafe',
  'sothebysrealty.com': "Sotheby's", 'serhant.com': 'Serhant', 'bondnewyork.com': 'Bond New York', 'apartmentfinder.com': 'Apartment Finder',
  'apartmentlist.com': 'Apartment List', 'padmapper.com': 'PadMapper', 'nytimes.com': 'The New York Times', 'homes.com': 'Homes.com',
}

export function urlKey(raw) {
  try {
    const u = new URL(String(raw || '').trim())
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    return u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search
  } catch { return null }
}

export function siteName(raw) {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '')
    const base = Object.keys(SITE_NAMES).find(d => host === d || host.endsWith('.' + d))
    return base ? SITE_NAMES[base] : host
  } catch { return '' }
}

function basic(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

// ------------------------------------------------------------- what a page says
// What the server can read of a web search result: its address, its title,
// the date the search gives for the page, and the passages the answer cites
// from it. The page's own content arrives encrypted and is never read, and no
// page is ever fetched. `results` is a Map(urlKey -> page) that lives for one
// message.
//   page: { url, title, age, passages: [text] }
const pageOf = (v) => (typeof v === 'string' ? { url: v, title: '', age: '', passages: [] } : v || null)

export function rememberResult(results, r) {
  const key = urlKey(r?.url)
  if (!key) return
  const old = pageOf(results.get(key))
  results.set(key, {
    url: old?.url || String(r.url).slice(0, 600),
    title: old?.title || basic(r.title, 200),
    age: old?.age || basic(r.page_age, 40),
    passages: old?.passages || [],
  })
}
// A cited passage belongs to the page it was cited from, and only to a page
// this message's searches returned.
export function rememberCitation(results, c) {
  const key = urlKey(c?.url)
  const page = key ? pageOf(results.get(key)) : null
  const text = basic(c?.cited_text, 600)
  if (!page || !text) return
  if (typeof results.get(key) === 'string') results.set(key, page)
  if (!page.passages.includes(text) && page.passages.length < 12) page.passages.push(text)
}
export function pageEvidence(page) {
  const p = pageOf(page)
  return p ? [p.title, ...(p.passages || [])].filter(Boolean).join(' \n ') : ''
}

const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
// The bedroom counts a text states: "3 bed", "3BR", "three-bedroom", "studio" (0).
export function bedCounts(text) {
  const out = new Set()
  const t = String(text || '').toLowerCase()
  for (const m of t.matchAll(/(\d{1,2})\s*-?\s*(?:bed(?:room)?s?|br|bd|bdrm)s?\b/g)) out.add(Number(m[1]))
  for (const m of t.matchAll(/\b(one|two|three|four|five|six)[- ]?(?:bed(?:room)?s?|br)\b/g)) out.add(WORD_NUMBERS[m[1]])
  if (/\bstudio\b/.test(t)) out.add(0)
  return out
}
const bathCount = (text) => { const m = /(\d(?:\.\d)?)\s*-?\s*(?:ba(?:th)?(?:room)?s?)\b/i.exec(String(text || '')); return m ? m[1] : null }
const tokensOf = (text) => String(text || '').toLowerCase().match(/[a-z]+|\d+/g) || []

const STREET_TYPES = ['street', 'ave', 'avenue', 'av', 'blvd', 'boulevard', 'road', 'pl', 'place', 'dr', 'drive', 'ct', 'court', 'ln', 'lane', 'ter', 'terrace', 'pkwy', 'parkway', 'sq', 'square', 'way', 'row', 'plaza']
const DIRECTIONS = new Set(['n', 's', 'e', 'w', 'north', 'south', 'east', 'west', 'apt', 'unit', 'the'])
// A street address stands in a text when the text holds its house number
// with the first word of its street name right after it (a direction word
// may sit between): "350 W 42nd St" needs "350" and then "42". The two
// numbers turning up apart ("$4,350 ... 42 photos") is not the address, and
// a number that is part of a dollar amount is never a house number.
export function addressStands(address, text) {
  const parts = tokensOf(address)
  const at = parts.findIndex(p => /^\d+$/.test(p))
  const number = parts[at]
  const street = at < 0 ? null : parts.slice(at + 1).find(p => !DIRECTIONS.has(p) && !/^(?:st|nd|rd|th)$/.test(p))
  if (!number || !street) return false
  const seq = tokensOf(String(text || '').replace(/\$\s?\d[\d,]*(?:\.\d+)?\s?(?:k|m)?\b/gi, ' usd ').replace(/(\d),(?=\d{3}\b)/g, '$1'))
  for (let i = 0; i < seq.length; i++) {
    if (seq[i] !== number) continue
    let j = i + 1
    while (j < seq.length && j <= i + 2 && DIRECTIONS.has(seq[j]) && seq[j] !== street) j++
    if (seq[j] === street) return true
  }
  return false
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DATE_LEAD = new Set(['listed', 'updated', 'posted', 'added', 'published', 'available', 'availability', 'on', 'as', 'of', 'since', 'the', 'date', 'last', 'from', 'starting', 'move', 'in'])
const DATE_WORDS = new Set(['now', 'immediately', 'today', 'yesterday', 'ago', 'day', 'days', 'week', 'weeks', 'month', 'months', 'hour', 'hours'])
const DATE_LABELS = {
  listed: new Set(['listed', 'updated', 'posted', 'added', 'published']),
  available: new Set(['available', 'availability', 'vacant', 'move']),
}
// One passage as the words a date is matched on: numbers plain, a month by
// its first three letters, and "3rd", "of", "the", "on" taken out.
const dateTokens = (text) => tokensOf(text)
  .filter(t => !/^(?:st|nd|rd|th|of|the|on|as|in|date)$/.test(t))
  .map(t => (/^\d+$/.test(t) ? String(Number(t)) : (t.length >= 3 && MONTHS.find(m => t.startsWith(m)) && !DATE_WORDS.has(t)) ? 'm:' + MONTHS.find(m => t.startsWith(m)) : t))
// A date as the source states it ("Listed December 3, 2026", "2 days ago",
// "now"). Kept only when the page says it: the date's own words stand
// TOGETHER, in order, in the title or in one cited passage, right after the
// page's own word for what the date is (listed, updated, posted for a
// listing date; available, move in for an availability date). Words picked
// from different parts of a page do not make a date.
//   which: 'listed' | 'available'    passages: [text]
function statedDate(raw, passages, which) {
  const s = basic(raw, 40)
  if (!s || !scanAssistantOutput(s).ok) return ''
  let lead = tokensOf(s)
  const labels = DATE_LABELS[which]
  // The label the model used, if any: "Updated 2 days ago" needs "updated".
  const used = lead.find(t => labels.has(t))
  while (lead.length && DATE_LEAD.has(lead[0])) lead = lead.slice(1)
  const parts = dateTokens(lead.join(' '))
  if (!parts.length || parts.length > 6) return ''
  if (!parts.every(t => /^\d+$/.test(t) || t.startsWith('m:') || DATE_WORDS.has(t))) return ''
  const wanted = which === 'listed' && used ? new Set([used]) : labels
  for (const passage of passages) {
    const seq = dateTokens(passage)
    for (let i = 0; i + parts.length <= seq.length; i++) {
      if (!parts.every((t, k) => seq[i + k] === t)) continue
      // the page's own label, within three words before the date
      if (seq.slice(Math.max(0, i - 3), i).some(t => wanted.has(t))) return s
    }
  }
  return ''
}
// ------------------------------------------------------------- how old a page is
// The day a stated date names, read from the date's own words only: the
// strings the search result and the card already carry ("Listed December 3,
// 2026", "Posted 12 days ago", "2026-12-03", page_age). Nothing is fetched.
// A date with no year is the latest such day that is not after today, which
// can only make a home look NEWER than it is, never older. A day after
// tomorrow, or words that are not a date, give null.
//   -> a UTC midnight in ms, or null
const DAY_MS = 86400000
const AGO_UNITS = { hour: 0, day: 1, week: 7, month: 30, year: 365 }
const AGO_NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const utcDay = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) }
function realDay(y, m, d) {
  if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null
  const t = Date.UTC(y, m - 1, d)
  return new Date(t).getUTCDate() === d ? t : null
}
export function statedDay(text, now) {
  const s = String(text || '').toLowerCase()
  if (!s.trim() || !Number.isFinite(now)) return null
  const today = utcDay(now)
  const check = (t) => (t !== null && t <= today + DAY_MS ? t : null)
  if (/\b(?:today|just now)\b/.test(s)) return today
  if (/\byesterday\b/.test(s)) return today - DAY_MS
  let m = /\b(\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten)\s+(hour|day|week|month|year)s?\s+ago\b/.exec(s)
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : AGO_NUMBERS[m[1]]
    return utcDay(now - n * AGO_UNITS[m[2]] * DAY_MS)
  }
  m = /\b(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(s)
  if (m) return check(realDay(+m[1], +m[2], +m[3]))
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/.exec(s)
  if (m) return check(realDay(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]))
  const month = (word) => MONTHS.indexOf(word.slice(0, 3)) + 1
  m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4})\b)?/.exec(s)
  let y, mo, d
  if (m) { mo = month(m[1]); d = +m[2]; y = m[3] ? +m[3] : null } else {
    m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4})\b)?/.exec(s)
    if (!m) return null
    mo = month(m[2]); d = +m[1]; y = m[3] ? +m[3] : null
  }
  if (y) return check(realDay(y, mo, d))
  // No year: this year's, or last year's when this year's is still ahead.
  const year = new Date(today).getUTCFullYear()
  const here = realDay(year, mo, d)
  if (here !== null && here <= today + DAY_MS) return here
  return realDay(year - 1, mo, d)
}
// Whole days from the stated date to now, or null when there is no date.
export function daysOld(text, now) {
  const t = statedDay(text, now)
  return t === null ? null : Math.max(0, Math.floor((utcDay(now) - t) / DAY_MS))
}
// After how many days a home on another site is probably gone: a rental
// moves fast, a sale less so. Past this, a card whose OWN listing date says
// so is not shown, and a card whose page date says so is shown last.
export const STALE_DAYS = { rent: 45, sale: 120 }
// With no listing date, a page dated more than this long ago is dropped.
export const PAGE_TOO_OLD_DAYS = 365
// The words that make a stated date the day the home was listed. "Updated"
// is not: an old listing can be updated today, and a page updated long ago
// may still be live. Only these may take a card away.
const LISTING_LABELS = new Set(['listed', 'posted', 'added'])
const isoDay = (t) => new Date(t).toISOString().slice(0, 10)

export function evidenceTokens(text) {
  const set = new Set()
  for (const t of tokensOf(text)) {
    set.add(/^\d+$/.test(t) ? String(Number(t)) : t)
    const m = MONTHS.find(x => t.startsWith(x))
    if (m) set.add('m:' + m)
  }
  return set
}

// Words that make a label read as a price. A card's size, area and address
// never carry one: the price has its own place, and is checked there.
const PRICE_WORDS = /\$|\d\s?\/\s?mo\b|\b(?:per month|a month|monthly|usd|dollars?)\b/i

// ------------------------------------------------------------- price and fees as listed
// The price and the fees a web link card shows are read here, from the
// passages cited from that card's own page, and from nothing else: never the
// model's words, never a figure worked out from others. The reading is
// strict on purpose. A price is shown only when a passage gives ONE dollar
// figure as the price ("$4,200/mo", "$4,200 per month", "Rent: $4,200",
// "Asking $1,250,000"). Nothing is shown when:
//   - a figure is a range ("$3,500 - $4,200", "from $3,500", "$3,500+")
//   - the passages give two different prices (one building's page that
//     names several homes, "1 bed $3,500/mo, 2 bed $4,800/mo")
//   - another dollar figure that may be a price stands next to it with no
//     word saying what it is ("Unit 3A $4,200/mo, unit 5C $4,800")
// A figure that a fee, a deposit, a charge or a concession word sits next to
// is not a price. Fees are their own list (listedFees below).
// The figure is shown as the passage writes it, with "/mo" after a rent.
//   passages: [text]    kind: 'rent' | 'sale'
//   -> { text: '$4,200/mo', value: 4200 } or null
const FIGURE = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|mm|million|thousand)?\b/gi
const MONTHLY_AFTER = /^\s*(?:\/\s?(?:mo|mth|month)\b|(?:per|a|each)\s+month\b|monthly\b|mo\b)/i
const PRICE_BEFORE = /\b(rent|rents|rental price|price|priced at|asking|asking price|list price|listed at|listed for|offered at|sale price|for sale at)\b\s*(?:is|of|at|for)?\s*[:=-]?\s*$/i
const OTHER_BEFORE = /\b(fees?|deposit|commission|charges?|maintenance|taxes|tax|hoa|common|utilities|parking|storage|insurance|concession|credit|discount|savings|save|off|net|net effective|effective|estimated|payment|mortgage|down|income|salary|earn|earns|sold|closed|last sold|previously|was|reduced|drop|dropped|cut)\b\s*(?:rent|price|payment)?\s*(?:is|of|at|for)?\s*[:=-]?\s*$/i
const OTHER_AFTER = /^\s*(?:\/\s?(?:mo|month)\s*|(?:per|a)\s+month\s*|monthly\s*)?(?:broker|application|app|amenity|admin|move|security|pet|fees?|deposit|commission|charges?|maintenance|taxes|tax|hoa|common|utilities|credit|off|concession|net|gross|in (?:fees|savings|credits?))\b/i
const RANGE_BEFORE = /(?:\b(?:from|starting at|starts at|start at|as low as|up to|between|under|over|below|above|less than|more than|min|max|range|ranging)\s*[:=]?\s*|\$\s?\d[\d,]*(?:\.\d+)?\s?(?:k|m)?\s*(?:-|\u2013|\u2014|to)\s*)$/i
const RANGE_AFTER = /^\s*(?:\+|(?:-|\u2013|\u2014|to)\s*\$?\s?\d|and up\b|or more\b|or less\b|and above\b|and below\b)/i
function figuresIn(text) {
  const s = String(text || '')
  const out = []
  for (const m of s.matchAll(FIGURE)) {
    let n = Number(m[1].replace(/,/g, ''))
    const unit = (m[2] || '').toLowerCase()
    if (unit === 'k' || unit === 'thousand') n *= 1000
    if (unit === 'm' || unit === 'mm' || unit === 'million') n *= 1_000_000
    if (!Number.isFinite(n)) continue
    const start = m.index, end = m.index + m[0].length
    out.push({
      raw: m[0].replace(/\s+/g, ''), value: Math.round(n),
      before: s.slice(Math.max(0, start - 40), start), after: s.slice(end, end + 40),
    })
  }
  return out
}
// A number worded as a price but written without "$" ("Unit 5C: 4,800/mo",
// "Rent 4,800"). Never shown: it only stops a price when it differs from it.
const BARE_FIGURE = /(?<![$\d.,]\s?)\b(\d{1,3}(?:,\d{3})+|\d{3,7})(?![\d,]|\s?%)/g
function bareFiguresIn(text) {
  const s = String(text || '')
  const out = []
  for (const m of s.matchAll(BARE_FIGURE)) {
    const start = m.index, end = m.index + m[0].length
    const before = s.slice(Math.max(0, start - 40), start), after = s.slice(end, end + 40)
    const monthly = MONTHLY_AFTER.test(after)
    if (!monthly && !PRICE_BEFORE.test(before)) continue
    if (OTHER_BEFORE.test(before) || OTHER_AFTER.test(after)) continue
    const value = Number(m[1].replace(/,/g, ''))
    if (!Number.isFinite(value) || value < 300) continue
    out.push({ value, monthly })
  }
  return out
}
export function listedPrice(passages, kind = 'rent') {
  const sale = kind === 'sale'
  const prices = []
  const others = []
  for (const p of Array.isArray(passages) ? passages : []) {
    for (const f of bareFiguresIn(p)) {
      if (sale && f.monthly) continue                 // a monthly cost on a sale
      others.push(f)
    }
    for (const f of figuresIn(p)) {
      if (OTHER_BEFORE.test(f.before) || OTHER_AFTER.test(f.after)) continue   // a fee, a deposit, a concession
      if (f.value < 300) continue                                               // too small to be a price
      const range = RANGE_BEFORE.test(f.before) || RANGE_AFTER.test(f.after)
      const monthly = MONTHLY_AFTER.test(f.after)
      const cue = PRICE_BEFORE.exec(f.before)
      if (range) return null
      if (sale) {
        if (monthly) continue                       // a monthly cost on a sale, not its price
        if (cue && !/^rents?$/i.test(cue[1]) && f.value >= 50_000) prices.push(f)
        else others.push(f)
      } else if ((monthly || cue) && f.value <= 100_000 && !(cue && !monthly && !/rent/i.test(cue[1]) && f.value >= 50_000)) {
        prices.push(f)
      } else others.push(f)
    }
  }
  const values = new Set(prices.map(f => f.value))
  if (values.size !== 1) return null
  const [value] = values
  if (others.some(f => f.value !== value)) return null
  const raw = prices[0].raw
  return { text: sale ? raw : raw + '/mo', value }
}

// The fees a card's own passages state, as short lines built here:
//   "No broker fee"            "no fee", "no broker fee", "no-fee"
//   "Broker fee: $4,200"       a broker fee with an amount ($, % or one month)
//   "Amenity fee: $100/mo"     an amenity fee with an amount
//   "Application fee: $20"     an application fee with an amount
// A fee with no amount, a range of amounts, or two different amounts for the
// same fee is left out, and so are both broker lines when a page says "no
// fee" and gives a broker fee too. The card always says the source page has
// the full fees: this list is never all of them.
//   passages: [text]  -> [string]
const FEE_KINDS = [
  { label: 'Broker fee', word: /\bbroker(?:'s|age)?\s+(?:fee|commission)\b/gi },
  { label: 'Amenity fee', word: /\bamenit(?:y|ies)\s+fee\b/gi },
  { label: 'Application fee', word: /\b(?:application|app)\s+fee\b/gi },
]
const FEE_AMOUNT_AFTER = /^\s*(?:is|of|:|=|-|\u2013)?\s*(?:about\s+)?(\$\s?\d[\d,]*(?:\.\d+)?|\d{1,2}(?:\.\d+)?\s?%|(?:one|1)\s+month'?s?(?:\s+rent)?)(\s*(?:\/\s?(?:mo|month|yr|year)\b|(?:per|a)\s+(?:month|year)\b|monthly\b|annually\b))?/i
// Only an amount AFTER the fee's name counts: a figure before it is as often
// the rent ("$4,200/mo broker fee applies") as the fee.
// "No fee" counts only about this home: not "no fee apartments" (a site's
// own links), not "no fee to apply", and not after "search", "similar" and
// the like.
const NO_FEE = /\bno[\s-]+(?:broker(?:'s|age)?[\s-]+)?fee\b|\bfee[\s-]?free\b/gi
const NO_FEE_NOT_AFTER = /^[\s-]*(?:apartments?|apts?|rentals?|listings?|homes?|units?|nearby|search(?:es)?|to\b|for\b|on\b|when\b|if\b|options?|deals?|buildings?|places?)/i
const NO_FEE_NOT_BEFORE = /\b(?:search|browse|find|similar|other|more|all|view|see|top|best|nyc|new york)\s*$/i
function saysNoFee(s) {
  for (const m of s.matchAll(NO_FEE)) {
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 30)
    const before = s.slice(Math.max(0, m.index - 20), m.index)
    if (NO_FEE_NOT_AFTER.test(after) || NO_FEE_NOT_BEFORE.test(before)) continue
    return true
  }
  return false
}
// A percentage is kept only with what it is of ("15% of annual rent"); a
// percentage followed by "of" something else is left out.
const PCT_OF = /^\s*of\s+(?:the\s+)?(annual|yearly|first year'?s|1st year'?s|the first year'?s|first month'?s|one month'?s|monthly)\s+rent\b/i
export function listedFees(passages) {
  const found = new Map(FEE_KINDS.map(k => [k.label, new Set()]))
  const ruined = new Set()
  let noFee = false
  for (const p of Array.isArray(passages) ? passages : []) {
    const s = String(p || '')
    if (saysNoFee(s)) noFee = true
    for (const k of FEE_KINDS) {
      for (const m of s.matchAll(k.word)) {
        // "no broker fee" is the no-fee line, not an amount
        if (/\bno[\s-]+$/i.test(s.slice(Math.max(0, m.index - 4), m.index))) continue
        const after = s.slice(m.index + m[0].length, m.index + m[0].length + 50)
        const hit = FEE_AMOUNT_AFTER.exec(after)
        if (!hit) continue
        const rest = after.slice(hit[0].length)
        if (RANGE_AFTER.test(rest)) { ruined.add(k.label); continue }
        const amount = hit[1].replace(/\s+/g, ' ').replace(/^\$ /, '$').replace(/ %$/, '%')
        const per = (hit[2] || '').trim().toLowerCase()
        let every = !per ? '' : /mo|month/.test(per) ? '/mo' : '/yr'
        if (amount.endsWith('%') && !per) {
          const of = PCT_OF.exec(rest)
          if (of) every = /annual|yearly|year/i.test(of[1]) ? ' of annual rent' : " of one month's rent"
          else if (/^\s*of\b/i.test(rest)) continue        // a percentage of something unclear
        }
        found.get(k.label).add(amount + every)
      }
    }
  }
  const lines = []
  const broker = found.get('Broker fee')
  if (noFee && broker.size === 0 && !ruined.has('Broker fee')) lines.push('No broker fee')
  for (const k of FEE_KINDS) {
    const amounts = found.get(k.label)
    if (ruined.has(k.label) || amounts.size !== 1) continue
    if (k.label === 'Broker fee' && noFee) continue
    lines.push(`${k.label}: ${[...amounts][0]}`)
  }
  return lines
}

// ------------------------------------------------------- baths and the broker
// The bathroom count a page states, as "2 bath", read from the passages
// cited from the page, and from its title only when the passages state none
// (a title that disagrees with the passages never wins). Only when they
// state exactly ONE count: two different counts may be two homes, and a
// "half bath" or a range ("3-4 baths") is not a number this reads, so those
// give ''. A number that belongs to something else ("Unit 3 bathroom is
// new", "Apt 2 bath renovated", "#2 bath", "no. 5 Bath St") is not a count.
// Never the model's.
const BATH_WORDS = { one: '1', two: '2', three: '3', four: '4', five: '5' }
const BATH_COUNT = /(?<![\d.,$])(\d(?:\.5)?|one|two|three|four|five)(?:\s+full)?\s*-?\s*(?:baths?|bathrooms?|ba|bth)\b/gi
const BATH_RANGE = /\d\s*(?:-|\u2013|\u2014|to|or)\s*\d(?:\.5)?(?:\s+full)?\s*-?\s*(?:baths?|bathrooms?|ba|bth)\b/i
const NOT_A_COUNT_BEFORE = /(?:\b(?:unit|apt|apartment|no|number|suite|ste|floor|fl|room|rm|building|bldg|lot|box)\.?\s*|#\s*)$/i
const NOT_A_COUNT_AFTER = /^\s+(?:st|street|ave|avenue|rd|road|beach|pl|place|blvd|ter|terrace)\b/i
function bathCountsIn(text) {
  const found = new Set()
  const t = String(text || '')
  for (const m of t.matchAll(BATH_COUNT)) {
    if (NOT_A_COUNT_BEFORE.test(t.slice(0, m.index)) || NOT_A_COUNT_AFTER.test(t.slice(m.index + m[0].length))) continue
    found.add(BATH_WORDS[m[1].toLowerCase()] || m[1])
  }
  return found
}
export function listedBaths(passages, title = '') {
  const texts = (Array.isArray(passages) ? passages : [passages]).filter(t => typeof t === 'string' && t)
  const all = [...texts, typeof title === 'string' ? title : ''].join(' \n ')
  if (/\bhalf[\s-]*bath|\b(?:1\/2|½)\s*bath/i.test(all) || BATH_RANGE.test(all)) return ''
  let found = new Set()
  for (const t of texts) for (const n of bathCountsIn(t)) found.add(n)
  if (found.size === 0) found = bathCountsIn(title)
  return found.size === 1 ? `${[...found][0]} bath` : ''
}

// The listing broker or brokerage a cited passage names, in the passage's
// own words. Read ONLY from plain wordings:
//   "Listed by X"   "Listing by X"   "Offered by X"   "Marketed by X"
//   "Listing courtesy of X"   "Listing provided courtesy of X"
//   "Brokerage: X"  "Listing broker: X"  "Listing agent: X"
//   "X, Licensed Real Estate Broker / Salesperson / Associate Broker"
// Not read, because they name someone else: "Photos courtesy of", "Listing
// data courtesy of", "Presented by", a bare "Broker:" (a mortgage broker, a
// co-broker, the buyer's), and any of the wordings above after "previously",
// "formerly", "last", "originally", "once", "not", "no longer", "buyer",
// "tenant", "mortgage" or "co-". A name with "owner" in it, a listing
// service, a photo studio, a lender or a listing portal is not a broker.
// A name cut short at a number ("Section 8 ...", "Compass New York NY
// 10013") is not shown at all.
// X is the run of capitalised words that follows (or comes before), cut at
// the first comma, full stop, dash or lower-case word, 60 characters and 8
// words at most; a longer run is not a name and gives nothing. When the
// passages name two different ones (two firms, or a person and a firm that
// the words do not join), none is shown: Cuna cannot tell which is this
// home's. Never the model's words, never the page's title.
export const MAX_BROKER_CHARS = 60
const BROKER_WORDS = 8
const NAME_JOINERS = new Set(['of', '&', 'at', 'the', 'de', 'van', 'von'])
const MONTH_NAMES = new Set(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'])
const NAME_SHORT = new Set(['st', 'mr', 'ms', 'mrs', 'dr'])
// Words a sentence puts before a person's name that are not part of it.
const NOT_IN_NAME = new Set(['contact', 'call', 'text', 'email', 'ask', 'meet', 'agent', 'broker', 'by', 'with', 'from', 'and', 'or', 'your', 'our', 'hi', 'hello'])
const NOT_A_NAME = /^(?:the\s+)?(?:agent|agents|broker|brokers|brokerage|landlord|management|manager|seller|sellers|an?|this|our|your|their|its|licensed|real|estate|listing|team)\b|\bowners?\b|\b(?:mls|listing\s+service|studios?|lending|lender|bank|mortgage|photography)$/i
// Listing portals and marketplaces: where a home is shown, not who lists it.
const PORTAL_NAMES = /\b(?:zillow|streeteasy|street\s+easy|trulia|realtor\.?com|realtor|redfin|renthop|rent\s?hop|zumper|padmapper|hotpads|apartments\.?com|apartment\s+(?:list|finder|guide)|rent\.?com|rentals\.?com|homes\.?com|craigslist|facebook|rentcafe|leasebreak|naked\s+apartments|loopnet|onekey|rebny|cuna)\b/i
const BROKER_LEAD = /\b(?:(?:listed|listing|offered|marketed)\s+by|listing\s+(?:provided\s+)?courtesy\s+of|(?:listing\s+)?brokerage\s*:|listing\s+(?:broker|agent|office|agency|firm)\s*:)\s*:?\s*/gi
// A lead with one of these in the three words before it names someone else,
// or says the home is no longer theirs.
const NOT_THIS_LISTING = /\b(?:previously|formerly|last|originally|once|not|never|no\s+longer|buyer|buyers|buyer's|tenant|tenants|tenant's|mortgage|co)\b/i
const leadStands = (before) => !NOT_THIS_LISTING.test(String(before || '').replace(/[’]/g, "'").split(/\s+/).filter(Boolean).slice(-3).join(' ')) && !/\bco-\s*$/i.test(before)
const BROKER_TAIL = /,?\s+(?:an?\s+)?licensed\s+(?:associate\s+)?(?:real\s+estate\s+)?(?:associate\s+)?(?:broker|salesperson|sales\s+person|sales\s+agent)\b/gi
const NAME_WORD = /^(?:[A-Z][A-Za-z0-9'’-]*|[A-Z](?:\.[A-Z])+|&)$/
// The capitalised words a text opens with: 'Jane Roe' from 'Jane Roe, Compass'.
function nameAhead(text) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const out = []
  let ran = false
  for (const raw of words) {
    if (out.length >= BROKER_WORDS) { ran = true; break }
    if (/^[|·•\-\u2013\u2014(\[]/.test(raw)) break
    const ends = /[,;:.!?)\]|]$/.test(raw)
    const word = raw.replace(/[,;:.!?)\]|]+$/, '')
    const joiner = NAME_JOINERS.has(word.toLowerCase()) && out.length > 0 && !ends
    // "Compass and Corcoran" is two names: none is read.
    if (out.length && /^(?:and|or)$/i.test(raw)) return ''
    // A name that runs into a number ("Section 8 Welcome Realty", "Compass
    // New York NY 10013") was cut short: none is read.
    if (out.length && /^[#(]?\d/.test(raw)) return ''
    if (!joiner && !NAME_WORD.test(word)) break
    // "J. Roe" and "St. Marks Realty" go on after the stop (and keep it);
    // any other stop ends the name.
    const initial = ends && /^[A-Za-z]+\.$/.test(raw) && (word.length === 1 || NAME_SHORT.has(word.toLowerCase()))
    out.push(initial ? raw : word)
    if (ends && !initial) break
  }
  if (ran) return ''
  while (out.length && NAME_JOINERS.has(out[out.length - 1].toLowerCase())) out.pop()
  return out.join(' ')
}
// The capitalised words a text ends with: 'Jane Roe' from '... contact Jane Roe'.
function nameBehind(text) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const out = []
  for (let i = words.length - 1; i >= 0; i--) {
    const raw = words[i]
    if (out.length && /[,;:.!?|]$/.test(raw) && !(/\.$/.test(raw) && raw.length === 2)) break
    const word = raw.replace(/^[(\[|]+/, '').replace(/[,;:.!?]+$/, '')
    const joiner = NAME_JOINERS.has(word.toLowerCase()) && out.length > 0
    if (!joiner && !NAME_WORD.test(word)) break
    if (NOT_IN_NAME.has(word.toLowerCase())) break
    // A person's name: four words at most. A longer run is a sentence.
    if (out.length >= 4) return ''
    out.unshift(/^[A-Z]\.$/.test(raw) ? raw : word)
  }
  while (out.length && NAME_JOINERS.has(out[0].toLowerCase())) out.shift()
  return out.join(' ')
}
function brokerName(v) {
  const name = basic(v, 200)
  if (name.length < 2 || name.length > MAX_BROKER_CHARS) return ''
  if (!/[A-Za-z]{2}/.test(name) || NOT_A_NAME.test(name) || /\.$/.test(name)) return ''
  if (/verif|https?:|www\.|@|\$/i.test(name) || PRICE_WORDS.test(name) || PORTAL_NAMES.test(name)) return ''
  if (MONTH_NAMES.has(name.split(' ')[0].toLowerCase().replace(/\.$/, ''))) return ''
  return scanAssistantOutput(name).ok ? name : ''
}
export function listedBroker(passages) {
  const names = []
  for (const p of Array.isArray(passages) ? passages : []) {
    const t = typeof p === 'string' ? p : ''
    for (const m of t.matchAll(BROKER_LEAD)) {
      if (!leadStands(t.slice(0, m.index))) continue
      const name = brokerName(nameAhead(t.slice(m.index + m[0].length)))
      if (name) names.push(name)
    }
    for (const m of t.matchAll(BROKER_TAIL)) {
      const name = brokerName(nameBehind(t.slice(0, m.index)))
      if (name) names.push(name)
    }
  }
  if (names.length === 0) return ''
  // The same name twice is one name; "Compass" inside "Jane Roe of Compass"
  // is the longer one. Anything else is two names, and none is shown.
  const plain = (n) => ' ' + n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' '
  const longest = names.reduce((a, b) => (b.length > a.length ? b : a))
  return names.every(n => plain(longest).includes(plain(n))) ? longest : ''
}

const isCunaPage = (url) => /(^|\.)hellocuna\.com$/i.test(new URL(url).hostname)

// The label of a "Browse ..." link to a list page. Built here from a
// bedroom count, an area and the site's name: never a price, never an
// address, never the model's own sentence.
export function browseLabel({ beds, area, kind, source }) {
  const what = beds === 0 ? 'studios' : Number.isInteger(beds) && beds > 0 ? `${beds}-bedrooms` : kind === 'sale' ? 'homes for sale' : 'rentals'
  return `Browse ${what}${area ? ' in ' + area : ''} on ${source}`
}

// items: what the model asked to show. results: Map(urlKey -> page) of what
// this message's searches actually returned. A listing card is kept only
// when ALL of these hold:
//   - its URL is one of those results, and not a Cuna page
//   - that page is ONE home (pageKind 'home'): never a search, a list or a
//     neighborhood page, and never a page the rules cannot place
//   - that page does not say the home is rented, leased, sold, in contract
//     or off the market
//   - its bedrooms and its street address, when given, stand in THAT
//     result's own title or in a passage cited from THAT page in this
//     message. An area that does not stand there is left blank, and so is a
//     date.
//   - its few words pass the fair-housing scan
// The price is shown only when listedPrice() reads exactly one from the
// passages cited from that page, and the model named no other figure (a card
// with a confirmed price). Fees the passages state ride along as `fees`.
// When there is no such price, the card is kept WITHOUT a
// price (price '', price_on_site true: the app prints "See the price on
// [site]"), but only when a street address stands on the page, given by the
// model or read from the opening of the page's own title. With no confirmed
// price and no such address there is nothing to tell the home by, and the
// card is dropped. The unconfirmed figure is thrown away here: it is not on
// the card under any name. On a card without a price, bedrooms that do not
// stand on the page are left blank.
// Cards with a confirmed price come first; ten cards at most, read from up
// to 24 items a call. Those two numbers are limits, not checks.
// The card's link is the search result's own URL, never the model's spelling
// of it. When the same home is on a portal and on a brokerage's own site,
// the brokerage's page is the one kept, unless only the portal's copy has a
// confirmed price.
// Dates (only when the caller passes `now`): a card whose own stated
// listing date is older than STALE_DAYS (45 days for a rental, 120 for a
// sale) is dropped as 'stale'; one that is that old only by an "Updated"
// date or the page's date is kept but shown after the rest (`old: true`).
// The dates are the result's own words; no page is fetched for them.
// A list page may be shown through `browse` instead, as a plainly labelled
// link with no price and no address.
// Baths (`baths`, when the size line has none) and the listing broker or
// brokerage (`broker`) are read the same way, by listedBaths() and
// listedBroker(): the page's own words, one clear answer or nothing.
//   -> { cards: [{ url, source, price, beds, area, kind, ..., price_on_site?, fees?, baths?, broker? }],
//        browse: [{ url, source, label, kind }], dropped, reasons }
export const MAX_ITEMS = 24   // items read from one show_web_listings call
export const MAX_CARDS = 10   // cards kept in one group
const BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Bronx', 'Staten Island', 'New York City', 'NYC']
export function webCards(items, results, { browse = [], personText = '', areas = [], now } = {}) {
  // Dates are judged only when the caller says what day it is.
  const dated = Number.isFinite(now)
  let cards = []
  const seen = new Set()
  let dropped = 0
  const reasons = { link: 0, list: 0, unchecked: 0, wording: 0, gone: 0, stale: 0 }
  const drop = (why) => { dropped++; reasons[why]++ }
  for (const it of Array.isArray(items) ? items.slice(0, MAX_ITEMS) : []) {
    const key = urlKey(it?.url)
    const page = key ? pageOf(results.get(key)) : null
    const url = page?.url
    const given = basic(it?.price, 40)
    let beds = basic(it?.beds, 30), area = basic(it?.area, 60)
    let address = basic(it?.address, 80)
    if (!url || seen.has(key) || isCunaPage(url)) { drop('link'); continue }
    if (!scanAssistantOutput([given, beds, area, address].join(' . ')).ok) { drop('wording'); continue }
    if (pageKind(url, page.title) !== 'home') { drop('list'); continue }
    // A price belongs in `price` only. In the size it is cut back to the
    // plain count, in the area it is left out, and an address that carries
    // one is not an address.
    if (PRICE_WORDS.test(beds)) { const n = [...bedCounts(beds)][0]; beds = n === undefined ? '' : n === 0 ? 'Studio' : `${n} bed` }
    if (PRICE_WORDS.test(area)) area = ''
    if (PRICE_WORDS.test(address)) { drop('unchecked'); continue }
    // A page that says its home is gone. One building's page speaks for
    // several homes, so there only its title counts.
    if (saysGone(buildingPage(url) ? page.title : pageEvidence(page))) { drop('gone'); continue }

    // The page's own words: its title and the passages cited from it. The
    // page's address counts too, for the street and the area only.
    const evidence = pageEvidence(page)
    // The price must be a dollar amount the page states. Another number on
    // the page ("5,895 views") is not a price. Only when the page's words
    // carry no dollar sign at all is a bare number accepted, and then only
    // one the page words as a price ("3,900/mo", "Rent: 3,900"): never a
    // house number, a unit or a ZIP code from the title.
    // The price shown is the one listedPrice() reads from the passages cited
    // from this page, in the passage's own figure. The model's figure is
    // never shown: it can only take the price away, when it names a
    // different one or words that are not a dollar figure ("call"; the model
    // may mean another home), never add one.
    const kindAsked = it?.kind === 'sale' ? 'sale' : 'rent'
    const listedAt = listedPrice(page.passages || [], kindAsked)
    const modelSaid = dollarAmounts(given)
    const price = listedAt && (!given || (modelSaid.length > 0 && modelSaid.every(d => d.value === listedAt.value))) ? listedAt.text : ''
    const amounts = price ? [{ value: listedAt.value }] : []
    let path = ''
    try { path = decodeURIComponent(new URL(url).pathname) } catch { path = '' }
    const withPath = evidence + ' \n ' + path.replace(/[-_/+.]/g, ' ')
    const loose = evidenceTokens(withPath)
    if (beds) {
      const asked = [...bedCounts(beds)]
      if (asked.length === 0) beds = ''
      else if (!asked.every(n => bedCounts(evidence).has(n))) {
        if (price) { drop('unchecked'); continue }
        beds = ''
      } else {
        const baths = bathCount(beds)
        if (baths && !new RegExp('(?:^|[^\\d.])' + baths.replace('.', '\\.') + '\\s*-?\\s*ba', 'i').test(evidence)) {
          beds = asked[0] === 0 ? 'Studio' : `${asked[0]} bed`
        }
        // One building's page may list several homes. There the size is
        // shown only when one passage (or the title) gives it together with
        // this price; otherwise it could be another home's.
        if (buildingPage(url) && !price) beds = ''
        else if (buildingPage(url)) {
          const together = [page.title, ...(page.passages || [])].some(p => {
            const here = dollarAmounts(p).map(d => d.value)
            return amounts.every(d => here.includes(d.value)) && asked.every(n => bedCounts(p).has(n)) && dollarAmounts(p).length === amounts.length
          })
          if (!together) beds = ''
        }
      }
    }
    if (address && !addressStands(address, withPath)) { drop('unchecked'); continue }
    // One building's page is many homes. Without a confirmed price there is
    // nothing that ties a card to one of them, so it is not a card (it may
    // still be a Browse link).
    if (!price && buildingPage(url)) { drop('unchecked'); continue }
    if (!price && !address) {
      // No price to show and no address given: the address the page's own
      // title opens with, or nothing.
      const fromTitle = basic(titleAddress(page.title), 80)
      if (!fromTitle || !scanAssistantOutput(fromTitle).ok) { drop('unchecked'); continue }
      address = fromTitle
    }
    if (area && !tokensOf(area).filter(t => t.length >= 3).every(t => loose.has(t))) area = ''
    const said = [page.title, ...(page.passages || [])].filter(Boolean)
    const listed = statedDate(it?.listed, said, 'listed')
    const availableRaw = statedDate(it?.available, said, 'available')
    const available = availableRaw ? 'Available ' + availableRaw.replace(/^available\s*/i, '') : ''
    const pageDate = basic(page.age, 40)
    // How old the home is, from the dates the result itself states. A card
    // whose own listing date ("Listed ...", "Posted ...", "Added ...") is
    // past STALE_DAYS is not shown; a card that is old only by an "Updated"
    // date or the page's date is kept and shown last (`old`).
    const kind = it?.kind === 'sale' ? 'sale' : 'rent'
    const listedDay = dated && listed ? statedDay(listed, now) : null
    const listingDate = listedDay !== null && tokensOf(listed).some(t => LISTING_LABELS.has(t))
    const pageDay = dated && pageDate ? statedDay(pageDate, now) : null
    const ageOf = (t) => (t === null ? null : Math.max(0, Math.floor((utcDay(now) - t) / DAY_MS)))
    if (listingDate && ageOf(listedDay) > STALE_DAYS[kind]) { drop('stale'); continue }
    // A page whose only date is over a year old is not a home on the market.
    if (listedDay === null && pageDay !== null && ageOf(pageDay) > PAGE_TOO_OLD_DAYS) { drop('stale'); continue }
    const age = listedDay !== null ? ageOf(listedDay) : ageOf(pageDay)
    // Fees as the passages state them (a rental's only): never the model's.
    const fees = kind === 'rent' ? listedFees(page.passages || []).filter(f => scanAssistantOutput(f).ok) : []
    // Baths and the listing broker, in the page's own words, and only on a
    // page of ONE home (a building's page speaks for several). Baths only
    // when the size line does not already carry them.
    const single = !buildingPage(url)
    const baths = single && !bathCount(beds) ? listedBaths(page.passages || [], page.title) : ''
    const broker = single ? listedBroker(page.passages || []) : ''
    seen.add(key)
    cards.push({
      url, source: siteName(url), price, beds, area, kind,
      address, listed, available, page_date: pageDate,
      // The same dates as plain days, so the app can say how old they are
      // on the day the card is read (a saved chat ages too).
      ...(listingDate ? { listed_on: isoDay(listedDay) } : {}),
      ...(pageDay !== null ? { page_on: isoDay(pageDay) } : {}),
      ...(age !== null && age > STALE_DAYS[kind] ? { old: true } : {}),
      date_line: [listed, available].filter(Boolean).join(' · ') || (pageDate ? 'Page dated ' + pageDate : DATE_NOT_SHOWN),
      date_shown: !!(listed || available || pageDate),
      portal: isPortalHost(hostOf(url)),
      ...(price ? {} : { price_on_site: true }),
      ...(fees.length ? { fees } : {}),
      ...(baths ? { baths } : {}),
      ...(broker ? { broker } : {}),
    })
  }
  // The same home twice: keep the brokerage's own page over a portal's copy.
  // Two cards with a price are the same home when price, size and the start
  // of the address agree. When either has no price, an empty price proves
  // nothing: they are the same home only when they are on two DIFFERENT
  // sites (two links on one site are two listings) and the house number, the
  // street and the unit all agree ("53 Park Pl #4E" is "53 Park Place Unit
  // 4E"), and the sizes do when both state one.
  const bedsKey = (c) => [...bedCounts(c.beds)].join()
  const UNIT_NOISE = new Set([...DIRECTIONS, 'st', 'nd', 'rd', 'th', 'ph', 'penthouse', 'apartment', 'floor', 'fl', ...STREET_TYPES])
  const homeKey = (address) => {
    const parts = tokensOf(address)
    const at = parts.findIndex(p => /^\d+$/.test(p))
    if (at < 0) return ''
    const rest = parts.slice(at + 1)
    const s = rest.findIndex(p => !DIRECTIONS.has(p) && !/^(?:st|nd|rd|th)$/.test(p))
    if (s < 0) return ''
    return [parts[at], rest[s], rest.slice(s + 1).filter(p => !UNIT_NOISE.has(p)).join('')].join(' ')
  }
  const same = (a, b) => {
    if (a.kind !== b.kind || !a.address || !b.address) return false
    if (a.price && b.price) {
      return dollarAmounts(a.price)[0]?.value === dollarAmounts(b.price)[0]?.value && bedsKey(a) === bedsKey(b) &&
        tokensOf(a.address).slice(0, 3).join(' ') === tokensOf(b.address).slice(0, 3).join(' ')
    }
    if (hostOf(a.url) === hostOf(b.url)) return false
    const ka = homeKey(a.address)
    return !!ka && ka === homeKey(b.address) && (!a.beds || !b.beds || bedsKey(a) === bedsKey(b))
  }
  // Of two, the one kept: a confirmed price first (so a portal's copy WITH
  // its price is kept over the brokerage's page without one), then the
  // brokerage's own page, then the one asked for first.
  // A card that is old by its stated dates (`old`) comes after one that is
  // not, within each of those.
  const rank = (c) => (c.price ? 0 : 4) + (c.old ? 2 : 0) + (c.portal ? 1 : 0)
  cards = cards.filter((c, i) => {
    const twin = cards.findIndex((o, j) => j !== i && same(c, o) && (rank(o) < rank(c) || (rank(o) === rank(c) && j < i)))
    if (twin >= 0) { dropped++; reasons.link++; return false }
    return true
  })
  // Confirmed prices first, each group in the order asked, with the cards
  // that are old by their stated dates last in each group.
  const order = (c) => (c.price ? 0 : 2) + (c.old ? 1 : 0)
  cards = [0, 1, 2, 3].flatMap(n => cards.filter(c => order(c) === n)).slice(0, MAX_CARDS)

  const links = []
  const sites = new Set()
  for (const it of Array.isArray(browse) ? browse.slice(0, 8) : []) {
    const key = urlKey(it?.url)
    const page = key ? pageOf(results.get(key)) : null
    if (!page?.url || isCunaPage(page.url) || pageKind(page.url, page.title) !== 'list') { drop(page?.url ? 'list' : 'link'); continue }
    const source = siteName(page.url)
    if (sites.has(source)) continue
    const beds = Number.isInteger(it?.beds) && it.beds >= 0 && it.beds <= 6 ? it.beds : null
    let area = basic(it?.area, 40)
    // An area is used only if it is a borough or a neighborhood Cuna knows,
    // as a whole word in what the person wrote or in the page's title. Any
    // other words the model puts there are left out.
    const where = ' ' + (String(personText || '') + ' \n ' + page.title).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '
    const plainName = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const place = [...BOROUGHS, ...(Array.isArray(areas) ? areas : [])].find(n => plainName(n) && plainName(n) === plainName(area))
    area = place && where.includes(' ' + plainName(place) + ' ') && scanAssistantOutput(place).ok ? place : ''
    const kind = it?.kind === 'sale' ? 'sale' : 'rent'
    sites.add(source)
    links.push({ url: page.url, source, label: browseLabel({ beds, area, kind, source }), kind })
    if (links.length >= 3) break
  }
  return { cards, browse: links, dropped, reasons }
}

// The single-home pages this message's searches returned that are not on a
// card yet. The model picks which results to put on cards, and most pages
// of one home were never offered to the check; this is the list the server
// hands back to it, once (showWebListings in api/_chat-tools.js). It is a
// list of titles and links for the model to read, never a card: a card is
// still made only by webCards(), from details that stand on the page.
//   results: Map(urlKey -> page)    shown: links (or url keys) already on a
//   card or already asked for in this message
//   -> [{ url, title }]   a title that fails the wording scan is left blank
export function homeCandidates(results, { shown = [], max = 12 } = {}) {
  const taken = new Set()
  for (const v of shown || []) { taken.add(String(v)); const k = urlKey(v); if (k) taken.add(k) }
  const out = []
  for (const [key, raw] of results instanceof Map ? results : []) {
    if (out.length >= max) break
    const page = pageOf(raw)
    if (!page?.url || taken.has(key)) continue
    let cuna = true
    try { cuna = isCunaPage(page.url) } catch { cuna = true }
    if (cuna || pageKind(page.url, page.title) !== 'home') continue
    if (saysGone(buildingPage(page.url) ? page.title : pageEvidence(page))) continue
    const title = basic(page.title, 160)
    out.push({ url: page.url, title: title && scanAssistantOutput(title).ok ? title : '' })
  }
  return out
}
