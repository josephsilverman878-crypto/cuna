import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

// The ONE search bar (src/components/search/SearchBar.jsx), the six panels it
// opens (src/components/search/fields/*), the phone Filters sheet that stacks
// the same panels (src/components/FilterSheet.jsx), the home page's host
// (src/components/landing/SearchBar.jsx) and their styles
// (src/styles/search.css). Source text only: no browser, no network.
// node --test tests/listings-search-bar.test.mjs

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const count = (s, re) => (s.match(re) || []).length
const inOrder = (haystack, needles) => {
  let from = 0
  for (const n of needles) {
    const at = haystack.indexOf(n, from)
    assert.ok(at >= 0, `"${n}" is missing or out of order`)
    from = at + n.length
  }
}

const BAR = 'src/components/search/SearchBar.jsx'
const SHEET = 'src/components/FilterSheet.jsx'
const HOST = 'src/components/landing/SearchBar.jsx'
const FIELDS_DIR = 'src/components/search/fields'
const FIELD_NAMES = ['LocationFields', 'PriceFields', 'BedsBathsFields', 'PetsFields', 'AmenityFields', 'MoreFields']
const field = (name) => read(`${FIELDS_DIR}/${name}.jsx`)
const MINE = [BAR, SHEET, HOST, ...FIELD_NAMES.map(n => `${FIELDS_DIR}/${n}.jsx`)]

// ------------------------------------------------------------------ one bar
test('there is one search bar: the home page hosts the shared one, and draws no pickers of its own', () => {
  const host = read(HOST)
  assert.ok(host.includes("import Bar from '../search/SearchBar'"))
  assert.equal(count(host, /<Bar\b/g), 1)
  assert.doesNotMatch(host, /<Segmented|<Field\b|<select|<Popover|<Sheet\b|FilterSheet/)
  // Exactly the six panels, and nothing else, live beside the bar.
  assert.deepEqual(readdirSync(resolve(ROOT, FIELDS_DIR)).sort(), FIELD_NAMES.map(n => `${n}.jsx`).sort())
  assert.deepEqual(readdirSync(resolve(ROOT, 'src/components/search')).sort(), ['SearchBar.jsx', 'fields'])
})

test('the bar and the phone sheet draw the SAME field components', () => {
  const bar = read(BAR)
  const sheet = read(SHEET)
  for (const name of FIELD_NAMES) {
    assert.match(bar, new RegExp(`import ${name}[, ]`), `${name} in the bar`)
    assert.equal(count(bar, new RegExp(`<${name}\\b`, 'g')), name === 'LocationFields' ? 2 : 1, `${name} drawn in the bar`)
  }
  // Location is its own button on a phone, so the sheet stacks the other five.
  for (const name of FIELD_NAMES.filter(n => n !== 'LocationFields')) {
    assert.match(sheet, new RegExp(`import ${name}[, ]`), `${name} in the sheet`)
    assert.equal(count(sheet, new RegExp(`<${name} draft=\\{draft\\} onChange=\\{edit\\} sale=\\{sale\\} />`, 'g')), 1, `${name} drawn in the sheet`)
  }
  assert.ok(!sheet.includes('LocationFields'))
  // The same rules settle a draft in both places.
  for (const src of [bar, sheet]) {
    assert.ok(src.includes("import PriceFields, { priceError, settlePrice } from "))
    assert.ok(src.includes("import BedsBathsFields, { settleBeds } from "))
    assert.ok(src.includes("import MoreFields, { settleMore } from "))
  }
  // The bar opens the sheet; the sheet is not opened from anywhere inside itself.
  assert.ok(bar.includes("import FilterSheet from '../FilterSheet'"))
  assert.equal(count(bar, /<FilterSheet\b/g), 1)
})

// ------------------------------------------------------------- the wide row
test('the wide row: Rent / Buy, then Location, Price, Beds / baths, Pets, Amenities, More, then Clear all and the page\'s own end', () => {
  const bar = read(BAR)
  assert.ok(bar.includes('export default function SearchBar({ criteria, neighborhoods = [], wide = false, onChange, countFor, end, openSignal = 0, className = \'\' })'))
  assert.ok(bar.includes('<Segmented label="Rent or buy" size="sm" value={f.listing_type} onChange={pickType} options={TYPE_OPTIONS} />'))
  assert.deepEqual([...bar.matchAll(/<Popover\s+(?:ref=\{placePop\} )?label="([^"]+)"/g)].map(m => m[1]), ['Location', 'Price', 'Beds / baths', 'Pets', 'Amenities', 'More'])
  inOrder(bar, ['{rentOrBuy}', 'label="Location"', '<LocationFields', 'label="Price"', '<PriceFields', 'label="Beds / baths"', '<BedsBathsFields', 'label="Pets"', '<PetsFields', 'label="Amenities"', '<AmenityFields', 'label="More"', '<MoreFields', 'Clear all</Button>', '{end}'])
  // The last panel opens leftwards so it never leaves the screen.
  assert.ok(bar.includes('label="More" text={more || undefined} active={Boolean(more)} align="end"'))
  // The row is a labelled group, not a form of its own.
  assert.equal(count(bar, /role="group" aria-label="Search filters"/g), 2, 'the wide row and the phone row')
  assert.doesNotMatch(bar, /<form\b/)
  // "Clear all" shows only when something is on, and is plain text.
  assert.ok(bar.includes('{anyOn && <Button variant="text" size="sm" className="sb-clear" onClick={clearAll}>Clear all</Button>}'))
  assert.ok(bar.includes('const anyOn = countActiveFilters(f, now.neighborhoodIds, now.area) > 0'))
  assert.ok(bar.includes('const clearAll = () => change(clearFiltersPatch(live.current.filters))'))
  // No solid button in the row itself: Done lives inside a panel (the shared Popover).
  assert.doesNotMatch(bar, /btn-primary|variant="primary"/)
})

test('Rent / Buy is one commit through switchListingType, and the bar itself says nothing', () => {
  const bar = read(BAR)
  assert.ok(bar.includes('const next = switchListingType(live.current.filters, type)'))
  // Any message about a cleared price is the page's to give: the word is not in this file at all.
  assert.doesNotMatch(bar, /toast/i)
  for (const name of FIELD_NAMES) assert.doesNotMatch(field(name), /toast/i, name)
})

test('a commit writes only its own panel\'s keys over the newest search, so two commits in a row never undo each other', () => {
  const bar = read(BAR)
  assert.ok(bar.includes('const KEYS = {'))
  const keys = bar.slice(bar.indexOf('const KEYS = {'), bar.indexOf('}', bar.indexOf('const KEYS = {')))
  for (const k of ['price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min', 'pets', 'amenities', 'sqft_min', 'move_in', 'price_basis']) assert.ok(keys.includes(`'${k}'`), k)
  assert.ok(!keys.includes('listing_type'), 'no panel owns Rent / Buy')
  // The newest search is kept in a ref that a commit updates at once, before the page re-renders.
  inOrder(bar, ['function change(patch) {', 'live.current = { ...live.current, ...patch }', 'onChange?.(patch)'])
})

// ------------------------------------------------------------ the phone row
test('the phone row: Rent / Buy, a Location button, ONE Filters button with a count, then the page\'s end', () => {
  const bar = read(BAR)
  const narrow = bar.slice(bar.lastIndexOf('role="group" aria-label="Search filters"'))
  inOrder(narrow, ['{rentOrBuy}', "{place || 'Location'}", 'Filters', '{end}', '<Sheet', 'title="Location"', '<LocationFields', '<FilterSheet'])
  assert.doesNotMatch(narrow, /<Popover\b/)
  // The count on Filters is the filters only: where to look has its own button beside it.
  assert.ok(bar.includes('const filtersOn = countActiveFilters(f)'))
  // Both phone surfaces are the shared Sheet, which is a dialog (the welcome tour and the tips wait behind it).
  assert.match(read('src/components/ui/Sheet.jsx'), /role = 'dialog'[\s\S]*role=\{role\} aria-modal="true"/)
  assert.ok(read('src/components/ui/Popover.jsx').includes('role="dialog"'))
})

test('openSignal going up: a phone opens the Filters sheet, a desktop moves focus to Location and opens nothing', () => {
  const bar = read(BAR)
  const fx = bar.slice(bar.indexOf('const n = Number(openSignal) || 0'), bar.indexOf('}, [openSignal])'))
  assert.ok(fx.length > 20)
  assert.ok(fx.includes('setFiltersOpen(true)'))
  assert.ok(fx.includes('placePop.current?.focus()'))
  assert.doesNotMatch(fx, /\.open\(\)/)
})

// ------------------------------------------------------- the neighborhood window
test('"See all neighborhoods" brings the big window in only when it is asked for', () => {
  const bar = read(BAR)
  assert.ok(bar.includes("const AreaPicker = lazy(() => import('../AreaPicker'))"))
  assert.doesNotMatch(bar, /^import AreaPicker/m)
  inOrder(bar, ['<Suspense fallback={null}>', '<AreaPicker'])
  // Nothing here pulls the map in.
  for (const f of MINE) assert.doesNotMatch(read(f), /mapbox|AreaMap|FeedMap/i, f)
  assert.ok(field('LocationFields').includes('<Button variant="text" size="sm" className="sb-all" onClick={() => onSeeAll?.()}>See all neighborhoods</Button>'))
})

// -------------------------------------------------------------- pure display
test('the bar and its panels fetch nothing, navigate nowhere and touch no storage', () => {
  for (const f of [BAR, SHEET, ...FIELD_NAMES.map(n => `${FIELDS_DIR}/${n}.jsx`)]) {
    const src = noComments(read(f))
    assert.doesNotMatch(src, /supabase|fetch\(|localStorage|sessionStorage|useNavigate|window\.location|import\.meta\.env/, f)
  }
  // The home host navigates (Search, Save search) and still reads and writes nothing.
  assert.doesNotMatch(noComments(read(HOST)), /supabase|fetch\(|localStorage|sessionStorage|import\.meta\.env/)
  // The count on the sheet's button is the page's own function, handed in.
  const sheet = read(SHEET)
  assert.ok(sheet.includes('export default function FilterSheet({ open, onClose, filters, onApply, countFor })'))
  assert.ok(sheet.includes('countRef.current = countFor'))
})

// ------------------------------------------------------------ the words
test('Location panel: the words', () => {
  const src = field('LocationFields')
  for (const words of [
    'label="Search by neighborhood or borough"',
    'placeholder="Park Slope, Astoria, Brooklyn..."',
    'No neighborhood has that name. Try fewer letters.',
    'You selected',
    'Nothing picked yet. Cunas from all of New York City are shown.',
    'Cunas in any of these places are shown.',
    'Drawn area',
    'See all neighborhoods',
  ]) assert.ok(src.includes(words), words)
  // Typing looks through the list the page already has: boroughs too, eight at most.
  assert.ok(src.includes('findAreas(') && src.includes('limit: 8') && src.includes('boroughs: true'))
  assert.ok(src.includes("from '../../../lib/areaMatch'") && src.includes("import { selectionChips, toggleIds } from '../../../lib/areaGroups'"))
})

test('Price panel: the words, the two boxes with their lists, and the one error', () => {
  const src = field('PriceFields')
  for (const words of ["'Asking price'", "'Monthly rent'", '"Minimum"', '"Maximum"', '"No min"', '"No max"', 'Pick an amount', 'Raise the minimum', 'Lower the minimum', 'Raise the maximum', 'Lower the maximum']) assert.ok(src.includes(words), words)
  assert.ok(src.includes("'The minimum is above the maximum, so nothing can match.'"))
  assert.ok(src.includes('role="alert"'))
  assert.ok(src.includes('export function settlePrice(draft)') && src.includes('export function priceError(draft)'))
  // The amounts and the steps are the shared ones.
  assert.ok(src.includes("import { PRICE_CEILING, pricePresets, priceStep } from '../../../lib/searchFilters'"))
  // A price never says /mo in the panel: the sub-label says which price it is.
  assert.doesNotMatch(src, /\/mo\b/)
  // The minimum above the maximum keeps the panel open (Done answers false) and the sheet from applying.
  assert.ok(read(BAR).includes('priceError('))
  assert.ok(read(SHEET).includes('priceError('))
})

test('Beds / baths panel: the words', () => {
  const src = field('BedsBathsFields')
  for (const words of [
    'Bedrooms', 'Bathrooms', 'Pick two to choose a range.',
    'Or at least this many bedrooms', 'One more bedroom', 'One fewer bedroom',
    'Or at least this many bathrooms', 'One more bathroom', 'One fewer bathroom',
    '1.5 means one full bath and one half bath.',
  ]) assert.ok(src.includes(words), words)
  assert.ok(src.includes("import { BEDS_BUTTONS, BATHS_OPTIONS, bedsSelected, pickBeds, stepBeds, stepBaths, cleanBaths } from '../../../lib/searchFilters'"))
  assert.ok(src.includes('export function settleBeds(draft)'))
})

test('Pets, Amenities and More panels: the words', () => {
  const pets = field('PetsFields')
  assert.ok(pets.includes('aria-label="Pet policy"'))
  assert.ok(pets.includes('Shows Cunas with any policy you pick.'))
  assert.ok(pets.includes("import { PETS_OPTIONS } from '../../../lib/searchFilters'"))
  const amen = field('AmenityFields')
  assert.ok(amen.includes('Shows Cunas that have all of the ones you pick.'))
  assert.ok(amen.includes("import { AMENITY_OPTIONS } from '../../../lib/searchFilters'"))
  const more = field('MoreFields')
  for (const words of [
    'Size', 'Minimum square feet', 'Any size', 'Cunas without a size still show.',
    'Move-in date', 'Available by', 'Cunas without a date still show.',
    'Compare prices by', 'Net effective spreads any free months over the lease. Cards show both when they differ.',
  ]) assert.ok(more.includes(words), words)
  assert.ok(more.includes('type="date"'))
  assert.ok(more.includes("import { PRICE_BASIS_OPTIONS } from '../../../lib/searchFilters'"))
  assert.ok(more.includes('export function settleMore(draft)'))
  // Comparing by net effective rent is a renting question: it is not offered for a sale.
  assert.match(more, /\{!sale && \(/)
})

test('the phone sheet: titled sections, Reset, and a button that says how many Cunas', () => {
  const sheet = read(SHEET)
  inOrder(sheet, ['title="Price"', '<PriceFields', 'title="Beds and baths"', '<BedsBathsFields', 'title="Pets"', '<PetsFields', 'title="Amenities"', '<AmenityFields', '<MoreFields'])
  inOrder(sheet, ['<Button variant="secondary" onClick={reset}>Reset</Button>', '<Button onClick={apply} className="sb-apply">{applyLabel(count)}</Button>'])
  assert.ok(sheet.includes("return 'Show Cunas'") && !sheet.includes('Show Cunas for sale'))
  assert.ok(sheet.includes("if (count === 1) return 'Show 1 Cuna'"))
  assert.ok(sheet.includes("return `Show ${count.toLocaleString('en-US')} Cunas`"))
  // Reset keeps Rent / Buy: that switch is on the bar, not in the sheet.
  assert.ok(sheet.includes('setDraft(d => ({ ...EMPTY_FILTERS, listing_type: d.listing_type }))'))
  assert.doesNotMatch(sheet, /<Segmented|LISTING_TYPES|Looking to/)
  // The count waits a moment after the last change, and is read out as well as shown.
  assert.ok(sheet.includes('const COUNT_WAIT_MS = 350'))
  assert.ok(sheet.includes('<p className="sr-only" role="status" aria-live="polite">'))
})

// -------------------------------------------------------------- house rules
test('what a person reads: "Cuna" for a place, no dashes, nothing about people, nothing about what Cuna costs', () => {
  for (const f of MINE) {
    const src = read(f)
    assert.doesNotMatch(src, /[—–]/, `a dash in ${f}`)
    const shown = noComments(src)
    assert.doesNotMatch(shown, /\b(listings?|homes?|apartments?)\b(?=[^'"`{}<>]*<\/)/i, `a place is "a Cuna" in ${f}`)
    assert.doesNotMatch(shown, /\bfree\b(?! months)|\$\d|no fee to|costs? nothing/i, `money words in ${f}`)
    assert.doesNotMatch(shown, /famil(y|ies)|professionals?|students?|couples?|\bquiet\b|\bsafe\b/i, `words about people in ${f}`)
  }
})

test('search.css: the sb- classes only, tokens only, and the row wraps', () => {
  const css = noComments(read('src/styles/search.css'))
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  assert.doesNotMatch(css, /var\(--(paper|stone|line|brick|brick-deep|brick-dark|charcoal|warm-gray)\)/)
  // Every rule starts from an sb- class: nothing here restyles a shared component on its own.
  for (const m of css.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) {
    for (const sel of m[1].split(',')) assert.match(sel.trim(), /^\.sb(-[a-z-]+)?\b/, sel.trim())
  }
  assert.match(css, /\.sb \{ display: flex; flex-wrap: wrap; align-items: center; gap: var\(--space-2\);/)
  assert.match(css, /\.sb-end \{ margin-left: auto; \}/)
  assert.doesNotMatch(css, /overflow-x: (auto|scroll)/, 'the bar never scrolls sideways')
  // The classes the components use are styled here.
  const used = new Set()
  for (const f of [BAR, SHEET, ...FIELD_NAMES.map(n => `${FIELDS_DIR}/${n}.jsx`)]) for (const m of read(f).matchAll(/\bsb-[a-z-]+/g)) used.add(m[0])
  const unstyled = [...used].filter(c => !css.includes(`.${c}`))
  assert.deepEqual(unstyled.filter(c => !['sb-wide', 'sb-clear'].includes(c)), [], 'a class with no rule')
  // One file for the bar: every component of it imports this one, and none imports a page file for it.
  for (const f of [BAR, SHEET, ...FIELD_NAMES.map(n => `${FIELDS_DIR}/${n}.jsx`)]) {
    assert.match(read(f), /import '(\.\.\/)+styles\/search\.css'/, f)
    assert.doesNotMatch(read(f), /styles\/pages\//, f)
  }
})
