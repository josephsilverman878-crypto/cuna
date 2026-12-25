import { ASK_AVAILABLE_MESSAGE, DATE_NOT_SHOWN, PRICE_ON_SITE } from './chatNotes.js'

// Small pure rules for the cards Ask Cuna shows about homes on other sites
// (src/components/chat/ChatCards.jsx and AgentContact.jsx). No React, no
// network, so tests/ai-chat-cards.test.mjs can read them.
//
// Everything on such a card is built by the server (api/_chat-check.js,
// api/_chat-tools.js). These rules only decide how it is shown, and refuse
// to draw a link that is not a plain web address.

// A link is drawn only for an http(s) address.
export function safeHref(url) {
  const s = typeof url === 'string' ? url.trim() : ''
  return /^https?:\/\/[^\s<>"]+$/i.test(s) ? s : ''
}

// A home the person typed in, with no page behind it. The server stores a
// stand-in address on Cuna's own domain for these (isTypedUrl in
// api/_outside.js). It is not a page: never draw it as a link.
// The rule is the server's, kept the same on purpose: any address on Cuna's
// own domain whose path starts with /found/.
export const TYPED_PREFIX = 'https://hellocuna.com/found/'
export function isTypedUrl(url) {
  try {
    const u = new URL(String(url || ''))
    const host = u.hostname.toLowerCase().replace(/^www\./, '')
    return (host === 'hellocuna.com' || host.endsWith('.hellocuna.com')) && u.pathname.startsWith('/found/')
  } catch { return false }
}

// How long ago a plain day ('2026-12-03') was, in words: "today",
// "yesterday", "12 days ago", "3 weeks ago", "2 months ago", "over a year
// ago". Anything that is not such a day, or a day still ahead, gives ''.
const DAY_MS = 86400000
export function agoWords(day, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof day === 'string' ? day : '')
  if (!m) return ''
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3])
  const n = new Date(now)
  const days = Math.floor((Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - t) / DAY_MS)
  if (!Number.isFinite(days) || days < 0) return ''
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  if (days < 365) return `${Math.floor(days / 30)} months ago`
  return 'over a year ago'
}

// The date line of a web link card: what its source states, ready to print,
// or "Date not shown". A card saved before the server sent dates has none,
// which is the same state: Cuna has no date to show for it.
// When the server read the listing date as a plain day (`listed_on`), the
// line says how old the listing is on the day it is read ("Listed 12 days
// ago"), so a card in a chat saved weeks ago looks its age. A page date read
// the same way (`page_on`) gets its age after it.
export function webDateLine(item, now = Date.now()) {
  const available = typeof item?.available === 'string' ? item.available.trim() : ''
  const listedAgo = agoWords(item?.listed_on, now)
  if (listedAgo) return ['Listed ' + listedAgo, available].filter(Boolean).join(' · ')
  const line = typeof item?.date_line === 'string' ? item.date_line.trim() : ''
  const pageAgo = agoWords(item?.page_on, now)
  if (line && pageAgo && line.startsWith('Page dated ')) return `${line} (${pageAgo})`
  if (line) return line
  const stated = [item?.listed, item?.available].filter(x => typeof x === 'string' && x.trim()).map(x => x.trim())
  if (stated.length) return stated.join(' · ')
  const page = typeof item?.page_date === 'string' ? item.page_date.trim() : ''
  return page ? 'Page dated ' + page : DATE_NOT_SHOWN
}
export function webDateShown(item) {
  return webDateLine(item) !== DATE_NOT_SHOWN
}

// The price line of a web link card, where the price goes.
//   a price the server confirmed    { text: '$3,900/mo', onSite: false }
//   a card the server marked as     { text: 'See the price on Corcoran', onSite: true }
//   having no confirmed price       (drawn quieter than a price)
//   anything else                   null: no line (a card saved before this
//                                   existed always carries its price)
// The browser never makes up a price and never reads one from anywhere but
// the card's own `price`.
// A price also says where it was read: `listedOn` is the site's name, drawn
// after it as "as listed on StreetEasy".
export function webPriceLine(item) {
  const price = typeof item?.price === 'string' ? item.price.trim() : ''
  const source = typeof item?.source === 'string' ? item.source.trim() : ''
  if (price) return { text: price, onSite: false, listedOn: source || 'the other site' }
  if (item?.price_on_site === true) return { text: PRICE_ON_SITE(typeof item.source === 'string' ? item.source : ''), onSite: true }
  return null
}

// The fee lines under the price. The server reads them from the passages
// cited from the card's own page (listedFees in api/_chat-check.js) and
// builds each line itself; the browser only draws lines of those shapes and
// never adds one. A card saved before fees existed has none.
const FEE_LINE = /^(?:No broker fee|(?:Broker|Amenity|Application) fee: \S.{0,40})$/
export function webFeeLines(item) {
  const fees = Array.isArray(item?.fees) ? item.fees : []
  return fees.filter(f => typeof f === 'string' && FEE_LINE.test(f.trim())).map(f => f.trim()).slice(0, 4)
}

// The short line that says the other site has every fee, under a card that
// shows a price or a fee. A card that shows neither already says "See the
// price on [site]". Fees are read for rentals only, so a sale card says
// "costs" (maintenance, taxes and the like live on the other site).
export function webFeesNote(item) {
  const price = webPriceLine(item)
  if (!(price && !price.onSite) && !webFeeLines(item).length) return ''
  const source = typeof item?.source === 'string' && item.source.trim() ? item.source.trim() : 'the other site'
  return item?.kind === 'sale' ? `See all costs on ${source}.` : `See all fees on ${source}.`
}

// The line under the price: beds, baths when the server read a count the
// size line does not already carry ("2 bath"), then the street address when
// the page states one, otherwise the area.
const BATHS = /^\d(?:\.5)? bath$/
export function webBaths(item) {
  const baths = typeof item?.baths === 'string' ? item.baths.trim() : ''
  const beds = typeof item?.beds === 'string' ? item.beds : ''
  return BATHS.test(baths) && !/\bba(?:th)?s?\b/i.test(beds) ? baths : ''
}
export function webFacts(item) {
  const text = [item?.beds, webBaths(item), item?.address || item?.area].filter(x => typeof x === 'string' && x.trim()).join(' · ')
  return text || (item?.kind === 'sale' ? 'For sale' : 'For rent')
}

// "Listed by Compass": the listing broker or brokerage, only as the server
// read it from a passage cited from the card's own page (listedBroker in
// api/_chat-check.js). The browser draws a short plain name or nothing, and
// never the word "Verified": Cuna has not checked who lists this home.
export const MAX_BROKER_CHARS = 60
export function webBrokerLine(item) {
  const name = typeof item?.broker === 'string' ? item.broker.replace(/\s+/g, ' ').trim() : ''
  if (name.length < 2 || name.length > MAX_BROKER_CHARS) return ''
  if (/[<>@$]|https?:|www\.|verif/i.test(name)) return ''
  return 'Listed by ' + name
}

// The ONE link out of a web card: "See photos on [site]". Cuna shows no
// photo and no description from another site; they are on the home's own page.
export function webSourceLabel(item) {
  const source = typeof item?.source === 'string' && item.source.trim() ? item.source.trim() : 'the other site'
  return 'See photos on ' + source
}

// The heading over what Cuna adds to a web card from public sources (the
// map, the neighborhood, the subway lines, the building's city records),
// apart from what the other site states
// (src/components/chat/WebCardExtras.jsx).
export const CITY_FACTS_HEADING = 'From city records and Cuna'

// What the person typed about a home they found elsewhere, as labelled
// lines. Only what they typed; nothing is added.
export function typedLines(typed) {
  const t = typed && typeof typed === 'object' ? typed : {}
  const text = (v) => (typeof v === 'string' ? v.trim() : '')
  return [
    ['Address', text(t.address)],
    ['Agent', text(t.agent)],
    ['Brokerage', text(t.brokerage)],
  ].filter(([, value]) => value).map(([label, value]) => ({ label, value }))
}

// The message the confirmation card opens with. The person can edit it;
// nothing is sent until they tap Send.
//   intent 'availability'  the fixed question ("Ask if it's still available")
//   a typed-in home        names the address they typed, and no site
//   a web link card        names the area and the site, as before
export function firstMessage(item, { intent = '', draft = '' } = {}) {
  if (intent === 'availability') return (typeof draft === 'string' && draft.trim()) || ASK_AVAILABLE_MESSAGE
  if (isTypedUrl(item?.url) || item?.typed) {
    const address = typeof item?.typed?.address === 'string' ? item.typed.address.trim() : ''
    return `Hi, I am interested in ${address ? 'the home at ' + address : 'one of your listings'}. Is it still available, and when could I see it?`
  }
  const site = item?.source || 'the other site'
  return `Hi, I found your listing${item?.area ? ' in ' + item.area : ''} on ${site}. Is it still available, and when could I see it?`
}

// One of the two opening messages, untouched by the person? Then pressing
// the other button may replace it. Anything they wrote themselves is kept.
export function isStockMessage(text, item) {
  const t = String(text || '').trim()
  return !t || t === ASK_AVAILABLE_MESSAGE || t === firstMessage(item)
}

// The one line at the top of a conversation with an agent of a home found
// on another site (src/components/OutsideThread.jsx). It says who wrote
// last, from the messages themselves, never from a flag:
//   the newest message is the agent's   "Agent answered Dec 18"
//   the newest message is the renter's  "Waiting for the agent"
//   no messages read                     ''
// The agent's own answer is the only sign Cuna can give that a home on
// another site is still available, and it is only that: this line never
// says "Verified" (that word belongs to listings_verified()).
export function agentStatusLine(messages) {
  let newest = null
  for (const m of Array.isArray(messages) ? messages : []) {
    const t = Date.parse(m?.created_at)
    if (!Number.isFinite(t) || (m.sender !== 'agent' && m.sender !== 'renter')) continue
    if (!newest || t >= newest.t) newest = { t, sender: m.sender }
  }
  if (!newest) return ''
  if (newest.sender === 'renter') return 'Waiting for the agent'
  return 'Agent answered ' + new Date(newest.t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })
}

// What a web card keeps when a chat is SAVED to the account. The broker
// line and the bath count are shown live but never stored: nothing from
// another site is kept beyond what was kept before (the link, the short
// labels, the stated price and fees, the dates).
export const WEB_FIELDS_NOT_SAVED = ['broker', 'baths']
export function cardsForSaving(cards) {
  if (!Array.isArray(cards)) return []
  return cards.map(c => {
    if (c?.type !== 'web' || !Array.isArray(c.items)) return c
    return { ...c, items: c.items.map(it => {
      const copy = { ...it }
      for (const k of WEB_FIELDS_NOT_SAVED) delete copy[k]
      return copy
    }) }
  })
}
