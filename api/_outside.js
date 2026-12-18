// Messages to agents of homes found on the web: the pure pieces. No network
// and no database in this file, so every rule here is tested directly
// (tests/outside-*.test.mjs). The database side is api/_outside-store.js and
// the contact lookup is api/_chat-contact.js.
// A leading underscore keeps Vercel from exposing this file as a route.
//
// What this feature is: a renter finds a home on another site through Ask
// Cuna and asks Cuna to pass a question on to the agent named there. That
// agent never signed up for Cuna, so everything here is built to be careful:
// an address is used only when it was read, letter for letter, on a page that
// names that agent; nothing is sent until the renter taps Send; every email
// has a one-click "Don't email me again"; and the feature switches itself off
// when too many emails bounce or are marked as spam.
//
// Flags and settings (server):
//   OUTSIDE_MESSAGING_ENABLED     'true' turns the feature on, and only when
//                                 replies by email are fully set up (see
//                                 outsideOn). Otherwise it stays OFF: it does
//                                 not fall back to showing the renter's own
//                                 address to a stranger.
//   OUTSIDE_DAILY_CAP             first emails a day, site-wide (default 50)
//   OUTSIDE_RENTER_DAILY          emails a day per renter, first and later
//                                 ones together (default 5,
//                                 which is also the most it can be)
//   OUTSIDE_AGENT_WEEKLY          first emails a week to one agent, across
//                                 all renters (default 3)
//   OUTSIDE_PAUSE_BOUNCE_RATE     default 0.04: pause above 4% bounces
//   OUTSIDE_PAUSE_COMPLAINT_RATE  default 0.0008: pause above 0.08% spam
//                                 complaints. Both are counted over the last
//                                 100 emails sent to outside agents, need at
//                                 least 20 sends before a rate can trip, and
//                                 3 complaints trip it at any count.
//   OUTSIDE_DRY_RUN_TO            when set, every outside-agent email goes to
//                                 this address instead. Such a send is marked
//                                 as a dry run and counts toward nothing.
// The limits themselves are enforced in the database (57-outside-messaging.sql);
// the server only passes the numbers in.

import { COMPANY_FOOTER, baseUrl, esc, isUuid, safeEqual, sign } from './_links.js'
import { firstNameOf, inboundDomain, mailFrame, mailLink, mailP, mailQuote, mailText, messageTime, replyByEmailOn } from './_messaging.js'
import { chatEnabled, webSearchEnabled } from './_ai-config.js'
import { siteName, urlKey, addressStands } from './_chat-check.js'
import { scanAssistantOutput } from '../src/lib/fairHousing.js'

export function outsideOn(env = process.env) {
  return env.OUTSIDE_MESSAGING_ENABLED === 'true'
    && replyByEmailOn(env) && !!env.RESEND_WEBHOOK_SECRET && !!env.RESEND_API_KEY
    && chatEnabled(env) && webSearchEnabled(env)
    && !!env.SUPABASE_SERVICE_ROLE_KEY
}

const clampInt = (v, fallback, min, max) => {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback
}
const clampRate = (v, fallback, min, max) => {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, min), max) : fallback
}
const ADDRESS = /^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9.-]+\.[a-z]{2,24}$/

export const PAUSE_MIN_SENDS = 20
export const PAUSE_COMPLAINTS_ANY = 3
export const PAUSE_WINDOW = 100
export const MAX_FIRST_MESSAGE = 1500

export function outsideLimits(env = process.env) {
  const dry = String(env.OUTSIDE_DRY_RUN_TO || '').trim().toLowerCase()
  return {
    siteDaily: clampInt(env.OUTSIDE_DAILY_CAP, 50, 0, 500),
    renterDaily: clampInt(env.OUTSIDE_RENTER_DAILY, 5, 0, 5),
    agentWeekly: clampInt(env.OUTSIDE_AGENT_WEEKLY, 3, 1, 20),
    bounceRate: clampRate(env.OUTSIDE_PAUSE_BOUNCE_RATE, 0.04, 0.001, 0.5),
    complaintRate: clampRate(env.OUTSIDE_PAUSE_COMPLAINT_RATE, 0.0008, 0.0001, 0.05),
    minSends: PAUSE_MIN_SENDS,
    dryRunTo: ADDRESS.test(dry) ? dry : '',
  }
}

// The auto-pause rule, over the newest 100 emails sent to outside agents
// since the pause was last cleared. The database runs the same rule inside
// outside_record_outcome(); this copy is what the tests and the admin panel
// read. -> 'complaints' | 'bounces' | null
export function pauseDecision({ sends = 0, bounces = 0, complaints = 0 }, limits = outsideLimits({})) {
  const n = Math.min(Number(sends) || 0, PAUSE_WINDOW)
  const b = Number(bounces) || 0
  const c = Number(complaints) || 0
  if (c >= PAUSE_COMPLAINTS_ANY) return 'complaints'
  if (n >= limits.minSends && c / n > limits.complaintRate) return 'complaints'
  if (n >= limits.minSends && b / n > limits.bounceRate) return 'bounces'
  return null
}

// ---------------------------------------------------------------- where an address may come from
// Listing portals. Cuna never takes contact details from them: the lookup's
// contact search is told to leave these domains out, and a page on one is
// refused here even if it comes back anyway. A brokerage's own site (Compass,
// Corcoran, Douglas Elliman and so on) is not a portal: an agent's own page
// there is exactly where an address should come from.
export const LISTING_PORTALS = [
  'streeteasy.com', 'zillow.com', 'trulia.com', 'realtor.com', 'apartments.com', 'renthop.com', 'zumper.com',
  'hotpads.com', 'rent.com', 'padmapper.com', 'craigslist.org', 'redfin.com', 'nakedapartments.com',
  'apartmentlist.com', 'homes.com', 'apartmentguide.com', 'rentals.com', 'forrent.com', 'zillowgroup.com',
]
const CUNA_DOMAINS = ['hellocuna.com']

export function hostOf(raw) {
  try {
    const u = new URL(String(raw || '').trim())
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    return u.hostname.toLowerCase().replace(/^www\./, '')
  } catch { return '' }
}
const under = (host, list) => !!host && list.some(d => host === d || host.endsWith('.' + d))
export const isPortalHost = (host) => under(String(host || '').toLowerCase(), LISTING_PORTALS)
const isCunaHost = (host) => under(String(host || '').toLowerCase(), CUNA_DOMAINS)

// A shared inbox is not "that agent's" address.
const ROLE_MAILBOXES = new Set([
  'info', 'contact', 'contactus', 'hello', 'hi', 'office', 'leasing', 'sales', 'support', 'admin', 'administrator',
  'noreply', 'no-reply', 'donotreply', 'do-not-reply', 'webmaster', 'press', 'media', 'careers', 'jobs', 'hr', 'legal',
  'privacy', 'abuse', 'postmaster', 'team', 'inquiries', 'inquiry', 'enquiries', 'rentals', 'marketing', 'help',
  'mail', 'email', 'billing', 'accounts', 'reception', 'frontdesk', 'customerservice', 'service', 'listings',
])
// US agents only: CASL and GDPR are stricter than CAN-SPAM. Two-letter
// country domains are refused, except the ones American firms commonly use.
const TWO_LETTER_OK = new Set(['us', 'co', 'io', 'me'])

const EMAIL_IN_TEXT = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,24}/gi

// Every email address written out in a text, lowercased, as it stands. An
// address that is spelled around ("jane at firm dot com") is not read: that
// would be building an address, and Cuna never does.
export function emailsIn(text) {
  const out = []
  for (const m of String(text || '').matchAll(EMAIL_IN_TEXT)) {
    const e = m[0].toLowerCase().replace(/\.+$/, '')
    if (ADDRESS.test(e) && !out.includes(e)) out.push(e)
  }
  return out
}

// Why an address may not be used, whatever page it was on. null = fine.
export function addressProblem(email) {
  const e = String(email || '').trim().toLowerCase()
  if (!ADDRESS.test(e) || e.length > 254) return 'bad_address'
  const [local, domain] = e.split('@')
  if (isPortalHost(domain)) return 'portal_domain'
  if (isCunaHost(domain)) return 'cuna_address'
  if (ROLE_MAILBOXES.has(local.replace(/[._+-]?\d+$/, ''))) return 'role_mailbox'
  const tld = domain.split('.').pop()
  if (tld.length === 2 && !TWO_LETTER_OK.has(tld)) return 'non_us'
  return null
}

function basic(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'jr', 'sr', 'ii', 'iii', 'iv', 'esq', 'the', 'team', 'group', 'and'])
// The words of a person's name: at least a first and a last name.
export function nameTokens(name) {
  return basic(name, 80).toLowerCase().split(/[^a-zÀ-ɏ'-]+/).map(t => t.replace(/^['-]+|['-]+$/g, ''))
    .filter(t => t.length >= 2 && !TITLES.has(t))
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hasWord = (text, word) => new RegExp('(^|[^a-z\\u00c0-\\u024f])' + escapeRe(word) + '($|[^a-z\\u00c0-\\u024f])', 'i').test(String(text || ''))
const LETTER = 'a-z\\u00c0-\\u024f'
// Where a text spells the agent's name: first name and last name next to
// each other ("Jane Roe", "Jane A. Roe", "Roe, Jane"), with at most one
// middle name or initial between. Two names that merely both occur somewhere
// ("Jane Smith and Bob Roe") are NOT the agent's name.
// -> [{ start, end }]
export function nameSpans(text, tokens) {
  if (!Array.isArray(tokens) || tokens.length < 2) return []
  const first = escapeRe(tokens[0]); const last = escapeRe(tokens[tokens.length - 1])
  const before = `(?<![${LETTER}'-])`; const after = `(?![${LETTER}'-])`
  const forms = [
    `${before}${first}(?:[ \\t]+(?!(?:and|or|with|the|of|at|for|to|from|by)[ \\t])[${LETTER}][${LETTER}'-]{0,24}\\.?)?[ \\t]+${last}${after}`,
    `${before}${last},[ \\t]*${first}${after}`,
  ]
  const out = []
  for (const f of forms) {
    for (const m of String(text || '').matchAll(new RegExp(f, 'gi'))) out.push({ start: m.index, end: m.index + m[0].length })
  }
  return out
}
// A text names the agent when their name stands in it as adjacent words.
export function namesAgent(text, tokens) {
  return nameSpans(text, tokens).length > 0
}

// Words agents put in an address that say nothing about whose it is.
const LOCAL_NOISE = new Set(['realtor', 'realty', 'realestate', 'homes', 'home', 'nyc', 'broker', 'agent', 'estate', 'team', 'group', 'properties', 'sales', 'rentals', 'the'])
// How far the agent's name may stand from the address in a cited passage.
export const NAME_TO_ADDRESS_CHARS = 200
const lettersOf = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '')
// Is this address the named agent's own, going by the one passage it was read
// in? A page can name several people (a team page, a roster), so "the page
// names the agent" is not enough. ALL of these must hold:
//   a. the passage (with the page title) spells the agent's name as adjacent
//      words
//   b. the address is not named after something else in the passage: no part
//      of it before the @ is another word of that passage (bob.smith@ on a
//      page that also says "Bob Smith" is Bob's, whoever else is named there)
//   c. the address fits the agent: the part before the @ holds their first or
//      last name (jane.roe@, jroe@, jane@), or it starts with one of their
//      initials AND the name stands within NAME_TO_ADDRESS_CHARS characters of
//      the address with no other address in between
// Anything else is "not found". A wrong "no" costs a renter one message; a
// wrong "yes" emails a stranger.
export function addressBelongsTo(passage, email, tokens) {
  const text = String(passage || '')
  const address = String(email || '').toLowerCase()
  const local = address.split('@')[0] || ''
  if (!local || tokens.length < 2) return false
  const lower = text.toLowerCase()
  // Every place the address stands, and every other address, in the passage.
  const all = [...lower.matchAll(EMAIL_IN_TEXT)].map(m => ({ start: m.index, end: m.index + m[0].length, email: m[0].replace(/\.+$/, '') }))
  const mine = all.filter(e => e.email === address)
  if (!mine.length) return false
  let blank = text
  for (const e of all) blank = blank.slice(0, e.start) + ' '.repeat(e.end - e.start) + blank.slice(e.end)
  const spans = nameSpans(blank, tokens)
  if (!spans.length) return false                                           // a
  const own = new Set(tokens)
  const words = new Set(blank.toLowerCase().split(new RegExp(`[^${LETTER}]+`)).filter(w => w.length >= 3 && !own.has(w)))
  const pieces = local.split(/[^a-z]+/).filter(p => p.length >= 3 && !LOCAL_NOISE.has(p))
  for (const piece of pieces) {                                             // b
    if (own.has(piece)) continue
    if (words.has(piece)) return false
    // bsmith@ next to "Smith", smithb@ next to "Smith"
    for (const w of words) {
      if (w.length >= 4 && piece.length - w.length <= 2 && piece.length > w.length && (piece.endsWith(w) || piece.startsWith(w))) {
        const rest = piece.endsWith(w) ? piece.slice(0, piece.length - w.length) : piece.slice(w.length)
        if (![...own].some(t => t.startsWith(rest))) return false
      }
    }
  }
  const first = tokens[0]; const last = tokens[tokens.length - 1]
  const flat = lettersOf(local)
  const holdsName = [first, last].some(t => t.length >= 3 && flat.includes(lettersOf(t)))
  if (holdsName) return true                                                // c, by name
  if (!flat || (flat[0] !== lettersOf(first)[0] && flat[0] !== lettersOf(last)[0])) return false
  return mine.some(e => spans.some(n => {                                   // c, by initial and closeness
    const gap = n.end <= e.start ? e.start - n.end : n.start >= e.end ? n.start - e.end : 0
    if (gap > NAME_TO_ADDRESS_CHARS) return false
    const lo = Math.min(n.end, e.end); const hi = Math.max(n.start, e.start)
    return !all.some(o => o !== e && o.start >= lo && o.end <= hi)
  }))
}
const FIRM_NOISE = new Set(['real', 'estate', 'realty', 'group', 'the', 'and', 'inc', 'llc', 'corp', 'co', 'company', 'properties', 'property', 'brokerage', 'of', 'nyc', 'new', 'york'])
function namesFirm(text, brokerage) {
  const words = basic(brokerage, 120).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !FIRM_NOISE.has(w))
  return words.length > 0 && words.every(w => hasWord(text, w))
}

// The server's decision on what the lookup found. The model's words are a
// hint and never the output:
//   claim      { name, brokerage, email }  what the model said
//   citations  [{ url, title, cited_text }] the passages its answer cites,
//              which is the only page text the server can read
//   results    Map(urlKey -> { url, title }) the pages this lookup's
//              searches returned
//   cardUrl    the web link card the renter tapped
// Accepted only when ALL of these hold:
//   1. the address stands, letter for letter, in a cited passage of a page
//      the searches returned (so it cannot be guessed or built)
//   2. the passage the address was read in names the agent, as adjacent
//      words, and the address is theirs and not a colleague's on the same
//      page (addressBelongsTo)
//   3. that page is not a listing portal and not Cuna
//   4. the address is not a portal relay, a shared mailbox or a non-US domain
//   5. the agent is tied to this listing: their name is on the listing's own
//      page or site in what the search returned, or the address is on the
//      listing's own site
//      For a home the person told Cuna about (`typed`, see typedHomeUrl):
//      a page the searches returned holds that street address AND names the
//      agent; or the person named the agent and the firm, and the page the
//      address was read on names that firm (or the address is at the firm's
//      own domain). The person's words never stand in for rules 1 to 4.
// -> { ok: true, contact: { name, brokerage, email, source_url, source_site } }
//  | { ok: false, why }
export function verifyContact({ claim, citations, results, cardUrl, typed = null }) {
  const name = basic(claim?.name, 80)
  const tokens = nameTokens(name)
  if (tokens.length < 2 || name.length < 3) return { ok: false, why: 'no_name' }
  const claimed = String(claim?.email || '').trim().toLowerCase().replace(/^mailto:/, '')
  if (!claimed || claimed === 'none') return { ok: false, why: 'no_email' }
  if (!scanAssistantOutput(name + ' . ' + basic(claim?.brokerage, 120)).ok) return { ok: false, why: 'bad_name' }

  const known = results instanceof Map ? results : new Map()
  const cites = []
  for (const c of Array.isArray(citations) ? citations.slice(0, 60) : []) {
    const key = urlKey(c?.url)
    const page = key ? known.get(key) : null
    if (!page) continue                       // not a page this lookup's searches returned
    cites.push({ key, url: page.url, host: hostOf(page.url), title: String(c.title || page.title || ''), text: String(c.cited_text || '') })
  }
  if (!cites.length) return { ok: false, why: 'no_citations' }

  // 1. letter for letter, in a cited passage
  const holding = cites.filter(c => emailsIn(c.text).includes(claimed))
  if (!holding.length) return { ok: false, why: 'not_verbatim' }
  // 4. the address itself
  const problem = addressProblem(claimed)
  if (problem) return { ok: false, why: problem }

  const pageText = (key) => cites.filter(c => c.key === key).map(c => c.title + ' \n ' + c.text).join(' \n ') + ' \n ' + (known.get(key)?.title || '')
  const noAddresses = (t) => String(t).replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, ' ')
  const cardHost = hostOf(cardUrl)
  const cardKey = urlKey(cardUrl)
  const listingText = [
    ...cites.filter(c => c.key === cardKey || (cardHost && c.host === cardHost)).map(c => c.title + ' \n ' + c.text),
    ...[...known.values()].filter(p => cardHost && hostOf(p.url) === cardHost).map(p => p.title || ''),
  ].join(' \n ')

  let why = 'page_does_not_name_agent'
  for (const c of holding) {
    // 3. never a portal's page, never Cuna's own
    if (isPortalHost(c.host) || isCunaHost(c.host)) { why = 'portal_page'; continue }
    // 2. the passage names the agent and the address is theirs. Checked in
    // the one passage that holds the address (with its page title), never
    // across a whole page: a team page names many people.
    if (!addressBelongsTo(c.title + ' \n ' + c.text, claimed, tokens)) { why = 'page_does_not_name_agent'; continue }
    const text = noAddresses(pageText(c.key))
    // 5. tied to this listing
    const tied = (!isCunaHost(cardHost) && (namesAgent(noAddresses(listingText), tokens) || (cardHost && c.host === cardHost))) ||
      tiedByWhatWasTyped({ typed, tokens, email: claimed, contactText: text, known, cites })
    if (!tied) { why = 'not_tied_to_listing'; continue }
    const brokerage = basic(claim?.brokerage, 120)
    const shown = brokerage && brokerage.toLowerCase() !== 'none' && (namesFirm(text, brokerage) || namesFirm(listingText, brokerage)) ? brokerage : ''
    return {
      ok: true,
      contact: { name, brokerage: shown, email: claimed, source_url: String(c.url).slice(0, 600), source_site: siteName(c.url) || c.host },
    }
  }
  return { ok: false, why }
}

// Rule 5 for a home the person told Cuna about.
function tiedByWhatWasTyped({ typed, tokens, email, contactText, known, cites }) {
  if (!typed) return false
  const address = basic(typed.address, 80)
  if (address) {
    // One page: the street address and the agent's name, together.
    for (const [key, page] of known) {
      const text = [page?.title || '', ...cites.filter(c => c.key === key).map(c => c.title + ' \n ' + c.text)].join(' \n ')
      if (addressStands(address, text) && namesAgent(text.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, ' '), tokens)) return true
    }
  }
  const agent = nameTokens(typed.agent)
  const firm = basic(typed.brokerage, 120)
  if (agent.length >= 2 && firm && agent[0] === tokens[0] && agent[agent.length - 1] === tokens[tokens.length - 1]) {
    if (namesFirm(contactText, firm)) return true
    const domain = String(email || '').split('@')[1] || ''
    const words = firm.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !FIRM_NOISE.has(w))
    if (words.length && words.some(w => domain.replace(/[^a-z0-9]/g, '').includes(w))) return true
  }
  return false
}

// ---------------------------------------------------------------- a home the person told Cuna about
// "Found it somewhere else?": the person types an address, or an agent's name
// and brokerage, and Cuna reaches the agent through the same lookup, the same
// confirmation card, the same limits and the same sending path. No page of
// the other site is fetched.
//
// The conversation tables (57-outside-messaging.sql) need a link for every
// listing (listing_url is NOT NULL and must start with http). A typed-in home
// may have none, so it gets a stand-in on Cuna's own domain: a signed code of
// what was typed, never the words themselves. It is not a page and is never
// shown as a link: emails and the inbox leave the link out for it
// (isTypedUrl). It also serves as the conversation's key, so the same person
// cannot write twice about the same home.
const TYPED_PATH = '/found/'
const typedText = (v) => basic(v, 120).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function cleanTyped(typed) {
  if (!typed || typeof typed !== 'object') return null
  const t = { address: basic(typed.address, 80), agent: basic(typed.agent, 80), brokerage: basic(typed.brokerage, 120) }
  return t.address || t.agent ? t : null
}
export function typedHomeUrl(typed, env = process.env) {
  const t = cleanTyped(typed)
  const code = t ? sign(['found', typedText(t.address), typedText(t.address ? '' : t.agent), typedText(t.address ? '' : t.brokerage)], env, 24) : ''
  return code ? `https://${CUNA_DOMAINS[0]}${TYPED_PATH}${code}` : ''
}
export function isTypedUrl(url) {
  try {
    const u = new URL(String(url || ''))
    return isCunaHost(u.hostname.toLowerCase().replace(/^www\./, '')) && u.pathname.startsWith(TYPED_PATH)
  } catch { return false }
}
export const TYPED_SITE = 'another site'

// ---------------------------------------------------------------- the card token and the proof
// A web link card carries `msg`, added by the server when the card is made
// (showWebListings): the day it stops working, and a signature over the
// card's link AND its labels (site, price, bedrooms, area, rent or sale).
// The lookup and the send run only for a card that has it. So the endpoint
// cannot be driven with made-up links, and the words that end up in the
// email's subject line are the ones the server made and scanned (webCards in
// api/_chat-check.js), never words typed into a request.
// The token is not tied to one person: a card made before sign-in must still
// work after it. It is good for CARD_DAYS days.
export const CARD_DAYS = 7
function cardParts(card, until) {
  const c = cleanCard(card)
  if (!c) return null
  // A card for a home the person told Cuna about also covers what they typed.
  if (c.typed) return ['foundcard', JSON.stringify([urlKey(c.url), c.price, c.beds, c.area, c.kind, until, c.typed.address, c.typed.agent, c.typed.brokerage])]
  return ['webcard', JSON.stringify([urlKey(c.url), c.source, c.price, c.beds, c.area, c.kind, until])]
}
export function cardToken(card, env = process.env, now = Date.now()) {
  const until = Math.floor(now / 86400000) + CARD_DAYS
  const parts = cardParts(typeof card === 'string' ? { url: card } : card, until)
  const sig = parts ? sign(parts, env, 24) : ''
  return sig ? `${until.toString(36)}.${sig}` : ''
}
export function checkCardToken(card, env = process.env, now = Date.now()) {
  const m = /^([0-9a-z]{1,8})\.([0-9a-f]{24})$/.exec(String(card?.msg || ''))
  if (!m) return false
  const until = Number.parseInt(m[1], 36)
  const today = Math.floor(now / 86400000)
  if (!Number.isFinite(until) || until < today || until > today + CARD_DAYS) return false
  const parts = cardParts(card, until)
  return !!parts && safeEqual(m[2], sign(parts, env, 24))
}

// What the lookup found is not stored. It goes to the browser with a proof
// (a signature over the person, the contact, the page it came from and the
// card), valid for 30 minutes, and comes back with the send. So the address
// that is emailed is exactly the one the server verified for this person.
export const PROOF_MINUTES = 30
// The name of the site the address was read on, always worked out from the
// page's own link on the server. It is shown to other renters when a
// confirmed address is reused, so it is never taken from a request.
export const sourceSiteOf = (sourceUrl) => siteName(sourceUrl) || hostOf(sourceUrl)
function proofParts({ userId, contact, cardUrl, expiresAt }) {
  return ['oc', JSON.stringify([
    String(userId || ''), String(contact?.email || '').toLowerCase(), String(contact?.source_url || ''), urlKey(cardUrl) || '',
    String(contact?.name || ''), String(contact?.brokerage || ''), Number(expiresAt) || 0,
  ])]
}
export function makeProof({ userId, contact, cardUrl }, env = process.env, now = Date.now()) {
  const expiresAt = now + PROOF_MINUTES * 60000
  return { proof: sign(proofParts({ userId, contact, cardUrl, expiresAt }), env, 40), expiresAt }
}
export function checkProof({ userId, contact, cardUrl, expiresAt, proof }, env = process.env, now = Date.now()) {
  const until = Number(expiresAt)
  if (!Number.isFinite(until) || until <= now || until > now + (PROOF_MINUTES + 1) * 60000) return false
  return safeEqual(proof, sign(proofParts({ userId, contact, cardUrl, expiresAt: until }), env, 40))
}

// ---------------------------------------------------------------- reply address and the stop link
// o.<conversation id, 32 hex>.<r|a>.<24 hex signature>@leads.hellocuna.com
// The letter says who the address was handed to: the renter or the agent.
const dashed = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
export function outsideReplyAddress(conversationId, side, env = process.env) {
  const domain = inboundDomain(env)
  if (!domain || !isUuid(conversationId) || !['renter', 'agent'].includes(side)) return ''
  const letter = side === 'renter' ? 'r' : 'a'
  const sig = sign(['oreply', conversationId, letter], env, 24)
  return sig ? `o.${conversationId.replace(/-/g, '')}.${letter}.${sig}@${domain}` : ''
}
export function parseOutsideReplyAddress(address, env = process.env) {
  const domain = inboundDomain(env)
  const m = /^o\.([0-9a-f]{32})\.([ra])\.([0-9a-f]{24})@([a-z0-9.-]+)$/.exec(String(address || '').trim().toLowerCase())
  if (!m || !domain || m[4] !== domain) return null
  const conversationId = dashed(m[1])
  if (!safeEqual(m[3], sign(['oreply', conversationId, m[2]], env, 24))) return null
  return { conversationId, side: m[2] === 'r' ? 'renter' : 'agent' }
}
export function looksLikeOutsideReply(address, env = process.env) {
  const domain = inboundDomain(env)
  const a = String(address || '').toLowerCase()
  return !!domain && a.startsWith('o.') && a.endsWith('@' + domain)
}

// "Don't email me again". Signed with the link key (api/_links.js), so it
// needs no account and cannot be made up. It works with every flag off.
export function outsideStopUrl(agentId, env = process.env) {
  const sig = isUuid(agentId) ? sign(['outside-stop', agentId], env) : ''
  return sig ? `${baseUrl(env)}/api/messages?oa=${agentId}&t=${sig}` : ''
}
export function checkOutsideStop(agentId, token, env = process.env) {
  return isUuid(agentId) && safeEqual(token, sign(['outside-stop', agentId], env))
}

// ---------------------------------------------------------------- the email
// The agent who gets this never signed up for Cuna and has never heard of it.
// So the email is a person's question about one of their listings and nothing
// else: which listing, where it was seen, the question, how to answer. Cuna is
// explained once, in one quiet line at the foot. There is no invitation to
// sign up and nothing to buy.
export const REPLY_LINE = 'Reply to this email to answer'
export const STOP_LABEL = "Don't email me again"
// The one line about Cuna. `name` is the person's first name, or "them".
export const passedOnLine = (name) => `Cuna, an AI home-finder for New York City, passed this on for ${name} at no cost to either of you. Cuna is not ${name === 'them' ? 'their' : name + "'s"} agent or broker.`
// A postal address is required in an email to someone who did not ask for it
// (CAN-SPAM). This is the one place it comes from, the same line as every
// other Cuna email. If it were ever empty, the line is left out.
export const OUTSIDE_POSTAL_ADDRESS = COMPANY_FOOTER

const headerText = (v, max) => String(v || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const plainName = (v) => String(v || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029"<>@,;:\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
const firstName = (v) => firstNameOf(plainName(v))
const httpUrl = (v) => (hostOf(v) ? String(v).trim().slice(0, 600) : '')
// The listing's link as the agent sees it: the saved link without the
// tracking tags a search result can carry. Only what is printed changes;
// the saved link and the card's signature are untouched.
const TRACKING = /^(utm_[a-z0-9_]*|gclid|fbclid|msclkid|mc_cid|mc_eid)$/i
export function listingLink(v) {
  if (!hostOf(v)) return ''
  try {
    const u = new URL(String(v).trim())
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k)
    return u.toString().slice(0, 600)
  } catch { return '' }
}
// A street address starts with a house number ("350 W 42nd St", "21-45 31st
// St", "12B Main St"). "East 70s" or a zip code is an area.
const startsWithHouseNumber = (label) => /^\d+[A-Za-z]?(-\d+)?\s+\S/.test(label)

// Which home, in a few words, from the conversation's saved labels only:
// the link, the site's name (always worked out from the link on the server),
// the bedrooms and one short label. For a card from a web search that label
// is the area ("Astoria"): the street address on another site's page is not
// kept. For a home the person typed in, it is the address they typed. A
// label that starts with a house number is read as a street address ("350 W
// 42nd St Apt 12B"); anything else ("Astoria", "East 70s") as an area.
//   -> { what, site }
//   what   "123 Main St #4B" | "your 2 bed listing in Astoria" |
//          "a home at 350 W 42nd St Apt 12B" | "one of your listings"
//   site   "StreetEasy", or '' for a home the person typed in (no page)
export function outsideHome(listing) {
  const typed = isTypedUrl(listing?.url)
  const beds = headerText(listing?.beds, 30)
  const label = headerText(listing?.area, 60)
  const site = typed ? '' : headerText(listing?.site, 60)
  let what
  if (typed) what = label ? `a home at ${label}` : 'one of your listings'
  else if (label && startsWithHouseNumber(label)) what = label
  // "your studio listing": Studio loses its capital inside the sentence.
  else what = `your ${beds ? beds.replace(/^Studio$/i, 'studio') + ' ' : ''}listing${label ? ' in ' + label : ''}`
  return { what, site, beds, isAddress: !!label && (typed || startsWithHouseNumber(label)) }
}

// "Question about 123 Main St #4B (seen on StreetEasy)"
// "Question about your 2 bed listing in Astoria (seen on StreetEasy)"
// "Question about a home at 350 W 42nd St Apt 12B"   (typed in: no page)
// Built only from the saved labels, so it is the same for every email in one
// conversation and they thread.
export function outsideSubject(listing) {
  const { what, site } = outsideHome(listing)
  return headerText(`Question about ${what}${site ? ` (seen on ${site})` : ''}`, 200)
}

// The email an outside agent gets: the first one and any later one in the
// same conversation.
//   renterName  the sender's name (never their email address)
//   messages    [{ body, created_at }] read back from the database
//   listing     { url, site, beds, area }  short labels and the link only
//   stopUrl     the signed "Don't email me again" link
// Whether the home is for rent or for sale is not saved with the
// conversation, so this email never says "renter" or "buyer": it uses the
// person's name.
export function renderOutsideLeadEmail({ renterName, messages, listing, stopUrl }) {
  const who = plainName(renterName) || 'Someone on Cuna'
  const first = firstName(renterName) || 'them'
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const many = list.length > 1
  const subject = outsideSubject(listing)
  const { what, site, beds, isAddress } = outsideHome(listing)
  // A home the person told Cuna about has no page to link to.
  const url = isTypedUrl(listing?.url) ? '' : listingLink(listing?.url)
  // "123 Main St #4B (2 bed)": the bedrooms follow an address; an area
  // label already carries them ("your 2 bed listing in Astoria").
  const home = what + (isAddress && beds ? ` (${beds})` : '')
  const intro = `${who} wrote about ${home}${site ? `, seen on ${site}` : ''}:`
  const linkLabel = `The listing on ${site || 'the web'}`
  const replyLine = `${REPLY_LINE} ${first}.`
  const replyNote = `Your reply reaches ${first} through Cuna. Attachments are not passed on.`
  const about = passedOnLine(first)

  const htmlMessages = list.map(m => (many
    ? `<p style="margin:0 0 2px;color:#6B5E57;font-size:12px">${esc(messageTime(m.created_at))}</p>` : '') + mailQuote(m.body)).join('')

  const html = mailFrame(
    mailP(esc(intro)) + htmlMessages
    + (url ? mailP(mailLink(url, linkLabel)) : '')
    + mailP(`<strong>${esc(replyLine)}</strong> ${esc(replyNote)}`),
    [
      esc(about),
      `<a href="${esc(stopUrl)}" style="color:#6B5E57">${esc(STOP_LABEL)}</a>`,
      OUTSIDE_POSTAL_ADDRESS ? esc(OUTSIDE_POSTAL_ADDRESS) : '',
    ],
  )

  const text = mailText([
    intro, '',
    ...list.flatMap(m => [many ? messageTime(m.created_at) : null, m.body, '']),
    url ? `${linkLabel}: ${url}` : null, url ? '' : null,
    `${replyLine} ${replyNote}`, '',
    about,
    `${STOP_LABEL}: ${stopUrl}`,
    OUTSIDE_POSTAL_ADDRESS || null,
  ])

  return { subject, html, text }
}

// The email the renter gets when the agent answered. Same shape as the
// message emails of stage 1: the reply, a button to the thread, the switch.
export function renderOutsideReplyEmail({ agentName, messages, listing, threadUrl, unsubscribe }) {
  const who = plainName(agentName) || 'The agent'
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const beds = headerText(listing?.beds, 30) || 'Home'
  const typed = isTypedUrl(listing?.url)
  const site = typed ? TYPED_SITE : headerText(listing?.site, 60) || 'the web'
  const area = headerText(listing?.area, 60)
  const where = area || `a listing on ${site}`
  const subject = typed && !area ? `${who} replied to your message` : `${who} replied about ${beds} at ${where}`
  const intro = typed && !area
    ? `${who} answered your message about a home you found on another site.`
    : `${who} answered your message about ${beds === 'Home' ? 'a home' : beds} at ${where}, found on ${site}.`
  const replyLine = 'Reply to this email, or answer on Cuna.'
  const replyNote = 'Your reply by email is added to the conversation on Cuna. Attachments are not passed on.'
  const safety = 'This agent is not on Cuna and Cuna has not checked who they are. Never send money or personal financial information before you have confirmed who you are dealing with. Cuna never processes payments.'

  const htmlMessages = list.map(m => `
      <div style="border-left:3px solid #E0D4C4;padding-left:12px;margin:0 0 12px">
        <p style="margin:0 0 2px;color:#9B8E88;font-size:12px">${esc(messageTime(m.created_at))}</p>
        <p style="white-space:pre-wrap;margin:0">${esc(m.body)}</p>
      </div>`).join('')
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#2C2420">
      <h2 style="color:#C4714A;margin:0 0 12px">${esc(who)} replied on Cuna</h2>
      <p style="margin:0 0 14px">${esc(intro)}</p>
      ${htmlMessages}
      <p style="margin:0 0 18px"><a href="${esc(threadUrl)}" style="display:inline-block;background:#C4714A;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:bold">View on Cuna</a></p>
      <p style="margin:0 0 6px;font-weight:bold">${esc(replyLine)}</p>
      <p style="margin:0 0 6px;color:#6B5E57;font-size:13px">${esc(replyNote)}</p>
      <p style="margin:10px 0 0;color:#9B8E88;font-size:13px">${esc(safety)}</p>
      <div style="border-top:1px solid #E0D4C4;margin-top:22px;padding-top:14px;color:#9B8E88;font-size:12px;line-height:1.6">
        <p style="margin:0">${esc(COMPANY_FOOTER)}</p>
        <p style="margin:4px 0 0">You get this email because someone answered a message you sent through Cuna. <a href="${esc(unsubscribe)}" style="color:#9B8E88">Unsubscribe from message emails</a>. Messages still reach you on Cuna, in your Inbox.</p>
      </div>
    </div>`
  const text = [
    `${who} replied on Cuna`, '', intro, '',
    ...list.flatMap(m => [`${messageTime(m.created_at)}  ${m.body}`, '']),
    `View on Cuna: ${threadUrl}`, '', replyLine, replyNote, safety, '',
    COMPANY_FOOTER, 'Unsubscribe from message emails: ' + unsubscribe,
  ].join('\n').replace(/\n{3,}/g, '\n\n')
  return { subject, html, text }
}

// ---------------------------------------------------------------- what people are told
// One plain sentence for every "no". Shown in the chat card as it is.
export const OUTSIDE_MESSAGES = {
  off: 'Messaging agents on other sites is not available right now.',
  sign_in: 'Sign in to message this agent.',
  role: 'Messages to an agent start from a renter account.',
  confirm_email: 'Confirm your email address first. Check your inbox for the link from Cuna.',
  paused: 'Messages to agents on other sites are paused right now. Please try again later.',
  cap: "Cuna has reached today's limit for messages to agents on other sites. Please try again tomorrow.",
  renter_cap: "You have reached today's limit for messages to agents on other sites. Please try again tomorrow.",
  already: 'You have already written to the agent about this home. The reply will show up in your Inbox.',
  do_not_contact: 'This agent has asked not to be contacted through Cuna.',
  not_found: 'Cuna could not find a public email address for this agent.',
  card: 'This card is too old to use. Ask Cuna to search again.',
  proof: 'That took a while, so Cuna needs to look the agent up again. Tap Message agent once more.',
  no_mail_server: 'That address does not look like it can receive email, so nothing was sent.',
  no_recipient: 'Email to agents is switched off on this test site, so nothing was sent.',
  send_failed: 'Your message could not be sent just now. Nothing was sent. Please try again.',
  unconfirmed: 'Cuna could not confirm that your message went out. It is saved in your Inbox, and if the agent answers, the reply shows up there.',
  empty: 'Write a message first.',
  too_long: 'That message is too long. Keep it under 1,500 characters.',
  error: 'That did not work just now. Please try again.',
}
export const outsideNo = (reason, extra = {}) => ({ ok: false, reason, message: OUTSIDE_MESSAGES[reason] || OUTSIDE_MESSAGES.error, ...extra })

// The card as the server reads it: the link and four short labels, all
// covered by the card's token (checkCardToken), and the site's name, which
// is always worked out from the link. Nothing else from another site.
export function cleanCard(card) {
  const url = httpUrl(card?.url)
  if (!url || !urlKey(url)) return null
  const typed = cleanTyped(card?.typed)
  // A stand-in link is good only with what was typed, and the other way round
  // a typed-in home may carry a real link (a search result's).
  if (isTypedUrl(url) && !typed) return null
  return {
    url, source: isTypedUrl(url) ? TYPED_SITE : siteName(url) || hostOf(url),
    price: basic(card?.price, 40), beds: basic(card?.beds, 30), area: basic(card?.area, 60),
    kind: card?.kind === 'sale' ? 'sale' : 'rent', msg: String(card?.msg || '').slice(0, 64),
    ...(typed ? { typed } : {}),
  }
}
