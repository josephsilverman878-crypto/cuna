import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { STREETEASY_HOME, streetEasyArea, streetEasySearch, streetEasyUrl } from '../src/lib/streetEasyLink.js'
import { NEIGHBORHOODS } from '../src/lib/neighborhoods.js'

// "Search this on StreetEasy": the link the button opens. A pure function,
// no network. Cuna fetches nothing from StreetEasy. npm run test:ai

const SRC = readFileSync(fileURLToPath(new URL('../src/lib/streetEasyLink.js', import.meta.url)), 'utf8')
const u = (c) => streetEasyUrl(c)

test('rentals: area, price and bedrooms go in the path, in that order', () => {
  assert.equal(u({ kind: 'rent', beds: 2, priceMax: 4000, areas: ['Astoria'] }), 'https://streeteasy.com/for-rent/astoria/price:-4000%7Cbeds%3E=2')
  assert.equal(u({ kind: 'rent', beds: 1, priceMin: 2500, priceMax: 3500, areas: ['Williamsburg'] }), 'https://streeteasy.com/for-rent/williamsburg/price:2500-3500%7Cbeds%3E=1')
  assert.equal(u({ kind: 'rent', priceMin: 3000, areas: ['Upper West Side'] }), 'https://streeteasy.com/for-rent/upper-west-side/price:3000-')
  assert.equal(u({ kind: 'rent', beds: 3, areas: ['Park Slope'] }), 'https://streeteasy.com/for-rent/park-slope/beds%3E=3')
  assert.equal(u({ kind: 'rent', areas: ['Long Island City'] }), 'https://streeteasy.com/for-rent/long-island-city')
})

test('homes for sale use /for-sale/', () => {
  assert.equal(u({ kind: 'sale', beds: 2, priceMax: 800000, areas: ['Brooklyn'] }), 'https://streeteasy.com/for-sale/brooklyn/price:-800000%7Cbeds%3E=2')
  assert.equal(u({ kind: 'sale', priceMin: 500000, priceMax: 1250000, areas: ['Chelsea'] }), 'https://streeteasy.com/for-sale/chelsea/price:500000-1250000')
  assert.equal(u({ kind: 'buy', areas: ['Queens'] }), 'https://streeteasy.com/for-sale/queens')
  // No kind, or one this does not know: rentals.
  assert.equal(u({ kind: null, areas: ['Queens'] }), 'https://streeteasy.com/for-rent/queens')
  assert.equal(u({ kind: 'lease', areas: ['Queens'] }), 'https://streeteasy.com/for-rent/queens')
})

test('a studio is beds<1; a number is "that many or more"', () => {
  assert.equal(u({ kind: 'rent', beds: 0, priceMax: 2500, areas: ['East Village'] }), 'https://streeteasy.com/for-rent/east-village/price:-2500%7Cbeds%3C1')
  assert.equal(u({ beds: 'studio' }), 'https://streeteasy.com/for-rent/nyc/beds%3C1')
  assert.equal(u({ beds: 'Studio', kind: 'sale' }), 'https://streeteasy.com/for-sale/nyc/beds%3C1')
  assert.equal(u({ beds: 4 }), 'https://streeteasy.com/for-rent/nyc/beds%3E=4')
  // Nothing usable: no bedroom filter at all.
  for (const beds of [null, undefined, '', -1, 2.5, 99, 'two', NaN]) assert.equal(u({ beds }), 'https://streeteasy.com/for-rent/nyc', String(beds))
})

test('the card the server sends (beds_min, price_min, price_max, areas, other_areas) is read as it is', () => {
  const card = { kind: 'rent', beds_min: 2, price_min: null, price_max: 4000, areas: ['Astoria'], other_areas: [] }
  assert.equal(u(card), 'https://streeteasy.com/for-rent/astoria/price:-4000%7Cbeds%3E=2')
  assert.equal(u({ kind: null, beds_min: 0, price_min: null, price_max: null, areas: [], other_areas: [] }), 'https://streeteasy.com/for-rent/nyc/beds%3C1')
  assert.equal(u({ kind: 'sale', beds_min: null, price_min: 600000, price_max: 900000, areas: ['Park Slope'], other_areas: [] }), 'https://streeteasy.com/for-sale/park-slope/price:600000-900000')
  // The request that started this: three bed, elevator, downtown.
  assert.equal(u({ kind: null, beds_min: 3, price_min: null, price_max: null, areas: [], other_areas: ['Downtown'] }), 'https://streeteasy.com/for-rent/manhattan/beds%3E=3')
})

test('prices: whole positive numbers only, and a swapped pair is put right', () => {
  assert.equal(u({ priceMin: 4000, priceMax: 2000 }), 'https://streeteasy.com/for-rent/nyc/price:2000-4000')
  assert.equal(u({ priceMax: '3500' }), 'https://streeteasy.com/for-rent/nyc/price:-3500')
  assert.equal(u({ priceMax: 3499.6 }), 'https://streeteasy.com/for-rent/nyc/price:-3500')
  for (const bad of [0, -5, 'cheap', NaN, Infinity, null, undefined, '']) assert.equal(u({ priceMax: bad, priceMin: bad }), 'https://streeteasy.com/for-rent/nyc', String(bad))
})

test('boroughs and the whole city', () => {
  for (const [name, slug] of [['Manhattan', 'manhattan'], ['brooklyn', 'brooklyn'], ['Queens', 'queens'], ['The Bronx', 'bronx'], ['Bronx', 'bronx'], ['Staten Island', 'staten-island'], ['NYC', 'nyc'], ['New York', 'nyc']]) {
    assert.equal(u({ areas: [name] }), `https://streeteasy.com/for-rent/${slug}`, name)
  }
  assert.equal(u({}), 'https://streeteasy.com/for-rent/nyc')
  assert.equal(u(null), 'https://streeteasy.com/for-rent/nyc')
  assert.equal(u('astoria'), 'https://streeteasy.com/for-rent/nyc')
})

test('several areas: the one place, else the borough they share, else the whole city', () => {
  assert.equal(u({ areas: ['Astoria', 'astoria'] }), 'https://streeteasy.com/for-rent/astoria')
  assert.equal(u({ areas: ['Astoria', 'Long Island City'] }), 'https://streeteasy.com/for-rent/queens')
  assert.equal(u({ areas: ['Park Slope', 'Gowanus', 'Carroll Gardens'], beds: 2 }), 'https://streeteasy.com/for-rent/brooklyn/beds%3E=2')
  assert.equal(u({ areas: ['Astoria', 'Williamsburg'] }), 'https://streeteasy.com/for-rent/nyc')
  assert.equal(u({ areas: ['Astoria'], other_areas: ['Downtown'] }), 'https://streeteasy.com/for-rent/nyc')
  // A borough named beside one of its own neighborhoods only says where it is.
  assert.equal(u({ areas: ['Chelsea'], other_areas: ['Manhattan'] }), 'https://streeteasy.com/for-rent/chelsea')
  assert.equal(u({ areas: ['Park Slope'], borough: 'Brooklyn' }), 'https://streeteasy.com/for-rent/park-slope')
  assert.equal(u({ neighborhood: 'Bed-Stuy', borough: 'Brooklyn' }), 'https://streeteasy.com/for-rent/bedford-stuyvesant')
  assert.equal(u({ areas: ['Park Slope', 'Brooklyn'] }), 'https://streeteasy.com/for-rent/park-slope')
  assert.equal(streetEasySearch({ areas: ['Park Slope'], borough: 'Brooklyn' }).widened, false)
  // Another borough, or a part of the borough with no single name, still widens.
  assert.equal(u({ areas: ['Park Slope', 'Queens'] }), 'https://streeteasy.com/for-rent/nyc')
  assert.equal(u({ areas: ['Chelsea', 'Harlem'] }), 'https://streeteasy.com/for-rent/manhattan')
  // Only a number or digits is a bedroom count.
  for (const beds of [' ', [], true, false, {}, '2.5', 'two']) assert.equal(u({ beds }), 'https://streeteasy.com/for-rent/nyc', JSON.stringify(beds))
  assert.equal(u({ beds: '2' }), 'https://streeteasy.com/for-rent/nyc/beds%3E=2')
  assert.equal(u({ areas: ['Astoria'], other_areas: ['NYC'] }), 'https://streeteasy.com/for-rent/astoria')
  // The other spellings a caller may use.
  assert.equal(u({ neighborhood: 'Bushwick' }), 'https://streeteasy.com/for-rent/bushwick')
  assert.equal(u({ neighborhoods: ['Greenpoint'] }), 'https://streeteasy.com/for-rent/greenpoint')
  assert.equal(u({ area: 'Fort Greene' }), 'https://streeteasy.com/for-rent/fort-greene')
  assert.equal(u({ borough: 'Brooklyn' }), 'https://streeteasy.com/for-rent/brooklyn')
})

test('an area this does not know is never turned into a guessed address', () => {
  // Not in the table: the whole city, with the other criteria kept.
  for (const name of ['Narnia', 'Hudson Yards', 'near my office', 'East Flatbush', '../../etc', 'astoria/price:1', 'a|b', '<script>', 'Williamsburg Bridge']) {
    assert.equal(u({ kind: 'rent', beds: 1, priceMax: 3000, areas: [name] }), 'https://streeteasy.com/for-rent/nyc/price:-3000%7Cbeds%3E=1', name)
    assert.equal(streetEasyArea(name), null, name)
  }
  // Known borough, no StreetEasy name of its own: the borough.
  for (const [name, borough] of [['Harlem', 'manhattan'], ['Downtown', 'manhattan'], ['Midtown', 'manhattan'], ['Flatbush / Ditmas Park', 'brooklyn']]) {
    assert.equal(u({ areas: [name] }), `https://streeteasy.com/for-rent/${borough}`, name)
    assert.deepEqual(streetEasyArea(name), { slug: borough, borough, exact: false })
  }
  // An unknown name beside a known one is left out, not guessed.
  assert.equal(u({ areas: ['Astoria'], other_areas: ['near the park'] }), 'https://streeteasy.com/for-rent/astoria')
  // Things that are not names at all.
  assert.equal(u({ areas: [null, 7, {}, '', '   '] }), 'https://streeteasy.com/for-rent/nyc')
  // No inherited key is ever mistaken for an area.
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.equal(streetEasyArea(name), null, name)
})

test('every neighborhood Cuna lists maps to its own StreetEasy area or to its own borough', () => {
  assert.ok(NEIGHBORHOODS.length >= 25)
  const own = []
  for (const n of NEIGHBORHOODS) {
    const a = streetEasyArea(n.name)
    assert.ok(a, n.name + ' is not in the table')
    assert.equal(a.borough, n.borough.toLowerCase().replace(/^the /, '').replace(/ /g, '-'), n.name)
    if (a.exact) own.push(n.name)
  }
  assert.ok(own.length >= NEIGHBORHOODS.length - 3, 'most have their own area')
})

test('every address is a plain StreetEasy search address and nothing else', () => {
  const SHAPE = /^https:\/\/streeteasy\.com\/for-(rent|sale)\/[a-z]+(-[a-z]+)*(\/(price:\d*-\d*)?(%7C)?(beds(%3C1|%3E=\d+))?)?$/
  const cases = [
    {}, { kind: 'sale' }, { beds: 0 }, { beds: 3, priceMax: 5000 }, { priceMin: 1, priceMax: 2 }, { areas: ['Astoria', 'Harlem'] },
    { areas: ['x y z'], beds: 2 }, { kind: 'sale', beds: 0, priceMin: 400000, areas: ['DUMBO'] }, { areas: ['Bed-Stuy'] }, { areas: ['Bedford-Stuyvesant'] },
  ]
  for (const c of cases) {
    const url = u(c)
    assert.match(url, SHAPE, url)
    assert.ok(url.startsWith(STREETEASY_HOME + '/'))
    assert.doesNotMatch(url, /[?#\s|<>]/, url)
    assert.equal(new URL(url).hostname, 'streeteasy.com')
  }
})

test('plain words for what the link holds', () => {
  assert.deepEqual(streetEasySearch({ kind: 'rent', beds_min: 2, price_max: 4000, areas: ['Astoria'] }), {
    url: 'https://streeteasy.com/for-rent/astoria/price:-4000%7Cbeds%3E=2', area: 'Astoria', summary: 'Rentals in Astoria, 2 or more bedrooms, up to $4,000', widened: false,
  })
  assert.equal(streetEasySearch({ kind: 'sale', beds: 0, priceMin: 400000, areas: ['DUMBO'] }).summary, 'Homes for sale in DUMBO, studios, from $400,000')
  assert.equal(streetEasySearch({ priceMin: 2000, priceMax: 3000, areas: ['The Bronx'] }).summary, 'Rentals in the Bronx, $2,000 to $3,000')
  assert.equal(streetEasySearch({ beds: 1 }).summary, 'Rentals in New York City, 1 or more bedrooms')
  assert.equal(streetEasySearch({ areas: ['Bed-Stuy'] }).area, 'Bedford-Stuyvesant')
  assert.equal(streetEasySearch({ areas: ['Upper East Side'] }).area, 'Upper East Side')
  // "widened" says a place asked for is not in the link as itself.
  assert.equal(streetEasySearch({ areas: ['Astoria'] }).widened, false)
  assert.equal(streetEasySearch({}).widened, false)
  assert.equal(streetEasySearch({ areas: ['Harlem'] }).widened, true)
  assert.equal(streetEasySearch({ areas: ['Astoria', 'Long Island City'] }).widened, true)
  assert.equal(streetEasySearch({ areas: ['Narnia'] }).widened, true)
  assert.equal(streetEasySearch({ areas: ['Astoria'], other_areas: ['Narnia'] }).widened, true)
  // No em dash, and no fair-housing trouble: the words are fixed.
  for (const c of [{}, { kind: 'sale', beds: 0 }, { beds: 2, priceMax: 4000, areas: ['Astoria'] }]) assert.doesNotMatch(streetEasySearch(c).summary, /[—–]/)
})

test('the file is pure: it imports nothing and fetches nothing', () => {
  assert.doesNotMatch(SRC, /^\s*import\s/m)
  assert.doesNotMatch(SRC, /\bfetch\(|XMLHttpRequest|import\.meta|window\.|document\./)
})
