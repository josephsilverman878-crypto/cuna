// Ask Cuna and homes found on the web: a card links to that one home and
// nothing else, its details come from the page it links to, and Cuna is
// straight about availability. Pure checks and the loop with a stand-in
// model: no network, no cost.
//   node --test tests/ai-chat-web.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pageKind, hasStreetAddress, buildingPage, titleAddress, saysGone } from '../api/_chat-pages.js'
import { webCards, listedPrice, listedFees, homeCandidates, statedDay, daysOld, STALE_DAYS, knownNumbers, MAX_ITEMS, MAX_CARDS, urlKey, rememberResult, rememberCitation, browseLabel, addressStands, WEB_AVAILABILITY, DATE_NOT_SHOWN } from '../api/_chat-check.js'
import { runTool, toolsFor, lastResortCard, alertCard, ALERT_NOTE, contextNote } from '../api/_chat-tools.js'
import { runChat, CHAT_RULES } from '../api/_chat.js'
import { STREETEASY_LABEL, PRICE_ON_SITE } from '../src/lib/chatNotes.js'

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
  const pages = () => found(HOME_PAGE, { url: BROKER, title: '233 Broadway #12A | Example Realty', cited: ['Three bedroom, two bath. $5,895 per month.'] }, { url: 'https://www.renthop.com/listings/broadway/9b/18223344', title: 'Broadway, Apt 9B | RentHop', cited: ['2 beds for $4,100/mo'] })
  const kept = webCards([ITEM], pages()).cards[0]
  assert.equal(kept.price, '$5,895/mo'); assert.equal(kept.beds, '3 bed, 2 bath'); assert.equal(kept.address, '233 Broadway #12A')
  assert.equal(kept.area, 'Financial District', 'the area stands in the page\'s own address')
  // a price that is only on ANOTHER page of the same search is never shown:
  // the home keeps its card (its address stands), with no price on it
  const other = webCards([{ ...ITEM, price: '$4,100/mo' }], pages())
  assert.equal(other.cards.length, 1); assert.equal(other.cards[0].price, ''); assert.equal(other.cards[0].price_on_site, true)
  assert.doesNotMatch(JSON.stringify(other.cards), /4,?100/)
  // bedrooms the page does not state
  assert.equal(webCards([{ ...ITEM, beds: '4 bed' }], pages()).cards.length, 0)
  // an address the page does not state
  assert.equal(webCards([{ ...ITEM, address: '15 Park Row #3C' }], pages()).cards.length, 0)
  // a page with no cited passage and no price in its title: the price has
  // nothing to stand on, so it is left off; what the title states stays
  const bare = webCards([ITEM], found({ ...HOME_PAGE, cited: [] })).cards[0]
  assert.equal(bare.price, ''); assert.equal(bare.address, '233 Broadway #12A'); assert.equal(bare.beds, '3 bed')
  assert.doesNotMatch(JSON.stringify(bare), /5,?895/)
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

test('how old a stated date is: read from its own words only, a date without a year never made older', () => {
  const now = Date.UTC(2026, 11, 18, 15)
  const day = (y, m, d) => Date.UTC(y, m - 1, d)
  assert.equal(statedDay('Listed December 3, 2026', now), day(2026, 12, 3))
  assert.equal(statedDay('Posted Dec. 3rd, 2026', now), day(2026, 12, 3))
  assert.equal(statedDay('3 December 2026', now), day(2026, 12, 3))
  assert.equal(statedDay('2026-12-03', now), day(2026, 12, 3))
  assert.equal(statedDay('2026-12-03T08:00:00Z', now), day(2026, 12, 3))
  assert.equal(statedDay('12/03/2026', now), day(2026, 12, 3))
  assert.equal(statedDay('Posted 12 days ago', now), day(2026, 12, 6))
  assert.equal(statedDay('Updated 2 weeks ago', now), day(2026, 12, 4))
  assert.equal(statedDay('a month ago', now), day(2026, 11, 18))
  assert.equal(statedDay('3 hours ago', now), day(2026, 12, 18))
  assert.equal(statedDay('today', now), day(2026, 12, 18))
  assert.equal(statedDay('Yesterday', now), day(2026, 12, 17))
  // No year: this year's, unless that is still ahead, then last year's.
  assert.equal(statedDay('Listed Dec 3', now), day(2026, 12, 3))
  assert.equal(statedDay('Listed Dec 30', now), day(2025, 12, 30))
  // Not a date, a day that does not exist, a day far ahead, or no "now": nothing.
  for (const bad of ['', 'now', 'Available immediately', 'February 30, 2026', '2027-03-01', '13/40/2026', 'soon']) assert.equal(statedDay(bad, now), null, bad)
  assert.equal(statedDay('December 3, 2026'), null)
  assert.equal(daysOld('Listed December 3, 2026', now), 15)
  assert.equal(daysOld('words', now), null)
  assert.deepEqual(STALE_DAYS, { rent: 45, sale: 120 })
})

test('an old listing: dropped only on its own stated listing date, otherwise shown last; nothing judged without "now"', () => {
  const now = Date.UTC(2026, 11, 18, 15)
  const OLD_PAGE = { url: BROKER, title: '233 Broadway #12A | Example Realty', cited: ['3 bed, 2 bath. $5,895 per month. Listed September 1, 2026.'] }
  const OLD_ITEM = { ...ITEM, url: BROKER, listed: 'Listed September 1, 2026', available: '' }
  // A rental listed 108 days ago: dropped as stale, counted apart from the
  // pages that say the home is gone (the page never said so).
  const r = webCards([OLD_ITEM], found(OLD_PAGE), { now })
  assert.equal(r.cards.length, 0); assert.equal(r.reasons.stale, 1); assert.equal(r.reasons.gone, 0)
  // The same date on a sale is inside 120 days: kept.
  const sale = webCards([{ ...OLD_ITEM, kind: 'sale' }], found(OLD_PAGE), { now }).cards[0]
  assert.equal(sale.listed_on, '2026-09-01'); assert.equal(sale.old, undefined)
  // Without "now" (an older caller), nothing is judged by date.
  assert.equal(webCards([OLD_ITEM], found(OLD_PAGE)).cards.length, 1)
  // A fresh listing carries its day; the app prints its age from it.
  const fresh = webCards([ITEM], found(HOME_PAGE), { now }).cards[0]
  assert.equal(fresh.listed_on, '2026-12-03'); assert.equal(fresh.old, undefined)
  assert.equal(fresh.date_line, 'Listed December 3, 2026 · Available January 1, 2027')
  // Only the page's date is old: the card is kept, marked old, and goes last.
  const pages = found({ ...HOME_PAGE, age: 'August 1, 2026', cited: ['$5,895 per month. 3 beds, 2 baths.'] }, { url: BROKER, title: '15 Park Row #3C | Example Realty', cited: ['3 bed, 2 bath. $6,200 per month.'] })
  const both = webCards([{ ...ITEM, listed: '', available: '' }, { ...ITEM, url: BROKER, address: '15 Park Row #3C', price: '$6,200/mo', listed: '', available: '' }], pages, { now })
  assert.deepEqual(both.cards.map(c => c.url), [BROKER, HOME])
  assert.equal(both.cards[1].old, true); assert.equal(both.cards[1].page_on, '2026-08-01')
  assert.equal(both.dropped, 0)
  // "Updated" long ago is not a listing date: shown last, never dropped.
  const upd = found({ ...HOME_PAGE, cited: ['$5,895 per month. 3 beds, 2 baths. Updated September 1, 2026.'] })
  const kept = webCards([{ ...ITEM, listed: 'Updated September 1, 2026', available: '' }], upd, { now }).cards[0]
  assert.equal(kept.old, true); assert.equal(kept.listed_on, undefined)
  // The tool passes today's date.
  assert.match(readFileSync(new URL('../api/_chat-tools.js', import.meta.url), 'utf8'), /webCards\(input\.listings, ctx\.webResults, \{[^}]*now: Date\.now\(\) \}\)/)
})

test('the same home on a portal and on its brokerage\'s own site: the brokerage\'s page is the card', () => {
  const pages = found(HOME_PAGE, { url: BROKER, title: '233 Broadway #12A | Example Realty', cited: ['3 bed, 2 bath. $5,895 per month.'] })
  const r = webCards([ITEM, { ...ITEM, url: BROKER, listed: '', available: '' }], pages)
  assert.deepEqual(r.cards.map(c => c.url), [BROKER])
  assert.equal(r.cards[0].portal, false)
  assert.equal(webCards([ITEM], pages).cards[0].portal, true)
})

test('show_web_listings: a card dropped for an old listing date is not described to the model as gone', async () => {
  const OLD_PAGE = { url: BROKER, title: '233 Broadway #12A | Example Realty', cited: ['3 bed, 2 bath. $5,895 per month. Listed September 1, 2026.'] }
  const ctx = { env: {}, role: 'renter', webSearch: true, webResults: found(OLD_PAGE), personText: 'three bed downtown Manhattan' }
  const r = await runTool(ctx, 'show_web_listings', { listings: [{ ...ITEM, url: BROKER, listed: 'Listed September 1, 2026', available: '' }] })
  assert.match(r.text, /1 had a listing date too old/)
  assert.doesNotMatch(r.text, /says the home is rented/)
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
  // What was dropped is never described. (The list of left-over single-home
  // results that follows is another matter: titles and links the search
  // itself returned, tested below.)
  assert.doesNotMatch(none.text.split("Cuna's search also returned")[0], /5,895|Broadway/)
  assert.doesNotMatch(none.text, /5,895/)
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
  assert.match(on.client.calls[0].system[1].text, /every 14 days Cuna asks the person who posted an active listing whether it is still available\. If they do not answer within 4 days, the listing is taken off the market\. That is a check with the agent or owner, not a guarantee\./)
  const off = await chat([streamOf([{ type: 'text', text: 'ok' }])], 'how do you know it is available?', { env: {} })
  assert.match(off.client.calls[0].system[1].text, /Cuna runs no availability check of its own right now, so do not claim one/)
  assert.doesNotMatch(off.client.calls[0].system[1].text, /14 days/)
})

// ---------------------------------------------------------------- found in review
const SMALL = 'https://www.smithrealtynyc.com'
// On a site Cuna does not know, an address somewhere in the title is not
// enough: these are lists, agents, posts and marketplaces.
const NOT_A_HOME = [
  [SMALL + '/rentals/tribeca', 'Tribeca apartments | Smith Realty, 250 West 57th Street'],
  [SMALL + '/rentals/page/2', 'Rentals - Smith Realty, 55 Water Street'],
  [SMALL + '/agents/jane-doe', 'Jane Doe, 123 Broadway office'],
  [SMALL + '/blog/best-buildings', 'Living at 100 Broadway: a guide'],
  [SMALL + '/search-results/financial-district', 'Featured: 100 Broadway #12A'],
  [SMALL + '/available-apartments', 'Available now: 100 Broadway St'],
  [SMALL + '/nyc/financial-district-apartments', '100 Broadway and 3 more in FiDi'],
  ['https://www.nybits.com/apartments/financial_district_rentals.html', 'Financial District Apartments, 100 Broadway and more'],
  ['https://www.facebook.com/marketplace/nyc/propertyrentals', 'Marketplace: 3 bed at 100 Broadway'],
  ['https://www.reddit.com/r/NYCapartments/comments/abc/3br_at_100_broadway_5895/', '3BR at 100 Broadway $5,895'],
  [SMALL + '/tribeca-lofts', 'Tribeca Lofts - 5 Minute Walk to Subway'],
  [SMALL + '/tribeca-lofts', 'Luxury Rentals 24 Hour Doorman Plaza'],
  [SMALL + '/tribeca-lofts', 'Rentals | Call 212 555 0100 | 55 Water Street'],
  [SMALL + '/tribeca-lofts', 'Homes near 14 St Union Sq'],
  [SMALL + '/our-building', 'Welcome | Smith Realty, 250 West 57th Street'],
  ['https://www.corcoran.com/nyc-real-estate/for-rent/search/financial-district/22345678', 'Financial District | Corcoran'],
  // the page from the report, with its title rewritten to read like one home
  ['https://www.zumper.com/apartments-for-rent/new-york-ny/financial-district/3-beds', '$5,895 3 Bed at 100 Broadway, New York, NY 10038'],
]
// Single homes the first rules dropped.
const MORE_HOMES = [
  [SMALL + '/listings/88213', 'Sunny 3BR Elevator Loft'],
  [SMALL + '/listings/88213-100-broadway-12a', '100 Broadway #12A | Apartments for Rent in FiDi | Smith Realty'],
  [SMALL + '/listings/100-broadway-12a?utm_source=google&page=1', '100 Broadway #12A | Smith Realty'],
  [SMALL + '/properties/100-broadway-12a?type=rental', '100 Broadway #12A | Smith Realty'],
  [SMALL + '/100-broadway-12a', 'Sunny loft at 100 Broadway #12A | Smith Realty'],
  ['https://www.apartments.com/100-broadway-new-york-ny/9w2k1xp/', '100 Broadway - 3 Apartments for Rent | Apartments.com'],
  ['https://www.renthop.com/listings/100-broadway/12a/18123456', '100 Broadway, Apt 12A - 3 Bedroom Apartments for Rent in Financial District'],
  ['https://www.redfin.com/NY/New-York/100-Broadway-10005/unit-12A/home/45123456', '100 Broadway #12A | 3 Rentals nearby'],
]

test('review: on a site Cuna does not know, a list, an agent page or a post is never "one home", whatever address its title holds', () => {
  for (const [url, title] of NOT_A_HOME) assert.notEqual(pageKind(url, title), 'home', url + ' | ' + title)
  for (const [url, title] of MORE_HOMES) assert.equal(pageKind(url, title), 'home', url + ' | ' + title)
  // /listings/<n> alone, with a title that says nothing about a home, stays out
  assert.notEqual(pageKind(SMALL + '/listings/88213', 'Smith Realty'), 'home')
  assert.notEqual(pageKind(SMALL + '/rentals/2', 'Rentals'), 'home')
  for (const t of ['Tribeca Lofts - 5 Minute Walk to Subway', 'Luxury Rentals 24 Hour Doorman Plaza', '3 blocks to Union Sq', '42 photos of Park Ave']) assert.equal(hasStreetAddress(t), false, t)
  for (const t of ['55 Water Street', '100 Broadway #12A', '1 Hanover Sq', '8 Spruce St']) assert.equal(hasStreetAddress(t), true, t)
})

test('review: end to end, a small brokerage\'s list page with one home\'s details in a cited passage makes no listing card', () => {
  const url = SMALL + '/rentals/tribeca'
  const pages = found({ url, title: 'Tribeca apartments | Smith Realty, 250 West 57th Street', cited: ['3 bed on Broadway 10038 $5,895/mo. 2 bed on Duane St $4,900.'] })
  const r = webCards([{ url, price: '$5,895/mo', beds: '3 bed', area: 'Tribeca' }], pages, { browse: [{ url, beds: 3 }] })
  assert.equal(r.cards.length, 0); assert.equal(r.reasons.list, 1)
  assert.equal(r.browse.length, 1, 'it may still be a Browse link')
  const nybits = 'https://www.nybits.com/apartments/financial_district_rentals.html'
  assert.equal(webCards([{ url: nybits, price: '$5,895', address: '100 Broadway' }], found({ url: nybits, title: 'Financial District Apartments, 100 Broadway and more', cited: ['100 Broadway $5,895'] })).cards.length, 0)
})

test('review: a date is shown only as the page states it, never put together from words in different places', () => {
  const page = (cited) => found({ ...HOME_PAGE, cited: [cited] })
  const card = (item, cited) => webCards([{ ...ITEM, listed: '', available: '', ...item }], page(cited)).cards[0]
  // month, day and year picked from three places; "now" from "Apply now"
  const a = card({ listed: 'Listed December 3, 2026', available: 'now' }, '$5,895 3 bed 2 bath. Apply now. Built 2026 renovation. Open house December weekend. Posted 12 days ago.')
  assert.equal(a.listed, ''); assert.equal(a.available, ''); assert.equal(a.date_line, DATE_NOT_SHOWN)
  // the "2" of "2 bath" is not "2 days ago"
  assert.equal(card({ listed: 'Updated 2 days ago' }, '$5,895 3 bed 2 bath. Posted 12 days ago.').listed, '')
  // a real date on the page that is another kind of date (an open house) is not a listing date
  assert.equal(card({ listed: 'Listed December 3, 2026' }, '$5,895 3 bed. Open house December 3, 2026.').listed, '')
  // "Posted" on the page does not become "Updated" on the card
  assert.equal(card({ listed: 'Updated 12 days ago' }, '$5,895 3 bed. Posted 12 days ago.').listed, '')
  // what the page does state is kept, in the page's own form
  assert.equal(card({ listed: 'Posted 12 days ago' }, '$5,895 3 bed. Posted 12 days ago.').listed, 'Posted 12 days ago')
  assert.equal(card({ listed: 'Listed Dec 3, 2026' }, '$5,895 3 bed. Listed on December 3rd, 2026.').listed, 'Listed Dec 3, 2026')
  assert.equal(card({ available: 'Available now' }, '$5,895 3 bed. Available now.').available, 'Available now')
  assert.equal(card({ available: 'immediately' }, '$5,895 3 bed. Available immediately.').available, 'Available immediately')
  assert.equal(card({ available: 'January 1, 2027' }, '$5,895 3 bed. Move in January 1, 2027.').available, 'Available January 1, 2027')
  assert.equal(card({ available: 'January 1, 2027' }, '$5,895 3 bed. Listed January 1, 2027.').available, '')
})

test('review: an address stands only when its number and street are together on the page; a price is a dollar amount the page states', () => {
  assert.equal(addressStands('350 W 42nd St', '$4,350 2 bed, 42 photos'), false)
  assert.equal(addressStands('350 W 42nd St', 'Jane Roe has closed 350 deals in 42 neighborhoods'), false)
  assert.equal(addressStands('350 W 42nd St', 'a loft at 350 West 42nd Street, 12B'), true)
  assert.equal(addressStands('350 West 42nd Street Apt 12B', 'listing 350 w 42nd st 12b'), true)
  assert.equal(addressStands('45-10 Court Square W', '45-10 Court Sq West #3'), true)
  assert.equal(addressStands('233 Broadway #12A', '$233 fee. Broadway views'), false)
  assert.equal(addressStands('Broadway', '233 Broadway'), false)
  const compass = 'https://www.compass.com/listing/loft-manhattan-ny/1234567890123456789/'
  const thin = found({ url: compass, title: 'Loft | Compass', cited: ['$4,350/mo 2 bed, 42 photos'] })
  assert.equal(webCards([{ url: compass, price: '$4,350', beds: '2 bed', address: '350 W 42nd St' }], thin).cards.length, 0)
  assert.equal(webCards([{ url: compass, price: '$4,350', beds: '2 bed' }], thin).cards.length, 1)
  // a number on the page that is not a price
  const views = found({ url: compass, title: 'Loft | Compass', cited: ['3 bed, 5,895 views this week. Rent $7,200.'] })
  assert.equal(webCards([{ url: compass, price: '$5,895', beds: '3 bed' }], views).cards.length, 0)
  assert.equal(webCards([{ url: compass, price: '$7,200', beds: '3 bed' }], views).cards.length, 1)
})

test('review: a Browse label takes only a borough or a neighborhood Cuna knows; one building\'s page does not pair a price with another home\'s size', () => {
  const said = 'Appt in nyc three bed safe area chic elevator downtown Manhattan, Broadway at five thousand'
  const label = (area, areas) => webCards([], found(LIST_PAGE), { browse: [{ url: LIST, beds: 3, area }], personText: said, areas }).browse[0].label
  assert.equal(label('chic elevator downtown'), 'Browse 3-bedrooms on Zumper')
  assert.equal(label('hattan'), 'Browse 3-bedrooms on Zumper')
  assert.equal(label('Broadway at five thousand'), 'Browse 3-bedrooms on Zumper')
  assert.equal(label('manhattan'), 'Browse 3-bedrooms in Manhattan on Zumper')
  assert.equal(label('financial district', ['Financial District']), 'Browse 3-bedrooms in Financial District on Zumper', 'named in the page title')
  assert.equal(label('Astoria', ['Astoria']), 'Browse 3-bedrooms on Zumper', 'neither typed nor in the title')
  // a building page
  const building = 'https://streeteasy.com/building/19-dutch'
  assert.equal(buildingPage(building), true)
  assert.equal(buildingPage('https://streeteasy.com/building/19-dutch/12a'), false)
  // several homes' prices on one page: no price can be told apart, so the
  // building page is no card at all
  const many = found({ url: building, title: '19 Dutch | StreetEasy', cited: ['Studio $3,900/mo. 1 bed $4,800/mo. 3 bed $9,500/mo.'] })
  assert.equal(webCards([{ url: building, price: '$3,900', beds: '3 bed' }], many).cards.length, 0)
  const apart = found({ url: building, title: '19 Dutch | StreetEasy', cited: ['Studio $3,900/mo.', '3 bed $9,500/mo.'] })
  assert.equal(webCards([{ url: building, price: '$9,500', beds: '3 bed' }], apart).cards.length, 0)
  // one price on the page: its size shows only when the same passage gives both
  const one = found({ url: building, title: '19 Dutch | StreetEasy', cited: ['3 bed for $9,500/mo.'] })
  assert.equal(webCards([{ url: building, price: '$9,500', beds: '3 bed' }], one).cards[0].beds, '3 bed')
  const split = found({ url: building, title: '19 Dutch | StreetEasy', cited: ['Rent $9,500/mo.', 'Studios and 3 bed homes.'] })
  assert.equal(webCards([{ url: building, beds: '3 bed' }], split).cards[0].beds, '')
})

// ---------------------------------------------------------------- a home whose price the page does not give
const CORCORAN = 'https://www.corcoran.com/listing/for-rent/88-greenwich-street-1201-manhattan-ny-10006/22891234/regionId/1'
const CORCORAN_PAGE = { url: CORCORAN, title: '88 Greenwich Street #1201 | Corcoran', cited: [] }
const CORCORAN_2 = 'https://www.corcoran.com/listing/for-rent/15-broad-street-2410-manhattan-ny-10005/22895555/regionId/1'
const CORCORAN_2_PAGE = { url: CORCORAN_2, title: '15 Broad Street #2410 | Corcoran', cited: ['2 bed, 2 bath with a washer and dryer.'] }

test('no price on the page: the home is still a card, with no price and "See the price on Corcoran"', () => {
  assert.equal(PRICE_ON_SITE('Corcoran'), 'See the price on Corcoran')
  assert.equal(pageKind(CORCORAN, CORCORAN_PAGE.title), 'home')
  // the model leaves the price out
  const r = webCards([{ url: CORCORAN, address: '88 Greenwich Street #1201', beds: '2 bed', area: 'Financial District', kind: 'rent' }], found(CORCORAN_PAGE))
  assert.equal(r.cards.length, 1); assert.equal(r.dropped, 0)
  const c = r.cards[0]
  assert.equal(c.url, CORCORAN); assert.equal(c.source, 'Corcoran')
  assert.equal(c.price, ''); assert.equal(c.price_on_site, true)
  assert.equal(c.address, '88 Greenwich Street #1201')
  assert.equal(c.beds, '', 'bedrooms the page does not state are left blank')
  assert.equal(c.area, '', 'so is an area')
  assert.equal(c.date_line, DATE_NOT_SHOWN)
  // no address given: the one the page's own title opens with
  const titled = webCards([{ url: CORCORAN }], found(CORCORAN_PAGE)).cards[0]
  assert.equal(titled.address, '88 Greenwich Street #1201'); assert.equal(titled.price, '')
  assert.equal(titleAddress('233 Broadway, Unit 12A, Manhattan, NY 10279 | Compass'), '233 Broadway Unit 12A')
  assert.equal(titleAddress('53 Park Pl | Example'), '53 Park Pl')
  assert.equal(titleAddress('Jane Roe Realty, 123 Broadway'), '', 'an address later in a title may be an office')
  assert.equal(titleAddress('3 Bedroom Apartment at 233 Broadway'), '')
  // beds the page does state are shown
  const two = webCards([{ url: CORCORAN_2, address: '15 Broad Street #2410', beds: '2 bed, 2 bath' }], found(CORCORAN_2_PAGE)).cards[0]
  assert.equal(two.beds, '2 bed, 2 bath'); assert.equal(two.price, '')
})

test('a price the page does not state is nowhere: not on the card, not in the facts, not in what the model is told', async () => {
  const pages = found(CORCORAN_PAGE, HOME_PAGE)
  const r = webCards([{ url: CORCORAN, price: '$6,750/mo', address: '88 Greenwich Street #1201', kind: 'rent' }], pages)
  assert.equal(r.cards.length, 1)
  assert.doesNotMatch(JSON.stringify(r), /6,?750/)
  assert.equal(r.cards[0].price, '')
  // a bare number is not a price either
  assert.equal(webCards([{ url: CORCORAN, price: '6750', address: '88 Greenwich Street #1201' }], pages).cards[0].price, '')
  // through the tool: the result text, the facts and the note for the next turn
  const ctx = { env: {}, role: 'renter', webSearch: true, webResults: pages, personText: 'two bed downtown under $6,000' }
  const out = await runTool(ctx, 'show_web_listings', { listings: [{ url: CORCORAN, price: '$6,750/mo', address: '88 Greenwich Street #1201' }, ITEM] })
  assert.doesNotMatch(JSON.stringify(out), /6,?750/)
  assert.equal(out.facts.trim(), '$5,895/mo')
  assert.doesNotMatch(contextNote(out.cards), /6,?750/)
  assert.match(contextNote(out.cards), /no price shown \(Cuna could not confirm it; the card says "See the price on Corcoran"\)/)
  // confirmed price first, whatever order was asked
  assert.deepEqual(out.cards[0].items.map(i => i.url), [HOME, CORCORAN])
  assert.match(out.text, /2 link cards are shown/)
  assert.match(out.text, /1 of these shows a price\. 1 shows no price and says "See the price on \[site\]" instead \(Corcoran\)/)
  assert.match(out.text, /Cuna has not confirmed it fits any budget the person gave/)
  assert.match(out.text, /Never state or guess a price for it/)
  // counts for web_stats, and both cards count as single homes
  assert.equal(ctx.webStats.homes, 2); assert.equal(ctx.webStats.no_price, 1); assert.equal(ctx.webStats.asked, 2)
  assert.equal(ctx.turn.web, 2)
  assert.equal(lastResortCard({ ...ctx, lastUserText: 'x' }), null, 'two single homes: no last resort')
  // only confirmed prices: the text says nothing about missing prices
  const priced = await runTool({ ...ctx, turn: undefined, webStats: undefined }, 'show_web_listings', { listings: [ITEM] })
  assert.doesNotMatch(priced.text, /no price|See the price/)
})

test('a page that says the home is gone is dropped, with or without a price', () => {
  const gone = (title, cited = []) => webCards([{ url: CORCORAN, address: '88 Greenwich Street #1201' }], found({ url: CORCORAN, title, cited }))
  for (const t of ['88 Greenwich Street #1201 - Rented | Corcoran', '88 Greenwich Street #1201 (Sold) | Corcoran', '88 Greenwich Street #1201 | Off Market | Corcoran', '88 Greenwich Street #1201, in contract | Corcoran']) {
    const r = gone(t)
    assert.equal(r.cards.length, 0, t); assert.equal(r.reasons.gone, 1, t)
  }
  for (const p of ['This apartment has been leased.', 'This listing is no longer available.', 'Status: Contract signed', 'Temporarily off the market']) assert.equal(gone(CORCORAN_PAGE.title, [p]).reasons.gone, 1, p)
  // a confirmed price does not save it
  assert.equal(webCards([ITEM], found({ ...HOME_PAGE, cited: [...HOME_PAGE.cited, 'Rented on December 9, 2026.'] })).reasons.gone, 1)
  // history and neighbours are not the home's own status
  for (const p of ['Last sold in 2019.', 'It was rented for less in 2023.', 'Can be rented furnished.', 'Recently sold homes nearby', 'Sold as is.', 'Rent-stabilized, for sale by owner', 'Leased by Example Realty']) {
    assert.equal(saysGone(p), false, p)
    assert.equal(gone(CORCORAN_PAGE.title, [p]).cards.length, 1, p)
  }
  // one building's page lists several homes: only its title counts
  const building = 'https://streeteasy.com/building/19-dutch'
  const b = found({ url: building, title: '19 Dutch Street | StreetEasy', cited: ['Studio $3,900/mo. Unit 4B rented.'] })
  assert.equal(webCards([{ url: building, price: '$3,900' }], b).cards.length, 1)
})

test('no confirmed price and no address on the page: nothing to tell the home by, so no card', () => {
  const compass = 'https://www.compass.com/listing/loft-manhattan-ny/1234567890123456789/'
  const thin = found({ url: compass, title: 'Loft | Compass', cited: ['A bright two bedroom loft.'] })
  for (const item of [{ url: compass }, { url: compass, price: '$4,350' }, { url: compass, price: '$4,350', beds: '2 bed', area: 'SoHo' }, { url: compass, address: '350 W 42nd St' }]) {
    const r = webCards([item], thin)
    assert.equal(r.cards.length, 0); assert.equal(r.reasons.unchecked, 1)
  }
})

test('a page of many homes is never a card, price or no price', () => {
  for (const item of [{ url: LIST }, { url: LIST, address: '233 Broadway #12A' }, { url: LIST, price: '$5,895', address: '233 Broadway #12A' }]) {
    const r = webCards([item], found(LIST_PAGE))
    assert.equal(r.cards.length, 0); assert.equal(r.reasons.list, 1)
  }
})

test('a card with a confirmed price is what it was, and comes before the ones without', () => {
  const card = webCards([ITEM], found(HOME_PAGE)).cards[0]
  assert.deepEqual(card, {
    url: HOME, source: 'Zumper', price: '$5,895/mo', beds: '3 bed, 2 bath', area: 'Financial District', kind: 'rent',
    address: '233 Broadway #12A', listed: 'Listed December 3, 2026', available: 'Available January 1, 2027', page_date: '',
    date_line: 'Listed December 3, 2026 · Available January 1, 2027', date_shown: true, portal: true,
  })
  assert.equal('price_on_site' in card, false)
  const r = webCards([{ url: CORCORAN }, { url: CORCORAN_2 }, ITEM], found(CORCORAN_PAGE, CORCORAN_2_PAGE, HOME_PAGE))
  assert.deepEqual(r.cards.map(c => c.url), [HOME, CORCORAN, CORCORAN_2])
  // ten at most, the priced ones kept (a limit, not a check)
  assert.equal(MAX_CARDS, 10); assert.equal(MAX_ITEMS, 24)
  const many = Array.from({ length: 12 }, (_, i) => ({ url: `https://www.corcoran.com/listing/for-rent/${10 + i}-wall-street-${i}a-manhattan-ny-10005/2289${1000 + i}/regionId/1`, title: `${10 + i} Wall Street #${i}A | Corcoran`, cited: [] }))
  const capped = webCards([...many.map(p => ({ url: p.url })), ITEM], found(...many, HOME_PAGE))
  assert.equal(capped.cards.length, 10); assert.equal(capped.cards[0].url, HOME)
  assert.equal(capped.cards.filter(c => c.price_on_site).length, 9)
  // up to 24 items are read from one call; the 25th is not looked at
  const lots = Array.from({ length: 25 }, (_, i) => ({ url: `https://www.corcoran.com/listing/for-rent/${10 + i}-wall-street-${i}a-manhattan-ny-10005/2289${1000 + i}/regionId/1`, title: `${10 + i} Wall Street #${i}A | Corcoran`, cited: [] }))
  const read = webCards(lots.map(p => ({ url: p.url })), found(...lots))
  assert.equal(read.cards.length, 10); assert.equal(read.dropped, 0)
})

test('two homes without a price are two homes; the same home twice is one, and the copy with a price wins', () => {
  // different homes, same site, both with no price and no beds
  const r = webCards([{ url: CORCORAN }, { url: CORCORAN_2 }], found(CORCORAN_PAGE, CORCORAN_2_PAGE))
  assert.equal(r.cards.length, 2); assert.equal(r.dropped, 0)
  // two units of one building
  const unitB = CORCORAN.replace('1201', '1404').replace('22891234', '22891299')
  const units = webCards([{ url: CORCORAN }, { url: unitB }], found(CORCORAN_PAGE, { url: unitB, title: '88 Greenwich Street #1404 | Corcoran', cited: [] }))
  assert.equal(units.cards.length, 2)
  // the same home on a portal without a price and on the brokerage's page: the brokerage's page
  const portal = 'https://www.zumper.com/apartments-for-rent/56419999/2-bedroom-financial-district-new-york-ny'
  const portalPage = { url: portal, title: '88 Greenwich Street #1201, New York, NY 10006 | Zumper', cited: [] }
  const twice = webCards([{ url: portal }, { url: CORCORAN }], found(portalPage, CORCORAN_PAGE))
  assert.deepEqual(twice.cards.map(c => c.url), [CORCORAN]); assert.equal(twice.reasons.link, 1)
  // the same home, one copy with a confirmed price: that copy is the card
  const pricedPortal = { ...portalPage, cited: ['$6,200 per month.'] }
  const mixed = webCards([{ url: CORCORAN }, { url: portal, price: '$6,200', address: '88 Greenwich Street #1201' }], found(CORCORAN_PAGE, pricedPortal))
  assert.deepEqual(mixed.cards.map(c => c.url), [portal]); assert.equal(mixed.cards[0].price, '$6,200/mo')
})

test('the model is told: a price may be left out, never guessed; only homes that fit; never a home that is gone', () => {
  const tool = toolsFor({ role: 'renter', webSearch: true }).find(t => t.name === 'show_web_listings')
  assert.deepEqual(tool.input_schema.properties.listings.items.required, ['url'])
  assert.match(tool.description, /leave `price` out and give its street address/)
  assert.match(tool.description, /See the price on \[site\]/)
  assert.match(tool.description, /never a page that says rented, leased, sold, in contract, off market or no longer available/)
  assert.match(CHAT_RULES, /leave its price out and give its street address/)
  assert.match(CHAT_RULES, /never state or guess a price for it, in a card or in your text/)
  assert.match(CHAT_RULES, /Choose only homes that fit what the person asked/)
  assert.match(CHAT_RULES, /Never choose a page that says the home is rented, leased, sold, in contract, off market or no longer available/)
  assert.match(CHAT_RULES, /for those the price is on the other site, and if the person gave a budget, they may be over it/)
  assert.doesNotMatch(tool.description, /[—–]/)
})

test('a web search turn with no price on the page: the card says where the price is, and a price in the answer is not let through', async () => {
  const results = { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: CORCORAN, title: CORCORAN_PAGE.title, page_age: null, encrypted_content: 'x' }] }
  const { cards, text, client, events } = await chat([
    streamOf([
      SEARCH, results,
      { type: 'text', text: '88 Greenwich Street #1201: 2 bed.' },
      toolUse('show_web_listings', { listings: [{ url: CORCORAN, price: '$6,750/mo', address: '88 Greenwich Street #1201', kind: 'rent' }] }, 2),
    ], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'I found one home on Corcoran. Its card does not show a price, so check it on their site; it may be over your budget. The apartment rents for $6,750 a month.' }]),
  ], 'two bed rental in the Financial District')
  const web = cards.find(c => c.type === 'web')
  assert.equal(web.items.length, 1); assert.equal(web.items[0].price, ''); assert.equal(web.items[0].price_on_site, true)
  assert.doesNotMatch(JSON.stringify(cards), /6,?750/)
  assert.doesNotMatch(text, /6,?750/)
  assert.match(client.calls[1].messages.at(-1).content[0].content, /This card shows no price and says "See the price on \[site\]" instead \(Corcoran\)/)
  const stats = events.find(e => e.t === 'web_stats')
  assert.equal(stats.homes, 1); assert.equal(stats.no_price, 1)
  assert.doesNotMatch(events.at(-1).context || '', /6,?750/)
})

// ---- review fixes ----
test('review: a house number, a unit or a ZIP code in a title never confirms a price', () => {
  const url = 'https://www.corcoran.com/listing/for-rent/2500-main-st-4200-brooklyn-ny-11201/22334455/regionId/1'
  const page = { url, title: '2500 Main St #4200, Brooklyn, NY 11201 | Corcoran', cited: [] }
  for (const price of ['$2,500/mo', '$4,200/mo', '$11,201/mo']) {
    const c = webCards([{ url, price }], found(page)).cards[0]
    assert.equal(c.price, '', price); assert.equal(c.price_on_site, true)
    assert.doesNotMatch(JSON.stringify(c), /\$/)
  }
  // a price is a DOLLAR figure the passage states: a bare number is not read
  assert.equal(webCards([{ url, price: '$3,900/mo' }], found({ ...page, cited: ['2 bed, rent 3,900 per month'] })).cards[0].price, '')
  assert.equal(webCards([{ url, price: '$3,900/mo' }], found({ ...page, cited: ['Rent: $3,900. 2 bed.'] })).cards[0].price, '$3,900/mo')
})

test('review: a price cannot ride onto a card inside its address, size or area', () => {
  const r = webCards([{ url: CORCORAN, address: '88 Greenwich Street #1201 - $2,950/mo' }], found(CORCORAN_PAGE))
  assert.equal(r.cards.length, 0); assert.equal(r.reasons.unchecked, 1)
  const page = { ...CORCORAN_PAGE, title: '88 Greenwich Street #1201, 2 Bed, Financial District | Corcoran' }
  const c = webCards([{ url: CORCORAN, price: '$2,950', address: '88 Greenwich Street #1201', beds: '2 bed for $2,950 a month', area: 'Financial District $2,950' }], found(page)).cards[0]
  assert.equal(c.price, ''); assert.equal(c.beds, '2 bed'); assert.equal(c.area, '')
  assert.doesNotMatch(JSON.stringify(c), /2,?950|\$/)
})

test('review: one building\'s page is not a card without a confirmed price', () => {
  const pages = [
    { url: 'https://www.corcoran.com/building/financial-district/20-pine-street-1234', title: '20 Pine Street - The Collection | Corcoran', cited: [] },
    { url: 'https://www.compass.com/building/20-pine-street-manhattan-ny/123456', title: '20 Pine Street | Compass', cited: [] },
    { url: 'https://streeteasy.com/building/233-broadway', title: '233 Broadway in Tribeca | StreetEasy', cited: ['Unit 12A rented'] },
  ]
  for (const p of pages) {
    assert.equal(buildingPage(p.url), true, p.url)
    const r = webCards([{ url: p.url, beds: '2 bed' }], found(p))
    assert.equal(r.cards.length, 0, p.url)
  }
  // one unit's page on StreetEasy is not a building's page
  assert.equal(buildingPage('https://streeteasy.com/building/20-pine-street-new_york/1234'), false)
})

test('review: two units of one building are two homes; one home spelled two ways on two sites is one', () => {
  assert.equal(titleAddress('225 Rector Place 10M, New York, NY 10280 | Corcoran'), '225 Rector Place 10M')
  assert.equal(titleAddress('233 Broadway - 12A'), '233 Broadway 12A')
  assert.equal(titleAddress('45-10 Court Square W #9C'), '45-10 Court Square W #9C')
  assert.equal(titleAddress('123 Main St 2BR apartment'), '123 Main St')
  assert.equal(titleAddress('123 Main St, Brooklyn, NY 11201'), '123 Main St')
  assert.equal(titleAddress('10 Rooms Available Park Ave'), '')
  const u1 = 'https://www.corcoran.com/listing/for-rent/233-broadway-12a-manhattan-ny-10279/301/regionId/1'
  const u2 = 'https://www.corcoran.com/listing/for-rent/233-broadway-30b-manhattan-ny-10279/302/regionId/1'
  // the titles give no unit: two links on one site are still two listings
  const r = webCards([{ url: u1 }, { url: u2 }], found({ url: u1, title: '233 Broadway | Corcoran', cited: [] }, { url: u2, title: '233 Broadway | Corcoran', cited: [] }))
  assert.equal(r.cards.length, 2); assert.equal(r.reasons.link, 0)
  // the same home on two sites, spelled two ways
  const compass = 'https://www.compass.com/listing/53-park-place-unit-4e-manhattan-ny-10007/1234567890123456789/'
  const cor = 'https://www.corcoran.com/listing/for-rent/53-park-pl-4e-manhattan-ny-10007/303/regionId/1'
  const same = webCards([{ url: cor }, { url: compass }], found({ url: cor, title: '53 Park Pl #4E | Corcoran', cited: [] }, { url: compass, title: '53 Park Place Unit 4E | Compass', cited: [] }))
  assert.equal(same.cards.length, 1); assert.equal(same.cards[0].url, cor)
  // a different unit on the other site stays
  const other = webCards([{ url: cor }, { url: compass }], found({ url: cor, title: '53 Park Pl #4E | Corcoran', cited: [] }, { url: compass, title: '53 Park Place Unit 5F | Compass', cited: [] }))
  assert.equal(other.cards.length, 2)
})

test('review: more ways a page says a home is gone, and what is still not one', () => {
  for (const p of ['In-contract', 'This apartment was rented in October 2026.', 'This home was sold on Nov 3, 2026.', '(Unavailable)', 'Lease Signed', 'Sale pending', 'This listing is no longer active', 'Status: Closed', 'In contract with a buyer', 'No longer on market', 'This unit is not currently available']) assert.equal(saysGone(p), true, p)
  for (const p of ['It was rented for $3,000 in 2021.', 'The retail space is leased to a cafe.', 'View sold and rented listings', 'Sold out of 40 units, 2 remain', 'Price unavailable', 'Pets not available', 'for rent', 'leasehold']) assert.equal(saysGone(p), false, p)
})

test('review: the note back to the model does not invent an "other" card or a budget', async () => {
  const ctx = { webResults: found(CORCORAN_PAGE, CORCORAN_2_PAGE), env: {}, role: 'renter', webSearch: true, personText: 'studio in fidi' }
  const one = await runTool(ctx, 'show_web_listings', { listings: [{ url: CORCORAN }] })
  assert.doesNotMatch(one.text, /0 of these|for the other|the budget the person gave|  /)
  assert.match(one.text, /say that the price is on the other site, and, only if the person gave a budget, that it may be over it/)
  const two = await runTool({ ...ctx, turn: undefined, webStats: undefined }, 'show_web_listings', { listings: [{ url: CORCORAN }, { url: CORCORAN_2 }] })
  assert.match(two.text, /None of these shows a price: each shows no price/)
  assert.doesNotMatch(contextNote(one.cards), /  /)
})

// ---------------------------------------------------------------- a search shows more homes
test('homeCandidates: the single-home results not on a card yet; never a list, a Cuna page, a gone home or one already asked for', () => {
  const GONE = { url: 'https://www.corcoran.com/listing/for-rent/1-wall-street-9z-manhattan-ny-10005/22890001/regionId/1', title: '1 Wall Street #9Z - Rented | Corcoran', cited: [] }
  const CUNA = { url: 'https://hellocuna.com/listing/00000000-0000-4000-8000-000000000001', title: '12 Test St #1', cited: [] }
  const results = found(HOME_PAGE, LIST_PAGE, CORCORAN_PAGE, CORCORAN_2_PAGE, GONE, CUNA)
  assert.deepEqual(homeCandidates(results).map(c => c.url), [HOME, CORCORAN, CORCORAN_2])
  assert.deepEqual(homeCandidates(results)[1], { url: CORCORAN, title: '88 Greenwich Street #1201 | Corcoran' })
  // already shown or already asked for, by link or by key
  assert.deepEqual(homeCandidates(results, { shown: [HOME, urlKey(CORCORAN)] }).map(c => c.url), [CORCORAN_2])
  assert.deepEqual(homeCandidates(results, { max: 1 }).map(c => c.url), [HOME])
  assert.deepEqual(homeCandidates(new Map()), [])
  assert.deepEqual(homeCandidates(null), [])
  // a title that fails the wording scan is left blank; the link stays
  const worded = found({ url: CORCORAN, title: '88 Greenwich Street #1201, perfect for young professionals | Corcoran', cited: [] })
  assert.deepEqual(homeCandidates(worded), [{ url: CORCORAN, title: '' }])
  // it is a list for the model, never a card: nothing here has a price, beds or a date
  for (const c of homeCandidates(results)) assert.deepEqual(Object.keys(c), ['url', 'title'])
})

test('show_web_listings hands the left-over single homes back once: never twice, never on the last round, never a page already dropped', async () => {
  const ctx = { webResults: found(HOME_PAGE, LIST_PAGE, CORCORAN_PAGE, CORCORAN_2_PAGE), env: {}, role: 'renter', webSearch: true, personText: '3 bed in fidi' }
  const first = await runTool(ctx, 'show_web_listings', { listings: [ITEM, { url: 'https://www.corcoran.com/not-in-results' }] })
  assert.match(first.text, /Cuna's search also returned 2 more pages that are one home each and are not on a card yet:\n- 88 Greenwich Street #1201 \| Corcoran: https:\/\/www\.corcoran\.com\/listing\/for-rent\/88-greenwich[^\n]+\n- 15 Broad Street #2410 \| Corcoran: [^\n]+\nFor each one that fits what the person asked \(size, area, rent or sale, and budget as far as the result shows\), call show_web_listings once more with its details exactly as that result states them\. Leave out any that do not fit\. Do not search again for this\.$/)
  assert.doesNotMatch(first.text.split("Cuna's search also returned")[1], /zumper/i, 'the home already on a card is not offered')
  assert.equal(ctx.turn.offered, 2); assert.equal(ctx.webStats.offered, 2)
  // The second call makes its cards through the same check, and gets no second list.
  const second = await runTool(ctx, 'show_web_listings', { listings: [{ url: CORCORAN }] })
  assert.deepEqual(second.cards[0].items.map(i => i.url), [CORCORAN])
  assert.equal(second.cards[0].items[0].price_on_site, true)
  assert.doesNotMatch(second.text, /Cuna's search also returned/)
  assert.equal(ctx.webStats.offered, 2)
  // Nearly out of time or rounds: no list, there is no round left to use it.
  const late = { ...ctx, turn: { asked: false, cuna: 0, web: 0, criteria: null, noOffer: true }, webStats: undefined }
  assert.doesNotMatch((await runTool(late, 'show_web_listings', { listings: [ITEM] })).text, /Cuna's search also returned/)
  // A page that was asked for and dropped is not offered again.
  const dropped = { ...ctx, turn: undefined, webStats: undefined, webResults: found(HOME_PAGE, CORCORAN_PAGE) }
  const r = await runTool(dropped, 'show_web_listings', { listings: [{ url: CORCORAN, address: '1 Made Up Street' }] })
  assert.equal(r.cards.length, 0)
  assert.match(r.text, /1 more page that is one home and is not on a card yet/)
  assert.doesNotMatch(r.text.split("Cuna's search also returned")[1], /corcoran/i)
  // One sentence in the rules tells the model what the list is for.
  assert.match(CHAT_RULES, /When Cuna lists single-home results you left off, go through that list once and make a card for each one that fits\./)
})

test('a price in the title of a left-over result is not a known figure: the dollar check reads the tool text without that list', async () => {
  const PRICED = { ...CORCORAN_PAGE, title: '88 Greenwich Street #1201 for $12,500 | Corcoran' }
  const ctx = { webResults: found(HOME_PAGE, PRICED), env: {}, role: 'renter', webSearch: true, personText: '3 bed in fidi' }
  const r = await runTool(ctx, 'show_web_listings', { listings: [ITEM] })
  // The model still reads the list, title and all.
  assert.match(r.text, /Cuna's search also returned 1 more page[^]*\$12,500/)
  // The part the dollar check takes figures from stops before it.
  assert.doesNotMatch(r.checked, /Cuna's search also returned|12,500/)
  assert.ok(r.text.startsWith(r.checked))
  assert.equal(knownNumbers(r.checked).has(12500), false)
  assert.equal(knownNumbers(r.text).has(12500), true, 'which is what the check would have accepted before')
  // A tool with no such list: the two are the same text.
  const plain = await runTool({ ...ctx, turn: undefined, webStats: undefined, webResults: found(HOME_PAGE) }, 'show_web_listings', { listings: [ITEM] })
  assert.equal(plain.checked, plain.text)
  assert.match(readFileSync(new URL('../api/_chat.js', import.meta.url), 'utf8'), /knownNumbers\(\(r\.checked \?\? r\.text\) \+ '\\n' \+ \(r\.facts \|\| ''\), known\)/)
})

test('a web search turn with a left-over home: the model\'s second call makes the card, its lines for the check are never shown, and the count is reported', async () => {
  const BOTH = { type: 'web_search_tool_result', tool_use_id: 's1', content: [
    { type: 'web_search_result', url: HOME, title: HOME_PAGE.title, page_age: null, encrypted_content: 'x' },
    { type: 'web_search_result', url: CORCORAN, title: CORCORAN_PAGE.title, page_age: null, encrypted_content: 'x' },
  ] }
  const { cards, text, client, events } = await chat([
    streamOf([
      SEARCH, BOTH,
      { type: 'text', text: '233 Broadway #12A: $5,895 a month, 3 bed.', citations: [cite(HOME, HOME_PAGE.title, '$5,895 per month. 3 beds, 2 baths.')] },
      toolUse('show_web_listings', { listings: [{ url: HOME, price: '$5,895/mo', beds: '3 bed', address: '233 Broadway #12A' }] }, 1),
    ], { stop: 'tool_use' }),
    streamOf([
      { type: 'text', text: '88 Greenwich Street #1201: no price on the page.' },
      toolUse('show_web_listings', { listings: [{ url: CORCORAN, address: '88 Greenwich Street #1201' }] }, 2),
    ], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'I found two homes and put them on cards below. One shows its price on the other site.' }]),
  ], '3 bed in the Financial District')
  assert.match(client.calls[1].messages.at(-1).content[0].content, /Cuna's search also returned 1 more page that is one home/)
  assert.deepEqual(cards.filter(c => c.type === 'web').flatMap(c => c.items.map(i => i.url)), [HOME, CORCORAN])
  assert.equal(text, 'I found two homes and put them on cards below. One shows its price on the other site.')
  assert.doesNotMatch(events.filter(e => e.t === 'text').map(e => e.d).join(''), /Greenwich|Broadway/)
  assert.equal(events.find(e => e.t === 'web_stats').offered, 1)
  assert.equal(events.find(e => e.t === 'web_stats').homes, 2)
  // If the model writes an answer instead of a second call, its words are the answer.
  const plain = await chat([
    streamOf([SEARCH, BOTH, toolUse('show_web_listings', { listings: [{ url: CORCORAN, address: '88 Greenwich Street #1201' }] }, 1)], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'I found one home and put it on a card below.' }]),
  ], '3 bed in the Financial District')
  assert.equal(plain.text, 'I found one home and put it on a card below.')
})

// ---------------------------------------------------------------- the "Get an alert" card appears by itself
test('"Get an alert": the server adds the card when a Cuna search found nothing, from its own reading of the criteria', async () => {
  const none = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 2, price_max: 9000, listing_type: 'rent', neighborhoods: ['Astoria'] })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Cuna has no listing that matches right now.' }]),
  ], '2 bed rental under $9,000 in Astoria', { env: {} })
  const alert = none.cards.find(c => c.type === 'action')
  assert.deepEqual(alert, { type: 'action', action: 'save_search', auto: true, search: { filters: { listing_type: 'rent', price_max: '9000', beds_min: '2' }, neighborhoods: [{ id: 'h-as', name: 'Astoria' }] } })
  // After the tools' cards, before "Search this on StreetEasy".
  assert.deepEqual(none.cards.map(c => c.type), ['action', 'streeteasy'])
  assert.match(none.events.at(-1).context, new RegExp(ALERT_NOTE))
  // The model is told not to ask and not to make the card.
  assert.match(CHAT_RULES, /Cuna's app then puts a "Get an alert" card under your answer by itself\. Do not ask whether they want one, and do not call propose_action for it\./)
  assert.doesNotMatch(CHAT_RULES, /Want an alert when a match is posted/)
})

test('"Get an alert": not when a Cuna home was shown, not without a criterion, not twice in a chat, not on top of the model\'s own card, never for a poster', async () => {
  const search = { filters: { beds_min: '2' }, neighborhoods: [] }
  const turn = (over = {}) => ({ asked: true, cuna: 0, web: 0, criteria: null, search, ...over })
  assert.deepEqual(alertCard({ role: 'renter', turn: turn() }), { type: 'action', action: 'save_search', search, auto: true })
  assert.equal(alertCard({ role: null, turn: turn() }).auto, true, 'a visitor gets it too: the card asks them to create an account')
  assert.equal(alertCard({ role: 'poster', turn: turn() }), null)
  assert.equal(alertCard({ role: 'renter', turn: turn({ cuna: 1 }) }), null)
  assert.equal(alertCard({ role: 'renter', turn: turn({ proposedSave: true }) }), null)
  assert.equal(alertCard({ role: 'renter', turn: turn({ search: { filters: {}, neighborhoods: [] } }) }), null)
  assert.equal(alertCard({ role: 'renter', turn: turn({ search: null }) }), null)
  assert.equal(alertCard({ role: 'renter', alertShown: true, turn: turn() }), null)
  assert.equal(alertCard({ role: 'renter' }), null)
  // A Cuna search that found homes: no card.
  const some = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 3 })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Two homes fit.' }]),
  ], '3 bed', { rows: [ROW(1), ROW(2)], env: {} })
  assert.equal(some.cards.some(c => c.type === 'action'), false)
  // The model made the card itself (the person asked for an alert): one card, not two.
  const asked = await chat([
    streamOf([toolUse('search_cuna_listings', { beds_min: 2, neighborhoods: ['Astoria'] }), toolUse('propose_action', { action: 'save_search', search: { beds_min: 2, neighborhoods: ['Astoria'] } }, 2)], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Nothing on Cuna yet. I put a card below to confirm.' }]),
  ], 'tell me when a 2 bed in Astoria is posted', { env: {} })
  assert.equal(asked.cards.filter(c => c.type === 'action').length, 1)
  assert.equal(asked.cards.find(c => c.type === 'action').auto, undefined)
  // An earlier answer of this chat already carried one: not again.
  const calls = []
  const client = { calls, beta: { messages: { stream(p) { calls.push(p); return queue.shift() } } } }
  const queue = [
    streamOf([toolUse('search_cuna_listings', { beds_min: 1, neighborhoods: ['Astoria'] })], { stop: 'tool_use' }),
    streamOf([{ type: 'text', text: 'Still nothing on Cuna.' }]),
  ]
  const events = []
  await runChat({ client, store: fakeStore(), env: {}, actor: { kind: 'user', key: 'u:x', userId: 'u1' }, role: 'renter', requestId: 'r1', db: fakeDb([]), city: CITY }, { messages: [
    { role: 'user', content: '2 bed in Astoria' },
    { role: 'assistant', content: 'Nothing on Cuna yet.', context: contextNote([{ type: 'action', action: 'save_search', auto: true, search }]) },
    { role: 'user', content: 'and a 1 bed?' },
  ] }, e => events.push(e))
  assert.equal(events.some(e => e.t === 'card' && e.card.type === 'action'), false)
})

// ---------------------------------------------------------------- price and fees as the page lists them
test('listedPrice: one price the passage states, shown in its own figure; nothing for a range or several homes', () => {
  // a single price
  assert.deepEqual(listedPrice(['3 bed, 2 bath. $4,200/mo. Available now.']), { text: '$4,200/mo', value: 4200 })
  assert.deepEqual(listedPrice(['$4,200 per month, heat included']), { text: '$4,200/mo', value: 4200 })
  assert.deepEqual(listedPrice(['Rent: $4,200. Two bedrooms.']), { text: '$4,200/mo', value: 4200 })
  assert.deepEqual(listedPrice(['Asking $1,250,000. Maintenance $1,840/mo.'], 'sale'), { text: '$1,250,000', value: 1250000 })
  assert.deepEqual(listedPrice(['Price $1.2M, 2 bed'], 'sale'), { text: '$1.2M', value: 1200000 })
  // the same price twice is still one price
  assert.equal(listedPrice(['$4,200/mo.', 'Rent $4,200 a month.']).value, 4200)
  // a range: no price
  for (const p of ['$3,500 - $4,200/mo', '$3,500 to $4,200 per month', 'From $3,500/mo', 'Starting at $3,500/mo', '$3,500+/mo', 'Rents up to $4,200/mo']) assert.equal(listedPrice([p]), null, p)
  // two homes in one passage, or across passages: no price
  for (const ps of [['1 bed $3,500/mo, 2 bed $4,800/mo'], ['Unit 3A $4,200/mo, unit 5C $4,800'], ['Unit 3A: $4,200/mo. Unit 5C: 4,800/mo'], ['Rent $4,200/mo.', 'Rent 4,800'], ['Studio $3,900/mo.', '3 bed $9,500/mo.']]) assert.equal(listedPrice(ps), null, ps.join(' | '))
  // no word that makes it a price, a bare number, a fee or a deposit: no price
  for (const p of ['$4,200. 3 beds.', 'rent 4,200 per month', 'Broker fee $4,200', 'Security deposit $4,200', 'Net effective rent $3,900/mo']) assert.equal(listedPrice([p]), null, p)
  // a fee next to the price does not spoil it
  assert.equal(listedPrice(['$4,200/mo. Broker fee $4,200. Application fee $20.']).text, '$4,200/mo')
  // a monthly figure is not a sale price, and a sale price is not a rent
  assert.equal(listedPrice(['$4,200/mo'], 'sale'), null)
  assert.equal(listedPrice(['Price $1,250,000'], 'rent'), null)
  assert.equal(listedPrice([], 'rent'), null); assert.equal(listedPrice(undefined), null)
})

test('listedFees: no-fee wording, a fee with its amount, and nothing guessed', () => {
  // no-fee wording
  assert.deepEqual(listedFees(['No fee! $4,200/mo']), ['No broker fee'])
  assert.deepEqual(listedFees(['No broker fee, 2 bed']), ['No broker fee'])
  assert.deepEqual(listedFees(['NO-FEE 1 bedroom']), ['No broker fee'])
  // a fee with its amount
  assert.deepEqual(listedFees(['$4,200/mo. Broker fee: $4,200.']), ['Broker fee: $4,200'])
  // a percentage keeps what it is of; "of" something unclear is left out
  assert.deepEqual(listedFees(['Broker fee of 15% of annual rent']), ['Broker fee: 15% of annual rent'])
  assert.deepEqual(listedFees(["Broker fee: 12% of the first year's rent"]), ['Broker fee: 12% of annual rent'])
  assert.deepEqual(listedFees(['Broker fee: 12% of something']), [])
  assert.deepEqual(listedFees(['Amenity fee $100/mo. Application fee $20.']), ['Amenity fee: $100/mo', 'Application fee: $20'])
  // only an amount AFTER the fee's name counts: a figure before it is as
  // often the rent
  assert.deepEqual(listedFees(['$20 application fee']), [])
  for (const p of ['$4,200/mo broker fee applies', 'Rent $4,200 Broker fee applies', '$4,200/mo Broker fee paid by landlord', '2 bed · $4,200 Broker fee: owner pays']) assert.deepEqual(listedFees([p]), [], p)
  assert.deepEqual(listedFees(['Application fee $20 Amenity fee included']), ['Application fee: $20'])
  // "no fee" about something else is not "No broker fee"
  for (const p of ['$4,200/mo. Search no fee apartments in Brooklyn', 'There is no fee to apply. Rent: $4,200', 'Similar no-fee rentals nearby']) assert.deepEqual(listedFees([p]), [], p)
  assert.deepEqual(listedFees(['This apartment is no fee.']), ['No broker fee'])
  // no application fee is not "no broker fee"
  assert.deepEqual(listedFees(['No application fee']), [])
  // a fee without an amount, a range, or two amounts: left out
  assert.deepEqual(listedFees(['Broker fee applies']), [])
  assert.deepEqual(listedFees(['Amenity fee $50 - $150']), [])
  assert.deepEqual(listedFees(['Broker fee $4,200', 'Broker fee $3,000']), [])
  // "no fee" and a broker fee together: neither line
  assert.deepEqual(listedFees(['No fee. Broker fee $4,200']), [])
})

test('a web card shows the price and fees its passages state, never the model\'s figure', () => {
  const page = { ...HOME_PAGE, cited: ['$5,895 per month. 3 beds, 2 baths. No broker fee. Amenity fee $150/mo.'] }
  const c = webCards([{ ...ITEM, price: '' }], found(page)).cards[0]
  assert.equal(c.price, '$5,895/mo', 'read from the passage even when the model gave none')
  assert.deepEqual(c.fees, ['No broker fee', 'Amenity fee: $150/mo'])
  // the model naming another figure takes the price away, never replaces it
  const other = webCards([{ ...ITEM, price: '$5,500/mo' }], found(page)).cards[0]
  assert.equal(other.price, ''); assert.equal(other.price_on_site, true)
  // a sale card carries no fee lines
  assert.equal('fees' in webCards([{ ...ITEM, kind: 'sale', price: '' }], found(page)).cards[0], false)
  // the card without fees has no fees key
  assert.equal('fees' in webCards([ITEM], found(HOME_PAGE)).cards[0], false)
})
