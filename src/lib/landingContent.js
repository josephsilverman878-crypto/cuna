// The words on the landing page (/) and on /for-brokers. Plain data, no
// React, because two things read it: the pages themselves and
// scripts/prerender-static.mjs, which writes the same words into static
// HTML for search engines. Change copy here and both follow.
//
// Rules for this copy: plain and short, facts about homes only (doorman,
// outdoor space, a full-service building), nothing about who lives anywhere
// or who a home suits, no promise of a feature Cuna does not have. Cuna is
// "your AI home-finder" (never a broker or an agent), and the chat is
// "Ask Cuna". Anything that is only true while Ask Cuna is on comes from a
// function that takes the switch (chatOn), so the page stays honest with it
// off. tests/landing.test.mjs checks these rules.
//
// One switch this file cannot see: web search. Every line that says Cuna
// searches the web (the description, the hero, the first "count on" line)
// is true only while AI_WEB_SEARCH_ENABLED is on. That switch is
// server-only (api/_ai-config.js) and has no browser copy, the same
// assumption AI_LABEL in src/lib/ai.js makes. It is on in Production. If it
// is ever turned off while Ask Cuna stays on, these lines must change with it.
import { ROUTES, DEST, WHAT_CUNA_DOES_READY } from './nav.js'

export const CONTACT_EMAIL = 'hello@hellocuna.com'

// The front page's photographs. The owner's own or licensed photos only.
// Files live in public/photos/. Never a link to another site, never a stock
// or generated image.
// { src: '/photos/<file>', alt: '<what is in the picture>', slot: 'hero' | 'band', caption?: '<a fact about the place>' }
// Empty: the hero is a plain colour field and no picture is drawn anywhere.
// White type sits on the left of the hero under a dark layer, so pick a
// hero picture that is mid-toned or dark there; a bright white wall behind
// the words makes the small lines hard to read.
// The first 'hero' photo covers the hero; up to three 'band' photos each
// run the full width of the page under the featured homes.
export const LANDING_PHOTOS = []
export const MAX_BAND_PHOTOS = 3
export function landingPhotos(list = LANDING_PHOTOS) {
  const ok = (list || []).filter(p => p && typeof p.src === 'string' && p.src.startsWith('/photos/') && String(p.alt || '').trim())
  return { hero: ok.find(p => p.slot === 'hero') || null, bands: ok.filter(p => p.slot === 'band').slice(0, MAX_BAND_PHOTOS) }
}

export const LANDING = {
  title: 'Cuna | Your AI home-finder for New York City',
  description: 'Cuna is your AI home-finder for New York City. Say what you want. Cuna searches its listings and the web and helps you reach the agent.',
  headline: 'Tell Cuna the apartment you want.',
  sub: 'Cuna searches New York rentals and homes for sale, here and on other sites, and helps you reach the agent. No account needed.',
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
  featuredMore: 'More homes by neighborhood',
  countTitle: 'The rules here',
  hoodsTitle: 'Explore by neighborhood',
  hoodsText: 'Subway lines, public schools and recorded sales, from city records.',
  hoodsAll: 'All neighborhoods',
  brokersHeadline: 'Agents and owners: post free.',
  brokersText: 'Tour requests and questions reach you by email. Every fee is shown up front.',
  brokersCta: 'See what people are looking for',
  signUp: 'Sign up free',
}

// The hero with Ask Cuna switched off: no chat to point at, so no AI claim.
const HERO_NO_CHAT = {
  headline: 'Find your home in New York City',
  sub: 'Rentals and homes for sale from agents and owners Cuna has checked, with every fee on the page.',
  primaryCta: 'Find your neighborhood',
  secondaryCta: 'Create a free account',
}
// The page title and description (the browser tab, search engines, link
// previews). With Ask Cuna off they claim no AI and no web search either.
const LANDING_META_NO_CHAT = {
  title: 'Cuna | Find your home in New York City',
  description: 'Browse New York City rentals and homes for sale from screened agents and owners, read up on any neighborhood, and get an alert when a new match is posted.',
}
export function landingMeta(chatOn = true) {
  return chatOn ? { title: LANDING.title, description: LANDING.description } : LANDING_META_NO_CHAT
}

export function heroCopy(chatOn = true) {
  return chatOn ? { headline: LANDING.headline, sub: LANDING.sub } : HERO_NO_CHAT
}

// "The rules here": four plain lines, only things Cuna does today.
// The first is about Ask Cuna's results, so it changes with the switch.
export function countOn(chatOn = true) {
  return [
    chatOn ? 'Every result links to where it came from.' : 'Homes and neighborhood facts in one place.',
    'No tenant-paid broker fee on any Cuna listing, and every other fee is on the page.',
    'Agents and owners are checked against public license or property records, and a person approves each one.',
    'Neighborhood figures come from city records, with the source beside each one.',
  ]
}

// The neighborhood grid: these slugs, in this order, as far as they exist
// in the neighborhoods table, twelve at most. It leads with the places the
// example searches above it name, then spreads across the boroughs; the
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
export const FOOTER_QUESTIONS = 'Questions? A person reads'

export const BROKERS = {
  title: 'For brokers and owners | Post free on Cuna',
  description: 'List New York City rentals and sales on Cuna, an AI home-finder, at no cost. Leads reach you by email, and you can see what people are searching for.',
  headline: 'Post free. Leads land in your inbox.',
  sub: 'Cuna is an AI home-finder for New York City. Renters and buyers tell Cuna what they want. When your listing fits, Cuna shows it to them and sends you the lead.',
  cta: 'Create a free account to post',
  ctaPoster: 'Post a listing',
  ctaHelp: 'Posting help',
  pointsTitle: 'What you get',
  points: [
    { title: 'Free to post', text: 'Rentals and sales, one at a time or from a spreadsheet. Cuna charges posters nothing.' },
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
  closingText: 'Signing up is free and takes a few minutes. A person approves your account before your first listing goes live.',
}
// With Ask Cuna switched off there is no AI to point at.
export function brokersMeta(chatOn = true) {
  return {
    title: BROKERS.title,
    description: chatOn ? BROKERS.description : 'List New York City rentals and sales on Cuna at no cost. Leads reach you by email, and you can see what people are searching for.',
  }
}
export function brokersSub(chatOn = true) {
  return chatOn ? BROKERS.sub : 'Cuna is a home search for New York City. Renters and buyers look for what they want. When your listing fits, they find it and you get the lead.'
}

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
