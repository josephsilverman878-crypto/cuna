// The words on the landing page (/) and on /for-brokers. Plain data, no
// React, because two things read it: the pages themselves and
// scripts/prerender-static.mjs, which writes the same words into static
// HTML for search engines. Change copy here and both follow.
//
// Rules for this copy: plain and short, no promise of inventory or of a
// feature Cuna does not have, nothing about who lives anywhere, Cuna is
// "your AI home-finder" (never a broker or an agent), and the chat is
// "Ask Cuna". Anything that is only true while a switch is on comes from a
// function that takes the switch (chatOn, messagingOn), so the page stays
// honest with it off. tests/landing.test.mjs checks these rules.
//
// One switch this file cannot see: web search. Every line that says Cuna
// searches the web (the title's description, the hero, step two, the first
// "Why Cuna" point, the honest line, and the example chat in
// landingDemo.js) is true only while AI_WEB_SEARCH_ENABLED is on. That
// switch is server-only (api/_ai-config.js) and has no browser copy, the
// same assumption AI_LABEL in src/lib/ai.js makes. It is on in Production.
// If it is ever turned off while Ask Cuna stays on, these lines must change
// with it.
import { ROUTES, DEST, WHAT_CUNA_DOES_READY } from './nav.js'

export const CONTACT_EMAIL = 'hello@hellocuna.com'

export const LANDING = {
  title: 'Cuna | Your AI home-finder for New York City',
  description: 'Cuna is your AI home-finder for New York City. Say what you want. Cuna searches its listings and the web, and alerts you when a match is posted.',
  eyebrow: 'Meet Cuna',
  headline: 'Your AI home-finder for New York City',
  sub: 'Tell Cuna what you want in your own words. It searches its own listings and the web, makes it easy to tour a home on Cuna, and alerts you when a new match is posted.',
  placeholder: 'What are you looking for?',
  startersLabel: 'Try one of these',
  starters: [
    '2 bed under $4,000 near the L',
    'Which neighborhoods fit a $3,500 budget and a Midtown commute?',
    "I'm new to New York, where should I look?",
  ],
  continueChat: 'Continue your chat',
  howTitle: 'How it works',
  whyTitle: 'Why Cuna',
  brokersEyebrow: 'For brokers, agents and owners',
  brokersHeadline: 'Post free. Leads land in your inbox.',
  brokersText: 'List rentals and sales at no cost. Every fee is shown up front, and tour requests and questions reach you by email.',
  brokersCta: 'See what people are looking for',
  hoodsTitle: 'Explore by neighborhood',
  hoodsText: 'Subway, schools, hospitals and recorded sales for every New York City neighborhood, from public records.',
  hoodsAll: 'All neighborhoods',
  hoodsAllSub: 'Every borough',
}

// The hero with Ask Cuna switched off: no chat to point at, so no AI claim.
const HERO_NO_CHAT = {
  eyebrow: 'New York City homes',
  headline: 'Find your home in New York City',
  sub: 'Browse rentals and homes for sale from screened agents and owners, read up on any neighborhood, and get an alert when a new match is posted.',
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
  return chatOn ? { eyebrow: LANDING.eyebrow, headline: LANDING.headline, sub: LANDING.sub } : HERO_NO_CHAT
}

// Three steps. Step three depends on whether messaging is switched on for
// this build; steps one and two on whether Ask Cuna is.
export function howSteps(messagingOn, chatOn = true) {
  const reach = messagingOn
    ? { title: 'Message the agent, get alerts', text: 'Message the agent of a Cuna listing or request a tour, and save your search so Cuna tells you when a new match appears.' }
    : { title: 'Reach the agent, get alerts', text: 'Request a tour or ask the agent of a Cuna listing a question, and save your search so Cuna tells you when a new match appears.' }
  if (!chatOn) {
    return [
      { title: 'Search your way', text: 'Filter by price, size and neighborhood to see the homes that fit.' },
      { title: 'Save what you like', text: 'Tap the heart to save a home. Cuna tells you if its price or status changes.' },
      reach,
    ]
  }
  return [
    { title: 'Tell Cuna what you want', text: 'Say it the way you would to a friend: your budget, the size, where you need to get to, what you cannot live without.' },
    { title: 'Cuna searches for you', text: 'First its own listings, then the web. Homes from the web are link cards, marked as not verified by Cuna.' },
    reach,
  ]
}

// "Why Cuna": only things the product does today.
export function whyPoints(chatOn = true) {
  return [
    chatOn
      ? { title: 'One search, not ten tabs', text: 'Ask once. Cuna looks through its own listings and searches the web, and shows what it finds in one place. Every web result links to its source.' }
      : { title: 'Homes and neighborhoods together', text: 'Browse the listings on Cuna and read up on any neighborhood: subway, schools, hospitals and recorded sales.' },
    { title: 'Numbers with a source', text: 'Neighborhood figures come from public records, and each one says where it comes from.' },
    { title: 'Screened posters', text: 'Every agent and owner who posts on Cuna is checked against public license or property records and approved by a person before a listing can go live.' },
    { title: 'Every fee up front', text: 'Listings on Cuna show every fee, and no listing may charge a tenant a broker fee.' },
  ]
}

export function honestLine(chatOn = true) {
  return chatOn
    ? 'Cuna is new, so its own listings are still few. That is why it searches the web too, labels what it has not verified, and alerts you when a match is posted on Cuna.'
    : 'Cuna is new, so its own listings are still few. Save a search and Cuna alerts you when a match is posted.'
}

// The Ask Cuna wording under its old names (tests/growth-landing.test.mjs).
LANDING.why = whyPoints(true)
LANDING.honest = honestLine(true)

// The neighborhood grid: these slugs, in this order, as far as they exist
// in the neighborhoods table. Chosen to spread across the boroughs; the
// "All neighborhoods" link covers the rest.
export const GRID_SLUGS = [
  'williamsburg', 'astoria', 'park-slope', 'harlem', 'long-island-city', 'bushwick-west',
  'upper-west-side', 'east-village', 'greenpoint', 'crown-heights-north', 'sunnyside', 'washington-heights-south',
  'carroll-gardens', 'upper-east-side', 'chelsea', 'fort-greene', 'jackson-heights', 'mott-haven-port-morris',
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
  ['/neighborhoods', 'Neighborhoods'], ['/market', 'Market'], ['/for-brokers', 'For brokers'],
  ['/help', 'Help'], ['/terms', 'Terms'], ['/privacy', 'Privacy'],
]
export const FOOTER_COPYRIGHT = '© 2026 Cuna LLC'
export const FOOTER_CONTACT = 'Contact'

export const BROKERS = {
  title: 'For brokers and owners | Post free on Cuna',
  description: 'List New York City rentals and sales on Cuna, an AI home-finder, at no cost. Leads reach you by email, and you can see what people are searching for.',
  eyebrow: 'For brokers, agents and owners',
  headline: 'Post free. Leads land in your inbox.',
  sub: 'Cuna is an AI home-finder for New York City. Renters and buyers tell Cuna what they want. When your listing fits, Cuna shows it to them and sends you the lead.',
  cta: 'Create a free poster account',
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
  demandEmpty: 'Saved searches are just starting to come in. A count appears here once three or more people are looking for the same thing, so check back soon.',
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
