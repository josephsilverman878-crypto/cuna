// The poster dashboard's pure helpers (src/lib/posterStats.js): tours and
// questions counted apart, days live, and the city's recorded sales next to
// a listing for sale. No network.  Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { leadKindCounts, leadKindLine, daysLive, saleMarketContext, sameNeighborhoodName, boroughDigitOf } from '../src/lib/posterStats.js'

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

test('tour requests and questions are counted apart; a row with no kind is a tour', () => {
  const leads = [
    { listing_id: 'a', kind: 'tour' }, { listing_id: 'a', kind: 'question' }, { listing_id: 'a' },
    { listing_id: 'b', kind: 'question' },
  ]
  assert.deepEqual(leadKindCounts(leads, 'a'), { tours: 2, questions: 1, total: 3 })
  assert.deepEqual(leadKindCounts(leads, 'b'), { tours: 0, questions: 1, total: 1 })
  assert.deepEqual(leadKindCounts(leads), { tours: 2, questions: 2, total: 4 })
  assert.deepEqual(leadKindCounts(null, 'a'), { tours: 0, questions: 0, total: 0 })
  assert.equal(leadKindLine({ tours: 2, questions: 1 }), '2 tour requests · 1 question')
  assert.equal(leadKindLine({ tours: 1, questions: 0 }), '1 tour request')
  assert.equal(leadKindLine({ tours: 0, questions: 3 }), '3 questions')
  assert.equal(leadKindLine({}), '0 leads')
  // The dashboard no longer calls every lead a "request".
  const dash = read('src/pages/PosterDashboard.jsx')
  assert.ok(!/\} requests</.test(dash))
  assert.ok(dash.includes('leadKindLine(leadKindCounts(inquiries, listing.id))'))
})

test('days live', () => {
  const now = new Date('2026-12-18T12:00:00Z')
  assert.equal(daysLive({ listed_at: '2026-12-08T12:00:00Z' }, now), 10)
  assert.equal(daysLive({ created_at: '2026-12-18T11:00:00Z' }, now), 0)
  assert.equal(daysLive({}, now), null)
})

const MARKET = {
  rows: [
    { borough: '3', neighborhood: 'PARK SLOPE', group: 'condos', n: 42, median: 1000000 },
    { borough: '3', neighborhood: 'PARK SLOPE', group: 'coops', n: 30, median: 800000 },
    { borough: '1', neighborhood: 'UPPER WEST SIDE (59-79)', group: 'condos', n: 80, median: 2000000 },
    { borough: '1', neighborhood: 'UPPER WEST SIDE (79-96)', group: 'condos', n: 70, median: 1800000 },
    { borough: '4', neighborhood: 'ASTORIA', group: 'houses', n: 12, median: 1300000 },
  ],
}
const SALE = { listing_type: 'sale', property_type: 'condo', price: 1100000, neighborhood: 'Park Slope', city: 'Brooklyn' }

test('a sale gets one line of recorded-sales context only when the area and the kind of home match exactly', () => {
  const c = saleMarketContext(SALE, MARKET)
  assert.equal(c.median, 1000000)
  assert.equal(c.pct, 10)
  assert.equal(c.headline, 'Recorded condo sales in Park Slope, last 12 months: median $1,000,000 across 42 sales.')
  assert.equal(c.compare, 'Your asking price is 10% above that median.')
  assert.match(c.note, /NYC Department of Finance/)
  assert.equal(saleMarketContext({ ...SALE, price: 900000 }, MARKET).compare, 'Your asking price is 10% below that median.')
  assert.equal(saleMarketContext({ ...SALE, price: 1020000 }, MARKET).compare, 'Your asking price is close to that median.')
  assert.equal(saleMarketContext({ ...SALE, property_type: 'coop' }, MARKET).median, 800000)
  assert.equal(saleMarketContext({ ...SALE, property_type: 'townhouse', neighborhood: 'Astoria', city: 'Queens' }, MARKET).median, 1300000)
  // Nothing is guessed.
  assert.equal(saleMarketContext({ ...SALE, listing_type: 'rent' }, MARKET), null, 'a rental')
  assert.equal(saleMarketContext({ ...SALE, city: 'Queens' }, MARKET), null, 'another borough')
  assert.equal(saleMarketContext({ ...SALE, neighborhood: 'Gowanus' }, MARKET), null, 'no such area')
  assert.equal(saleMarketContext({ ...SALE, neighborhood: 'Upper West Side', city: 'Manhattan' }, MARKET), null, 'two DOF areas match')
  assert.equal(saleMarketContext({ ...SALE, property_type: '' }, MARKET), null)
  assert.equal(saleMarketContext({ ...SALE, price: 0 }, MARKET), null)
  assert.equal(saleMarketContext(SALE, null), null)
  assert.equal(saleMarketContext(SALE, { rows: [{ ...MARKET.rows[0], n: 4 }] }), null, 'a thin bucket')
  assert.ok(!/[—–]/.test(JSON.stringify(c)))
})

test('neighborhood names and boroughs', () => {
  assert.ok(sameNeighborhoodName('PARK SLOPE', 'Park Slope'))
  assert.ok(sameNeighborhoodName('BEDFORD-STUYVESANT', 'Bedford Stuyvesant'))
  assert.ok(!sameNeighborhoodName('', ''))
  assert.equal(boroughDigitOf('Staten Island'), '5')
  assert.equal(boroughDigitOf(' the bronx '), '2')
  assert.equal(boroughDigitOf('Hoboken'), '')
})
