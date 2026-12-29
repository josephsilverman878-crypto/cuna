// The first download and the parts that load later: which pages are in
// which, what happens when a later part cannot be fetched, the caching
// rules for hashed files, and the fonts. Reads source files and runs the
// plain logic in src/lib/chunkLoad.js. No build, no network:
// `npm run test:pwa`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isChunkLoadError, withRetry, pick, groupFor } from '../src/lib/chunkLoad.js'

const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8')
const main = read('src/main.jsx')
const routes = read('src/routes/index.js')
const GROUP_FILES = ['signin', 'account', 'poster', 'legal', 'guides', 'chat']

// ------------------------------------------------------------ what is where
test('only the front page, Browse, the listing page and Not found are in the first download', () => {
  const direct = [...main.matchAll(/^import (\w+) from '\.\/pages\/(\w+)'/gm)].map(m => m[2]).sort()
  assert.deepEqual(direct, ['Feed', 'Landing', 'ListingDetail', 'NotFound'])
  assert.doesNotMatch(main, /from '\.\/routes\/(?!index)/, 'main.jsx reaches the groups only through src/routes/index.js')
})

test('every page file is routed: first download, or exactly one group', () => {
  const pages = readdirSync(fileURLToPath(new URL('../src/pages/', import.meta.url))).filter(f => f.endsWith('.jsx')).map(f => f.replace('.jsx', ''))
  const eager = ['Feed', 'Landing', 'ListingDetail', 'NotFound']
  const own = { Inbox: 'inbox', Admin: 'admin' } // a file of their own
  const grouped = {}
  for (const g of GROUP_FILES) {
    for (const m of read(`src/routes/${g}.js`).matchAll(/export \{ default as (\w+) \} from '\.\.\/pages\/(\w+)'/g)) {
      assert.equal(m[1], m[2], `${g}: a page is exported under its own name`)
      assert.ok(!grouped[m[1]], `${m[1]} is in two groups`)
      grouped[m[1]] = g
    }
  }
  for (const p of pages) {
    const places = [eager.includes(p), !!grouped[p], !!own[p]].filter(Boolean).length
    assert.equal(places, 1, `${p} must be in the first download or in exactly one group`)
  }
  // Each grouped page has its lazy line, pointing at the group that holds it.
  for (const [name, g] of Object.entries(grouped)) assert.ok(routes.includes(`export const ${name} = page('${g}', '${name}')`), `${name} is not declared in src/routes/index.js`)
  for (const [name, g] of Object.entries(own)) {
    assert.ok(routes.includes(`${g}: () => import('../pages/${name}')`), name)
    assert.ok(routes.includes(`export const ${name} = lazy(() => withRetry(groups.${g}))`), name)
  }
  // And main.jsx uses the lazy ones, never its own copy.
  for (const name of [...Object.keys(grouped), ...Object.keys(own)]) assert.doesNotMatch(main, new RegExp(`import ${name} from`), name)
})

test('the groups are few: the service worker keeps at most 40 saved files', () => {
  const groups = [...routes.matchAll(/^  (\w+): \(\) => import\(/gm)].map(m => m[1])
  assert.deepEqual(groups, ['signin', 'account', 'poster', 'legal', 'guides', 'chat', 'inbox', 'admin', 'preview'])
  assert.match(read('public/sw.js'), /const ASSET_LIMIT = 40/)
  // No page is imported on its own anywhere else in src/routes/.
  assert.equal((routes.match(/import\(/g) || []).length, groups.length)
})

test('an address maps to the group that holds its page', () => {
  const cases = {
    '/': null, '/feed': null, '/listing/abc': null, '/swipe': null, '/nowhere': null, '/new-to-ny': null,
    '/login': 'signin', '/register': 'signin', '/register/pro': 'signin', '/forgot-password': 'signin', '/reset-password': 'signin', '/auth/callback': 'signin', '/auth/confirm': 'signin',
    '/profile': 'account', '/history': 'account', '/alerts': 'account',
    '/dashboard': 'poster', '/post-listing': 'poster', '/edit-listing/9': 'poster', '/team': 'poster', '/demand': 'poster', '/bulk': 'poster', '/get-verified': 'poster',
    '/terms': 'legal', '/privacy': 'legal',
    '/for-brokers': 'guides', '/help': 'guides', '/what-cuna-does': 'guides', '/market': 'guides', '/neighborhoods': 'guides', '/neighborhoods/astoria': 'guides', '/building/123': 'guides', '/agent/7': 'guides', '/brokerage/7': 'guides',
    '/ask': 'chat', '/inbox': 'inbox', '/inbox/42': 'inbox', '/admin': 'admin',
    // The options for review.
    '/preview': 'preview', '/preview/home-a': 'preview', '/preview/header': 'preview', '/preview/post-b': 'preview',
    // Old addresses that only redirect belong to no group: the page they land on asks for its own.
    '/application': null, '/leads': null, '/messages': null, '/new-to-ny/classic': null, '/new-to-ny/results': null,
    '/helpful': null, '/administrator': null,
  }
  for (const [path, group] of Object.entries(cases)) assert.equal(groupFor(path), group, path)
  // Every address a group claims is a real route.
  for (const path of Object.keys(cases).filter(p => cases[p])) {
    const pattern = path.replace(/\/(abc|9|astoria|123|7|42)$/, '')
    assert.ok(new RegExp(`path="${pattern}(/:\\w+)?"`).test(main), `${path} is not a route in main.jsx`)
  }
  assert.match(main, /^preloadFor\(window\.location\.pathname\)$/m)
})

// ------------------------------------------------------- mounted once, shell
test('the app shell and its three helpers are still mounted once, outside the lazy part', () => {
  for (const tag of ['<AskCunaLauncher />', '<OnboardingHost />', '<InstallPrompt />', '<AppRoutes />']) assert.equal(main.split(tag).length, 2, tag)
  for (const name of ['AskCunaLauncher', 'OnboardingHost', 'InstallPrompt', 'AppShell']) assert.match(main, new RegExp(`^import ${name} from '\\./components/`, 'm'), `${name} is in the first download`)
  // They sit beside the routes, not inside the Suspense that waits for a page.
  const shell = main.slice(main.indexOf('<AppShell>'), main.indexOf('</AppShell>'))
  assert.ok(!shell.includes('Suspense'))
})

test('a page that is still arriving shows the page skeleton, never a spinner or nothing', () => {
  const boundary = read('src/components/ChunkBoundary.jsx')
  assert.match(boundary, /export function RouteFallback\(\) \{\n  return <PageSkeleton \/>\n\}/)
  assert.doesNotMatch(boundary, /spinner/)
  assert.equal((main.match(/<Suspense fallback=\{<RouteFallback \/>\}>/g) || []).length, 2, 'the routes, and the finish-your-profile screen')
  assert.doesNotMatch(main, /fallback=\{null\}/)
  // The routes are inside the boundary and the Suspense, in that order.
  const at = (s) => main.indexOf(s, main.indexOf('// A page that is not in the first download'))
  assert.ok(at('<ChunkBoundary resetKey={location.pathname}>') < at('<Suspense fallback={<RouteFallback />}>'))
  assert.ok(at('<Suspense fallback={<RouteFallback />}>') < at('<Routes>'))
  assert.ok(at('</Routes>') < at('</Suspense>') && at('</Suspense>') < at('</ChunkBoundary>'))
})

// --------------------------------------------------- when a download fails
test('a failed download is told apart from any other error', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: https://hellocuna.com/assets/poster-abc.js',
    'error loading dynamically imported module: https://hellocuna.com/assets/poster-abc.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/poster-abc.css',
    'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".',
    "'text/html' is not a valid JavaScript MIME type.",
  ]) assert.equal(isChunkLoadError(new TypeError(message)), true, message)
  assert.equal(isChunkLoadError({ name: 'ChunkLoadError', message: 'x' }), true)
  for (const other of [new TypeError("Cannot read properties of undefined (reading 'map')"), new Error('No page named Nope in its group file'), new TypeError('Failed to fetch'), null, undefined, '']) assert.equal(isChunkLoadError(other), false, String(other))
})

test('a download is tried twice, then the error goes on', async () => {
  const noWait = { sleep: () => Promise.resolve() }
  let calls = 0
  assert.equal(await withRetry(() => { calls++; return calls === 1 ? Promise.reject(new Error('blink')) : Promise.resolve('ok') }, noWait), 'ok')
  assert.equal(calls, 2)
  calls = 0
  await assert.rejects(withRetry(() => { calls++; return Promise.reject(new TypeError('Failed to fetch dynamically imported module')) }, noWait), /dynamically imported/)
  assert.equal(calls, 2)
  calls = 0
  assert.equal(await withRetry(() => { calls++; return 'first' }, noWait), 'first')
  assert.equal(calls, 1)
  // A loader that throws at once counts as a failure too.
  calls = 0
  assert.equal(await withRetry(() => { calls++; if (calls === 1) throw new Error('sync'); return 'ok' }, noWait), 'ok')
})

test('one page is picked out of its group by name', async () => {
  const Page = () => null
  const mod = await pick(() => Promise.resolve({ Login: Page }), 'Login')()
  assert.equal(mod.default, Page)
  await assert.rejects(pick(() => Promise.resolve({ Login: Page }), 'Nope')(), /No page named Nope/)
})

test('a failed download never leaves a white page, and Cuna never reloads by itself', () => {
  const boundary = read('src/components/ChunkBoundary.jsx')
  // Only a failed download is caught; anything else is passed on as before.
  assert.match(boundary, /if \(!isChunkLoadError\(error\)\) throw error/)
  assert.match(boundary, /componentDidCatch\(error\) \{\n    if \(isChunkLoadError\(error\)\) checkAfterLoadFailure\(\)/)
  // The message has one button, and the button is the only thing that reloads.
  assert.match(boundary, /<Button variant="secondary" onClick=\{reloadForUpdate\}>/)
  assert.doesNotMatch(boundary, /location\.reload|useEffect/)
  assert.match(boundary, /role="alert"/)
  assert.ok(boundary.includes("'New version available.'") && boundary.includes("'This page did not load.'"))
  assert.ok(!/[—–]/.test(boundary), 'no long dashes in copy')
  // lib/pwa.js looks for a new build at once, so the existing card shows.
  const pwa = read('src/lib/pwa.js')
  assert.match(pwa, /export function checkAfterLoadFailure\(\) \{\n  if \(!HAS_WINDOW\) return Promise\.resolve\(\)\n  return checkForNewBuild\(true\)\n\}/)
  assert.match(pwa, /window\.addEventListener\('vite:preloadError', \(\) => \{ checkForNewBuild\(true\) \}\)/)
  assert.match(pwa, /if \(!force && \(document\.visibilityState !== 'visible' \|\| Date\.now\(\) - lastCheck < UPDATE_CHECK_EVERY\)\) return/)
  // The card itself is unchanged.
  assert.match(read('src/components/InstallPrompt.jsx'), /New version available\./)
})

test('outside a browser, asking after a failed download does nothing', async () => {
  const { checkAfterLoadFailure, getState } = await import('../src/lib/pwa.js')
  await checkAfterLoadFailure()
  assert.equal(getState().updateReady, false)
})

// ------------------------------------------------------------------ the chat
test('the Ask Cuna button is in the first download; the conversation arrives when it is opened', () => {
  const launcher = read('src/components/chat/AskCunaLauncher.jsx')
  assert.doesNotMatch(launcher, /import ChatView from/)
  assert.match(launcher, /import \{ ChatView, groups \} from '\.\.\/\.\.\/routes'/)
  assert.match(launcher, /<ChunkBoundary compact className="ck-panel-wait">\n\s+<Suspense fallback=\{<div className="ck-panel-wait"><RowListSkeleton count=\{3\} avatar=\{false\} \/><\/div>\}>\n\s+<ChatView variant="panel" focusOnMount \/>/)
  // The button draws without waiting for anything.
  const fab = launcher.slice(launcher.indexOf('if (!chat.panelOpen)'), launcher.indexOf('<aside'))
  assert.ok(fab.includes('className="ck-fab"') && !fab.includes('Suspense'))
  assert.match(fab, /onPointerEnter=\{warmChat\} onFocus=\{warmChat\}/)
  // Nothing in the first download pulls the chat's cards in with it.
  for (const f of ['src/components/chat/ChatSidebar.jsx', 'src/components/chat/UsageRing.jsx', 'src/components/shell/SideNav.jsx', 'src/context/ChatContext.jsx', 'src/pages/Landing.jsx', 'src/pages/Feed.jsx', 'src/pages/ListingDetail.jsx']) {
    assert.doesNotMatch(read(f), /from '[^']*\/(ChatCards|ChatView)'/, f)
  }
  assert.match(read('src/components/chat/ChatCards.jsx'), /export \{ useSignIn \}/)
})

// ------------------------------------------------------------------- the map
test('Mapbox is fetched only by a map that is near the screen', () => {
  const view = read('src/components/MapView.jsx')
  assert.match(view, /near\.ready\.then\(loadMapbox\)/)
  assert.equal((view.match(/loadMapbox/g) || []).length, 2, 'the import and the one call')
  assert.match(view, /new IntersectionObserver\(/)
  assert.match(view, /if \(typeof IntersectionObserver === 'undefined'\) return \{ ready: Promise\.resolve\(\), stop\(\) \{\} \}/)
  assert.match(view, /cancelled = true\n      near\.stop\(\)/)
  // The library is only ever imported on demand, in one place.
  const lib = read('src/lib/mapbox.js')
  assert.match(lib, /import\('mapbox-gl'\)/)
  const srcDir = fileURLToPath(new URL('../src/', import.meta.url))
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir + e.name + '/') : /\.(jsx?|css)$/.test(e.name) ? [dir + e.name] : [])
  for (const f of walk(srcDir)) assert.doesNotMatch(readFileSync(f, 'utf8'), /^import .*['"]mapbox-gl/m, f)
})

// ------------------------------------------------------- caching and the 404
test('hashed files are cached for a year, and a missing one answers 404, not the app shell', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const assets = vercel.headers.find(h => h.source === '/assets/(.*)')
  assert.deepEqual(assets.headers, [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }])
  // Nothing that is not hashed gets the long life.
  for (const h of vercel.headers.filter(x => x !== assets)) for (const kv of h.headers) assert.doesNotMatch(String(kv.value), /immutable|31536000/, h.source)
  const last = vercel.rewrites[vercel.rewrites.length - 1]
  assert.deepEqual(last, { source: '/((?!assets/).*)', destination: '/app.html' })
  const re = new RegExp('^' + last.source + '$')
  for (const p of ['/', '/feed', '/listing/1', '/inbox/2', '/assetsx', '/my/assets/x']) assert.ok(re.test(p), p + ' still ends at the app shell')
  for (const p of ['/assets/index-abc.js', '/assets/poster-abc.css', '/assets/']) assert.ok(!re.test(p), p + ' must not be answered with the app shell')
  // The worker file itself keeps its short life.
  assert.equal(vercel.headers.find(h => h.source === '/sw.js').headers[0].value, 'no-cache')
})

test('the build keeps React and Supabase in files of their own and folds tiny pieces together', () => {
  const cfg = read('vite.config.js')
  assert.match(cfg, /manualChunks: vendorChunk/)
  assert.match(cfg, /return 'react'/)
  assert.match(cfg, /return 'supabase'/)
  assert.match(cfg, /experimentalMinChunkSize: \d+/)
})

// --------------------------------------------------------------------- fonts
test('fonts do not hold up the page', () => {
  const html = read('index.html')
  const urls = [...html.matchAll(/href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/g)].map(m => m[1])
  assert.equal(urls.length, 3)
  assert.equal(new Set(urls).size, 1, 'one font list, named three times')
  const url = urls[0]
  assert.match(url, /display=swap$/)
  assert.match(url, /family=Cormorant\+Garamond:wght@400;500;600&family=DM\+Sans:wght@400;500;600&/)
  assert.ok(html.includes(`<link rel="preload" as="style" href="${url}" />`))
  assert.ok(html.includes(`<link rel="stylesheet" href="${url}" media="print" onload="this.media='all'" />`))
  assert.ok(html.includes(`<noscript><link rel="stylesheet" href="${url}" /></noscript>`))
  // No font stylesheet that blocks drawing is left.
  assert.doesNotMatch(html, /<link href="https:\/\/fonts\.googleapis\.com[^>]*rel="stylesheet" \/>/)
  assert.ok(html.includes('<link rel="preconnect" href="https://fonts.googleapis.com" />'))
  assert.ok(html.includes('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />'))
  // The weight that was dropped is used nowhere.
  const styles = fileURLToPath(new URL('../src/', import.meta.url))
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir + e.name + '/') : /\.(jsx?|css)$/.test(e.name) ? [dir + e.name] : [])
  for (const f of walk(styles)) assert.doesNotMatch(readFileSync(f, 'utf8'), /font-?[wW]eight:\s*['"]?(300|lighter)/, f)
})

// --------------------------------------------------------------- tip anchors
test('tip anchors on pages that now load later are still there', () => {
  // tests/onboarding.test.mjs checks one anchor per tip. Here: the pages
  // that moved out of the first download still carry theirs.
  // (Three tips are left; the only one on a page that loads later is Profile's.)
  for (const f of ['src/pages/Profile.jsx']) {
    assert.ok(existsSync(fileURLToPath(new URL('../' + f, import.meta.url))), f)
    assert.match(read(f), /data-tip=|\btip=\{|\btip:/, f + ' lost its tip anchor')
  }
})
