// The words on the landing page (/) and on /for-brokers. Plain data, no
// React, because two things read it: the pages themselves and
// scripts/prerender-static.mjs, which writes the same words into static
// HTML for search engines. Change copy here and both follow.
//
// Rules for this copy: no promise of inventory Cuna does not have, nothing
// about who lives anywhere, and the assistant is "Cuna" / "Ask Cuna".

export const CONTACT_EMAIL = 'hello@hellocuna.com'

export const LANDING = {
  title: 'Cuna | Tell Cuna what you are looking for in New York City',
  description: 'Describe the home you want. Cuna searches its own listings and the web, and alerts you when a match is posted. Free for renters, buyers, agents and owners in New York City.',
  eyebrow: 'Ask Cuna',
  headline: "Tell Cuna what you're looking for",
  sub: 'One search across Cuna’s own listings and the web. When nothing fits today, Cuna alerts you as soon as a match is posted.',
  placeholder: 'What are you looking for?',
  starters: [
    '2 bed under $4,000 near the L',
    'Which neighborhoods fit a $3,500 budget and a Midtown commute?',
    "I'm new to New York, where should I look?",
  ],
  howTitle: 'How it works',
  whyTitle: 'Why Cuna',
  why: [
    { title: 'One search instead of many sites', text: 'Ask once. Cuna looks through its own listings and searches the web, and shows what it finds in one place, each web result linked to its source.' },
    { title: 'An AI that does the legwork', text: 'Cuna compares neighborhoods on public data, with the source of every figure, narrows by budget, size and commute, and keeps watching after you leave.' },
    { title: 'Screened posters', text: 'Every agent and owner who posts on Cuna is checked against public license or property records and approved by a person before a listing can go live.' },
  ],
  honest: 'Cuna is new, so its own listings are still few. That is why it searches the web too, labels what it has not verified, and alerts you when a match is posted on Cuna.',
  brokersHeadline: 'Post free. Leads land in your inbox.',
  brokersText: 'For brokers, agents and owners: list rentals and sales at no cost, and see what renters and buyers are searching for before you post.',
  brokersCta: 'See what people are looking for',
  hoodsTitle: 'Explore by neighborhood',
  hoodsText: 'Subway, schools, hospitals and recorded sales for every New York City neighborhood, from public records.',
}

// Step three depends on whether messaging is switched on for this build.
export function howSteps(messagingOn) {
  return [
    { title: 'Describe your place', text: 'Say it the way you would to a friend: budget, size, where you need to get to, what you cannot live without.' },
    { title: 'Cuna searches', text: 'First its own listings, then the web. Homes found on the web are link cards marked as not verified by Cuna.' },
    messagingOn
      ? { title: 'Message the agent, get alerts', text: 'Message the agent of a Cuna listing in one tap, and save the search so Cuna tells you when a new match appears.' }
      : { title: 'Reach the agent, get alerts', text: 'Request a tour or ask the agent of a Cuna listing a question, and save the search so Cuna tells you when a new match appears.' },
  ]
}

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

export const FOOTER_LINKS = [
  ['/neighborhoods', 'Neighborhoods'], ['/market', 'Market'], ['/for-brokers', 'For brokers'],
  ['/help', 'Help'], ['/terms', 'Terms'], ['/privacy', 'Privacy'],
]

export const BROKERS = {
  title: 'For brokers and owners | Post free on Cuna',
  description: 'List New York City rentals and sales on Cuna at no cost. Leads arrive in your inbox, and you can see what renters and buyers are searching for.',
  eyebrow: 'For brokers and owners',
  headline: 'Post free. Leads land in your inbox.',
  sub: 'Cuna is a New York City home search built around a chat. Renters and buyers describe what they want; when your listing fits, Cuna shows it to them and sends you the lead.',
  points: [
    { title: 'Free to post', text: 'Rentals and sales, one at a time or from a spreadsheet. Cuna charges posters nothing, and no listing may charge a tenant a broker fee.' },
    { title: 'Leads by email and in one inbox', text: 'Tour requests and questions reach you by email and sit in your Leads page with a status you set.' },
    { title: 'Checked once, then trusted', text: 'Cuna checks your license or property record against public data and a person approves the account. After that your listings publish as you post them.' },
  ],
  demandTitle: 'What people are looking for right now',
  demandNote: 'Counts of searches people have saved on Cuna to be alerted about. A group is shown only once 3 or more searches fall in it, and nothing here says who is searching.',
  demandEmpty: 'Saved searches are just starting to come in. A count appears here once three or more people are looking for the same thing, so check back soon.',
  cta: 'Create a free poster account',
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
