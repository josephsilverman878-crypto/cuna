// Ask Cuna: the pure checks. No network, no model, no database, so every
// rule here is tested directly (tests/ai-chat.test.mjs).
//
//   trimHistory     keeps a long conversation affordable
//   SentenceGate    releases streamed text one sentence at a time, after the
//                   fair-housing scan and the dollar-figure check
//   webCards        a web link card is kept only if its URL came back in
//                   this message's search results
import { scanAssistantOutput } from '../src/lib/fairHousing.js'
// (api/_outside.js imports this file too. Neither uses the other while
// loading, only inside functions, so the circle is harmless.)
import { outsideOn } from './_outside.js'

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
export const WEB_LABEL = 'Found on the web, not verified by Cuna.'
export const WEB_WARNING = "Confirm a home is real and available, and never send money before you've seen it."

const SITE_NAMES = {
  'streeteasy.com': 'StreetEasy', 'zillow.com': 'Zillow', 'apartments.com': 'Apartments.com', 'renthop.com': 'RentHop',
  'trulia.com': 'Trulia', 'realtor.com': 'Realtor.com', 'craigslist.org': 'Craigslist', 'compass.com': 'Compass',
  'corcoran.com': 'Corcoran', 'elliman.com': 'Douglas Elliman', 'zumper.com': 'Zumper', 'hotpads.com': 'HotPads',
  'redfin.com': 'Redfin', 'nakedapartments.com': 'Naked Apartments', 'brownstoner.com': 'Brownstoner', 'rent.com': 'Rent.com',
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

// items: what the model asked to show. results: Map(urlKey -> url) of what
// this message's searches actually returned. A card is kept only when its
// URL is one of those results, it is not a Cuna page, it states a price,
// and its few words pass the fair-housing scan. The card's link is the
// search result's own URL, never the model's spelling of it.
//   -> { cards: [{ url, source, price, beds, area, kind }], dropped: number }
export function webCards(items, results) {
  const cards = []
  const seen = new Set()
  let dropped = 0
  for (const it of Array.isArray(items) ? items.slice(0, 12) : []) {
    const key = urlKey(it?.url)
    const url = key ? results.get(key) : null
    const price = basic(it?.price, 40), beds = basic(it?.beds, 30), area = basic(it?.area, 60)
    const ok = url && !seen.has(key) && !/(^|\.)hellocuna\.com$/i.test(new URL(url).hostname) &&
      /\$\s?\d/.test(price) && scanAssistantOutput([price, beds, area].join(' . ')).ok
    if (!ok) { dropped++; continue }
    seen.add(key)
    cards.push({ url, source: siteName(url), price, beds, area, kind: it?.kind === 'sale' ? 'sale' : 'rent' })
    if (cards.length >= 6) break
  }
  return { cards, dropped }
}
