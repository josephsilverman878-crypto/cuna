// The "Select your neighborhood" window, the area map, the borough tabs with
// their district groups, the rebuilt /neighborhoods page, and the two pairs
// of brick-outlined buttons. Source text of those files, plus the pure
// grouping they draw from.
// Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { BOROUGH_TABS, groupAreas, pickState, toggleIds } from '../src/lib/areaGroups.js'
import { findAreas } from '../src/lib/areaMatch.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(jsx|js)$/.test(e.name) ? [new URL(e.name, d)] : [])

const picker = read('src/components/AreaPicker.jsx')
const map = read('src/components/AreaMap.jsx')
const browser = read('src/components/AreaBrowser.jsx')
const page = read('src/pages/Neighborhoods.jsx')
const hood = read('src/pages/Neighborhood.jsx')
const css = read('src/styles/pages/public.css')

// --------------------------------------------------------------- the window
test('the window: its title, a draft, Reset and Apply (n), and the same props as before', () => {
  assert.match(picker, /export default function AreaPicker\(\{ open, onClose, neighborhoods = \[\], selectedIds = \[\], onApply \}\)/)
  assert.match(picker, /<Sheet\n\s*open=\{open\} onClose=\{onClose\} title="Select your neighborhood" size="xl"/)
  // The button counts the neighborhoods ticked; with none it is plain "Apply".
  assert.ok(picker.includes("{picked > 0 ? `Apply (${picked})` : 'Apply'}"))
  assert.match(picker, /<Button variant="text" onClick=\{\(\) => setDraft\(\[\]\)\} disabled=\{draft\.length === 0\}>Reset<\/Button>/)
  // Ticks are a draft: only Apply hands them back, and then the window closes.
  assert.match(picker, /const apply = \(\) => \{ onApply\?\.\(draft\); onClose\?\.\(\) \}/)
  assert.equal(count(picker, /onApply\?\.\(/g), 1, 'closing with the X or Escape hands nothing back')
  // Each opening starts from what the search holds.
  assert.match(picker, /if \(!open\) return\n\s*setDraft\(selectedIds \|\| \[\]\)/)
  // A shape tapped on the map ticks or unticks, opens that borough's tab and shows the row.
  assert.match(picker, /setDraft\(d => toggleIds\(d, \[id\], !d\.includes\(id\)\)\)/)
  assert.match(picker, /if \(where\) setBorough\(where\)\n\s*setRevealId\(id\)/)
  assert.ok(picker.includes("hint={picked === 0 ? 'Tap an area on the map to pick it' : ''}"))
  // It draws the shared tabs and list in pick mode; it has no list of its own.
  assert.match(picker, /<AreaBrowser\n\s*mode="pick" neighborhoods=\{neighborhoods\} codes=\{codes\}/)
  assert.doesNotMatch(picker, /type="checkbox"/)
})

test('the window and the page ask for the area codes once, and wait for nothing', () => {
  for (const [name, src] of [['AreaPicker.jsx', picker], ['Neighborhoods.jsx', page]]) {
    assert.equal(count(src, /listAreaCodes\(\)/g), 1, name)
    // The answer (or null) becomes `codes`; the list is drawn before it arrives.
    assert.match(src, /listAreaCodes\(\)\.then\(answer => \{ if \(!cancelled\) setCodes\(answer \|\| null\) \}\)/, name)
    assert.match(src, /const \[codes, setCodes\] = useState\(null\)/, name)
    assert.doesNotMatch(src, /await listAreaCodes/, name)
  }
  // Neither the list nor the map asks the database for the codes itself.
  assert.doesNotMatch(noComments(browser), /listAreaCodes|supabase|fetch\(/)
  assert.doesNotMatch(noComments(map), /listAreaCodes|supabase|fetch\(/)
})

// ------------------------------------------------------------------ the map
test('the map is loaded only when it is shown, and never with the page', () => {
  // Mapbox itself comes through MapView and loadMapbox(), on demand.
  for (const [name, src] of [['AreaMap.jsx', map], ['AreaBrowser.jsx', browser], ['AreaPicker.jsx', picker], ['Neighborhoods.jsx', page]]) {
    assert.doesNotMatch(src, /from\s+['"]mapbox-gl|import\(['"]mapbox-gl|require\(['"]mapbox-gl/, name)
  }
  assert.match(map, /import MapView from '\.\/MapView'/)
  // AreaMap is behind lazy() in both hosts, inside Suspense, and only when maps are on.
  assert.match(picker, /const AreaMap = lazy\(\(\) => import\('\.\/AreaMap'\)\)/)
  assert.match(page, /const AreaMap = lazy\(\(\) => import\('\.\.\/components\/AreaMap'\)\)/)
  for (const [name, src] of [['AreaPicker.jsx', picker], ['Neighborhoods.jsx', page]]) {
    assert.doesNotMatch(src, /import AreaMap from/, name)
    assert.match(src, /const withMap = mapsEnabled\(\) && !mapOff/, name)
    assert.match(src, /\{withMap && \(\n\s*<div className="pp-area-(win|page)-map">\n\s*<Suspense fallback=/, name)
    // A device that cannot draw a map: the column goes, the list stays.
    assert.match(src, /onError=\{\(\) => setMapOff\(true\)\}/, name)
  }
  // The feed's own map is not mounted here.
  for (const src of [map, picker, page, browser]) assert.doesNotMatch(src, /FeedMap/)
})

test('the map: the layers, brick for picked areas, a tap only on a neighborhood', () => {
  for (const id of ['areas-other-fill', 'areas-fill', 'areas-selected-fill', 'areas-line', 'areas-selected-line', 'areas-hover-line', 'areas-label']) {
    assert.ok(map.includes(`id: '${id}'`), id)
  }
  assert.match(map, /id: 'areas-selected-fill'[^}]*\n[^}]*\n\s*paint: \{ 'fill-color': MAP_COLORS\.brick,/)
  assert.match(map, /id: 'areas-selected-line'[^}]*\n[^}]*\n\s*paint: \{ 'line-color': MAP_COLORS\.brickDark,/)
  // Parks, cemeteries and airports are drawn and never answer a tap.
  assert.match(map, /id: 'areas-fill', type: 'fill', source: SRC_AREAS,\n\s*filter: \['==', \['get', 'kind'\], 'neighborhood'\]/)
  assert.match(map, /queryRenderedFeatures\(e\.point, \{ layers: \['areas-fill'\] \}\)\[0\]\n\s*if \(hood\?\.properties\?\.id\) propsRef\.current\.onToggleArea\?\.\(hood\.properties\.id, hood\.properties\)/)
  // The outline under the pointer is a feature state, on a source that keeps text ids.
  assert.match(map, /promoteId: 'id'/)
  assert.match(map, /\['boolean', \['feature-state', 'hover'\], false\]/)
  assert.match(map, /map\.setFeatureState\(\{ source: SRC_AREAS, id: next \}, \{ hover: true \}\)/)
  // A borough tab moves the map; a change of its box resizes it.
  assert.match(map, /map\.fitBounds\(box, \{ padding: 24, duration \}\)/)
  assert.match(map, /new ResizeObserver\(\(\) => \{ try \{ map\.resize\(\) \}/)
  // Shapes that did not load: the map stays, with one line.
  assert.ok(map.includes('Neighborhood outlines did not load. The list still works.'))
  // Colours inside the map come from MAP_COLORS only.
  assert.doesNotMatch(noComments(map), /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
})

// ------------------------------------------------------- the tabs and the list
test('the list: borough tabs in the tabs\' own order, groups from groupAreas, one matcher', () => {
  assert.match(browser, /import \{ BOROUGH_TABS, groupAreas, pickState, toggleIds \} from '\.\.\/lib\/areaGroups'/)
  assert.match(browser, /import \{ findAreas \} from '\.\.\/lib\/areaMatch'/)
  assert.match(browser, /groupAreas\(neighborhoods, codes\)/)
  // Only a borough that has neighborhoods gets a tab.
  assert.match(browser, /const tabs = BOROUGH_TABS\.map\(name => boroughs\.find\(b => b\.borough === name\)\)\.filter\(Boolean\)/)
  assert.match(browser, /role="tablist" aria-label="Borough" onKeyDown=\{onTabKey\}/)
  assert.match(browser, /role="tab"/)
  assert.match(browser, /role="tabpanel"/)
  for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) assert.ok(browser.includes(`e.key === '${key}'`), key)
  // The mixed look of a checkbox can only be set from code.
  assert.match(browser, /box\.current\.indeterminate = state === 'some'/)
  assert.match(browser, /state=\{pickState\(selectedIds, open\.ids\)\} onChange=\{\(on\) => set\(open\.ids, on\)\}>\n\s*All \{open\.borough\}/)
  assert.match(browser, /state=\{pickState\(selectedIds, g\.ids\)\} onChange=\{\(on\) => set\(g\.ids, on\)\}/)
  // When a borough has no groups it is one A to Z list: the data decides, not this file.
  assert.match(browser, /className=\{open\.grouped \? 'pp-area-groups' : 'pp-area-groups pp-area-flat'\}/)
  assert.doesNotMatch(browser, /DISTRICT_NAMES|CUSTOM_DISTRICTS|districtOf/)
  // No parent areas: the data has none, and nothing here pretends otherwise.
  assert.doesNotMatch(browser + picker + page, /parent_id|group_name/)
})

test('browse mode: every name is a real link to its page; pick mode: a checkbox', () => {
  assert.match(browser, /<Link \{\.\.\.common\} to=\{'\/neighborhoods\/' \+ n\.slug\}/)
  assert.match(browser, /<input type="checkbox" checked=\{on\} onChange=\{\(e\) => set\(\[n\.id\], e\.target\.checked\)\}/)
  assert.match(browser, /\{pick \? \(\n\s*<label \{\.\.\.common\}>/)
  // One link above the names searches the whole borough.
  assert.match(browser, /<Link className="pp-link" to=\{'\/feed\?type=rent&boro=' \+ open\.slug\}>Search Cunas in all of \{open\.borough\}<\/Link>/)
  // Typing: matches from every borough, or plain words and a way back.
  assert.match(browser, /findAreas\(neighborhoods, text, \{ limit: 12 \}\)/)
  assert.match(browser, /title="No neighborhood matches" text="Try a shorter name\."/)
  assert.match(browser, /<Button variant="secondary" onClick=\{onClearQuery\}>Clear the search<\/Button>/)
})

// ------------------------------------------------------------ /neighborhoods
test('/neighborhoods: the public frame, one box for the list, no second header', () => {
  assert.match(page, /<PublicPage title="Neighborhoods" subtitle="Pick a borough, then a neighborhood" width="wide">/)
  assert.equal(count(page, /<PublicPage\b/g), 1)
  assert.doesNotMatch(page, /PageHeader|PublicHeader|<h1|<header/)
  // The three states that were there before.
  assert.match(page, /<PageError title="The neighborhoods did not load" onRetry=\{\(\) => setAttempt\(n => n \+ 1\)\} \/>/)
  assert.match(page, /<TileGridSkeleton count=\{16\} \/>/)
  assert.ok(page.includes('There are no neighborhood pages yet. Check back soon.'))
  // The list side is ONE shared Card, holding the field and the tabs.
  assert.equal(count(page, /<Card\b/g), 1)
  assert.match(page, /<Card className="pp-area-page-list">\n\s*<div className="pp-search">\n\s*<Field label="Find a neighborhood" type="search"[^\n]*placeholder="Astoria, Park Slope\.\.\."/)
  assert.match(page, /<AreaBrowser\n\s*mode="browse" neighborhoods=\{all\} codes=\{codes\}/)
  // The map's hint, and the card for the area chosen on it.
  assert.ok(page.includes("hint={chosen ? '' : 'Tap an area on the map to see it'}"))
  assert.match(page, /to=\{'\/neighborhoods\/' \+ chosen\.slug\}>See \{chosen\.name\}<\/Link>/)
  assert.match(page, /to=\{'\/feed\?type=rent&hood=' \+ encodeURIComponent\(chosen\.slug \|\| chosen\.id\)\}>Search Cunas here<\/Link>/)
  // Nothing here needs an account, and the page writes nothing.
  assert.doesNotMatch(page, /useAuth|requireAccount|supabase|\.insert\(|\.upsert\(|localStorage|sessionStorage/)
  assert.match(page, /document\.title = 'New York City neighborhoods \| Cuna'/)
})

// ------------------------------------------------------------------- item 33
test('the brick-outlined button is on exactly two pairs and nowhere else', () => {
  // Pair one: the two next steps on the map card of /neighborhoods.
  const card = page.slice(page.indexOf('<div className="pp-area-card"'), page.indexOf('</AreaMap>'))
  assert.equal(count(card, /btn-brand/g), 2)
  assert.equal(count(page, /btn-brand/g), 2)
  assert.equal(count(card, /className="btn-secondary btn-brand btn-sm"/g), 2)
  // Pair two: a neighborhood with nothing on Cuna right now.
  assert.equal(count(hood, /btn-brand/g), 2)
  assert.ok(hood.includes('{CHAT_ENABLED && <Button variant="secondary" className="btn-brand" onClick={() => askCuna(hood.name)}>Ask Cuna to look in {hood.name}</Button>}'))
  assert.ok(hood.includes('? <Link to={browseIn(hood.id)} className="btn-secondary btn-brand">Save a search</Link>'))
  // The other buttons of those pages stay in the house style.
  assert.ok(hood.includes(': !CHAT_ENABLED && <Link to={ROUTES.neighborhoods} className="btn-secondary">All neighborhoods</Link>}'))
  // Nowhere else, in any page or component.
  const elsewhere = ['pages/', 'components/'].flatMap(d => walk(new URL('../src/' + d, import.meta.url)))
    .filter(f => /btn-brand/.test(readFileSync(f, 'utf8')))
    .map(f => f.pathname.split('/src/')[1])
  assert.deepEqual(elsewhere.sort(), ['pages/Neighborhood.jsx', 'pages/Neighborhoods.jsx'])
  for (const src of [picker, map, browser]) assert.doesNotMatch(src, /btn-brand/)
  // A neighborhood's own page is still open to search engines.
  assert.ok(!hood.includes('noindex'))
})

// --------------------------------------------------------------- public.css
test('the new rules are pp-area-, sit above the brokerage block, and use tokens only', () => {
  const from = css.indexOf('/* ---------- Neighborhoods: the area map, the borough tabs and the list')
  const to = css.indexOf('/* ---------- Brokerage page')
  assert.ok(from > 0 && to > from, 'above the brokerage block')
  const added = css.slice(from, to)
  assert.ok(added.length > 1500)
  assert.doesNotMatch(noComments(added), /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
  assert.doesNotMatch(noComments(added), /var\(--(paper|stone|line|brick|brick-deep|brick-dark|charcoal|charcoal-soft|warm-gray|warm-gray-light|white)\)/)
  assert.doesNotMatch(added, /z-index:\s*\d{2,}/)
  assert.doesNotMatch(added, /font-weight:\s*(700|800|bold)/)
  // Every class the new rules name carries the prefix (plus the sheet's own body).
  for (const m of noComments(added).matchAll(/\.([a-z][a-z0-9-]*)/g)) {
    assert.ok(m[1].startsWith('pp-area') || ['sheet-body', 'is-on'].includes(m[1]), m[1])
  }
  // The classes the three components use all have a rule.
  const used = new Set([...(picker + map + browser + page).matchAll(/pp-area[a-z-]*/g)].map(m => m[0]))
  for (const name of used) assert.ok(new RegExp(`\\.${name}\\b`).test(added), name)
  // The groups are columns, and a group is never split across two.
  assert.match(added, /\.pp-area-groups \{ columns: 3 168px;/)
  assert.match(added, /\.pp-area-group \{ break-inside: avoid;/)
  // The chosen tab is neutral, as every chosen thing is.
  assert.match(added, /\.pp-area-tab\[aria-selected="true"\] \{ border-bottom-color: var\(--color-text\); color: var\(--color-text\); font-weight: 600; \}/)
  // The link style other tests look for still starts its own line.
  assert.match(css, /\n\.pp-link \{/)
  // The three files that draw these rules import the sheet themselves.
  for (const src of [picker, map, browser]) assert.match(src, /import '\.\.\/styles\/pages\/public\.css'/)
})

// ------------------------------------------------------------------- copy
test('the words: plain, no em dash, a place to live is a Cuna', () => {
  for (const [name, src] of [['AreaPicker.jsx', picker], ['AreaMap.jsx', map], ['AreaBrowser.jsx', browser], ['Neighborhoods.jsx', page]]) {
    assert.doesNotMatch(src, /\u2014|\u2013/, name)
    // (The Home key of the tab list is a key, not a word on screen.)
    assert.doesNotMatch(noComments(src).replace("e.key === 'Home'", ''), /\b(listings?|homes?|apartments?)\b/i, name)
    assert.doesNotMatch(noComments(src), /\bbroker\b|\bfree\b|\$\d/i, name)
  }
})

// ------------------------------------------------- the grouping the list draws
const ROWS = [
  { id: 'm1', slug: 'soho', name: 'SoHo', borough: 'Manhattan', kind: 'neighborhood' },
  { id: 'k1', slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'k2', slug: 'gowanus', name: 'Gowanus', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'k3', slug: 'bushwick-east', name: 'Bushwick (East)', borough: 'Brooklyn', kind: 'neighborhood' },
  { id: 'q1', slug: 'astoria', name: 'Astoria', borough: 'Queens', kind: 'neighborhood' },
  { id: 'p1', slug: 'prospect-park', name: 'Prospect Park', borough: 'Brooklyn', kind: 'park' },
]

test('what the tabs and groups are made from: tabs in order, groups with codes, A to Z without', () => {
  assert.deepEqual(BOROUGH_TABS, ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'])
  // No codes (the read failed, or no grant): every borough is one list, A to Z, and a park is never in it.
  const flat = groupAreas(ROWS, null)
  assert.deepEqual(flat.map(b => b.borough), ['Manhattan', 'Brooklyn', 'Queens'])
  const bk = flat.find(b => b.borough === 'Brooklyn')
  assert.equal(bk.grouped, false)
  assert.deepEqual(bk.groups.map(g => g.label), [null])
  assert.deepEqual(bk.groups[0].areas.map(a => a.name), ['Bushwick (East)', 'Gowanus', 'Park Slope'])
  assert.ok(!bk.ids.includes('p1'))
  // With codes: one group per district under the city's name; a Cuna area is placed by its slug.
  const grouped = groupAreas(ROWS, { k1: 'BK0602', k3: 'BK0402' }).find(b => b.borough === 'Brooklyn')
  assert.equal(grouped.grouped, true)
  assert.deepEqual(grouped.groups.map(g => [g.label, g.areas.map(a => a.name)]), [
    ['Bushwick', ['Bushwick (East)']],
    ['Park Slope-Carroll Gardens', ['Gowanus', 'Park Slope']],
  ])
  // Fewer than half of a borough placed: that borough falls back to one list by itself.
  const rows = [...ROWS, { id: 'k4', slug: 'x', name: 'Xa', borough: 'Brooklyn' }, { id: 'k5', slug: 'y', name: 'Ya', borough: 'Brooklyn' }, { id: 'k6', slug: 'z', name: 'Za', borough: 'Brooklyn' }]
  assert.equal(groupAreas(rows, { k3: 'BK0402' }).find(b => b.borough === 'Brooklyn').grouped, false)
})

test('the three looks of a checkbox, and what ticking a group does', () => {
  assert.equal(pickState([], ['k1', 'k2']), 'none')
  assert.equal(pickState(['k1'], ['k1', 'k2']), 'some')
  assert.equal(pickState(['k2', 'k1', 'q1'], ['k1', 'k2']), 'all')
  // Ticking "All Brooklyn" adds what is missing; clearing it leaves the other boroughs alone.
  assert.deepEqual(toggleIds(['q1', 'k1'], ['k1', 'k2', 'k3'], true), ['q1', 'k1', 'k2', 'k3'])
  assert.deepEqual(toggleIds(['q1', 'k1', 'k2'], ['k1', 'k2', 'k3'], false), ['q1'])
  // The field on /neighborhoods uses the one matcher, across every borough.
  assert.deepEqual(findAreas(ROWS, 'park', { limit: 12 }).map(r => r.name), ['Park Slope', 'Prospect Park'])
  assert.deepEqual(findAreas(ROWS, 'zzz', { limit: 12 }), [])
})
