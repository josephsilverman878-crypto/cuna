// Ask Cuna: what kind of page a web search result is, going only by its
// address and its title (the two things the server can read; the page
// itself is never fetched). Pure rules, tested directly
// (tests/ai-chat-web.test.mjs).
//
//   pageKind(url, title) -> 'home' | 'list' | 'unknown'
//     home     the page of ONE home (or one building): a listing card may
//              link to it
//     list     a search, a category or a neighborhood page ("828 Rentals",
//              "Apartments for Rent in ..."): never a listing card. It may be
//              shown as a plainly labelled "Browse ... on [site]" link.
//     unknown  cannot tell: treated as not a home, and not shown at all
//
// When in doubt the answer is 'unknown'. A wrong 'home' puts one home's
// price on a link that opens hundreds of others; a wrong 'unknown' only
// leaves a card out.

// ---------------------------------------------------------------- titles
const STREET = '(?:st|street|ave|avenue|av|blvd|boulevard|rd|road|pl|place|dr|drive|ct|court|ln|lane|ter|terrace|pkwy|parkway|sq|square|way|row|plaza|slip|concourse|tpke|turnpike|hwy|highway|expy|loop|mews|alley|crescent|oval|circle|cir)'
const NOT_STREET_WORDS = '(?!(?:bed|beds|bedroom|bedrooms|bath|baths|br|bd|ba|apartments?|homes?|rentals?|listings?|results?|houses?|condos?|units?|properties|for|in|on|near|to|and|or|the|of|minute|minutes|min|mins|hour|hours|hr|hrs|block|blocks|step|steps|mile|miles|photos?|days?|weeks?|months?|years?|call|rooms?|family|guide|available)\\b)'
// "53 Park Pl", "350 W 42nd St", "1 Central Park West", "123 Broadway",
// "45-10 Court Square W", "88 Greenwich Street #1201"
const STREET_ADDRESS = new RegExp(
  `\\b\\d{1,5}(?:-\\d{1,4})?\\s+(?:${NOT_STREET_WORDS}[a-z0-9.']+\\s+){0,4}${STREET}\\b\\.?` +
  `|\\b\\d{1,5}(?:-\\d{1,4})?\\s+(?:(?:n|s|e|w|north|south|east|west)\\.?\\s+)?(?:broadway|bowery|park row|central park (?:west|south|north)|riverside|the bowery)\\b`, 'i')

export function hasStreetAddress(text) {
  return STREET_ADDRESS.test(String(text || ''))
}

// Does a page's title name ONE home by its street address? An address
// somewhere in a title is not enough: a brokerage puts its office address
// there, a list page names one of its homes. It counts when the title OPENS
// with the address, or when the address's house number is also in the last
// piece of the page's own link.
function titleNamesHome(title, lastSegment) {
  const t = String(title || '').trim()
  const m = STREET_ADDRESS.exec(t)
  if (!m) return false
  if (m.index === 0) return true
  const number = /^\d+/.exec(m[0])?.[0]
  return !!number && String(lastSegment || '').split(/[^a-z0-9]+/i).includes(number)
}

// The street address a page's title OPENS with, in the title's own words,
// with its unit when one follows ("233 Broadway #12A", "53 Park Pl Unit 4E",
// "225 Rector Place 10M", "233 Broadway - 12A", "45-10 Court Square W #9C").
// A unit with no "#" or "Unit" before it counts only when it holds a letter
// AND a digit and is not a size ("2BR"). '' when the title does not open
// with an address: one further along may be an office's, or one home on a
// list.
const NOT_A_UNIT = /^\d+(?:br|bd|ba|bed|beds|bath|baths|bdrm|rd|st|nd|th)$/i
export function titleAddress(title) {
  const t = String(title || '').trim()
  const m = STREET_ADDRESS.exec(t)
  if (!m || m.index !== 0) return ''
  let rest = t.slice(m[0].length)
  const dir = /^\s+(?:n|s|e|w|north|south|east|west)\b\.?(?=\s*(?:[,#|-]|$))/i.exec(rest)
  if (dir) rest = rest.slice(dir[0].length)
  const marked = /^,?\s*(?:#\s?[a-z0-9-]{1,6}|(?:apt|apartment|unit|ph|penthouse)\.?\s+#?(?=[a-z0-9-]*\d)[a-z0-9-]{1,6})(?![a-z0-9])/i.exec(rest)
  const bare = marked ? null : /^(?:,\s*|\s+-\s+|\s+)((?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{2,6})(?![a-z0-9])/i.exec(rest)
  const unit = marked ? marked[0].replace(/^,?\s*/, '') : bare && !NOT_A_UNIT.test(bare[1]) ? bare[1] : ''
  return (m[0].replace(/\.$/, '') + (dir ? dir[0].replace(/\.$/, '') : '') + (unit ? ' ' + unit : '')).replace(/\s+/g, ' ').trim()
}

// Does a page say its home is gone? "Rented", "Leased", "Sold", "In
// contract", "Off market", "No longer available", read from the words the
// server can see. History ("last sold in 2019", "was rented for") and
// neighbours ("sold homes nearby") are not the home's own status.
// "Was rented for $3,000" is a past price (history); "was rented on Dec 1"
// is the home's status and counts.
const NOT_BEFORE = '(?<!\\b(?:last|previously|formerly|be|being|never|not|if|once|until|when|get|gets)\\s)'
const GONE_WORD = new RegExp(NOT_BEFORE +
  '\\b(?:rented|leased|sold|delisted)\\b' +
  '(?!\\s+(?:by|as|with|to|nearby|homes|listings|prices?|comps|comparables|data|history|furnished|unfurnished|separately|together|out\\s+(?:to|of)|(?:and|or|&)\\s+(?:rented|leased|sold))\\b)', 'gi')
const GONE_STATUS = new RegExp(NOT_BEFORE +
  '\\b(?:off[- ](?:the[- ])?market|no longer (?:available|active|on (?:the )?market|listed|for (?:rent|sale))|(?:in|under)[- ]contract|contract signed|leases? (?:signed|out)|(?:sale|application|offer|contract) pending|status:?\\s*(?:pending|closed|unavailable)' +
  '|(?:home|apartment|apt|unit|listing|property|residence|rental) (?:is )?(?:currently )?(?:unavailable|not (?:currently )?available)|not currently available)\\b' +
  '|[(\\[]\\s*(?:unavailable|pending|closed)\\s*[)\\]]', 'i')
export function saysGone(text) {
  const t = String(text || '')
  if (GONE_STATUS.test(t)) return true
  for (const m of t.matchAll(GONE_WORD)) {
    const past = /\b(?:was|were)\s$/i.test(t.slice(0, m.index))
    if (past && /^\s+for\b/i.test(t.slice(m.index + m[0].length))) continue
    return true
  }
  return false
}

// A count of homes: "828 Rentals", "1,204 Apartments", "45 Homes for Sale",
// "312 results". Not "250 West 50th Street Apartments" (an address).
const COUNT = new RegExp(
  `\\b(\\d[\\d,]*)\\+?(?!\\s*-?\\s*(?:bed|br\\b|bd\\b))\\s+(?:(?:available|new|luxury|cheap|affordable|no[- ]fee|pet[- ]friendly|furnished|nyc|manhattan|brooklyn|queens|bronx|studio|\\d[- ]bed(?:room)?|bedroom)\\s+){0,2}` +
  `(?:rentals?|apartments|apts|homes|houses|condos|co-?ops|townhomes|townhouses|listings|results|properties|places|units (?:for|available))\\b(?!\\s+${STREET}\\b)`, 'i')
// "Apartments for Rent in ...", "Homes for Sale in ...", "Rentals in ..."
const PLURAL_FOR = /\b(?:apartments|apts|homes|houses|condos|co-?ops|townhomes|townhouses|rentals|lofts|studios|properties|listings|rooms|sublets)\s+(?:&\s+\w+\s+)?(?:for\s+(?:rent|sale|lease)|available|in\s+[A-Z]|near\s+[A-Z])/i
const FOR_IN = /\bfor\s+(?:rent|sale|lease)\s+in\b/i
const LIST_WORDS = /\bsearch results\b|\bpage \d+ of\b|\bbrowse (?:all|our)\b|\ball listings\b|\bour listings\b|\breal estate (?:listings|search)\b|\bneighbou?rhood guide\b|\bmarket report\b|\b(?:top|best) \d+\b/i

function titleSaysList(title) {
  const t = String(title || '')
  if (!t) return null
  if (LIST_WORDS.test(t)) return 'sure'
  const count = COUNT.exec(t)
  // "3 Apartments for Rent" under one building's name is a small count; on a
  // link that is plainly one home's, it does not make the page a list.
  if (count) return Number(count[1].replace(/,/g, '')) >= 10 ? 'sure' : 'few'
  if (PLURAL_FOR.test(t)) return 'likely'
  if (FOR_IN.test(t) && !hasStreetAddress(t)) return 'likely'
  return null
}

// ---------------------------------------------------------------- addresses
// For the sites people in New York City really land on. `home` and `list`
// are tested against the path (lowercased, no trailing slash). The first
// rule that matches decides; no match leaves it to the general rules.
const ID = '[a-z0-9]*\\d[a-z0-9]*'      // a slug piece that holds a digit
const SITES = [
  ['zumper.com', {
    home: [/^\/apartments-for-rent\/\d{5,}(?:\/|$)/, /^\/apartment-buildings\/p?\d+(?:\/|$)/, /^\/address\//],
    list: [/^\/apartments-for-rent\/[a-z]/, /^\/(?:rent-research|blog|houses-for-rent|rooms-for-rent|condos-for-rent|short-term-rentals)(?:\/|$)/],
  }],
  ['padmapper.com', {
    home: [/^\/apartments\/\d{5,}p?(?:\/|$)/, /^\/buildings\/p?\d+(?:\/|$)/],
    list: [/^\/apartments\/[a-z]/, /^\/(?:houses|rooms|condos)\/[a-z]/],
  }],
  ['apartments.com', {
    // /the-eugene-new-york-ny/9w2k1xp : a place, then its seven-character id
    home: [/^\/[a-z0-9-]+\/(?=[a-z0-9]*\d)[a-z0-9]{6,8}$/],
    list: [/^\/[a-z0-9-]+(?:\/(?:\d-bedrooms?|studios?|under-\d+|over-\d+|min-\d+|max-\d+|pet-friendly|cheap|luxury|\d+)[a-z0-9-]*)*$/, /^\/(?:apartments|houses|condos|townhomes|off-campus-housing|local|blog|rent-comparison)(?:\/|$)/],
  }],
  ['renthop.com', {
    home: [/^\/listings\/[^/]+\/[^/]+\/\d{4,}$/, /^\/listings\/\d{4,}$/],
    list: [/^\/(?:apartments-for-rent|search|nyc|neighborhoods?|average-rent-in|no-fee-apartments|studios-for-rent|\d-bedroom-apartments-for-rent|buildings|managers|rental-stats)(?:\/|$)/, /-apartments-for-rent(?:\/|$)/],
  }],
  ['trulia.com', {
    home: [/^\/(?:p|home|rental|property|c|builder-community-plan)\/[a-z]{2}\/.+\d/, /^\/(?:home|rental)\/.+-\d{5,}$/, /^\/building\/.+\d/],
    list: [/^\/(?:for_rent|for_sale|sold|rent|n|real_estate|county|city|neighborhoods?)(?:\/|$)/, /^\/[a-z]{2}\/[a-z_-]+(?:\/[a-z_-]+)?$/],
  }],
  ['realtor.com', {
    home: [/^\/realestateandhomes-detail\/./, /^\/rentals\/details\/./],
    list: [/^\/(?:realestateandhomes-search|apartments|rentals|houses-for-rent|local|realestateagents|soldhomeprices|propertyrecord-search|research|news|advice)(?:\/|$)/],
  }],
  ['redfin.com', {
    home: [/\/home\/\d+$/, /\/apartment\/\d+$/, /\/unit-[^/]+\/home\/\d+$/],
    list: [/^\/(?:city|neighborhood|zipcode|county|school|state|houses-near-me|apartments-for-rent|news|blog|rentals)(?:\/|$)/, /\/(?:apartments-for-rent|houses-for-rent|rentals|condos|filter)(?:\/|$)/],
  }],
  ['hotpads.com', {
    home: [/\/pad$/, /\/building$/, /\/pad\//],
    list: [/(?:apartments|houses|condos|townhomes|rooms)-for-rent/, /-for-rent$/],
  }],
  ['rent.com', {
    home: [new RegExp(`^/[a-z-]+/[a-z-]+-(?:apartments|houses|condos|townhouses)/[a-z0-9-]*-(?:\\d+-)?(?:lnp|lv|p)?${ID}$`)],
    list: [/^\/[a-z-]+\/[a-z-]+-(?:apartments|houses|condos|townhouses)(?:\/(?:\d-bedroom|studio|cheap|luxury|pet-friendly)[a-z0-9-]*)*$/, /^\/(?:blog|research|neighborhoods?)(?:\/|$)/, /_condos_houses_townhouses/],
  }],
  ['apartmentlist.com', {
    home: [new RegExp(`^/[a-z]{2}/[a-z-]+/[a-z0-9-]*${ID}[a-z0-9-]*--[a-z0-9]+$`)],
    list: [/^\/[a-z]{2}\/[a-z-]+$/, /^\/(?:renter-life|research|rental-property|rentonomics)(?:\/|$)/, /\/(?:\d-bedroom|studio|cheap|luxury|pet-friendly|neighborhoods?)[a-z0-9-]*$/],
  }],
  ['homes.com', {
    home: [/^\/property\/[^/]+\/[a-z0-9]+$/, /^\/community\//],
    list: [/\/(?:homes-for-sale|homes-for-rent|apartments-for-rent|houses-for-rent|condos-for-sale|townhomes-for-sale|neighborhood-search|schools|real-estate-agents|sold)(?:\/|$)/, /^\/(?:local-guide|neighborhood|city|zip-code)(?:\/|$)/],
  }],
  ['craigslist.org', {
    home: [/\/d\/[^/]+\/\d{8,}\.html$/, /^\/(?:[a-z]{3}\/)?[a-z]{3}\/\d{8,}\.html$/],
    list: [/\/search(?:\/|$)/, /^\/(?:[a-z]{3}\/)?[a-z]{3}$/, /^$/],
  }],
  ['streeteasy.com', {
    // /building/<building>/<unit> is one home; /building/<building> is one building
    home: [/^\/building\/[^/]+(?:\/[^/]+)?$/, /^\/(?:rental|sale)\/\d+/],
    list: [/^\/(?:for-rent|for-sale|rentals|sales|no-fee-rentals|buildings|neighborhoods?|blog|nyc|search|agents?|open-houses)(?:\/|$)/, /^\/\d-bedroom-apartments-for-(?:rent|sale)/, /^\/[a-z-]+\/(?:for-rent|for-sale)/],
  }],
  ['zillow.com', {
    home: [/^\/homedetails\/./, /^\/b\/./, /^\/apartments\/[^/]+\/[^/]+\/[a-z0-9]+$/, /^\/community\//],
    list: [/^\/homes(?:\/|$)/, /\/(?:rentals|apartments|houses|condos|rent-houses|sold|fsbo|home-values|real-estate)(?:\/|$)/, /_rb$/, /^\/[a-z-]+-[a-z]{2}(?:\/[a-z0-9-]+)*$/, /^\/(?:browse|rental-manager|learn|research|z)(?:\/|$)/],
  }],
  ['compass.com', {
    home: [/^\/listing\/./, /^\/homedetails\/./, /^\/building\/./],
    list: [/^\/(?:for-rent|for-sale|homes-for-sale|homes-for-rent|search|neighborhood-guides|neighborhoods?|agents|concierge|sold|open-houses|development|new-developments?)(?:\/|$)/],
  }],
  ['corcoran.com', {
    home: [/^\/listing\/(?:for-rent|for-sale|rent|sale)\/.+\d/, /^\/(?:nyc-real-estate\/)?for-(?:rent|sale)\/.+\/\d{5,}$/, /^\/building\/.+\d/],
    list: [/^\/search(?:\/|$)/, /^\/(?:nyc-real-estate|homes-for-sale|homes-for-rent|rentals|sales|neighborhoods?|agents?|new-developments?|open-houses|offices?)(?:\/|$)/],
  }],
  ['elliman.com', {
    home: [new RegExp(`^/(?:newyorkcity|new-york-city)/[a-z0-9-]*\\d+-[a-z0-9-]+-${ID}$`), /^\/(?:listing|listings)\/./],
    list: [/^\/search(?:\/|$)/, /^\/(?:newyorkcity|new-york-city)(?:\/(?:rentals|sales|for-rent|for-sale|neighborhoods?|new-development|open-houses|agents?|offices?)(?:\/.*)?)?$/, /^\/(?:agents?|offices?|neighborhoods?|rentals|sales|insider|resources|reports?)(?:\/|$)/],
  }],
  ['bhsusa.com', {
    home: [/^\/[a-z-]+\/[a-z-]+\/[^/]+\/(?:coop|co-op|condo|condop|rental|townhouse|house|loft|multi-family|single-family)[a-z-]*\/\d{5,}$/, /^\/(?:listing|rental|sale)\/.+\d/],
    list: [/^\/(?:for-rent|for-sale|buy|rent|search|neighborhoods?|agents?|new-developments?|open-houses|offices?|market-reports?)(?:\/|$)/],
  }],
  ['halstead.com', {
    home: [/^\/(?:sale|rental|rent)\/[a-z]{2}\/.+\/\d{5,}$/],
    list: [/^\/(?:sales|rentals|search|neighborhoods?|agents?|open-houses)(?:\/|$)/],
  }],
  ['sothebysrealty.com', {
    home: [/\/(?:sales|rentals)\/detail\/./],
    list: [/\/(?:sales|rentals|associates|offices|developments)\/[a-z-]+-(?:usa|ny)(?:\/|$)/, /\/(?:sales|rentals)\/?$/],
  }],
  ['nestseekers.com', {
    home: [/^\/(?:rentals|sales)\/\d{4,}(?:\/|$)/, /^\/\d{5,}(?:\/|$)/],
    list: [/^\/(?:rentals|sales|buildings|agents?|neighborhoods?|newdevelopments?|search)(?:\/[a-z-]*)*$/],
  }],
  ['bondnewyork.com', {
    home: [/^\/(?:listing|listings|rental|rentals|sale|sales)\/.*\d{4,}/],
    list: [/^\/(?:search|rentals|sales|for-rent|for-sale|agents?|neighborhoods?|new-developments?)(?:\/[a-z-]*)*$/],
  }],
  ['serhant.com', {
    home: [/^\/(?:listing|listings|properties|property)\/[^/]*\d[^/]*$/],
    list: [/^\/(?:search|listings|properties|rentals|sales|agents?|teams?|neighborhoods?|new-developments?|markets?)(?:\/[a-z-]*)*$/],
  }],
  ['kwnyc.com', {
    home: [/^\/(?:listing|listings|property|properties)\/.*\d{3,}/],
    list: [/^\/(?:search|listings|properties|rentals|sales|agents?|neighborhoods?)(?:\/[a-z-]*)*$/],
  }],
  ['brownstoner.com', {
    home: [/^\/listing\/./, /^\/real-estate-listings?\/.+\d/],
    list: [/^\/(?:real-estate|listings|rentals|sales|search|neighborhoods?|category|tag|brooklyn-life|architecture|development)(?:\/|$)/],
  }],
  ['nakedapartments.com', {
    home: [/^\/apartment\/./, /^\/rental\/\d+/],
    list: [/^\/(?:renter|nyc|apartments|no-fee|search)(?:\/|$)/],
  }],
]

// Path pieces that mean "many homes" on any site.
const LIST_SEGMENTS = new Set([
  'search', 'searches', 'search-results', 'results', 'browse', 'map', 'page', 'for-rent', 'for-sale', 'for_rent', 'for_sale', 'rentals', 'sales', 'rent', 'buy',
  'apartments-for-rent', 'homes-for-sale', 'homes-for-rent', 'houses-for-rent', 'condos-for-sale', 'condos-for-rent', 'no-fee-apartments',
  'neighborhood', 'neighborhoods', 'neighborhood-guides', 'neighbourhoods', 'city', 'cities', 'zipcode', 'zip', 'county', 'state',
  'listings', 'properties', 'apartments', 'homes', 'houses', 'condos', 'all-listings', 'our-listings', 'availabilities', 'availability', 'inventory', 'category', 'tag', 'tags', 'blog', 'news', 'guide', 'guides',
  'agents', 'agent', 'team', 'teams', 'offices', 'about', 'contact',
])
// A path piece that reads as "many homes" without being one of the words
// above: "search-results", "available-apartments", "financial-district-apartments",
// "financial_district_rentals.html", "apartments-for-rent-in-tribeca".
const LISTY_PIECE = /(?:^|[-_])(?:search|results?|browse)(?:[-_.]|$)|(?:^|[-_])(?:apartments|rentals|homes|houses|listings|condos|lofts|properties|propertyrentals)(?:\.[a-z]+)?$|^(?:apartments|rentals|homes|houses|listings|condos|available)[-_]|for[-_](?:rent|sale)/
// Pieces under which each page is usually ONE home when the piece after it
// holds a number: /listings/88213-100-broadway-12a
const ITEM_PARENTS = new Set(['listings', 'properties', 'rentals', 'sales', 'apartments', 'homes', 'for-rent', 'for-sale'])
// Pages that are about people, news or the company: never a home, and not a
// list of homes either.
const NOT_HOMES = new Set(['blog', 'news', 'guide', 'guides', 'agents', 'agent', 'team', 'teams', 'offices', 'about', 'contact', 'category', 'tag', 'tags', 'press', 'careers'])
// Sites where people talk about homes. A post there is not a home's page.
const TALK_SITES = ['reddit.com', 'facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'tiktok.com', 'youtube.com', 'pinterest.com', 'linkedin.com', 'quora.com', 'medium.com', 'yelp.com', 'wikipedia.org', 'nextdoor.com', 'threads.net']
// Path pieces that name one home on most sites that use them.
const HOME_SEGMENTS = new Set(['listing', 'property', 'homedetails', 'home-details', 'unit', 'apartment', 'rental', 'details', 'detail', 'pad'])
const FILTER_KEYS = /^(?:q|query|search|keyword|keywords|beds?|bedrooms?|baths?|min_?price|max_?price|price|price_?(?:min|max)|rent_?(?:min|max)|sort|order|filters?|location|neighbou?rhoods?|area|city|zip|bounds|bbox|lat|lng|lon|radius)$/i
// Keys that a search uses, and that one home's page often carries too
// (a photo number, a tab). They count only when the link is not plainly one
// home's.
const WEAK_FILTER_KEYS = /^(?:s|page|p|type|view|map)$/i

// Is this link on one of the listing sites and brokerages named above?
export function knownListingSite(url) {
  const u = parse(url)
  return !!u && SITES.some(([d]) => u.host === d || u.host.endsWith('.' + d))
}

function parse(raw) {
  try {
    const u = new URL(String(raw || '').trim())
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    return {
      host: u.hostname.toLowerCase().replace(/^www\./, ''),
      path: u.pathname.toLowerCase().replace(/\/+$/, ''),
      keys: [...u.searchParams.keys()],
    }
  } catch { return null }
}

// A page for one BUILDING, where several homes of different sizes and prices
// may be listed together. On Corcoran and Compass a building's page has more
// than one piece after /building/ (on StreetEasy that shape is one unit).
const DEEP_BUILDING_SITES = ['corcoran.com', 'compass.com']
export function buildingPage(url) {
  const u = parse(url)
  if (!u) return false
  if (u.host === 'apartments.com' || u.host.endsWith('.apartments.com')) return true
  if (DEEP_BUILDING_SITES.some(d => u.host === d || u.host.endsWith('.' + d)) && /^\/buildings?\/.+/.test(u.path)) return true
  return /^\/(?:building|buildings|apartment-buildings|b|community)\/[^/]+$/.test(u.path) || /\/building$/.test(u.path)
}

export function pageKind(url, title) {
  const u = parse(url)
  if (!u) return 'unknown'
  const says = titleSaysList(title)
  const segs = u.path.split('/').filter(Boolean)
  const last = segs[segs.length - 1] || ''
  // A link that carries search filters is a search.
  const filtered = u.keys.some(k => FILTER_KEYS.test(k))
  const weakly = u.keys.some(k => WEAK_FILTER_KEYS.test(k))
  if (TALK_SITES.some(d => u.host === d || u.host.endsWith('.' + d))) return 'unknown'

  const site = SITES.find(([d]) => u.host === d || u.host.endsWith('.' + d))
  if (site) {
    const rules = site[1]
    // A count of ten or more homes in the title settles it, whatever the
    // address looks like; so does a /search/ piece.
    if (says === 'sure' || segs.includes('search') || segs.includes('search-results')) return 'list'
    if (rules.home.some(re => re.test(u.path))) return filtered && says ? 'list' : 'home'
    if (rules.list.some(re => re.test(u.path))) return 'list'
    if (filtered || weakly || says) return 'list'
    // A known site, an address shape these rules do not know: a home only
    // when the title names it by its street address.
    return titleNamesHome(title, last) && segs.length >= 2 ? 'home' : 'unknown'
  }

  // Any other site (a brokerage's or a building's own).
  if (says === 'sure') return 'list'
  if (segs.length === 0) return filtered || says ? 'list' : 'unknown'   // a site's front page
  if (segs.some(s => NOT_HOMES.has(s))) return 'unknown'
  const digit = /\d/.test(last)
  const named = titleNamesHome(title, last)
  // /listing/<something with a number>: one home on most sites
  const homey = digit && segs.slice(0, -1).some(s => HOME_SEGMENTS.has(s))
  // /listings/<something with a number>: one home when the title agrees
  const item = digit && segs.length >= 2 && ITEM_PARENTS.has(segs[segs.length - 2]) && !/^\d{1,3}$/.test(last)
  const onItsOwn = item && (named || (!says && /^(?:listings|properties)$/.test(segs[segs.length - 2]) && /\b\d\s*-?\s*(?:bed|br\b|bd\b)|\bstudio\b|\bloft\b|#\s?\w|\$\s?\d/i.test(String(title || ''))))
  if (filtered) return 'list'
  if (segs.includes('page') || LIST_SEGMENTS.has(last) || LISTY_PIECE.test(last)) return 'list'
  // The title reads as a list ("Apartments for Rent in ..."): a home only
  // when both the link and the title's opening say it is one.
  if (says) return item && named ? 'home' : 'list'
  if (weakly && !homey && !onItsOwn) return 'list'
  if (homey || onItsOwn) return 'home'
  // A list word higher up the link (/rentals/tribeca): a list.
  if (segs.some(s => LIST_SEGMENTS.has(s) || LISTY_PIECE.test(s))) return 'list'
  return named ? 'home' : 'unknown'
}
