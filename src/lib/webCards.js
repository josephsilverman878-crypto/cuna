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

// The date line of a web link card: what its source states, ready to print,
// or "Date not shown". A card saved before the server sent dates has none,
// which is the same state: Cuna has no date to show for it.
export function webDateLine(item) {
  const line = typeof item?.date_line === 'string' ? item.date_line.trim() : ''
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
export function webPriceLine(item) {
  const price = typeof item?.price === 'string' ? item.price.trim() : ''
  if (price) return { text: price, onSite: false }
  if (item?.price_on_site === true) return { text: PRICE_ON_SITE(typeof item.source === 'string' ? item.source : ''), onSite: true }
  return null
}

// The line under the price: beds, then the street address when the page
// states one, otherwise the area.
export function webFacts(item) {
  const text = [item?.beds, item?.address || item?.area].filter(x => typeof x === 'string' && x.trim()).join(' · ')
  return text || (item?.kind === 'sale' ? 'For sale' : 'For rent')
}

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
