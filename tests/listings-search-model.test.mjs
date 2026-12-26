// The search model, all of it pure: the price steps and amounts, the
// bedroom range and its words, half baths, what a saved search may store,
// the search written in the address (fifteen names, there and back), the
// heading over the results, the line beside the map, and neighborhoods in
// boroughs and districts.  Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SEARCH_PARAMS, EMPTY_FILTERS, SORTS, AMENITY_OPTIONS, AMENITY_CODES, BEDS_OPTIONS, BEDS_BUTTONS, BATHS_OPTIONS,
  PRICE_STEPS, PRICE_CEILING, pricePresets, priceStep, priceLabel, switchListingType,
  pickBeds, bedsSelected, bedsLabel, bathsLabel, stepBeds, stepBaths, cleanBaths, moveInLabel,
  normalizeFilters, countActiveFilters, filtersForServer, filtersForAlerts, alertsNote,
  describeFilters, activeFilterChips, otherSitesAsk,
  hasSearchParams, searchFromParams, searchToParams, browsePath, sameSearchAddress,
  resultsHeading, placeLabel, mapPinNote,
} from '../src/lib/searchFilters.js'
import {
  BOROUGH_TABS, DISTRICT_NAMES, CUSTOM_DISTRICTS, boroughSlug, boroughFromSlug, districtOf, groupAreas,
  pickState, toggleIds, selectionChips,
} from '../src/lib/areaGroups.js'
import { findAreas } from '../src/lib/areaMatch.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

// ---------------------------------------------------------------- price

test('the price steps: Rent by 1,000 then 10,000; Buy by 100,000 then 1,000,000', () => {
  assert.deepEqual(PRICE_STEPS, {
    rent: { small: 1000, turn: 10000, big: 10000, listTop: 100000 },
    sale: { small: 100000, turn: 1000000, big: 1000000, listTop: 20000000 },
  })
  assert.equal(PRICE_CEILING, 2000000000)
})

test('priceStep: the whole table, both ways, both types', () => {
  const table = [
    // type, value, dir, answer
    ['rent', '', 1, '1000'], ['rent', '', -1, ''],
    ['rent', '1000', 1, '2000'], ['rent', '2000', 1, '3000'], ['rent', '2500', 1, '3000'],
    ['rent', '9000', 1, '10000'], ['rent', '9500', 1, '10000'],
    ['rent', '10000', 1, '20000'], ['rent', '15000', 1, '20000'], ['rent', '20000', 1, '30000'],
    ['rent', '100000', 1, '110000'], ['rent', '1000000', 1, '1010000'],
    ['rent', '30000', -1, '20000'], ['rent', '20000', -1, '10000'], ['rent', '15000', -1, '10000'],
    ['rent', '10000', -1, '9000'], ['rent', '3000', -1, '2000'], ['rent', '2500', -1, '2000'],
    ['rent', '1000', -1, ''], ['rent', '500', -1, ''], ['rent', '500', 1, '1000'],
    ['rent', '0', 1, '1000'], ['rent', '0', -1, ''], ['rent', 0, 1, '1000'], ['rent', 0, -1, ''],
    ['sale', '', 1, '100000'], ['sale', '', -1, ''],
    ['sale', '100000', 1, '200000'], ['sale', '250000', 1, '300000'],
    ['sale', '900000', 1, '1000000'], ['sale', '1000000', 1, '2000000'], ['sale', '1500000', 1, '2000000'],
    ['sale', '20000000', 1, '21000000'],
    ['sale', '2000000', -1, '1000000'], ['sale', '1500000', -1, '1000000'], ['sale', '1000000', -1, '900000'],
    ['sale', '250000', -1, '200000'], ['sale', '100000', -1, ''], ['sale', '50000', -1, ''],
    // A number, a string with commas, and nonsense.
    ['rent', 2000, 1, '3000'], ['rent', '2,000', 1, '3000'], ['rent', 'abc', 1, '1000'], ['rent', 'abc', -1, ''],
    ['rent', null, 1, '1000'], ['rent', undefined, -1, ''], ['rent', -5, 1, '1000'],
    // An unknown type steps as Rent.
    ['flat', '2000', 1, '3000'],
  ]
  for (const [type, value, dir, answer] of table) {
    assert.equal(priceStep(type, value, dir), answer, `${type} ${JSON.stringify(value)} ${dir > 0 ? 'up' : 'down'}`)
  }
})

test('priceStep: never above the ceiling, and there is no other top', () => {
  assert.equal(priceStep('rent', String(PRICE_CEILING), 1), '2000000000')
  assert.equal(priceStep('rent', '1999995000', 1), '2000000000')
  assert.equal(priceStep('sale', '1999500000', 1), '2000000000')
  assert.equal(priceStep('sale', '3000000000', 1), '2000000000')
  assert.equal(priceStep('rent', '3000000000', -1), '2000000000')
  assert.equal(priceStep('sale', String(PRICE_CEILING), -1), '1999000000')
  // Past the end of the list the arrow keeps going.
  assert.equal(priceStep('rent', '100000', 1), '110000')
  // Always a string of digits or ''.
  for (const v of ['', '1', '999', '12345', '99999999']) for (const d of [1, -1]) assert.match(priceStep('rent', v, d), /^\d*$/)
})

test('pricePresets: the amounts in the list', () => {
  assert.deepEqual(pricePresets('rent'), [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000])
  const sale = pricePresets('sale')
  assert.deepEqual(sale.slice(0, 11), [100000, 200000, 300000, 400000, 500000, 600000, 700000, 800000, 900000, 1000000, 2000000])
  assert.equal(sale[sale.length - 1], 20000000)
  assert.equal(sale.length, 29)
  assert.deepEqual(pricePresets(), pricePresets('rent'))
  // Every amount in the list is one the arrow lands on.
  for (const type of ['rent', 'sale']) {
    let v = ''
    for (const amount of pricePresets(type)) { v = priceStep(type, v, 1); assert.equal(v, String(amount)) }
  }
})

test('priceLabel: the words on the Price button and its chip', () => {
  assert.equal(priceLabel(EMPTY_FILTERS), '')
  assert.equal(priceLabel(null), '')
  assert.equal(priceLabel({ price_max: '4500' }), 'Up to $4,500')
  assert.equal(priceLabel({ price_min: '2000' }), '$2,000 or more')
  assert.equal(priceLabel({ price_min: '2000', price_max: '4500' }), '$2,000 to $4,500')
  assert.equal(priceLabel({ price_max: '4500', price_basis: 'net' }), 'Up to $4,500 net')
  assert.equal(priceLabel({ price_min: 2000, price_max: 4500, price_basis: 'net' }), '$2,000 to $4,500 net')
  assert.equal(priceLabel({ price_max: '900000', price_basis: 'net', listing_type: 'sale' }), 'Up to $900,000', 'never net for Buy')
  assert.equal(priceLabel({ price_basis: 'net' }), '')
})

test('switchListingType: the price and its basis are cleared; nothing happens when the type is the same', () => {
  const rent = normalizeFilters({ price_min: '2000', price_max: '4500', price_basis: 'net', beds_min: '1', beds_max: '2', pets: ['allowed'], move_in: '2027-03-01' })
  assert.equal(switchListingType(rent, 'rent'), rent, 'the same object back')
  const sale = switchListingType(rent, 'sale')
  assert.deepEqual(sale, { ...rent, listing_type: 'sale', price_min: '', price_max: '', price_basis: 'gross' })
  assert.equal(rent.price_max, '4500', 'the original is not changed')
  assert.equal(switchListingType(sale, 'sale'), sale)
  assert.equal(switchListingType(sale, 'rent').listing_type, 'rent')
  assert.equal(switchListingType(sale, 'nonsense').listing_type, 'rent')
  assert.deepEqual(switchListingType(null, 'sale'), { ...EMPTY_FILTERS, listing_type: 'sale' })
})

// ---------------------------------------------------------------- beds and baths

test('the bedroom buttons; the older "N or more" list stays for the plain home page form', () => {
  assert.deepEqual(BEDS_BUTTONS.map(b => b.label), ['Any', 'Studio', '1', '2', '3', '4+'])
  assert.deepEqual(BEDS_BUTTONS.map(b => b.value), ['', '0', '1', '2', '3', '4'])
  assert.deepEqual(BEDS_OPTIONS.map(b => b.label), ['Any', 'Studio+', '1+', '2+', '3+', '4+'])
  assert.deepEqual(BATHS_OPTIONS.map(b => b.label), ['Any', '1+', '1.5+', '2+', '3+'])
})

test('pickBeds: every row of the rule', () => {
  const none = { beds_min: '', beds_max: '' }
  const pick = (min, max, pressed) => pickBeds({ beds_min: min, beds_max: max }, pressed)
  // "Any" turns it off, from anywhere.
  assert.deepEqual(pick('2', '3', ''), none)
  assert.deepEqual(pick('', '', ''), none)
  // Nothing picked: exactly the one pressed. "4+" has no top.
  assert.deepEqual(pick('', '', '0'), { beds_min: '0', beds_max: '0' })
  assert.deepEqual(pick('', '', '2'), { beds_min: '2', beds_max: '2' })
  assert.deepEqual(pick('', '', '4'), { beds_min: '4', beds_max: '' })
  // One picked, another pressed: the range between them.
  assert.deepEqual(pick('0', '0', '2'), { beds_min: '0', beds_max: '2' }, 'Studio then 2 = Studio to 2')
  assert.deepEqual(pick('2', '2', '0'), { beds_min: '0', beds_max: '2' }, 'either order')
  assert.deepEqual(pick('1', '1', '3'), { beds_min: '1', beds_max: '3' })
  assert.deepEqual(pick('2', '2', '4'), { beds_min: '2', beds_max: '' }, '2 then 4+ = 2 or more')
  assert.deepEqual(pick('4', '', '2'), { beds_min: '2', beds_max: '' }, '4+ then 2 = 2 or more')
  // The one picked, pressed again: off.
  assert.deepEqual(pick('2', '2', '2'), none)
  assert.deepEqual(pick('0', '0', '0'), none)
  assert.deepEqual(pick('4', '', '4'), none)
  // A range (or "N or more") already picked: start again from the one pressed.
  assert.deepEqual(pick('1', '3', '2'), { beds_min: '2', beds_max: '2' })
  assert.deepEqual(pick('2', '', '2'), { beds_min: '2', beds_max: '2' }, 'an old 2+ search, 2 pressed')
  assert.deepEqual(pick('2', '', '4'), { beds_min: '4', beds_max: '' })
  assert.deepEqual(pick('0', '', '1'), { beds_min: '1', beds_max: '1' })
  // Numbers work as well as strings; something that is not a button is "Any".
  assert.deepEqual(pickBeds({ beds_min: 1, beds_max: 1 }, '3'), { beds_min: '1', beds_max: '3' })
  assert.deepEqual(pickBeds({}, '9'), none)
  assert.deepEqual(pickBeds(undefined, '1'), { beds_min: '1', beds_max: '1' })
})

test('bedsSelected: every button from the bottom to the top; no top lights up to 4+', () => {
  const lit = (min, max) => bedsSelected({ beds_min: min, beds_max: max })
  assert.deepEqual(lit('', ''), [''], 'nothing set lights Any')
  assert.deepEqual(bedsSelected(), [''])
  assert.deepEqual(lit('2', '2'), ['2'])
  assert.deepEqual(lit('0', '0'), ['0'])
  assert.deepEqual(lit('0', '2'), ['0', '1', '2'])
  assert.deepEqual(lit('1', '3'), ['1', '2', '3'])
  assert.deepEqual(lit('2', ''), ['2', '3', '4'], 'an old 2+ search lights 2, 3 and 4+')
  assert.deepEqual(lit('0', ''), ['0', '1', '2', '3', '4'])
  assert.deepEqual(lit('4', ''), ['4'])
  assert.deepEqual(lit('6', ''), ['4'], 'six or more is inside 4+')
  assert.deepEqual(lit('3', '7'), ['3', '4'])
  assert.deepEqual(lit('', '2'), ['0', '1', '2'], 'a top only, from a link')
  assert.deepEqual(lit('3', '1'), ['3', '4'], 'a top below the bottom means nothing')
})

test('bedsLabel and bathsLabel: the long words and the short ones', () => {
  const rows = [
    // min, max, long, short
    ['', '', '', ''],
    ['0', '0', 'Studio', 'studio'],
    ['1', '1', '1 bed', '1 bed'],
    ['2', '2', '2 beds', '2 bed'],
    ['0', '2', 'Studio to 2 beds', 'studio to 2 bed'],
    ['0', '1', 'Studio to 1 bed', 'studio to 1 bed'],
    ['2', '3', '2 to 3 beds', '2 to 3 bed'],
    ['2', '', '2+ beds', '2+ bed'],
    ['1', '', '1+ beds', '1+ bed'],
    ['0', '', 'Studio or larger', 'studio+'],
    ['', '2', 'Up to 2 beds', 'up to 2 bed'],
    ['', '1', 'Up to 1 bed', 'up to 1 bed'],
    ['', '0', 'Studio', 'studio'],
    ['3', '1', '3+ beds', '3+ bed'],
  ]
  for (const [min, max, long, short] of rows) {
    assert.equal(bedsLabel(min, max), long, `long ${min}-${max}`)
    assert.equal(bedsLabel(min, max, { short: true }), short, `short ${min}-${max}`)
  }
  assert.equal(bedsLabel(2, 3), '2 to 3 beds', 'numbers too')
  assert.equal(bedsLabel(), '')
  assert.equal(bathsLabel('1.5'), '1.5+ baths')
  assert.equal(bathsLabel('1.5', { short: true }), '1.5+ bath')
  assert.equal(bathsLabel(2), '2+ baths')
  assert.equal(bathsLabel(''), '')
  assert.equal(bathsLabel(), '')
})

test('stepBeds: the "at least this many bedrooms" box moves by 1, from 1 to 20', () => {
  assert.equal(stepBeds('', 1), '1')
  assert.equal(stepBeds('', -1), '')
  assert.equal(stepBeds('1', 1), '2')
  assert.equal(stepBeds('5', 1), '6')
  assert.equal(stepBeds('19', 1), '20')
  assert.equal(stepBeds('20', 1), '20')
  assert.equal(stepBeds('2', -1), '1')
  assert.equal(stepBeds('1', -1), '')
  assert.equal(stepBeds('0', -1), '')
  assert.equal(stepBeds('0', 1), '1')
  assert.equal(stepBeds(3, 1), '4')
  assert.equal(stepBeds('abc', 1), '1')
})

test('half baths: the box moves by 1 and keeps the half; typed text is rounded to a half', () => {
  assert.equal(stepBaths('', 1), '1')
  assert.equal(stepBaths('', -1), '')
  assert.equal(stepBaths('1', 1), '2')
  assert.equal(stepBaths('1.5', 1), '2.5')
  assert.equal(stepBaths('2.5', 1), '3.5')
  assert.equal(stepBaths('2.5', -1), '1.5')
  assert.equal(stepBaths('2', -1), '1')
  assert.equal(stepBaths('1.5', -1), '', 'below 1 is off')
  assert.equal(stepBaths('1', -1), '')
  assert.equal(stepBaths('20', 1), '20')
  assert.equal(stepBaths('19.5', 1), '20')
  assert.equal(stepBaths(1.5, 1), '2.5')

  assert.equal(cleanBaths('2'), '2')
  assert.equal(cleanBaths('1.5'), '1.5')
  assert.equal(cleanBaths('2.4'), '2.5')
  assert.equal(cleanBaths('2.2'), '2')
  assert.equal(cleanBaths('2.75'), '3')
  assert.equal(cleanBaths('0.2'), '')
  assert.equal(cleanBaths('0'), '')
  assert.equal(cleanBaths('0.8'), '1')
  assert.equal(cleanBaths('25'), '20')
  assert.equal(cleanBaths(' 3 '), '3')
  assert.equal(cleanBaths(''), '')
  assert.equal(cleanBaths('abc'), '')
  assert.equal(cleanBaths(null), '')
  assert.equal(cleanBaths(1.5), '1.5')
})

// ---------------------------------------------------------------- the filter set

test('the filter set gains exactly two keys, and old sets keep their meaning', () => {
  assert.deepEqual(Object.keys(EMPTY_FILTERS).sort(), [
    'amenities', 'baths_min', 'beds_max', 'beds_min', 'listing_type', 'move_in', 'pets', 'price_basis', 'price_max', 'price_min', 'sqft_min',
  ])
  assert.equal(EMPTY_FILTERS.beds_max, '')
  assert.equal(EMPTY_FILTERS.move_in, '')
  // A set saved before this round has neither key: both come back off.
  const old = normalizeFilters({ price_max: 3000, beds_min: 2 })
  assert.equal(old.beds_max, '')
  assert.equal(old.move_in, '')
  assert.deepEqual(filtersForServer(old), { price_max: 3000, beds_min: 2 })
  assert.equal(normalizeFilters({ beds_max: 3 }).beds_max, '3', 'numbers in filters are strings')
})

test('move_in is kept only when it is a real day written YYYY-MM-DD', () => {
  for (const good of ['2027-03-01', '2028-02-29', '2026-12-31', '2027-01-01']) assert.equal(normalizeFilters({ move_in: good }).move_in, good, good)
  for (const bad of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-04-31', '2027-3-1', '03/01/2027', 'soon', '', null, undefined, 20270301, '2027-03-01T00:00:00Z', ' 2027-03-01']) {
    assert.equal(normalizeFilters({ move_in: bad }).move_in, '', String(bad))
  }
  // No Date-string parsing: the answer cannot shift with the time zone.
  const src = read('src/lib/searchFilters.js')
  assert.doesNotMatch(src, /new Date\(['"`\w]*[a-z_]\w*\)|Date\.parse\(/i)
})

test('countActiveFilters: a bedroom range is ONE filter; a move-in date is one more', () => {
  assert.equal(countActiveFilters(EMPTY_FILTERS), 0)
  assert.equal(countActiveFilters({ beds_min: '1' }), 1)
  assert.equal(countActiveFilters({ beds_min: '1', beds_max: '2' }), 1)
  assert.equal(countActiveFilters({ beds_max: '2' }), 1)
  assert.equal(countActiveFilters({ move_in: '2027-03-01' }), 1)
  assert.equal(countActiveFilters({ move_in: 'soon' }), 0)
  assert.equal(countActiveFilters({ beds_min: '1', beds_max: '2', move_in: '2027-03-01', price_max: '4000' }, ['a'], { type: 'Polygon' }), 5)
})

test('filtersForServer: the two new keys, and the clamps', () => {
  assert.deepEqual(filtersForServer({ beds_min: '1', beds_max: '2' }), { beds_min: 1, beds_max: 2 })
  assert.deepEqual(filtersForServer({ beds_max: '2' }), { beds_max: 2 })
  assert.deepEqual(filtersForServer({ beds_min: '0', beds_max: '0' }), { beds_min: 0, beds_max: 0 }, 'exactly a studio')
  assert.deepEqual(filtersForServer({ beds_min: '3', beds_max: '1' }), { beds_min: 3 }, 'a top below the bottom is dropped')
  assert.deepEqual(filtersForServer({ beds_max: '-1' }), {})
  assert.deepEqual(filtersForServer({ beds_max: 'two' }), {})
  assert.deepEqual(filtersForServer({ move_in: '2027-03-01' }), { move_in: '2027-03-01' })
  assert.deepEqual(filtersForServer({ move_in: 'soon' }), {})
  assert.equal(typeof filtersForServer({ beds_max: '2' }).beds_max, 'number')
  // Prices stop at the ceiling, a size at 999,999.
  assert.deepEqual(filtersForServer({ price_min: '5000000000', price_max: '99999999999' }), { price_min: PRICE_CEILING, price_max: PRICE_CEILING })
  assert.deepEqual(filtersForServer({ price_max: String(PRICE_CEILING) }), { price_max: PRICE_CEILING })
  assert.deepEqual(filtersForServer({ price_max: '1234567890' }), { price_max: 1234567890 })
  assert.deepEqual(filtersForServer({ sqft_min: '5000000' }), { sqft_min: 999999 })
  assert.deepEqual(filtersForServer({ price_min: '-5' }), { price_min: 0 })
  // Nothing the search function has no use for.
  assert.deepEqual(filtersForServer(EMPTY_FILTERS), {})
})

test('filtersForAlerts: a key the alert matcher does not understand is left out; beds_min is kept', () => {
  const f = { beds_min: '1', beds_max: '2', move_in: '2027-03-01', price_max: '4000' }
  assert.deepEqual(filtersForAlerts(f), { beds_min: 1, price_max: 4000 })
  assert.deepEqual(filtersForAlerts(f, null), { beds_min: 1, price_max: 4000 })
  assert.deepEqual(filtersForAlerts(f, []), { beds_min: 1, price_max: 4000 })
  assert.deepEqual(filtersForAlerts(f, new Set()), { beds_min: 1, price_max: 4000 })
  assert.deepEqual(filtersForAlerts(f, ['beds_max']), { beds_min: 1, beds_max: 2, price_max: 4000 })
  assert.deepEqual(filtersForAlerts(f, new Set(['move_in'])), { beds_min: 1, move_in: '2027-03-01', price_max: 4000 })
  assert.deepEqual(filtersForAlerts(f, new Set(['beds_max', 'move_in'])), filtersForServer(f))
  // A search with neither key is stored exactly as before.
  const old = { price_max: '3000', beds_min: '2', pets: ['allowed'] }
  assert.deepEqual(filtersForAlerts(old), filtersForServer(old))
})

test('alertsNote: one plain line, the five sentences, and nothing once alerts understand', () => {
  assert.equal(alertsNote({ beds_min: '1', beds_max: '2' }), 'Alerts cannot use a top number of bedrooms yet, so this search is saved as 1+ beds.')
  assert.equal(alertsNote({ beds_min: '0', beds_max: '0' }), 'Alerts cannot use a top number of bedrooms yet, so this search is saved as Studio or larger.')
  assert.equal(alertsNote({ beds_max: '2' }), 'Alerts cannot use a top number of bedrooms yet, so this search is saved with any number of bedrooms.')
  assert.equal(alertsNote({ move_in: '2027-03-01' }), 'Alerts cannot use a move-in date yet, so this search is saved with any move-in date.')
  assert.equal(alertsNote({ beds_min: '1', beds_max: '2', move_in: '2027-03-01' }), 'Alerts cannot use a top number of bedrooms or a move-in date yet, so this search is saved as 1+ beds with any move-in date.')
  // A top only, with a date (reachable from a link): still one sentence.
  assert.equal(alertsNote({ beds_max: '2', move_in: '2027-03-01' }), 'Alerts cannot use a top number of bedrooms or a move-in date yet, so this search is saved with any number of bedrooms and any move-in date.')
  // Nothing to say.
  assert.equal(alertsNote(EMPTY_FILTERS), '')
  assert.equal(alertsNote({ beds_min: '2', price_max: '4000' }), '')
  assert.equal(alertsNote({ beds_min: '3', beds_max: '1' }), '', 'a top that means nothing is not stored and not mentioned')
  // After the owner's script: the line goes, key by key.
  const both = { beds_min: '1', beds_max: '2', move_in: '2027-03-01' }
  assert.equal(alertsNote(both, new Set(['beds_max', 'move_in'])), '')
  assert.equal(alertsNote(both, ['beds_max']), 'Alerts cannot use a move-in date yet, so this search is saved with any move-in date.')
  assert.equal(alertsNote(both, ['move_in']), 'Alerts cannot use a top number of bedrooms yet, so this search is saved as 1+ beds.')
  // The line and what is stored always agree.
  for (const f of [{ beds_min: '1', beds_max: '2' }, { move_in: '2027-03-01' }, both, { beds_max: '0' }]) {
    for (const keys of [[], ['beds_max'], ['move_in'], ['beds_max', 'move_in']]) {
      const stored = filtersForAlerts(f, keys), whole = filtersForServer(f)
      assert.equal(alertsNote(f, keys) === '', JSON.stringify(stored) === JSON.stringify(whole))
      assert.doesNotMatch(alertsNote(f, keys), /[—–]/)
    }
  }
})

// ---------------------------------------------------------------- words

test('describeFilters: byte-identical for every filter set that could exist before', () => {
  const rows = [
    [[EMPTY_FILTERS], 'All Cunas for rent'],
    [[{ listing_type: 'sale' }], 'All Cunas for sale'],
    [[{ beds_min: '0' }], 'studio+'],
    [[{ beds_min: '1' }], '1+ bed'],
    [[{ beds_min: '2', baths_min: '1.5' }], '2+ bed · 1.5+ bath'],
    [[{ beds_min: 3, baths_min: 2 }], '3+ bed · 2+ bath'],
    [[{ price_max: '3500' }], 'up to $3,500'],
    [[{ price_min: '2000' }], '$2,000+'],
    [[{ price_min: '2000', price_max: '3500', price_basis: 'net' }], '$2,000\u2013$3,500 net'],
    [[{ listing_type: 'sale', price_max: '900000', beds_min: '2' }], 'For sale · up to $900,000 · 2+ bed'],
    [[{ sqft_min: '700', pets: ['allowed', 'cats_only'], amenities: ['Gym', 'Laundry'] }], '700+ sqft · Pets allowed or Cats only · Gym, Laundry'],
    [[{ beds_min: '1' }, ['Astoria', 'Sunnyside']], '1+ bed · Astoria, Sunnyside'],
    [[{}, ['A', 'B', 'C', 'D']], 'A, B +2 more'],
    [[{ beds_min: '4' }, [], true], '4+ bed · drawn area'],
  ]
  for (const [args, text] of rows) assert.equal(describeFilters(...args), text, JSON.stringify(args))
  // The new keys, in the short form.
  assert.equal(describeFilters({ beds_min: '1', beds_max: '2' }), '1 to 2 bed')
  assert.equal(describeFilters({ beds_min: '0', beds_max: '0' }), 'studio')
  assert.equal(describeFilters({ beds_min: '2', beds_max: '2', baths_min: '1.5' }), '2 bed · 1.5+ bath')
  assert.equal(describeFilters({ beds_max: '2' }), 'up to 2 bed')
  assert.equal(describeFilters({ move_in: '2027-03-01' }), 'available by ' + moveInLabel('2027-03-01'))
})

test('moveInLabel: month names from a list, the year only when it is not this year', () => {
  assert.equal(moveInLabel('2027-03-01', 2027), 'Mar 1')
  assert.equal(moveInLabel('2028-03-01', 2027), 'Mar 1, 2028')
  assert.equal(moveInLabel('2027-12-25', 2027), 'Dec 25')
  assert.equal(moveInLabel('2027-01-09', 2026), 'Jan 9, 2027')
  assert.equal(moveInLabel('soon', 2027), '')
  assert.equal(moveInLabel('', 2027), '')
  const thisYear = new Date().getFullYear()
  assert.equal(moveInLabel(`${thisYear}-06-15`), 'Jun 15')
  assert.equal(moveInLabel(`${thisYear + 1}-06-15`), `Jun 15, ${thisYear + 1}`)
  assert.doesNotMatch(read('src/lib/searchFilters.js').split('export function moveInLabel')[1].split('\n}')[0], /toLocale/)
})

test('chips: one for the bedroom range (it clears both ends), one for the move-in date', () => {
  const f = normalizeFilters({ beds_min: '1', beds_max: '2', move_in: '2031-03-01', baths_min: '1.5' })
  const chips = activeFilterChips(f)
  assert.deepEqual(chips.map(c => c.key), ['beds', 'baths', 'move_in'])
  assert.deepEqual(chips.map(c => c.label), ['1 to 2 beds', '1.5+ baths', 'Available by Mar 1, 2031'])
  assert.deepEqual(chips[0].patch, { filters: { ...f, beds_min: '', beds_max: '' } })
  assert.deepEqual(chips[2].patch, { filters: { ...f, move_in: '' } })
  assert.equal(activeFilterChips({ beds_max: '2' })[0].label, 'Up to 2 beds')
  assert.equal(activeFilterChips({ beds_min: '0', beds_max: '0' })[0].label, 'Studio')
  // The older labels are what they were.
  assert.equal(activeFilterChips({ beds_min: '0' })[0].label, 'Studio or larger')
  assert.equal(activeFilterChips({ beds_min: '2' })[0].label, '2+ beds')
  assert.deepEqual(activeFilterChips({ beds_min: '2' })[0].patch.filters.beds_min, '')
})

test('chips: a names entry with ids (a whole borough) is ONE chip that removes all of them', () => {
  const names = [{ id: 't', name: 'Tribeca' }, { key: 'boro:brooklyn', label: 'All Brooklyn', ids: ['p', 'g'] }, { id: 'a', name: 'Astoria' }]
  const chips = activeFilterChips(EMPTY_FILTERS, names)
  assert.deepEqual(chips.map(c => c.key), ['hood:t', 'hood:boro:brooklyn', 'hood:a'])
  assert.deepEqual(chips.map(c => c.label), ['Tribeca', 'All Brooklyn', 'Astoria'])
  assert.deepEqual(chips[0].patch, { neighborhoodIds: ['p', 'g', 'a'] })
  assert.deepEqual(chips[1].patch, { neighborhoodIds: ['t', 'a'] })
  assert.deepEqual(chips[2].patch, { neighborhoodIds: ['t', 'p', 'g'] })
  // What selectionChips() gives goes straight in.
  const picked = selectionChips([T, P, G, S], LIST)
  const fromPicks = activeFilterChips(EMPTY_FILTERS, picked)
  assert.deepEqual(fromPicks.map(c => c.label), ['All Brooklyn', 'Tribeca'])
  assert.deepEqual(fromPicks[0].patch, { neighborhoodIds: [T] })
  assert.deepEqual(fromPicks[1].patch, { neighborhoodIds: [P, G, S] })
  assert.deepEqual(activeFilterChips(EMPTY_FILTERS, [{ ids: [] }, null, {}]), [])
})

test('otherSitesAsk: the older sentences are unchanged; a range and a date are said plainly', () => {
  assert.equal(otherSitesAsk({ beds_min: '2', price_max: '8000' }, ['Tribeca']), 'Search other sites for 2+ bedroom rentals in Tribeca, up to $8,000.')
  assert.equal(otherSitesAsk({ beds_min: '0' }), 'Search other sites for studio or larger rentals in New York City.')
  assert.equal(otherSitesAsk({ baths_min: '2' }), 'Search other sites for rentals in New York City, 2+ baths.')
  assert.equal(otherSitesAsk({ beds_min: '1', beds_max: '2' }, ['Astoria']), 'Search other sites for 1 to 2 bedroom rentals in Astoria.')
  assert.equal(otherSitesAsk({ beds_min: '0', beds_max: '0' }), 'Search other sites for studio rentals in New York City.')
  assert.equal(otherSitesAsk({ beds_min: '2', beds_max: '2', listing_type: 'sale' }), 'Search other sites for 2 bedroom homes for sale in New York City.')
  assert.equal(otherSitesAsk({ move_in: '2031-03-01' }), 'Search other sites for rentals in New York City, available by Mar 1, 2031.')
})

// ---------------------------------------------------------------- the address

const T = '11111111-1111-4111-8111-111111111111'
const P = '22222222-2222-4222-8222-222222222222'
const G = '33333333-3333-4333-8333-333333333333'
const S = '44444444-4444-4444-8444-444444444444'
const A = '55555555-5555-4555-8555-555555555555'
const L = '66666666-6666-4666-8666-666666666666'
const CH = '77777777-7777-4777-8777-777777777777'
// Manhattan has two, Brooklyn three, Queens two. The Bronx has one.
const LIST = [
  { id: T, slug: 'tribeca', name: 'Tribeca', borough: 'Manhattan', kind: 'neighborhood' },
  { id: CH, slug: 'chelsea', name: 'Chelsea', borough: 'Manhattan', kind: 'neighborhood' },
  { id: P, slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: G, slug: 'gowanus', name: 'Gowanus', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: S, slug: 'sunset-park', name: 'Sunset Park', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: A, slug: 'astoria', name: 'Astoria', borough: 'Queens', kind: 'neighborhood' },
  { id: L, slug: 'long-island-city', name: 'Long Island City', borough: 'Queens', kind: 'neighborhood' },
  { id: 'bx', slug: 'parkchester', name: 'Parkchester', borough: 'Bronx', kind: 'neighborhood' },
]
// The two rows the older tests used: one neighborhood per borough.
const HOODS = [
  { id: T, slug: 'tribeca', name: 'Tribeca', borough: 'Manhattan' },
  { id: P, slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn' },
]
const from = (query, list = HOODS) => searchFromParams(new URLSearchParams(query), list)
// What a search is expected to be, written short.
const want = ({ type = 'rent', hoods = [], area = null, sort = null, ...filters } = {}) => ({
  filters: { ...EMPTY_FILTERS, listing_type: type, ...filters },
  neighborhoodIds: hoods,
  area,
  sort,
})
const write = (criteria, list = HOODS) => searchToParams(criteria, list)
const crit = (filters = {}, ids = [], rest = {}) => ({ filters: { ...EMPTY_FILTERS, ...filters }, neighborhoodIds: ids, ...rest })

test('the contract is fifteen names, in this order; the older four keep their order', () => {
  assert.deepEqual(SEARCH_PARAMS, [
    'type', 'hood', 'boro', 'price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min', 'sqft_min',
    'pets', 'amenities', 'move_in', 'basis', 'area', 'sort',
  ])
  assert.deepEqual(SEARCH_PARAMS.filter(k => ['type', 'hood', 'price_max', 'beds_min'].includes(k)), ['type', 'hood', 'price_max', 'beds_min'])
  // The reader names no parameter the feed uses for something else.
  for (const k of ['saved', 'apply', 'map', 'view', 'filters']) assert.ok(!SEARCH_PARAMS.includes(k), k)
})

test('hasSearchParams: any of the fifteen, with or without a value; nothing else', () => {
  for (const k of SEARCH_PARAMS) {
    assert.equal(hasSearchParams(new URLSearchParams(k + '=x')), true, k)
    assert.equal(hasSearchParams(new URLSearchParams(k + '=')), true, k + ' with no value')
  }
  for (const q of ['type=rent&hood=&price_max=&beds_min=', 'map=1&hood=x']) assert.equal(hasSearchParams(new URLSearchParams(q)), true, q)
  for (const q of ['', 'map=1', 'saved=abc', 'apply=123', 'view=browse', 'filters=1', 'beds=2', 'price=3000']) {
    assert.equal(hasSearchParams(new URLSearchParams(q)), false, q)
  }
  assert.equal(hasSearchParams(null), false)
})

test('no search in the address: Browse opens as it always has', () => {
  for (const q of ['', 'map=1', 'saved=abc', 'apply=1&view=browse', 'filters=1']) assert.equal(from(q), null, q)
  assert.equal(searchFromParams(null, HOODS), null)
})

test('the home page form and older links: every row reads as before', () => {
  assert.deepEqual(from('type=rent'), want())
  assert.deepEqual(from('type=sale'), want({ type: 'sale' }))
  // A plain form submit with nothing chosen (no JavaScript): empty means not set.
  assert.deepEqual(from('type=rent&hood=&price_max=&beds_min='), want())
  assert.deepEqual(from('type=rent&hood=tribeca&price_max=6000&beds_min=2'), want({ hoods: [T], price_max: '6000', beds_min: '2' }))
  // Studio and up is 0, and 0 is a choice, not "nothing chosen".
  assert.deepEqual(from('type=rent&beds_min=0'), want({ beds_min: '0' }))
  assert.deepEqual(from('type=rent&price_max=3000'), want({ price_max: '3000' }))
  assert.deepEqual(from('type=sale&hood=park-slope&price_max=1500000'), want({ type: 'sale', hoods: [P], price_max: '1500000' }))
  // Older links send the neighborhood id, with or without rent / buy.
  assert.deepEqual(from('hood=' + T), want({ hoods: [T] }))
  assert.deepEqual(from('hood=' + T + '&type=sale'), want({ type: 'sale', hoods: [T] }))
  assert.deepEqual(from('hood=' + P + '&type=rent'), want({ hoods: [P] }))
  // A price alone, or bedrooms alone, is a search for rentals.
  assert.deepEqual(from('price_max=4000'), want({ price_max: '4000' }))
  assert.deepEqual(from('beds_min=3'), want({ beds_min: '3' }))
})

test('every name is read', () => {
  assert.deepEqual(from('hood=tribeca,park-slope'), want({ hoods: [T, P] }), 'several neighborhoods')
  assert.deepEqual(from('hood=park-slope,' + T), want({ hoods: [P, T] }), 'a slug and an id together')
  assert.deepEqual(from('hood=tribeca,tribeca'), want({ hoods: [T] }), 'no repeats')
  assert.deepEqual(from('price_min=2000'), want({ price_min: '2000' }))
  assert.deepEqual(from('price_min=2000&price_max=4500'), want({ price_min: '2000', price_max: '4500' }))
  assert.deepEqual(from('price_max=1234567890'), want({ price_max: '1234567890' }), 'ten digits is a price now')
  assert.deepEqual(from('price_max=2000000000'), want({ price_max: '2000000000' }))
  assert.deepEqual(from('beds_min=9'), want({ beds_min: '9' }), 'any whole number to 20')
  assert.deepEqual(from('beds_min=20'), want({ beds_min: '20' }))
  assert.deepEqual(from('beds_min=1&beds_max=2'), want({ beds_min: '1', beds_max: '2' }))
  assert.deepEqual(from('beds_min=0&beds_max=0'), want({ beds_min: '0', beds_max: '0' }), 'exactly a studio')
  assert.deepEqual(from('beds_max=2'), want({ beds_max: '2' }))
  for (const b of ['1', '1.5', '2', '2.5', '10', '19.5', '20']) assert.deepEqual(from('baths_min=' + b), want({ baths_min: b }), 'baths ' + b)
  assert.deepEqual(from('sqft_min=700'), want({ sqft_min: '700' }))
  assert.deepEqual(from('pets=allowed'), want({ pets: ['allowed'] }))
  assert.deepEqual(from('pets=none,allowed,cats_only'), want({ pets: ['allowed', 'cats_only', 'none'] }), 'in the list order')
  assert.deepEqual(from('amenities=doorman'), want({ amenities: ['Doorman'] }))
  assert.deepEqual(from('amenities=washer-dryer,roof-deck,hardwood-floors,central-air'), want({ amenities: ['Hardwood floors', 'Roof deck', 'Central air', 'Washer/dryer'] }))
  assert.deepEqual(from('move_in=2027-03-01'), want({ move_in: '2027-03-01' }))
  assert.deepEqual(from('price_max=4500&basis=net'), want({ price_max: '4500', price_basis: 'net' }))
  assert.deepEqual(from('sort=price_asc'), want({ sort: 'price_asc' }))
  assert.deepEqual(from('type=rent&sort=net_asc'), want({ sort: 'net_asc' }))
  assert.deepEqual(from('type=rent&sort=newest'), want({ sort: 'newest' }))
  // The form the feed keeps: every other filter off.
  const s = from('type=rent&hood=tribeca&price_max=6000&beds_min=2')
  assert.deepEqual(s.filters, normalizeFilters(s.filters))
  assert.equal(countActiveFilters(s.filters, s.neighborhoodIds), 3)
})

test('the amenity codes: the stored label in lower case, other characters turned into "-"', () => {
  assert.deepEqual(Object.keys(AMENITY_CODES), ['doorman', 'elevator', 'gym', 'laundry', 'dishwasher', 'hardwood-floors', 'roof-deck', 'central-air', 'washer-dryer', 'parking', 'storage'])
  assert.deepEqual(Object.values(AMENITY_CODES), AMENITY_OPTIONS, 'the stored labels are never renamed')
  for (const code of Object.keys(AMENITY_CODES)) assert.match(code, /^[a-z]+(-[a-z]+)*$/)
})

test('a value that is not understood is left out, never guessed', () => {
  assert.equal(from('hood=nope'), null)
  assert.equal(from('type=buy'), null)
  assert.equal(from('type=Sale'), null, 'exactly "sale"')
  assert.equal(from('type=rent%20'), null, 'exactly "rent"')
  assert.deepEqual(from('type=rent&hood=nope&beds_min=2'), want({ beds_min: '2' }))
  assert.deepEqual(from('hood=nope,tribeca'), want({ hoods: [T] }), 'the known one is kept')
  for (const name of ['price_max', 'price_min']) {
    for (const bad of ['abc', '-5', '0', '000', '1.5', '1e6', ' 3000', '3,000', '$3000', '2000000001', '12345678901']) {
      assert.equal(from(name + '=' + encodeURIComponent(bad)), null, name + '=' + bad)
      assert.deepEqual(from('type=rent&' + name + '=' + encodeURIComponent(bad)), want(), 'type=rent&' + name + '=' + bad)
    }
  }
  assert.deepEqual(from('price_max=0004000'), want({ price_max: '4000' }), 'leading zeros are dropped')
  for (const name of ['beds_min', 'beds_max']) {
    for (const bad of ['21', '99', '1.5', '-1', '01', 'two', ' 2']) {
      assert.equal(from(name + '=' + encodeURIComponent(bad)), null, name + '=' + bad)
      assert.deepEqual(from('type=sale&' + name + '=' + encodeURIComponent(bad)), want({ type: 'sale' }), 'type=sale&' + name + '=' + bad)
    }
  }
  assert.deepEqual(from('beds_min=3&beds_max=1'), want({ beds_min: '3' }), 'a top below the bottom is left out')
  for (const bad of ['0', '0.5', '1.2', '1.50', '20.5', '21', '1,5', 'two', '-1']) assert.equal(from('baths_min=' + encodeURIComponent(bad)), null, 'baths_min=' + bad)
  for (const bad of ['0', '1000000', '700.5', '-1', 'big']) assert.equal(from('sqft_min=' + bad), null, 'sqft_min=' + bad)
  assert.equal(from('pets=dogs'), null)
  assert.deepEqual(from('pets=dogs,allowed'), want({ pets: ['allowed'] }))
  assert.equal(from('amenities=pool'), null)
  assert.equal(from('amenities=Doorman'), null, 'the code, not the label')
  for (const bad of ['2027-02-30', '2027-3-1', 'soon', '03/01/2027']) assert.equal(from('move_in=' + encodeURIComponent(bad)), null, 'move_in=' + bad)
  // Net only for Rent, and only with a price.
  assert.equal(from('basis=net'), null)
  assert.deepEqual(from('type=rent&basis=net'), want())
  assert.deepEqual(from('type=sale&price_max=900000&basis=net'), want({ type: 'sale', price_max: '900000' }))
  assert.deepEqual(from('price_max=4500&basis=gross'), want({ price_max: '4500' }))
  // A sort that is not in the list; the net sort for Buy.
  assert.equal(from('sort=cheapest'), null)
  assert.deepEqual(from('type=sale&sort=net_asc'), want({ type: 'sale' }))
  // A neighborhood with no list to look it up in is unknown.
  assert.equal(searchFromParams(new URLSearchParams('hood=tribeca'), []), null)
  assert.equal(searchFromParams(new URLSearchParams('hood=tribeca')), null)
  assert.equal(searchFromParams(new URLSearchParams('boro=brooklyn'), []), null)
})

test('boro: a whole borough is expanded to its neighborhoods and written back as one name', () => {
  assert.deepEqual(from('boro=brooklyn', LIST), want({ hoods: [P, G, S] }))
  assert.deepEqual(from('boro=brooklyn,queens', LIST), want({ hoods: [P, G, S, A, L] }))
  assert.deepEqual(from('hood=tribeca&boro=brooklyn', LIST), want({ hoods: [T, P, G, S] }))
  assert.deepEqual(from('hood=gowanus&boro=brooklyn', LIST), want({ hoods: [G, P, S] }), 'no id twice')
  assert.equal(from('boro=jersey', LIST), null)
  assert.equal(from('boro=Brooklyn', LIST), null, 'the slug, in lower case')
  assert.deepEqual(from('boro=jersey,queens', LIST), want({ hoods: [A, L] }))
  // Written: the borough once, its neighborhoods not repeated in hood.
  assert.equal(write(crit({}, [P, G, S]), LIST), '?type=rent&boro=brooklyn')
  assert.equal(write(crit({}, [S, G, P]), LIST), '?type=rent&boro=brooklyn', 'in any order')
  assert.equal(write(crit({}, [P, G, S, T]), LIST), '?type=rent&hood=tribeca&boro=brooklyn')
  assert.equal(write(crit({}, [A, L, P, G, S]), LIST), '?type=rent&boro=brooklyn,queens', 'boroughs in the order of the list')
  assert.equal(write(crit({}, [P, G]), LIST), '?type=rent&hood=gowanus,park-slope', 'part of a borough is its neighborhoods')
  // One neighborhood is always just that neighborhood, even when the list holds no other in its borough.
  assert.equal(write(crit({}, ['bx']), LIST), '?type=rent&hood=parkchester')
  assert.equal(write(crit({}, [T]), HOODS), '?type=rent&hood=tribeca')
  // There and back.
  for (const q of ['?type=rent&boro=brooklyn', '?type=sale&hood=tribeca&boro=brooklyn,queens', '?type=rent&boro=manhattan&price_max=9000']) {
    assert.equal(write(from(q.slice(1), LIST), LIST), q, q)
  }
  // A place that is not a neighborhood is never part of a borough.
  const withPark = [...LIST, { id: 'park', slug: 'prospect-park', name: 'Prospect Park', borough: 'Brooklyn', kind: 'park' }]
  assert.deepEqual(from('boro=brooklyn', withPark), want({ hoods: [P, G, S] }))
  assert.equal(write(crit({}, [P, G, S]), withPark), '?type=rent&boro=brooklyn')
})

test('area: the drawn area there and back, five decimals, the ring closed only in memory', () => {
  const q = 'area=-73.98765,40.67123;-73.97,40.68;-73.96,40.66'
  const s = from(q)
  assert.deepEqual(s.area, { type: 'Polygon', coordinates: [[[-73.98765, 40.67123], [-73.97, 40.68], [-73.96, 40.66], [-73.98765, 40.67123]]] })
  assert.deepEqual(s, want({ area: s.area }))
  assert.equal(write(s), '?type=rent&' + q)
  // Encoded separators read the same (a browser may encode them).
  assert.deepEqual(from('area=' + encodeURIComponent('-73.98765,40.67123;-73.97,40.68;-73.96,40.66')), s)
  // More decimals are rounded to five; a ring that arrives closed is the same area.
  assert.equal(write(from('area=-73.9876543,40.6712345;-73.97,40.68;-73.96,40.66')), '?type=rent&area=-73.98765,40.67123;-73.97,40.68;-73.96,40.66')
  assert.deepEqual(from(q + ';-73.98765,40.67123'), s)
  // What the map hands over (a closed ring, long numbers) is written the same way.
  const drawn = { type: 'Polygon', coordinates: [[[-73.9876543, 40.6712345], [-73.97, 40.68], [-73.96, 40.66], [-73.9876543, 40.6712345]]] }
  assert.equal(write(crit({}, [], { area: drawn })), '?type=rent&area=-73.98765,40.67123;-73.97,40.68;-73.96,40.66')
  // 3 to 60 corners.
  const ring = (n) => Array.from({ length: n }, (_, i) => `${(-74 + i / 1000).toFixed(3)},${(40.5 + (i % 7) / 100).toFixed(2)}`).join(';')
  assert.ok(from('area=' + ring(3)).area)
  assert.ok(from('area=' + ring(60)).area)
  assert.equal(from('area=' + ring(60)).area.coordinates[0].length, 61)
  assert.equal(from('area=' + ring(61)), null)
  assert.equal(from('area=' + ring(2)), null)
  // Anything off: the whole area is left out, the rest of the search is kept.
  for (const bad of ['', 'here', '-73.98,40.67', '-73.98,40.67;-73.97,40.68', '-73.98,40.67;x,y;-73.96,40.66', '-273.98,40.67;-73.97,40.68;-73.96,40.66', '-73.98,95;-73.97,40.68;-73.96,40.66', '-73.98 40.67;-73.97 40.68;-73.96 40.66']) {
    assert.equal(from('area=' + encodeURIComponent(bad)), null, bad)
    assert.deepEqual(from('type=sale&area=' + encodeURIComponent(bad)), want({ type: 'sale' }), bad)
  }
  for (const bad of [null, {}, { type: 'Point', coordinates: [1, 2] }, { type: 'Polygon', coordinates: [] }, { type: 'Polygon', coordinates: [[[1, 2], [3, 4]]] }, { type: 'Polygon', coordinates: [[[1, 'x'], [3, 4], [5, 6]]] }]) {
    assert.equal(write(crit({}, [], { area: bad })), '?type=rent', JSON.stringify(bad))
  }
})

test('searchToParams: type always, then the other names in order, each only when set', () => {
  assert.equal(write(null), '')
  assert.equal(searchToParams(undefined), '')
  assert.equal(write(crit()), '?type=rent')
  assert.equal(write(crit({ listing_type: 'sale' })), '?type=sale')
  const all = crit({
    price_min: '2000', price_max: '4500', beds_min: '1', beds_max: '2', baths_min: '1.5', sqft_min: '700', pets: ['none', 'allowed'],
    amenities: ['Washer/dryer', 'Doorman'], move_in: '2027-03-01', price_basis: 'net',
  }, [T, P], { area: { type: 'Polygon', coordinates: [[[-73.98, 40.67], [-73.97, 40.68], [-73.96, 40.66], [-73.98, 40.67]]] }, sort: 'price_asc' })
  const q = write(all)
  assert.equal(q, '?type=rent&hood=park-slope,tribeca&price_min=2000&price_max=4500&beds_min=1&beds_max=2&baths_min=1.5&sqft_min=700&pets=allowed,none&amenities=doorman,washer-dryer&move_in=2027-03-01&basis=net&area=-73.98,40.67;-73.97,40.68;-73.96,40.66&sort=price_asc')
  // The names appear in the order of the contract.
  const names = q.slice(1).split('&').map(p => p.split('=')[0])
  assert.deepEqual(names, SEARCH_PARAMS.filter(k => names.includes(k)))
  // A browser reads it back as the same search.
  assert.equal(write(from(q.slice(1))), q)
  // Several neighborhoods are written, A to Z, so the same picks always give the same address.
  assert.equal(write(crit({}, [T, P])), '?type=rent&hood=park-slope,tribeca')
  assert.equal(write(crit({}, [P, T])), '?type=rent&hood=park-slope,tribeca')
  // A neighborhood the list does not know is left out; a row with no slug is written by its id.
  assert.equal(write(crit({}, ['unknown'])), '?type=rent')
  assert.equal(write(crit({}, [T]), []), '?type=rent')
  assert.equal(write(crit({}, ['x1']), [{ id: 'x1', name: 'No slug', borough: 'Queens' }]), '?type=rent&hood=x1')
  // Never a strange value.
  for (const bad of ['abc', '-5', '0']) assert.equal(write(crit({ price_max: bad })), '?type=rent', bad)
  assert.equal(write(crit({ price_max: '12345678901' })), '?type=rent&price_max=2000000000', 'what the search itself uses: the ceiling')
  assert.equal(write(crit({ beds_min: '7' })), '?type=rent&beds_min=7')
  assert.equal(write(crit({ beds_min: '21' })), '?type=rent')
  assert.equal(write(crit({ beds_min: '1.5' })), '?type=rent')
  assert.equal(write(crit({ beds_min: '3', beds_max: '1' })), '?type=rent&beds_min=3')
  assert.equal(write(crit({ baths_min: '0.5' })), '?type=rent')
  assert.equal(write(crit({ baths_min: '1.2' })), '?type=rent')
  assert.equal(write(crit({ price_basis: 'net' })), '?type=rent', 'net with no price is not a search')
  assert.equal(write(crit({ listing_type: 'sale', price_max: '900000', price_basis: 'net' })), '?type=sale&price_max=900000')
  assert.equal(write(crit({}, [], { sort: 'newest' })), '?type=rent', 'the default sort is not written')
  assert.equal(write(crit({}, [], { sort: 'cheapest' })), '?type=rent')
  assert.equal(write(crit({ listing_type: 'sale' }, [], { sort: 'net_asc' })), '?type=sale', 'no net sort for Buy')
  for (const s of SORTS.filter(x => x.id !== 'newest')) assert.equal(write(crit({}, [], { sort: s.id })), '?type=rent&sort=' + s.id)
  // Never "/mo", never a dollar sign in the address.
  assert.doesNotMatch(write(crit({ price_max: '15000' })), /mo|\$/)
})

test('the older four-name addresses are still written byte for byte', () => {
  assert.equal(write(crit({ price_max: '6000', beds_min: '2' }, [T])), '?type=rent&hood=tribeca&price_max=6000&beds_min=2')
  assert.equal(write(crit({ beds_min: '0' })), '?type=rent&beds_min=0')
  for (const q of [
    '?type=rent', '?type=sale',
    '?type=rent&hood=tribeca&price_max=6000&beds_min=2',
    '?type=rent&beds_min=0', '?type=rent&price_max=3000',
    '?type=sale&hood=park-slope&price_max=1500000',
    '?type=sale&hood=tribeca', '?type=rent&hood=park-slope&beds_min=4',
  ]) {
    assert.equal(write(from(q.slice(1))), q, q)
    assert.deepEqual(from(write(from(q.slice(1))).slice(1)), from(q.slice(1)), q)
    // And with the full list, where each borough holds more than one neighborhood.
    assert.equal(write(from(q.slice(1), LIST), LIST), q, q + ' (full list)')
  }
  // Addresses that are valid but not in the written form come back tidy.
  assert.equal(write(from('type=rent&hood=&price_max=&beds_min=')), '?type=rent')
  assert.equal(write(from('hood=' + T)), '?type=rent&hood=tribeca')
  assert.equal(write(from('beds_min=2&price_max=4000&type=sale')), '?type=sale&price_max=4000&beds_min=2')
  assert.equal(write(from('sort=price_desc&hood=tribeca,park-slope&beds_max=3')), '?type=rent&hood=park-slope,tribeca&beds_max=3&sort=price_desc')
})

test('there and back for every name: what a search writes reads as the same search', () => {
  const searches = [
    crit({ price_min: '1' }), crit({ price_min: '2000', price_max: '2000000000' }),
    crit({ beds_min: '0', beds_max: '0' }), crit({ beds_min: '1', beds_max: '20' }), crit({ beds_max: '0' }),
    crit({ baths_min: '1' }), crit({ baths_min: '2.5' }), crit({ baths_min: '20' }),
    crit({ sqft_min: '1' }), crit({ sqft_min: '999999' }),
    crit({ pets: ['allowed', 'cats_only', 'none'] }), crit({ amenities: [...AMENITY_OPTIONS] }),
    crit({ move_in: '2028-02-29' }), crit({ price_max: '4500', price_basis: 'net' }),
    crit({ listing_type: 'sale', price_min: '500000', beds_min: '2' }, [P, G, S, T], { sort: 'sqft_desc' }),
  ]
  for (const c of searches) {
    const q = write(c, LIST)
    const back = from(q.slice(1), LIST)
    assert.deepEqual(back.filters, normalizeFilters(c.filters), q)
    assert.deepEqual([...back.neighborhoodIds].sort(), [...c.neighborhoodIds].sort(), q)
    assert.equal(back.sort, c.sort || null, q)
    assert.equal(write(back, LIST), q, q)
  }
})

test('browsePath: the way back to a search, plain /feed when nothing was chosen, and the map view', () => {
  // Nothing chosen (Rent, and none of the other names): no search in the
  // address. A search in the address replaces a renter's remembered search
  // (init() in Feed.jsx), so a renter who signs in from an untouched Browse
  // must come back to plain /feed and keep what they had.
  assert.equal(browsePath(crit()), '/feed')
  assert.equal(browsePath(null, HOODS), '/feed')
  assert.equal(browsePath(undefined), '/feed')
  assert.equal(searchFromParams(new URLSearchParams(browsePath(crit(), HOODS).split('?')[1] || ''), HOODS), null, 'and Browse reads it as "no search asked for"')
  assert.equal(browsePath(crit({}, [], { sort: 'newest' }), HOODS), '/feed')
  // Anything the person did choose is carried, every filter included.
  assert.equal(browsePath(crit({ listing_type: 'sale' }), HOODS), '/feed?type=sale')
  assert.equal(browsePath(crit({ price_max: '6000', beds_min: '2' }, [T]), HOODS), '/feed?type=rent&hood=tribeca&price_max=6000&beds_min=2')
  assert.equal(browsePath(crit({ beds_min: '0' }), HOODS), '/feed?type=rent&beds_min=0')
  assert.equal(browsePath(crit({}, [P]), HOODS), '/feed?type=rent&hood=park-slope')
  assert.equal(browsePath(crit({ baths_min: '2', pets: ['allowed'] }, [T, P]), HOODS), '/feed?type=rent&hood=park-slope,tribeca&baths_min=2&pets=allowed')
  assert.equal(browsePath(crit({}, [], { sort: 'price_asc' }), HOODS), '/feed?type=rent&sort=price_asc')
  // The view is not part of the search.
  assert.equal(browsePath(crit(), HOODS, { map: true }), '/feed?map=1')
  assert.equal(browsePath(null, HOODS, { map: true }), '/feed?map=1')
  assert.equal(browsePath(crit({ listing_type: 'sale' }), HOODS, { map: true }), '/feed?type=sale&map=1')
  assert.equal(browsePath(crit({ beds_min: '2' }, [T]), HOODS, { map: false }), '/feed?type=rent&hood=tribeca&beds_min=2')
  assert.equal(browsePath(crit({ beds_min: '2' }), HOODS, {}), '/feed?type=rent&beds_min=2')
  // Always a path on this site that the sign-in pages will accept.
  for (const c of [null, crit(), crit({ price_max: '3000' }), crit({ amenities: ['Washer/dryer'], move_in: '2027-03-01' }, [T, P])]) {
    assert.match(browsePath(c, HOODS), /^\/feed(\?type=(rent|sale)(&[a-z_]+=[A-Za-z0-9%.,;_-]+)*)?$/)
  }
})

test('sameSearchAddress: the same search, whatever the order of the names; the map is ignored', () => {
  const same = (q, c, list = LIST) => sameSearchAddress(new URLSearchParams(q), c, list)
  const c = crit({ price_max: '4500', beds_min: '1', beds_max: '2' }, [T, P])
  assert.equal(same('type=rent&hood=park-slope,tribeca&price_max=4500&beds_min=1&beds_max=2', c), true)
  assert.equal(same('beds_max=2&beds_min=1&hood=tribeca,park-slope&price_max=4500', c), true, 'another order, no type')
  assert.equal(same('type=rent&hood=park-slope,tribeca&price_max=4500&beds_min=1&beds_max=2&map=1', c), true, 'map is the view')
  assert.equal(same('type=rent&hood=park-slope,tribeca&price_max=4500&beds_min=1', c), false)
  assert.equal(same('type=sale&hood=park-slope,tribeca&price_max=4500&beds_min=1&beds_max=2', c), false)
  assert.equal(same('type=rent&hood=tribeca&price_max=4500&beds_min=1&beds_max=2', c), false)
  // A borough written as a name or as its neighborhoods.
  const bk = crit({}, [P, G, S])
  assert.equal(same('boro=brooklyn', bk), true)
  assert.equal(same('hood=sunset-park,gowanus,park-slope', bk), true)
  assert.equal(same('hood=gowanus,park-slope', bk), false)
  // No search in the address equals the empty Rent search, and nothing else.
  assert.equal(same('', crit()), true)
  assert.equal(same('map=1', crit()), true)
  assert.equal(same('type=rent', crit()), true)
  assert.equal(same('', null), true)
  assert.equal(same('', crit({ beds_min: '1' })), false)
  assert.equal(same('', crit({ listing_type: 'sale' })), false)
  assert.equal(same('saved=abc', crit()), true)
  // The sort is part of it; the default sort is the same as none.
  assert.equal(same('type=rent&sort=price_asc', crit({}, [], { sort: 'price_asc' })), true)
  assert.equal(same('type=rent', crit({}, [], { sort: 'newest' })), true)
  assert.equal(same('type=rent', crit({}, [], { sort: 'price_asc' })), false)
  // The drawn area.
  const area = { type: 'Polygon', coordinates: [[[-73.98, 40.67], [-73.97, 40.68], [-73.96, 40.66], [-73.98, 40.67]]] }
  assert.equal(same('area=-73.98,40.67;-73.97,40.68;-73.96,40.66', crit({}, [], { area })), true)
  assert.equal(same('', crit({}, [], { area })), false)
})

// ---------------------------------------------------------------- the heading and the map line

test('placeLabel: where the search looks, never overstated', () => {
  assert.equal(placeLabel([], LIST, null), 'New York City')
  assert.equal(placeLabel(null, LIST), 'New York City')
  assert.equal(placeLabel([P], LIST), 'Park Slope')
  assert.equal(placeLabel([P, G], LIST), 'Park Slope and Gowanus')
  assert.equal(placeLabel([P, G, S], LIST), 'Brooklyn', 'exactly the whole of one borough')
  assert.equal(placeLabel([S, P, G], LIST), 'Brooklyn')
  assert.equal(placeLabel([P, G, S, A, L], LIST), 'Brooklyn and Queens', 'whole boroughs only')
  assert.equal(placeLabel([T, CH, P, G, S, A, L], LIST), 'Manhattan, Brooklyn and Queens')
  assert.equal(placeLabel([T, CH], LIST), 'Manhattan', 'two neighborhoods that are a whole borough')
  assert.equal(placeLabel([P, G, T], LIST), '3 neighborhoods', 'never the borough: that would overstate it')
  assert.equal(placeLabel([P, G, S, T], LIST), '4 neighborhoods', 'a whole borough and one more')
  assert.equal(placeLabel(['bx'], LIST), 'Parkchester', 'one neighborhood is its name, even alone in its borough')
  assert.equal(placeLabel([P, P], LIST), 'Park Slope')
  // A drawn area.
  const area = { type: 'Polygon', coordinates: [] }
  assert.equal(placeLabel([], LIST, area), 'your drawn area')
  assert.equal(placeLabel([P], LIST, area), 'the places you picked')
  // The list did not load: a count, never a wrong name.
  assert.equal(placeLabel([P], []), '1 neighborhood')
  assert.equal(placeLabel([P, G], []), '2 neighborhoods')
  assert.equal(placeLabel([P, 'gone'], LIST), '2 neighborhoods')
})

test('resultsHeading: the count when it is known, never a guessed number', () => {
  assert.equal(resultsHeading(214, 'rent', 'Brooklyn'), '214 Cunas for rent in Brooklyn')
  assert.equal(resultsHeading(1, 'sale', 'Park Slope'), '1 Cuna for sale in Park Slope')
  assert.equal(resultsHeading(0, 'rent', 'Park Slope'), '0 Cunas for rent in Park Slope')
  assert.equal(resultsHeading(1240, 'rent', 'New York City'), '1,240 Cunas for rent in New York City')
  assert.equal(resultsHeading(null, 'rent', 'Brooklyn'), 'Cunas for rent in Brooklyn')
  assert.equal(resultsHeading(undefined, 'sale', 'Brooklyn'), 'Cunas for sale in Brooklyn')
  assert.equal(resultsHeading(NaN, 'rent', 'Brooklyn'), 'Cunas for rent in Brooklyn')
  assert.equal(resultsHeading(-1, 'rent', 'Brooklyn'), 'Cunas for rent in Brooklyn')
  assert.equal(resultsHeading(12, 'rent', 'your drawn area'), '12 Cunas for rent in your drawn area')
  assert.equal(resultsHeading(12, 'rent', '3 neighborhoods'), '12 Cunas for rent in 3 neighborhoods')
  assert.equal(resultsHeading(5, 'rent'), '5 Cunas for rent in New York City')
  assert.equal(resultsHeading(3, 'rent', placeLabel([P, G], LIST)), '3 Cunas for rent in Park Slope and Gowanus')
  for (const line of [resultsHeading(2, 'rent', 'Brooklyn'), resultsHeading(null, 'sale', 'Queens')]) assert.doesNotMatch(line, /[—–]|listing|home/i)
})

test('mapPinNote: the three older lines are unchanged without a total', () => {
  assert.equal(mapPinNote(0, 500), 'No Cunas on the map yet')
  assert.equal(mapPinNote(1, 500), '1 Cuna on the map')
  assert.equal(mapPinNote(180, 500), '180 Cunas on the map')
  assert.equal(mapPinNote(500, 500), 'Showing 500 Cunas on the map. Narrow your search to see them all.')
  assert.equal(mapPinNote(497, 500, 500), 'Showing 497 Cunas on the map. Narrow your search to see them all.')
  assert.equal(mapPinNote(490, 500, 495), '490 Cunas on the map')
  for (const none of [null, undefined, '']) {
    assert.equal(mapPinNote(180, 500, 180, none), '180 Cunas on the map')
    assert.equal(mapPinNote(500, 500, 500, none, { area: true }), 'Showing 500 Cunas on the map. Narrow your search to see them all.')
  }
})

test('mapPinNote: with the database total it says how much of the search the map shows', () => {
  assert.equal(mapPinNote(180, 500, 180, 214), 'Showing 180 of 214 Cunas')
  assert.equal(mapPinNote(1, 500, 1, 1), 'Showing 1 of 1 Cuna')
  assert.equal(mapPinNote(1, 500, 1, 2), 'Showing 1 of 2 Cunas')
  assert.equal(mapPinNote(214, 500, 214, 214), 'Showing 214 of 214 Cunas')
  assert.equal(mapPinNote(12, 500, 12, 14, { area: true }), 'Showing 12 of 14 Cunas in your area')
  assert.equal(mapPinNote(500, 500, 500, 1240), 'Showing 500 of 1,240 Cunas. Narrow your search to see the rest.')
  assert.equal(mapPinNote(497, 500, 500, 1240), 'Showing 497 of 1,240 Cunas. Narrow your search to see the rest.')
  assert.equal(mapPinNote(500, 500, 500, 1240, { area: true }), 'Showing 500 of 1,240 Cunas. Narrow your search to see the rest.')
  assert.equal(mapPinNote(500, 500, 500, 500), 'Showing 500 of 500 Cunas', 'nothing is left to narrow to')
  assert.equal(mapPinNote(0, 500, 0, 214), 'No Cunas on the map yet')
  // A total below what is on the map is a race: treated as not known.
  assert.equal(mapPinNote(180, 500, 180, 150), '180 Cunas on the map')
  assert.equal(mapPinNote(180, 500, 180, NaN), '180 Cunas on the map')
  for (const line of [mapPinNote(180, 500, 180, 214), mapPinNote(500, 500, 500, 1240), mapPinNote(12, 500, 12, 14, { area: true })]) assert.doesNotMatch(line, /[—–]/)
})

// ---------------------------------------------------------------- boroughs and districts

test('the borough tabs, in the work order\'s order, and their address names', () => {
  assert.deepEqual(BOROUGH_TABS, ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'])
  assert.deepEqual(BOROUGH_TABS.map(boroughSlug), ['manhattan', 'bronx', 'brooklyn', 'queens', 'staten-island'])
  for (const b of BOROUGH_TABS) assert.equal(boroughFromSlug(boroughSlug(b)), b)
  assert.equal(boroughFromSlug('jersey'), null)
  assert.equal(boroughFromSlug('Brooklyn'), null)
  assert.equal(boroughFromSlug(''), null)
  // areas.js keeps its own, older order for the Profile picker.
  assert.match(read('src/lib/areas.js'), /export const BOROUGHS = \['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'\]/)
})

test('the 59 district names and the 14 hand-placed areas are all there', () => {
  const codes = Object.keys(DISTRICT_NAMES)
  assert.equal(codes.length, 59)
  const per = (letters) => codes.filter(c => c.startsWith(letters)).length
  assert.deepEqual([per('MN'), per('BX'), per('BK'), per('QN'), per('SI')], [12, 12, 18, 14, 3])
  for (const c of codes) assert.match(c, /^(MN|BX|BK|QN|SI)\d\d$/)
  for (const name of Object.values(DISTRICT_NAMES)) { assert.ok(name && name.trim() === name); assert.doesNotMatch(name, /[—–]|\(CD/) }
  assert.equal(DISTRICT_NAMES.BK06, 'Park Slope-Carroll Gardens')
  assert.equal(DISTRICT_NAMES.MN04, "Chelsea-Hell's Kitchen")
  assert.equal(DISTRICT_NAMES.QN14, 'The Rockaways')
  assert.equal(DISTRICT_NAMES.SI03, 'South Shore')
  assert.deepEqual(CUSTOM_DISTRICTS, {
    'carroll-gardens': 'BK06', 'cobble-hill': 'BK06', gowanus: 'BK06', dumbo: 'BK02', 'downtown-brooklyn': 'BK02',
    'flatbush-ditmas-park': 'BK14', williamsburg: 'BK01', 'long-island-city': 'QN02', astoria: 'QN01', chelsea: 'MN04',
    'murray-hill': 'MN06', 'financial-district': 'MN01', 'upper-east-side': 'MN08', harlem: 'MN10',
  })
  assert.equal(Object.keys(CUSTOM_DISTRICTS).length, 14)
  for (const d of Object.values(CUSTOM_DISTRICTS)) assert.ok(DISTRICT_NAMES[d], d)
})

// Brooklyn: two city rows in BK06, one in BK07, Cuna's own Gowanus (no city code), and one the city gave no district.
const BK = [
  { id: 'ps', slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'rh', slug: 'red-hook', name: 'Red Hook', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'sp', slug: 'sunset-park-west', name: 'Sunset Park (West)', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'gw', slug: 'gowanus', name: 'Gowanus', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'zz', slug: 'somewhere', name: 'Somewhere', borough: 'Brooklyn', kind: 'neighborhood' },
]
const QN = [
  { id: 'as', slug: 'astoria', name: 'Astoria', borough: 'Queens', kind: 'neighborhood' },
  { id: 'st', slug: 'steinway', name: 'Steinway', borough: 'Queens', kind: 'neighborhood' },
]
const MN = [{ id: 'tb', slug: 'tribeca-civic-center', name: 'Tribeca-Civic Center', borough: 'Manhattan', kind: 'neighborhood' }]
const CODES = { ps: 'BK0602', rh: 'BK0601', sp: 'BK0702', st: 'QN0101', tb: 'MN0101' }

test('districtOf: the first four characters of the city code, or the hand-placed district', () => {
  assert.equal(districtOf(BK[0], CODES), 'BK06')
  assert.equal(districtOf(BK[2], CODES), 'BK07')
  assert.equal(districtOf(BK[3], CODES), 'BK06', 'Gowanus has no city code and is placed by its slug')
  assert.equal(districtOf(BK[3], null), 'BK06')
  assert.equal(districtOf(BK[4], CODES), null, 'no code and not one of the 14')
  assert.equal(districtOf(QN[0], CODES), 'QN01')
  // The two letters must belong to the row's borough.
  assert.equal(districtOf(BK[0], { ps: 'QN0101' }), null, 'a wrong-borough code is ignored')
  assert.equal(districtOf({ id: 'x', slug: 'astoria', name: 'Astoria', borough: 'Brooklyn' }, null), null)
  // A code with no name (a park, an airport) gives no district.
  assert.equal(districtOf(BK[0], { ps: 'BK5591' }), null)
  assert.equal(districtOf(BK[0], { ps: 'BK' }), null)
  assert.equal(districtOf(BK[0], { ps: 42 }), null)
  assert.equal(districtOf(null, CODES), null)
})

test('groupAreas: with codes, districts A to Z and "Other areas" last', () => {
  const out = groupAreas([...QN, ...BK, ...MN], CODES)
  assert.deepEqual(out.map(b => b.borough), ['Manhattan', 'Brooklyn', 'Queens'], 'in the tab order, empty boroughs dropped')
  assert.deepEqual(out.map(b => b.slug), ['manhattan', 'brooklyn', 'queens'])
  const bk = out[1]
  assert.equal(bk.grouped, true)
  assert.deepEqual(bk.ids, ['gw', 'ps', 'rh', 'zz', 'sp'], 'every id, A to Z by name')
  assert.deepEqual(bk.groups.map(g => [g.key, g.label]), [['BK06', 'Park Slope-Carroll Gardens'], ['BK07', 'Sunset Park-Windsor Terrace'], ['other', 'Other areas']])
  assert.deepEqual(bk.groups[0].areas.map(a => a.name), ['Gowanus', 'Park Slope', 'Red Hook'])
  assert.deepEqual(bk.groups[0].ids, ['gw', 'ps', 'rh'])
  assert.deepEqual(bk.groups[2].ids, ['zz'])
  assert.equal(bk.groups[0].areas[1], BK[0], 'the same row objects')
  assert.deepEqual(out[2].groups.map(g => g.label), ['Astoria-Queensbridge'])
  assert.deepEqual(out[2].groups[0].areas.map(a => a.name), ['Astoria', 'Steinway'])
  assert.deepEqual(out[0].groups.map(g => g.key), ['MN01'])
  // Every id is in exactly one group.
  for (const b of out) assert.deepEqual(b.groups.flatMap(g => g.ids).sort(), [...b.ids].sort())
})

test('groupAreas: the automatic fallback is one A to Z list per borough', () => {
  // No codes at all (the extra column could not be read).
  const flat = groupAreas([...QN, ...BK], null)
  assert.deepEqual(flat.map(b => [b.borough, b.grouped, b.groups.length]), [['Brooklyn', false, 1], ['Queens', false, 1]])
  assert.deepEqual(flat[0].groups[0], { key: 'all', label: null, ids: flat[0].ids, areas: flat[0].groups[0].areas })
  assert.deepEqual(flat[0].groups[0].areas.map(a => a.name), ['Gowanus', 'Park Slope', 'Red Hook', 'Somewhere', 'Sunset Park (West)'])
  assert.equal(groupAreas([...QN, ...BK], undefined)[0].grouped, false)
  // Fewer than half of a borough's rows get a district: that borough is flat, the others are not.
  const few = groupAreas([...BK, ...QN], { rh: 'BK0601', st: 'QN0101' })
  assert.deepEqual(few.map(b => [b.borough, b.grouped]), [['Brooklyn', false], ['Queens', true]], 'Brooklyn has 2 of 5, Queens 2 of 2')
  const bkFew = groupAreas(BK, { ps: 'BK0602' })
  assert.equal(bkFew[0].grouped, false, '2 of 5 (Park Slope and hand-placed Gowanus) is fewer than half')
  assert.equal(bkFew[0].groups.length, 1)
  const bkHalf = groupAreas(BK, { ps: 'BK0602', rh: 'BK0601' })
  assert.equal(bkHalf[0].grouped, true, '3 of 5')
  // A wrong-borough code does not count toward the half.
  assert.equal(groupAreas(BK, { ps: 'QN0101', rh: 'QN0101', sp: 'QN0101' })[0].grouped, false)
  // Exactly half counts as grouped.
  assert.equal(groupAreas(QN, {})[0].grouped, true, 'Astoria is hand-placed: 1 of 2')
  // Nothing to draw.
  assert.deepEqual(groupAreas([], CODES), [])
  assert.deepEqual(groupAreas(null, CODES), [])
  // Parks and the like are never in the list; a borough that is not one of the five is not a tab.
  const odd = groupAreas([...QN, { id: 'pk', slug: 'a-park', name: 'A Park', borough: 'Queens', kind: 'park' }, { id: 'nj', slug: 'hoboken', name: 'Hoboken', borough: 'New Jersey', kind: 'neighborhood' }], null)
  assert.deepEqual(odd.map(b => b.borough), ['Queens'])
  assert.deepEqual(odd[0].ids, ['as', 'st'])
})

test('pickState and toggleIds: the checkbox over a group', () => {
  assert.equal(pickState(['a', 'b'], ['a', 'b']), 'all')
  assert.equal(pickState(['a', 'b', 'c'], ['a', 'b']), 'all')
  assert.equal(pickState(['a'], ['a', 'b']), 'some')
  assert.equal(pickState(['c'], ['a', 'b']), 'none')
  assert.equal(pickState([], ['a', 'b']), 'none')
  assert.equal(pickState(['a'], []), 'none')
  assert.equal(pickState(null, null), 'none')
  const ids = ['x', 'a']
  assert.deepEqual(toggleIds(ids, ['a', 'b', 'c'], true), ['x', 'a', 'b', 'c'], 'order kept, no repeats')
  assert.deepEqual(toggleIds(ids, ['a', 'b'], false), ['x'])
  assert.deepEqual(toggleIds(ids, [], true), ['x', 'a'])
  assert.deepEqual(toggleIds(['a', 'a', 'b'], ['c'], true), ['a', 'b', 'c'])
  assert.deepEqual(toggleIds(null, ['a'], true), ['a'])
  assert.notEqual(toggleIds(ids, [], true), ids, 'a new array')
  assert.deepEqual(ids, ['x', 'a'], 'the one passed in is not changed')
})

test('selectionChips: a whole borough is ONE entry, "All Brooklyn"', () => {
  assert.deepEqual(selectionChips([], LIST), [])
  assert.deepEqual(selectionChips([P], LIST), [{ key: P, label: 'Park Slope', ids: [P] }])
  assert.deepEqual(selectionChips([G, P], LIST), [{ key: G, label: 'Gowanus', ids: [G] }, { key: P, label: 'Park Slope', ids: [P] }], 'the order they were picked in')
  assert.deepEqual(selectionChips([S, P, G], LIST), [{ key: 'boro:brooklyn', label: 'All Brooklyn', ids: [P, G, S] }])
  assert.deepEqual(selectionChips([T, A, L, P, G, S], LIST).map(c => c.label), ['All Brooklyn', 'All Queens', 'Tribeca'])
  assert.deepEqual(selectionChips(['bx'], LIST), [{ key: 'bx', label: 'Parkchester', ids: ['bx'] }], 'one neighborhood is never "All"')
  assert.deepEqual(selectionChips([P, 'gone'], LIST).map(c => c.label), ['Park Slope'], 'an id the list does not know is left out')
  assert.deepEqual(selectionChips([P], null), [])
  // The same rule as the address and the heading.
  assert.equal(searchToParams(crit({}, [S, P, G]), LIST), '?type=rent&boro=brooklyn')
  assert.equal(placeLabel([S, P, G], LIST), 'Brooklyn')
})

test('findAreas with boroughs: whole boroughs first, and nothing changes without the option', () => {
  const names = (rows) => rows.map(r => r.name)
  assert.deepEqual(names(findAreas(LIST, 'bro', { boroughs: true })), ['All Brooklyn', 'All Bronx'], 'in the order the boroughs first appear in the list')
  assert.deepEqual(findAreas(LIST, 'brook', { boroughs: true }), [
    { id: 'boro:brooklyn', slug: 'brooklyn', name: 'All Brooklyn', borough: 'Brooklyn', whole: true, ids: [P, G, S] },
  ])
  assert.deepEqual(names(findAreas(LIST, 'all bro', { boroughs: true })), ['All Brooklyn', 'All Bronx'])
  assert.deepEqual(names(findAreas(LIST, 'All Queens', { boroughs: true })), ['All Queens'])
  assert.deepEqual(names(findAreas(LIST, 'all', { boroughs: true })), ['All Manhattan', 'All Brooklyn', 'All Queens', 'All Bronx'])
  // A borough and the neighborhoods that match the same text.
  assert.deepEqual(names(findAreas(LIST, 'park', { boroughs: true })), ['Park Slope', 'Parkchester', 'Sunset Park'])
  const withHood = [...LIST, { id: 'qv', slug: 'queens-village', name: 'Queens Village', borough: 'Queens', kind: 'neighborhood' }]
  assert.deepEqual(names(findAreas(withHood, 'queens', { boroughs: true })), ['All Queens', 'Queens Village'])
  assert.deepEqual(findAreas(withHood, 'queens', { boroughs: true })[0].ids, [A, L, 'qv'])
  // They count toward the limit.
  assert.deepEqual(names(findAreas(withHood, 'queens', { boroughs: true, limit: 1 })), ['All Queens'])
  assert.deepEqual(names(findAreas(LIST, 'b', { boroughs: true, limit: 1 })), ['All Brooklyn'])
  assert.deepEqual(names(findAreas([{ id: 1, slug: 's', name: 'St. George', borough: 'Staten Island' }], 'staten', { boroughs: true })), ['All Staten Island'])
  assert.equal(findAreas([{ id: 1, slug: 's', name: 'St. George', borough: 'Staten Island' }], 'staten', { boroughs: true })[0].slug, 'staten-island')
  // Without the option (the header's quick search): exactly what it was.
  for (const text of ['bro', 'brook', 'all', 'queens', 'park', 'a']) {
    assert.deepEqual(findAreas(withHood, text), findAreas(withHood, text, { boroughs: false }))
    assert.ok(findAreas(withHood, text).every(r => !r.whole), text)
  }
  assert.deepEqual(names(findAreas(withHood, 'queens')), ['Queens Village'])
  assert.deepEqual(findAreas(LIST, '', { boroughs: true }), [])
})

// ---------------------------------------------------------------- the two files stay pure

test('the pure files import nothing, so they run anywhere', () => {
  for (const f of ['src/lib/searchFilters.js', 'src/lib/areaGroups.js', 'src/lib/areaMatch.js']) {
    assert.doesNotMatch(read(f), /^\s*import\s/m, f)
    assert.doesNotMatch(read(f), /import\.meta|window\.|document\.|localStorage|sessionStorage|fetch\(/, f)
  }
})
