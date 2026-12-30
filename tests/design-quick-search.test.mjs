// The header: the logo on the left with the quick search beside it, the
// links on the right, Ask Cuna's "c" never without its words, the person
// icon on "Sign in". And the quick search's own rules (src/lib/quickSearch.js):
// what it finds, what it asks the database, and that it only reads.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  QS_COLUMNS, QS_COPY, QS_DEBOUNCE_MS, QS_MAX, QS_MIN_ADDRESS,
  cunaRows, escapeLike, findCunasByAddress, hoodRows, shortcutRows,
} from '../src/lib/quickSearch.js'
import { ROUTES, headerBar, quickSearchSpot } from '../src/lib/nav.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')

// A stand-in for the database client: it writes down every call in order
// and answers with `result` (or throws) when the chain is awaited.
function fakeClient(result = { data: [], error: null }, { throws = false } = {}) {
  const calls = []
  const chain = {
    from: (...a) => { calls.push(['from', ...a]); return chain },
    select: (...a) => { calls.push(['select', ...a]); return chain },
    in: (...a) => { calls.push(['in', ...a]); return chain },
    ilike: (...a) => { calls.push(['ilike', ...a]); return chain },
    limit: (...a) => { calls.push(['limit', ...a]); return chain },
    then: (resolve, reject) => (throws ? Promise.reject(new Error('offline')) : Promise.resolve(result)).then(resolve, reject),
  }
  return { client: chain, calls }
}

const HOODS = [
  { id: 1, slug: 'astoria', name: 'Astoria', borough: 'Queens' },
  { id: 2, slug: 'sunset-park', name: 'Sunset Park', borough: 'Brooklyn' },
  { id: 3, slug: 'park-slope', name: 'Park Slope', borough: 'Brooklyn' },
  { id: 4, slug: 'parkchester', name: 'Parkchester', borough: 'Bronx' },
  { id: 5, slug: 'sparkill', name: 'Sparkill', borough: 'Queens' },
  { id: 6, slug: 'park-hill', name: 'Park Hill', borough: 'Staten Island' },
  { id: 7, slug: 'parkside', name: 'Parkside', borough: 'Brooklyn' },
  { id: 8, slug: 'park-versailles', name: 'Park Versailles', borough: 'Bronx' },
]

// ------------------------------------------------------------ the pure rules
test('what a person typed cannot act as a wildcard in the address search', () => {
  const safe = escapeLike('  50%_a\\b*  ')
  assert.equal(safe, '50\\%\\_a\\\\b')
  assert.ok(!safe.includes('*'))
  // Every % and _ left in it has a backslash before it.
  assert.doesNotMatch(safe.replace(/\\\\/g, ''), /(^|[^\\])[%_]/)
  assert.equal(escapeLike('12   West    4th'), '12 West 4th')
  assert.equal(escapeLike('*'), '')
  assert.equal(escapeLike(null), '')
  // Cut at 60 characters of what was typed.
  assert.equal(escapeLike('a'.repeat(200)).length, 60)
  assert.equal(escapeLike('%'.repeat(200)), '\\%'.repeat(60))
})

test('neighborhood rows: names that start with the text first, five at most, each a link to its page', () => {
  const rows = hoodRows(HOODS, 'park')
  assert.equal(rows.length, QS_MAX.hoods)
  assert.equal(QS_MAX.hoods, 5)
  // Starts-with, in list order, before a later word ("Sunset Park") and before "contains" ("Sparkill").
  assert.deepEqual(rows.map(r => r.title), ['Park Slope', 'Parkchester', 'Park Hill', 'Parkside', 'Park Versailles'])
  assert.deepEqual(hoodRows([HOODS[4], HOODS[1], HOODS[2]], 'park').map(r => r.title), ['Park Slope', 'Sunset Park', 'Sparkill'])
  assert.deepEqual(hoodRows(HOODS, 'sun'), [{ kind: 'hood', key: 'hood:sunset-park', title: 'Sunset Park', sub: 'Brooklyn', to: '/neighborhoods/sunset-park' }])
  assert.deepEqual(hoodRows(HOODS, ''), [])
  assert.deepEqual(hoodRows(null, 'park'), [])
})

test('Cuna rows: five at most, no row without an address, and a sale never says /mo', () => {
  const rent = { id: 'r1', address: '12 West 4th Street', price: 3200, listing_type: 'rent', bedrooms: 1, bathrooms: 1, sqft: 600, neighborhood: 'Greenwich Village', city: 'New York' }
  const sale = { id: 's1', address: '9 Garfield Place', price: 850000, listing_type: 'sale', property_type: 'condo', bedrooms: 2, bathrooms: 2, neighborhood: '', city: 'Brooklyn' }
  const rows = cunaRows([rent, { id: 'x', address: '' }, { address: 'No id Street' }, null, sale])
  assert.deepEqual(rows.map(r => r.key), ['cuna:r1', 'cuna:s1'])
  assert.deepEqual(rows[0], { kind: 'cuna', key: 'cuna:r1', title: '12 West 4th Street', sub: '$3,200/mo · 1 bed · 1 bath · 600 sqft · Greenwich Village', to: '/listing/r1' })
  assert.ok(rows[0].sub.includes('/mo'))
  assert.ok(!rows[1].sub.includes('/mo'))
  assert.match(rows[1].sub, /^\$850,000 · /)
  // No neighborhood on the row: the city stands in.
  assert.ok(rows[1].sub.endsWith(' · Brooklyn'))
  assert.equal(rows[1].to, '/listing/s1')
  const many = Array.from({ length: 9 }, (_, i) => ({ ...rent, id: 'm' + i }))
  assert.equal(cunaRows(many).length, QS_MAX.cunas)
  assert.equal(QS_MAX.cunas, 5)
  assert.deepEqual(cunaRows(null), [])
})

test('the address search asks for live Cunas only, from the third letter, and never throws', async () => {
  assert.equal(QS_MIN_ADDRESS, 3)
  assert.equal(QS_DEBOUNCE_MS, 250)
  // Under three letters: no call at all.
  const quiet = fakeClient()
  assert.deepEqual(await findCunasByAddress(quiet.client, 'ab'), { rows: [], failed: false })
  assert.deepEqual(await findCunasByAddress(quiet.client, '  a  '), { rows: [], failed: false })
  assert.deepEqual(await findCunasByAddress(quiet.client, null), { rows: [], failed: false })
  assert.deepEqual(quiet.calls, [])
  // Three letters: one public read, in this order.
  const found = fakeClient({ data: [{ id: 1, address: '12 West 4th Street' }], error: null })
  assert.deepEqual(await findCunasByAddress(found.client, ' wes '), { rows: [{ id: 1, address: '12 West 4th Street' }], failed: false })
  assert.deepEqual(found.calls, [
    ['from', 'listings'],
    ['select', QS_COLUMNS],
    ['in', 'status', ['active', 'in_contract']],
    ['ilike', 'address', '%wes%'],
    ['limit', 5],
  ])
  // What was typed is escaped before it goes between the two %.
  const odd = fakeClient()
  await findCunasByAddress(odd.client, '100%*_')
  assert.deepEqual(odd.calls[3], ['ilike', 'address', '%100\\%\\_%'])
  // A refused read and a dropped connection both say "failed".
  assert.deepEqual(await findCunasByAddress(fakeClient({ data: null, error: { message: 'no' } }).client, 'west'), { rows: [], failed: true })
  assert.deepEqual(await findCunasByAddress(fakeClient(null, { throws: true }).client, 'west'), { rows: [], failed: true })
  assert.deepEqual(await findCunasByAddress(null, 'west'), { rows: [], failed: true })
  // Only columns a visitor already sees on a card; nothing about a person.
  assert.equal(QS_COLUMNS, 'id, address, price, listing_type, property_type, bedrooms, bathrooms, sqft, neighborhood, city, status')
})

test('the words: plain, and a place on Cuna is a Cuna', () => {
  assert.equal(QS_COPY.placeholder, 'Address or neighborhood')
  assert.equal(QS_COPY.label, 'Search by address or neighborhood')
  assert.equal(QS_COPY.title, 'Search')
  assert.equal(QS_COPY.hoods, 'Neighborhoods')
  assert.equal(QS_COPY.cunas, 'Cunas')
  assert.equal(QS_COPY.none, 'No neighborhood or address matches that.')
  assert.equal(QS_COPY.failed, 'Search did not load. Try again.')
  for (const [key, words] of Object.entries(QS_COPY)) {
    assert.doesNotMatch(words, /\u2014|!/, key)
    assert.doesNotMatch(words, /listing|\bhomes?\b|building/i, key)
    assert.doesNotMatch(words, /\b(broker|agent|free|sign up|sign in)\b/i, key)
  }
  // The two rows of the empty sheet: on a phone, the way to Browse and Neighborhoods.
  assert.deepEqual(shortcutRows().map(r => [r.title, r.to]), [['Browse all Cunas', '/feed'], ['All neighborhoods', '/neighborhoods']])
  assert.deepEqual(shortcutRows().map(r => r.to), [ROUTES.browse, ROUTES.neighborhoods])
})

test('which bar shows the quick search is decided in nav.js', () => {
  assert.equal(quickSearchSpot({ bar: 'top' }), 'bar')
  assert.equal(quickSearchSpot({ bar: 'public' }), 'sheet')
  assert.equal(quickSearchSpot({ bar: 'page' }), null)
  assert.equal(quickSearchSpot({}), null)
  assert.equal(quickSearchSpot(), null)
  // The quick search is the header's middle only while the chat is off: then
  // on every page (the front page too), so the header never shows a dead box.
  for (const pathname of ['/', '/feed', '/listing/1', '/neighborhoods', '/for-brokers']) {
    assert.equal(headerBar({ chat: false, pathname }), 'search', pathname)
    assert.notEqual(headerBar({ chat: true, pathname }), 'search', pathname)
  }
  assert.equal(headerBar(), 'search')
})

test('quickSearch.js runs under plain Node and imports only the four pure files', () => {
  const src = read('src/lib/quickSearch.js')
  const froms = [...src.matchAll(/^import .* from '([^']+)'$/gm)].map(m => m[1]).sort()
  assert.deepEqual(froms, ['./areaMatch.js', './listingChips.js', './listingStatus.js', './listingTypes.js'])
  assert.doesNotMatch(src, /import\.meta|supabase|fetch\(/)
})

// ------------------------------------------------------------- the component
test('the quick search is one component, it only reads, and it asks nobody to sign up', () => {
  const src = read('src/components/shell/QuickSearch.jsx')
  for (const has of ['role="search"', 'role="combobox"', 'role="listbox"', 'role="option"', '<Sheet', 'aria-activedescendant', 'autoComplete="off"']) assert.ok(src.includes(has), has)
  for (const not of ['fetch(', '/api/', '.insert(', '.update(', '.upsert(', '.delete(', '.rpc(', "navigate('/login", "navigate('/register", 'useAuth']) assert.ok(!src.includes(not), not)
  // The box only at 1100px and wider; the icon opens the shared Sheet.
  assert.match(src, /useMediaQuery\('\(min-width: 1100px\)'\)/)
  assert.match(src, /<IconButton className="qs qs-icon" label=\{QS_COPY\.title\} icon=\{Search\}/)
  assert.match(src, /<Sheet open=\{open\} onClose=\{close\} title=\{QS_COPY\.title\}>/)
  // Every word comes from QS_COPY: no sentence is written in the component.
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), />\s*[A-Z][a-z]+ [a-z]+[^<{]*</)
  // The neighborhood list is asked for on focus or on open, never when the header is drawn.
  assert.match(src, /onFocus=\{\(\) => \{ qs\.loadHoods\(\)/)
  assert.doesNotMatch(src, /useEffect\(\(\) => \{\s*loadHoods\(\)/)
  // The address read goes through the one function, after the pause, and an older answer is dropped.
  assert.equal((src.match(/findCunasByAddress\(/g) || []).length, 1)
  assert.match(src, /\}, QS_DEBOUNCE_MS\)/)
  assert.match(src, /turn\.current !== mine/)
  assert.ok(!src.includes(".from('"), 'the table read lives in src/lib/quickSearch.js')
})

// ---------------------------------------------------------------- the header
test('the top bar: logo, links, the middle (the quick search with the chat off), then the account side; the person icon', () => {
  const bar = read('src/components/shell/TopBar.jsx')
  assert.equal((bar.match(/className="ck-logo"/g) || []).length, 1)
  // Focus order follows this order: logo, Rent / Buy / Neighborhoods, the bar, the account side.
  const order = ['className="ck-logo"', '<nav className="tb-links"', '<div className="tb-mid"', '<QuickSearch', '<nav className="tb-end"'].map(s => bar.indexOf(s))
  assert.ok(order.every(i => i > 0), 'all five are there')
  assert.deepEqual([...order].sort((a, b) => a - b), order)
  assert.match(bar, /const spot = quickSearchSpot\(\{ bar: 'top' \}\)/)
  // Only when headerBar() says so: with the chat on the middle is the Ask Cuna bar.
  assert.match(bar, /const middle = headerBar\(\{ chat: CHAT_ENABLED, pathname, inlineChat: Boolean\(chat\?\.inline\) \}\)/)
  assert.match(bar, /\{middle === 'ask' && <AskBar \/>\}\n\s+\{middle === 'search' && spot && <QuickSearch variant=\{spot\} \/>\}/)
  assert.ok(bar.includes('<SignInLink to={auth.login} />'))
  assert.ok(!bar.includes('>Sign in</Link>'))
  assert.match(bar, /<Link className="btn-secondary ck-top-cta" to=\{auth\.register\}>Sign up<\/Link>/)
})

test('the phone visitor header: with the chat off, the search icon before the buttons, for pages with their own link too', () => {
  const pub = read('src/components/shell/PublicHeader.jsx')
  const icon = pub.indexOf('<QuickSearch variant="sheet" />')
  assert.ok(icon > 0)
  assert.ok(icon < pub.indexOf('{children}'))
  assert.match(pub, /const searchIcon = middle === 'search' && quickSearchSpot\(\{ bar: 'public' \}\) === 'sheet'\n/)
  assert.match(pub, /\{searchIcon && <QuickSearch variant="sheet" \/>\}/)
  assert.ok(pub.includes('<SignInLink to={auth.login} />'))
  assert.ok(!pub.includes('>Sign in</Link>'))
  assert.match(pub, /if \(top\) return null/)
  assert.equal((pub.match(/className="ck-logo"/g) || []).length, 1)
})

test('no quick search on a page header or inside Browse', () => {
  assert.ok(!read('src/components/shell/PageHeader.jsx').includes('QuickSearch'))
  assert.ok(!read('src/pages/Feed.jsx').includes('QuickSearch'))
  // Drawn by the two headers only.
  assert.ok(!read('src/components/shell/AppShell.jsx').includes('QuickSearch'))
  assert.ok(!read('src/components/shell/TabBar.jsx').includes('QuickSearch'))
  assert.ok(!read('src/components/shell/SideNav.jsx').includes('QuickSearch'))
})

test('"Sign in" with the person icon on the agents\' page; a Cuna\'s page header has none', () => {
  // The agents' page leaves Sign in to the shared header (which draws the icon).
  const brokers = read('src/pages/ForBrokers.jsx')
  assert.ok(brokers.includes('<PublicHeader>'))
  assert.ok(read('src/components/shell/PublicHeader.jsx').includes("import SignInLink from './SignInLink'"))
  assert.ok(!brokers.includes('lucide-react'))
  assert.ok(!brokers.includes('>Sign in</Link>'))
  const detail = read('src/pages/ListingDetail.jsx')
  // The listing's own header keeps its room for the address: the top bar on
  // a desktop and the page's buttons (save, tour, message) lead to sign-in.
  assert.ok(!detail.includes('SignInLink'))
  assert.ok(!detail.includes('>Sign in</Link>'))
})

test('shell.css: links beside the logo, the account side pushed right, the bar is not sticky, tokens only', () => {
  const css = read('src/styles/shell.css')
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '')
  // The icon-and-word buttons of the old right side are gone, with their rules.
  assert.doesNotMatch(bare, /\.tb-act\b|\.tb-icon\b/)
  const rule = (sel) => bare.match(new RegExp('\\n' + sel.replace(/[.+ ]/g, m => (m === ' ' ? ' ' : '\\' + m)) + ' \\{([^}]*)\\}'))?.[1] || ''
  const tb = rule('.tb')
  assert.match(tb, /height: var\(--top-bar-h\)/)
  assert.doesNotMatch(tb, /position:/)
  assert.doesNotMatch(rule('.tb-links'), /margin-left: auto/)
  assert.match(rule('.tb-end'), /margin-left: auto/)
  // The middle takes the room that is left, and keeps it when it is empty.
  assert.match(rule('.tb-mid'), /flex: 1 1 auto; min-width: 0;/)
  // The logo's letters are lifted onto the links' line, in the top bar only.
  assert.equal(rule('.tb .ck-logo').trim(), 'display: inline-flex; align-items: center; padding-bottom: var(--space-2);')
  // The quick search's own rules.
  assert.match(rule('.qs-bar'), /position: relative; flex: 0 1 280px; min-width: 180px;/)
  const input = rule('.qs-input')
  for (const d of ['min-height: var(--control-h)', 'border-radius: var(--radius-full)', 'border: 1px solid var(--color-border-strong)', 'font-size: var(--text-sm)']) assert.ok(input.includes(d), d)
  const list = rule('.qs-list')
  for (const d of ['position: absolute', 'z-index: var(--z-popover)', 'background: var(--color-surface)', 'box-shadow: var(--shadow-md)', 'border-radius: var(--radius-md)']) assert.ok(list.includes(d), d)
  assert.match(rule('.qs-row'), /min-height: var\(--control-h\)/)
  assert.match(bare, /\.qs-row:hover, \.qs-row\.is-lit \{ background: var\(--color-surface-sunken\); \}/)
  assert.match(bare, /\.tb-mid \.qs-icon \{ margin-left: auto; \}/)
  // No serif, no small capitals, no colour written by hand.
  const qs = bare.split('\n').filter(l => /\.qs-/.test(l)).join('\n')
  assert.doesNotMatch(qs, /font-family/)
  assert.doesNotMatch(css, /text-transform:\s*uppercase/)
  assert.doesNotMatch(css, /letter-spacing/)
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
})
