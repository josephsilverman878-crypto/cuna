// The front page's "Most desirable" (src/components/landing/MostDesirable.jsx):
// the rule that picks which Cunas are shown, and the one line about how
// Cuna started. The page, the Ask Cuna box and the look are in
// tests/landing.test.mjs. No browser, no network. npm run test:landing
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pickMostDesirable, MOST_DESIRABLE_MAX } from '../src/lib/mostDesirable.js'
import { pickFeatured } from '../src/lib/featured.js'
import { LANDING } from '../src/lib/landingContent.js'
import { landingBody } from '../scripts/prerender-static.mjs'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const PAGE = 'src/pages/Landing.jsx'
const SECTION = 'src/components/landing/MostDesirable.jsx'
const FOUNDER_LINE = 'Cuna was started by a New Yorker who thought finding a home should feel easier.'

const home = (id, price, more = {}) => ({ id, price, status: 'active', listing_type: 'rent', ...more })
const ids = (rows) => rows.map(l => l.id)

// ---------------------------------------------------------------- the rule
const TABLE = [
  ['nothing came back', null, undefined, []],
  ['not a list', { id: 'a', price: 1, status: 'active' }, undefined, []],
  ['an empty list', [], undefined, []],
  ['one Cuna', [home('a', 3000)], undefined, ['a']],
  ['highest price first', [home('a', 3000), home('b', 9000), home('c', 5000)], undefined, ['b', 'c', 'a']],
  ['four at most', [home('a', 1), home('b', 2), home('c', 3), home('d', 4), home('e', 5), home('f', 6)], undefined, ['f', 'e', 'd', 'c']],
  ['fewer than four is fine', [home('a', 1), home('b', 2)], undefined, ['b', 'a']],
  ['a tie keeps the order it came in', [home('a', 5000), home('b', 7000), home('c', 5000), home('d', 5000)], undefined, ['b', 'a', 'c', 'd']],
  ['a tie at the cut keeps the earlier one', [home('a', 9), home('b', 5), home('c', 5), home('d', 5), home('e', 5), home('f', 5)], undefined, ['a', 'b', 'c', 'd']],
  ['live only: off the market, in contract, a draft and no status are left out',
    [home('a', 9000, { status: 'off_market' }), home('b', 8000, { status: 'in_contract' }), home('c', 7000, { status: 'draft' }), home('d', 6000, { status: undefined }), home('e', 100)],
    undefined, ['e']],
  ['no price, a zero, a negative and words are left out',
    [home('a', null), home('b', 0), home('c', -5), home('d', 'call'), home('e', ''), home('f', undefined), home('g', 2500)],
    undefined, ['g']],
  ['a price written as digits counts as its number', [home('a', '4000'), home('b', 3000), home('c', '12000')], undefined, ['c', 'a', 'b']],
  ['a row with no id, an empty row and a hole are left out', [home(undefined, 9000), null, undefined, 'x', 7, home('a', 1000)], undefined, ['a']],
  ['the same Cuna twice is shown once', [home('a', 3000), home('a', 3000), home('b', 2000)], undefined, ['a', 'b']],
  ['rentals only unless asked: an asking price never outranks a rent', [home('a', 900000, { listing_type: 'sale' }), home('b', 4000), home('c', 6000)], undefined, ['c', 'b']],
  ['a row with no kind counts as a rental', [home('a', 4000, { listing_type: undefined }), home('b', 5000)], undefined, ['b', 'a']],
  ['sales when asked', [home('a', 900000, { listing_type: 'sale' }), home('b', 4000), home('c', 1200000, { listing_type: 'sale' })], { type: 'sale' }, ['c', 'a']],
  ['both kinds when asked for any', [home('a', 900000, { listing_type: 'sale' }), home('b', 4000)], { type: null }, ['a', 'b']],
  ['a smaller limit', [home('a', 1), home('b', 2), home('c', 3)], { max: 2 }, ['c', 'b']],
  ['a limit that makes no sense means four', [home('a', 1), home('b', 2), home('c', 3), home('d', 4), home('e', 5)], { max: 0 }, ['e', 'd', 'c', 'b']],
]

test('Most desirable: live Cunas, highest price first, four at most, steady on ties', () => {
  assert.equal(MOST_DESIRABLE_MAX, 4)
  for (const [name, rows, options, want] of TABLE) {
    const got = options === undefined ? pickMostDesirable(rows) : pickMostDesirable(rows, options)
    assert.deepEqual(ids(got), want, name)
    assert.ok(got.length <= 4, name)
  }
})

test('Most desirable: the rows handed in are not changed, and the rows handed back are the same objects', () => {
  const rows = [home('a', 1), home('b', 3), home('c', 2)]
  const before = JSON.stringify(rows)
  const got = pickMostDesirable(rows)
  assert.equal(JSON.stringify(rows), before)
  assert.deepEqual(ids(rows), ['a', 'b', 'c'])
  assert.equal(got[0], rows[1])
  // Asked twice, the same answer.
  assert.deepEqual(ids(pickMostDesirable(rows)), ids(got))
})

test('the rule is pure: it imports nothing', () => {
  assert.ok(!/^\s*import\s/m.test(read('src/lib/mostDesirable.js')))
})

// ---------------------------------------------------------------- the page
test('the read and the rule agree: what the front page reads is what it shows, four at most', () => {
  // fetchFeatured hands over pickFeatured's rows (active rentals with a photo, six at most); the rule keeps the four highest.
  const row = (id, price, more = {}) => ({ id, price, status: 'active', listing_type: 'rent', photos: ['https://cdn.example/' + id + '.jpg'], ...more })
  const read6 = pickFeatured([row('a', 3000), row('b', 9000), row('c', 5000), row('d', 7000), row('e', 4000), row('f', 8000), row('g', 1000), row('s', 2000000, { listing_type: 'sale' }), row('bare', 50000, { photos: [] })])
  assert.equal(read6.length, 6)
  assert.deepEqual(ids(pickMostDesirable(read6)), ['b', 'f', 'd', 'c'])
  // Nothing read, or the read failed: nothing to show, so the section is not drawn.
  for (const none of [null, undefined, []]) assert.deepEqual(pickMostDesirable(none), [])
})

test('the page says how Cuna started, in the exact words, once, and the static page says the same', () => {
  assert.equal(LANDING.story, FOUNDER_LINE)
  const src = noComments(read(PAGE))
  assert.equal((src.match(/LANDING\.story\b/g) || []).length, 1)
  assert.ok(src.includes('<p className="lp-line lp-story-line">{LANDING.story}</p>'))
  assert.ok(!read(PAGE).includes(FOUNDER_LINE), 'the words are typed once, in landingContent.js')
  assert.ok(!read(SECTION).includes(FOUNDER_LINE))
  for (const on of [true, false]) assert.equal(landingBody([], on).split(FOUNDER_LINE).length - 1, 1)
  // It follows the homes.
  assert.ok(src.indexOf('<MostDesirable />') < src.indexOf('LANDING.story'))
})

test('the words: plain, no long dash, nothing about cost, a home is a Cuna', () => {
  for (const s of [LANDING.mostTitle, LANDING.mostLead, LANDING.story]) {
    assert.ok(!/[\u2014\u2013!]/.test(s), s)
    assert.ok(!/\bfree\b|\bfee\b|\$\d/i.test(s), `talks about cost: ${s}`)
    assert.ok(!/\b(broker|brokerage|agent)\b/i.test(s), `names a broker: ${s}`)
  }
  assert.match(LANDING.mostLead, /Cunas for rent/)
  for (const f of [SECTION, 'src/components/landing/AskBox.jsx']) {
    const src = read(f)
    assert.ok(!/[\u2014\u2013]/.test(src), `${f} has a long dash`)
    assert.ok(!/\bfree\b|\bfee\b|\$\d|\b(broker|brokerage)\b/i.test(noComments(src)), f)
  }
})
