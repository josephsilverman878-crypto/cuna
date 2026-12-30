// Browse (src/pages/Feed.jsx) after the search bar moved in: the ONE bar,
// the heading with the database's count, Sort beside it, the map loaded only
// when shown, the Save sheet's honest line, and the search kept in the
// address behind the one switch URL_SYNC. Text checks only, plus a few pure
// calls: no network, no database, nothing rendered.
// Run: node --test tests/listings-browse-address.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  browsePath, sameSearchAddress, searchFromParams, resultsHeading, placeLabel, alertsNote, filtersForAlerts,
  activeFilterChips, EMPTY_FILTERS, DEFAULT_SORT,
} from '../src/lib/searchFilters.js'
import { selectionChips } from '../src/lib/areaGroups.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length
const noComments = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const between = (src, from, to) => {
  const a = src.indexOf(from)
  const b = src.indexOf(to, a + from.length)
  assert.ok(a >= 0, `"${from}" is in the file`)
  assert.ok(b > a, `"${to}" comes after "${from}"`)
  return src.slice(a, b)
}

const feed = read('src/pages/Feed.jsx')
const code = noComments(feed)
const css = read('src/styles/pages/browse.css')

// ------------------------------------------------------------- the one bar
test('Browse draws the shared search bar, and no filter button, sheet or Rent / Buy switch of its own', () => {
  assert.ok(feed.includes("import SearchBar from '../components/search/SearchBar'"))
  assert.equal(count(code, /<SearchBar\b/g), 1)
  const bar = between(code, '<div ref={barRef} className="br-bar">', '<div ref={chipsRef}>')
  assert.match(bar, /criteria=\{criteria\} neighborhoods=\{neighborhoods\} wide=\{wide\}/)
  // Each change the bar hands over is ONE search, and it moves the map to its pins.
  assert.match(bar, /onChange=\{\(patch\) => applyCriteria\(patch, \{ refit: true \}\)\}/)
  assert.match(bar, /countFor=\{countFor\} openSignal=\{openSignal\} end=\{saveButton\}/)
  assert.doesNotMatch(bar, /<Button|<SortMenu|<Badge|Filters/)
  assert.doesNotMatch(code, /<FilterSheet|import FilterSheet|filtersOpen|Segmented|LISTING_TYPES|SlidersHorizontal|setListingType/)
})

test('/feed?filters=1 asks the bar for the filters: it bumps openSignal, and opens nothing itself', () => {
  assert.match(code, /const \[openSignal, setOpenSignal\] = useState\(0\)/)
  const effect = between(code, "const wantsFilters = searchParams.get('filters') === '1'", 'const toggleArea = useCallback(')
  assert.match(effect, /if \(!wantsFilters \|\| !ready\) return\n\s*setOpenSignal\(n => n \+ 1\)/)
  assert.equal(count(code, /setOpenSignal\(/g), 1)
})

test('Save search closes the bar\'s row: the tip keeps its one anchor, and the class that pushes it right is the bar\'s', () => {
  const button = between(code, 'const saveButton = ready && canSaveSearch && (', 'return (')
  assert.match(button, /<Button variant="text" size="sm" icon=\{BookmarkPlus\} className="sb-end" onClick=\{openSave\} \{\.\.\.SAVE_SEARCH_TIP\}>Save search<\/Button>/)
  assert.match(button, /<IconButton label="Save this search" icon=\{BookmarkPlus\} className="sb-end" onClick=\{openSave\} \{\.\.\.SAVE_SEARCH_TIP\} \/>/)
  assert.equal(count(code, /\{\.\.\.SAVE_SEARCH_TIP\}/g), 2, 'one button or the other, never a third')
  assert.match(read('src/styles/search.css'), /\.sb-end \{ margin-left: auto; \}/)
})

// ------------------------------------------------- the heading and the count
test('the heading over the list comes from resultsHeading(), with Sort beside it', () => {
  assert.match(code, /const heading = resultsHeading\(loadError \? null : total, criteria\.filters\.listing_type, placeLabel\(criteria\.neighborhoodIds, neighborhoods, criteria\.area\)\)/)
  const head = between(code, '<div className="br-results-head">', '</div>')
  assert.match(head, /<h2 className="br-count">\{heading\}<\/h2>\n\s*<SortMenu\n/)
  assert.match(head, /onChange=\{\(sort\) => applyCriteria\(\{ sort \}\)\}/)
  assert.equal(count(code, /<SortMenu\b/g), 1, 'Sort is drawn once, over the list')
  // First thing in the list column, once the first search is known.
  const list = between(code, '<section className="br-list"', '{loading ? (')
  assert.ok(list.indexOf('{ready && (\n            <div className="br-results-head">') > 0)
  assert.ok(list.indexOf('br-results-head') < list.indexOf('<SmartSearch'))
  // No number is ever made up in the page: the words are the pure function's.
  assert.equal(resultsHeading(214, 'rent', 'Brooklyn'), '214 Cunas for rent in Brooklyn')
  assert.equal(resultsHeading(1, 'sale', 'Park Slope'), '1 Cuna for sale in Park Slope')
  assert.equal(resultsHeading(null, 'rent', placeLabel([], [], null)), 'Cunas for rent in New York City')
  assert.match(css, /\.br-results-head \{ display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;/)
  assert.match(css, /\.br-count \{[^}]*font-family: var\(--font-body\); font-size: var\(--text-lg\); font-weight: 600;/)
})

test('the count is asked once per search, not waited for, and leaves out what was hidden in this visit', () => {
  const run = between(code, 'async function runSearch(crit, hidden) {', 'async function ensurePoints(')
  // Not known at the start of every search; asked beside the first page.
  assert.match(run, /setTotal\(null\)\n\s*readTotal\(crit, hidden\)\n/)
  assert.doesNotMatch(run, /await readTotal|await countListings/)
  assert.ok(run.indexOf('readTotal(crit, hidden)') < run.indexOf('await fetchPage(0, crit, hidden)'), 'the list does not wait for it')
  // The exclude: the frozen list PLUS this visit's hidden Cunas.
  assert.match(run, /countListings\(\{\n\s*filters: crit\.filters, neighborhoodIds: crit\.neighborhoodIds, area: crit\.area,\n\s*exclude: \[\.\.\.hidden, \.\.\.sessionHiddenRef\.current\],\n\s*\}\)/)
  // An answer to an older search is dropped.
  assert.match(run, /const seq = requestSeq\.current\n/)
  assert.match(run, /if \(seq !== requestSeq\.current \|\| mine !== totalSeq\.current\) return/)
  assert.match(run, /setTotal\(!error && Number\.isFinite\(count\) \? count : null\)/)
  // The sheet's "Show 42 Cunas" uses the same exclude, so the two numbers agree.
  assert.match(code, /area: criteriaRef\.current\.area, exclude: \[\.\.\.hiddenRef\.current, \.\.\.sessionHiddenRef\.current\],/)
  assert.equal(count(code, /countListings\(/g), 2, 'the heading and the sheet, nothing else')
})

test('the pages of the list and the pins still take ONLY the frozen hidden list', () => {
  const page = between(code, 'async function fetchPage(pageNum, crit, hidden) {', 'const wantsPoints =')
  assert.match(page, /exclude: hidden, page: pageNum, pageSize: PAGE,/)
  assert.doesNotMatch(page, /sessionHidden/)
  const pins = between(code, 'async function ensurePoints(crit, hidden) {', 'async function loadMore(')
  assert.match(pins, /filters: crit\.filters, neighborhoodIds: crit\.neighborhoodIds, area: crit\.area, exclude: hidden,\n/)
  assert.equal(count(pins, /exclude:/g), 1)
  // This visit's hidden Cunas come off the answer in the browser, as before.
  assert.match(pins, /\.filter\(p => !sessionHiddenRef\.current\.has\(p\.id\)\)/)
  assert.equal(count(code, /setHiddenIds\(/g), 1, 'the frozen list is still set once')
  assert.match(code, /const more = \(data \|\| \[\]\)\.length === PAGE/)
})

test('hiding a Cuna takes one off a known number; a count still on its way is asked again', () => {
  const hide = between(code, 'const hideListing = useCallback(', 'const openTour =')
  assert.match(hide, /setSessionHidden\(prev => new Set\(prev\)\.add\(listing\.id\)\)/)
  assert.match(hide, /if \(totalWaiting\.current\) readTotal\(criteriaRef\.current, hiddenRef\.current\)\n\s*else setTotal\(n => \(typeof n === 'number' && n > 0 \? n - 1 : n\)\)/)
  // Hidden elsewhere meanwhile (found on the way back from a Cuna): asked again.
  const back = between(code, 'async function refreshSwipes() {', 'async function fetchPage(')
  assert.match(back, /if \(fresh\.length === 0\) return\n/)
  assert.match(back, /readTotal\(criteriaRef\.current, hiddenRef\.current\)/)
  // The number comes back with the list after a visit to a Cuna.
  assert.match(code, /const \[total, setTotal\] = useState\(\(\) => cached\?\.total \?\? null\)/)
  assert.match(code, /pointsCount: s\.pointsCount, total: s\.total,/)
})

test('the map\'s line is given the same count, and whether a drawn area is on', () => {
  assert.match(code, /mapPinNote\(points\.length, MAP_PIN_LIMIT, pointsCount, total, \{ area: Boolean\(criteria\.area\) \}\)/)
})

// ------------------------------------------------------------ chips and map
test('the chips: a wholly picked borough is ONE chip; the row is the phone\'s, hidden from 1024px', () => {
  assert.ok(feed.includes("import { selectionChips } from '../lib/areaGroups'"))
  assert.match(code, /const placeChips = useMemo\(\(\) => selectionChips\(criteria\.neighborhoodIds, neighborhoods\), \[criteria\.neighborhoodIds, neighborhoods\]\)/)
  assert.match(code, /const chips = useMemo\(\(\) => activeFilterChips\(criteria\.filters, placeChips, criteria\.area\),/)
  assert.match(css, /@media \(min-width: 1024px\) \{\n\s*\.br-chips \{ display: none; \}\n\}/)
  // What the page relies on, called for real.
  const hoods = [
    { id: 'a', slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn', kind: 'neighborhood' },
    { id: 'b', slug: 'gowanus', name: 'Gowanus', borough: 'Brooklyn', kind: 'neighborhood' },
    { id: 'c', slug: 'astoria', name: 'Astoria', borough: 'Queens', kind: 'neighborhood' },
    { id: 'd', slug: 'sunnyside', name: 'Sunnyside', borough: 'Queens', kind: 'neighborhood' },
  ]
  const chips = activeFilterChips(EMPTY_FILTERS, selectionChips(['a', 'b', 'c'], hoods), null)
  assert.deepEqual(chips.map(c => c.label), ['All Brooklyn', 'Astoria'])
  assert.deepEqual(chips[0].patch, { neighborhoodIds: ['c'] }, 'taking the borough off removes every one of its ids')
  assert.deepEqual(chips[1].patch, { neighborhoodIds: ['a', 'b'] })
})

test('the map, its pins and the draw tool are downloaded only when the map is shown', () => {
  assert.match(feed, /^const FeedMap = lazy\(\(\) => import\('\.\.\/components\/FeedMap'\)\)$/m)
  assert.doesNotMatch(feed, /^import FeedMap\b/m)
  assert.doesNotMatch(feed, /from '\.\.\/components\/(FeedMap|MapView)'/)
  assert.doesNotMatch(feed, /mapbox-gl/)
  // Under the same condition as before, behind a boundary: a failed download leaves the list standing.
  const pane = between(code, '{mapsEnabled() && (mapEver || mapOnScreen) && (', '</aside>')
  assert.match(pane, /<ChunkBoundary compact className="br-map-box br-map-failed">\n\s*<Suspense fallback=\{<div className="br-map-box" \/>\}>\n\s*<FeedMap\n\s*ref=\{mapApi\}/)
  // Every use of the map's handle already allows for "not there yet".
  assert.equal(count(code, /mapApi\.current\./g), 0)
  assert.ok(count(code, /mapApi\.current\?\./g) >= 6)
})

// ------------------------------------------------------------ the Save sheet
test('the Save sheet says what will really be stored, and the request for what alerts understand is not in the page', () => {
  assert.match(feed, /import \{ createSavedSearch, getSavedSearch, alertKeys \} from '\.\.\/lib\/savedSearches'/)
  assert.doesNotMatch(code, /saved_search_alert_keys|supabase|\.rpc\(/)
  const open = between(code, 'async function openSave() {', 'async function saveSearch() {')
  // Asked only for a renter, and only when the search has a bed top or a date.
  assert.ok(open.indexOf('if (!isRenter) return') < open.indexOf('alertKeys('), 'a visitor never asks')
  assert.match(open, /const keys = asked\.beds_max !== undefined \|\| asked\.move_in !== undefined \? await alertKeys\(\) : saveKeys/)
  assert.equal(count(code, /alertKeys\(/g), 1)
  // The suggested name and the summary are built from the filters alerts can use.
  assert.match(open, /setSaveName\(summaryOf\(activeFilterChips\(filtersForAlerts\(criteria\.filters, keys\), placeChips, criteria\.area\)\)\.slice\(0, 60\)\)/)
  assert.match(code, /const summary = summaryOf\(activeFilterChips\(filtersForAlerts\(criteria\.filters, saveKeys\), placeChips, criteria\.area\)\)/)
  assert.match(code, /const saveNote = alertsNote\(criteria\.filters, saveKeys\)/)
  const sheet = between(code, 'title="Save this search"', '</Sheet>')
  assert.match(sheet, /<p className="br-save-text">\{summary\}\. You get an alert when a new Cuna matches\.<\/p>\n\s*\{saveNote && <p className="br-save-text">\{saveNote\}<\/p>\}/)
  // Saved once, with the search as it is: the library stores the right set.
  const save = between(code, 'async function saveSearch() {', 'const countFor =')
  assert.equal(count(code, /createSavedSearch\(/g), 1)
  assert.match(save, /name, filters: criteria\.filters, neighborhoodIds: criteria\.neighborhoodIds, area: criteria\.area,/)
  // The words, for real: before the owner's script alerts know neither key.
  const f = { ...EMPTY_FILTERS, beds_min: '1', beds_max: '2' }
  assert.equal(alertsNote(f, null), 'Alerts cannot use a top number of bedrooms yet, so this search is saved as 1+ beds.')
  assert.deepEqual(activeFilterChips(filtersForAlerts(f, null), [], null).map(c => c.label), ['1+ beds'])
  assert.equal(alertsNote(f, new Set(['beds_max', 'move_in'])), '')
  assert.deepEqual(activeFilterChips(filtersForAlerts(f, ['beds_max']), [], null).map(c => c.label), ['1 to 2 beds'])
})

// ------------------------------------------------------- the address, step 2
test('one switch: URL_SYNC is declared once, and everything that keeps the address is behind it', () => {
  assert.equal(count(feed, /const URL_SYNC = true/g), 1)
  assert.equal(count(feed, /const URL_SYNC\b/g), 1)
  assert.match(feed, /\/\/ The search is kept in the address \(Back works, a link can be shared\)\. Set to\n\/\/ false to go back to: read once on arrival, then cleared\.\nconst URL_SYNC = true\n/)
  // The writer does nothing with the switch off.
  const writer = between(code, 'function writeAddress(crit, mode) {', 'async function init() {')
  assert.match(writer, /^function writeAddress\(crit, mode\) \{[^\n]*\n\s*if \(!URL_SYNC\) return\n/)
  // The older wipes stay, each on the far side of the switch.
  assert.equal(count(code, /setSearchParams\(/g), 4)
  assert.match(code, /if \(URL_SYNC\) writeAddress\(criteriaRef\.current, 'replace'\)\n\s*else setSearchParams\(\{\}, \{ replace: true \}\)/)
  assert.match(code, /if \(URL_SYNC\) \{ writeAddress\(criteriaRef\.current, 'replace'\); return \}\n\s*const rest = new URLSearchParams\(searchParams\)/)
  assert.match(code, /if \(URL_SYNC\) \{ writeAddress\(criteriaRef\.current, 'replace'\); return \}\n\s*setSearchParams\(mapShowing \? \{ map: '1' \} : \{\}, \{ replace: true \}\)/)
  // The older "the view follows ?map=1" effect steps aside for the one below.
  assert.match(code, /if \(URL_SYNC\) return[^\n]*\n\s*if \(!ready\) \{ lastMapParam\.current = mapParam; return \}/)
})

test('writeAddress is the one writer: it reads only refs and never spells the address by hand', () => {
  const writer = between(code, 'function writeAddress(crit, mode) {', 'async function init() {')
  assert.match(writer, /const to = browsePath\(crit, hoodsRef\.current, \{ map: crit\.view === 'map' && mapsEnabled\(\) \}\)/)
  assert.match(writer, /const here = locationRef\.current\.pathname \+ locationRef\.current\.search\n\s*if \(to === here\) return\n\s*ownAddress\.current = to\n\s*navigateRef\.current\(to, \{ replace: mode !== 'push' \}\)/)
  assert.doesNotMatch(writer, /\bnavigate\(|\blocation\.|searchParams|neighborhoods\b|criteria\b(?!Ref)/, 'refs only: toggleArea keeps the first render\'s copy')
  assert.match(code, /const navigateRef = useRef\(navigate\)\n\s*navigateRef\.current = navigate\n/)
  assert.match(code, /const locationRef = useRef\(location\)\n\s*locationRef\.current = location\n/)
  // The list of neighborhoods is in the ref before init() writes: without it no place could be written.
  const init = between(code, 'async function init() {', 'async function saveRememberedTap()')
  assert.match(init, /setNeighborhoods\(hoods\)\n\s*hoodsRef\.current = hoods/)
  // Nothing else builds an address for Browse.
  assert.doesNotMatch(feed, /searchToParams/)
  assert.doesNotMatch(code, /navigate\(['"`]\/feed|['"`]\/feed\?|['"`]\?type=|type=rent|&map=1/)
  assert.equal(count(code, /navigateRef\.current\(/g), 1)
})

test('a change made with the bar, a chip, Clear all or the sort adds a step; a tap on the map and List / Map rewrite it', () => {
  const apply = between(code, 'function applyCriteria(patch,', 'const applyKey =')
  assert.match(apply, /function applyCriteria\(patch, \{ refetch = true, refit = false, address = 'push' \} = \{\}\) \{/)
  // The ref is brought up to date at once, then the address is written from it.
  assert.match(apply, /setCriteria\(next\)\n\s*criteriaRef\.current = next\n\s*if \(address !== 'none'\) writeAddress\(next, address\)/)
  assert.ok(apply.indexOf('writeAddress(next, address)') < apply.indexOf('if (refetch) runSearch(next, hiddenRef.current)'))
  // Replace: the three map taps and the view.
  assert.match(code, /const MAP_TAP = \{ address: 'replace' \}/)
  assert.equal(count(code, /, MAP_TAP\)/g), 3)
  assert.match(code, /function setView\(view\) \{ applyCriteria\(\{ view \}, \{ refetch: false, address: 'replace' \}\) \}/)
  // Push (the default): the bar, the chips, Clear all, the sort.
  assert.match(code, /onChange=\{\(patch\) => applyCriteria\(patch, \{ refit: true \}\)\}/)
  assert.match(code, /onRemove=\{\(patch\) => applyCriteria\(patch, \{ refit: true \}\)\} onClear=\{clearAll\}/)
  assert.match(code, /const clearAll = \(\) => applyCriteria\(clearFiltersPatch\(criteria\.filters\), \{ refit: true \}\)/)
  assert.match(code, /onChange=\{\(sort\) => applyCriteria\(\{ sort \}\)\}/)
  // A search handed over by the chat rewrites the step it arrived on.
  const chat = between(code, 'const applyKey =', 'const wantsFilters =')
  assert.match(chat, /\}, \{ refit: true, address: 'none' \}\)/)
})

test('Back, Forward and links: ONE effect follows an address this page did not write, with no loop', () => {
  const effect = between(code, 'const here = location.pathname + location.search', 'const mapParam =')
  assert.match(effect, /useEffect\(\(\) => \{\n\s*if \(!URL_SYNC \|\| !ready\) return\n\s*if \(here === ownAddress\.current\) return\n/)
  // Its own write still on its way is waited for, not mistaken for Back.
  assert.match(effect, /if \(here !== locationRef\.current\.pathname \+ locationRef\.current\.search\) return\n/)
  // apply, saved and filters belong to their own handlers.
  assert.match(effect, /if \(searchParams\.get\('apply'\) \|\| searchParams\.get\('saved'\) \|\| searchParams\.get\('filters'\) === '1'\) return\n\s*ownAddress\.current = here\n/)
  // A search in the address is that search; none by Back is the empty Rent search; none by a link keeps the search.
  assert.match(effect, /const asked = searchFromParams\(searchParams, hoods\)/)
  assert.match(effect, /\? \{ filters: asked\.filters, neighborhoodIds: asked\.neighborhoodIds, area: asked\.area, sort: asked\.sort \|\| DEFAULT_SORT \}\n\s*: navigationType === 'POP' \? \{ \.\.\.criteriaFromState\(null\) \} : null/)
  // The header's Rent or Buy keeps the view; any other address names its own.
  assert.match(effect, /const view = kindLink \? now\.view : \(searchParams\.get\('map'\) === '1' && mapsEnabled\(\) \? 'map' : 'list'\)/)
  // Read again only when the search or its order really differs; never written back as a new step.
  assert.match(effect, /const changed = Boolean\(want\) && browsePath\(want, hoods\) !== browsePath\(now, hoods\)\n\s*const next = changed \? \{ \.\.\.want, view \} : \{ \.\.\.now, view \}\n\s*applyCriteria\(next, \{ refetch: changed, refit: changed, address: 'none' \}\)\n\s*writeAddress\(next, 'replace'\)/)
  assert.match(effect, /\}, \[here, ready\]\)/)
  assert.doesNotMatch(effect, /setHiddenIds|getMySwipes|hiddenIds\b/, 'the frozen list is used as it is')
  assert.match(code, /const navigationType = useNavigationType\(\)/)
  assert.match(code, /const ownAddress = useRef\(location\.pathname \+ location\.search\)/)
})

test('back from a Cuna: the list is put back when the address names the very search that was left', () => {
  const cache = between(code, 'function readCache(userId, params) {', 'const pointsKeyOf =')
  assert.match(cache, /if \(params\.get\('saved'\) \|\| params\.get\('apply'\)\) return null\n/)
  assert.match(cache, /if \(hasSearchParams\(params\) && !\(URL_SYNC && sameSearchAddress\(params, c\.criteria, c\.neighborhoods\)\)\) return null\n\s*return c\n/)
  // Put back at an address without the search (the menu's link): the address is brought up to date.
  const mount = between(code, 'useEffect(() => {\n    if (cached) {', 'return () => {')
  assert.match(mount, /if \(URL_SYNC && searchParams\.get\('filters'\) !== '1'\) writeAddress\(criteriaRef\.current, 'replace'\)\n\s*refreshSwipes\(\)\n\s*\} else init\(\)/)

  // The rule itself, for real. The address Browse writes for a search always reads back as that search.
  const hoods = [
    { id: 'a', slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn', kind: 'neighborhood' },
    { id: 'b', slug: 'gowanus', name: 'Gowanus', borough: 'Brooklyn', kind: 'neighborhood' },
    { id: 'c', slug: 'astoria', name: 'Astoria', borough: 'Queens', kind: 'neighborhood' },
    { id: 'd', slug: 'sunnyside', name: 'Sunnyside', borough: 'Queens', kind: 'neighborhood' },
  ]
  const area = { type: 'Polygon', coordinates: [[[-73.99, 40.7], [-73.98, 40.7], [-73.98, 40.71], [-73.99, 40.7]]] }
  const searches = [
    { filters: { ...EMPTY_FILTERS }, neighborhoodIds: [], area: null, sort: DEFAULT_SORT },
    { filters: { ...EMPTY_FILTERS, price_max: '4000' }, neighborhoodIds: [], area: null, sort: DEFAULT_SORT },
    { filters: { ...EMPTY_FILTERS, price_max: '4000', beds_min: '1', beds_max: '3', baths_min: '1.5' }, neighborhoodIds: ['c'], area: null, sort: 'price_asc' },
    { filters: { ...EMPTY_FILTERS, listing_type: 'sale', price_min: '900000' }, neighborhoodIds: ['a', 'b'], area, sort: DEFAULT_SORT },
    { filters: { ...EMPTY_FILTERS, move_in: '2027-03-01', pets: ['allowed'], amenities: ['Doorman'] }, neighborhoodIds: ['a', 'c'], area: null, sort: DEFAULT_SORT },
  ]
  const paramsOf = (path) => new URLSearchParams(path.split('?')[1] || '')
  for (const s of searches) {
    for (const map of [false, true]) {
      const path = browsePath(s, hoods, { map })
      assert.equal(sameSearchAddress(paramsOf(path), s, hoods), true, path)
      // Written again from what was read: the same address, so the page never rewrites in a loop.
      const back = searchFromParams(paramsOf(path), hoods)
      const again = back ? { ...back, sort: back.sort || DEFAULT_SORT } : searches[0]
      assert.equal(browsePath(again, hoods, { map }), path, 'one form, there and back')
    }
  }
  // A different search in the address is never mistaken for the one that was left.
  for (const s of searches.slice(1)) {
    assert.equal(sameSearchAddress(paramsOf(browsePath(searches[0], hoods)), s, hoods), false)
    assert.equal(sameSearchAddress(paramsOf('/feed?type=rent&price_max=4001'), s, hoods), false)
  }
  // The view is not part of the search.
  assert.equal(sameSearchAddress(paramsOf('/feed?type=rent&price_max=4000&map=1'), searches[1], hoods), true)
})

test('the way back from sign-up carries the whole search, written by the same function', () => {
  assert.match(code, /const feedAddress = \(\) => browsePath\(criteriaRef\.current, hoodsRef\.current\)/)
  assert.match(code, /\{visitor && <PublicHeader next=\{browsePath\(criteria, neighborhoods\)\} \/>\}/)
  // Nothing chosen is still plain /feed, so a renter who signs in keeps their own remembered search.
  assert.equal(browsePath({ filters: { ...EMPTY_FILTERS }, neighborhoodIds: [], area: null, sort: DEFAULT_SORT }, []), '/feed')
})

// ------------------------------------------------------------------ the css
test('browse.css: the bar leaves its row to the search bar, the filter sheet\'s old rules are gone, tokens only', () => {
  const bar = /\.br-bar \{([^}]*)\}/.exec(css)
  assert.ok(bar)
  assert.match(bar[1], /position: sticky; top: 0; z-index: var\(--z-sticky\);/)
  assert.doesNotMatch(bar[1], /display: flex|gap:/, 'the bar component lays itself out')
  assert.doesNotMatch(css, /\.br-bar > \*|\.br-bar-end|\.br-bar-count|\.br-bar \.br-sort/)
  assert.doesNotMatch(css, /\.fs-[a-z]/, 'FilterSheet uses the sb- classes in search.css now')
  assert.doesNotMatch(read('src/components/FilterSheet.jsx'), /fs-[a-z]|browse\.css/)
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(plain, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  // Every new word on the page keeps the house style.
  for (const s of ['Save search', 'Save this search', 'Sign up to save searches and get alerts.']) assert.doesNotMatch(s, /[—–]/)
  assert.doesNotMatch(feed, /—/)
})
