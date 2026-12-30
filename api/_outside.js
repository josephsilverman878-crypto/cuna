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
//                                 Set to something that is not an email
//                                 address, the whole feature is OFF (see
//                                 outsideOn): a typing mistake here must
//                                 never let mail through to real agents.
// The limits themselves are enforced in the database (57-outside-messaging.sql);
// the server only passes the numbers in.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { COMPANY_FOOTER, baseUrl, esc, isUuid, linkSecret, safeEqual, sign } from './_links.js'
import {
  REPLY_BUTTON, REPLY_LABEL, firstNameOf, inboundDomain, mailButton, mailButtonQuiet, mailCard, mailFrame, mailLabel, mailLink, mailP, mailText,
  mailWords, mailtoUrl, messageTime, replyByEmailOn,
} from './_messaging.js'
import {
  HIT_REPLY_LINE, HIT_REPLY_ONLY_LINE, POST_FREE_BUTTON, leadBlock, leadButton, leadFacts, leadHeading, leadLink, leadMessage, leadShell,
  leadSmall, leadSubject, lookingForLine, postFreeLine, preheaderOf, whyLine,
} from './_lead-email.js'
import { AGENT_PITCH_OUTSIDE } from '../src/lib/landingContent.js'
import { chatEnabled, webSearchEnabled } from './_ai-config.js'
import { siteName, urlKey, addressStands } from './_chat-check.js'
import { scanAssistantOutput } from '../src/lib/fairHousing.js'
import { FREE_MAIL } from '../src/lib/emailDomainCheck.js'

// OUTSIDE_DRY_RUN_TO is a safety setting: "send everything to this inbox
// instead of to agents". So it fails closed. Not set (or blank): fine, no
// dry run. Set to a real address: fine, a dry run. Set to anything else (a
// typing mistake, two addresses, a name): the setting cannot be obeyed, and
// ignoring it would send real mail to real agents, so the feature is off.
export function dryRunSettingOk(env = process.env) {
  const raw = String(env.OUTSIDE_DRY_RUN_TO ?? '').trim().toLowerCase()
  return raw === '' || ADDRESS.test(raw)
}

export function outsideOn(env = process.env) {
  return env.OUTSIDE_MESSAGING_ENABLED === 'true'
    && replyByEmailOn(env) && !!env.RESEND_WEBHOOK_SECRET && !!env.RESEND_API_KEY
    && chatEnabled(env) && webSearchEnabled(env)
    && !!env.SUPABASE_SERVICE_ROLE_KEY
    && dryRunSettingOk(env)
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
    // A trailing dot ("linkedin.com./") is the same host and must not walk
    // past the lists below.
    return u.hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '')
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

// An address is read only from its first character: one that follows a
// letter of any alphabet, a digit, an apostrophe or one of . _ % + - is the tail of
// something longer ("jos\u00e9.info@firm.com" is not info@firm.com), and
// reading it would make an address the page never shows.
const EMAIL_IN_TEXT = /(?<![\p{L}\p{N}\p{M}._%+'\u2019-])[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,24}/giu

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

// ---------------------------------------------------------------- the brokerage's own inquiries inbox
// The owner's rule of 2026-12-29 (round "broker leads", Part 2, item 6):
// "only an address the broker or their brokerage publishes publicly for
// inquiries about that place". Until then every shared mailbox was refused.
// Now ONE kind is allowed, and only through verifyContact() below: an
// inquiries inbox at the brokerage's own domain, read on the brokerage's own
// website. Every contact says which rule accepted it:
//   'personal'         the agent's own address (addressBelongsTo), as before
//   'brokerage_inbox'  this rule
// The rule is worked out from the address itself (contactRule), so it is the
// same at the lookup, at send time and for an agent row saved earlier, and a
// request can never claim the looser rule for an address. The page the
// address was read on is contact.source_url (saved as
// outside_agents.source_url), so "which sources were used" can be answered.
export const CONTACT_RULES = ['personal', 'brokerage_inbox']
// The mailboxes a firm publishes for questions about a home. Exact names
// only: info2@ or leasing-nyc@ is not one. Every other shared mailbox
// (noreply, press, careers, legal, billing, support ...) stays refused.
const INQUIRY_MAILBOXES = new Set([
  'info', 'contact', 'contactus', 'hello', 'office', 'leasing', 'sales', 'rentals', 'inquiries', 'inquiry', 'enquiries', 'listings',
])
// Sites where many unrelated people publish under one domain, so "the
// address is at the page's own domain" says nothing about whose it is.
const SHARED_HOSTS = [
  'wixsite.com', 'wix.com', 'squarespace.com', 'wordpress.com', 'weebly.com', 'godaddysites.com', 'webflow.io', 'github.io',
  'blogspot.com', 'google.com', 'facebook.com', 'instagram.com', 'linkedin.com', 'x.com', 'twitter.com', 'youtube.com',
  'tiktok.com', 'reddit.com', 'nextdoor.com', 'yelp.com', 'yellowpages.com', 'bbb.org', 'medium.com', 'substack.com',
  'tumblr.com', 'linktr.ee', 'mapquest.com', 'company.site', 'business.site', 'pages.dev', 'myshopify.com', 'pinterest.com', 'threads.net', 'bsky.app', 'fb.com', 't.me', 'vimeo.com',
  'about.me', 'carrd.co', 'netlify.app', 'vercel.app', 'ghost.io', 'sites.google.com', 'notion.site',
]
// Sites that list agents, firms or buildings and are not a brokerage's own
// website: directories, listing and data sites, apartment-site builders and
// franchise platforms. Their own info@ or leasing@ address is the site's
// inbox, whoever the page is about, so an inquiries inbox is never taken
// from one. An agent's OWN address is never taken from one either
// (personalPageProblem).
const DIRECTORY_HOSTS = [
  'propertyshark.com', 'rentcafe.com', 'loopnet.com', 'cityrealty.com', 'nooklyn.com', 'leasebreak.com', 'realtyhop.com',
  'localize.city', 'movoto.com', 'homesnap.com', 'rentberry.com', 'rentable.co', 'apartmentfinder.com', 'showmojo.com',
  'appfolio.com', 'buildium.com', 'yardi.com', 'entrata.com', 'costar.com', 'crexi.com', 'compstak.com', 'brownstoner.com',
  'curbed.com', 'kw.com', 'kwrealty.com', 'remax.com', 'exprealty.com', 'century21.com', 'coldwellbanker.com', 'realtrends.com',
  'rate-my-agent.com', 'ratemyagent.com', 'fastexpert.com', 'homelight.com', 'upnest.com', 'activerain.com', 'opengovny.com',
  // people-search and data sites, association rosters and MLSs, business
  // directories, and listing sites that are portals in all but the list
  'zoominfo.com', 'rocketreach.co', 'spokeo.com', 'whitepages.com', 'beenverified.com', 'truepeoplesearch.com', 'radaris.com',
  'apollo.io', 'contactout.com', 'signalhire.com', 'lusha.com', 'hunter.io', 'crunchbase.com', 'rebny.com', 'nar.realtor',
  'nysar.com', 'hgar.com', 'onekeymls.com', 'brooklynmls.com', 'thumbtack.com', 'angi.com', 'alignable.com', 'manta.com',
  'chamberofcommerce.com', 'trustpilot.com', 'birdeye.com', 'glassdoor.com', 'nybits.com', 'rentalbeast.com', 'homefinder.com',
  'point2homes.com', 'estately.com', 'realtytrac.com', 'airbnb.com', 'furnishedfinder.com', 'listingsproject.com',
]
// The domain a page is published under: its last two labels
// ("www.examplerealty.com" -> "examplerealty.com"). Not a full public-suffix
// list on purpose: a host under a two-part suffix ("firm.co.uk") gives a
// "domain" nobody can hold an address at, so it can only ever refuse.
export function registrableDomain(host) {
  const h = String(host || '').trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) || /^[0-9.]+$/.test(h)) return ''
  return h.split('.').slice(-2).join('.')
}
export function isInquiryInbox(email) {
  const e = String(email || '').trim().toLowerCase()
  return ADDRESS.test(e) && INQUIRY_MAILBOXES.has(e.split('@')[0])
}
export const contactRule = (email) => (isInquiryInbox(email) ? 'brokerage_inbox' : 'personal')
// Why an inquiries inbox may not be used, going by the address and the page
// it was read on alone. null = these two fit. (Whether the passage names the
// agent or the brokerage, and whether that is the one on the listing, is
// verifyContact's part.) Also the send-time check in api/_outside-store.js.
export function inboxProblem(email, pageUrl) {
  const e = String(email || '').trim().toLowerCase()
  if (!ADDRESS.test(e) || e.length > 254) return 'bad_address'
  const [local, domain] = e.split('@')
  if (isPortalHost(domain)) return 'portal_domain'
  if (isCunaHost(domain)) return 'cuna_address'
  if (!INQUIRY_MAILBOXES.has(local)) return 'role_mailbox'
  const tld = domain.split('.').pop()
  if (tld.length === 2 && !TWO_LETTER_OK.has(tld)) return 'non_us'
  if (FREE_MAIL.has(domain) || under(domain, [...FREE_MAIL])) return 'inbox_free_mail'
  if (under(domain, SHARED_HOSTS)) return 'inbox_shared_host'
  if (under(domain, DIRECTORY_HOSTS)) return 'portal_domain'
  const host = hostOf(pageUrl)
  if (!host) return 'inbox_no_page'
  if (isPortalHost(host) || isCunaHost(host) || under(host, DIRECTORY_HOSTS)) return 'portal_page'
  // The address is AT the domain of the page it was read on, exactly:
  // info@examplerealty.com on www.examplerealty.com. Not a subdomain's
  // address, not another firm's address quoted on this page.
  if (registrableDomain(host) !== domain) return 'inbox_other_domain'
  return null
}

// ---------------------------------------------------------------- whose page an agent's own address was read on
// The owner's rule again ("only an address the broker or their brokerage
// publishes publicly for inquiries about that place"), applied to the
// agent's OWN address since 2026-12-29. Until then any page that was not a
// listing portal could supply it: a directory, a news story, another firm,
// a namesake's employer. Now the page must be one of two, each tied to the
// listing by words the SERVER read in the cited passage of the listing's own
// page, never by the model's word, a page title, or another page of a site:
//   'brokerage_site'  the page is on the website of the brokerage named in
//                     the listing's passage: the model's name for the firm
//                     stands there as adjacent words and the page's DOMAIN
//                     spells it whole (firmOwnsPage with no titles), or the
//                     passage names a firm of KNOWN_FIRM_SITES and the page
//                     is on that firm's site
//   'agent_site'      the page's domain is the agent's first and last name,
//                     whole, and the cited passage speaks of real estate
// In both the address must be at that site's own domain (or the firm's
// known mail domain) or a free-mail one; a third domain's address proves
// nothing. Never a directory, a people-search or data site, an association
// roster, a social network, a review site, a site-builder's shared domain,
// or a .gov, .edu or .mil host: their terms are not Cuna's to work around,
// and such a page says nothing about who wrote it. The lists cannot be
// complete, which is why each kind needs its own tie as well.
// Known limits, written down on purpose: someone who registers a look-alike
// of a brokerage's domain and gets it into the search results can pass as
// 'brokerage_site'; a namesake who is ALSO in real estate with a site in
// their own name can pass as 'agent_site'. A firm whose domain is an abbreviation is refused until
// it is added to KNOWN_FIRM_SITES.
// A wrong "no" costs a renter one message. A wrong "yes" emails a stranger.
const AGENT_SITE_FILLER = ['team', 'group', 'realty', 'realestate', 'realtor', 'homes', 'home', 'properties', 'nyc', 'sells', 'the']
const TRADE_WORDS = /\b(real estate|realtors?|realty|listing agent|leasing agent)\b/i
// Firms whose website does not spell their name, kept by hand. `names` are
// read in the listing's passage as whole words (apostrophes and other
// punctuation aside); `mail` are extra domains the firm's agents write from.
// Add a firm only after reading its own website.
export const KNOWN_FIRM_SITES = [
  { names: ['douglas elliman'], site: 'elliman.com' },
  { names: ['brown harris stevens'], site: 'bhsusa.com' },
  { names: ['sothebys international realty'], site: 'sothebysrealty.com', mail: ['sothebys.realty'] },
  { names: ['coldwell banker warburg'], site: 'cbwarburg.com' },
  { names: ['engel volkers', 'engel voelkers'], site: 'evrealestate.com' },
  { names: ['leslie j garfield', 'leslie garfield'], site: 'lesliegarfield.com' },
  { names: ['silver line realty group'], site: 'slrgrp.com' },
  { names: ['nest seekers'], site: 'nestseekers.com' },
  { names: ['r new york'], site: 'rnewyork.com' },
  { names: ['elegran'], site: 'elegran.com' },
]
const plainWords = (t) => ' ' + String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' '
// The known firm whose site this is, when the listing's passage names it.
function knownFirmFor(site, listingPassage) {
  const text = plainWords(listingPassage)
  return KNOWN_FIRM_SITES.find(f => f.site === site && f.names.some(n => text.includes(' ' + n + ' '))) || null
}
// A typed home has no listing page to read the firm on: the passage with
// the address must itself speak of a listing or of real estate.
const LISTING_WORDS = /\b(listed by|listing by|for rent|for sale|for lease)\b/i
const FIRM_SITE_ENDINGS = /\.(com|net|nyc|realty|realestate)$/
// The page alone, by its host. null = this kind of page may be read.
// Also the send-time check in api/_outside-store.js.
export function personalPageProblem(pageUrl) {
  const host = hostOf(pageUrl)
  if (!host) return 'personal_no_page'
  if (isPortalHost(host) || isCunaHost(host) || under(host, DIRECTORY_HOSTS)) return 'portal_page'
  if (under(host, SHARED_HOSTS)) return 'personal_shared_host'
  if (/\.(gov|edu|mil)$/.test(host)) return 'personal_shared_host'
  return null
}
// Every reading of a domain's name with trade words taken off either end
// ("thejaneroeteam" -> "janeroe"), the untouched one included, so a name
// that itself starts or ends like a filler ("theresalopez") is still read.
function siteCores(core) {
  const seen = new Set([core]); const todo = [core]
  while (todo.length) {
    const c = todo.pop()
    for (const f of AGENT_SITE_FILLER) {
      for (const next of [c.endsWith(f) ? c.slice(0, -f.length) : '', c.startsWith(f) ? c.slice(f.length) : '']) {
        if (next.length >= 4 && !seen.has(next)) { seen.add(next); todo.push(next) }
      }
    }
  }
  return seen
}
// Which of the two the page is, or '' when it is neither.
//   listedFirm      the model's name for the brokerage, ONLY when the server
//                   read it in the listing's passage; '' otherwise
//   listingPassage  the cited passage(s) of the listing's own page
//   passage         the cited passage the address stands in (not its title)
export function personalSource({ email, pageUrl, tokens, listedFirm = '', listingPassage = '', passage = '' } = {}) {
  if (personalPageProblem(pageUrl)) return ''
  const site = registrableDomain(hostOf(pageUrl))
  if (!site) return ''
  const domain = String(email || '').trim().toLowerCase().split('@')[1] || ''
  const free = FREE_MAIL.has(domain) || under(domain, [...FREE_MAIL])
  const known = knownFirmFor(site, listingPassage)
  if (known && (domain === site || free || (known.mail || []).includes(domain))) return 'brokerage_site'
  if (domain !== site && !free) return ''          // a third domain's address proves nothing here
  // A firm's name on another ending (compass.io) is usually another company.
  if (listedFirm && FIRM_SITE_ENDINGS.test(site) && firmOwnsPage({ domain: site, titles: [], brokerage: listedFirm })) return 'brokerage_site'
  const t = Array.isArray(tokens) ? tokens : []
  if (t.length >= 2 && TRADE_WORDS.test(String(passage))) {
    const first = t[0].replace(/[^a-z]/g, ''); const last = t[t.length - 1].replace(/[^a-z]/g, '')
    const core = site.split('.').slice(0, -1).join('').replace(/[^a-z0-9]/g, '')
    if (first.length >= 2 && last.length >= 2 && (first + last).length >= 6) {
      const cores = siteCores(core)
      if (cores.has(first + last) || cores.has(last + first)) return 'agent_site'
    }
  }
  return ''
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
//   c. the address fits the agent: the part before the @ IS their name in a
//      usual shape (jane.roe@, jroe@, janer@), or it fits more loosely (one
//      name alone, their initials, a short form, their name among other
//      letters) AND the name stands within NAME_TO_ADDRESS_CHARS characters
//      of the address with no other address and no other person's name in
//      between (since 2026-12-29: jrivers@ beside "John Rivers" used to pass
//      for Jane Roe on one shared letter)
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
  // The agent's own name words: whole, without accents, and the parts of an
  // O'Brien or a Lopez-Garcia (brien, obrien, lopez, garcia, lopezgarcia).
  const own = new Set()
  for (const t of tokens) { for (const v of [t, fold(t)]) { own.add(v); own.add(v.replace(/[^a-z\u00c0-\u024f]/g, '')); for (const part of v.split(/['-]+/)) if (part) own.add(part) } }
  const words = new Set(fold(blank).toLowerCase().split(new RegExp(`[^${LETTER}]+`)).filter(w => w.length >= 3 && !own.has(w)))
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
  const first = lettersOf(fold(tokens[0])); const last = lettersOf(fold(tokens[tokens.length - 1]))
  if (!first || !last) return false
  const fi = first[0]; const li = last[0]
  // The mailbox as letters, with trade words taken off either end (jroenyc).
  const raw = lettersOf(local)
  let flat = raw
  for (let again = true; again;) {
    again = false
    for (const n of LOCAL_NOISE) {
      if (flat.length > n.length + 1 && flat.endsWith(n)) { flat = flat.slice(0, -n.length); again = true }
      else if (flat.length > n.length + 1 && flat.startsWith(n)) { flat = flat.slice(n.length); again = true }
    }
  }
  if (!flat) return false
  // c1. The mailbox IS the agent's name in a usual shape: nothing else to ask.
  // (Read both ways: "theresa" must not lose its "the".)
  const whole = new Set([first + last, last + first, fi + last, first + li, last + fi])
  if (whole.has(flat) || whole.has(raw)) return true
  // c2. A weaker fit: one of their names alone, their initials (jr, jmr), a
  // short form of the first name (chris for Christopher), or their name with
  // other letters around it. A colleague can fit these too (jr@ is Jay
  // Ruiz's, mroe@ is Michael Roe's), so the agent's name must stand close to
  // the address with no other address AND no other person's name between.
  const weak = raw === first || raw === last || flat === first || flat === last || flat === fi + li || flat === li + fi ||
    (flat.length === 3 && flat[0] === fi && flat[2] === li) ||
    (flat.length >= 3 && first.length > flat.length && first.startsWith(flat)) ||
    [first, last].some(t => t.length >= 3 && flat.includes(t))
  if (!weak) return false
  return mine.some(e => spans.some(n => {
    const gap = n.end <= e.start ? e.start - n.end : n.start >= e.end ? n.start - e.end : 0
    if (gap > NAME_TO_ADDRESS_CHARS) return false
    const lo = Math.min(n.end, e.end); const hi = Math.max(n.start, e.start)
    if (all.some(o => o !== e && o.start >= lo && o.end <= hi)) return false
    return !otherPersonIn(blank.slice(lo, hi), own)
  }))
}
// Accents off, for comparing a name with a mailbox (Ruíz and jruiz@).
const fold = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss')
// Capitalised words that are a title, a trade or a place, not a person.
const NOT_A_NAME = new Set(['licensed', 'real', 'estate', 'salesperson', 'broker', 'brokers', 'brokerage', 'associate', 'senior', 'junior', 'agent', 'agents', 'sales', 'leasing', 'listing', 'rental', 'rentals', 'director', 'manager',
  'managing', 'principal', 'founder', 'partner', 'president', 'vice', 'owner', 'team', 'group', 'realty', 'realtor', 'properties', 'property', 'company', 'office', 'email', 'mail', 'phone', 'mobile', 'cell', 'tel', 'direct', 'fax',
  'contact', 'call', 'text', 'our', 'the', 'and', 'for', 'with', 'about', 'meet', 'new', 'york', 'city', 'brooklyn', 'manhattan', 'queens', 'bronx', 'staten', 'island', 'nyc', 'llc', 'inc', 'corp', 'view', 'all', 'listings', 'specialist', 'advisor', 'consultant', 'member', 'license', 'languages', 'english', 'spanish'])
// Does this stretch of a passage name another person? Two capitalised words
// side by side, neither a title word nor one of the agent's own names
// ("Jay Ruiz", "Michael Roe" when the agent is Jane Roe). Unsure counts as
// yes: this only ever turns a weak fit into "not found".
function otherPersonIn(stretch, own) {
  const words = [...String(stretch || '').matchAll(/(?<![\p{L}\p{M}'’-])\p{Lu}[\p{L}\p{M}'’-]+/gu)].map(m => ({ w: fold(m[0]).toLowerCase(), start: m.index, end: m.index + m[0].length }))
  const person = (x) => !NOT_A_NAME.has(x.w.replace(/[^a-z]/g, ''))
  for (let k = 0; k + 1 < words.length; k++) {
    const a = words[k]; const b = words[k + 1]
    const between = stretch.slice(a.end, b.start)
    if (!/^(?:[ \t]+|[ \t]+\p{Lu}\.?[ \t]+)$/u.test(between)) continue      // side by side, or one middle initial
    if (!person(a) || !person(b)) continue
    if (own.has(a.w) && own.has(b.w)) continue                               // the agent's own name again
    return true
  }
  return false
}
const FIRM_NOISE = new Set(['real', 'estate', 'realty', 'group', 'the', 'and', 'inc', 'llc', 'corp', 'co', 'company', 'properties', 'property', 'brokerage', 'of', 'nyc', 'new', 'york'])
const firmWords = (brokerage) => basic(brokerage, 120).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !FIRM_NOISE.has(w))
function namesFirm(text, brokerage) {
  const words = firmWords(brokerage)
  return words.length > 0 && words.every(w => hasWord(text, w))
}
// A text names the brokerage when the firm's name stands in it as adjacent
// words, in order and on one line. A name with two or more words of its own
// ("Brown Harris Stevens", "Douglas Elliman Real Estate") is named by those
// words next to each other. A name with ONE word of its own ("Example
// Realty", "Corcoran Group") is named only in full: "Example" alone also
// stands in "12 Example Street". The words merely occurring somewhere is not
// the firm's name, and a name with no word of its own ("New York Realty
// Group"), or only a very short one, names nothing.
const FIRM_SUFFIX = new Set(['inc', 'llc', 'corp', 'co', 'company', 'ltd', 'lp'])
export function namesFirmAdjacent(text, brokerage) {
  const own = firmWords(brokerage)
  if (!own.length || own.join('').length < 4) return false
  const sep = '[^a-z0-9\\n]{1,3}'
  let pattern
  if (own.length >= 2) {
    pattern = own.map(escapeRe).join(`${sep}(?:(?:${[...FIRM_NOISE].join('|')}|&)${sep}){0,2}`)
  } else {
    const all = basic(brokerage, 120).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    while (all.length > 1 && all[0] === 'the') all.shift()
    while (all.length > 1 && FIRM_SUFFIX.has(all[all.length - 1])) all.pop()
    pattern = all.map(escapeRe).join(sep)
  }
  return new RegExp('(?<![a-z0-9])' + pattern + '(?![a-z0-9])', 'i').test(String(text || ''))
}
// Is this page the brokerage's own website? Decided by the DOMAIN the
// address is at, never by a page title alone: a directory, a franchise
// platform or a building's site can put any firm's name in a title, and
// brokerages show each other's listings ("Listing courtesy of ...") next to
// their own contact address. ALL of these must hold:
//   a. the firm has a word of its own. A place or a trade word is not one
//      ("Manhattan", "City", "Park", "Homes", "Living" ...): half the firms
//      in the city share them. "City Realty" has none, so no inbox is ever
//      taken for it.
//   b. the domain, without its ending, is made ONLY of the firm's words, in
//      the order of its name, with trade words between or after them
//      ("examplerealty", "elliman", "corcorangroupnyc"), and holds at least
//      one of the firm's own words; or it is the firm's initials, three or
//      more, with such words after them ("bhsusa"). One shared word inside a
//      longer domain is not enough: "manhattanliving" is not "Manhattan Peak
//      Group", and "12examplestreet" is not "Example Realty".
//   c. unless the domain spells out every word of the name, the page's title
//      must name the firm as well, in its first or its last part and with
//      nothing else there ("Contact | Douglas Elliman" on elliman.com).
// A wrong "no" costs a renter one message. A wrong "yes" sends their message
// to another firm.
const FIRM_COMMON = new Set([
  'manhattan', 'brooklyn', 'queens', 'bronx', 'harlem', 'staten', 'island', 'astoria', 'village', 'heights', 'midtown', 'downtown',
  'uptown', 'east', 'west', 'north', 'south', 'side', 'city', 'town', 'park', 'metro', 'urban', 'empire', 'gotham', 'hudson',
  'homes', 'home', 'house', 'living', 'apartments', 'apartment', 'rentals', 'rental', 'residential', 'residences', 'management',
  'realtors', 'realtor', 'associates', 'partners', 'international', 'services', 'holdings', 'development', 'luxury', 'prime',
  'premier', 'elite', 'best', 'first', 'american', 'national', 'global', 'modern', 'spaces', 'space', 'team', 'agency', 'living',
])
const DOMAIN_FILLER = new Set([...FIRM_NOISE, 'ny', 'usa', 're', 'realestate', 'homes', 'team', 'intl', 'residential', 'llc'])
const titleParts = (title) => String(title || '').split(/\s+[|\u2013\u2014\u00b7:-]+\s+|\s*[|\u00b7]\s*/).map(p => p.trim()).filter(Boolean)
// Does one part of a title consist of the firm's name and nothing else of
// its own (trade and place words may stand around it)?
function partIsFirm(part, brokerage) {
  if (!namesFirmAdjacent(part, brokerage)) return false
  const mine = new Set(basic(brokerage, 120).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  return basic(part, 200).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    .every(w => mine.has(w) || FIRM_NOISE.has(w) || FIRM_COMMON.has(w) || FIRM_SUFFIX.has(w))
}
export function firmOwnsPage({ domain, titles, brokerage }) {
  const words = firmWords(brokerage)
  const own = words.filter(w => !FIRM_COMMON.has(w))
  if (!own.length || own.join('').length < 4) return false                    // a
  const core = String(domain || '').toLowerCase().split('.').slice(0, -1).join('').replace(/[^a-z0-9]/g, '')
  if (!core) return false
  const fillers = [...DOMAIN_FILLER].sort((x, y) => y.length - x.length)
  // Reads `core` from `at` as the firm's words from index `from` on, in
  // order, with fillers anywhere. -> the best reading: how many of the
  // firm's words, and whether one of its own was among them; null = no reading.
  const read = (at, from, used, hadOwn) => {
    if (at === core.length) return { used, hadOwn }
    let best = null
    const keep = (r) => { if (r && (!best || (r.hadOwn && !best.hadOwn) || (r.hadOwn === best.hadOwn && r.used > best.used))) best = r }
    for (let i = from; i < words.length; i++) {
      if (core.startsWith(words[i], at)) keep(read(at + words[i].length, i + 1, used + 1, hadOwn || !FIRM_COMMON.has(words[i])))
    }
    for (const f of fillers) if (core.startsWith(f, at)) keep(read(at + f.length, from, used, hadOwn))
    return best
  }
  let whole = false
  let fits = false
  const r = read(0, 0, 0, false)
  if (r && r.hadOwn) { fits = true; whole = r.used === words.length }
  if (!fits) {
    // The initials of the whole name, three or more ("bhs" + "usa").
    const initials = words.map(w => w[0]).join('')
    if (initials.length >= 3 && core.startsWith(initials)) {
      const rest = core.slice(initials.length)
      const onlyFillers = (t) => t === '' || fillers.some(f => t.startsWith(f) && onlyFillers(t.slice(f.length)))
      fits = onlyFillers(rest)
    }
  }
  if (!fits) return false                                                     // b
  if (whole) return true
  return (titles || []).some(t => {                                           // c
    const parts = titleParts(t)
    return parts.length > 0 && (partIsFirm(parts[0], brokerage) || partIsFirm(parts[parts.length - 1], brokerage))
  })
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
//   2a. (the agent's own address only, since 2026-12-29) the page is on the
//      site of the brokerage read in the listing's passage, or on the
//      agent's own site, and never a directory, a data site, a social
//      network or a shared host (personalPageProblem, personalSource)
//   4. the address is not a portal relay, a shared mailbox or a non-US domain
//   5. the agent is tied to this listing: their name is on the listing's own
//      page or site in what the search returned, or the address is on the
//      listing's own site
//      For a home the person told Cuna about (`typed`, see typedHomeUrl):
//      a page the searches returned holds that street address AND names the
//      agent; or the person named the agent and the firm, and the page the
//      address was read on names that firm (or the address is at the firm's
//      own domain). The person's words never stand in for rules 1 to 4.
// The brokerage's inquiries inbox (info@, leasing@, rentals@ ...; see
// INQUIRY_MAILBOXES) is the one exception to "never a shared mailbox", and
// it replaces rule 2 only. It is accepted when ALL of these hold as well as
// rules 1 and 3:
//   6. the address is at the domain of the page it was read on, and that is
//      not a free-mail domain or a site many people publish on (inboxProblem)
//   7. the cited passage itself (not the page's title) names the listing's
//      agent or the brokerage, as adjacent words
//   8. the page is that brokerage's own: its domain or its title carries the
//      firm's name (firmOwnsPage). So a brokerage must be known.
//   9. the brokerage is the one named on the listing (in what the search
//      returned for the listing's page or site); and when the passage names
//      only the agent, the agent is tied to the listing by rule 5 too.
//      For a typed-in home the person's own words are not enough: a page
//      the searches returned holds the street address they typed and names
//      the firm, or they named the firm and the agent AND that agent's name
//      stands on the firm's page the address was read on.
//  10. the name on the contact is the agent's only when the server read it
//      (on the listing's page or site, or on that firm's page); otherwise
//      the contact carries the brokerage's name in its place. The model's
//      name for the agent is never passed on unread.
// -> { ok: true, contact: { name, brokerage, email, source_url, source_site, rule } }
//    rule: 'personal' | 'brokerage_inbox'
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
  // A shared mailbox is refused, as it always was, unless it is an inquiries
  // inbox; that one goes on to rules 6 to 9 below instead of rule 2.
  const inbox = problem === 'role_mailbox' && isInquiryInbox(claimed)
  if (problem && !inbox) return { ok: false, why: problem }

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
    const text = noAddresses(pageText(c.key))
    // 5. tied to this listing
    const tiedNow = () => (!isCunaHost(cardHost) && (namesAgent(noAddresses(listingText), tokens) || (cardHost && c.host === cardHost))) ||
      tiedByWhatWasTyped({ typed, tokens, email: claimed, contactText: text, known, cites })
    const brokerage = basic(claim?.brokerage, 120)
    const firm = brokerage && brokerage.toLowerCase() !== 'none' ? brokerage : ''
    if (inbox) {
      // 6. the address and the page it was read on
      const mismatch = inboxProblem(claimed, c.url)
      if (mismatch) { why = mismatch; continue }
      if (!firm) { why = 'inbox_no_brokerage'; continue }
      // 7. the passage itself names the agent or the brokerage. The page's
      // title does not count: a footer line under any title names no one.
      const passage = noAddresses(c.text)
      const byAgent = namesAgent(passage, tokens)
      const byFirm = namesFirmAdjacent(passage, firm)
      if (!byAgent && !byFirm) { why = 'inbox_passage_names_no_one'; continue }
      // 8. the page is this brokerage's own
      if (!firmOwnsPage({ domain: claimed.split('@')[1], titles: [c.title, known.get(c.key)?.title || ''], brokerage: firm })) { why = 'inbox_not_the_brokerage'; continue }
      // 9. the brokerage is the one on the listing
      const firmTied = (!isCunaHost(cardHost) && namesFirmAdjacent(noAddresses(listingText), firm))
        || firmTiedByWhatWasTyped({ typed, firm, known, cites, firmPageText: text })
      if (!firmTied || !(byFirm || tiedNow())) { why = 'not_tied_to_listing'; continue }
      // 10. the name. An inbox is the firm's, so the agent's name is not
      // what made it acceptable, and the model's word for it is only a
      // hint. It is kept when the server can read it itself: on the
      // listing's own page or site, or on the firm's page the address was
      // read on. Otherwise the contact is the brokerage, by its own name.
      const nameRead = (!isCunaHost(cardHost) && namesAgent(noAddresses(listingText), tokens)) || namesAgent(text, tokens)
      return {
        ok: true,
        contact: { name: nameRead ? name : firm, brokerage: firm, email: claimed, source_url: String(c.url).slice(0, 600), source_site: siteName(c.url) || c.host, rule: 'brokerage_inbox' },
      }
    }
    // 2. the passage names the agent and the address is theirs. Checked in
    // the one passage that holds the address (with its page title), never
    // across a whole page: a team page names many people.
    if (!addressBelongsTo(c.title + ' \n ' + c.text, claimed, tokens)) { why = 'page_does_not_name_agent'; continue }
    if (!tiedNow()) { why = 'not_tied_to_listing'; continue }
    // 2a. and the page is their brokerage's or their own. The brokerage
    // counts only when the server read its name in the cited passage of the
    // listing's OWN page (never a title, never another page of that site),
    // or, for a typed home, by the typed-home rule with real estate named in
    // the passage: the model calling a site "the brokerage" proves nothing.
    const pageNo = personalPageProblem(c.url)
    if (pageNo) { why = pageNo; continue }
    const listingPassage = isCunaHost(cardHost) ? '' : noAddresses(cites.filter(x => x.key === cardKey).map(x => x.text).join(' \n '))
    const listedFirm = firm && (namesFirmAdjacent(listingPassage, firm)
      || ((TRADE_WORDS.test(c.text) || LISTING_WORDS.test(c.text)) && firmTiedByWhatWasTyped({ typed, firm, known, cites, firmPageText: text }))) ? firm : ''
    if (!personalSource({ email: claimed, pageUrl: c.url, tokens, listedFirm, listingPassage, passage: c.text })) { why = 'personal_not_their_site'; continue }
    const shown = firm && (namesFirm(text, firm) || namesFirm(listingText, firm)) ? firm : ''
    return {
      ok: true,
      contact: { name, brokerage: shown, email: claimed, source_url: String(c.url).slice(0, 600), source_site: siteName(c.url) || c.host, rule: 'personal' },
    }
  }
  return { ok: false, why }
}

// Rule 9 for a home the person told Cuna about: they named this firm and an
// agent whose name the firm's page shows, or a page the searches returned
// holds the street address they typed and names the firm.
function firmTiedByWhatWasTyped({ typed, firm, known, cites, firmPageText = '' }) {
  if (!typed) return false
  const said = basic(typed.brokerage, 120)
  // What a person types proves nothing by itself: anyone can type a firm's
  // name next to an invented agent. So the agent they named must stand, as
  // adjacent words, on the firm's own page the address was read on.
  const agent = nameTokens(typed.agent)
  if (said && firmWords(said).join(' ') === firmWords(firm).join(' ') && firmWords(firm).length > 0
    && agent.length >= 2 && namesAgent(firmPageText, agent)) return true
  const address = basic(typed.address, 80)
  if (!address) return false
  for (const [key, page] of known) {
    const text = [page?.title || '', ...cites.filter(c => c.key === key).map(c => c.title + ' \n ' + c.text)].join(' \n ')
    if (addressStands(address, text) && namesFirmAdjacent(text.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, ' '), firm)) return true
  }
  return false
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

// The agent's address never goes to the browser (round 2026-12-29, item 10).
// The renter sees the name, the brokerage and the page it came from; the
// address travels as `contact.ref`: sealed with a key only the server has
// (AES-256-GCM, a fresh random start each time, so two lookups of one agent
// do not give the same text). It comes back with the send, the server opens
// it, and the proof above is then checked against the opened address as
// before. Nothing can be read from it or changed in it in between.
const sealKey = (env) => {
  const secret = linkSecret(env)
  return secret ? createHash('sha256').update('cuna-outside-contact-seal-v1|' + secret).digest() : null
}
export function sealAddress(email, env = process.env) {
  const key = sealKey(env)
  const e = String(email || '').trim().toLowerCase()
  if (!key || !ADDRESS.test(e)) return ''
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(e, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}
export function openAddress(ref, env = process.env) {
  const key = sealKey(env)
  const raw = String(ref || '')
  if (!key || !/^[A-Za-z0-9_-]{40,480}$/.test(raw)) return ''
  try {
    const buf = Buffer.from(raw, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12))
    decipher.setAuthTag(buf.subarray(12, 28))
    const e = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8')
    return ADDRESS.test(e) ? e : ''
  } catch { return '' }
}
// What the browser gets for a contact the server verified: everything but
// the address, plus the sealed address.
export function contactForBrowser(contact, env = process.env) {
  const email = String(contact?.email || '').toLowerCase()
  return {
    name: String(contact?.name || ''), brokerage: String(contact?.brokerage || ''),
    source_url: String(contact?.source_url || ''), source_site: String(contact?.source_site || ''),
    rule: contactRule(email), ref: sealAddress(email, env),
  }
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
// So the email reads as what it is, a lead: a small label, a card that says
// who it is from, which listing and what they wrote, ONE button to answer,
// and the small print at the foot (one line about Cuna, the stop link, the
// postal address). The first email may carry one more thing, and only while
// OUTSIDE_CLAIM_ENABLED is on and script 69 is applied (api/_claim.js): the
// agent pitch and the "Add your photos" button. There is nothing to buy.
export const REPLY_LINE = 'Or just reply to this email.'
export const STOP_LABEL = "Don't email me again"
export const OUTSIDE_LEAD_LABEL = 'New lead through Cuna'
// The owner's pitch to agents as on /for-brokers, except that this agent is
// not on Cuna, so the email says "listings" where the site says its own word
// (AGENT_PITCH_OUTSIDE in src/lib/landingContent.js), and the button under it.
// One short sentence in front ties it to the lead the agent is reading.
export const CLAIM_BRIDGE = 'Want more leads like this?'
export const CLAIM_PITCH = `${CLAIM_BRIDGE} ${AGENT_PITCH_OUTSIDE.headline} ${AGENT_PITCH_OUTSIDE.text}`
export const CLAIM_BUTTON = 'Add your photos to this listing on Cuna'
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

// "New lead: 2 bed in Astoria from Sam"
// "New lead: 2 bed at 123 Main St #4B from Sam"
// "New lead: 350 W 42nd St Apt 12B from Sam"      (typed in, no bedrooms)
// "New lead: one of your listings from Sam"
// Built only from the saved labels and the sender's first name, so it is the
// same for every email in one conversation and they thread. Where the home
// was seen is said in the email's card, not here.
//
// With LEAD_EMAIL_V2 on ({ v2: true }) it is the lead line every lead email
// shares, with no name in it; a home with no address is named by its area:
// "New lead from Cuna: 2 bed in Astoria"
// "New lead from Cuna: 2 bed at 123 Main St #4B"
export function outsideSubject(listing, renterName = '', { v2 = false } = {}) {
  const typed = isTypedUrl(listing?.url)
  const beds = headerText(listing?.beds, 30)
  const label = headerText(listing?.area, 60)
  const isAddress = !!label && (typed || startsWithHouseNumber(label))
  let home
  if (isAddress) home = `${beds ? beds + ' at ' : ''}${label}`
  else if (typed) home = 'one of your listings'
  else if (beds) home = `${beds}${label ? ' in ' + label : ''}`
  else home = `your listing${label ? ' in ' + label : ''}`
  if (v2 === true) return leadSubject(home)
  const first = headerText(firstName(renterName), 40)
  return headerText(`New lead: ${home}${first ? ' from ' + first : ''}`, 200)
}

// The email an outside agent gets: the first one and any later one in the
// same conversation.
//   renterName  the sender's name (never their email address)
//   messages    [{ body, created_at }] read back from the database
//   listing     { url, site, beds, area }  short labels and the link only
//   stopUrl     the signed "Don't email me again" link
//   replyTo     the agent's own signed relay address: the Reply button opens
//               a new email to it. Left out, there is no button and the
//               "Reply to this email" line does the work alone.
//   claimUrl    the signed "Add your photos" link, handed in for the FIRST
//               email only and only when the claim feature is on, script 69
//               is applied and the agent may be written to. Left out, the
//               email carries no pitch and no second button.
// Whether the home is for rent or for sale is not saved with the
// conversation, so this email never says "renter" or "buyer": it uses the
// person's name.
//
// v2 (LEAD_EMAIL_V2, handed in by the caller; left out, the email is exactly
// what it always was) is the second design, renderOutsideLeadV2() below. It
// reads four more things:
//   kind        'sale' or 'rent' when the caller knows it (the first email:
//               the card says so). Left out, the email uses the person's
//               first name where it would say "This renter" or "This buyer".
//   moveIn      the renter's move-in date when they share it
//               (LEAD_EMAIL_SHARE), '' otherwise
//   sourceSite  the name of the site the agent's address was read on, for
//               the "You got this because" line
//   brokersUrl  the /for-brokers page: where "Post your Cuna free" goes when
//               there is no claim link
//
// subjectV2: which subject the email carries, when the caller knows what
// this conversation started with (leadSubjectV2() in api/_lead-email.js).
// Left out, the subject goes with the design.
export function renderOutsideLeadEmail({ renterName, messages, listing, stopUrl, replyTo = '', claimUrl = '', v2 = false, kind = '', moveIn = '', sourceSite = '', brokersUrl = '', subjectV2 = undefined }) {
  const newSubject = subjectV2 === undefined ? v2 === true : subjectV2 === true
  if (v2 === true) return renderOutsideLeadV2({ renterName, messages, listing, stopUrl, replyTo, claimUrl, kind, moveIn, sourceSite, brokersUrl, newSubject })
  const who = plainName(renterName) || 'Someone on Cuna'
  const first = firstName(renterName) || 'them'
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const many = list.length > 1
  const subject = outsideSubject(listing, renterName, { v2: newSubject })
  const { what, site, beds, isAddress } = outsideHome(listing)
  // A home the person told Cuna about has no page to link to.
  const url = isTypedUrl(listing?.url) ? '' : listingLink(listing?.url)
  // "123 Main St #4B (2 bed)": the bedrooms follow an address; an area
  // label already carries them ("your 2 bed listing in Astoria").
  // The card's line starts with a capital: "Your 2 bed listing in Astoria".
  const home = what.charAt(0).toUpperCase() + what.slice(1) + (isAddress && beds ? ` (${beds})` : '') + (site ? `, seen on ${site}` : '')
  const linkLabel = `The listing on ${site || 'the web'}`
  // One line under the button: replying to the email does the same thing.
  const replyLine = REPLY_LINE
  const replyNote = `It reaches ${first} through Cuna, without attachments.`
  const about = passedOnLine(first)
  const replyUrl = mailtoUrl(replyTo, 'Re: ' + subject)
  const replyButton = first === 'them' ? 'Reply' : `Reply to ${first}`
  const claim = /^https:\/\//.test(String(claimUrl || '')) ? String(claimUrl) : ''

  const htmlMessages = list.map((m, i) => (many
    ? `<span style="display:block;margin:${i ? '10px' : '0'} 0 2px;color:#6B5E57;font-size:12px">${esc(messageTime(m.created_at))}</span>` : '') + mailWords(m.body)).join('')

  const html = mailFrame(
    mailLabel(OUTSIDE_LEAD_LABEL)
    + mailCard([
      ['From', esc(who)],
      ['Home', esc(home) + (url ? `<br/>${mailLink(url, linkLabel)}` : '')],
      ['Message', htmlMessages],
    ])
    + (replyUrl ? mailButton(replyUrl, replyButton) : '')
    + mailP(`${esc(replyLine)} ${esc(replyNote)}`)
    + (claim
      ? '<div style="border-top:1px solid #E0D4C4;margin:18px 0 14px"></div>' + mailP(esc(CLAIM_PITCH)) + mailButtonQuiet(claim, CLAIM_BUTTON)
      : ''),
    [
      esc(about),
      `<a href="${esc(stopUrl)}" style="color:#6B5E57;text-decoration:underline">${esc(STOP_LABEL)}</a>`,
      OUTSIDE_POSTAL_ADDRESS ? esc(OUTSIDE_POSTAL_ADDRESS) : '',
    ],
  )

  const text = mailText([
    OUTSIDE_LEAD_LABEL, '',
    `From: ${who}`,
    `Home: ${home}`,
    url ? `${linkLabel}: ${url}` : null, '',
    'Message:',
    ...list.flatMap(m => [many ? messageTime(m.created_at) : null, m.body, '']),
    `${replyLine} ${replyNote}`, '',
    claim ? CLAIM_PITCH : null,
    claim ? `${CLAIM_BUTTON}: ${claim}` : null, claim ? '' : null,
    about,
    `${STOP_LABEL}: ${stopUrl}`,
    OUTSIDE_POSTAL_ADDRESS || null,
  ])

  return { subject, html, text }
}

// The second design of the email an outside agent gets (api/_lead-email.js).
// From the top: who is interested in which home, one line of what they are
// looking for, where the home was seen, their message in their own words,
// ONE button ("Reply to Sam", a new email to the agent's own signed relay
// address), then "Post your Cuna free", and the small print: why they got
// this, that Cuna is not the person's agent or broker, the one-click
// "Don't email me again" and the postal address.
// "Or just hit reply" is always true here: an outside email is only ever
// sent with replies by email fully set up (outsideOn), and its Reply-To is
// that same relay address.
function renderOutsideLeadV2({ renterName, messages, listing, stopUrl, replyTo, claimUrl, kind, moveIn, sourceSite, brokersUrl, newSubject = true }) {
  const firstReal = firstName(renterName)
  const first = firstReal || 'them'
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const many = list.length > 1
  const subject = outsideSubject(listing, renterName, { v2: newSubject })
  const { what, site, beds, isAddress } = outsideHome(listing)
  const url = isTypedUrl(listing?.url) ? '' : listingLink(listing?.url)
  const heading = `${firstReal || 'Someone'} is interested in ${what}`
  // An area label already carries the bedrooms ("your 2 bed listing in
  // Astoria"); an address does not.
  const facts = lookingForLine({ beds: isAddress ? beds : '', moveIn })
  const linkLabel = `The listing on ${site || 'the web'}`
  const replyUrl = mailtoUrl(replyTo, 'Re: ' + subject)
  const replyButton = firstReal ? `Reply to ${firstReal}` : 'Reply'
  const replyLine = replyUrl ? HIT_REPLY_LINE : HIT_REPLY_ONLY_LINE
  const replyNote = `It reaches ${first} through Cuna, without attachments.`
  // Where the second button goes: the claim link when there is one (the
  // first email, with the claim feature on), otherwise the page for agents.
  const claim = /^https:\/\//.test(String(claimUrl || '')) ? String(claimUrl) : ''
  const postUrl = claim || (/^https:\/\//.test(String(brokersUrl || '')) ? String(brokersUrl) : '')
  const role = kind === 'sale' ? 'This buyer' : kind === 'rent' ? 'This renter' : (firstReal || 'This person')
  const pitch = postFreeLine(role)
  const why = whyLine({ sourceSite: headerText(sourceSite, 60), first: firstReal })
  const about = passedOnLine(first)

  const html = leadShell({
    title: subject,
    preheader: preheaderOf(firstReal, list, heading),
    body: leadHeading(heading)
      + leadFacts(facts)
      + (site || url ? leadSmall((site ? esc(`Seen on ${site}.`) + ' ' : '') + (url ? leadLink(url, linkLabel) : '')) : '')
      + leadMessage(list.map(m => ({ body: m.body, time: many ? messageTime(m.created_at) : '' })))
      + (replyUrl ? leadButton(replyUrl, replyButton) : '')
      + leadSmall(`${esc(replyLine)} ${esc(replyNote)}`)
      + leadBlock({ text: pitch, url: postUrl, label: POST_FREE_BUTTON }),
    foot: [
      esc(why),
      esc(about),
      `<a href="${esc(stopUrl)}" style="color:#6F625C;text-decoration:underline">${esc(STOP_LABEL)}</a>`,
      OUTSIDE_POSTAL_ADDRESS ? esc(OUTSIDE_POSTAL_ADDRESS) : '',
    ],
  })

  const text = mailText([
    heading,
    facts || null,
    site ? `Seen on ${site}.` : null,
    url ? `${linkLabel}: ${url}` : null, '',
    ...list.flatMap(m => [many ? messageTime(m.created_at) : null, m.body, '']),
    // The text part has no button above this line, so no "Or".
    `${HIT_REPLY_ONLY_LINE} ${replyNote}`, '',
    postUrl ? pitch : null,
    postUrl ? `${POST_FREE_BUTTON}: ${postUrl}` : null, postUrl ? '' : null,
    why,
    about,
    `${STOP_LABEL}: ${stopUrl}`,
    OUTSIDE_POSTAL_ADDRESS || null,
  ])

  return { subject, html, text }
}

// The email the renter gets when the agent answered. The same card as every
// other message email: who answered, which home, what they wrote, one
// button to the thread, then the small print and the switch.
export function renderOutsideReplyEmail({ agentName, messages, listing, threadUrl, unsubscribe }) {
  const who = plainName(agentName) || 'The agent'
  const list = (messages || []).filter(m => m && String(m.body || '').trim())
  const many = list.length > 1
  const beds = headerText(listing?.beds, 30) || 'Home'
  const typed = isTypedUrl(listing?.url)
  const site = typed ? TYPED_SITE : headerText(listing?.site, 60) || 'the web'
  const area = headerText(listing?.area, 60)
  const where = area || `a listing on ${site}`
  const subject = typed && !area ? `${who} replied to your message` : `${who} replied about ${beds} at ${where}`
  const home = typed && !area
    ? 'A home you found on another site'
    : `${beds === 'Home' ? 'A home' : beds} at ${where}, found on ${site}`
  const replyLine = 'Reply to this email, or answer on Cuna.'
  const replyNote = 'Your reply by email is added to the conversation on Cuna. Attachments are not passed on.'
  const safety = 'This agent is not on Cuna and Cuna has not checked who they are. Never send money or personal financial information before you have confirmed who you are dealing with. Cuna never processes payments.'
  const why = 'You get this email because someone answered a message you sent through Cuna.'
  const still = 'Messages still reach you on Cuna, in your Inbox.'

  const htmlMessages = list.map((m, i) => (many
    ? `<span style="display:block;margin:${i ? '10px' : '0'} 0 2px;color:#6B5E57;font-size:12px">${esc(messageTime(m.created_at))}</span>` : '') + mailWords(m.body)).join('')
  const html = mailFrame(
    mailLabel(REPLY_LABEL)
    + mailCard([['From', esc(who)], ['Home', esc(home)], ['Message', htmlMessages]])
    + mailButton(threadUrl, REPLY_BUTTON)
    + mailP(`<strong>${esc(replyLine)}</strong> ${esc(replyNote)}`)
    + `<p style="margin:0 0 14px;line-height:1.5;color:#6B5E57;font-size:13px">${esc(safety)}</p>`,
    [esc(COMPANY_FOOTER), `${esc(why)} <a href="${esc(unsubscribe)}" style="color:#6B5E57">Unsubscribe from message emails</a>. ${esc(still)}`],
  )
  const text = mailText([
    REPLY_LABEL, '',
    `From: ${who}`,
    `Home: ${home}`, '',
    'Message:',
    ...list.flatMap(m => [many ? messageTime(m.created_at) : null, m.body, '']),
    `${REPLY_BUTTON}: ${threadUrl}`,
    `${replyLine} ${replyNote}`, '',
    safety, '',
    COMPANY_FOOTER, `${why} Unsubscribe from message emails: ${unsubscribe}`, still,
  ])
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
  // Not a "no": the daily email budget was full (api/_email-budget.js).
  tomorrow: 'Your message is saved. Cuna emails it to the agent tomorrow morning, and a reply shows up in your Inbox.',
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
