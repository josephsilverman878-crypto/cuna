// Shared ground for the header, home page and wording work: the words the
// database writes shown as "Cuna" (src/lib/cunaWords.js), the one
// neighborhood matcher (src/lib/areaMatch.js), the "Sign in" link with its
// person icon, the home page's font in the font list, and the sentence in
// the signed-out chat list.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cunaWords } from '../src/lib/cunaWords.js'
import { findAreas, foldText } from '../src/lib/areaMatch.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

// ---------------------------------------------------------------- cunaWords
test('a database sentence says Cuna, and what a person typed is never rewritten', () => {
  assert.equal(
    cunaWords('New listing matches your saved search "Brooklyn listings"'),
    'New Cuna matches your saved search "Brooklyn listings"')
  assert.equal(
    cunaWords('New listing matches your saved search \u201CBrooklyn listings\u201D'),
    'New Cuna matches your saved search \u201CBrooklyn listings\u201D')
  assert.equal(
    cunaWords('"My listing" has 2 new listings. Listings like it are posted often.'),
    '"My listing" has 2 new Cunas. Cunas like it are posted often.')
  assert.equal(
    cunaWords('A listing cannot change between rent and sale. Post a new listing instead.'),
    'A Cuna cannot change between rent and sale. Post a new Cuna instead.')
  assert.equal(cunaWords('This listing is no longer available.'), 'This Cuna is no longer available.')
  assert.equal(cunaWords('Listing saved. Listings are checked daily.'), 'Cuna saved. Cunas are checked daily.')
  assert.equal(cunaWords('Is it gone? Listing removed.'), 'Is it gone? Cuna removed.')
})

test('names, terms of the trade and other words are left alone', () => {
  assert.equal(cunaWords('Listing agents must be in your brokerage.'), 'Listing agents must be in your brokerage.')
  assert.equal(cunaWords('Ask the listing agent.'), 'Ask the listing agent.')
  assert.equal(cunaWords('You joined NYC Listings Group.'), 'You joined NYC Listings Group.')
  assert.equal(cunaWords('Listings Group LLC invited you'), 'Listings Group LLC invited you')
  assert.equal(cunaWords('Welcome. Listing Partners NYC added a listing.'), 'Welcome. Listing Partners NYC added a Cuna.')
  assert.equal(
    cunaWords('Saved search "He said "listing" twice" has a new listing'),
    'Saved search "He said "listing" twice" has a new Cuna')
  assert.equal(cunaWords('De-listed'), 'De-listed')
  assert.equal(cunaWords('No longer listed'), 'No longer listed')
  assert.equal(cunaWords('Relist it from your dashboard.'), 'Relist it from your dashboard.')
  assert.equal(cunaWords("This listing's photos are missing."), "This listing's photos are missing.")
  assert.equal(cunaWords('This home is now on Cuna.'), 'This home is now on Cuna.')
  assert.equal(cunaWords(''), '')
})

test('anything that is not text comes back as it came', () => {
  assert.equal(cunaWords(null), null)
  assert.equal(cunaWords(undefined), undefined)
  assert.equal(cunaWords(42), 42)
  const row = { message: 'a listing' }
  assert.equal(cunaWords(row), row)
})

// ---------------------------------------------------------------- areaMatch
const AREAS = [
  { id: 1, slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn' },
  { id: 2, slug: 'parkchester', name: 'Parkchester', borough: 'Bronx' },
  { id: 3, slug: 'sunset-park', name: 'Sunset Park', borough: 'Brooklyn' },
  { id: 4, slug: 'astoria', name: 'Astoria', borough: 'Queens' },
]
const names = (rows) => rows.map(r => r.name)

test('one matcher: names that start with the text, then a later word, then anywhere', () => {
  assert.deepEqual(names(findAreas(AREAS, 'park')), ['Park Slope', 'Parkchester', 'Sunset Park'])
  assert.deepEqual(names(findAreas(AREAS, 'PARK ')), ['Park Slope', 'Parkchester', 'Sunset Park'])
  assert.deepEqual(names(findAreas(AREAS, 'sl')), ['Park Slope'])
  // "ark" starts no name and no word: the order of the list is kept.
  assert.deepEqual(names(findAreas(AREAS, 'ark')), ['Park Slope', 'Parkchester', 'Sunset Park'])
  // A start beats a later word even when it comes later in the list.
  assert.deepEqual(names(findAreas([AREAS[2], AREAS[0]], 'park')), ['Park Slope', 'Sunset Park'])
  assert.deepEqual(findAreas(AREAS, ''), [])
  assert.deepEqual(findAreas(AREAS, '   '), [])
  assert.deepEqual(findAreas(AREAS, 'zzz'), [])
  assert.deepEqual(findAreas(null, 'park'), [])
  assert.deepEqual(findAreas(undefined, 'park'), [])
})

test('the matcher hands back the same rows, capped, and skips a row with no name', () => {
  const one = findAreas(AREAS, 'park', { limit: 1 })
  assert.equal(one.length, 1)
  assert.equal(one[0], AREAS[0], 'the same object, not a copy')
  assert.equal(findAreas(AREAS, 'astoria')[0], AREAS[3])
  const many = Array.from({ length: 12 }, (_, i) => ({ id: i, slug: 'p' + i, name: 'Park ' + i, borough: 'Queens' }))
  assert.equal(findAreas(many, 'park').length, 8, 'eight unless told otherwise')
  assert.deepEqual(names(findAreas([{ id: 9 }, null, { id: 8, name: '' }, ...AREAS], 'ast')), ['Astoria'])
})

test('names and typed text are compared the same way', () => {
  assert.equal(foldText('Bedford-Stuyvesant'), 'bedford stuyvesant')
  assert.equal(foldText("  Hell's   Kitchen "), 'hell s kitchen')
  assert.equal(foldText('Café'), 'cafe')
  assert.equal(foldText(null), '')
  assert.deepEqual(names(findAreas([{ id: 1, slug: 'bed-stuy', name: 'Bedford-Stuyvesant', borough: 'Brooklyn' }], 'stuy')), ['Bedford-Stuyvesant'])
})

test('whole boroughs are offered only when asked for; the default answer is what it always was', () => {
  // The header's quick search passes no option and never gets an "All ..." row.
  assert.deepEqual(names(findAreas(AREAS, 'bro')), [])
  assert.deepEqual(names(findAreas(AREAS, 'queens')), [])
  assert.deepEqual(names(findAreas(AREAS, 'park', { boroughs: false })), ['Park Slope', 'Parkchester', 'Sunset Park'])
  // With the option: the borough first, as one row that carries its neighborhoods' ids.
  const rows = findAreas(AREAS, 'bro', { boroughs: true })
  assert.deepEqual(names(rows), ['All Brooklyn', 'All Bronx'])
  assert.deepEqual(rows[0], { id: 'boro:brooklyn', slug: 'brooklyn', name: 'All Brooklyn', borough: 'Brooklyn', whole: true, ids: [1, 3] })
  assert.deepEqual(names(findAreas(AREAS, 'all q', { boroughs: true })), ['All Queens'])
  assert.deepEqual(names(findAreas(AREAS, 'park', { boroughs: true })), ['Park Slope', 'Parkchester', 'Sunset Park'])
  assert.deepEqual(names(findAreas(AREAS, 'b', { boroughs: true, limit: 1 })), ['All Brooklyn'], 'a borough counts toward the limit')
  assert.equal(findAreas(AREAS, 'ast', { boroughs: true })[0], AREAS[3], 'neighborhoods are still the same row objects')
})

test('the two word helpers are pure: no imports, so they run anywhere', () => {
  for (const f of ['src/lib/cunaWords.js', 'src/lib/areaMatch.js']) {
    assert.doesNotMatch(read(f), /^\s*import\s/m, f)
    assert.doesNotMatch(read(f), /import\.meta|window\.|document\./, f)
  }
})

// --------------------------------------------------------------- SignInLink
test('Sign in is one shared link with a person icon that a screen reader skips', () => {
  const src = read('src/components/shell/SignInLink.jsx')
  assert.ok(src.includes('export default function SignInLink({ to, className = \'\' })'))
  assert.ok(src.includes('aria-hidden="true"'))
  assert.ok(src.includes('signin-link'))
  assert.ok(src.includes('<span>Sign in</span>'))
  assert.match(src, /import \{ User \} from 'lucide-react'/)
  assert.ok(read('src/components/shell/index.js').includes("export { default as SignInLink } from './SignInLink'"))
  const css = read('src/styles/components.css')
  assert.ok(css.includes('.signin-link svg { flex-shrink: 0; }'))
  assert.ok(css.includes('@media (max-width: 359.98px) { .signin-link svg { display: none; } }'))
})

// -------------------------------------------------------------------- fonts
test('the home page font is in the one font list, at the weights it is used in', () => {
  const html = read('index.html')
  const urls = [...html.matchAll(/href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/g)].map(m => m[1])
  assert.equal(urls.length, 3)
  assert.equal(new Set(urls).size, 1, 'one font list, named three times')
  for (const url of urls) {
    assert.ok(url.includes('&family=Lora:wght@400;500&'), 'Lora at 400 and 500, never 600')
    assert.match(url, /display=swap$/)
  }
  assert.equal(urls[0], 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@400;500;600&family=Lora:wght@400;500&display=swap')
  assert.ok(read('src/styles/tokens.css').includes("--font-home: 'Lora', Georgia, serif;"))
})

// ------------------------------------------------------------ the chat list
test('the signed-out chat list says plainly what happens to the chat', () => {
  const src = read('src/components/chat/ChatSidebar.jsx')
  assert.ok(src.includes('<p>Sign in to save your chats. Without an account, this chat is gone when you close the tab.</p>'))
  assert.ok(!src.includes('lives in this tab'))
})
