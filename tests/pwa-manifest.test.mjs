// The manifest, the icon and splash files it and index.html name, the
// index.html tags (and that they survive prerendering), the offline page
// and the vercel.json headers. No network: `npm run test:pwa`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ICONS, SPLASH, splashFile, splashTags, pngInfo, decodePng, encodePng } from '../scripts/pwa-assets.mjs'
import { page } from '../scripts/prerender-static.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = resolve(ROOT, 'public')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')
const manifest = JSON.parse(read('public/manifest.webmanifest'))
const index = read('index.html')

test('the manifest parses and has every required field', () => {
  assert.equal(manifest.name, 'Cuna')
  assert.equal(manifest.short_name, 'Cuna')
  assert.equal(manifest.start_url, '/?source=pwa')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.background_color, '#FAF8F5') // --paper, the page
  assert.equal(manifest.theme_color, '#FFFFFF') // the same as index.html's theme-color
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4)
})

test('the manifest wording follows the house rules', () => {
  assert.equal(manifest.description, 'Cunas (apartments and homes) for rent and for sale in New York City, with every fee shown up front.')
  assert.ok(!/\bAI\b/.test(manifest.description), 'homes first: the description does not say AI')
  const words = JSON.stringify(manifest)
  assert.ok(!/[—–]/.test(words), 'no em or en dashes')
  assert.ok(!/\b(broker|agent)\b/i.test(manifest.description), 'Cuna is never called a broker or an agent')
})

test('every icon the manifest names exists, is a PNG of the stated size, and has the right purpose', () => {
  const purposes = new Set()
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('/'), icon.src)
    const file = resolve(PUBLIC, icon.src.slice(1))
    assert.ok(existsSync(file), `${icon.src} is missing`)
    assert.equal(icon.type, 'image/png')
    const info = pngInfo(readFileSync(file))
    assert.equal(`${info.width}x${info.height}`, icon.sizes, icon.src)
    purposes.add(icon.purpose + ' ' + icon.sizes)
    // A maskable icon is cropped to a circle: it must be a full, opaque square.
    if (icon.purpose === 'maskable') assert.equal(info.hasAlpha, false, `${icon.src} must be opaque`)
  }
  for (const need of ['any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512']) assert.ok(purposes.has(need), `manifest needs an icon for: ${need}`)
})

test('a maskable icon keeps the wordmark inside the safe middle', () => {
  const img = decodePng(readFileSync(resolve(PUBLIC, 'icons/maskable-512.png')))
  const bg = [img.rgba[0], img.rgba[1], img.rgba[2]]
  let outside = 0
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const i = (y * img.width + x) * 4
    const differs = Math.abs(img.rgba[i] - bg[0]) + Math.abs(img.rgba[i + 1] - bg[1]) + Math.abs(img.rgba[i + 2] - bg[2]) > 40
    if (differs && Math.hypot(x - 256, y - 256) > 0.4 * 512) outside++
  }
  assert.equal(outside, 0)
})

test('every generated icon and splash screen is on disk at its stated size', () => {
  for (const icon of ICONS) {
    const info = pngInfo(readFileSync(resolve(PUBLIC, icon.file)))
    assert.equal(info.width, icon.size, icon.file)
    assert.equal(info.height, icon.size, icon.file)
    if (icon.opaque) assert.equal(info.hasAlpha, false, `${icon.file} must have no alpha channel`)
  }
  for (const s of SPLASH) {
    const info = pngInfo(readFileSync(resolve(PUBLIC, splashFile(s))))
    assert.equal(info.width, s.w * s.dpr, splashFile(s))
    assert.equal(info.height, s.h * s.dpr, splashFile(s))
    assert.equal(info.hasAlpha, false, splashFile(s))
  }
  assert.equal(readdirSync(resolve(PUBLIC, 'splash')).filter(f => f.endsWith('.png')).length, SPLASH.length, 'no stray splash files')
  assert.ok(existsSync(resolve(PUBLIC, 'favicon.svg')))
  assert.ok(existsSync(resolve(PUBLIC, 'icons/icon.svg')))
})

test('the PNG writer round-trips', () => {
  const rgba = Buffer.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 10, 20, 30, 255])
  const back = decodePng(encodePng({ width: 2, height: 2, rgba }))
  assert.deepEqual([...back.rgba], [...rgba])
  const flat = decodePng(encodePng({ width: 2, height: 2, rgba }, { opaque: true, background: '#000000' }))
  assert.deepEqual([...flat.rgba.subarray(4, 8)], [0, 128, 0, 255])
})

test('index.html carries the install tags', () => {
  for (const tag of [
    '<link rel="manifest" href="/manifest.webmanifest" />',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
  ]) assert.ok(index.includes(tag), `index.html is missing ${tag}`)
  assert.match(index, /<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*" \/>/)
  assert.match(index, /<meta name="theme-color" content="#[0-9A-Fa-f]{6}" \/>/)
  for (const tag of splashTags()) assert.ok(index.includes(tag), `index.html is missing ${tag}`)
  assert.equal((index.match(/apple-touch-startup-image/g) || []).length, SPLASH.length)
  // Every local file the head points at exists.
  for (const m of index.matchAll(/<link[^>]+href="(\/[^"]+)"/g)) assert.ok(existsSync(resolve(PUBLIC, m[1].slice(1))), `${m[1]} is missing from public/`)
})

test('the install tags survive prerendering', () => {
  // Both prerender scripts start from dist/index.html and replace only the
  // <title> and the empty #root. page() is the function prerender-static uses.
  const built = index.replace('<script type="module" src="/src/main.jsx"></script>', '<script type="module" crossorigin src="/assets/index-abc123.js"></script>')
  const out = page(built, '<title>Landing</title>', '<div>landing</div>', '<style>.x{}</style>')
  assert.ok(out.includes('<link rel="manifest" href="/manifest.webmanifest" />'))
  assert.ok(out.includes('viewport-fit=cover'))
  assert.ok(out.includes('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />'))
  for (const tag of splashTags()) assert.ok(out.includes(tag))
  for (const script of ['prerender-static.mjs', 'prerender-neighborhoods.mjs']) {
    const src = read('scripts/' + script)
    assert.ok(src.includes(".replace(/<title>[^<]*<\\/title>/"), `${script} no longer replaces only the title`)
    assert.ok(!/replace\(\/<head/.test(src), `${script} must not rewrite the whole <head>`)
  }
})

test('the offline page stands alone', () => {
  const offline = read('public/offline.html')
  assert.match(offline, /You are offline/)
  assert.match(offline, /Try again/)
  assert.ok(!/<link[^>]+(stylesheet|href="http)/.test(offline), 'no stylesheet or outside link')
  assert.ok(!/<script[^>]+src=/.test(offline), 'no script file')
  assert.ok(!/<img|url\(/.test(offline), 'no image to fetch')
  assert.ok(!/[—–]/.test(offline), 'no em or en dashes')
})

test('vercel.json serves the worker uncached and the manifest with its content type', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const header = (source, key) => vercel.headers.find(h => h.source === source)?.headers.find(h => h.key.toLowerCase() === key)?.value
  assert.equal(header('/sw.js', 'cache-control'), 'no-cache')
  assert.match(header('/manifest.webmanifest', 'content-type'), /^application\/manifest\+json/)
  assert.equal(header('/offline.html', 'cache-control'), 'no-cache')
  // Every page address without a file of its own still ends at the app
  // shell. Addresses under /assets/ are left out, so a file that is gone
  // answers 404 and not the shell (tests/pwa-chunks.test.mjs). The only rewrites before that one are
  // the two for link previews (a listing and an agent page) and the listings
  // sitemap, which go to a server function (tests/growth-share.test.mjs);
  // none of them touches the worker.
  assert.deepEqual(vercel.rewrites[vercel.rewrites.length - 1], { source: '/((?!assets/).*)', destination: '/app.html' })
  assert.deepEqual(vercel.rewrites.slice(0, -1).map(r => r.source), ['/sitemap-listings.xml', '/listing/:id', '/agent/:id'])
  for (const r of vercel.rewrites.slice(0, -1)) assert.match(r.destination, /^\/api\/recorded-sales\?share=/)
  assert.equal(vercel.crons.length, 1)
})

test('still 12 server functions: the PWA adds no route', () => {
  const routes = readdirSync(resolve(ROOT, 'api')).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.ok(routes.length <= 12, `api/ has ${routes.length} route files; Vercel Hobby allows 12`)
})
