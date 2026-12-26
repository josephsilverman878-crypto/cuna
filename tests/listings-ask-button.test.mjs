// "Ask Cuna about this search" on Browse and under Saved, Searches; the
// listener that keeps Browse in step with a search saved from Ask Cuna; the
// Profile sentence; and two pins: Browse starts from the last search unless
// the address names one, and a signed-in person never sees the home page.
// Text checks only, plus two pure calls: no network, no database, nothing
// rendered. Run: node --test tests/listings-ask-button.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ASK_CUNA_LABEL, ASK_CUNA_AREA_NOTE, askCunaAsk, browsePath, EMPTY_FILTERS, DEFAULT_SORT,
} from '../src/lib/searchFilters.js'
import { GROUPS } from '../src/lib/capabilities.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length
// The code without its comments: a comment may quote the words on screen.
const noComments = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const between = (src, from, to) => {
  const a = src.indexOf(from)
  const b = src.indexOf(to, a + from.length)
  assert.ok(a >= 0, `"${from}" is in the file`)
  assert.ok(b > a, `"${to}" comes after "${from}"`)
  return src.slice(a, b)
}

const feed = read('src/pages/Feed.jsx')
const card = read('src/components/SavedSearchesCard.jsx')
const profile = read('src/pages/Profile.jsx')
const css = read('src/styles/pages/browse.css')
const main = read('src/main.jsx')

// ------------------------------------------------------------------ Browse
test('Browse: one "Ask Cuna about this search" button under the heading, for a visitor and a renter, with the chat on', () => {
  assert.match(feed, /OTHER_SITES_BUSY, otherSitesAsk, ASK_CUNA_LABEL, ASK_CUNA_AREA_NOTE, askCunaAsk,\n\} from '\.\.\/lib\/search'/)
  // Not behind the web search switch and not behind any new one: the chat being on is enough.
  assert.ok(feed.includes('const askOn = Boolean(chat?.enabled) && (visitor || isRenter)'))
  const tap = between(feed, 'const askAboutSearch = () => {', '\n  }\n')
  // The sentence is built from the search on screen by the ONE builder.
  assert.ok(tap.includes('const text = askCunaAsk(criteria.filters, chosenHoods.map(n => n.name))'))
  // A busy chat is not sent to again, and the person is told why.
  assert.match(tap, /if \(chat\.busy\) toast\(OTHER_SITES_BUSY\)\n\s+else \(chat\.askAbout \? chat\.askAbout : chat\.send\)\(text\)\n\s+navigate\(ROUTES\.ask\)/)
  // Drawn once, right after the heading row and before anything else in the list column.
  assert.equal(count(feed, /onClick=\{askAboutSearch\}/g), 1)
  assert.equal(count(feed, /\{ASK_CUNA_LABEL\}/g), 1)
  const list = between(feed, '<div className="br-results-head">', '<SmartSearch')
  assert.match(list, /\{ready && askOn && \(\n\s+<p className="br-ask">\n\s+<Button variant="text" size="sm" onClick=\{askAboutSearch\}>\{ASK_CUNA_LABEL\}<\/Button>\n\s+\{criteria\.area && <span className="br-ask-note">\{ASK_CUNA_AREA_NOTE\}<\/span>\}\n\s+<\/p>\n\s+\)\}/)
  // The words come from the constants, never typed a second time.
  assert.ok(!noComments(feed).includes(ASK_CUNA_LABEL), 'the label is not spelled out in Feed.jsx')
  assert.ok(!noComments(feed).includes(ASK_CUNA_AREA_NOTE), 'the area note is not spelled out in Feed.jsx')
  // The bridge to other sites is still the only literal chat.send( in the file (tests/listings-bridge.test.mjs).
  assert.equal(count(feed, /chat\.send\(/g), 1)
})

test('the sentence the button sends is the one the label promises', () => {
  assert.equal(ASK_CUNA_LABEL, 'Ask Cuna about this search')
  assert.equal(ASK_CUNA_AREA_NOTE, 'Ask Cuna cannot use a drawn area. It asks about the rest of this search.')
  assert.equal(askCunaAsk({ beds_min: '2', beds_max: '2', price_max: '4500' }, ['Park Slope']), 'Show me 2 bedroom Cunas for rent in Park Slope, up to $4,500.')
  assert.equal(askCunaAsk(EMPTY_FILTERS), 'Show me Cunas for rent in New York City.')
})

// ------------------------------------------------- Browse: the frozen list
test('Feed.jsx invariants still hold: one read and one write of the remembered search, the hidden list set once', () => {
  assert.equal(count(feed, /\bsetHiddenIds\(/g), 1)
  assert.equal(count(feed, /\bloadSearchState\([^)]/g), 1)
  assert.equal(count(feed, /\bsaveSearchState\([^)]/g), 1)
  // hasMore is still worked out from the raw page, and the first page still gets the frozen list.
  assert.match(feed, /await runSearch\(next, hidden\)/)
  assert.match(feed, /if \(refetch\) runSearch\(next, hiddenRef\.current\)/)
})

test('a search saved from Ask Cuna: the feed that was left is dropped, and Browse on screen takes the new search at once', () => {
  // Module scope: also heard while Browse is not on screen.
  assert.match(feed, /let feedCache = null\n(?:\/\/[^\n]*\n)*if \(typeof window !== 'undefined'\) window\.addEventListener\('cuna:search-saved', \(\) => \{ feedCache = null \}\)\n/)
  assert.equal(count(feed, /'cuna:search-saved'/g), 3, 'the module listener, and one add and one remove in the page')
  // The page's own listener: from its effect to the end of that effect.
  const at = feed.indexOf('const onSaved = (e) => {')
  assert.ok(at > 0)
  const effect = feed.slice(feed.lastIndexOf('useEffect(() => {', at), feed.indexOf('}, [])', at) + 6)
  assert.match(effect, /const state = e\.detail\?\.state\n/)
  // Only a renter, only once the page is ready, only for a real state object.
  assert.match(effect, /if \(!isRenter \|\| !snap\.current\?\.ready \|\| !state \|\| typeof state !== 'object'\) return/)
  // The saved search, with the view left as it is; applied through the one door.
  assert.match(effect, /criteriaFromState\(\{ \.\.\.state, view: criteriaRef\.current\.view \}\)/)
  assert.match(effect, /applyCriteria\(\{ filters, neighborhoodIds, area, sort \}, \{ refit: true, address: 'replace' \}\)/)
  assert.match(effect, /window\.addEventListener\('cuna:search-saved', onSaved\)\n\s+return \(\) => window\.removeEventListener\('cuna:search-saved', onSaved\)\n\s+\}, \[\]\)/)
  // It never touches the frozen list and never reads or writes the profile itself.
  assert.doesNotMatch(effect, /setHiddenIds|hiddenIds|loadSearchState|saveSearchState|setSessionHidden|feedCache/)
  // Nothing in Feed.jsx sends that event: it only listens.
  assert.doesNotMatch(feed, /dispatchEvent|CustomEvent/)
})

// ------------------------------------------------------- item 39, pinned
test('item 39: Browse starts from the last search, an address that names a search wins, and no history step is added', () => {
  const init = between(feed, 'async function init() {', 'async function saveRememberedTap()')
  const saved = init.indexOf('saved.state ? criteriaFromState(saved.state)')
  const address = init.indexOf('const fromAddress = searchFromParams(searchParams, hoods)')
  const write = init.indexOf("writeAddress(next, 'replace')")
  assert.ok(saved > 0, 'the last search is read first')
  assert.ok(address > saved, 'then the address, which replaces it')
  assert.ok(write > address, 'then the address is rewritten in place')
  assert.match(init, /let next = saved\.state \? criteriaFromState\(saved\.state\) : \(criteriaFromPrefs\(saved\.prefs, hoods\) \|\| criteriaFromState\(null\)\)/)
  assert.doesNotMatch(init, /writeAddress\(next, 'push'\)/)
  // An empty search gets no invented address.
  const plain = { filters: { ...EMPTY_FILTERS }, sort: DEFAULT_SORT, neighborhoodIds: [], area: null, view: 'list' }
  assert.equal(browsePath(plain, []), '/feed')
  assert.equal(browsePath({ ...plain, filters: { ...EMPTY_FILTERS, listing_type: 'rent' } }, []), '/feed')
})

test('F2: a signed-in renter is sent from the home page to Browse, so there is no home page bar to pre-fill', () => {
  const msg = 'the home page is now shown to signed-in people: see final-C.md 2.4, the home bar pre-fill was left out on purpose'
  const at = main.indexOf('<Route path="/" element={')
  assert.ok(at > 0, msg)
  const route = main.slice(at, main.indexOf('} />', at))
  assert.ok(route.includes('<Navigate to="/feed" replace />'), msg)
  assert.match(route, /user\s*(?:\/\/[^\n]*\s*)*\? \(profile\?\.role === 'renter'/, msg)
  assert.match(route, /: <Landing \/>/, msg)
})

// ---------------------------------------------------------- Saved, Searches
test('Saved, Searches: the same button beside "Show Cunas" on every row, only with the chat on', () => {
  assert.ok(card.includes("import { useChat } from '../context/ChatContext'"))
  assert.match(card, /import \{ activeFilterChips, normalizeFilters, ASK_CUNA_LABEL, ASK_CUNA_AREA_NOTE, OTHER_SITES_BUSY, askCunaAsk \} from '\.\.\/lib\/search'/)
  assert.ok(card.includes('const chat = useChat()'))
  const ask = between(card, 'function ask(row) {', '\n  }\n')
  assert.ok(ask.includes('askCunaAsk(row.filters, (row.neighborhood_ids || []).map(id => nameOf.get(id)).filter(Boolean))'))
  assert.match(ask, /if \(chat\.busy\) toast\(OTHER_SITES_BUSY\)\n\s+else \(chat\.askAbout \? chat\.askAbout : chat\.send\)\(text\)\n\s+navigate\(ROUTES\.ask\)/)
  const go = between(card, '<div className="ss-row-go">', '</div>')
  assert.ok(go.includes('>Show Cunas</Button>'))
  assert.ok(go.includes('{chat?.enabled && <Button variant="text" size="sm" onClick={() => ask(row)}>{ASK_CUNA_LABEL}</Button>}'))
  assert.ok(card.includes('{chat?.enabled && row.area_geojson && <p className="ss-ask-note">{ASK_CUNA_AREA_NOTE}</p>}'))
  assert.equal(count(card, /\{ASK_CUNA_LABEL\}/g), 1)
  assert.ok(!noComments(card).includes(ASK_CUNA_LABEL) && !noComments(card).includes(ASK_CUNA_AREA_NOTE), 'the words come from the constants')
  // What was there stays.
  assert.ok(card.includes("onClick={() => navigate('/feed?saved=' + row.id)}>Show Cunas</Button>"))
  assert.match(card, /\{rows\?\.length > 0 && \(\s+<p className="ss-intro">/)
  assert.ok(card.includes('No saved searches yet. Set filters in Browse and tap Save search.</p>'))
  assert.ok(card.includes('<h2 className="sr-only">Saved searches</h2>'))
  // The card still reaches the database only through its lib.
  assert.doesNotMatch(card, /supabase|\.from\(|\.rpc\(|\bfetch\(/)
})

// ------------------------------------------------------------------ Profile
test('Profile: the "Search preferences" line is true with the saved search in Ask Cuna on or off', () => {
  const line = 'Your starting point for Cunas for rent. Once you search in Browse, Browse uses your last search instead. Agents and owners never see these.'
  assert.ok(profile.includes(`<p className="ac-sub">${line}</p>`))
  assert.ok(!profile.includes('Where Browse starts'))
  assert.ok(!line.includes('Ask Cuna'))
  assert.doesNotMatch(line, /[—–]|\bbroker\b|\blisting/i)
})

// ------------------------------------------------------------- capabilities
test('/what-cuna-does: the "find" card names the button, still behind the chat switch, and no new card was added for it', () => {
  const items = GROUPS.flatMap(g => g.items)
  const find = items.find(i => i.id === 'find')
  assert.equal(find.text, 'Say what you want in your own words, and see the Cunas that match. In Browse, "Ask Cuna about this search" starts from your filters.')
  assert.equal(find.flag, 'CHAT_ENABLED')
  assert.ok(find.text.includes(ASK_CUNA_LABEL))
  assert.equal(items.filter(i => /saved search/i.test(i.text + ' ' + i.title) && /Ask Cuna/.test(i.text + ' ' + i.title)).length, 0, 'no card for the saved search in Ask Cuna (its switch is on the server)')
  assert.match(read('src/lib/capabilities.js'), /\/\/ api\/_chat-tools\.js: search_cuna_listings; Feed\.jsx askAboutSearch\.\n\s+id: 'find', flag: 'CHAT_ENABLED',/)
})

// ---------------------------------------------------------------------- CSS
test('browse.css: the four new rules exist and use tokens only', () => {
  for (const name of ['.br-ask', '.br-ask-note', '.ss-ask-note', '.ss-row-go']) {
    const rules = css.split('\n').filter(l => l.startsWith(name + ' {'))
    assert.equal(rules.length, 1, name)
    const body = rules[0].slice(rules[0].indexOf('{'))
    assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, name)
    // Every length is a token (0 and 1px aside).
    for (const px of body.match(/\b\d+(?:\.\d+)?(?:px|rem|em)\b/g) || []) assert.equal(px, '1px', `${name}: ${px}`)
  }
  assert.match(css, /\.br-ask \{[^}]*font-size: var\(--text-sm\);/)
  assert.match(css, /\.br-ask-note \{ font-size: var\(--text-xs\); color: var\(--text-muted\); \}/)
  assert.match(css, /\.ss-ask-note \{[^}]*font-size: var\(--text-xs\);[^}]*color: var\(--text-muted\); \}/)
  assert.match(css, /\.ss-row-go \{ display: flex; flex-wrap: wrap; align-items: center; gap: var\(--space-2\); \}/)
})
