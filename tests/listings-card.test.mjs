// The listing card's pure parts: the chips and their order, the facts and
// location lines, the photo list, the subway lines, the active-filter chips
// with their removal patches, the sort list, and rent vs sale prices.
// No browser, no network.  Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CHIP_ORDER, MAX_CHIPS, NEW_DAYS, isNew, daysOnCuna, priceDrop, listingChips, factsLine, locationLine, cardPhotos, pickRoutes,
} from '../src/lib/listingChips.js'
import {
  SORTS, DEFAULT_SORT, EMPTY_FILTERS, normalizeFilters, countActiveFilters, describeFilters, filtersForServer,
  activeFilterChips, clearFiltersPatch, sortOptions, sortLabel,
} from '../src/lib/searchFilters.js'
import { priceText } from '../src/lib/listingTypes.js'

const NOW = Date.parse('2026-12-13T17:00:00Z')
const DAY = 86400000
const ago = (days) => new Date(NOW - days * DAY).toISOString()
const ahead = (days) => new Date(NOW + days * DAY).toISOString()
const keys = (chips) => chips.map(c => c.key)
const rental = (over = {}) => ({ id: 'a', listing_type: 'rent', price: 3200, bedrooms: 2, bathrooms: 1, sqft: 850, listed_at: ago(20), ...over })

// ---------- price ----------

test('priceText: a rental says /mo, a sale never does', () => {
  assert.equal(priceText({ listing_type: 'rent', price: 3200 }), '$3,200/mo')
  assert.equal(priceText({ price: 3200 }), '$3,200/mo')
  assert.equal(priceText({ listing_type: 'sale', price: 850000 }), '$850,000')
  assert.equal(priceText({ listing_type: 'sale', price: 850000 }).includes('/mo'), false)
  assert.equal(priceText(null), '')
})

// ---------- new, days, price drop ----------

test('isNew and daysOnCuna count from listed_at, and fall back to created_at', () => {
  assert.equal(daysOnCuna({ listed_at: ago(0.5) }, NOW), 0)
  assert.equal(daysOnCuna({ listed_at: ago(3.2) }, NOW), 3)
  assert.equal(daysOnCuna({ created_at: ago(12) }, NOW), 12)
  // Listed again last week: the clock restarts, whatever created_at says.
  assert.equal(daysOnCuna({ listed_at: ago(2), created_at: ago(200) }, NOW), 2)
  assert.equal(daysOnCuna({}, NOW), null)
  assert.equal(daysOnCuna({ listed_at: 'not a date' }, NOW), null)
  assert.equal(daysOnCuna({ listed_at: ahead(1) }, NOW), 0)
  assert.equal(isNew({ listed_at: ago(NEW_DAYS - 0.1) }, NOW), true)
  assert.equal(isNew({ listed_at: ago(NEW_DAYS) }, NOW), false)
  assert.equal(isNew({}, NOW), false)
})

test('priceDrop: only a recent cut counts', () => {
  assert.deepEqual(priceDrop({ amount: -200, percent: -5.9, date: ago(3) }, NOW), { amount: 200, percent: 5.9, date: ago(3) })
  assert.equal(priceDrop({ amount: 200, percent: 5, date: ago(3) }, NOW), null, 'a rise is not a drop')
  assert.equal(priceDrop({ amount: -200, date: ago(31) }, NOW), null, 'older than a month')
  assert.equal(priceDrop({ amount: -200 }, NOW), null, 'no date, no chip')
  assert.equal(priceDrop({ amount: 0, date: ago(1) }, NOW), null)
  assert.equal(priceDrop(null, NOW), null)
  assert.equal(priceDrop({ amount: -200, percent: null, date: ago(1) }, NOW).percent, null)
})

// ---------- chips ----------

test('chips come in the fixed order: New, Open house, Price drop, No broker fee, Verified, pets', () => {
  const chips = listingChips(
    rental({ listed_at: ago(1), pets_policy: 'allowed' }),
    { nextOpenHouse: { starts_at: ahead(2), ends_at: ahead(2.05) }, priceChange: { amount: -150, date: ago(2) }, verified: true },
    { max: 10, now: NOW },
  )
  assert.deepEqual(keys(chips), ['new', 'open_house', 'price_drop', 'no_fee', 'verified', 'pets'])
  assert.deepEqual(keys(chips), CHIP_ORDER.filter(k => k !== 'days'))
  assert.equal(chips[0].label, 'New')
  assert.match(chips[1].label, /^Open house (Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/)
  assert.equal(chips[2].label, 'Price drop $150')
  assert.equal(chips[3].label, 'No broker fee')
  assert.equal(chips[4].label, 'Verified')
  assert.equal(chips[5].label, 'Pets allowed')
  for (const c of chips) assert.ok(['neutral', 'brand', 'success', 'warning', 'danger'].includes(c.tone), c.key)
})

test('chips are cut to the max, most useful first', () => {
  const listing = rental({ listed_at: ago(1), pets_policy: 'cats_only' })
  const extras = { nextOpenHouse: { starts_at: ahead(1), ends_at: ahead(1.1) }, priceChange: { amount: -100, date: ago(1) }, verified: true }
  // Verified is never the one that is cut: it takes a place on a small card.
  assert.deepEqual(keys(listingChips(listing, extras, { max: MAX_CHIPS.compact, now: NOW })), ['new', 'open_house', 'verified'])
  assert.deepEqual(keys(listingChips(listing, { ...extras, verified: false }, { max: MAX_CHIPS.compact, now: NOW })), ['new', 'open_house', 'price_drop'])
  assert.deepEqual(keys(listingChips(listing, extras, { max: 1, now: NOW })), ['verified'])
  assert.equal(listingChips(listing, extras, { now: NOW }).length, MAX_CHIPS.full)
  assert.deepEqual(listingChips(listing, extras, { max: 0, now: NOW }), [])
})

test('an older listing shows its days on Cuna instead of New', () => {
  const chips = listingChips(rental({ listed_at: ago(20) }), {}, { max: 10, now: NOW })
  assert.deepEqual(keys(chips), ['no_fee', 'days'])
  assert.equal(chips[1].label, '20 days on Cuna')
  // No date on the row (a narrow select): neither New nor a day count.
  assert.deepEqual(keys(listingChips({ id: 'x', listing_type: 'rent' }, {}, { max: 10, now: NOW })), ['no_fee'])
})

test('Verified only when the database said so', () => {
  const l = rental()
  assert.equal(keys(listingChips(l, { verified: true }, { max: 10, now: NOW })).includes('verified'), true)
  for (const v of [false, undefined, null, 'true', 1]) {
    assert.equal(keys(listingChips(l, { verified: v }, { max: 10, now: NOW })).includes('verified'), false, String(v))
  }
  assert.equal(keys(listingChips({ ...l, verified: true }, {}, { max: 10, now: NOW })).includes('verified'), false, 'never read from the row')
})

test('a sale has no "No broker fee" chip, and an open house that is over is not shown', () => {
  const sale = { id: 's', listing_type: 'sale', price: 850000, listed_at: ago(10) }
  assert.equal(keys(listingChips(sale, {}, { max: 10, now: NOW })).includes('no_fee'), false)
  const past = { nextOpenHouse: { starts_at: ago(1), ends_at: ago(0.9) } }
  assert.equal(keys(listingChips(rental(), past, { max: 10, now: NOW })).includes('open_house'), false)
  // The feed already puts next_open_house on the row; that works too.
  const onRow = rental({ next_open_house: { starts_at: ahead(1), ends_at: ahead(1.1) } })
  assert.equal(keys(listingChips(onRow, {}, { max: 10, now: NOW })).includes('open_house'), true)
  assert.deepEqual(listingChips(null), [])
})

test('chip words are facts about the home: no dashes, nothing about people', () => {
  const all = listingChips(
    rental({ listed_at: ago(1), pets_policy: 'none' }),
    { nextOpenHouse: { starts_at: ahead(2), ends_at: ahead(2.1) }, priceChange: { amount: -150, date: ago(2) }, verified: true },
    { max: 10, now: NOW },
  ).concat(listingChips(rental({ pets_policy: 'cats_only' }), {}, { max: 10, now: NOW }))
  for (const c of all) {
    assert.equal(/[—–]/.test(c.label), false, c.label)
    assert.equal(/famil|professional|student|couple|single|adult|senior|quiet tenant|ideal for|perfect for/i.test(c.label), false, c.label)
  }
})

// ---------- lines ----------

test('factsLine: beds, baths, square feet on one line; a studio says Studio', () => {
  assert.equal(factsLine({ bedrooms: 2, bathrooms: 1, sqft: 850 }), '2 bed · 1 bath · 850 sqft')
  assert.equal(factsLine({ bedrooms: 0, bathrooms: 1, sqft: 480 }), 'Studio · 1 bath · 480 sqft')
  assert.equal(factsLine({ bedrooms: 3, bathrooms: 1.5 }), '3 bed · 1.5 bath')
  assert.equal(factsLine({ bedrooms: 1, bathrooms: 1, sqft: 1250 }), '1 bed · 1 bath · 1,250 sqft')
  assert.equal(factsLine({ listing_type: 'sale', property_type: 'condo', bedrooms: 3, bathrooms: 2 }), 'Condo · 3 bed · 2 bath')
  assert.equal(factsLine({ listing_type: 'rent', property_type: 'condo', bedrooms: 1, bathrooms: 1 }), '1 bed · 1 bath')
  assert.equal(factsLine({}), '')
  assert.equal(factsLine(null), '')
})

test('locationLine: neighborhood first, then the city', () => {
  assert.equal(locationLine({ neighborhood: 'Astoria', city: 'Queens', state: 'NY' }), 'Astoria, Queens')
  assert.equal(locationLine({ neighborhood: 'Astoria' }), 'Astoria')
  assert.equal(locationLine({ city: 'New York', state: 'NY' }), 'New York, NY')
  assert.equal(locationLine({ neighborhood: 'Brooklyn', city: 'Brooklyn' }), 'Brooklyn')
  assert.equal(locationLine({}), '')
})

test('cardPhotos: the photos array, or the single photo of an older chat card; web links only', () => {
  assert.deepEqual(cardPhotos({ photos: ['https://a/1.jpg', 'https://a/2.jpg'] }), ['https://a/1.jpg', 'https://a/2.jpg'])
  assert.deepEqual(cardPhotos({ photo: 'https://a/1.jpg' }), ['https://a/1.jpg'])
  assert.deepEqual(cardPhotos({ photos: [], photo: 'https://a/1.jpg' }), ['https://a/1.jpg'])
  assert.deepEqual(cardPhotos({ photos: ['javascript:alert(1)', 'data:text/html,x', '//a/2.jpg', '', null, 'https://a/1.jpg', 'https://a/1.jpg'] }), ['https://a/1.jpg'])
  // A plain http link (bulk upload accepts them) is asked for over https, not dropped.
  assert.deepEqual(cardPhotos({ photos: ['http://photos.example/x.jpg', 'HTTP://photos.example/y.jpg'] }), ['https://photos.example/x.jpg', 'https://photos.example/y.jpg'])
  assert.deepEqual(cardPhotos({ photos: ['http://localhost:5173/x.jpg'] }), ['http://localhost:5173/x.jpg'])
  assert.deepEqual(cardPhotos({}), [])
  assert.deepEqual(cardPhotos(null), [])
  assert.equal(cardPhotos({ photos: Array.from({ length: 50 }, (_, i) => `https://a/${i}.jpg`) }).length, 30)
})

test('pickRoutes: nearest station first, no repeats, capped', () => {
  const stations = [
    { routes: ['N', 'W'], distance_m: 400 },
    { routes: ['R', 'N', 'M'], distance_m: 150 },
  ]
  assert.deepEqual(pickRoutes(stations), ['R', 'N', 'M', 'W'])
  assert.deepEqual(pickRoutes(stations, 2), ['R', 'N'])
  assert.deepEqual(pickRoutes([]), [])
  assert.deepEqual(pickRoutes(null), [])
  assert.deepEqual(pickRoutes([{ routes: null }, { distance_m: 5 }]), [])
})

// ---------- active filter chips ----------

const HOODS = [{ id: 11, name: 'Astoria' }, { id: 12, name: 'Sunnyside' }]

test('no filters on: no chips (Rent / Buy is not a chip)', () => {
  assert.deepEqual(activeFilterChips(EMPTY_FILTERS), [])
  assert.deepEqual(activeFilterChips({ ...EMPTY_FILTERS, listing_type: 'sale' }), [])
  assert.deepEqual(activeFilterChips(null, null, null), [])
})

test('one chip per filter, with plain labels', () => {
  const filters = normalizeFilters({ price_min: 2000, price_max: 3500, beds_min: '1', baths_min: '1.5', sqft_min: 700, pets: ['allowed', 'cats_only'], amenities: ['Elevator', 'Gym'] })
  const chips = activeFilterChips(filters, HOODS, { type: 'Polygon', coordinates: [] })
  assert.deepEqual(keys(chips), ['price', 'beds', 'baths', 'sqft', 'pets:allowed', 'pets:cats_only', 'amenity:Elevator', 'amenity:Gym', 'hood:11', 'hood:12', 'area'])
  assert.deepEqual(chips.map(c => c.label), ['$2,000 to $3,500', '1+ beds', '1.5+ baths', '700+ sqft', 'Pets allowed', 'Cats only', 'Elevator', 'Gym', 'Astoria', 'Sunnyside', 'Drawn area'])
  assert.equal(new Set(keys(chips)).size, chips.length, 'keys are unique')
  for (const c of chips) assert.equal(/[—–]/.test(c.label), false, c.label)
})

test('price labels: only a floor, only a ceiling, net effective, studio', () => {
  assert.equal(activeFilterChips({ price_min: 2000 })[0].label, '$2,000 or more')
  assert.equal(activeFilterChips({ price_max: 3500 })[0].label, 'Up to $3,500')
  assert.equal(activeFilterChips({ price_max: 3500, price_basis: 'net' })[0].label, 'Up to $3,500 net')
  assert.equal(activeFilterChips({ price_max: 900000, price_basis: 'net', listing_type: 'sale' })[0].label, 'Up to $900,000')
  assert.equal(activeFilterChips({ beds_min: '0' })[0].label, 'Studio or larger')
})

test('a chip\'s patch switches off that one filter and nothing else', () => {
  const filters = normalizeFilters({ listing_type: 'sale', price_min: 500000, price_max: 900000, beds_min: '2', pets: ['allowed', 'cats_only'], amenities: ['Elevator', 'Gym'] })
  const area = { type: 'Polygon', coordinates: [] }
  const chips = activeFilterChips(filters, HOODS, area)
  const by = (key) => chips.find(c => c.key === key).patch

  // The feed's applyCriteria() replaces `filters` whole, so the patch carries every field.
  assert.deepEqual(by('price'), { filters: { ...filters, price_min: '', price_max: '', price_basis: 'gross' } })
  assert.deepEqual(by('beds'), { filters: { ...filters, beds_min: '' } })
  assert.deepEqual(by('pets:allowed'), { filters: { ...filters, pets: ['cats_only'] } })
  assert.deepEqual(by('amenity:Gym'), { filters: { ...filters, amenities: ['Elevator'] } })
  assert.deepEqual(by('hood:11'), { neighborhoodIds: [12] })
  assert.deepEqual(by('hood:12'), { neighborhoodIds: [11] })
  assert.deepEqual(by('area'), { area: null })
  for (const c of chips) if (c.patch.filters) assert.equal(c.patch.filters.listing_type, 'sale', `${c.key} keeps Rent / Buy`)

  // Applying a patch the way the feed does leaves one filter fewer.
  const before = countActiveFilters(filters, [11, 12], area)
  const afterBeds = countActiveFilters(by('beds').filters, [11, 12], area)
  assert.equal(afterBeds, before - 1)
  assert.equal(countActiveFilters(filters, by('hood:11').neighborhoodIds, area), before, 'one of two neighborhoods left: still on')
  assert.equal(countActiveFilters(filters, [], by('area').area), before - 2)
  // The original filters object is not changed.
  assert.equal(filters.beds_min, '2')
  assert.deepEqual(filters.pets, ['allowed', 'cats_only'])
})

test('removing every chip, one after another, ends with no filters', () => {
  let state = {
    filters: normalizeFilters({ price_max: 3000, beds_min: '1', baths_min: '1', sqft_min: 500, pets: ['allowed'], amenities: ['Gym', 'Laundry'] }),
    neighborhoodIds: [11, 12], area: { type: 'Polygon', coordinates: [] },
  }
  const names = () => HOODS.filter(h => state.neighborhoodIds.includes(h.id))
  for (let guard = 0; guard < 30; guard++) {
    const chips = activeFilterChips(state.filters, names(), state.area)
    if (chips.length === 0) break
    state = { ...state, ...chips[0].patch }
  }
  assert.deepEqual(activeFilterChips(state.filters, names(), state.area), [])
  assert.equal(countActiveFilters(state.filters, state.neighborhoodIds, state.area), 0)
  assert.deepEqual(filtersForServer(state.filters), {})
})

test('clearFiltersPatch: everything off, Rent / Buy kept', () => {
  assert.deepEqual(clearFiltersPatch({ listing_type: 'sale', price_max: 900000, amenities: ['Gym'] }), {
    filters: { ...EMPTY_FILTERS, listing_type: 'sale' }, neighborhoodIds: [], area: null,
  })
  assert.equal(clearFiltersPatch({ price_max: 3000 }).filters.listing_type, 'rent')
})

// ---------- sort ----------

test('the sort list: stable ids, every one sortable by a real column', () => {
  assert.deepEqual(SORTS.map(s => s.id), ['newest', 'price_asc', 'price_desc', 'net_asc', 'sqft_desc', 'updated'])
  assert.equal(SORTS[0].id, DEFAULT_SORT)
  for (const s of SORTS) {
    assert.ok(s.label && s.col, s.id)
    assert.equal(typeof s.asc, 'boolean', s.id)
    assert.equal(/[—–]/.test(s.label), false, s.label)
  }
})

test('sortOptions: no net effective sort for homes for sale', () => {
  assert.equal(sortOptions('rent').length, SORTS.length)
  assert.equal(sortOptions().some(s => s.id === 'net_asc'), true)
  assert.equal(sortOptions('sale').some(s => s.id === 'net_asc'), false)
  assert.equal(sortOptions('sale').length, SORTS.length - 1)
  assert.equal(sortLabel('price_asc'), 'Price: low to high')
  assert.equal(sortLabel('nonsense'), 'Newest')
})

// ---------- the split of search.js did not change what it exports ----------

test('src/lib/search.js still exports everything pages import from it', () => {
  const search = readFileSync(new URL('../src/lib/search.js', import.meta.url), 'utf8')
  assert.match(search, /export \* from '\.\/searchFilters\.js'/)
  for (const name of ['searchListings', 'searchListingPoints', 'countListings', 'loadSearchState', 'saveSearchState']) {
    assert.match(search, new RegExp(`export async function ${name}\\b`), name)
  }
  assert.equal(describeFilters(EMPTY_FILTERS), 'All Cunas for rent')
  assert.equal(describeFilters({ listing_type: 'sale' }), 'All Cunas for sale')
})

// ---------- the card keeps its promises ----------

test('ListingCard and its parts write nothing and fetch nothing', () => {
  for (const file of ['ListingCard.jsx', 'PhotoCarousel.jsx', 'ListingChips.jsx']) {
    const src = readFileSync(new URL(`../src/components/listing/${file}`, import.meta.url), 'utf8')
    assert.equal(/from ['"][^'"]*(supabase|swipes|messaging|listingExtras|verified)['"]/.test(src), false, `${file}: imports no data module`)
    assert.equal(/\bfetch\(|\.rpc\(|\.upsert\(|\.insert\(/.test(src), false, `${file}: no calls`)
    assert.equal(/style=\{\{(?!\s*'--ls-route')/.test(src), false, `${file}: no inline style blocks`)
  }
  const card = readFileSync(new URL('../src/components/listing/ListingCard.jsx', import.meta.url), 'utf8')
  assert.match(card, /priceText\(listing\)/)
  assert.equal(/\/mo'|\/mo`|\/mo"/.test(card.replace("/mo net effective", '')), false, 'the card never writes /mo itself for the price')
  assert.match(card, /export default memo\(ListingCard\)/)
})

test('listings.css uses the tokens: no raw colours', () => {
  const css = readFileSync(new URL('../src/listings.css', import.meta.url), 'utf8')
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, 'no hex colours')
  assert.equal(/rgba?\(/.test(css), false, 'no rgb colours')
  assert.equal(/font-size:\s*\d/.test(css), false, 'font sizes come from the tokens')
})

test('the "New" chip is a word on its own: no sparkle, no icon', () => {
  const src = readFileSync(new URL('../src/components/listing/ListingChips.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /Sparkles/)
  const icons = src.slice(src.indexOf('const ICON = {'), src.indexOf('}', src.indexOf('const ICON = {')))
  assert.doesNotMatch(icons, /\bnew:/)
  // The notes are plain words; only Verified keeps its tick.
  assert.match(icons, /\bverified:/)
  for (const key of ['open_house', 'price_drop', 'no_fee', 'pets', 'days']) assert.doesNotMatch(icons, new RegExp(`\\b${key}:`), key)
  assert.doesNotMatch(src, /<Badge\b/)
})
