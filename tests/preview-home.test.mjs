// The two home page options for review (/preview/...): the rule that picks
// "Most desirable", the one line about how Cuna started, and that both
// pages keep to Cuna's own look (tokens only, the shared ListingCard).
// No browser, no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pickMostDesirable, MOST_DESIRABLE_MAX } from '../src/lib/mostDesirable.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const PAGES = ['src/pages/preview/HomeOptionA.jsx', 'src/pages/preview/HomeOptionB.jsx']
const SECTION = 'src/components/preview/MostDesirable.jsx'
const CSS = 'src/styles/preview/home.css'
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

// ---------------------------------------------------------------- the pages
test('both pages say how Cuna started, in the exact words, once', () => {
  for (const f of PAGES) {
    const src = read(f)
    assert.equal(src.split(FOUNDER_LINE).length - 1, 1, `${f}: the line about how Cuna started`)
    assert.ok(noComments(src).includes('>' + FOUNDER_LINE + '<'), `${f}: the line is drawn as written`)
  }
  assert.ok(!read(SECTION).includes(FOUNDER_LINE))
})

test('both pages draw "Most desirable" through the shared ListingCard, and nothing when there is no Cuna', () => {
  for (const f of PAGES) {
    const src = noComments(read(f))
    assert.match(src, /import MostDesirable from '\.\.\/\.\.\/components\/preview\/MostDesirable'/, f)
    assert.equal((src.match(/<MostDesirable\b/g) || []).length, 1, `${f} draws the section once`)
    assert.match(src, /export default function HomeOption[AB]\(/, f)
  }
  const section = noComments(read(SECTION))
  assert.match(section, /import ListingCard from '\.\.\/listing\/ListingCard'/)
  assert.match(section, /<ListingCard\b/)
  assert.match(section, /pickMostDesirable\(/)
  assert.equal((section.match(/Most desirable/g) || []).length, 1)
  // No Cuna (the read answered with none, or failed): nothing is drawn, and
  // that is decided before the heading.
  assert.match(section, /if \(!reading && rows\.length === 0\) return null/)
  assert.ok(section.indexOf('return null') < section.indexOf('Most desirable'))
  // Still reading: placeholders hold the cards' room, so the page does not jump.
  assert.match(section, /const \[found, setFound\] = useState\(undefined\)/)
  assert.match(section, /const reading = found === undefined/)
  assert.match(section, /\{reading && WAITING\.map\(i => <ListingCardSkeleton key=\{i\} size=\{size\} \/>\)\}/)
  // The cards only open a Cuna: no heart, so nothing can be saved from here.
  assert.match(section, /const ACTIONS = \{ save: false, hide: false, message: false, tour: false \}/)
  assert.ok(!/useSaves|onToggleSave|setLiked|swipes/.test(section))
  // It reads through the read the home page already has, and writes nothing itself.
  assert.match(section, /fetchFeatured\(supabase\)/)
  assert.ok(!/\.from\(|\.rpc\(|fetch\(|\.insert\(|\.upsert\(|\.update\(|\.delete\(/.test(section))
  for (const f of PAGES) assert.ok(!/\.from\(|\.rpc\(|fetch\(|\.insert\(|\.upsert\(|\.update\(|\.delete\(/.test(noComments(read(f))), f)
})

test('the two options are different pages built from the home page\'s own pieces', () => {
  const [a, b] = PAGES.map(f => noComments(read(f)))
  for (const src of [a, b]) {
    assert.match(src, /<PublicHeader>/)
    assert.match(src, /<SearchBar hoods=\{hoods\} \/>/)
    assert.match(src, /<SiteFooter \/>/)
    assert.equal((src.match(/<h1\b/g) || []).length, 1)
    assert.ok(!/<header\b|<footer\b/.test(src), 'a page draws no header or footer of its own')
  }
  assert.match(a, /layout="row"/)
  assert.match(b, /layout="large"/)
  // A opens on the picture and the search; B opens on the homes and searches after them.
  assert.ok(a.indexOf('<SearchBar') < a.indexOf('<MostDesirable'))
  assert.ok(b.indexOf('<MostDesirable') < b.indexOf('<SearchBar'))
})

test('the words: plain, no long dash, nothing about cost, a home is a Cuna', () => {
  for (const f of [...PAGES, SECTION]) {
    const src = read(f)
    assert.ok(!/[\u2014\u2013]/.test(src), `${f} has a long dash`)
    const words = noComments(src)
    assert.ok(!/\bfree\b|\bfee\b|\$\d/i.test(words.replace(/LANDING\.\w+/g, '')), `${f} talks about cost`)
    assert.ok(!/\b(broker|brokerage)\b/i.test(words), `${f} names a broker`)
  }
})

// ---------------------------------------------------------------- the styles
test('home.css uses tokens only, and every rule is one of its own', () => {
  const css = noComments(read(CSS))
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), 'a hex colour')
  assert.ok(!/rgba?\(|hsla?\(/.test(css), 'a colour written by hand')
  assert.ok(!/font-family|--font-/.test(css), 'the font comes from the home page classes, not from here')
  const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map(m => m[2].trim()).filter(Boolean)
  assert.ok(selectors.length > 5)
  for (const s of selectors) for (const one of s.split(',')) assert.match(one.trim(), /^\.pvh(-[ab])?\b/, `"${one.trim()}" could reach a page outside the preview`)
  // Sizes that have a token use it.
  for (const m of css.matchAll(/(?:font-size|gap|padding[a-z-]*|margin[a-z-]*):\s*([^;]+);/g)) {
    assert.ok(!/\b\d+px\b/.test(m[1]), `a hand-written size: ${m[0]}`)
  }
})
