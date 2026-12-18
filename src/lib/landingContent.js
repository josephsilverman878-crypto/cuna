// The words on the landing page (/) and on /for-brokers. Plain data, no
// React, because two things read it: the pages themselves and
// scripts/prerender-static.mjs, which writes the same words into static
// HTML for search engines. Change copy here and both follow.
//
// Rules for this copy: plain and short, facts about homes only (doorman,
// outdoor space, a full-service building), nothing about who lives anywhere
// or who a home suits, no promise of a feature Cuna does not have. Cuna is
// a place to find a home in New York City (never a broker or an agent). The
// page leads with homes and a plain search; the chat, "Ask Cuna", is a
// helper further down and is drawn only while it is switched on (chatOn).
// The title, the description, the hero and the /for-brokers words are the
// same whatever that switch says, and none of them mentions the chat. The
// one exception sits UNDER the search bar: a quiet line (bridgeLine) that
// is drawn only while the chat is on, so the homes still come first.
// tests/landing.test.mjs checks these rules.
//
// Web search: the words that say Cuna searches other sites (askText,
// bridgeLine, and "Look on other sites" in Browse, otherSitesAsk in
// searchFilters.js) are true only while the server's AI_WEB_SEARCH_ENABLED
// is on. Its browser twin is WEB_SEARCH_ENABLED in src/lib/ai.js
// (VITE_AI_WEB_SEARCH_ENABLED); the pages pass it in, and with it off the
// bridge is not drawn and askCopy() gives askTextHere. Set both together.
//
// Runs under plain Node (the pre-render script imports it), so it imports
// only ./nav.js and ./searchFilters.js, both pure, with the .js ending.
import { ROUTES, DEST, WHAT_CUNA_DOES_READY } from './nav.js'
import { BEDS_OPTIONS } from './searchFilters.js'
import { signUpDoor } from './keepPlace.js'

export const CONTACT_EMAIL = 'hello@hellocuna.com'

// The front page's photographs. The owner's own or licensed photos only.
// Files live in public/photos/. Never a link to another site, never a stock
// or generated image.
// { src: '/photos/<file>', alt: '<what is in the picture>', slot: 'hero' | 'band', caption?: '<a fact about the place>' }
// Empty: the hero is a light band with type only and no picture is drawn
// anywhere. With a hero photo, white type sits over it under a dark layer,
// so pick a hero picture that is mid-toned or dark behind the words; a
// bright white wall there makes the small lines hard to read.
// The first 'hero' photo covers the hero; up to three 'band' photos each
// run the full width of the page: the first under the featured homes, the
// rest under the neighborhoods.
export const LANDING_PHOTOS = []
export const MAX_BAND_PHOTOS = 3
export function landingPhotos(list = LANDING_PHOTOS) {
  const ok = (list || []).filter(p => p && typeof p.src === 'string' && p.src.startsWith('/photos/') && String(p.alt || '').trim())
  return { hero: ok.find(p => p.slot === 'hero') || null, bands: ok.filter(p => p.slot === 'band').slice(0, MAX_BAND_PHOTOS) }
}

export const LANDING = {
  // The browser tab, search engines, link previews. index.html carries the
  // same title.
  title: 'Cuna | Find your home in New York City',
  description: 'Browse New York City rentals and homes for sale from screened agents and owners, read up on any neighborhood, and get an alert when a new match is posted.',
  // The headline says the one thing Cuna wants a first-time visitor to know:
  // there is no broker to hire. It never says what Cuna is (never a broker or
  // an agent), and never a word about money for Cuna itself.
  headline: 'Find your home. No broker to hire.',
  sub: 'Search New York City rentals and homes for sale, reach the agent, request a tour and keep track of it all in one place.',
  // The search bar under the headline. It sends people to Browse (/feed).
  searchLabel: 'Search homes',
  typeLabel: 'Rent or buy',
  hoodLabel: 'Neighborhood',
  hoodAny: 'Any neighborhood',
  priceLabel: 'Max price',
  priceAny: 'No max',
  // Read out (not shown) when switching Rent / Buy takes a chosen price away.
  priceCleared: 'Max price cleared',
  bedroomsLabel: 'Bedrooms',
  searchCta: 'Search',
  searchNote: 'No account needed to look around.',
  // The Ask Cuna section, lower on the page, only while the chat is on.
  askTitle: 'Not sure where to start? Ask Cuna.',
  // Two versions, chosen by askCopy(): "reach the agent" only while
  // messaging agents on other sites is on (OUTSIDE_ON in src/lib/outside.js).
  // askText is the neutral one, and the one the pre-rendered page uses.
  askText: 'Cuna searches New York rentals and homes for sale, here and on other sites, and links you to each one. No account needed.',
  askTextReach: 'Cuna searches New York rentals and homes for sale, here and on other sites, and helps you reach the agent. No account needed.',
  // Web search off: Cuna's own homes only.
  askTextHere: 'Cuna searches the rentals and homes for sale on Cuna and helps you narrow them down. No account needed.',
  // The quiet line under the search bar, only while the chat is on, then a
  // text link to Ask Cuna (askCta). Chosen by bridgeLine() the same way.
  bridgeText: 'Cuna can also look on other sites for you and link you to each home.',
  bridgeTextReach: 'Cuna can also look on other sites for you, link you to each home and try to reach the agent.',
  askCta: 'Ask Cuna',
  // The honest line under the Ask Cuna box. The React page shows the chat's
  // own CHAT_SMALL_PRINT (src/lib/chat.js); this copy is for the build
  // script, which cannot import that file. A test keeps the two the same.
  askPrint: 'Cuna is an AI and can be wrong. It recommends homes from Cuna and the web.',
  placeholder: 'What are you looking for?',
  // Rentals first, and at most one sale.
  examplesLabel: 'Example searches',
  examples: [
    '2 bed with a doorman in Tribeca',
    '3 bed in a full-service building on the Upper West Side',
    '1 bed with outdoor space in the West Village under $7,000',
    '2 bed condo for sale in Brooklyn Heights',
  ],
  continueChat: 'Continue your chat',
  // Shown behind "More" under the box, after the chat's own full wording.
  aboutTitle: "About Cuna's answers",
  aboutMore: 'More',
  aboutMoreLabel: "More about Cuna's answers",
  aboutLast: 'Nothing is saved, sent or booked until you confirm it yourself.',
  aboutClose: 'Got it',
  featuredTitle: 'On Cuna now',
  // Under the heading until the homes are read, and when the read cannot
  // say what Cuna has. True either way, and the pre-rendered page says it too.
  featuredLead: "See what's on Cuna today.",
  featuredAll: 'See all rentals',
  featuredSales: 'Homes for sale',
  // Shown only when the reads came back with no active home at all, for
  // rent or for sale. The one place the page says Cuna is new, because here
  // it is the plain fact.
  featuredEmpty: 'Cuna is new. The first homes are being posted now.',
  alertCta: 'Get an alert when homes are posted',
  postCta: 'Post a listing',
  // The four steps under the search bar (landingSteps() below).
  stepsTitle: 'How Cuna helps',
  hoodsTitle: 'Explore by neighborhood',
  hoodsText: 'Subway lines, public schools and recorded sales, from city records.',
  hoodsAll: 'All neighborhoods',
  brokersHeadline: 'Agents and owners: post your listings here.',
  brokersText: 'Tour requests and questions reach you by email. Every fee is shown up front.',
  brokersCta: 'See what people are looking for',
  signUp: 'Sign up free',
}

// The page title and description, and the hero's two lines. The pages and
// the pre-render script still pass the chat switch; it is ignored, so the
// answer is the same either way: the front page is about homes, not the chat.
export function landingMeta() {
  return { title: LANDING.title, description: LANDING.description }
}

export function heroCopy() {
  return { headline: LANDING.headline, sub: LANDING.sub }
}

// The Ask Cuna sentence and the line under the search bar, for the one
// switch the page can read: whether Cuna can pass a message to an agent on
// another site (OUTSIDE_ON). Off, neither says anything about agents: a
// promise the page cannot keep reads as less trustworthy than no promise.
// webOn: whether the chat can search other sites at all; false gives the
// Cuna-only sentence whatever OUTSIDE_ON says.
export function askCopy(outsideOn = false, webOn = true) {
  if (webOn === false) return LANDING.askTextHere
  return outsideOn === true ? LANDING.askTextReach : LANDING.askText
}
export function bridgeLine(outsideOn = false) {
  return outsideOn === true ? LANDING.bridgeTextReach : LANDING.bridgeText
}

// ---------------------------------------------------------------- the search bar
// Max price choices, whole dollars. A rent and an asking price are both
// shown as a plain figure: nothing here says "/mo".
export const PRICE_CHOICES = {
  rent: [2000, 2500, 3000, 3500, 4000, 5000, 6000, 8000, 10000, 15000, 20000],
  sale: [500000, 750000, 1000000, 1500000, 2000000, 3000000, 5000000, 10000000],
}
export function priceChoices(type) {
  return type === 'sale' ? PRICE_CHOICES.sale : PRICE_CHOICES.rent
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

// "How Cuna helps": four big steps under the search bar, each with an
// icon (a key; Landing.jsx turns it into a picture, the static page draws
// none) and a link to where that step happens. Plain words, nothing
// technical, no AI, nothing about money for Cuna itself.
// messagingOn is MESSAGING_ON (src/lib/messaging.js; the build reads
// VITE_MESSAGING_ENABLED). Off, the second step is the question path that
// exists without messaging ("Ask a question" on a home, by email) and the
// fourth step names no conversation. "Keep track" is Saved (/history), the
// renter's hub (savedSections() in src/lib/nav.js, src/lib/mySearch.js):
// homes saved and viewed, requests with their times, conversations with
// messaging on. If that hub changes, change these words. No step promises that an
// agent answers, and the tour step says "request", because the agent
// confirms the time.
export function landingSteps({ messagingOn = false } = {}) {
  const browse = searchHref({ type: 'rent' })
  return [
    {
      key: 'find', icon: 'search', title: 'Find a home',
      text: 'Search rentals and homes for sale across New York City. Every fee is on the page, and no tenant pays a broker fee on Cuna.',
      to: browse, cta: 'Start looking',
    },
    messagingOn ? {
      key: 'message', icon: 'message', title: 'Message the agent',
      text: 'Tap "Message" on any home and write to the agent in seconds. Every conversation stays in one inbox.',
      to: browse, cta: 'Find a home to message',
    } : {
      key: 'message', icon: 'question', title: 'Ask the agent a question',
      text: 'Tap "Ask a question" on any home. The agent gets it by email, and you get a copy.',
      to: browse, cta: 'Find a home to ask about',
    },
    {
      key: 'tour', icon: 'calendar', title: 'Request a tour',
      text: 'Tap "Request a tour" on any home and pick the times that suit you. Saved keeps each request with the times you asked for.',
      to: browse, cta: 'Find a home to tour',
    },
    {
      key: 'track', icon: 'heart', title: 'Keep track',
      text: messagingOn
        ? 'Saved is your one place for it all: the homes you liked and viewed, your tour requests and your conversations with agents.'
        : 'Saved is your one place for it all: the homes you liked and viewed, and the tour requests and questions you sent.',
      // The front page is for signed-out visitors: Saved needs an account,
      // so the link is the sign-up door that comes back to Saved.
      to: signUpDoor(ROUTES.saved), cta: 'Create an account',
    },
  ]
}

// The neighborhood grid: these slugs, in this order, as far as they exist
// in the neighborhoods table, twelve at most. It leads with the places the
// example searches name, then spreads across the boroughs; the
// "All neighborhoods" link covers the rest. A slug the table does not have
// is skipped without an error, so a place is listed under each spelling the
// table may use (city tabulation areas join names, as in
// "tribeca-civic-center"). Check the list on the preview after a change.
export const GRID_SLUGS = [
  'tribeca', 'tribeca-civic-center', 'west-village', 'soho', 'soho-little-italy-hudson-square',
  'upper-west-side', 'upper-west-side-central', 'upper-east-side', 'upper-east-side-carnegie-hill',
  'chelsea', 'chelsea-hudson-yards', 'brooklyn-heights', 'dumbo', 'downtown-brooklyn-dumbo-boerum-hill',
  'williamsburg', 'park-slope', 'long-island-city', 'greenpoint',
  'carroll-gardens', 'fort-greene', 'east-village', 'astoria', 'harlem', 'bushwick-west',
  'crown-heights-north', 'sunnyside', 'washington-heights-south', 'jackson-heights', 'mott-haven-port-morris',
]
export function pickGrid(all, max = 12) {
  const bySlug = new Map((all || []).map(n => [n.slug, n]))
  const picked = GRID_SLUGS.map(s => bySlug.get(s)).filter(Boolean)
  return picked.slice(0, max)
}

// "What can Cuna do?" joins the footer when its page exists
// (WHAT_CUNA_DOES_READY in src/lib/nav.js); nothing else needs changing.
export const FOOTER_LINKS = [
  ...(WHAT_CUNA_DOES_READY ? [[ROUTES.whatCunaDoes, DEST.whatCunaDoes.label]] : []),
  ['/neighborhoods', 'Neighborhoods'], ['/market', 'Market'], ['/for-brokers', 'For agents and owners'],
  ['/help', 'Help'], ['/terms', 'Terms'], ['/privacy', 'Privacy'],
]
export const FOOTER_COPYRIGHT = '© 2026 Cuna LLC'
export const FOOTER_CONTACT = 'Contact'
// One line above the footer links; the address is CONTACT_EMAIL.
export const FOOTER_QUESTIONS = 'Questions? Email'

export const BROKERS = {
  title: 'For agents and owners | Post your listings on Cuna',
  description: 'List New York City rentals and sales on Cuna. Leads reach you by email, and you can see what people are searching for.',
  headline: 'Post your listings. Leads land in your inbox.',
  sub: 'Cuna is a home search for New York City. Renters and buyers look for what they want. When your listing fits, they find it and you get the lead.',
  cta: 'Create an account to post',
  ctaPoster: 'Post a listing',
  ctaHelp: 'Posting help',
  pointsTitle: 'What you get',
  points: [
    { title: 'Rentals and sales', text: 'Post one at a time or many at once from a spreadsheet.' },
    { title: 'Fees shown up front', text: 'Every listing shows all of its fees, and no listing may charge a tenant a broker fee.' },
    { title: 'Leads in your inbox', text: 'Tour requests and questions reach you by email and sit in your Leads page with a status you set.' },
  ],
  stepsTitle: 'How posting works',
  steps: [
    { title: 'Create your account', text: 'Sign up with your license or property details. Cuna checks them against public records and a person approves the account.' },
    { title: 'Post your listing', text: 'Add photos, the price and every fee. Once you are approved, your listings publish as you post them.' },
    { title: 'Hear from renters and buyers', text: 'When someone asks for a tour or has a question, you get an email and see it in your Leads page.' },
  ],
  demandTitle: 'What people are looking for right now',
  demandNote: 'Counts of searches people have saved on Cuna to be alerted about. A group is shown only once 3 or more searches fall in it, and nothing here says who is searching.',
  demandEmpty: 'A count shows here once three or more people are looking for the same thing.',
  demandLoading: 'Loading what people are looking for',
  closingTitle: 'Ready to post?',
  closingText: 'Signing up takes a few minutes. A person approves your account before your first listing goes live.',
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
