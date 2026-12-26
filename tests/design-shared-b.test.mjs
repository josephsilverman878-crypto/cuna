// Shared ground for the search work: the Popover and NumberBox components,
// the brick-outlined button, the wide sheet, the one helper that narrows a
// search in the database, the separate read of the area codes, and the one
// place that asks what saved-search alerts understand.
// Run: npm run test:design
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', d)) : /\.(jsx|js)$/.test(e.name) ? [new URL(e.name, d)] : [])

// ------------------------------------------------------------ components.css
test('components.css has the new shared rules, from tokens only', () => {
  const css = read('src/styles/components.css')
  // Item 33: outlined in brick, filling on hover. One variant, on a secondary button.
  assert.ok(css.includes('.btn-secondary.btn-brand { background: transparent; color: var(--color-primary-text); border-color: var(--color-primary); }'))
  assert.ok(css.includes('.btn-secondary.btn-brand:hover { background: var(--color-primary-hover); border-color: var(--color-primary-hover); color: var(--color-on-primary); }'))
  assert.ok(css.includes('.btn-secondary.btn-brand:disabled:hover { background: transparent; color: var(--color-primary-text); border-color: var(--color-primary); }'))
  // The wide sheet is wide on a desktop only; on a phone it is a normal sheet.
  const desktop = css.slice(css.indexOf('@media (min-width: 860px) {\n  .sheet-scrim'))
  assert.match(desktop.slice(0, desktop.indexOf('\n}')), /\.sheet-xl \{ max-width: min\(1100px, 100%\);/)
  assert.equal(count(css, /\.sheet-xl\b/g), 1, 'no rule for it outside the desktop block')
  // The popover and the number box.
  for (const rule of ['.pop-wrap {', '.pop-btn {', '.pop-btn-text {', '.pop-panel {', '.pop-body {', '.pop-foot {', '.nbox-row {', '.nbox-input {', '.nbox-arrows {', '.nbox-arrow {']) {
    assert.ok(css.includes('\n' + rule), rule)
  }
  // The trigger's words: one line, capped, with an ellipsis.
  assert.match(css, /\.pop-btn-text \{ display: block; max-width: 18ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/)
  const panel = css.match(/\n\.pop-panel \{([^}]*)\}/)[1]
  assert.match(panel, /z-index: var\(--z-popover\)/)
  assert.match(panel, /max-width: min\(360px, calc\(100vw - 24px\)\)/)
  assert.match(css, /\.pop-panel\.pop-lg \{[^}]*max-width: min\(440px, calc\(100vw - 24px\)\)/)
  // The panel is not ".pop": that class is the older "soft pop" animation, still there.
  assert.ok(css.includes('.pop { animation: pop 0.32s var(--ease); }'))
  assert.equal(count(css, /\.pop \{/g), 2, 'the animation and its reduced-motion twin, nothing else')
  // Tokens only: no hex and no rgb() anywhere in the new rules.
  const added = css.slice(css.indexOf('/* ---------- Popover'), css.indexOf('/* ---------- Empty state'))
  assert.ok(added.length > 500)
  for (const part of [added, css.match(/\.btn-secondary\.btn-brand[^\n]*\n[^\n]*\n[^\n]*/)[0], css.match(/\.sheet-xl[^\n]*/)[0]]) {
    assert.doesNotMatch(noComments(part), /#[0-9a-fA-F]{3,8}\b|rgba?\(/)
    assert.doesNotMatch(noComments(part), /var\(--(paper|stone|line|brick|brick-deep|brick-dark|charcoal|warm-gray)\)/)
  }
  // A selected state never gets the brand tint.
  assert.match(css, /\.btn-secondary\.btn-neutral\.pop-btn\.is-on \{ background: var\(--color-selected\); border-color: var\(--color-text\); \}/)
})

// ------------------------------------------------------------------ ui/index
test('ui/index.js exports Popover and NumberBox', () => {
  const index = read('src/components/ui/index.js')
  assert.ok(index.includes("export { default as Popover } from './Popover'"))
  assert.ok(index.includes("export { default as NumberBox } from './NumberBox'"))
  // Nothing that was exported before is gone.
  for (const name of ['Button', 'IconButton', 'Field', 'Toggle', 'Segmented', 'Sheet', 'ConfirmDialog', 'Menu', 'Badge', 'Chip', 'Card']) {
    assert.ok(index.includes(`export { default as ${name} } from './${name}'`), name)
  }
})

// ------------------------------------------------------------------- Popover
test('Popover: a dialog with Reset and Done, one draft, one commit', () => {
  const src = read('src/components/ui/Popover.jsx')
  // The welcome tour and the tips wait behind anything with role="dialog".
  assert.ok(src.includes('role="dialog" aria-label={label}'))
  assert.match(read('src/lib/tipPlace.js'), /OVERLAY_SELECTOR = '[^']*\[role="dialog"\]/)
  // The trigger.
  assert.ok(src.includes("className={'btn-secondary btn-neutral btn-sm pop-btn' + (active ? ' is-on' : '')}"))
  assert.ok(src.includes('aria-haspopup="dialog"'))
  assert.ok(src.includes("aria-expanded={open ? 'true' : 'false'}"))
  assert.ok(src.includes('<span className="pop-btn-text" title={shown}>{shown}</span>'))
  assert.match(src, /import \{ ChevronDown \} from 'lucide-react'/)
  // The foot: Reset is plain text, Done is the solid one.
  assert.ok(src.includes('className="btn-text btn-sm" onClick={() => onReset()}>Reset</button>'))
  assert.ok(src.includes('className="btn-primary btn-sm pop-done" onClick={() => finish(true)}>Done</button>'))
  assert.equal(count(src, /btn-primary/g), 1, 'one solid button')
  // Done, a press outside and Tab leaving all commit; a false answer keeps it open.
  assert.ok(src.includes('if (calls.current.onDone?.() === false) return false'))
  assert.ok(src.includes("document.addEventListener('pointerdown', away)"))
  assert.ok(src.includes('onBlur={onBlur}'))
  // Escape drops the draft and does not reach a sheet or the page behind.
  assert.match(src, /e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); cancel\(\) \}/)
  assert.ok(src.includes('const cancel = () => { calls.current.onCancel?.(); close(true) }'))
  // Only one is open at a time, and onDone cannot run twice for one closing.
  assert.ok(src.includes('if (openOne && openOne !== me.current && !openOne.finish()) return'))
  assert.ok(src.includes('if (!live.current) return true'))
  // The handle other code holds.
  assert.match(src, /useImperativeHandle\(ref, \(\) => \(\{\n\s+open: \(\) => show\(\),\n\s+close: \(\) => close\(false\),\n\s+focus: \(\) => button\.current\?\.focus\(\),\n\s+\}\)\)/)
  // It holds no search rule and reads nothing.
  assert.doesNotMatch(src, /supabase|fetch\(|localStorage|sessionStorage|searchFilters/)
  assert.doesNotMatch(src, /style=\{\{/)
})

// ----------------------------------------------------------------- NumberBox
test('NumberBox: a text box with two arrows, and no stepping rule of its own', () => {
  const src = read('src/components/ui/NumberBox.jsx')
  assert.ok(src.includes("type=\"text\" inputMode={half ? 'decimal' : 'numeric'}"))
  assert.doesNotMatch(src, /type="number"/, 'a native number input cannot change its step part way up')
  assert.ok(src.includes("onStep?.(e.key === 'ArrowUp' ? 1 : -1)"))
  assert.ok(src.includes('aria-label={upLabel}'))
  assert.ok(src.includes('aria-label={downLabel}'))
  assert.ok(src.includes('onClick={() => onStep?.(1)}'))
  assert.ok(src.includes('onClick={() => onStep?.(-1)}'))
  assert.ok(src.includes('<label className="field-label" htmlFor={fieldId}>{label}</label>'))
  // The host decides what one step is.
  assert.doesNotMatch(noComments(src), /priceStep|stepBeds|stepBaths|searchFilters|PRICE_/)
  assert.doesNotMatch(src, /supabase|fetch\(|style=\{\{/)
})

// ------------------------------------------------------------------ search.js
test('search.js narrows in the database, in one helper, for all three reads', () => {
  const src = read('src/lib/search.js')
  assert.equal(count(src, /function narrow\(query, filters\) \{/g), 1)
  assert.equal(count(noComments(src), /\bnarrow\(supabase\.rpc\('search_listings', rpcParams\(/g), 3, 'the list, the pins and the count')
  assert.equal(count(noComments(src), /\bnarrow\(/g), 4, 'the helper and its three calls')
  assert.ok(src.includes("if (f.beds_max !== undefined) q = q.lte('bedrooms', f.beds_max)"))
  assert.ok(src.includes('if (f.move_in) q = q.or(`available_date.is.null,available_date.lte.${f.move_in}`)'))
  // Before the order, the page and the limit, in each read.
  const code = noComments(src)
  for (const name of ['searchListings', 'searchListingPoints', 'countListings']) {
    const body = code.slice(code.indexOf('export async function ' + name), code.indexOf('\n}\n', code.indexOf('export async function ' + name)))
    const at = body.indexOf('narrow(')
    assert.ok(at > 0, name)
    for (const later of ['.order(', '.range(', '.limit(']) if (body.includes(later)) assert.ok(body.indexOf(later) > at, `${name}: narrow comes before ${later}`)
  }
  // The two columns narrow() filters on are in every read's select list.
  assert.ok(code.includes("const NARROW_COLS = ['bedrooms', 'available_date']"))
  assert.ok(code.includes("for (const c of [s.col, 'id', ...NARROW_COLS]) if (!cols.includes(c)) cols.push(c)"))
  assert.ok(code.includes(".select('id, lat, lng, price, bedrooms, available_date, address, neighborhood')"))
  assert.ok(code.includes(".select('id, bedrooms, available_date')"))
  // Never a parameter the function does not have (an unknown one fails the whole request).
  const params = [...code.matchAll(/\b(p_[a-z_]+):/g)].map(m => m[1])
  assert.deepEqual(params, ['p_listing_type', 'p_price_basis', 'p_neighborhood_ids', 'p_area', 'p_price_min', 'p_price_max', 'p_beds_min', 'p_baths_min', 'p_sqft_min', 'p_amenities', 'p_pets', 'p_exclude'])
  // Pinned elsewhere too, and still true.
  assert.match(src, /export \* from '\.\/searchFilters\.js'/)
  assert.match(src, /export const MAP_PIN_LIMIT = 500/)
  assert.match(src, /\.range\(from, from \+ pageSize - 1\)/)
})

test('nothing narrows a page of rows in the browser for bedrooms or a date', () => {
  for (const file of walk(new URL('../src/', import.meta.url))) {
    const src = noComments(readFileSync(file, 'utf8'))
    assert.doesNotMatch(src, /\.filter\([^)]*\b(bedrooms|available_date)\b[^)]*(beds_max|move_in)/, file.pathname)
  }
})

// ------------------------------------------------------------------- areas.js
test('areas.js: the shared list is untouched and the area codes are a separate read that never throws', () => {
  const src = read('src/lib/areas.js')
  assert.ok(src.includes(".select('id, slug, name, borough, kind, area_km2')"), 'listNeighborhoods reads what it always read')
  const list = src.slice(src.indexOf('export async function listNeighborhoods()'), src.indexOf('export async function listAreaCodes()'))
  assert.doesNotMatch(list, /source/)
  const codes = src.slice(src.indexOf('export async function listAreaCodes()'), src.indexOf('export async function loadAreaShapes()'))
  assert.ok(codes.includes(".select('id, source, source_id')"))
  assert.ok(codes.includes(".eq('kind', 'neighborhood')"))
  assert.ok(codes.includes("row.source === 'nyc_dcp_nta2020'"))
  assert.match(codes, /\} catch \(error\) \{\n\s+codesFailed \+= 1\n\s+console\.warn\(/)
  assert.match(codes, /return null\n\s+\} finally \{/)
  assert.equal(count(codes, /console\.warn\(/g), 1)
  assert.doesNotMatch(codes.slice(codes.indexOf('catch')), /throw /)
  assert.ok(codes.includes('if (codesFailed >= 2) return null'), 'a failed read is tried once more at most')
  assert.ok(codes.includes('if (codesMemo) return codesMemo'), 'a good answer is kept')
})

// ------------------------------------------------------------ savedSearches.js
test('one file asks what alerts understand, once, and a saved search stores only that', () => {
  const holders = walk(new URL('../src/', import.meta.url)).filter(f => readFileSync(f, 'utf8').includes('saved_search_alert_keys')).map(f => f.pathname.split('/src/')[1])
  assert.deepEqual(holders, ['lib/savedSearches.js'])
  for (const f of readdirSync(new URL('../api/', import.meta.url))) {
    if (f.endsWith('.js')) assert.ok(!read('api/' + f).includes('saved_search_alert_keys'), 'api/' + f)
  }
  const src = read('src/lib/savedSearches.js')
  assert.equal(count(noComments(src), /supabase\.rpc\('saved_search_alert_keys'\)/g), 1)
  assert.match(src, /export function alertKeys\(\) \{\n\s+if \(!keysAsked\) \{/)
  assert.match(src, /if \(error \|\| !Array\.isArray\(data\)\) return new Set\(\)/)
  assert.match(src, /\} catch \{\n\s+return new Set\(\)/)
  // No extra request for a search without the two newer keys.
  assert.ok(src.includes('if (all.beds_max === undefined && all.move_in === undefined) return all'))
  assert.ok(src.includes('return filtersForAlerts(filters, await alertKeys())'))
  assert.equal(count(src, /await filtersToStore\(/g), 2, 'create and update')
  assert.equal(count(noComments(src), /filters: filtersForServer\(|= filtersForServer\(patch/g), 0, 'neither stores the raw set any more')
  // The signatures other code calls are what they were.
  assert.ok(src.includes('export async function createSavedSearch(userId, { name, filters, neighborhoodIds, area }) {'))
  assert.ok(src.includes('export async function updateSavedSearch(userId, id, patch) {'))
})

// ------------------------------------------------------------------ mapbox.js
test('the map palette gains the brick and loses nothing', () => {
  const src = read('src/lib/mapbox.js')
  const tokens = read('src/styles/tokens.css')
  for (const [key, token] of [['brick', '--brick'], ['brickDeep', '--brick-deep'], ['brickDark', '--brick-dark']]) {
    const hex = tokens.match(new RegExp(`\\n\\s*${token}:\\s*(#[0-9A-Fa-f]{6});`))[1]
    assert.ok(src.includes(`${key}: '${hex}'`), `${key} is the value of ${token}`)
  }
  for (const key of ['sand', 'sandDark', 'terracotta', 'terracottaDark', 'clay', 'charcoal', 'charcoalSoft', 'warmGray', 'warmGrayLight', 'white', 'water', 'green', 'likeGreen']) {
    assert.match(src, new RegExp(`\\n  ${key}: '#[0-9A-F]{6}',`), key)
  }
  assert.ok(src.includes("terracotta: '#C4714A'"))
  assert.ok(src.includes('export function mapsEnabled() {'))
})

// ---------------------------------------------------------------- AreaPicker
test('the neighborhood window exists, as a sheet, and only hands picks back', () => {
  const src = read('src/components/AreaPicker.jsx')
  assert.match(src, /export default function AreaPicker\(\{ open, onClose, neighborhoods = \[\], selectedIds = \[\], onApply \}\)/)
  assert.ok(src.includes('title="Select your neighborhood"'))
  assert.match(src, /import \{[^}]*\bSheet\b[^}]*\} from '\.\/ui'/)
  assert.ok(src.includes('Apply ('))
  assert.ok(src.includes('>Reset</Button>'))
  assert.ok(src.includes('onApply?.('))
  assert.doesNotMatch(src, /supabase|fetch\(|localStorage|sessionStorage|from 'mapbox-gl'/)
})
