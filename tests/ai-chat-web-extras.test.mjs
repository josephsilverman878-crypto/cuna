import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { webCards, rememberResult, rememberCitation, listedBroker, listedBaths, MAX_BROKER_CHARS } from '../api/_chat-check.js'
import { cardStreetAddress, confidentMatch, streetKey, boroughIn, areaNamesPlace } from '../src/lib/webCardAddress.js'
import { webCardExtras, forgetWebCardExtras, buildingFactsLine, staticMapUrl } from '../src/lib/webCardEnrich.js'
import { webBrokerLine, webFacts, MAX_BROKER_CHARS as BROWSER_MAX } from '../src/lib/webCards.js'

// Part 2, richer web cards: the listing broker and baths the server reads
// from a card's own cited passages, and the rule that decides whether the
// city's address lookup found THE building on a card (so a map, the subway
// lines, the neighborhood and city records may be added in the browser).
// Everything here is pure or runs on stand-ins: no network, no database.
// What this cannot show: the real lookup's answers, the map, the layout.
// npm run test:ai

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')

// ---------------------------------------------------------------- the listing broker
test('the broker is read only from plain wordings, in the passage\'s own words', () => {
  const cases = [
    ['Listed by Compass. Available now.', 'Compass'],
    ['Listing by Jane Roe, Compass', 'Jane Roe'],
    ['Listing courtesy of Douglas Elliman Real Estate', 'Douglas Elliman Real Estate'],
    ['Listing provided courtesy of Compass. Great light.', 'Compass'],
    ['Offered by The Corcoran Group', 'The Corcoran Group'],
    ['Listing courtesy of The Corcoran Group | 2 beds', 'The Corcoran Group'],
    ['Brokerage: Brown Harris Stevens Residential Sales LLC', 'Brown Harris Stevens Residential Sales LLC'],
    ['Listing broker: Fox & Roach Realty; 3 beds', 'Fox & Roach Realty'],
    ['Bright corner home. Jane Roe, Licensed Real Estate Salesperson at Compass', 'Jane Roe'],
    ['Contact Jane Roe, Licensed Associate Real Estate Broker', 'Jane Roe'],
    ['Marketed by J. Roe', 'J. Roe'],
    ['Listed by St. Marks Realty, 2 beds', 'St. Marks Realty'],
    ['Listed by Compass on December 3, 2026 for $4,200/mo', 'Compass'],
    ['listed by: SERHANT - 3 beds', 'SERHANT'],
  ]
  for (const [passage, name] of cases) assert.equal(listedBroker([passage]), name, passage)
})

test('no broker when the passage does not name one plainly', () => {
  for (const passage of [
    '3 beds, 2 baths, $5,895 per month.',
    'Listed by owner',
    'Listed by the owner, no fee',
    'Listed December 3, 2026',
    'Listed by January 5',
    'This home was listed by a licensed real estate broker.',
    'Listed by our team of agents',
    'Listed by Verified Realty',
    'Listed by Jane@example.com',
    'Listing courtesy of R.E.',
    'Listed by A B C D E F G H I J',
    'Listed by ' + 'Abcdefghij '.repeat(7).trim(),
    // Someone else, or no longer theirs.
    'Photos courtesy of VHT Studios.',
    'Listing data courtesy of OneKey MLS.',
    'Information courtesy of REBNY Listing Service',
    'Courtesy of Douglas Elliman Real Estate',
    'Previously listed by Corcoran in 2021.',
    'Last listed by Douglas Elliman',
    'This is not listed by Compass',
    'No longer listed by Compass',
    'Buyer represented by Jane Roe',
    "Buyer's broker: John Doe",
    'Buyer\u2019s brokerage: Example Realty',
    'Mortgage broker: Chase Home Lending',
    'Broker: Jane Roe',
    'Co-broker: Nest Seekers',
    'Co-listing broker: Nest Seekers',
    'Presented by Chase Home Lending',
    'Presented by Compass',
    'Listed by Chase Home Lending',
    'Listing courtesy of OneKey MLS',
    'Listing courtesy of VHT Studios',
    'Listed by Private Owner',
    'Listed by Property Owner',
    // A portal is where a home is shown, not who lists it.
    'Listed by Zillow', 'Listed by StreetEasy', 'Listing by RentHop', 'Listed by Apartments.com', 'Listing courtesy of Zillow Rentals', 'Listed by Realtor.com',
    // A name cut at a number is no name.
    'Listed by Section 8 Welcome Realty',
    'Listed by Compass New York NY 10013',
  ]) assert.equal(listedBroker([passage]), '', passage)
  assert.equal(listedBroker([]), ''); assert.equal(listedBroker(null), ''); assert.equal(listedBroker([null, 42]), '')
  assert.equal(MAX_BROKER_CHARS, 60); assert.equal(BROWSER_MAX, MAX_BROKER_CHARS)
})

test('two firms in the passages: none is shown', () => {
  assert.equal(listedBroker(['Listed by Compass.', 'Listing courtesy of Corcoran']), '')
  assert.equal(listedBroker(['Listed by Compass. Similar home listed by Corcoran.']), '')
  assert.equal(listedBroker(['Listing provided courtesy of Compass and Corcoran']), '')
  assert.equal(listedBroker(['Listed by Jane Roe. Brokerage: Compass']), '', 'a person and a firm the words do not join')
  // The same one twice is one; a name inside a longer one is the longer one.
  assert.equal(listedBroker(['Listed by Compass.', 'Brokerage: Compass']), 'Compass')
  assert.equal(listedBroker(['Listed by Jane Roe of Compass', 'Brokerage: Compass']), 'Jane Roe of Compass')
})

test('a broker name that fails the fair-housing scan is not shown', () => {
  assert.equal(listedBroker(['Listed by Christians Only Realty']), '')
})

// ---------------------------------------------------------------- baths
test('baths: one stated count, or nothing', () => {
  assert.equal(listedBaths(['3 beds, 2 baths']), '2 bath')
  assert.equal(listedBaths(['2 bath', 'Two bathrooms, renovated']), '2 bath')
  assert.equal(listedBaths(['1.5 baths']), '1.5 bath')
  assert.equal(listedBaths(['3 bed 1 ba']), '1 bath')
  assert.equal(listedBaths('two-bath home'), '2 bath')
  // Two counts, a half bath, a price or a big number: nothing.
  assert.equal(listedBaths(['1 bath', '2 baths']), '')
  assert.equal(listedBaths(['1 full bath, 1 half bath']), '')
  assert.equal(listedBaths(['$4,200 bath budget']), '')
  assert.equal(listedBaths(['12 baths']), '')
  assert.equal(listedBaths(['3 beds']), ''); assert.equal(listedBaths([]), ''); assert.equal(listedBaths(null), '')
  // A range is not a count, and a number that belongs to something else is not one.
  for (const t of ['3-4 baths', '3 to 4 bathrooms', '1 or 2 baths', 'Unit 3 bathroom is new', 'Apt 2 bath renovated', 'no. 5 bath st', '#2 bath', 'Floor 4 bathroom shared', '5 Bath Street']) assert.equal(listedBaths([t]), '', t)
  assert.equal(listedBaths(['Unit 3 bathroom is new. 2 baths.']), '2 bath')
  // The title speaks only when the passages state no count.
  assert.equal(listedBaths(['3 beds for $4,000'], '3 Bed, 2 Bath Apartment'), '2 bath')
  assert.equal(listedBaths(['3 beds, 1 bath'], '3 Bed, 2 Bath Apartment'), '1 bath')
  assert.equal(listedBaths(['1 bath', '2 baths'], '3 Bed, 2 Bath Apartment'), '')
})

// ---------------------------------------------------------------- on the card
const HOME = 'https://www.examplerealty.com/listing/233-broadway-12a'
function found(...pages) {
  const results = new Map()
  for (const p of pages) {
    rememberResult(results, { type: 'web_search_result', url: p.url, title: p.title, page_age: null })
    for (const cited_text of p.cited || []) rememberCitation(results, { type: 'web_search_result_location', url: p.url, title: p.title, cited_text })
  }
  return results
}
const TITLE = '233 Broadway #12A | Example Realty'
const ITEM = { url: HOME, price: '$5,895/mo', beds: '3 bed', address: '233 Broadway #12A', area: 'Financial District', kind: 'rent' }

test('webCards: the broker and baths come from the card\'s own passages, never from the model', () => {
  const page = { url: HOME, title: TITLE, cited: ['$5,895 per month. 3 beds, 2 baths. Listed by Jane Roe, Example Realty.'] }
  const card = webCards([ITEM], found(page)).cards[0]
  assert.equal(card.broker, 'Jane Roe'); assert.equal(card.baths, '2 bath'); assert.equal(card.beds, '3 bed')
  assert.equal(webFacts(card), '3 bed · 2 bath · 233 Broadway #12A')
  assert.equal(webBrokerLine(card), 'Listed by Jane Roe')
  // What the model puts in those fields is not read at all.
  const pushy = webCards([{ ...ITEM, broker: 'Model Made Realty', baths: '9 bath' }], found({ ...page, cited: ['$5,895 per month. 3 beds.'] })).cards[0]
  assert.equal('broker' in pushy, false); assert.equal('baths' in pushy, false)
  // Baths already on the size line are not repeated.
  const both = webCards([{ ...ITEM, beds: '3 bed, 2 bath' }], found(page)).cards[0]
  assert.equal(both.beds, '3 bed, 2 bath'); assert.equal('baths' in both, false)
  // Two firms on the page: no broker. Two bath counts: no baths.
  const two = webCards([ITEM], found({ ...page, cited: ['$5,895 per month. 3 beds, 2 baths. Listed by Compass.', 'Another 3 bed has 1 bath. Listing courtesy of Corcoran.'] })).cards[0]
  assert.equal('broker' in two, false); assert.equal('baths' in two, false)
  // A name in the page's TITLE is not a cited passage.
  const titled = webCards([ITEM], found({ url: HOME, title: '233 Broadway #12A | Listed by Example Realty', cited: ['$5,895 per month. 3 beds.'] })).cards[0]
  assert.equal('broker' in titled, false)
  // No card says "Verified".
  for (const c of [card, pushy, both, two, titled]) assert.doesNotMatch(JSON.stringify(c), /verified/i)
})

// ---------------------------------------------------------------- the address on a card
test('a full street address is a house number and a street; an area alone is not', () => {
  const a = cardStreetAddress({ address: '233 Broadway #12A', area: 'Financial District' })
  assert.deepEqual({ line: a.line, number: a.number, street: a.street, borough: a.borough, zip: a.zip }, { line: '233 Broadway', number: '233', street: 'broadway', borough: '', zip: '' })
  // Area-only cards, and things that are not a street address.
  for (const card of [{ area: 'Astoria' }, { address: '', area: 'Astoria' }, { address: 'Astoria' }, { address: 'One Penn Plaza' }, { address: '5th Avenue' }, { address: '233' }, { address: '233 12' }, { address: 'Apt 4 at 233 Broadway' }, {}, null]) {
    assert.equal(cardStreetAddress(card), null, JSON.stringify(card))
  }
})

test('unit suffixes come off the street, whatever their shape', () => {
  for (const address of ['350 W 42nd St #12B', '350 W 42nd St Apt 12B', '350 W 42nd St, Apt 12B', '350 W 42nd St Unit 12B', '350 W 42nd St PH', '350 W 42nd St 12B', '350 W 42nd St Floor 3', '350 West 42nd Street #12B, New York, NY']) {
    const p = cardStreetAddress({ address })
    assert.equal(p?.line.replace('West', 'W').replace('Street', 'St'), '350 W 42nd St', address)
    assert.equal(p.street, 'w 42 st', address)
  }
  assert.equal(cardStreetAddress({ address: '225 Rector Place 10M' }).line, '225 Rector Place')
  // Queens numbers and letters stay part of the number.
  assert.equal(cardStreetAddress({ address: '30-15 34th Ave #2F', area: 'Astoria, Queens' }).number, '30-15')
  assert.equal(cardStreetAddress({ address: '12A Main St' }).number, '12A')
})

test('avenue and street abbreviations compare equal', () => {
  assert.equal(streetKey('West 42nd Street'), streetKey('W 42 St'))
  assert.equal(streetKey('5th Avenue'), streetKey('Fifth Ave'))
  assert.equal(streetKey('5 AVENUE'), '5 ave')
  assert.equal(streetKey('Avenue of the Americas'), streetKey('6th Ave'))
  assert.equal(streetKey('St. Marks Pl'), streetKey('Saint Marks Place'))
  assert.equal(streetKey('Ocean Pkwy'), streetKey('Ocean Parkway'))
  assert.equal(streetKey('Queens Blvd.'), streetKey('Queens Boulevard'))
  assert.notEqual(streetKey('W 42nd St'), streetKey('E 42nd St'))
  assert.notEqual(streetKey('42nd St'), streetKey('42nd Ave'))
  assert.notEqual(streetKey('Park Ave'), streetKey('Park Pl'))
})

test('the borough and ZIP a card states', () => {
  assert.equal(cardStreetAddress({ address: '53 Park Pl #4E', area: 'Park Slope, Brooklyn' }).borough, 'Brooklyn')
  assert.equal(cardStreetAddress({ address: '53 Park Pl, Brooklyn, NY 11217' }).borough, 'Brooklyn')
  assert.equal(cardStreetAddress({ address: '53 Park Pl, Brooklyn, NY 11217' }).zip, '11217')
  assert.equal(cardStreetAddress({ address: '2000 Grand Concourse', area: 'The Bronx' }).borough, 'Bronx')
  assert.equal(boroughIn('Brooklyn or Queens'), '', 'two boroughs are no borough')
  assert.equal(boroughIn('Brooklyn, Queens'), '')
  for (const whole of [['Brooklyn', 'Brooklyn'], ['Park Slope, Brooklyn', 'Brooklyn'], ['The Bronx', 'Bronx'], ['Riverdale, the Bronx', 'Bronx'], ['Staten Island', 'Staten Island'], ['Astoria, Queens, NY', 'Queens']]) assert.equal(boroughIn(whole[0]), whole[1], whole[0])
  // A borough's name inside another place's name is not the borough.
  for (const name of ['Manhattan Beach', 'Bronx Park', 'Manhattan Terrace', 'Brooklyn Manor', 'Manhattan Valley', 'Brooklyn Heights', 'Queens Village', 'Bronxdale', 'Queensbridge', 'Downtown Brooklyn']) {
    assert.equal(boroughIn(name), '', name)
    assert.equal(cardStreetAddress({ address: '100 West End Ave', area: name }).borough, '', name)
  }
  assert.equal(boroughIn('New York, NY'), '', '"New York" is not a borough')
  // The address says one borough and the area another: not read at all.
  assert.equal(cardStreetAddress({ address: '53 Park Pl, Brooklyn, NY', area: 'Tribeca, Manhattan' }), null)
})

// ---------------------------------------------------------------- is the match the building?
const MATCH = { lat: 40.7127, lng: -74.0083, bbl: '1001230001', label: '233 Broadway, New York, NY, USA', borough: 'Manhattan', zip: '10279' }
const FIDI = { name: 'Financial District', borough: 'Manhattan' }
const parts = (address, area) => cardStreetAddress({ address, area })

test('an exact match is taken: same number, same street, and the card says where', () => {
  assert.deepEqual(confidentMatch(parts('233 Broadway #12A', 'Manhattan'), MATCH), { ok: true })
  assert.deepEqual(confidentMatch(parts('233 Broadway #12A, New York, NY 10279', ''), MATCH), { ok: true })
  assert.deepEqual(confidentMatch(parts('233 Broadway #12A', 'Financial District'), MATCH, FIDI), { ok: true })
  // The lookup's own spelling of the street.
  assert.deepEqual(confidentMatch(parts('350 W 42nd St #12B', 'Manhattan'), { ...MATCH, label: '350 West 42 Street, New York, NY, USA' }), { ok: true })
  assert.deepEqual(confidentMatch(parts('725 Fifth Avenue', 'Midtown, Manhattan'), { ...MATCH, label: '725 5 AVENUE, New York, NY, USA' }), { ok: true })
  assert.deepEqual(confidentMatch(parts('30-15 34th Ave #2F', 'Astoria, Queens'), { ...MATCH, label: '30-15 34 Avenue, Queens, NY, USA', borough: 'Queens' }), { ok: true })
})

test('a wrong house number is never the building', () => {
  // The lookup answers a number that does not exist with the nearest one.
  assert.equal(confidentMatch(parts('9999 Broadway', 'Manhattan'), MATCH).reason, 'number')
  assert.equal(confidentMatch(parts('235 Broadway', 'Manhattan'), MATCH).reason, 'number')
  assert.equal(confidentMatch(parts('12A Main St', 'Queens'), { ...MATCH, label: '12 Main Street, Queens, NY, USA', borough: 'Queens' }).reason, 'number')
  assert.equal(confidentMatch(parts('123 Court St', 'Brooklyn'), { ...MATCH, label: '123-125 Court Street, Brooklyn, NY, USA', borough: 'Brooklyn' }).reason, 'number', 'a span is not the number')
  // A match with no number (a street's middle) or no point.
  assert.equal(confidentMatch(parts('233 Broadway', 'Manhattan'), { ...MATCH, label: 'Broadway, New York, NY, USA' }).reason, 'no_number')
  assert.equal(confidentMatch(parts('233 Broadway', 'Manhattan'), { ...MATCH, lat: null }).reason, 'no_point')
  assert.equal(confidentMatch(parts('233 Broadway', 'Manhattan'), null).reason, 'no_point')
})

test('a different street is never the building', () => {
  assert.equal(confidentMatch(parts('233 Broadway', 'Manhattan'), { ...MATCH, label: '233 West Broadway, New York, NY, USA' }).reason, 'street')
  assert.equal(confidentMatch(parts('350 W 42nd St', 'Manhattan'), { ...MATCH, label: '350 East 42 Street, New York, NY, USA' }).reason, 'street')
  assert.equal(confidentMatch(parts('53 Park Pl', 'Brooklyn'), { ...MATCH, label: '53 Park Avenue, Brooklyn, NY, USA', borough: 'Brooklyn' }).reason, 'street')
})

test('a borough that contradicts the card is refused; so is a ZIP that differs', () => {
  assert.equal(confidentMatch(parts('233 Broadway', 'Williamsburg, Brooklyn'), MATCH).reason, 'borough')
  assert.equal(confidentMatch(parts('233 Broadway, Brooklyn, NY', ''), MATCH).reason, 'borough')
  assert.equal(confidentMatch(parts('233 Broadway, New York, NY 10007', ''), MATCH).reason, 'zip')
})

test('an address with nothing that says where in the city it is: no match', () => {
  // "233 Broadway" exists in more than one borough; the lookup would pick one.
  assert.equal(confidentMatch(parts('233 Broadway', ''), MATCH, FIDI).reason, 'place')
  // The card's area must name the neighborhood the point falls in.
  assert.equal(confidentMatch(parts('233 Broadway', 'Astoria'), MATCH, FIDI).reason, 'place')
  assert.equal(confidentMatch(parts('233 Broadway', 'Financial District'), MATCH, null).reason, 'place')
  // "100 West End Ave" with the area "Manhattan Beach" (Brooklyn) is not the Upper West Side.
  const UWS = { ...MATCH, label: '100 West End Avenue, New York, NY, USA' }
  assert.equal(confidentMatch(parts('100 West End Ave', 'Manhattan Beach'), UWS, { name: 'Upper West Side', borough: 'Manhattan' }).reason, 'place')
  assert.deepEqual(confidentMatch(parts('100 West End Ave', 'Manhattan Beach'), { ...UWS, borough: 'Brooklyn' }, { name: 'Manhattan Beach', borough: 'Brooklyn' }), { ok: true })
})

test('an area names a place by its own name, never by a shared word', () => {
  const yes = [['Financial District', 'Financial District'], ['financial district', 'Financial District'], ['Williamsburg', 'East Williamsburg'], ['East Harlem', 'Harlem'], ['Upper West Side', 'Upper West Side'], ['Chelsea, New York', 'Chelsea'], ["Hell's Kitchen", 'Hells Kitchen']]
  for (const [area, name] of yes) assert.equal(areaNamesPlace(area, { name }), true, `${area} / ${name}`)
  const no = [
    ['Village', 'Queens Village'], ['Village', 'East Village'], ['Village', 'Village'], ['Heights', 'Brooklyn Heights'], ['Park', 'Park Slope'], ['Hill', 'Cobble Hill'], ['East', 'East Village'],
    ['East Village', 'West Village'], ['East Village', 'Village'], ['Upper East Side', 'Upper West Side'], ['Upper East Side', 'East Side'], ['Slope', 'Park Slope'],
    ['Chelsea', 'Clinton'], ['Prospect Heights', 'Crown Heights'], ['Williamsburg', 'South Williamsburg Houses'], ['NY', 'NY'], ['', 'Chelsea'], ['Chelsea', ''],
  ]
  for (const [area, name] of no) assert.equal(areaNamesPlace(area, { name }), false, `${area} / ${name}`)
  assert.equal(areaNamesPlace('Chelsea', null), false)
  // An area-only card has no address to match at all.
  assert.equal(confidentMatch(cardStreetAddress({ area: 'Financial District' }), MATCH, FIDI).reason, 'no_address')
})

// ---------------------------------------------------------------- the lookups, on stand-ins
function deps(over = {}) {
  const calls = { geocode: 0, hood: 0, subway: 0, building: 0 }
  return {
    calls,
    geocodeAddress: async (f) => { calls.geocode++; calls.asked = f; return MATCH },
    neighborhoodForPoint: async () => { calls.hood++; return FIDI },
    nearbyStations: async () => { calls.subway++; return [{ routes: ['R', 'W'] }] },
    pickRoutes: (stations) => stations.flatMap(s => s.routes),
    buildingFacts: async (bbl) => { calls.building++; return { bbl, year_built: 1913, floors: 57, units_res: 34, class_label: 'Office building' } },
    ...over,
  }
}
const CARD = { address: '233 Broadway #12A', area: 'Financial District', source: 'Zumper', url: 'https://example.com/x' }

test('extras for a matched address: point, neighborhood, subway lines, city records; asked once a session', async () => {
  forgetWebCardExtras()
  const d = deps()
  const x = await webCardExtras(CARD, d)
  assert.deepEqual(x, { lat: MATCH.lat, lng: MATCH.lng, neighborhood: 'Financial District', routes: ['R', 'W'], building: { bbl: '1001230001', line: 'Built 1913 · 57 floors · 34 homes · Office building' } })
  // The street without the unit is what is looked up.
  assert.deepEqual(d.calls.asked, { address: '233 Broadway', city: '', zip_code: '' })
  // The same address again (another card, another site, a re-opened chat in this tab): no second lookup.
  await webCardExtras({ ...CARD, source: 'Other', url: 'https://example.org/y' }, d)
  await webCardExtras({ ...CARD, address: '233 broadway  Apt 9C' }, d)
  assert.deepEqual([d.calls.geocode, d.calls.hood, d.calls.subway, d.calls.building], [1, 1, 1, 1])
})

test('no confident match means nothing is added, and nothing more is asked', async () => {
  forgetWebCardExtras()
  const wrong = deps({ geocodeAddress: async () => ({ ...MATCH, label: '127 Broadway, New York, NY, USA' }) })
  assert.equal(await webCardExtras(CARD, wrong), null)
  assert.deepEqual([wrong.calls.subway, wrong.calls.building], [0, 0])
  forgetWebCardExtras()
  // The lookup says "no such building": no match.
  const none = deps({ geocodeAddress: async () => { const e = new Error('no'); e.kind = 'wrong_number'; throw e } })
  assert.equal(await webCardExtras(CARD, none), null)
  // An area-only card asks nothing at all.
  const d = deps()
  assert.equal(await webCardExtras({ area: 'Financial District' }, d), null)
  assert.equal(d.calls.geocode, 0)
})

test('no BBL or no city record: the card goes without building facts; a failed subway read leaves no lines', async () => {
  forgetWebCardExtras()
  const d = deps({ geocodeAddress: async () => ({ ...MATCH, bbl: null }), nearbyStations: async () => { throw new Error('down') } })
  const x = await webCardExtras(CARD, d)
  assert.equal(x.building, null); assert.deepEqual(x.routes, []); assert.equal(d.calls.building, 0)
  forgetWebCardExtras()
  assert.equal((await webCardExtras(CARD, deps({ buildingFacts: async () => null }))).building, null)
  assert.equal(buildingFactsLine({ year_built: 0, floors: 1, units_res: 1, class_label: null }), '1 floor · 1 home')
  assert.equal(buildingFactsLine(null), '')
})

test('a neighborhood read that failed is not a "no match" when the neighborhood is what decides', async () => {
  forgetWebCardExtras()
  let n = 0
  const d = deps({ neighborhoodForPoint: async () => { if (++n === 1) throw new Error('database asleep'); return FIDI } })
  // No borough and no ZIP on the card: it throws, is not remembered, and the next ask works.
  await assert.rejects(webCardExtras(CARD, d))
  assert.equal((await webCardExtras(CARD, d)).neighborhood, 'Financial District')
  assert.equal(d.calls.geocode, 2)
  // With a borough on the card the match stands without it: no neighborhood name, the rest as usual.
  forgetWebCardExtras()
  const b = deps({ neighborhoodForPoint: async () => { throw new Error('database asleep') } })
  const x = await webCardExtras({ ...CARD, area: 'Manhattan' }, b)
  assert.equal(x.neighborhood, ''); assert.deepEqual(x.routes, ['R', 'W'])
})

test('the map picture: one address at Mapbox with a pin, or nothing', () => {
  assert.equal(staticMapUrl({ lat: 40.712741, lng: -74.008312, token: 'pk.abc', color: '#C4714A' }), 'https://api.mapbox.com/styles/v1/mapbox/light-v11/static/pin-s+C4714A(-74.00831,40.71274)/-74.00831,40.71274,15,0/480x270@2x?access_token=pk.abc')
  assert.match(staticMapUrl({ lat: 40.7, lng: -74, token: 'pk.abc' }), /\/static\/pin-s\(-74\.00000,40\.70000\)\//)
  // No token, a secret token, or no point: no picture (the card keeps its placeholder).
  for (const bad of [{ lat: 40.7, lng: -74, token: '' }, { lat: 40.7, lng: -74 }, { lat: 40.7, lng: -74, token: 'sk.secret' }, { lat: null, lng: -74, token: 'pk.abc' }, { lat: 'x', lng: -74, token: 'pk.abc' }, {}]) assert.equal(staticMapUrl(bad), '', JSON.stringify(bad))
  assert.equal(staticMapUrl(), '')
})

test('a lookup that did not answer is not remembered, so the card can ask again', async () => {
  forgetWebCardExtras()
  let n = 0
  const d = deps({ geocodeAddress: async () => { if (++n === 1) { const e = new Error('offline'); e.kind = 'network'; throw e } return MATCH } })
  await assert.rejects(webCardExtras(CARD, d))
  assert.equal((await webCardExtras(CARD, d)).neighborhood, 'Financial District')
})

// ---------------------------------------------------------------- it only reads
test('the enrichment code imports nothing that writes, stores nothing and calls no Cuna route', () => {
  const importsOf = (src) => [...src.matchAll(/^import\s+(?:[^'"]+\s+from\s+)?['"]([^'"]+)['"]/gm)].map(m => m[1])
  const ADDRESS = read('src/lib/webCardAddress.js'), ENRICH = read('src/lib/webCardEnrich.js'), UI = read('src/components/chat/WebCardExtras.jsx')
  assert.deepEqual(importsOf(ADDRESS), ['./houseNumber.js'])
  assert.deepEqual(importsOf(ENRICH), ['./webCardAddress.js'])
  assert.deepEqual(importsOf(UI).sort(), [
    '../../lib/building', '../../lib/geocode', '../../lib/listingChips.js', '../../lib/mapbox', '../../lib/subway',
    '../../lib/webCardAddress.js', '../../lib/webCardEnrich.js', '../../lib/webCards',
    '../listing/ListingChips', 'lucide-react', 'react', 'react-router-dom',
  ].sort())
  for (const [name, src] of [['webCardAddress.js', ADDRESS], ['webCardEnrich.js', ENRICH], ['WebCardExtras.jsx', UI]]) {
    const code = src.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    for (const banned of [/supabase/i, /\.from\(['"]|\.insert\(|\.upsert\(|\.rpc\(|\.storage\b/, /localStorage|sessionStorage|indexedDB|document\.cookie/, /\bfetch\(/, /\/api\//, /chatStore|swipes|savedSearches/, /XMLHttpRequest|sendBeacon/]) {
      assert.doesNotMatch(code, banned, `${name}: ${banned}`)
    }
    assert.doesNotMatch(src, /\u2014/, name + ': no em dashes')
    assert.doesNotMatch(code, /verified/i, name)
  }
  // The loaders it is handed only read: the address lookup, two database
  // reads (functions) and the city's open data.
  assert.match(read('src/lib/geocode.js'), /supabase\.rpc\('neighborhood_for_point'/)
  assert.match(read('src/lib/subway.js'), /supabase\.rpc\('nearby_subway_stations'/)
  assert.doesNotMatch(read('src/lib/geocode.js'), /\.insert\(|\.upsert\(|\.update\(|\.delete\(/)
  // Runs once per card, near the screen; the map is a still picture.
  assert.match(UI, /new IntersectionObserver\(/)
  assert.match(UI, /<img className="ck-web-mapimg"/)
  // Still 12 route files: nothing was added under api/ for this.
  // (tests/outside-*.test.mjs counts them.)
})

test('a saved chat never keeps the broker line or the bath count of a web card', async () => {
  const { cardsForSaving } = await import('../src/lib/webCards.js')
  const cards = [{ type: 'web', items: [{ url: 'https://example.com/a', beds: '2 bed', baths: '2 bath', broker: 'Listed by Example Realty', address: '1 Main St' }] }, { type: 'listings', items: [{ id: 'x', baths: 2 }] }]
  const out = cardsForSaving(cards)
  assert.equal(out[0].items[0].broker, undefined)
  assert.equal(out[0].items[0].baths, undefined)
  assert.equal(out[0].items[0].address, '1 Main St')
  assert.equal(out[1].items[0].baths, 2, "Cuna's own cards are untouched")
  assert.equal(cards[0].items[0].broker, 'Listed by Example Realty', 'the live card is not changed')
  const store = readFileSync(new URL('../src/lib/chatStore.js', import.meta.url), 'utf8')
  assert.equal((store.match(/cards: cardsForSaving\(m\.cards\)/g) || []).length, 2)
})

test('the link\'s own path can name the place; a year-old page is not shown', async () => {
  const { cardStreetAddress, confidentMatch, urlPlaceWords } = await import('../src/lib/webCardAddress.js')
  assert.equal(urlPlaceWords('https://www.example.com/nyc/park-slope/209-seventh-avenue/apartment-2A/abc123'), 'nyc, park slope')
  assert.equal(urlPlaceWords('not a link'), '')
  const parts = cardStreetAddress({ address: '209 Seventh Avenue, #2A', url: 'https://www.example.com/nyc/park-slope/209-seventh-avenue/apartment-2A/abc123' })
  const match = { label: '209 SEVENTH AVENUE, Brooklyn, NY, USA', borough: 'Brooklyn', zip: '11215', lat: 40.67, lng: -73.97 }
  assert.equal(confidentMatch(parts, match, { name: 'Park Slope' }).ok, true)
  assert.equal(confidentMatch(parts, { ...match, label: '209 SEVENTH AVENUE, New York, NY, USA', borough: 'Manhattan' }, { name: 'Chelsea' }).ok, false, 'the same address in another neighborhood is refused')
  const noHint = cardStreetAddress({ address: '209 Seventh Avenue, #2A', url: 'https://www.example.com/listing/12345' })
  assert.equal(confidentMatch(noHint, match, { name: 'Park Slope' }).ok, false)
  const src = readFileSync(new URL('../api/_chat-check.js', import.meta.url), 'utf8')
  assert.match(src, /PAGE_TOO_OLD_DAYS = 365/)
  assert.match(src, /ageOf\(pageDay\) > PAGE_TOO_OLD_DAYS\) \{ drop\('stale'\)/)
})
