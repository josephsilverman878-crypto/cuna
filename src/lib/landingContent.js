// The words on the landing page (/) and on /for-brokers. Plain data, no
// React, because two things read it: the pages themselves and
// scripts/prerender-static.mjs, which writes the same words into static
// HTML for search engines. Change copy here and both follow.
//
// Rules for this copy: plain and short, facts about homes only (doorman,
// outdoor space, a full-service building), nothing about who lives anywhere
// or who a home suits, no promise of a feature Cuna does not have. Cuna is
// a place to find a home in New York City (never a broker or an agent).
// Nothing says what Cuna costs, with one exception: the agent pitch
// (AGENT_PITCH) says posting is free of charge. The
// page leads with homes and a plain search. The chat, "Ask Cuna", is a
// helper: one box under the search bar, drawn only while it is switched on
// (askBoxLine below). The title, the description, the hero's two lines and
// the /for-brokers words are the same whatever that switch says, and none
// of them mentions the chat.
// tests/landing.test.mjs checks these rules.
//
// Homes from other sites: the only words about them on this page are in
// the Ask Cuna box's sentence, and only while the chat's web search is on
// for the browser (WEB_SEARCH_ENABLED in src/lib/ai.js, the twin of the
// server's AI_WEB_SEARCH_ENABLED; set both together).
//
// Runs under plain Node (the pre-render script imports it), so it imports
// only ./nav.js and ./searchFilters.js, both pure, with the .js ending.
import { ROUTES } from './nav.js'
import { BEDS_OPTIONS, pricePresets } from './searchFilters.js'

export const CONTACT_EMAIL = 'support@hellocuna.com'

// The front page's pictures. Either the owner's own or licensed
// photographs, or a drawing made for Cuna in this repo (skyline.svg, drawn
// by hand as shapes; set HERO_SKYLINE to false to switch it off). Never a
// link to another site, never a stock image, never a picture made by an
// image generator. Files live in public/photos/.
// { src: '/photos/<file>', alt: '<what is in the picture>', slot: 'hero' | 'band', caption?: '<a fact about the place>' }
// Empty: the hero is a light band with type only and no picture is drawn
// anywhere. With a hero picture, white type sits over it under a dark layer,
// so pick a hero picture that is mid-toned or dark behind the words; a
// bright white wall there makes the small lines hard to read.
// The first 'hero' photo covers the hero; up to three 'band' photos each
// run the full width of the page: the first under "Most desirable", the
// rest under the line about how Cuna started.
export const HERO_SKYLINE = true
export const LANDING_PHOTOS = HERO_SKYLINE ? [{ src: '/photos/skyline.svg', alt: 'A drawing of the New York City skyline at dawn', slot: 'hero' }] : []
export const MAX_BAND_PHOTOS = 3
export function landingPhotos(list = LANDING_PHOTOS) {
  const ok = (list || []).filter(p => p && typeof p.src === 'string' && p.src.startsWith('/photos/') && String(p.alt || '').trim())
  return { hero: ok.find(p => p.slot === 'hero') || null, bands: ok.filter(p => p.slot === 'band').slice(0, MAX_BAND_PHOTOS) }
}

export const LANDING = {
  // The browser tab, search engines, link previews. index.html carries the
  // same title.
  title: 'Cuna | Find your Cuna in New York City',
  description: 'Browse Cunas (apartments and homes) for rent and for sale in New York City, from screened agents and owners. Read up on any neighborhood and get alerts.',
  // The headline uses the word for a place on Cuna ("a Cuna"). The line
  // under it is the ONE sentence that says what a Cuna is, so it keeps the
  // word "home", and it carries "no broker to hire". Neither says what Cuna
  // the company is (never a broker or an agent), and never a word about
  // money for Cuna itself.
  headline: 'Find your Cuna in New York City',
  sub: 'A Cuna is a home for rent or for sale. Reach the agent yourself, with no broker to hire.',
  // The search bar under the headline. It sends people to Browse (/feed).
  searchLabel: 'Search Cunas',
  typeLabel: 'Rent or buy',
  hoodLabel: 'Neighborhood',
  hoodAny: 'Any neighborhood',
  priceLabel: 'Max price',
  priceAny: 'No max',
  // Read out (not shown) when switching Rent / Buy takes a chosen price away.
  priceCleared: 'Max price cleared',
  bedroomsLabel: 'Bedrooms',
  searchCta: 'Search Cunas',
  searchNote: 'No account needed.',
  // The Ask Cuna box under the search bar, only while the chat is on. The
  // sentence over it is askBoxLine() below; these name the field and its
  // send button.
  askLabel: 'Ask Cuna',
  askPlaceholder: 'Ask Cuna',
  askSend: 'Send to Cuna',
  // "Most desirable": up to four Cunas for rent, highest priced first
  // (src/lib/mostDesirable.js). With none to show the section is not drawn.
  mostTitle: 'Most desirable',
  mostLead: 'The highest priced Cunas for rent on Cuna right now.',
  // One line about how Cuna started, alone under the homes.
  story: 'Cuna was started by a New Yorker who thought finding a home should feel easier.',
}

// The page title and description, and the hero's two lines. The pages and
// the pre-render script still pass the chat switch; it is ignored, so the
// answer is the same either way: the front page is about homes, not the chat.
export function landingMeta() {
  return { title: LANDING.title, description: LANDING.description }
}

// Browse, Market, Help, What can Cuna do, Terms and Privacy: the tab title and the description a search
// engine reads. The build writes them into each page's own file
// (scripts/prerender-static.mjs). The Browse title is the one Feed.jsx sets
// for rent, so the tab does not change when the app loads.
export const PAGE_META = {
  '/feed': {
    title: 'Cunas for rent in New York City | Cuna',
    description: 'Browse Cunas (apartments and homes) for rent and for sale in New York City. Filter by neighborhood, price and bedrooms, and see every fee on each Cuna.',
  },
  '/market': {
    title: 'New York City prices by neighborhood | Cuna',
    description: 'Median rents and sale prices by New York City neighborhood, from public sale records and the Cunas (apartments and homes) posted now.',
  },
  '/help': {
    title: 'Help | Cuna',
    description: 'Answers about finding a Cuna (an apartment or home) to rent or buy in New York City, and about posting your Cuna.',
  },
  // The three below are for search engines: each gets its own file with its
  // own title, description and canonical link. The What can Cuna do title
  // and description are the page's own words, written out again here
  // because this file imports nothing from capabilities.js (PAGE.title and
  // PAGE.descriptionPlain there; a test keeps the two the same). Terms.jsx
  // and Privacy.jsx set the same titles in the tab.
  '/what-cuna-does': {
    title: 'What can Cuna do? | Cuna',
    description: 'Cuna is your home-finder for New York City. Browse Cunas (apartments and homes), read up on neighborhoods, save searches, request tours, and post your own.',
  },
  '/terms': {
    title: 'Terms of Service | Cuna',
    description: 'The terms for using Cuna, the site for finding and posting Cunas (apartments and homes) to rent or buy in New York City.',
  },
  '/privacy': {
    title: 'Privacy Policy | Cuna',
    description: 'What Cuna collects when you look for or post a Cuna (an apartment or home) in New York City, why, who sees it, and the choices you have.',
  },
}

export function heroCopy() {
  return { headline: LANDING.headline, sub: LANDING.sub }
}

// The sentence over the Ask Cuna box. The owner's words, exactly. "and the
// wider web" is said only while the chat's web search is on (webOn); with
// it off the sentence promises Cuna's own homes and nothing more. The box
// and the sentence are drawn only while the chat is on; the caller checks.
export const ASK_BOX_LINE = "Tell me what you're looking for. Cuna searches its homes to find places that fit you."
export const ASK_BOX_LINE_WEB = "Tell me what you're looking for. Cuna searches its own homes and the wider web to find places that fit you."
export function askBoxLine(webOn) {
  return webOn ? ASK_BOX_LINE_WEB : ASK_BOX_LINE
}

// ---------------------------------------------------------------- the search bar
// Price choices, whole dollars: the same amounts the search bar's Price
// panel offers (pricePresets in searchFilters.js), so the plain form on the
// pre-rendered page and the bar that replaces it show the same list. A rent
// and an asking price are both shown as a plain figure: nothing here says
// "/mo".
export const PRICE_CHOICES = { rent: pricePresets('rent'), sale: pricePresets('sale') }
export function priceChoices(type) {
  return pricePresets(type)
}
export function priceChoiceLabel(n) {
  return '$' + String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

// The neighborhood picker: one group per borough in this order, names A to
// Z inside each. A borough spelled some other way is kept, after these.
export const BOROUGH_ORDER = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']
export function hoodGroups(rows) {
  const groups = new Map()
  for (const n of Array.isArray(rows) ? rows : []) {
    if (!n || !n.slug || !n.name) continue
    if (n.kind && n.kind !== 'neighborhood') continue
    const borough = String(n.borough || '').trim() || 'Other'
    if (!groups.has(borough)) groups.set(borough, [])
    groups.get(borough).push({ slug: String(n.slug), name: String(n.name) })
  }
  const rank = (b) => { const i = BOROUGH_ORDER.indexOf(b); return i < 0 ? BOROUGH_ORDER.length : i }
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([borough, hoods]) => ({ borough, hoods: hoods.sort((a, b) => a.name.localeCompare(b.name)) }))
}

// The address the search bar opens. Browse reads it with searchFromParams()
// in searchFilters.js; the names and the order are the contract:
//   /feed?type=<rent|sale>[&hood=<slug>][&price_max=<digits>][&beds_min=<0..4>]
// type is always there. The other three are left out when not chosen.
// Studio and up is beds_min=0, which IS sent.
const BEDS_VALUES = BEDS_OPTIONS.map(o => o.value).filter(v => v !== '')
export function searchHref({ type, hood, priceMax, bedsMin } = {}) {
  let href = '/feed?type=' + (type === 'sale' ? 'sale' : 'rent')
  const slug = String(hood ?? '').trim()
  if (slug) href += '&hood=' + encodeURIComponent(slug)
  const price = String(priceMax ?? '').trim()
  if (/^\d{1,9}$/.test(price) && Number(price) > 0) href += '&price_max=' + encodeURIComponent(price)
  const beds = String(bedsMin ?? '').trim()
  if (BEDS_VALUES.includes(beds)) href += '&beds_min=' + encodeURIComponent(beds)
  return href
}

// The public footer, the same everywhere it is drawn (the front page,
// /for-brokers, the static pages): Help, Terms, Privacy, Contact (the
// mailto link, FOOTER_CONTACT), For agents and owners, then Market and
// Neighborhoods as plain links.
export const FOOTER_LINKS = [
  [ROUTES.help, 'Help'], [ROUTES.terms, 'Terms'], [ROUTES.privacy, 'Privacy'],
]
export const FOOTER_MORE_LINKS = [
  [ROUTES.forBrokers, 'For agents and owners'], [ROUTES.market, 'Market'], [ROUTES.neighborhoods, 'Neighborhoods'],
]
export const FOOTER_COPYRIGHT = '© 2026 Cuna LLC'
export const FOOTER_CONTACT = 'Contact'

// The agent pitch, stated positively, in two sentences. Used word for word
// on the /for-brokers hero and in Help's agent section. No competitor, no
// price of anyone's.
export const AGENT_PITCH = {
  headline: 'Post your Cunas free of charge.',
  text: 'Cuna markets them, sends you the leads and keeps your pipeline organized in one Inbox.',
}
// The same pitch in the email to an agent who is NOT on Cuna (CLAIM_PITCH in
// api/_outside.js). That agent has never seen "Cuna" used for a place, and
// a home on another site is never a Cuna, so the email keeps its old noun.
// Derived, so the pitch is still typed once.
export const AGENT_PITCH_OUTSIDE = {
  headline: AGENT_PITCH.headline.replace('Cunas', 'listings'),
  text: AGENT_PITCH.text,
}

export const BROKERS = {
  title: 'For agents and owners | Post your Cuna',
  description: 'Post Cunas (apartments and homes for rent and for sale) in New York City. Leads reach you by email, and you can see what people are searching for.',
  headline: AGENT_PITCH.headline,
  sub: AGENT_PITCH.text,
  cta: 'Create an account',
  ctaPoster: 'Post your Cuna',
  ctaHelp: 'Posting help',
  pointsTitle: 'What you get',
  points: [
    { title: 'For rent and for sale', text: 'One at a time, or many from a spreadsheet.' },
    { title: 'Fees shown up front', text: 'Every Cuna shows all of its fees. No Cuna may charge a tenant a broker fee.' },
    { title: 'Leads by email', text: 'Tour requests and questions reach you by email and sit in your Inbox.' },
  ],
  stepsTitle: 'How posting works',
  steps: [
    { title: 'Create your account', text: 'Sign up with your license or property details. A person approves the account.' },
    { title: 'Post your Cuna', text: 'Add photos, the price and every fee. Once approved, Cunas go live as you post.' },
    { title: 'Hear from renters and buyers', text: 'Tour requests and questions come by email and show in your Inbox.' },
  ],
  demandTitle: 'What people want now',
  demandNote: 'Saved-search counts, shown at 3 or more. Never who is searching.',
  demandEmpty: 'A count shows once three or more people want the same thing.',
  demandLoading: 'Loading what people are looking for',
  closingTitle: 'Ready to post?',
  closingText: 'A few minutes to sign up. A person approves your account first.',
}
// One answer whatever the chat switch says (the callers still pass it; it is ignored).
export function brokersMeta() {
  return { title: BROKERS.title, description: BROKERS.description }
}
export function brokersSub() {
  return BROKERS.sub
}

// Shared with the poster's Demand page (src/pages/Demand.jsx).
export function bedsLabel(bedsMin) {
  const n = Number(bedsMin)
  if (n < 0 || Number.isNaN(n)) return 'Any bedrooms'
  if (n === 0) return 'Studio and up'
  return `${n}+ bedroom${n === 1 ? '' : 's'}`
}

// demand_buckets_public() -> three lists of { label, sub, count }, or
// empty lists for anything unreadable.
export function demandSections(data) {
  const ok = data && typeof data === 'object' && !data.error
  const rows = (list, label, sub) => (ok && Array.isArray(list) ? list : [])
    .filter(r => Number(r.count) >= 3)
    .map(r => ({ label: label(r), sub: sub ? sub(r) : '', count: Number(r.count) }))
  return [
    { title: 'Neighborhoods', rows: rows(data?.neighborhoods, r => r.name, r => r.borough) },
    { title: 'Bedrooms', rows: rows(data?.bedrooms, r => bedsLabel(r.beds_min)) },
    { title: 'Budget', rows: rows(data?.price_bands, r => r.band, r => (r.listing_type === 'sale' ? 'Buying' : 'Renting')) },
  ]
}
