/* Cuna's service worker. Written by hand, no build step, no library.
 *
 * What it is for: opening Cuna quickly, and showing something friendly when
 * there is no connection. What it must never do: answer with saved data.
 * Listings, sign-ins, messages and chat always come from the network.
 *
 * The rules, in the order route() applies them. "Left alone" means this
 * file does not call respondWith, so the browser handles the request as
 * if no service worker existed.
 *
 *   1. Not a GET                         left alone
 *   2. Another origin (Supabase, Mapbox,
 *      Google Fonts, Resend, anything)   left alone
 *   3. /api/*                            left alone
 *   4. Has an Authorization header       left alone
 *   5. Has a Range header                left alone
 *   6. A page navigation                 network first. Only when the network
 *                                        fails: the saved app shell, and if
 *                                        there is none, offline.html. The
 *                                        page the network returns is never
 *                                        saved.
 *   7. /assets/* (file names carry a
 *      content hash, so they never
 *      change)                           cache first, then network
 *   8. The offline page and brand marks  network first, saved copy if offline
 *   9. Everything else                   left alone
 *
 * The "app shell" is /app.html: the empty page that starts the React app
 * (scripts/prerender-static.mjs makes it; vercel.json sends every address
 * without a file of its own there). It is NOT /index.html, which after the
 * build is the pre-rendered landing page. A signed-in person who is offline
 * therefore gets the app, never a saved landing page. The shell is fetched
 * fresh when this worker installs and again after every navigation that
 * reached the network, so it follows each deploy.
 *
 * Tests: tests/pwa-sw.test.mjs runs this exact file in a fake worker.
 * Change VERSION when the caching rules change, so old caches are dropped.
 */

const VERSION = 'v1'
const PREFIX = 'cuna-'
const BRAND_CACHE = PREFIX + 'brand-' + VERSION
const SHELL_CACHE = PREFIX + 'shell-' + VERSION
const ASSET_CACHE = PREFIX + 'assets-' + VERSION
const CURRENT_CACHES = [BRAND_CACHE, SHELL_CACHE, ASSET_CACHE]

const SHELL_URL = '/app.html'
const OFFLINE_URL = '/offline.html'
// Precached at install: the offline page and the brand marks. Nothing else.
const PRECACHE = [OFFLINE_URL, '/favicon.svg', '/icons/icon-192.png']
// Hashed files pile up across deploys. refreshShell() drops the previous
// deploy's files when the shell changes; this count is only a backstop.
const ASSET_LIMIT = 40

const noop = () => {}

function isHtml(response) {
  return (response.headers.get('content-type') || '').toLowerCase().includes('text/html')
}

// A response worth keeping: a plain 200 from this site, not a redirect.
function isSavable(response) {
  return !!response && response.status === 200 && !response.redirected && (response.type === 'basic' || response.type === 'default')
}

// Decides what to do with a request. Returns 'navigate', 'asset', 'brand',
// or null for "left alone".
function route(request) {
  if (request.method !== 'GET') return null
  let url
  try { url = new URL(request.url) } catch (e) { return null }
  if (url.origin !== self.location.origin) return null
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return null
  if (request.headers && (request.headers.has('authorization') || request.headers.has('range'))) return null
  if (request.mode === 'navigate') return 'navigate'
  if (url.pathname.startsWith('/assets/')) return 'asset'
  if (PRECACHE.includes(url.pathname)) return 'brand'
  return null
}

function shellAssets(html) {
  return [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1]))]
}

async function trimAssets(cache) {
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - ASSET_LIMIT; i++) await cache.delete(keys[i])
}

// Saves a hashed asset. A missing /assets/ file now answers 404 (vercel.json
// keeps assets/ out of the app-shell rewrite); anything that is HTML is still
// never kept, in case that ever changes.
async function saveAsset(key, response) {
  if (!isSavable(response) || isHtml(response)) return
  const cache = await caches.open(ASSET_CACHE)
  await cache.put(key, response)
  await trimAssets(cache)
}

// Fetches the app shell fresh and keeps it, together with the script and
// style files it names, so the shell can actually start when offline.
async function refreshShell() {
  const response = await fetch(SHELL_URL, { cache: 'no-store' })
  if (!isSavable(response) || !isHtml(response)) return false
  const html = await response.clone().text()
  if (!html.includes('id="root"')) return false
  const shellCache = await caches.open(SHELL_CACHE)
  const before = await shellCache.match(SHELL_URL, { ignoreVary: true })
  const beforePaths = before ? shellAssets(await before.text()) : null
  await shellCache.put(SHELL_URL, response)
  const assetCache = await caches.open(ASSET_CACHE)
  const paths = shellAssets(html)
  // A new deploy: the shell names different files. Everything saved that the
  // new shell does not name belongs to an older deploy and can never be
  // asked for again, so it goes. (Parts of the new app that load later are
  // saved again the first time they are used.)
  if (beforePaths && paths.length && beforePaths.join('|') !== paths.join('|')) {
    for (const key of await assetCache.keys()) {
      const path = typeof key === 'string' ? key : new URL(key.url).pathname
      if (!paths.includes(path)) await assetCache.delete(key)
    }
  }
  await Promise.all(paths.map(async (path) => {
    if (await assetCache.match(path, { ignoreVary: true })) return
    try { await saveAsset(path, await fetch(path)) } catch (e) { /* offline or missing: try again next time */ }
  }))
  return true
}

async function precache() {
  const cache = await caches.open(BRAND_CACHE)
  await Promise.all(PRECACHE.map(async (path) => {
    const response = await fetch(path, { cache: 'reload' })
    if (!isSavable(response)) throw new Error('precache failed: ' + path)
    await cache.put(path, response)
  }))
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await precache()
    // Best effort: a preview or a local server may have no /app.html.
    await refreshShell().catch(noop)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(n => n.startsWith(PREFIX) && !CURRENT_CACHES.includes(n)).map(n => caches.delete(n)))
    await self.clients.claim()
  })())
})

async function fromCache(cacheName, key) {
  const cache = await caches.open(cacheName)
  return cache.match(key, { ignoreVary: true })
}

async function handleNavigate(event) {
  try {
    const response = await fetch(event.request)
    // The network answered: this page is NOT saved. Only the shell is renewed.
    if (response.ok) event.waitUntil(refreshShell().catch(noop))
    return response
  } catch (e) {
    const shell = await fromCache(SHELL_CACHE, SHELL_URL)
    if (shell) return shell
    const offline = await fromCache(BRAND_CACHE, OFFLINE_URL)
    if (offline) return offline
    return new Response('You are offline. Check your connection and try again.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }
}

async function handleAsset(event) {
  const path = new URL(event.request.url).pathname
  const saved = await fromCache(ASSET_CACHE, path)
  if (saved) return saved
  const response = await fetch(event.request)
  event.waitUntil(saveAsset(path, response.clone()).catch(noop))
  return response
}

async function handleBrand(event) {
  const path = new URL(event.request.url).pathname
  try {
    return await fetch(event.request)
  } catch (e) {
    const saved = await fromCache(BRAND_CACHE, path)
    if (saved) return saved
    throw e
  }
}

self.addEventListener('fetch', (event) => {
  const kind = route(event.request)
  if (kind === 'navigate') event.respondWith(handleNavigate(event))
  else if (kind === 'asset') event.respondWith(handleAsset(event))
  else if (kind === 'brand') event.respondWith(handleBrand(event))
  // Anything else: no respondWith. The browser does what it always did.
})
