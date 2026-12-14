// Runs the real public/sw.js inside a fake service worker and proves its
// rules. No network, no browser: `npm run test:pwa`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = readFileSync(resolve(ROOT, 'public/sw.js'), 'utf8')
const ORIGIN = 'https://hellocuna.com'

const html = (body) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
const js = (body) => new Response(body, { status: 200, headers: { 'content-type': 'application/javascript' } })
const png = () => new Response('png', { status: 200, headers: { 'content-type': 'image/png' } })
const SHELL = '<!DOCTYPE html><html><head><script type="module" crossorigin src="/assets/index-abc123.js"></script><link rel="stylesheet" href="/assets/index-def456.css"></head><body><div id="root"></div></body></html>'

// What the fake site serves. A test can replace or add paths.
function site(extra = {}) {
  return {
    '/app.html': () => html(SHELL),
    '/offline.html': () => html('<h1>You are offline</h1>'),
    '/favicon.svg': () => new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } }),
    '/icons/icon-192.png': png,
    '/assets/index-abc123.js': () => js('console.log("app")'),
    '/assets/index-def456.css': () => new Response('body{}', { status: 200, headers: { 'content-type': 'text/css' } }),
    ...extra,
  }
}

function makeWorker({ routes = site(), existing = {} } = {}) {
  const w = { online: true, fetched: [], puts: [], deleted: [], skipWaiting: 0, claimed: 0, handlers: {}, routes }
  const stores = new Map(Object.entries(existing).map(([name, entries]) => [name, new Map(Object.entries(entries))]))
  w.stores = stores
  const keyOf = (k) => { const u = new URL(typeof k === 'string' ? k : k.url, ORIGIN); return u.pathname + u.search }
  const cacheFor = (name) => ({
    async match(k) { const hit = stores.get(name)?.get(keyOf(k)); return hit ? hit.clone() : undefined },
    async put(k, response) { w.puts.push({ cache: name, key: keyOf(k) }); stores.get(name).set(keyOf(k), response) },
    async delete(k) { return stores.get(name).delete(keyOf(k)) },
    async keys() { return [...stores.get(name).keys()].map(k => ({ url: ORIGIN + k })) },
  })
  const caches = {
    async open(name) { if (!stores.has(name)) stores.set(name, new Map()); return cacheFor(name) },
    async keys() { return [...stores.keys()] },
    async delete(name) { w.deleted.push(name); return stores.delete(name) },
    async match() { throw new Error('sw.js must open a named cache, not search every cache') },
  }
  const fetch = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN)
    w.fetched.push(url.origin === ORIGIN ? url.pathname + url.search : url.href)
    if (!w.online) throw new TypeError('Failed to fetch')
    const make = w.routes[url.pathname]
    // Like production: an address with no file of its own gets the app shell.
    return make ? make() : html(SHELL)
  }
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => { w.handlers[type] = fn },
    skipWaiting: async () => { w.skipWaiting++ },
    clients: { claim: async () => { w.claimed++ } },
  }
  vm.runInNewContext(SOURCE, { self, caches, fetch, URL, Response, Headers, Promise, Set, Error, TypeError, console })

  // Fires an install or activate event and waits for it to settle.
  w.lifecycle = async (type) => { const waits = []; w.handlers[type]({ waitUntil: p => waits.push(p) }); await Promise.all(waits) }
  // Fires a fetch event. `handled` is false when sw.js left it to the browser.
  w.request = async (path, { method = 'GET', mode = 'cors', headers = {} } = {}) => {
    const waits = []
    let answer
    const request = { url: path.startsWith('http') ? path : ORIGIN + path, method, mode, headers: new Headers(headers) }
    w.handlers.fetch({ request, respondWith: p => { answer = p }, waitUntil: p => waits.push(p) })
    if (answer === undefined) return { handled: false }
    let response, error
    try { response = await answer } catch (e) { error = e }
    await Promise.all(waits)
    return { handled: true, response, error, body: response ? await response.clone().text() : null }
  }
  w.cached = (name) => [...(stores.get(name)?.keys() || [])]
  w.cacheNames = () => [...stores.keys()]
  return w
}

async function installed(opts) {
  const w = makeWorker(opts)
  await w.lifecycle('install')
  await w.lifecycle('activate')
  w.fetched.length = 0
  w.puts.length = 0
  return w
}

const everyCachedKey = (w) => w.cacheNames().flatMap(n => w.cached(n))

test('install precaches only the offline page, brand marks and the app shell, then skips waiting', async () => {
  const w = makeWorker()
  await w.lifecycle('install')
  assert.equal(w.skipWaiting, 1)
  const keys = everyCachedKey(w).sort()
  assert.deepEqual(keys, ['/app.html', '/assets/index-abc123.js', '/assets/index-def456.css', '/favicon.svg', '/icons/icon-192.png', '/offline.html'])
  for (const k of keys) assert.ok(!/^\/(api|index\.html|neighborhoods|listing|for-brokers|feed)(\/|$)/.test(k) && k !== '/', `unexpected precache entry ${k}`)
  for (const n of w.cacheNames()) assert.match(n, /^cuna-(brand|shell|assets)-v\d+$/)
})

test('install still succeeds when there is no app shell to fetch', async () => {
  const w = makeWorker({ routes: site({ '/app.html': () => new Response('nope', { status: 404, headers: { 'content-type': 'text/html' } }) }) })
  await w.lifecycle('install')
  assert.equal(w.skipWaiting, 1)
  assert.deepEqual(everyCachedKey(w).sort(), ['/favicon.svg', '/icons/icon-192.png', '/offline.html'])
})

test('activate deletes old Cuna caches, keeps the current ones and other sites\' caches, and claims clients', async () => {
  const w = makeWorker({ existing: { 'cuna-shell-v0': {}, 'cuna-assets-old': {}, 'cuna-static-2025': {}, 'someone-elses-cache': {} } })
  await w.lifecycle('install')
  await w.lifecycle('activate')
  assert.deepEqual(w.deleted.sort(), ['cuna-assets-old', 'cuna-shell-v0', 'cuna-static-2025'])
  assert.equal(w.claimed, 1)
  assert.ok(w.cacheNames().includes('someone-elses-cache'))
  assert.equal(w.cacheNames().filter(n => n.startsWith('cuna-')).length, 3)
})

test('/api/* is never intercepted, answered from cache, or cached', async () => {
  // Even with a poisoned cache entry for the exact address, the worker stays out.
  const w = await installed({ existing: { 'cuna-assets-v1': { '/api/market': new Response('STALE') }, 'cuna-brand-v1': { '/api/ai': new Response('STALE') } } })
  for (const [path, init] of [
    ['/api/market', {}],
    ['/api/ai', {}],
    ['/api/chat?x=1', {}],
    ['/api', {}],
    ['/api/listing-freshness?t=abc', { mode: 'navigate' }], // a signed link opened from an email
    ['/api/alerts-unsubscribe?t=abc', { mode: 'navigate' }],
    ['/api/send-inquiry', { method: 'POST' }],
  ]) {
    const r = await w.request(path, init)
    assert.equal(r.handled, false, `${path} must be left to the browser`)
  }
  assert.equal(w.fetched.length, 0)
  assert.equal(w.puts.length, 0)
})

test('anything that is not a GET is ignored', async () => {
  const w = await installed()
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
    for (const path of ['/anything', '/assets/index-abc123.js', '/', '/offline.html']) {
      assert.equal((await w.request(path, { method })).handled, false, `${method} ${path}`)
      assert.equal((await w.request(path, { method, mode: 'navigate' })).handled, false, `${method} ${path} (navigate)`)
    }
  }
  assert.equal(w.fetched.length, 0)
  assert.equal(w.puts.length, 0)
})

test('cross-origin requests are ignored (Supabase, Mapbox, fonts, Resend)', async () => {
  const w = await installed()
  for (const url of [
    'https://abc.supabase.co/rest/v1/listings?select=*',
    'https://abc.supabase.co/auth/v1/token?grant_type=refresh_token',
    'https://abc.supabase.co/storage/v1/object/public/listing-photos/a/b.jpg',
    'https://api.mapbox.com/styles/v1/mapbox/light-v11',
    'https://fonts.googleapis.com/css2?family=DM+Sans',
    'https://fonts.gstatic.com/s/dmsans/v1/x.woff2',
    'https://api.resend.com/emails',
    'https://hellocuna.com.evil.example/assets/index-abc123.js',
    'http://hellocuna.com/assets/index-abc123.js',
  ]) {
    assert.equal((await w.request(url)).handled, false, url)
    assert.equal((await w.request(url, { mode: 'navigate' })).handled, false, url + ' (navigate)')
  }
  assert.equal(w.fetched.length, 0)
  assert.equal(w.puts.length, 0)
})

test('a request with an Authorization header is ignored, even for a hashed asset', async () => {
  const w = await installed()
  for (const path of ['/assets/index-abc123.js', '/some/data.json', '/offline.html']) {
    assert.equal((await w.request(path, { headers: { Authorization: 'Bearer abc' } })).handled, false, path)
  }
  assert.equal((await w.request('/assets/video.mp4', { headers: { Range: 'bytes=0-10' } })).handled, false)
  assert.equal(w.fetched.length, 0)
})

test('other same-origin files are left to the browser', async () => {
  const w = await installed()
  for (const path of ['/manifest.webmanifest', '/sitemap.xml', '/robots.txt', '/sw.js', '/icons/icon-512.png', '/neighborhoods/astoria']) {
    assert.equal((await w.request(path)).handled, false, path)
  }
})

test('a navigation goes to the network first and the page itself is never saved', async () => {
  const landing = '<html>LANDING built at deploy time</html>'
  const w = await installed({ routes: site({ '/': () => html(landing), '/neighborhoods/astoria': () => html('<html>ASTORIA with listing counts</html>') }) })
  const home = await w.request('/?source=pwa', { mode: 'navigate' })
  assert.equal(home.handled, true)
  assert.equal(home.body, landing)
  const hood = await w.request('/neighborhoods/astoria', { mode: 'navigate' })
  assert.equal(hood.body, '<html>ASTORIA with listing counts</html>')
  // The only thing written after a navigation is the fresh app shell.
  assert.deepEqual([...new Set(w.puts.map(p => p.key))], ['/app.html'])
  assert.ok(!everyCachedKey(w).some(k => k === '/' || k.startsWith('/?') || k.startsWith('/neighborhoods')))
  assert.ok(w.fetched.includes('/app.html'), 'the shell is fetched fresh after a successful navigation')
})

test('the saved shell follows a deploy: a later navigation replaces it', async () => {
  const w = await installed()
  const next = SHELL.replace('index-abc123.js', 'index-NEW999.js')
  w.routes['/app.html'] = () => html(next)
  w.routes['/assets/index-NEW999.js'] = () => js('console.log("new app")')
  await w.request('/feed', { mode: 'navigate' })
  w.online = false
  const offline = await w.request('/feed', { mode: 'navigate' })
  assert.equal(offline.body, next)
  assert.ok(w.cached('cuna-assets-v1').includes('/assets/index-NEW999.js'), 'the new shell\'s script is saved with it')
})

test('a deploy drops the previous deploy\'s files; the same deploy drops nothing', async () => {
  const routes = site({ '/assets/Map-old111.js': () => js('old map') })
  const w = await installed({ routes })
  await w.request('/assets/Map-old111.js')
  // Same deploy, another navigation: the later-loaded part stays.
  await w.request('/feed', { mode: 'navigate' })
  assert.deepEqual(w.cached('cuna-assets-v1').sort(), ['/assets/Map-old111.js', '/assets/index-abc123.js', '/assets/index-def456.css'])
  // New deploy: a new entry script, the same stylesheet.
  w.routes['/app.html'] = () => html(SHELL.replace('index-abc123.js', 'index-NEW999.js'))
  w.routes['/assets/index-NEW999.js'] = () => js('console.log("new app")')
  await w.request('/feed', { mode: 'navigate' })
  assert.deepEqual(w.cached('cuna-assets-v1').sort(), ['/assets/index-NEW999.js', '/assets/index-def456.css'])
  // A shell that is not the shell (captive portal, error page) drops nothing.
  w.routes['/app.html'] = () => html('<html>Sign in to this network</html>')
  await w.request('/feed', { mode: 'navigate' })
  assert.deepEqual(w.cached('cuna-assets-v1').sort(), ['/assets/index-NEW999.js', '/assets/index-def456.css'])
  assert.deepEqual(w.cached('cuna-brand-v1').sort(), ['/favicon.svg', '/icons/icon-192.png', '/offline.html'])
})

test('offline navigation falls back to the saved shell, never to a landing page', async () => {
  const w = await installed({ routes: site({ '/': () => html('<html>LANDING</html>') }) })
  await w.request('/', { mode: 'navigate' }) // online once
  w.online = false
  for (const path of ['/', '/?source=pwa', '/feed', '/listing/abc', '/inbox/123']) {
    const r = await w.request(path, { mode: 'navigate' })
    assert.equal(r.handled, true)
    assert.equal(r.body, SHELL, `${path} gets the app shell`)
    assert.equal(r.response.status, 200)
  }
})

test('offline navigation with no saved shell shows offline.html', async () => {
  const w = await installed({ routes: site({ '/app.html': () => new Response('gone', { status: 404, headers: { 'content-type': 'text/html' } }) }) })
  assert.deepEqual(w.cached('cuna-shell-v1'), [])
  w.online = false
  const r = await w.request('/listing/abc', { mode: 'navigate' })
  assert.equal(r.body, '<h1>You are offline</h1>')
})

test('offline navigation with nothing saved at all still answers in plain words', async () => {
  const w = makeWorker() // never installed: empty caches
  w.online = false
  const r = await w.request('/feed', { mode: 'navigate' })
  assert.equal(r.response.status, 503)
  assert.match(r.body, /offline/i)
})

test('a server error on a navigation is passed through, not replaced', async () => {
  const w = await installed({ routes: site({ '/feed': () => new Response('upstream error', { status: 502 }) }) })
  const r = await w.request('/feed', { mode: 'navigate' })
  assert.equal(r.response.status, 502)
  assert.equal(w.puts.length, 0)
})

test('hashed assets are cache-first: one network trip, then none', async () => {
  const w = await installed({ routes: site({ '/assets/Feed-777aaa.js': () => js('feed chunk') }) })
  const first = await w.request('/assets/Feed-777aaa.js')
  assert.equal(first.body, 'feed chunk')
  assert.deepEqual(w.fetched, ['/assets/Feed-777aaa.js'])
  w.online = false
  const second = await w.request('/assets/Feed-777aaa.js')
  assert.equal(second.body, 'feed chunk')
  assert.equal(w.fetched.length, 1)
})

test('a missing asset answered with the HTML shell is returned but never saved', async () => {
  const w = await installed()
  const r = await w.request('/assets/old-hash-000000.js') // no such file: the fake site answers with the shell, like production
  assert.equal(r.body, SHELL)
  assert.equal(w.puts.length, 0)
  assert.ok(!w.cached('cuna-assets-v1').includes('/assets/old-hash-000000.js'))
})

test('error responses for assets are not saved', async () => {
  const w = await installed({ routes: site({ '/assets/broken-1.js': () => new Response('boom', { status: 500, headers: { 'content-type': 'application/javascript' } }) }) })
  const r = await w.request('/assets/broken-1.js')
  assert.equal(r.response.status, 500)
  assert.equal(w.puts.length, 0)
})

test('the asset cache is capped', async () => {
  const routes = site()
  for (let i = 0; i < 100; i++) routes[`/assets/chunk-${i}.js`] = () => js('chunk ' + i)
  const w = await installed({ routes })
  for (let i = 0; i < 100; i++) await w.request(`/assets/chunk-${i}.js`)
  assert.equal(w.cached('cuna-assets-v1').length, 40)
  assert.ok(w.cached('cuna-assets-v1').includes('/assets/chunk-99.js'))
})

test('the offline page and brand marks are network-first with the saved copy as a fallback', async () => {
  const w = await installed()
  const online = await w.request('/favicon.svg')
  assert.equal(online.handled, true)
  assert.deepEqual(w.fetched, ['/favicon.svg'])
  w.online = false
  assert.equal((await w.request('/favicon.svg')).body, '<svg/>')
})

test('the source names no third party and pulls in no other script', () => {
  assert.ok(!/importScripts/.test(SOURCE.replace(/\/\*[\s\S]*?\*\//g, '')))
  assert.ok(!/workbox/i.test(SOURCE))
  assert.ok(!/https?:\/\//.test(SOURCE), 'sw.js must not hard-code any address')
  assert.match(SOURCE, /skipWaiting\(\)/)
  assert.match(SOURCE, /clients\.claim\(\)/)
})
