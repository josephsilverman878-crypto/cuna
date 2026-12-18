import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { OTHER_SITES_LABEL, OTHER_SITES_EMPTY_LABEL, OTHER_SITES_BUSY, otherSitesAsk, EMPTY_FILTERS } from '../src/lib/searchFilters.js'
import { scanDescription } from '../src/lib/fairHousing.js'

// "Look on other sites too": the bridge from an empty Browse (and the end
// of the list) to Ask Cuna's web search. npm run test:listings

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

test('otherSitesAsk: one plain sentence about the search on screen', () => {
  assert.equal(OTHER_SITES_LABEL, 'Look on other sites too')
  assert.equal(OTHER_SITES_EMPTY_LABEL, 'Look on other sites')
  assert.equal(OTHER_SITES_BUSY, 'Cuna is still answering. Try again in a moment.')
  assert.equal(otherSitesAsk(EMPTY_FILTERS), 'Search other sites for rentals in New York City.')
  assert.equal(otherSitesAsk(), 'Search other sites for rentals in New York City.')
  assert.equal(otherSitesAsk({ listing_type: 'sale' }), 'Search other sites for homes for sale in New York City.')
  assert.equal(
    otherSitesAsk({ beds_min: '2', price_max: '8000' }, ['Tribeca']),
    'Search other sites for 2+ bedroom rentals in Tribeca, up to $8,000.',
  )
  assert.equal(
    otherSitesAsk({ beds_min: '0', price_min: '3000', price_max: '5000', price_basis: 'net' }, ['West Village', 'SoHo']),
    'Search other sites for studio or larger rentals in West Village or SoHo, $3,000 to $5,000 net effective.',
  )
  // Net effective means nothing for a sale.
  assert.equal(
    otherSitesAsk({ listing_type: 'sale', beds_min: '3', price_min: '1500000', price_basis: 'net' }, ['Brooklyn Heights']),
    'Search other sites for 3+ bedroom homes for sale in Brooklyn Heights, $1,500,000 or more.',
  )
  assert.equal(
    otherSitesAsk({ baths_min: '2', sqft_min: '1200', pets: ['allowed'], amenities: ['Doorman', 'Elevator'] }, ['A', 'B', 'C', 'D', 'E']),
    'Search other sites for rentals in A, B, C or 2 more, 2+ baths, 1,200+ sq ft, pets allowed, with doorman, elevator.',
  )
  // Empty or odd names are left out; unknown amenities and pets are dropped by normalizeFilters.
  assert.equal(otherSitesAsk({ amenities: ['Nope'], pets: ['x'] }, ['', null, ' Astoria ']), 'Search other sites for rentals in Astoria.')
})

test('otherSitesAsk: facts about the home only, short, no em dash, never calls Cuna an agent', () => {
  const samples = [
    otherSitesAsk(EMPTY_FILTERS),
    otherSitesAsk({ listing_type: 'sale', beds_min: '4', price_max: '10000000', amenities: ['Doorman', 'Gym', 'Roof deck'], pets: ['cats_only'] }, ['Tribeca', 'SoHo', 'Chelsea', 'Harlem']),
  ]
  for (const s of samples) {
    assert.ok(s.length < 400, s)
    assert.ok(!/[—–]/.test(s), s)
    assert.ok(!/\bagent\b|\bbroker\b/i.test(s), s)
    const scan = scanDescription(s)
    assert.equal(scan.blocked.length + scan.flagged.length, 0, s)
  }
})

test('Browse: the bridge is in every empty screen and at the end of the list, only with the chat and web search on, and only on a tap', () => {
  const jsx = read('src/pages/Feed.jsx')
  assert.ok(jsx.includes("const bridgeOn = WEB_SEARCH_ENABLED && Boolean(chat?.enabled)"))
  // The tap: the sentence goes into the chat, then Ask Cuna opens. A busy
  // chat is not sent to again, and the renter is told why.
  assert.match(jsx, /if \(chat\.busy\) toast\(OTHER_SITES_BUSY\)\n\s+else chat\.send\(otherSitesAsk\(criteria\.filters, chosenHoods\.map\(n => n\.name\)\)\)\n\s+navigate\(ROUTES\.ask\)/)
  assert.equal((jsx.match(/chat\.send\(/g) || []).length, 1, 'one way into the chat from Browse')
  assert.ok(jsx.includes('<Button variant={variant} size={size} onClick={askOtherSites}>{label}</Button>'))
  // "too" only at the end of a list of Cuna's homes, never on an empty screen.
  assert.ok(jsx.includes('const bridge = (variant = \'primary\', size, label = OTHER_SITES_EMPTY_LABEL) =>'))
  // Three empty screens (no match, Cuna is new, nothing to show) and the end of the list.
  assert.equal((jsx.match(/\{bridge\(\)\}/g) || []).length, 3)
  assert.equal((jsx.match(/\{bridge\('secondary', 'sm', OTHER_SITES_LABEL\)\}/g) || []).length, 1)
  // With the chat on, the bridge is the solid button and the others step down.
  assert.ok(jsx.includes("<Button variant={bridgeOn ? 'secondary' : 'primary'} onClick={clearAll}>Clear filters</Button>"))
  // The old end-of-list link is gone: one way to the other sites.
  assert.ok(!jsx.includes('to look on other sites.</>'))
})
