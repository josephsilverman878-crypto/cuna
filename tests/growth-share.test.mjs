// Link previews for a listing, the listings sitemap, robots.txt, the
// committed sitemap index, the share picture and the "safe build" check.
// Fake database. No network.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redirectFor } from '../src/lib/nav.js'
import { readFileSync, existsSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  shareRequest, listingPreview, renderListingHtml, renderGoneHtml, listingsSitemap, handleShare, forgetKept,
  siteOf, SHARE_STATUSES, SHARE_IMAGE, BOT_NAMES, BOT_UA, DEFAULT_SITE,
} from '../api/_share.js'
import recordedSales from '../api/recorded-sales.js'
import { buildProblem, sitemapXml, locsOf, writePagesSitemap, STATIC_PATHS, MIN_NEIGHBORHOOD_PAGES, PAGES_SITEMAP } from '../scripts/prerender-sitemap.mjs'
import { SHARE_FILE, SHARE_W, SHARE_H, shareSvg } from '../scripts/share-image.mjs'
import { pngInfo } from '../scripts/pwa-assets.mjs'

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const ID = '0b9f1c5e-3d2a-4c1b-9e8f-1a2b3c4d5e6f'
const OTHER = '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'

const RENTAL = {
  id: ID, status: 'active', address: '31-12 30th Ave #4B', price: 3200, listing_type: 'rent', bedrooms: 2, bathrooms: 1, sqft: 800,
  neighborhood: 'Astoria', city: 'Queens', state: 'NY', photos: ['https://example.supabase.co/storage/v1/object/public/listing-photos/a/b/1.jpg', 'https://example.supabase.co/2.jpg'],
}
const SALE = { ...RENTAL, id: OTHER, listing_type: 'sale', property_type: 'condo', price: 850000 }

function fakeRes() {
  return {
    statusCode: 0, body: null, headers: {}, ended: 0,
    setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = b; this.ended++ },
    status(c) { this.statusCode = c; return this }, json(b) { this.body = b; this.ended++; return this },
  }
}

// listings only. `rows` is every row in the table, whatever its status; the
// fake applies the status filter the caller asked for, as the database does.
function fakeDb(rows, { error = null } = {}) {
  const db = { reads: [] }
  db.from = (table) => {
    assert.equal(table, 'listings')
    return {
      select: (columns) => ({
        eq: (col, value) => ({
          in: (inCol, allowed) => ({
            maybeSingle: async () => {
              db.reads.push({ columns, col, value, inCol, allowed })
              if (error) return { data: null, error }
              return { data: rows.find(r => r[col] === value && allowed.includes(r[inCol])) || null, error: null }
            },
          }),
        }),
        in: (inCol, allowed) => ({
          order: () => ({
            range: async (from, to) => {
              db.reads.push({ columns, inCol, allowed, from, to })
              if (error) return { data: null, error }
              return { data: rows.filter(r => allowed.includes(r[inCol])).slice(from, to + 1).map(r => ({ id: r.id, updated_at: r.updated_at })), error: null }
            },
          }),
        }),
      }),
    }
  }
  return db
}

function quiet() {
  const real = console.error
  const logged = []
  console.error = (...a) => logged.push(a.join(' '))
  return { logged, restore() { console.error = real } }
}

const share = async (req, deps) => { const res = fakeRes(); await handleShare(req, res, shareRequest(req), { env: {}, ...deps }); return res }

// ---------------------------------------------------------------- which requests
test('shareRequest: only the two addresses, read from the address asked for or from the rewrite', () => {
  assert.equal(shareRequest({ url: '/api/recorded-sales?bbl=3010110023', query: { bbl: '3010110023' } }), null)
  assert.equal(shareRequest({ url: '/api/recorded-sales', query: {} }), null)
  assert.equal(shareRequest({ query: { z: '1' } }), null)
  assert.deepEqual(shareRequest({ url: '/sitemap-listings.xml', query: {} }), { kind: 'sitemap' })
  assert.deepEqual(shareRequest({ url: '/api/recorded-sales?share=sitemap', query: { share: 'sitemap' } }), { kind: 'sitemap' })
  assert.deepEqual(shareRequest({ url: `/listing/${ID}`, query: {} }), { kind: 'listing', id: ID })
  assert.deepEqual(shareRequest({ url: `/listing/${ID}?utm=x`, query: { utm: 'x' } }), { kind: 'listing', id: ID })
  assert.deepEqual(shareRequest({ url: `/api/recorded-sales?share=listing&id=${ID}`, query: { share: 'listing', id: ID } }), { kind: 'listing', id: ID })
  assert.deepEqual(shareRequest({ url: `/listing/${ID.toUpperCase()}`, query: {} }), { kind: 'listing', id: ID })
  for (const bad of ['abc', '1', ID + 'x', "' or 1=1", '%3Cscript%3E']) {
    assert.deepEqual(shareRequest({ url: `/listing/${bad}`, query: {} }), { kind: 'bad' }, bad)
    assert.deepEqual(shareRequest({ query: { share: 'listing', id: bad } }), { kind: 'bad' }, bad)
  }
  assert.deepEqual(shareRequest({ query: { share: 'listing', id: [ID, ID] } }), { kind: 'bad' })
  assert.deepEqual(shareRequest({ query: { share: 'everything' } }), { kind: 'bad' })
  // The sitemap has one spelling: anything extra is refused before a row is read.
  assert.deepEqual(shareRequest({ url: '/api/recorded-sales?share=sitemap&x=1', query: { share: 'sitemap', x: '1' } }), { kind: 'bad' })
  assert.deepEqual(shareRequest({ url: '/sitemap-listings.xml?x=1', query: { x: '1' } }), { kind: 'bad' })
  // Twice is not ours at all: the route's own exact-query rule refuses it.
  assert.equal(shareRequest({ query: { share: ['sitemap', 'sitemap'] } }), null)
  assert.deepEqual(shareRequest({ url: '/sitemap-listings.xml', query: { share: ['sitemap', 'sitemap'] } }), { kind: 'bad' })
})

// ---------------------------------------------------------------- the words
test('a rental says /mo, a sale never does', () => {
  const rent = listingPreview(RENTAL)
  assert.equal(rent.title, '31-12 30th Ave #4B · $3,200/mo | Cuna')
  assert.equal(rent.description, 'For rent in Astoria, Queens · 2 bed · 1 bath · 800 sqft. See the photos and every fee on Cuna.')
  assert.equal(rent.url, `${DEFAULT_SITE}/listing/${ID}`)
  assert.equal(rent.image, RENTAL.photos[0])
  const sale = listingPreview(SALE)
  assert.equal(sale.title, '31-12 30th Ave #4B · $850,000 | Cuna')
  assert.match(sale.description, /^For sale in Astoria, Queens · Condo · 2 bed/)
  assert.ok(!/\/mo/.test(JSON.stringify(sale)), 'a sale says /mo')
  assert.ok(!/\/mo/.test(renderListingHtml(sale)), 'a sale page says /mo')
})

test('only Active and In contract get a preview', () => {
  assert.deepEqual(SHARE_STATUSES, ['active', 'in_contract'])
  assert.ok(listingPreview({ ...RENTAL, status: 'in_contract' }).description.includes(' In contract.'))
  for (const status of ['off_market', 'rented', 'sold', 'draft', 'delisted', 'de_listed', 'pending', '', null, undefined]) {
    assert.equal(listingPreview({ ...RENTAL, status }), null, String(status))
  }
  assert.equal(listingPreview(null), null)
})

test('nothing about a person, and no free text, reaches the page', () => {
  const row = {
    ...RENTAL,
    description: 'Call Dana at 212-555-0100, no students please', poster_id: 'p-1', poster_name: 'Dana Agent', brokerage: 'Agent Co',
    contact_email: 'dana@agentco.example', contact_phone: '212-555-0100', license_number: '10401234567', title: 'Dana exclusive',
  }
  const html = renderListingHtml(listingPreview(row))
  for (const s of ['Dana', '212-555', 'agentco', 'students', 'Agent Co', '10401234567', 'p-1', 'exclusive']) assert.ok(!html.includes(s), s)
  // The schema.org block's own keys ("@context", "@type") are the only @ on the page.
  assert.ok(!/@/.test(html.replace(/"@(context|type)":/g, '')), 'an address with @ in the page')
  // The database is asked for the facts only.
  const cols = read('api/_share.js').match(/const COLUMNS = '([^']+)'/)[1].split(', ')
  assert.deepEqual(cols, ['id', 'status', 'address', 'price', 'listing_type', 'property_type', 'bedrooms', 'bathrooms', 'sqft', 'neighborhood', 'city', 'state', 'photos'])
})

test('every value from the listing is escaped', () => {
  const html = renderListingHtml(listingPreview({ ...RENTAL, address: '"><script>alert(1)</script>', neighborhood: '<b>X</b>', photos: ['https://x.example/a.jpg?"><script>'] }))
  assert.ok(!html.includes('<script>'))
  assert.ok(!html.includes('<b>X</b>'))
  assert.ok(html.includes('&lt;script&gt;'))
})

test('the picture: the first https photo, otherwise the brand card; a missing price or address is left out, not invented', () => {
  const none = listingPreview({ ...RENTAL, photos: [] })
  assert.equal(none.image, DEFAULT_SITE + SHARE_IMAGE.path)
  assert.equal(none.ownPhoto, false)
  assert.ok(renderListingHtml(none).includes('og:image:width'))
  assert.equal(listingPreview({ ...RENTAL, photos: null }).image, DEFAULT_SITE + SHARE_IMAGE.path)
  assert.equal(listingPreview({ ...RENTAL, photos: ['javascript:alert(1)', 'data:image/png;base64,AAAA', '/local.jpg'] }).ownPhoto, false)
  assert.equal(listingPreview({ ...RENTAL, photos: ['http://photos.example/1.jpg'] }).image, 'https://photos.example/1.jpg')
  assert.equal(listingPreview({ ...RENTAL, photos: ['http://localhost:5173/1.jpg'] }).ownPhoto, false)
  const bare = listingPreview({ id: ID, status: 'active', listing_type: 'rent', price: null })
  assert.equal(bare.title, 'A Cuna | Cuna')
  assert.ok(!/[—–]|\$|undefined|null|NaN/.test(bare.title + bare.description), bare.description)
  assert.ok(!/[—–]/.test(renderListingHtml(listingPreview(RENTAL)) + renderGoneHtml()), 'an em or en dash')
})

test('the page a fetcher gets carries the tags the apps read', () => {
  const html = renderListingHtml(listingPreview(RENTAL))
  for (const tag of [
    '<title>31-12 30th Ave #4B · $3,200/mo | Cuna</title>', '<meta name="description" content="For rent in Astoria',
    `<link rel="canonical" href="${DEFAULT_SITE}/listing/${ID}" />`, '<meta property="og:title" content="31-12 30th Ave #4B · $3,200/mo | Cuna" />',
    '<meta property="og:description" content="For rent in Astoria', `<meta property="og:image" content="${RENTAL.photos[0]}" />`,
    `<meta property="og:url" content="${DEFAULT_SITE}/listing/${ID}" />`, '<meta name="twitter:card" content="summary_large_image" />',
    '<meta property="og:site_name" content="Cuna" />',
  ]) assert.ok(html.includes(tag), tag)
  assert.ok(!/noindex/.test(html))
  assert.match(renderGoneHtml(), /<meta name="robots" content="noindex" \/>/)
  assert.ok(!/broker|agent\b/i.test(html + renderGoneHtml()))
})

// ---------------------------------------------------------------- the answers
test('a live listing answers 200 with its tags; one that is gone, hidden or made up answers a real 404 that says nothing', async () => {
  forgetKept()
  const db = fakeDb([RENTAL, { ...SALE, status: 'off_market', address: '9 Secret Pl' }])
  const ok = await share({ method: 'GET', url: `/listing/${ID}`, query: {} }, { supabase: db })
  assert.equal(ok.statusCode, 200)
  assert.equal(ok.headers['Content-Type'], 'text/html; charset=utf-8')
  assert.ok(ok.body.includes('og:image'))
  assert.deepEqual(db.reads[0].allowed, ['active', 'in_contract'])
  assert.equal(db.reads[0].inCol, 'status')
  // Not handed to the CDN: a person's browser gets the app at this address.
  assert.ok(!/s-maxage/.test(ok.headers['Cache-Control']))
  assert.equal(ok.headers.Vary, 'User-Agent')

  const hidden = await share({ method: 'GET', url: `/listing/${OTHER}`, query: {} }, { supabase: db })
  const madeUp = await share({ method: 'GET', url: '/listing/11111111-2222-4333-8444-555555555555', query: {} }, { supabase: db })
  const junk = await share({ method: 'GET', url: '/listing/not-an-id', query: {} }, { supabase: db })
  for (const r of [hidden, madeUp, junk]) {
    assert.equal(r.statusCode, 404)
    assert.equal(r.body, renderGoneHtml())
    assert.ok(!r.body.includes('Secret'))
  }
  // A junk id never reaches the database.
  assert.equal(db.reads.length, 3)
})

test('an answer is kept for five minutes, so a burst of fetchers is one database read', async () => {
  forgetKept()
  const db = fakeDb([RENTAL])
  const req = { method: 'GET', url: `/listing/${ID}`, query: {} }
  const t = 1_000_000
  await share(req, { supabase: db, now: t })
  await share(req, { supabase: db, now: t + 60_000 })
  await share(req, { supabase: db, now: t + 299_000 })
  assert.equal(db.reads.length, 1)
  // After that it is asked again: a listing taken down stops previewing.
  const gone = await share(req, { supabase: fakeDb([{ ...RENTAL, status: 'off_market' }]), now: t + 301_000 })
  assert.equal(gone.statusCode, 404)
})

test('a database that cannot answer is a 503, never a 404 and never kept', async () => {
  forgetKept()
  const log = quiet()
  try {
    const req = { method: 'GET', url: `/listing/${ID}`, query: {} }
    const down = await share(req, { supabase: fakeDb([RENTAL], { error: { code: 'PGRST000', message: 'secret detail' } }) })
    assert.equal(down.statusCode, 503)
    assert.equal(down.headers['Cache-Control'], 'no-store')
    assert.ok(!log.logged.join(' ').includes('secret detail'))
    const back = await share(req, { supabase: fakeDb([RENTAL]) })
    assert.equal(back.statusCode, 200)
    const map = await share({ method: 'GET', url: '/sitemap-listings.xml', query: {} }, { supabase: fakeDb([RENTAL], { error: { code: 'X' } }) })
    assert.equal(map.statusCode, 503)
    assert.equal(map.headers['Cache-Control'], 'no-store')
    forgetKept()
    const unset = await share(req, { supabase: null })
    assert.equal(unset.statusCode, 503)
  } finally { log.restore() }
})

test('HEAD gets the status and headers and no body', async () => {
  forgetKept()
  const r = await share({ method: 'HEAD', url: `/listing/${ID}`, query: {} }, { supabase: fakeDb([RENTAL]) })
  assert.equal(r.statusCode, 200)
  assert.equal(r.body, '')
})

test('the listings sitemap: Active and In contract only, every row, the CDN keeps it for an hour', async () => {
  const rows = [
    { ...RENTAL, updated_at: '2026-12-01T10:00:00Z' },
    { ...SALE, status: 'in_contract', updated_at: null },
    { id: '22222222-2222-4222-8222-222222222222', status: 'off_market' },
    { id: '33333333-3333-4333-8333-333333333333', status: 'rented' },
  ]
  const r = await share({ method: 'GET', url: '/sitemap-listings.xml', query: {} }, { supabase: fakeDb(rows) })
  assert.equal(r.statusCode, 200)
  assert.equal(r.headers['Content-Type'], 'application/xml; charset=utf-8')
  assert.match(r.headers['Cache-Control'], /s-maxage=3600/)
  assert.deepEqual(locsOf(r.body), [`${DEFAULT_SITE}/listing/${ID}`, `${DEFAULT_SITE}/listing/${OTHER}`])
  assert.ok(r.body.includes('<lastmod>2026-12-01</lastmod>'))
  // More than one page of rows (the database hands back 1,000 at a time).
  const many = Array.from({ length: 2300 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, status: 'active' }))
  const db = fakeDb(many)
  const big = await share({ method: 'GET', url: '/sitemap-listings.xml', query: {} }, { supabase: db })
  assert.equal(locsOf(big.body).length, 2300)
  assert.equal(db.reads.length, 3)
  // Nothing but an id gets into a line.
  assert.equal(locsOf(listingsSitemap([{ id: '"><x>' }, { id: ID }, { id: ID }])).length, 1)
  assert.equal(locsOf(listingsSitemap([])).length, 0)
})

test('PUBLIC_BASE_URL is used only when it is a plain https origin', () => {
  assert.equal(siteOf({}), DEFAULT_SITE)
  assert.equal(siteOf({ PUBLIC_BASE_URL: 'https://preview.example.com/' }), 'https://preview.example.com')
  for (const bad of ['http://x.example', 'https://x.example/"><script>', 'javascript:1', 'x']) assert.equal(siteOf({ PUBLIC_BASE_URL: bad }), DEFAULT_SITE, bad)
})

// ---------------------------------------------------------------- the route it lives in
test('recorded-sales hands the two addresses to the share code and keeps its own rules for everything else', async () => {
  forgetKept()
  const db = fakeDb([RENTAL])
  const res = fakeRes()
  await recordedSales({ method: 'GET', url: `/listing/${ID}`, query: { share: 'listing', id: ID } }, res, { share: { supabase: db, env: {} } })
  assert.equal(res.statusCode, 200)
  assert.ok(res.body.includes('og:title'))
  // A write is still refused before anything else.
  const post = fakeRes()
  await recordedSales({ method: 'POST', url: `/listing/${ID}`, query: {} }, post, { share: { supabase: db, env: {} } })
  assert.equal(post.statusCode, 405)
  // The lot lookup is untouched: an unknown parameter is still a 400.
  const odd = fakeRes()
  await recordedSales({ method: 'GET', url: '/api/recorded-sales?z=1', query: { z: '1' } }, odd, { supabase: null, env: {} })
  assert.equal(odd.statusCode, 400)
  const src = read('api/recorded-sales.js')
  assert.ok(src.indexOf('readOnly(req, res)') < src.indexOf('shareRequest(req)'))
  assert.ok(src.indexOf('shareRequest(req)') < src.indexOf('exactQuery(req'))
})

test('no new route file: still 12, and the share helper is not one', () => {
  const routes = readdirSync(new URL('../api', import.meta.url)).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  assert.equal(routes.length, 12, routes.join(', '))
  assert.ok(existsSync(new URL('../api/_share.js', import.meta.url)))
  const src = read('api/_share.js')
  assert.ok(!/SERVICE_ROLE_KEY[^\n]*VITE_|VITE_[A-Z_]*(SECRET|SERVICE)/.test(src))
  // Reads only. Nothing in it writes a row.
  assert.ok(!/\.(insert|update|upsert)\(/.test(src))
  // The only functions it calls are the two public read-only ones for agent pages.
  assert.deepEqual([...new Set([...src.matchAll(/\.rpc\('([a-z_]+)'/g)].map(m => m[1]))].sort(), ['agent_public', 'poster_badge'])
  assert.equal([...src.matchAll(/\.rpc\(/g)].length, 2)
  for (const m of src.matchAll(/\.from\('([a-z_]+)'\)\.(\w+)/g)) assert.deepEqual([m[1], m[2]], ['listings', 'select'])
  // A longer address under /listing/ is not this code's to answer.
  assert.equal(shareRequest({ url: '/listing/../admin', query: {} }), null)
})

// ---------------------------------------------------------------- vercel.json
test('vercel.json: fetchers and search engines get the listing answer, people get the app, in that order', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const sources = vercel.rewrites.map(r => r.source)
  const listing = vercel.rewrites.find(r => r.source === '/listing/:id')
  const map = vercel.rewrites.find(r => r.source === '/sitemap-listings.xml')
  assert.equal(listing.destination, '/api/recorded-sales?share=listing&id=:id')
  assert.equal(map.destination, '/api/recorded-sales?share=sitemap')
  assert.deepEqual(listing.has, [{ type: 'header', key: 'user-agent', value: BOT_UA }])
  assert.equal(map.has, undefined)
  // The catch-all stays last, or it would win.
  // (Everything except /assets/: a missing hashed file answers 404, tests/pwa-chunks.test.mjs.)
  assert.equal(sources[sources.length - 1], '/((?!assets/).*)')
  assert.equal(vercel.rewrites[vercel.rewrites.length - 1].destination, '/app.html')
  const bots = new RegExp('^' + BOT_UA + '$')
  for (const ua of [
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
    'WhatsApp/2.23.20.0 A', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'Twitterbot/1.0',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)', 'TelegramBot (like TwitterBot)',
  ]) assert.ok(bots.test(ua), ua)
  for (const ua of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CunaApp/1.0',
    'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    // A person inside the Pinterest app is a person: they get the app.
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [Pinterest/iOS]',
  ]) assert.ok(!bots.test(ua), ua)
  assert.ok(bots.test('Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)'))
  assert.equal(new Set(BOT_NAMES).size, BOT_NAMES.length)
})

test('signed-in pages answer noindex; public pages and the listing page do not', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const rule = vercel.headers.find(h => h.headers.some(x => x.key === 'X-Robots-Tag'))
  assert.deepEqual(rule.headers, [{ key: 'X-Robots-Tag', value: 'noindex' }])
  const re = new RegExp('^' + rule.source + '$')
  for (const p of ['/admin', '/dashboard', '/profile', '/inbox', '/inbox/abc', '/history', '/alerts', '/application', '/leads', '/messages', '/team', '/demand', '/bulk', '/post-listing', '/edit-listing/abc', '/get-verified', '/auth/callback', '/auth/confirm', '/reset-password', '/offline.html']) assert.ok(re.test(p), p)
  // The sign-in doors are public but have nothing for a search result.
  for (const p of ['/login', '/register', '/register/pro', '/forgot-password']) assert.ok(re.test(p), p)
  // /app.html is what every public page without a file of its own is rewritten
  // to (/feed, /market, a listing). If a header rule followed the rewrite, a
  // noindex on it would take all of them out of search, so it carries none.
  assert.ok(!re.test('/app.html'))
  for (const p of ['/', '/feed', `/listing/${ID}`, '/neighborhoods', '/neighborhoods/astoria', '/market', '/help', '/for-brokers', '/what-cuna-does', '/terms', '/privacy', '/ask', '/agent/abc', '/building/3010110023', '/brokerage/abc', '/loginx', '/registered', '/sitemap.xml', '/sitemap-listings.xml', '/robots.txt', '/share-card.png', '/administrator', '/teams', '/api/recorded-sales']) assert.ok(!re.test(p), p)
  // Every signed-in page the app has is covered.
  const main = read('src/main.jsx')
  for (const p of ['/history', '/profile', '/alerts', '/admin', '/dashboard', '/edit-listing/:id', '/post-listing', '/team', '/demand', '/bulk', '/get-verified', '/inbox']) {
    assert.ok(main.includes(`path="${p}"`), `${p} is no longer a route; take it out of the noindex rule`)
    assert.ok(re.test(p.replace(':id', 'x')), p)
  }
  // Old signed-in addresses that only redirect now (REDIRECTS in nav.js) stay out of search too.
  for (const p of ['/application', '/leads', '/messages']) {
    assert.ok(main.includes('{REDIRECTS.map('))
    assert.ok(redirectFor(p), `${p} no longer redirects; take it out of the noindex rule`)
    assert.ok(re.test(p), p)
  }
})

// ---------------------------------------------------------------- committed files
test('robots.txt is committed: public pages open, /api/ closed, the sitemap named', () => {
  const robots = read('public/robots.txt')
  const lines = robots.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
  assert.deepEqual(lines, ['User-agent: *', 'Allow: /', 'Allow: /api/market', 'Allow: /api/recorded-sales', 'Disallow: /api/', 'Sitemap: https://hellocuna.com/sitemap.xml'])
  // The two functions a public page loads its numbers from stay open, so a
  // search engine that draws /market or a home's page does not see it empty.
  assert.ok(read('src/lib/market.js').includes('fetch(`/api/market'))
  assert.ok(read('src/components/RecordedSales.jsx').includes('fetch(`/api/recorded-sales'))
  assert.ok(!/[—–]/.test(robots))
  // The build no longer writes one of its own.
  assert.ok(!/robots\.txt'\)/.test(read('scripts/prerender-neighborhoods.mjs').replace(/\/\/.*$/gm, '')))
})

test('sitemap.xml is a committed index of the two real sitemaps, and no build script overwrites it', () => {
  const xml = read('public/sitemap.xml')
  assert.match(xml, /<sitemapindex /)
  assert.deepEqual(locsOf(xml), ['https://hellocuna.com/sitemap-pages.xml', 'https://hellocuna.com/sitemap-listings.xml'])
  assert.equal(PAGES_SITEMAP, 'sitemap-pages.xml')
  for (const script of ['prerender-neighborhoods.mjs', 'prerender-static.mjs', 'prerender-sitemap.mjs']) {
    assert.ok(!/'sitemap\.xml'/.test(read('scripts/' + script)), `${script} writes sitemap.xml`)
  }
})

test('the pages sitemap: public pages only, nothing twice, safe to write twice', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cuna-sitemap-'))
  try {
    const site = 'https://hellocuna.com'
    assert.equal(writePagesSitemap(dir, site), STATIC_PATHS.length)
    writePagesSitemap(dir, site, [`${site}/neighborhoods/astoria`, `${site}/neighborhoods/harlem`])
    const n = writePagesSitemap(dir, site, [`${site}/neighborhoods/astoria`])
    const locs = locsOf(readFileSync(join(dir, PAGES_SITEMAP), 'utf8'))
    assert.equal(n, STATIC_PATHS.length + 2)
    assert.equal(locs.length, new Set(locs).size)
    assert.ok(locs.includes(`${site}/for-brokers`) && locs.includes(`${site}/neighborhoods/harlem`) && locs.includes(`${site}/`))
  } finally { rmSync(dir, { recursive: true, force: true }) }
  const main = read('src/main.jsx')
  for (const p of STATIC_PATHS) assert.ok(main.includes(`path="${p}"`), `${p} is not a route`)
  for (const p of STATIC_PATHS) assert.ok(!/^\/(api|admin|dashboard|profile|inbox|history|alerts|application|leads|team|demand|bulk|post-listing|edit-listing|get-verified|auth|listing)(\/|$)/.test(p), p)
  assert.equal(locsOf(sitemapXml(['a', 'a', 'b'])).length, 2)
  // /new-to-ny is not a page of its own (the chat, or a redirect).
  assert.ok(!STATIC_PATHS.includes('/new-to-ny'))
})

test('the "page not found" page says noindex, and takes the tag away when the person moves on', () => {
  const notFound = read('src/pages/NotFound.jsx')
  assert.ok(notFound.includes("tag.setAttribute('name', 'robots')") && notFound.includes("tag.setAttribute('content', 'noindex')"))
  assert.ok(notFound.includes('return () => tag.remove()'))
  // A neighborhood page never does this: an empty read would mark real pages.
  assert.ok(!read('src/pages/Neighborhood.jsx').includes('noindex'))
})

test('a Production build without its neighborhood pages stops; a preview or a laptop still builds', () => {
  assert.equal(buildProblem({ production: false, reason: 'no database' }), '')
  assert.equal(buildProblem({ production: false, written: 0, total: 209 }), '')
  assert.equal(buildProblem({ production: true, skipped: true }), '')
  assert.match(buildProblem({ production: true, reason: 'the neighborhoods could not be read from the database' }), /no neighborhood pages were written/)
  assert.match(buildProblem({ production: true, written: 0, total: 209 }), /only 0 neighborhood pages/)
  assert.match(buildProblem({ production: true, written: 120, total: 120 }), /at least 150/)
  assert.match(buildProblem({ production: true, written: 170, total: 209 }), /at least 189/)
  assert.equal(buildProblem({ production: true, written: 209, total: 209 }), '')
  assert.equal(buildProblem({ production: true, written: 200, total: 209 }), '')
  assert.ok(MIN_NEIGHBORHOOD_PAGES >= 100)
  const src = read('scripts/prerender-neighborhoods.mjs')
  assert.ok(src.includes("process.env.VERCEL_ENV === 'production'"))
  assert.ok(src.includes('process.exit(1)'))
  // Importing the script must not run it.
  assert.ok(src.includes('if (process.argv[1] === fileURLToPath(import.meta.url))'))
})

// ---------------------------------------------------------------- the picture
test('the share picture is a committed 1200 x 630 brand card, named the same way everywhere', () => {
  const file = new URL('../public/' + SHARE_FILE, import.meta.url)
  assert.ok(existsSync(file))
  const info = pngInfo(readFileSync(file))
  assert.equal(info.width, SHARE_W)
  assert.equal(info.height, SHARE_H)
  assert.deepEqual([SHARE_IMAGE.path, SHARE_IMAGE.width, SHARE_IMAGE.height], ['/' + SHARE_FILE, 1200, 630])
  const index = read('index.html')
  for (const tag of [
    `<meta property="og:image" content="${DEFAULT_SITE}${SHARE_IMAGE.path}" />`, '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />', `<meta property="og:image:alt" content="${SHARE_IMAGE.alt}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  ]) assert.ok(index.includes(tag), tag)
  // Titles and descriptions are per page; a second set here would double them.
  assert.ok(!/og:title|og:description|name="description"/.test(index))
  // A drawing of words only: no photo, no outside file.
  const svg = shareSvg()
  assert.ok(!/<image|href=|url\(/.test(svg))
  assert.ok(!/\bAI\b|broker|agent/i.test(svg + SHARE_IMAGE.alt))
})

test('the service worker still saves no page: its rules are untouched by this work', () => {
  const sw = read('public/sw.js')
  assert.ok(!/share-card|sitemap|robots/.test(sw))
  assert.ok(sw.includes("const VERSION = 'v1'"))
})
