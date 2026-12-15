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
const STREET = '(?:st|street|ave|avenue|av|blvd|boulevard|rd|road|pl|place|dr|drive|ct|court|ln|lane|ter|terrace|pkwy|parkway|sq|square|way|row|plaza|walk|slip|concourse|tpke|turnpike|hwy|highway|expy|loop|mews|alley|crescent|oval|circle|cir)'
const NOT_STREET_WORDS = '(?!(?:bed|beds|bedroom|bedrooms|bath|baths|br|bd|ba|apartments?|homes?|rentals?|listings?|results?|houses?|condos?|units?|properties|for|in|on|near|to|and|or|the|of)\\b)'
// "53 Park Pl", "350 W 42nd St", "1 Central Park West", "123 Broadway",
// "45-10 Court Square W", "88 Greenwich Street #1201"
const STREET_ADDRESS = new RegExp(
  `\\b\\d{1,5}(?:-\\d{1,4})?\\s+(?:${NOT_STREET_WORDS}[a-z0-9.']+\\s+){0,4}${STREET}\\b\\.?` +
  `|\\b\\d{1,5}(?:-\\d{1,4})?\\s+(?:(?:n|s|e|w|north|south|east|west)\\.?\\s+)?(?:broadway|bowery|park row|central park (?:west|south|north)|riverside|the bowery)\\b`, 'i')

export function hasStreetAddress(text) {
  return STREET_ADDRESS.test(String(text || ''))
}

// A count of homes: "828 Rentals", "1,204 Apartments", "45 Homes for Sale",
// "312 results". Not "250 West 50th Street Apartments" (an address).
const COUNT = new RegExp(
  `\\b\\d[\\d,]*\\+?\\s+(?:(?:available|new|luxury|cheap|affordable|no[- ]fee|pet[- ]friendly|furnished|nyc|manhattan|brooklyn|queens|bronx|studio|\\d[- ]bed(?:room)?|bedroom)\\s+){0,2}` +
  `(?:rentals?|apartments|apts|homes|houses|condos|co-?ops|townhomes|townhouses|listings|results|properties|places|units (?:for|available))\\b(?!\\s+${STREET}\\b)`, 'i')
// "Apartments for Rent in ...", "Homes for Sale in ...", "Rentals in ..."
const PLURAL_FOR = /\b(?:apartments|apts|homes|houses|condos|co-?ops|townhomes|townhouses|rentals|lofts|studios|properties|listings|rooms|sublets)\s+(?:&\s+\w+\s+)?(?:for\s+(?:rent|sale|lease)|available|in\s+[A-Z]|near\s+[A-Z])/i
const FOR_IN = /\bfor\s+(?:rent|sale|lease)\s+in\b/i
const LIST_WORDS = /\bsearch results\b|\bpage \d+ of\b|\bbrowse (?:all|our)\b|\ball listings\b|\bour listings\b|\breal estate (?:listings|search)\b|\bneighbou?rhood guide\b|\bmarket report\b|\b(?:top|best) \d+\b/i

function titleSaysList(title) {
  const t = String(title || '')
  if (!t) return null
  if (COUNT.test(t) || LIST_WORDS.test(t)) return 'sure'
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
  'search', 'searches', 'results', 'browse', 'map', 'for-rent', 'for-sale', 'for_rent', 'for_sale', 'rentals', 'sales', 'rent', 'buy',
  'apartments-for-rent', 'homes-for-sale', 'homes-for-rent', 'houses-for-rent', 'condos-for-sale', 'condos-for-rent', 'no-fee-apartments',
  'neighborhood', 'neighborhoods', 'neighborhood-guides', 'neighbourhoods', 'city', 'cities', 'zipcode', 'zip', 'county', 'state',
  'listings', 'properties', 'all-listings', 'our-listings', 'availabilities', 'availability', 'inventory', 'category', 'tag', 'tags', 'blog', 'news', 'guide', 'guides',
  'agents', 'agent', 'team', 'teams', 'offices', 'about', 'contact',
])
// Path pieces that name one home on most sites that use them.
const HOME_SEGMENTS = new Set(['listing', 'property', 'homedetails', 'home-details', 'unit', 'apartment', 'rental', 'details', 'detail', 'pad'])
const FILTER_KEYS = /^(?:q|query|search|s|keyword|keywords|beds?|bedrooms?|baths?|min_?price|max_?price|price|price_?(?:min|max)|rent_?(?:min|max)|page|p|sort|order|filters?|location|neighbou?rhoods?|area|city|zip|bounds|bbox|lat|lng|lon|radius|type|view|map)$/i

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

export function pageKind(url, title) {
  const u = parse(url)
  if (!u) return 'unknown'
  const says = titleSaysList(title)
  // A count of homes in the title settles it, whatever the address looks like.
  if (says === 'sure') return 'list'
  // A link that carries search filters is a search.
  const filtered = u.keys.some(k => FILTER_KEYS.test(k))

  const site = SITES.find(([d]) => u.host === d || u.host.endsWith('.' + d))
  if (site) {
    const rules = site[1]
    if (rules.home.some(re => re.test(u.path))) return filtered && says ? 'list' : 'home'
    if (rules.list.some(re => re.test(u.path))) return 'list'
    if (filtered || says) return 'list'
    // A known site, an address shape these rules do not know: not a home.
    return hasStreetAddress(title) && u.path.split('/').filter(Boolean).length >= 2 ? 'home' : 'unknown'
  }

  // Any other site (a brokerage's or a building's own).
  const segs = u.path.split('/').filter(Boolean)
  if (filtered) return 'list'
  if (says) return 'list'
  if (segs.length === 0) return 'unknown'                      // a site's front page
  const last = segs[segs.length - 1]
  const listy = segs.some(s => LIST_SEGMENTS.has(s))
  const homey = segs.slice(0, -1).some(s => HOME_SEGMENTS.has(s))
  const titled = hasStreetAddress(title)
  // The last piece of the address is itself a list word: /rentals, /search
  if (LIST_SEGMENTS.has(last)) return 'list'
  // One home: its title gives a street address, or the address says
  // "listing/<something with a number>".
  if (titled) return 'home'
  if (homey && /\d/.test(last)) return 'home'
  if (listy) return 'list'
  return 'unknown'
}
