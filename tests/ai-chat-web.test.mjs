// Ask Cuna and homes found on the web: a card links to that one home and
// nothing else, its details come from the page it links to, and Cuna is
// straight about availability. Pure checks and the loop with a stand-in
// model: no network, no cost.
//   node --test tests/ai-chat-web.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pageKind, hasStreetAddress } from '../api/_chat-pages.js'
import { webCards, urlKey, rememberResult, rememberCitation, browseLabel, WEB_AVAILABILITY, DATE_NOT_SHOWN } from '../api/_chat-check.js'
import { runTool, toolsFor, lastResortCard, contextNote } from '../api/_chat-tools.js'
import { runChat, CHAT_RULES } from '../api/_chat.js'
import { STREETEASY_LABEL } from '../src/lib/chatNotes.js'

// ---------------------------------------------------------------- one home, or many
const HOMES = [
  ['https://www.zumper.com/apartments-for-rent/56412345/3-bedroom-financial-district-new-york-ny', '233 Broadway #12A, New York, NY 10038 - 3 Bed Apartment for Rent | Zumper'],
  ['https://www.apartments.com/the-eugene-new-york-ny/9w2k1xp/', 'The Eugene - 435 W 31st St New York, NY | Apartments.com'],
  ['https://www.renthop.com/listings/broadway/12a/18223344', 'Broadway, Apt 12A - 3BR in Financial District | RentHop'],
  ['https://www.trulia.com/p/ny/new-york/233-broadway-12a-new-york-ny-10038--2089123456', '233 Broadway #12A, New York, NY 10038 | Trulia'],
  ['https://www.realtor.com/realestateandhomes-detail/233-Broadway-Apt-12A_New-York_NY_10038_M12345-67890', '233 Broadway Apt 12A, New York, NY 10038 | realtor.com'],
  ['https://www.redfin.com/NY/New-York/233-Broadway-10279/unit-12A/home/174512345', '233 Broadway Unit 12A, New York, NY 10279 | Redfin'],
  ['https://hotpads.com/233-broadway-new-york-ny-10279-1abc2de/12a/pad', '233 Broadway #12A, New York, NY 10279 | HotPads'],
  ['https://www.homes.com/property/233-broadway-new-york-ny-unit-12a/abc123xyz/', '233 Broadway Unit 12A | Homes.com'],
  ['https://newyork.craigslist.org/mnh/apa/d/new-york-sunny-bed-in-fidi/7812345678.html', '$5,895 / 3br - Sunny 3 bed in FiDi'],
  ['https://www.padmapper.com/apartments/56412345p/3-bedroom-apartment-at-233-broadway', '3 Bedroom Apartment at 233 Broadway, New York, NY 10279'],
  ['https://www.compass.com/listing/233-broadway-unit-12a-manhattan-ny-10279/1234567890123456789/', '233 Broadway, Unit 12A, Manhattan, NY 10279 | Compass'],
  ['https://www.corcoran.com/listing/for-rent/233-broadway-12a-manhattan-ny-10279/22891234/regionId/1', '233 Broadway #12A | Corcoran'],
  ['https://www.elliman.com/newyorkcity/233-broadway-manhattan-ny-10279-abc1234', '233 Broadway 12A, New York, NY | Douglas Elliman'],
  ['https://www.bhsusa.com/manhattan/financial-district/233-broadway/rental/22345678', '233 Broadway 12A | Brown Harris Stevens'],
  ['https://www.sothebysrealty.com/eng/rentals/detail/180-l-1234-abcd/233-broadway-12a-new-york-ny-10279', '233 Broadway 12A, New York, NY'],
  ['https://www.nestseekers.com/Rentals/1234567/233-broadway-12a', '233 Broadway 12A | Nest Seekers'],
  ['https://streeteasy.com/building/the-woolworth-tower-residences/12a', '233 Broadway #12A in Financial District | StreetEasy'],
  ['https://www.zillow.com/homedetails/233-Broadway-APT-12A-New-York-NY-10279/2067123456_zpid/', '233 Broadway APT 12A, New York, NY 10279 | Zillow'],
  // a brokerage Cuna has never heard of: the title gives a street address
  ['https://www.smallbrokerage.nyc/listings/233-broadway-12a', '233 Broadway #12A | Small Brokerage NYC'],
  ['https://www.smallbrokerage.nyc/listing/88123', 'Sunny three bedroom with elevator | Small Brokerage'],
]
const LISTS = [
  // the page from the report: one home's details, a link to 828 others
  ['https://www.zumper.com/apartments-for-rent/new-york-ny/financial-district/3-beds', '3 Bedroom Apartments for Rent in Financial District, New York, NY - 828 Rentals | Zumper'],
  ['https://www.zumper.com/apartments-for-rent/new-york-ny', 'Apartments for Rent in New York, NY - 12,345 Rentals | Zumper'],
  ['https://www.apartments.com/new-york-ny/3-bedrooms/', '3 Bedroom Apartments for Rent in New York NY | Apartments.com'],
  ['https://www.apartments.com/new-york-ny/studios/', 'Studio Apartments for Rent in New York NY'],
  ['https://www.renthop.com/apartments-for-rent/new-york-ny/financial-district', 'Financial District Apartments for Rent | RentHop'],
  ['https://www.renthop.com/search/nyc?bedrooms%5B%5D=3&max_price=6000', 'NYC Apartments | RentHop'],
  ['https://www.trulia.com/for_rent/New_York,NY/3p_beds/', 'New York, NY Apartments For Rent | Trulia'],
  ['https://www.realtor.com/apartments/New-York_NY/beds-3', 'Apartments for Rent in New York, NY'],
  ['https://www.redfin.com/city/30749/NY/New-York/apartments-for-rent', 'New York, NY Apartments for Rent | Redfin'],
  ['https://hotpads.com/financial-district-new-york-ny/apartments-for-rent', 'Financial District Apartments for Rent'],
  ['https://www.homes.com/new-york-ny/financial-district-neighborhood/apartments-for-rent/', 'Financial District Apartments for Rent'],
  ['https://newyork.craigslist.org/search/mnh/apa?min_bedrooms=3', 'new york apartments / housing for rent - craigslist'],
  ['https://www.compass.com/for-rent/financial-district-manhattan-ny/', 'Financial District Apartments for Rent | Compass'],
  ['https://www.corcoran.com/search/for-rent/location/financial-district-ny-17175/regionId/1', 'Financial District Rentals | Corcoran'],
  ['https://www.elliman.com/newyorkcity/rentals', 'New York City Rentals | Douglas Elliman'],
  ['https://www.sothebysrealty.com/eng/rentals/new-york-ny-usa', 'New York Rentals'],
  ['https://www.nestseekers.com/Rentals/manhattan', 'Manhattan Rentals | Nest Seekers'],
  ['https://streeteasy.com/for-rent/financial-district/beds:3', 'Financial District 3 Bedroom Rentals | StreetEasy'],
  ['https://www.zillow.com/new-york-ny/rentals/', 'Rental Listings in New York NY - 14,220 Rentals | Zillow'],
  ['https://www.rent.com/new-york/new-york-apartments', 'Apartments for Rent in New York, NY - 5,410 Rentals | Rent.com'],
  ['https://www.apartmentlist.com/ny/new-york', '100 Best Apartments in New York, NY'],
  ['https://www.padmapper.com/apartments/new-york-ny/financial-district', 'Financial District Apartments for Rent'],
  ['https://www.brownstoner.com/real-estate/rentals/', 'Brooklyn Apartments for Rent | Brownstoner'],
  ['https://www.smallbrokerage.nyc/rentals', 'Our Rentals | Small Brokerage NYC'],
  ['https://www.smallbrokerage.nyc/search?beds=3&max_price=6000', 'Search'],
  // a home-shaped link whose title counts homes is still a list
  ['https://www.compass.com/building/the-dakota/123/', 'Homes for Sale in Manhattan - 45 Homes for Sale | Compass'],
]
const UNKNOWN = [
  ['https://www.smallbrokerage.nyc/', 'Small Brokerage NYC'],
  ['https://www.smallbrokerage.nyc/about-us/story', 'Our story'],
  ['https://www.nytimes.com/2026/12/01/realestate/renting.html', 'What $5,000 rents in New York'],
  ['javascript:alert(1)', 'x'], ['not a link', ''],
]

test('pageKind: one home on each of the sites New Yorkers land on', () => {
  for (const [url, title] of HOMES) assert.equal(pageKind(url, title), 'home', url)
})
test('pageKind: searches, categories and neighborhood pages are lists', () => {
  for (const [url, title] of LISTS) assert.equal(pageKind(url, title), 'list', url)
})
test('pageKind: when it cannot tell, the answer is unknown', () => {
  for (const [url, title] of UNKNOWN) assert.equal(pageKind(url, title), 'unknown', url)
  assert.equal(pageKind('https://www.zumper.com/some/new/shape', 'Something'), 'unknown')
})
test('a street address is told apart from a count of homes or of bedrooms', () => {
  for (const t of ['53 Park Pl #4E', '350 W 42nd St', '1 Central Park West', '123 Broadway', '45-10 Court Square W', '250 West 50th Street Apartments']) assert.equal(hasStreetAddress(t), true, t)
  for (const t of ['3 bed 2 bath on Wall St', '828 Rentals', '5 things to know about Park Ave', 'Apartments for Rent in New York']) assert.equal(hasStreetAddress(t), false, t)
})

// ---------------------------------------------------------------- cards
const HOME = 'https://www.zumper.com/apartments-for-rent/56412345/3-bedroom-financial-district-new-york-ny'
const LIST = 'https://www.zumper.com/apartments-for-rent/new-york-ny/financial-district/3-beds'
const BROKER = 'https://www.examplerealty.com/listings/233-broadway-12a'
function found(...pages) {
  const results = new Map()
  for (const p of pages) {
    rememberResult(results, { type: 'web_search_result', url: p.url, title: p.title, page_age: p.age || null })
    for (const cited_text of p.cited || []) rememberCitation(results, { type: 'web_search_result_location', url: p.url, title: p.title, cited_text })
  }
  return results
}
const HOME_PAGE = { url: HOME, title: '233 Broadway #12A, New York, NY 10038 - 3 Bed Apartment for Rent | Zumper', cited: ['$5,895 per month. 3 beds, 2 baths. Listed December 3, 2026. Available January 1, 2027.'] }
const LIST_PAGE = { url: LIST, title: '3 Bedroom Apartments for Rent in Financial District, New York, NY - 828 Rentals | Zumper', cited: ['233 Broadway #12A $5,895 3 beds'] }
const ITEM = { url: HOME, price: '$5,895/mo', beds: '3 bed, 2 bath', address: '233 Broadway #12A', area: 'Financial District', kind: 'rent', listed: 'Listed December 3, 2026', available: 'January 1, 2027' }

test('the report: a home\'s details on a link to a page of 828 rentals never becomes a listing card', () => {
  const r = webCards([{ ...ITEM, url: LIST }], found(LIST_PAGE))
  assert.equal(r.cards.length, 0)
  assert.equal(r.dropped, 1); assert.equal(r.reasons.list, 1)
  // the same home on its own page is a card
  const ok = webCards([ITEM], found(HOME_PAGE, LIST_PAGE))
  assert.equal(ok.cards.length, 1); assert.equal(ok.cards[0].url, HOME)
  // a page the rules cannot place is not a card either
  const odd = found({ url: 'https://www.zumper.com/some/new/shape', title: 'Something', cited: ['$5,895 3 beds'] })
  assert.equal(webCards([{ url: 'https://www.zumper.com/some/new/shape', price: '$5,895' }], odd).cards.length, 0)
})

test('a list page may be a "Browse" link: site and a label built by the server, no price, no address', () => {
  const r = webCards([], found(LIST_PAGE, HOME_PAGE), { browse: [{ url: LIST, beds: 3, area: 'Manhattan', kind: 'rent' }, { url: HOME, beds: 3 }, { url: 'https://www.zumper.com/invented' }], personText: 'three bed in Manhattan with elevator' })
  assert.deepEqual(r.browse, [{ url: LIST, source: 'Zumper', label: 'Browse 3-bedrooms in Manhattan on Zumper', kind: 'rent' }])
  assert.equal(r.dropped, 2, 'a home page and an invented link are not Browse links')
  assert.doesNotMatch(JSON.stringify(r.browse), /\$|Broadway|5,895/)
  // an area the person did not ask for and the page does not name is left out
  const other = webCards([], found(LIST_PAGE), { browse: [{ url: LIST, beds: 0, area: 'Tribeca' }], personText: 'studio' })
  assert.equal(other.browse[0].label, 'Browse studios on Zumper')
  assert.equal(browseLabel({ beds: null, area: '', kind: 'sale', source: 'Compass' }), 'Browse homes for sale on Compass')
  assert.equal(browseLabel({ beds: null, area: 'Brooklyn', kind: 'rent', source: 'RentHop' }), 'Browse rentals in Brooklyn on RentHop')
})

test('the details on a card come from the page it links to, or the card is dropped', () => {
  const pages = () => found(HOME_PAGE, { url: BROKER, title: '233 Broadway #12A | Example Realty', cited: ['Three bedroom, two bath. $5,895 per month.'] }, { url: 'https://www.renthop.com/listings/broadway/9b/18223344', title: 'Broadway, Apt 9B | RentHop', cited: ['2 beds for $4,100'] })
  const kept = webCards([ITEM], pages()).cards[0]
  assert.equal(kept.price, '$5,895/mo'); assert.equal(kept.beds, '3 bed, 2 bath'); assert.equal(kept.address, '233 Broadway #12A')
  assert.equal(kept.area, 'Financial District', 'the area stands in the page\'s own address')
  // a price that is only on ANOTHER page of the same search
  assert.equal(webCards([{ ...ITEM, price: '$4,100/mo' }], pages()).reasons.unchecked, 1)
  // bedrooms the page does not state
  assert.equal(webCards([{ ...ITEM, beds: '4 bed' }], pages()).cards.length, 0)
  // an address the page does not state
  assert.equal(webCards([{ ...ITEM, address: '15 Park Row #3C' }], pages()).cards.length, 0)
  // a page with no cited passage and no price in its title: nothing to check against
  assert.equal(webCards([ITEM], found({ ...HOME_PAGE, cited: [] })).cards.length, 0)
  // an area and a bath count the page does not give are left blank, not invented
  const thin = webCards([{ ...ITEM, url: 'https://www.renthop.com/listings/broadway/9b/18223344', price: '$4,100', beds: '2 bed, 2 bath', address: '', area: 'Tribeca' }], pages()).cards[0]
  assert.equal(thin.area, ''); assert.equal(thin.beds, '2 bed')
})

test('each card shows the date its source states, and says so when there is none', () => {
  const card = webCards([ITEM], found(HOME_PAGE)).cards[0]
  assert.equal(card.listed, 'Listed December 3, 2026')
  assert.equal(card.available, 'Available January 1, 2027')
  assert.equal(card.date_line, 'Listed December 3, 2026 · Available January 1, 2027')
  assert.equal(card.date_shown, true)
  // dates the page does not state are not shown
  const guessed = webCards([{ ...ITEM, listed: 'Listed November 20, 2026', available: 'now' }], found(HOME_PAGE)).cards[0]
  assert.equal(guessed.listed, ''); assert.equal(guessed.available, '')
  assert.equal(guessed.date_line, DATE_NOT_SHOWN); assert.equal(guessed.date_shown, false)
  assert.equal(DATE_NOT_SHOWN, 'Date not shown')
  // the search result's own page date counts, and is labelled as the page's
  const aged = webCards([{ ...ITEM, listed: '', available: '' }], found({ ...HOME_PAGE, age: 'November 28, 2026' })).cards[0]
  assert.equal(aged.page_date, 'November 28, 2026'); assert.equal(aged.date_line, 'Page dated November 28, 2026'); assert.equal(aged.date_shown, true)
  // "now" and "2 days ago" are kept only when the page says so
  const soon = found({ ...HOME_PAGE, cited: ['$5,895. 3 beds. Updated 2 days ago. Available now.'] })
  const now = webCards([{ ...ITEM, listed: 'Updated 2 days ago', available: 'Available now' }], soon).cards[0]
  assert.equal(now.date_line, 'Updated 2 days ago · Available now')
})

test('the same home on a portal and on its brokerage\'s own site: the brokerage\'s page is the card', () => {
  const pages = found(HOME_PAGE, { url: BROKER, title: '233 Broadway #12A | Example Realty', cited: ['3 bed, 2 bath. $5,895 per month.'] })
  const r = webCards([ITEM, { ...ITEM, url: BROKER, listed: '', available: '' }], pages)
  assert.deepEqual(r.cards.map(c => c.url), [BROKER])
  assert.equal(r.cards[0].portal, false)
  assert.equal(webCards([ITEM], pages).cards[0].portal, true)
})

test('show_web_listings: the group carries the availability line; a list page comes back as its own card', async () => {
  const ctx = { env: {}, role: 'renter', webSearch: true, webResults: found(HOME_PAGE, LIST_PAGE), personText: 'three bed downtown Manhattan' }
  const r = await runTool(ctx, 'show_web_listings', { listings: [ITEM, { ...ITEM, url: LIST }], browse: [{ url: LIST, beds: 3, area: 'Manhattan' }] })
  assert.deepEqual(r.cards.map(c => c.type), ['web', 'web_browse'])
  assert.equal(r.cards[0].note, WEB_AVAILABILITY)
  assert.equal(WEB_AVAILABILITY, "Cuna found these on other sites and can't confirm they're still available.")
  assert.equal(r.cards[0].items.length, 1)
  assert.equal(r.cards[1].items[0].label, 'Browse 3-bedrooms in Manhattan on Zumper')
  // the model is told how many were left out and why, never their details
  assert.match(r.text, /1 link card is shown/)
  assert.match(r.text, /1 was not shown \(1 linked to a page of many homes/)
  assert.match(r.text, /Cuna cannot confirm any of these is still available/)
  assert.match(contextNote(r.cards), /Cuna cannot confirm they are still available/)
  const none = await runTool({ ...ctx, turn: undefined }, 'show_web_listings', { listings: [{ ...ITEM, url: LIST }] })
  assert.equal(none.cards.length, 0)
  assert.match(none.text, /No listing card was shown/)
  assert.doesNotMatch(none.text, /5,895|Broadway/)
})

// ---------------------------------------------------------------- the rules the model reads
test('the rules: one home per card, the brokerage\'s own page first, plain talk about availability, nothing fetched', () => {
  assert.doesNotMatch(CHAT_RULES, /A card may link to the results page/)
  assert.match(CHAT_RULES, /One card is ONE home and links to that home's own page/)
  assert.match(CHAT_RULES, /Prefer the listing brokerage's own page for a home over a portal's copy/)
  assert.match(CHAT_RULES, /you cannot open a page, and Cuna never reads StreetEasy or Zillow pages/)
  assert.match(CHAT_RULES, /Cuna cannot know whether a home found on the web is still available/)
  assert.match(CHAT_RULES, /the person can ask the agent/)
  assert.doesNotMatch(CHAT_RULES, /—/)
  // No page-fetch tool anywhere, and StreetEasy is never a search target of its own.
  const tools = toolsFor({ role: 'renter', webSearch: true, outside: true })
  assert.equal(tools.some(t => /fetch/.test(t.type || '') || /fetch/.test(t.name)), false)
  assert.equal(tools.filter(t => t.type).length, 1)
  for (const file of ['api/_chat.js', 'api/_chat-tools.js', 'api/_chat-check.js', 'api/_chat-pages.js', 'api/_chat-intent.js', 'api/_chat-contact.js']) {
    const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(src, /web_fetch|fetch\(\s*['"`]https?:\/\/(?:www\.)?(?:streeteasy|zillow)/, file)
  }
})

// ---------------------------------------------------------------- the loop
function streamOf(content, { stop = 'end_turn' } = {}) {
  const usage = { input_tokens: 900, output_tokens: 150 }
  const events = [{ type: 'message_start', message: { model: 'claude-sonnet-5-5', usage: { input_tokens: 900, output_tokens: 0 } } }]
  content.forEach((b, index) => {
    if (b.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      for (const c of b.citations || []) events.push({ type: 'content_block_delta', index, delta: { type: 'citations_delta', citation: c } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text } })
    } else events.push({ type: 'content_block_start', index, content_block: b })
    events.push({ type: 'content_block_stop', index })
  })
  events.push({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 150 } })
  return { abort() {}, async *[Symbol.asyncIterator]() { for (const e of events) yield e }, async finalMessage() { return { content, stop_reason: stop, usage, model: 'claude-sonnet-5-5' } } }
}
const fakeStore = () => ({ async takeSlot() { return { ok: true, id: 1 } }, async finish() {}, async spent() { return { actor: 0, global: 0 } } })
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`
const ROW = (n) => ({ id: id(n), address: `${n} Test St`, neighborhood: 'Astoria', neighborhood_id: 'h-as', listing_type: 'rent', property_type: 'apartment', price: 3000, net_effective_price: null, bedrooms: 3, bathrooms: 1, sqft: 800, amenities: [], pets_policy: 'none', available_date: '2026-12-01', months_free: 0, lease_term_months: 12, photos: [], created_at: '2026-12-01' })
function fakeDb(rows) {
  const q = (list) => ({ eq() { return q(list) }, order() { return q(list) }, async limit() { return { data: list, error: null } }, async maybeSingle() { return { data: list[0] || null, error: null } } })
  return { from: () => ({ select: () => q(rows) }) }
}
const HOOD = (hid, name) => ({ id: hid, slug: name.toLowerCase().replace(/ /g, '-'), name, borough: 'Manhattan', center: [-74, 40.7], lines: ['2'], ref: null, refArea: null, listings: { rent: { count: 0, median: null, prices: [] }, sale: { count: 0, median: null, prices: [] } } })
const CITY = { hoods: [HOOD('h-fd', 'Financial District'), HOOD('h-as', 'Astoria')], stations: [], asOf: '2026-12-01' }
async function chat(queue, message, { rows = [], env = { AI_WEB_SEARCH_ENABLED: 'true' }, role = 'renter' } = {}) {
  const calls = []
  const client = { calls, beta: { messages: { stream(p) { calls.push(p); const s = queue.shift(); if (!s) throw new Error('no reply queued'); return s } } } }
  const events = []
  const ctx = { client, store: fakeStore(), env, actor: { kind: 'user', key: 'u:x', userId: 'u1' }, role, requestId: 'r1', db: fakeDb(rows), city: CITY }
  await runChat(ctx, { messages: [{ role: 'user', content: message }] }, e => events.push(e))
  const text = events.reduce((t, e) => (e.t === 'reset' ? '' : e.t === 'text' ? t + e.d : t), '')
  return { client, events, text, cards: events.filter(e => e.t === 'card').map(e => e.card) }
}
const toolUse = (name, input, n = 1) => ({ type: 'tool_use', id: 'toolu_' + n, name, input })
const SEARCH = { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: '3 bedroom apartment for rent financial district elevator listing' } }
const RESULTS = { type: 'web_search_tool_result', tool_use_id: 's1', content: [
  { type: 'web_search_result', url: HOME, title: HOME_PAGE.title, page_age: 'December 3, 2026', encrypted_content: 'x' },
  { type: 'web_search_result', url: LIST, title: LIST_PAGE.title, page_age: null, encrypted_content: 'x' },
] }
const cite = (url, title, cited_text) => ({ type: 'web_search_result_location', url, title, cited_text, encrypted_index: 'x' })

test('a web search turn: the home page becomes the card, the list page a Browse link, and the model\'s lines for the check are never shown', async () => {
  const { cards, text, client, events } = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3, neighborhoods: ['Financial District'], amenities: ['Elevator'] })], { stop: 'tool_use' }),
    streamOf([
      SEARCH, RESULTS,
      { type: 'text', text: '233 Broadway #12A: $5,895 a month, 3 bed, 2 bath, listed December 3, 2026.', citations: [cite(HOME, HOME_PAGE.title, '$5,895 per month. 3 beds, 2 baths. Listed December 3, 2026.')] },
      { type: 'text', text: ' Zumper also lists 828 rentals with one at $5,895.', citations: [cite(LIST, LIST_PAGE.title, '233 Broadway #12A $5,895 3 beds')] },
      toolUse('show_web_listings', { listings: [{ ...ITEM, available: '' }, { ...ITEM, url: LIST }], browse: [{ url: LIST, beds: 3, area: 'Financial District' }] }, 2),
    ], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Cuna has no listing that matches right now. I found one on the web and put it on a card below.' }]),
  ], 'three bed with elevator in the Financial District')
  const web = cards.find(c => c.type === 'web')
  assert.deepEqual(web.items.map(i => i.url), [HOME])
  assert.equal(web.items[0].listed, 'Listed December 3, 2026')
  assert.equal(web.items[0].page_date, 'December 3, 2026')
  assert.equal(web.note, WEB_AVAILABILITY)
  assert.equal(cards.find(c => c.type === 'web_browse').items[0].label, 'Browse 3-bedrooms in Financial District on Zumper')
  assert.equal(text, 'Cuna has no listing that matches right now. I found one on the web and put it on a card below.')
  assert.doesNotMatch(text, /233 Broadway|828/)
  assert.equal(events.filter(e => e.t === 'text').some(e => /233 Broadway/.test(e.d)), false)
  assert.match(client.calls[2].messages.at(-1).content[0].content, /1 link card is shown/)
  // Item 6: one single home in all, so the last resort is offered, with the criteria only
  const se = cards.find(c => c.type === 'streeteasy')
  assert.deepEqual(se, { type: 'streeteasy', label: STREETEASY_LABEL, criteria: { kind: null, beds_min: 3, price_min: null, price_max: null, areas: ['Financial District'], other_areas: [] } })
  assert.doesNotMatch(JSON.stringify(se), /https?:/)
})

test('after a search with no card call, what the model wrote is the answer and is shown', async () => {
  const { text, cards } = await chat([
    streamOf([SEARCH, RESULTS, { type: 'text', text: 'I did not find homes to link to.' }]),
  ], 'what is a guarantor')
  assert.equal(text, 'I did not find homes to link to.')
  assert.equal(cards.some(c => c.type === 'streeteasy'), false, 'not a search for homes: no last resort')
})

test('"Search this on StreetEasy": offered when fewer than two single homes were found, never when there are enough', async () => {
  const none = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 2, price_max: 4000, listing_type: 'rent', neighborhoods: ['Astoria', 'Downtown'] })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Cuna has no listing that matches right now.' }]),
  ], '2 bed rental under $4,000 in Astoria or downtown', { env: {} })
  assert.deepEqual(none.cards.find(c => c.type === 'streeteasy').criteria, { kind: 'rent', beds_min: 2, price_min: null, price_max: 4000, areas: ['Astoria'], other_areas: ['Downtown'] })
  assert.equal(none.cards.at(-1).type, 'streeteasy', 'it comes last')
  assert.match(none.events.at(-1).context, /Search this on StreetEasy/)
  const enough = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3 })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Two homes fit.' }]),
  ], '3 bed', { rows: [ROW(1), ROW(2)], env: {} })
  assert.equal(enough.cards.some(c => c.type === 'streeteasy'), false)
  const chatOnly = await chat([streamOf([{ type: 'text', text: 'Tell me your budget.' }])], 'hi', { env: {} })
  assert.equal(chatOnly.cards.length, 0)
  // the criteria fall back to what plain rules read from the message; posters never get it
  assert.deepEqual(lastResortCard({ role: 'renter', lastUserText: 'studio to buy under 600k', turn: { asked: true, cuna: 0, web: 1, criteria: null } }).criteria,
    { kind: 'sale', beds_min: 0, price_min: null, price_max: 600000, areas: [], other_areas: [] })
  assert.equal(lastResortCard({ role: 'poster', lastUserText: 'x', turn: { asked: true, cuna: 0, web: 0, criteria: null } }), null)
  assert.equal(lastResortCard({ role: 'renter', lastUserText: 'x', turn: { asked: true, cuna: 1, web: 1, criteria: null } }), null)
})

test('how Cuna checks its own listings is worded from the switch, and never overstated', async () => {
  const on = await chat([streamOf([{ type: 'text', text: 'ok' }])], 'how do you know it is available?', { env: { LISTING_FRESHNESS_ENABLED: 'true' } })
  assert.match(on.client.calls[0].system[1].text, /every 14 days Cuna asks the person who posted an active listing whether it is still available\. If they do not answer within 4 days, the listing is taken off the market\. That is a check with the poster, not a guarantee\./)
  const off = await chat([streamOf([{ type: 'text', text: 'ok' }])], 'how do you know it is available?', { env: {} })
  assert.match(off.client.calls[0].system[1].text, /Cuna runs no availability check of its own right now, so do not claim one/)
  assert.doesNotMatch(off.client.calls[0].system[1].text, /14 days/)
})
