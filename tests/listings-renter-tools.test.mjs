// The renter and buyer tools' pure parts: Add to calendar (.ics and the
// Google link), the estimated monthly cost on a sale, recently viewed,
// and the neighborhoods picker. (Compare and the rental application page
// were removed on 2026-12-25; a test below says so.)
// No browser, no network.  Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import {
  icsDate, icsText, foldLine, buildIcs, googleCalendarUrl, openHouseEvent, tourTimeEvent, placeOf, icsFileName,
} from '../src/lib/calendarFile.js'
import {
  monthlyPayment, estimateMonthly, readInput, listingCharges, DEFAULT_DOWN_PCT, DEFAULT_TERM_YEARS,
} from '../src/lib/monthlyCost.js'
import { recordView, recentIds, forgetView, mergeRecent, RECENT_MAX } from '../src/lib/recentlyViewed.js'
import { totalDueAtSigning } from '../src/lib/moveInCost.js'
import { addName, removeName, matchHoods, unknownNames, cleanNames, hasName } from '../src/lib/neighborhoodPicks.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

function fakeStorage() {
  const m = new Map()
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    dump: () => Object.fromEntries(m),
  }
}

// ---------------------------------------------------------------- calendar

const LISTING = { id: 'abc-123', address: '342 9th Street #3', city: 'Brooklyn', state: 'NY', listing_type: 'rent' }
const SLOT = { id: 'oh-1', starts_at: '2026-12-19T17:00:00Z', ends_at: '2026-12-19T18:30:00Z' }

test('icsDate writes UTC with a Z, and nothing for a bad date', () => {
  assert.equal(icsDate('2026-12-19T17:00:00Z'), '20261219T170000Z')
  assert.equal(icsDate(new Date(Date.UTC(2027, 0, 2, 3, 4, 5))), '20270102T030405Z')
  assert.equal(icsDate('not a date'), '')
  assert.equal(icsDate(null), '')
})

test('icsText escapes commas, semicolons, backslashes and line breaks', () => {
  assert.equal(icsText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne')
})

test('long lines fold at 75 bytes, never inside a character', () => {
  const line = 'DESCRIPTION:' + 'é'.repeat(80)
  const folded = foldLine(line)
  for (const part of folded.split('\r\n')) assert.ok(new TextEncoder().encode(part).length <= 75)
  assert.equal(folded.replace(/\r\n /g, ''), line)
})

test('an open house becomes one event with the address and the Cuna link', () => {
  const ev = openHouseEvent(LISTING, SLOT, 'https://hellocuna.com')
  const ics = buildIcs([ev], { now: new Date('2026-12-18T12:00:00Z') })
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/)
  assert.match(ics, /END:VCALENDAR\r\n$/)
  assert.match(ics, /DTSTART:20261219T170000Z\r\n/)
  assert.match(ics, /DTEND:20261219T183000Z\r\n/)
  assert.match(ics, /DTSTAMP:20261218T120000Z\r\n/)
  assert.match(ics, /SUMMARY:Open house: 342 9th Street #3\r\n/)
  assert.match(ics, /LOCATION:342 9th Street #3\\, Brooklyn\\, NY\r\n/)
  assert.match(ics, /URL:https:\/\/hellocuna\.com\/listing\/abc-123\r\n/)
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1)
  assert.doesNotMatch(ics, /STATUS:TENTATIVE/)
  assert.doesNotMatch(ics, /—/)
})

test('a tour time is marked not confirmed and tentative, 30 minutes long', () => {
  const ev = tourTimeEvent(LISTING, new Date('2026-12-20T15:00:00Z'))
  assert.match(ev.title, /not confirmed/)
  assert.equal(ev.end.getTime() - ev.start.getTime(), 30 * 60000)
  const ics = buildIcs([ev]).replace(/\r\n /g, '')
  assert.match(ics, /STATUS:TENTATIVE/)
  assert.match(ics, /Nothing is booked until you and the agent agree on a time\./)
  assert.equal(tourTimeEvent(LISTING, ''), null)
})

test('no usable times means no file and no link', () => {
  assert.equal(buildIcs([{ start: 'x', end: 'y', title: 't' }]), '')
  assert.equal(buildIcs([{ start: SLOT.ends_at, end: SLOT.starts_at, title: 'backwards' }]), '')
  assert.equal(buildIcs([]), '')
  assert.equal(googleCalendarUrl({ start: '', end: '' }), '')
})

test('the Google link fills in title, dates, place and the listing link, and nothing about the person', () => {
  const url = new URL(googleCalendarUrl(openHouseEvent(LISTING, SLOT)))
  assert.equal(url.origin, 'https://calendar.google.com')
  assert.equal(url.searchParams.get('action'), 'TEMPLATE')
  assert.equal(url.searchParams.get('dates'), '20261219T170000Z/20261219T183000Z')
  assert.equal(url.searchParams.get('text'), 'Open house: 342 9th Street #3')
  assert.equal(url.searchParams.get('location'), '342 9th Street #3, Brooklyn, NY')
  assert.match(url.searchParams.get('details'), /hellocuna\.com\/listing\/abc-123/)
})

test('place and file name', () => {
  assert.equal(placeOf({ address: 'New York', city: 'New York', state: 'NY' }), 'New York, NY')
  assert.equal(icsFileName('open-house', LISTING), 'cuna-open-house-342-9th-street-3.ics')
  assert.equal(icsFileName('tour', {}), 'cuna-tour-home.ics')
})

// ---------------------------------------------------------------- monthly cost

test('monthlyPayment is the standard fixed-rate payment', () => {
  // $400,000 over 30 years at 6% is $2,398.20 a month.
  assert.equal(Math.round(monthlyPayment(400000, 6, 30) * 100) / 100, 2398.2)
  assert.equal(monthlyPayment(360000, 0, 30), 1000)
  assert.equal(monthlyPayment(0, 6, 30), 0)
  assert.equal(monthlyPayment(100000, -1, 30), null)
})

test('the estimate adds the listing\'s charges and taxes when present', () => {
  const sale = { listing_type: 'sale', price: 500000, common_charges: 800, monthly_taxes: 600 }
  const est = estimateMonthly(sale, { downPct: 20, ratePct: 6, years: 30 })
  assert.equal(est.downPayment, 100000)
  assert.equal(est.loan, 400000)
  assert.equal(est.principalInterest, 2398)
  assert.equal(est.charges, 800)
  assert.equal(est.taxes, 600)
  assert.equal(est.total, 2398 + 800 + 600)
  // A co-op's maintenance counts as its monthly charge.
  assert.equal(listingCharges({ maintenance: '1,200' }).charges, 1200)
  // Nothing entered: no charges, no taxes, the total is the loan payment.
  const bare = estimateMonthly({ listing_type: 'sale', price: 500000 }, { downPct: 20, ratePct: 6, years: 30 })
  assert.equal(bare.charges, null)
  assert.equal(bare.taxes, null)
  assert.equal(bare.total, bare.principalInterest)
})

test('bad inputs give no estimate, never a wrong one', () => {
  const sale = { listing_type: 'sale', price: 500000 }
  assert.equal(estimateMonthly(sale, { downPct: 120 }), null)
  assert.equal(estimateMonthly(sale, { ratePct: '' }), null)
  assert.equal(estimateMonthly(sale, { years: 0 }), null)
  assert.equal(estimateMonthly({ listing_type: 'sale', price: null }), null)
  assert.equal(readInput('rate', '6.25%'), 6.25)
  assert.equal(readInput('down', ' 20 '), 20)
  assert.equal(DEFAULT_DOWN_PCT, 20)
  assert.equal(DEFAULT_TERM_YEARS, 30)
  // 100% down: no loan, only the charges.
  assert.equal(estimateMonthly({ ...sale, monthly_taxes: 500 }, { downPct: 100 }).total, 500)
})

test('the sale block calls it an estimate, links no lender and gives no advice', () => {
  // What a person reads: the file without its code comments.
  const src = read('src/components/SaleDetails.jsx').replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  assert.match(src, /Estimated monthly cost/)
  assert.match(src, /An estimate from the numbers above, not a loan offer\./)
  assert.doesNotMatch(src, /https?:\/\//)
  assert.doesNotMatch(src, /\b(you should|we recommend|afford|pre-?approv|lender)\b/i)
  assert.doesNotMatch(src, /—/)
})

// ---------------------------------------------------------------- recently viewed

test('recently viewed keeps ids only, newest first, no repeats, at most 12', () => {
  const s = fakeStorage()
  recordView('u1', 'a', s)
  recordView('u1', 'b', s)
  recordView('u1', 'a', s)
  assert.deepEqual(recentIds('u1', s), ['a', 'b'])
  for (let i = 0; i < 20; i++) recordView('u1', 'id' + i, s)
  assert.equal(recentIds('u1', s).length, RECENT_MAX)
  assert.equal(recentIds('u1', s)[0], 'id19')
  // Only ids: a value that is not an id is never stored.
  recordView('u1', '<script>', s)
  assert.equal(recentIds('u1', s)[0], 'id19')
  assert.deepEqual(mergeRecent(['x', 'y'], ['y', 'z']), ['x', 'y', 'z'])
})

test('each person has their own list; a visitor\'s list moves into the account once', () => {
  const s = fakeStorage()
  recordView(null, 'v1', s)
  recordView('u2', 'own', s)
  assert.deepEqual(recentIds(null, s), ['v1'])
  assert.deepEqual(recentIds('u2', s), ['v1', 'own'])
  // Taken in and cleared, so the next person on this browser does not get it.
  assert.deepEqual(recentIds(null, s), [])
  assert.deepEqual(recentIds('u3', s), [])
  assert.deepEqual(forgetView('u2', 'v1', s), ['own'])
})

test('a visitor list lives in sessionStorage only, so it never outlives the tab', () => {
  const local = fakeStorage(), session = fakeStorage()
  const was = { l: globalThis.localStorage, s: globalThis.sessionStorage }
  globalThis.localStorage = local; globalThis.sessionStorage = session
  try {
    recordView(null, 'v1')
    assert.equal(local.getItem('cuna_recent_visitor'), null)
    assert.deepEqual(JSON.parse(session.getItem('cuna_recent_visitor')), ['v1'])
    recordView('u1', 'own')
    assert.deepEqual(JSON.parse(local.getItem('cuna_recent_u1')), ['own'])
    assert.deepEqual(recentIds('u1'), ['v1', 'own'])
    assert.equal(session.getItem('cuna_recent_visitor'), null)
    // A new tab (a fresh sessionStorage): the next person gets nothing.
    globalThis.sessionStorage = fakeStorage()
    assert.deepEqual(recentIds('u2'), [])
  } finally {
    globalThis.localStorage = was.l; globalThis.sessionStorage = was.s
  }
})

test('recently viewed works with no storage at all', () => {
  assert.deepEqual(recordView('u', 'a', null), [])
  assert.deepEqual(recentIds('u', null), [])
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => {} }
  assert.deepEqual(recordView('u', 'a', broken), ['a'])
})

test('the listing page records a view and Saved reads them with the existing listing read', () => {
  const page = read('src/pages/ListingDetail.jsx')
  assert.match(page, /recordRecentView\(user\?\.id/)
  const saved = read('src/pages/SwipeHistory.jsx')
  assert.match(saved, /recentIds\(user\.id\)/)
  assert.match(saved, /listingsByIds\(supabase, ids\)/)
  assert.ok(!/\.from\('swipes'\)/.test(saved))
})

// ---------------------------------------------------------------- removed: compare, the application page

test('Compare and the rental application page are gone; the move-in sum they showed is still the listing page\'s', () => {
  for (const f of ['src/lib/compare.js', 'src/lib/applicationProgress.js', 'src/pages/Application.jsx']) {
    assert.equal(existsSync(new URL('../' + f, import.meta.url)), false, f)
  }
  const saved = read('src/pages/SwipeHistory.jsx')
  assert.doesNotMatch(saved, /compare/i)
  // The data side is untouched: the tables' client file still reads and shares what exists.
  const apps = read('src/lib/applications.js')
  for (const kept of ['export async function getMyApplication', 'export function snapshotOf', 'export async function documentUrl', 'export function documentLabel']) assert.ok(apps.includes(kept), kept)
  const rent = { id: 'r1', listing_type: 'rent', price: 4000, security_deposit: 4000, application_fee: 20, other_fees: [{ description: 'Amenity fee', amount: '100' }] }
  assert.equal(totalDueAtSigning(rent), 8120)
})

// ---------------------------------------------------------------- neighborhoods picker

const HOODS = [
  { id: 1, name: 'Park Slope', borough: 'Brooklyn' },
  { id: 2, name: 'Slope Park', borough: 'Brooklyn' },
  { id: 3, name: 'Astoria', borough: 'Queens' },
  { id: 4, name: 'Carroll Gardens', borough: 'Brooklyn' },
]

test('the picker writes names, the same format Browse reads', () => {
  let names = addName([], 'Park Slope')
  names = addName(names, 'park slope')
  names = addName(names, 'Astoria')
  assert.deepEqual(names, ['Park Slope', 'Astoria'])
  assert.deepEqual(removeName(names, 'PARK SLOPE'), ['Astoria'])
  assert.ok(hasName(names, ' astoria '))
  assert.deepEqual(cleanNames([' Astoria', '', 'astoria', 'Chelsea ']), ['Astoria', 'Chelsea'])
})

test('search matches by name, starts-with first, without the ones already chosen', () => {
  assert.deepEqual(matchHoods(HOODS, 'slo', []).map(n => n.name), ['Slope Park', 'Park Slope'])
  assert.deepEqual(matchHoods(HOODS, 'slo', ['Slope Park']).map(n => n.name), ['Park Slope'])
  assert.deepEqual(matchHoods(HOODS, '', []), [])
})

test('a name from the old free-text box that is not on the list is kept and pointed out', () => {
  assert.deepEqual(unknownNames(HOODS, ['Astoria', 'Brooklyn Heights ']), ['Brooklyn Heights '])
  assert.deepEqual(unknownNames([], ['Anything']), [])
})

// ---------------------------------------------------------------- wording

test('a buyer is not told they need a renter account', () => {
  const detail = read('src/pages/ListingDetail.jsx')
  assert.doesNotMatch(detail, /Only renter accounts/)
  assert.doesNotMatch(read('src/components/listing/detail/StickyActionBar.jsx'), /are for renter accounts/)
  const profile = read('src/pages/Profile.jsx')
  assert.doesNotMatch(profile, /value: isRenter \? 'Renter'/)
})

test('the page says the address as its title; the bar along the bottom repeats it in its own class', () => {
  const detail = read('src/pages/ListingDetail.jsx')
  assert.doesNotMatch(detail, /className="ld-address"/)
  assert.doesNotMatch(detail, /subtitle=\{locationLine/)
  assert.match(detail, /title=\{listing\.address \|\| 'A Cuna'\}/)
  assert.match(detail, /const where = locationLine\(listing\)/)
  // On a phone the title may wrap to two lines instead of being cut short.
  assert.match(read('src/styles/pages/listing.css'), /\.ld-page \.page-header-title \{/)
  // The bar's one clipped line is ld-actions-address, never ld-address.
  const bar = read('src/components/listing/detail/StickyActionBar.jsx')
  assert.doesNotMatch(bar, /className="ld-address"/)
  assert.match(bar, /<span className="ld-actions-address">/)
})
