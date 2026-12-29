// The Browse map (src/components/FeedMap.jsx): a price on a pill for each
// Cuna, pins that overlap grouped into a circle with a number, the lit pin
// drawn from its own source so it shows inside a group, and the Draw button's
// words. These read the source text; nothing here loads the map library.
// Run: npm run test:listings
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const count = (src, re) => (src.match(re) || []).length
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const map = read('src/components/FeedMap.jsx')
const lib = read('src/lib/mapbox.js')
// The text of one addLayer({ id: '<id>' ... }) call, up to the next one.
const layer = (id) => {
  const at = map.indexOf(`id: '${id}', type:`)
  assert.ok(at > 0, `layer ${id}`)
  const next = map.indexOf('map.addLayer(', at)
  return map.slice(at, next > 0 ? next : undefined)
}

test('pins that overlap are grouped by the map itself', () => {
  assert.ok(map.includes("map.addSource(SRC_PINS, { type: 'geojson', data: keepPins(pinsToGeoJSON(points)), cluster: true, clusterRadius: 44, clusterMaxZoom: 15 })"))
  assert.equal(count(map, /cluster: true/g), 1, 'only the pins are grouped')
  assert.match(layer('clusters'), /type: 'circle', source: SRC_PINS,\s+filter: \['has', 'point_count'\]/)
  assert.match(layer('clusters'), /'circle-color': MAP_COLORS\.brick, 'circle-stroke-color': MAP_COLORS\.white/)
  assert.match(layer('cluster-count'), /type: 'symbol', source: SRC_PINS,\s+filter: \['has', 'point_count'\]/)
  assert.match(layer('cluster-count'), /'text-field': \['get', 'point_count_abbreviated'\]/)
  assert.match(layer('cluster-count'), /'text-color': MAP_COLORS\.white/)
})

test('pressing a group zooms in until it splits', () => {
  assert.match(map, /const group = under\(\['clusters'\]\)\[0\]/)
  assert.match(map, /map\.getSource\(SRC_PINS\)\.getClusterExpansionZoom\(group\.properties\.cluster_id, \(err, zoom\) => \{/)
  assert.match(map, /map\.easeTo\(\{ center, zoom \}\)/)
  // The pointer shows a group can be pressed.
  assert.match(map, /for \(const layer of \[\.\.\.PIN_LAYERS, 'clusters', 'areas-fill'\]\)/)
  // Drawing still gets the tap first, then a pin, then a group, then a neighborhood.
  const click = map.slice(map.indexOf("map.on('click', e => {"), map.indexOf("for (const layer of [...PIN_LAYERS"))
  const order = ['drawingRef.current', 'under(PIN_LAYERS)', "under(['clusters'])", "layers: ['areas-fill']"].map(s => click.indexOf(s))
  assert.ok(order.every(i => i > 0), 'all four are in the click handler')
  assert.deepEqual([...order].sort((a, b) => a - b), order)
})

test('a Cuna with a price is a pill with the price, one without is a dot', () => {
  // A group is never a pin: both pin layers leave out anything with point_count.
  assert.ok(map.includes("const ONE_CUNA = ['!', ['has', 'point_count']]"))
  assert.ok(map.includes("const PRICED = ['all', ONE_CUNA, ['!=', ['get', 'label'], '']]"))
  assert.ok(map.includes("const UNPRICED = ['all', ONE_CUNA, ['==', ['get', 'label'], '']]"))
  assert.equal(count(map, /id: 'pins', type:/g), 2, 'the pill, and the circle it falls back to')
  for (const m of map.matchAll(/id: 'pins', type: '(symbol|circle)', source: SRC_PINS,\s+filter: (\w+),/g)) assert.equal(m[2], 'PRICED')
  assert.equal(count(map, /id: 'pins', type: '(symbol|circle)', source: SRC_PINS,\s+filter: PRICED,/g), 2)
  const pill = layer('pins')
  assert.match(pill, /type: 'symbol'/)
  assert.match(pill, /'text-field': \['get', 'label'\]/)
  assert.match(pill, /'icon-image': 'cuna-pill', 'icon-text-fit': 'both'/)
  assert.match(pill, /'icon-allow-overlap': true, 'text-allow-overlap': true/)
  assert.match(layer('pins-dot'), /type: 'circle', source: SRC_PINS,\s+filter: UNPRICED,/)
  // The old loose price text is gone.
  assert.doesNotMatch(map, /pins-label/)
  // The click and hover code still asks for the layer called 'pins'.
  assert.ok(map.includes("const PIN_LAYERS = ['pins', 'pins-dot']"))
  // The words on a pin are the ones the map had before.
  assert.match(map, /label: p\.price \? \(Number\(p\.price\) < 10000 \? '\$' \+ Number\(p\.price\)\.toLocaleString\(\) : shortMoney\(p\.price\)\) : ''/)
})

test('the pill is one stretchable image, and the map works without it', () => {
  assert.ok(map.includes('const PILL = { pixelRatio: 2, stretchX: [[24, 56]], stretchY: [[20, 28]], content: [16, 8, 64, 40] }'))
  assert.match(map, /const image = pillImage\(fill, stroke\)\n\s+if \(!image\) return false\n\s+try \{\n\s+map\.addImage\(name, image, PILL\)\n\s+return true\n\s+\} catch/)
  assert.match(map, /const pills = addPill\(map, 'cuna-pill', MAP_COLORS\.white, MAP_COLORS\.warmGray\)\s+&& addPill\(map, 'cuna-pill-dark', MAP_COLORS\.charcoal, MAP_COLORS\.white\)/)
  // No pill: circles with the price above them, in a branch of its own.
  const fallback = map.slice(map.indexOf('if (pills) {'), map.indexOf("id: 'pins-lit-dot'"))
  assert.match(fallback, /\} else \{\s+map\.addLayer\(\{\s+id: 'pins', type: 'circle', source: SRC_PINS,/)
  assert.match(fallback, /id: 'pins-text', type: 'symbol', source: SRC_PINS, minzoom: 13,/)
  assert.equal(count(fallback, /icon-image/g), 1, 'the fallback uses no image')
  // The helper: 80 x 48, never throws, null where there is no 2d canvas.
  const helper = lib.slice(lib.indexOf('export function pillImage(fill, stroke) {'), lib.indexOf('let loader = null'))
  assert.ok(helper.length > 0)
  assert.match(helper, /if \(typeof document === 'undefined'\) return null/)
  assert.match(helper, /const width = 80, height = 48, line = 2/)
  assert.match(helper, /if \(!ctx\) return null/)
  assert.match(helper, /return \{ width, height, data \}/)
  assert.match(helper, /\} catch \{\n\s+return null\n\s+\}/)
  assert.doesNotMatch(noComments(helper), /#[0-9a-fA-F]{3,8}\b/, 'the colours are passed in')
})

test('the pill helper gives null instead of throwing where there is no canvas', async () => {
  // mapbox.js reads import.meta.env at the top, which plain Node does not
  // have, so the function is lifted out of the file and run by itself.
  const body = lib.slice(lib.indexOf('export function pillImage(fill, stroke) {'), lib.indexOf('let loader = null')).replace('export function', 'return function')
  const pillImage = new Function(body)()
  assert.equal(pillImage('white', 'gray'), null)
  const had = globalThis.document
  try {
    globalThis.document = { createElement: () => ({ getContext: () => null }) }
    assert.equal(pillImage('white', 'gray'), null)
    globalThis.document = { createElement: () => { throw new Error('no canvas') } }
    assert.equal(pillImage('white', 'gray'), null)
    // A canvas that works: the size and the pixels come back, in the two colours asked for.
    const calls = []
    const ctx = new Proxy({}, {
      get: (t, k) => k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : (t[k] ?? ((...a) => { calls.push(k) })),
      set: (t, k, v) => { t[k] = v; return true },
    })
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
    const image = pillImage('white', 'gray')
    assert.equal(image.width, 80)
    assert.equal(image.height, 48)
    assert.equal(image.data.length, 80 * 48 * 4)
    assert.equal(ctx.fillStyle, 'white')
    assert.equal(ctx.strokeStyle, 'gray')
    assert.equal(count(calls.join(','), /arcTo/g), 4)
  } finally {
    if (had === undefined) delete globalThis.document
    else globalThis.document = had
  }
})

test('the lit pin has its own source, so it shows inside a group', () => {
  assert.ok(map.includes("const SRC_LIT = 'cuna-lit'"))
  assert.match(map, /map\.addSource\(SRC_LIT, \{ type: 'geojson', data: litToGeoJSON\(/)
  assert.doesNotMatch(map.slice(map.indexOf('map.addSource(SRC_LIT'), map.indexOf('\n', map.indexOf('map.addSource(SRC_LIT'))), /cluster/)
  // paintLit fills that source from the pins kept by id; it no longer filters the grouped source.
  const paint = map.slice(map.indexOf('function paintLit() {'), map.indexOf('useImperativeHandle('))
  assert.match(paint, /getSource\(SRC_LIT\)/)
  assert.match(paint, /const id = hoverId\.current \?\? pressedId\.current/)
  assert.match(paint, /source\.setData\(litToGeoJSON\(id \? pinsById\.current\.get\(id\) : null\)\)/)
  assert.doesNotMatch(map, /setFilter\('pins-lit'/)
  assert.match(map, /pinsById\.current = new Map\(data\.features\.map\(f => \[f\.properties\.id, f\]\)\)/)
  // New pins: the kept list is renewed and the lit pin is drawn again.
  assert.match(map, /map\.getSource\(SRC_PINS\)\.setData\(keepPins\(pinsToGeoJSON\(points\)\)\)\n\s+paintLit\(\)/)
  // A dark pill with white words, drawn last.
  const lit = layer('pins-lit')
  assert.match(lit, /type: 'symbol', source: SRC_LIT/)
  assert.match(lit, /'icon-image': 'cuna-pill-dark'/)
  assert.match(lit, /'text-color': MAP_COLORS\.white/)
  assert.match(layer('pins-lit-dot'), /type: 'circle', source: SRC_LIT/)
  const ids = [...map.matchAll(/\n\s+id: '([\w-]+)', type: '/g)].map(m => m[1])
  assert.deepEqual(ids.slice(-2), ['pins-lit-dot', 'pins-lit'], 'the lit pin is added last, so it is on top')
})

test('hover and click never treat a group as a pin', () => {
  assert.match(map, /const pin = under\(PIN_LAYERS\)\.find\(f => !f\.properties\?\.point_count\)/)
  // The exact point first; a near miss (8px) on a pin or a group still counts.
  assert.match(map, /const hit = map\.queryRenderedFeatures\(e\.point, \{ layers \}\)\n\s*return hit\.length \? hit : map\.queryRenderedFeatures\(near, \{ layers \}\)/)
  assert.match(map, /if \(!feature \|\| feature\.properties\?\.point_count\) return/)
  // Both pin layers tell the feed which card to light, and when the pointer leaves.
  assert.match(map, /for \(const layer of PIN_LAYERS\) \{\s+map\.on\('mousemove', layer, e => \{/)
  assert.equal(count(map, /propsRef\.current\.onHoverPin\?\.\(id\)/g), 1)
  assert.equal(count(map, /propsRef\.current\.onHoverPin\?\.\(null\)/g), 1)
  assert.match(map, /if \(pick\) pick\(pin\.properties\.id\)\n\s+else open\?\.\(pin\.properties\.id\)/)
})

test('the Draw button says Draw, and the rest of drawing is as it was', () => {
  assert.match(map, /onClick=\{startDrawing\} aria-label="Draw your own search area">Draw<\/Button>/)
  assert.doesNotMatch(map, /Draw area/)
  for (const words of ["'Tap the map to add corners (at least 3)'", "'Add more corners or tap Done'", 'aria-label="Finish drawing"', '>Undo</Button>', '>Cancel</Button>', '>Clear</Button>']) {
    assert.ok(map.includes(words), words)
  }
  assert.match(map, /Done\{draft\.length \? ` \(\$\{draft\.length\}\)` : ''\}/)
  assert.match(map, /const polygon = ringToPolygon\(draft\)/)
  assert.match(map, /if \(polygon\) onAreaChange\?\.\(polygon\)/)
})

test('the props and the ref the feed uses are unchanged', () => {
  assert.ok(map.includes('{ points, selectedIds, onToggleArea, area, onAreaChange, onClear, onOpenListing, onSelectPin, onHoverPin, quietHint = false, note, className = \'\', children }, ref) {'))
  assert.match(map, /highlight\(id\) \{ hoverId\.current = id \|\| null; paintLit\(\) \}/)
  assert.match(map, /select\(id\) \{ pressedId\.current = id \|\| null; paintLit\(\) \}/)
  assert.match(map, /resize\(\) \{ try \{ mapRef\.current\?\.resize\(\) \}/)
  assert.match(map, /refit\(\) \{ fittedRef\.current = false; refitAsked\.current = true \}/)
  assert.match(map, /\{note && <p className="fm-note" role="status">\{note\}<\/p>\}/)
  // A tap on a neighborhood still reaches the feed.
  assert.match(map, /if \(hood\) propsRef\.current\.onToggleArea\?\.\(hood\.properties\.id\)/)
})

test('map colours come from MAP_COLORS, and the map library stays lazy', () => {
  assert.doesNotMatch(map, /#[0-9a-fA-F]{3,8}\b/, 'no hex in FeedMap.jsx')
  assert.doesNotMatch(map, /rgba?\(/)
  assert.match(lib, /export function mapsEnabled\(/)
  for (const key of ['brick', 'charcoal', 'warmGray', 'white']) assert.match(lib, new RegExp(`\\n  ${key}: '#`))
  for (const src of [map, lib]) {
    assert.doesNotMatch(src, /^import .*['"]mapbox-gl/m, 'no static import of the map library')
    assert.doesNotMatch(src, /from ['"]mapbox-gl/)
  }
  assert.equal(count(lib, /import\('mapbox-gl'\)/g), 1)
  assert.doesNotMatch(map, /mapbox-gl/)
})

test('on a phone with the floating button, the map hint sits above the lifted Mapbox mark', () => {
  const css = readFileSync(new URL('../src/styles/pages/browse.css', import.meta.url), 'utf8')
  assert.match(css, /\.br-page:not\(\.br-wide\)\.br-has-fab \.br-map \.mapboxgl-ctrl-bottom-left \{ bottom: calc\(var\(--control-h\) \+ var\(--space-6\)\); \}/)
  assert.match(css, /\.br-page:not\(\.br-wide\)\.br-has-fab \.br-map \.fm-hint \{ bottom: calc\(var\(--control-h\) \+ var\(--space-6\) \+ var\(--space-8\)\); \}/)
  const map = readFileSync(new URL('../src/components/FeedMap.jsx', import.meta.url), 'utf8')
  assert.ok(map.includes('Pick a neighborhood to search inside it'))
  assert.ok(!map.includes('Tap a neighborhood'))
})
