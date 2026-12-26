import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { ASK_CUNA_LABEL, ASK_CUNA_AREA_NOTE, askCunaAsk, otherSitesAsk, EMPTY_FILTERS } from '../src/lib/searchFilters.js'
import { scanDescription } from '../src/lib/fairHousing.js'

// "Ask Cuna about this search": the search on screen as the person's own
// first message to Ask Cuna, about Cuna's own places. One label, one
// sentence builder, the same words as "Look on other sites too".
// npm run test:listings

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

test('askCunaAsk: the label, the note, and one plain sentence about the search', () => {
  assert.equal(ASK_CUNA_LABEL, 'Ask Cuna about this search')
  assert.equal(ASK_CUNA_AREA_NOTE, 'Ask Cuna cannot use a drawn area. It asks about the rest of this search.')
  assert.equal(askCunaAsk(EMPTY_FILTERS), 'Show me Cunas for rent in New York City.')
  assert.equal(askCunaAsk(), 'Show me Cunas for rent in New York City.')
  assert.equal(askCunaAsk({ beds_min: '2', beds_max: '2', price_max: '4500' }, ['Park Slope']), 'Show me 2 bedroom Cunas for rent in Park Slope, up to $4,500.')
  assert.equal(
    askCunaAsk({ listing_type: 'sale', beds_min: '3', price_min: '1000000', price_max: '2000000', baths_min: '2', amenities: ['Doorman'] }, ['Tribeca', 'SoHo']),
    'Show me 3+ bedroom Cunas for sale in Tribeca or SoHo, $1,000,000 to $2,000,000, 2+ baths, with doorman.',
  )
  assert.equal(askCunaAsk({ beds_min: '0', pets: ['allowed'] }, ['Astoria']), 'Show me studio or larger Cunas for rent in Astoria, pets allowed.')
  // Filters as a saved search stores them (numbers) read the same.
  assert.equal(askCunaAsk({ beds_min: 2, beds_max: 2, price_max: 4500 }, ['Park Slope']), 'Show me 2 bedroom Cunas for rent in Park Slope, up to $4,500.')
})

test('askCunaAsk: rent unless it says sale; many names; the rest of the search', () => {
  // Anything that is not 'sale' reads "for rent".
  for (const type of ['rent', '', 'buy', 'SALE', null, undefined, 7]) {
    assert.equal(askCunaAsk({ listing_type: type }), 'Show me Cunas for rent in New York City.')
  }
  assert.equal(askCunaAsk({ listing_type: 'sale' }), 'Show me Cunas for sale in New York City.')
  // Names beyond three become "or N more", as in otherSitesAsk.
  assert.equal(askCunaAsk({}, ['A', 'B', 'C', 'D', 'E']), 'Show me Cunas for rent in A, B, C or 2 more.')
  assert.equal(askCunaAsk({}, ['A', 'B', 'C']), 'Show me Cunas for rent in A, B or C.')
  // Empty or odd names are left out; unknown amenities and pets are dropped.
  assert.equal(askCunaAsk({ amenities: ['Nope'], pets: ['x'] }, ['', null, ' Astoria ']), 'Show me Cunas for rent in Astoria.')
  // Every piece after the comma, in the order of the other sentence.
  assert.equal(
    askCunaAsk({ beds_min: '1', beds_max: '2', price_min: '3000', price_max: '5000', price_basis: 'net', baths_min: '1.5', sqft_min: '1200', move_in: '1999-03-01', pets: ['cats_only', 'none'], amenities: ['Doorman', 'Elevator'] }, ['West Village']),
    'Show me 1 to 2 bedroom Cunas for rent in West Village, $3,000 to $5,000 net effective, 1.5+ baths, 1,200+ sq ft, available by Mar 1, 1999, cats only, no pets, with doorman, elevator.',
  )
  assert.equal(askCunaAsk({ beds_max: '0' }), 'Show me studio Cunas for rent in New York City.')
  assert.equal(askCunaAsk({ beds_max: '2' }), 'Show me up to 2 bedroom Cunas for rent in New York City.')
  // Net effective means nothing for a sale.
  assert.equal(askCunaAsk({ listing_type: 'sale', price_min: '1500000', price_basis: 'net' }), 'Show me Cunas for sale in New York City, $1,500,000 or more.')
})

test('one way to put a search into words: both sentences share the place and the list after the comma', () => {
  const cases = [
    [EMPTY_FILTERS, []],
    [{ beds_min: '2', price_max: '8000' }, ['Tribeca']],
    [{ beds_min: '0', price_min: '3000', price_max: '5000', price_basis: 'net' }, ['West Village', 'SoHo']],
    [{ listing_type: 'sale', beds_min: '3', price_min: '1500000', price_basis: 'net' }, ['Brooklyn Heights']],
    [{ baths_min: '2', sqft_min: '1200', pets: ['allowed'], amenities: ['Doorman', 'Elevator'] }, ['A', 'B', 'C', 'D', 'E']],
  ]
  for (const [filters, names] of cases) {
    const ask = askCunaAsk(filters, names), other = otherSitesAsk(filters, names)
    assert.equal(ask.slice(ask.indexOf(' in ')), other.slice(other.indexOf(' in ')))
    assert.ok(ask.startsWith('Show me '))
    assert.ok(other.startsWith('Search other sites for '))
  }
  // The other sentence still reads exactly as it did (tests/listings-bridge.test.mjs pins the rest).
  assert.equal(otherSitesAsk({ beds_min: '2', price_max: '8000' }, ['Tribeca']), 'Search other sites for 2+ bedroom rentals in Tribeca, up to $8,000.')
  assert.equal(otherSitesAsk({ listing_type: 'sale' }), 'Search other sites for homes for sale in New York City.')
})

test('askCunaAsk: facts about the place only, short, no em dash, never calls Cuna an agent', () => {
  const samples = [
    askCunaAsk(EMPTY_FILTERS),
    askCunaAsk({ beds_min: '2', beds_max: '2', price_max: '4500' }, ['Park Slope']),
    askCunaAsk({ listing_type: 'sale', beds_min: '3', price_min: '1000000', price_max: '2000000', baths_min: '2', amenities: ['Doorman'] }, ['Tribeca', 'SoHo']),
    askCunaAsk({ beds_min: '0', pets: ['allowed'] }, ['Astoria']),
    askCunaAsk({ listing_type: 'sale', beds_min: '4', price_max: '10000000', amenities: ['Doorman', 'Gym', 'Roof deck'], pets: ['cats_only'], move_in: '2027-02-01' }, ['Tribeca', 'SoHo', 'Chelsea', 'Harlem']),
    ASK_CUNA_LABEL, ASK_CUNA_AREA_NOTE,
  ]
  for (const s of samples) {
    assert.ok(s.length < 400, s)
    assert.ok(!/[—–]/.test(s), s)
    assert.ok(!/\bagent\b|\bbroker\b|\blisting/i.test(s), s)
    const scan = scanDescription(s)
    assert.equal(scan.blocked.length + scan.flagged.length, 0, s)
  }
})

test('searchFilters.js stays pure, and the sentence has one home', () => {
  const src = read('src/lib/searchFilters.js')
  assert.doesNotMatch(src, /^import /m)
  assert.doesNotMatch(src, /\brequire\(|import\(|import\.meta/)
  assert.equal((src.match(/^function askPieces\(filters, names\) \{$/gm) || []).length, 1)
  assert.equal((src.match(/= askPieces\(filters, names\)/g) || []).length, 2, 'both sentences are built from the same pieces')
  assert.equal((src.match(/Ask Cuna about this search'/g) || []).length, 1, 'the label is written once')
  // Pages keep importing from '../lib/search', which hands on everything here.
  assert.match(read('src/lib/search.js'), /export \* from '\.\/searchFilters\.js'/)
})
