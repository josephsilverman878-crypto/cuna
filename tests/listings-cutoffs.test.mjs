// The 1,000-row cutoff. Supabase's API hands back at most 1,000 rows per
// request and says nothing when it stops there, so a list or a sum read with
// one plain request is quietly wrong from the 1,001st row on. These tests
// run every read that was fixed against a fake client that cuts the same
// way (tests/cutoff-fakes.mjs). No network, no database.
// Run: npm run test:listings
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PAGE_ROWS, MAX_ROWS, ID_CHUNK, readAll, readInChunks, newestFirstToOldest, cutNote, whole } from '../src/lib/readAll.js'
import {
  ADMIN_PAGE, DASHBOARD_MAX_LISTINGS, LEADS_MAX, MEDIAN_MAX_ROWS, QUIZ_MAX_ROWS,
  activeListingPrices, adminPosters, adminRpcPage, moreAdminRows, listingStatsFor, listingsByIds, listingsOfPosters, newestOf, posterLeads, posterListings, quizListings,
} from '../src/lib/bigReads.js'
import { mapPinNote } from '../src/lib/searchFilters.js'
import { SERVER_MAX_ROWS, cappedDb, idOf, many, minute } from './cutoff-fakes.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (p) => readFileSync(join(root, p), 'utf8')
const listing = (i, more = {}) => ({ id: idOf(i, 'l'), poster_id: 'p1', status: 'active', listing_type: 'rent', price: 2000 + i, bedrooms: 1, neighborhood: 'Astoria', city: 'Queens', created_at: minute(i), ...more })

// ---------------------------------------------------------------- the fake cuts like the real thing
test('the stand-in client cuts a plain read at 1,000 rows without an error', async () => {
  const db = cappedDb({ tables: { listings: many(2500, listing) } })
  const plain = await db.from('listings').select('*').eq('status', 'active')
  assert.equal(plain.error, null)
  assert.equal(plain.data.length, SERVER_MAX_ROWS)
  // A bigger .limit() changes nothing: this is what .limit(5000) really did.
  const asked = await db.from('listings').select('*').eq('status', 'active').limit(5000)
  assert.equal(asked.data.length, SERVER_MAX_ROWS)
  // The count is the only honest number in a cut answer.
  const counted = await db.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'active')
  assert.equal(counted.count, 2500)
})

// ---------------------------------------------------------------- readAll
test('readAll reads every row, a page at a time, in order', async () => {
  const db = cappedDb({ tables: { listings: many(2500, listing) } })
  const out = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to))
  assert.equal(out.error, null)
  assert.equal(out.data.length, 2500)
  assert.equal(out.truncated, false)
  assert.equal(out.count, 2500)
  assert.equal(new Set(out.data.map(r => r.id)).size, 2500, 'no row twice')
  assert.deepEqual([out.data[0].id, out.data[2499].id], [idOf(1, 'l'), idOf(2500, 'l')])
  assert.deepEqual(db.calls.map(c => [c.from, c.to]), [[0, 999], [1000, 1999], [2000, 2999]])
  assert.equal(PAGE_ROWS, 1000)
})

test('readAll: a list that fits takes one request, with or without exactly 1,000 rows', async () => {
  for (const n of [0, 1, 999, 1000]) {
    const db = cappedDb({ tables: { listings: many(n, listing) } })
    const out = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to))
    assert.equal(out.data.length, n)
    assert.equal(db.calls.length, 1, `${n} rows: one request`)
  }
})

test('readAll: with a count it is whole even when the server gives fewer rows per request than asked', async () => {
  const db = cappedDb({ tables: { listings: many(1700, listing) }, maxRows: 400 })
  const out = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to))
  assert.equal(out.data.length, 1700)
  assert.equal(new Set(out.data.map(r => r.id)).size, 1700)
  assert.equal(db.calls.length, 5)
})

test('readAll: without a count it ends at the first short page', async () => {
  const db = cappedDb({ tables: { listings: many(2300, listing) } })
  const out = await readAll((from, to) => db.from('listings').select('*').order('id').range(from, to))
  assert.equal(out.data.length, 2300)
  assert.equal(out.count, null)
  assert.equal(db.calls.length, 3)
})

test('readAll: a failed page answers an error and no rows, never half a list', async () => {
  const db = cappedDb({ tables: { listings: many(2500, listing) } })
  db.failOn(2)
  const out = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to))
  assert.equal(out.data, null)
  assert.equal(out.error.message, 'boom')
  const thrown = await readAll(() => { throw new Error('offline') })
  assert.equal(thrown.data, null)
  assert.equal(thrown.error.message, 'offline')
  const nothing = await readAll(async () => undefined)
  assert.equal(nothing.data, null)
  assert.ok(nothing.error)
})

test('readAll: the ceiling is reported, and an early stop is not a truncation', async () => {
  const db = cappedDb({ tables: { listings: many(3500, listing) } })
  const cut = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to), { maxRows: 2000 })
  assert.equal(cut.data.length, 2000)
  assert.equal(cut.truncated, true)
  assert.equal(cut.count, 3500)
  const odd = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to), { maxRows: 1500 })
  assert.equal(odd.data.length, 1500, 'never past the ceiling')
  assert.equal(odd.truncated, true)
  const early = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to), { until: rows => rows.length >= 1000 })
  assert.equal(early.data.length, 1000)
  assert.equal(early.truncated, false)
  const whole = await readAll((from, to) => db.from('listings').select('*', { count: 'exact' }).order('id').range(from, to))
  assert.equal(whole.truncated, false)
  assert.ok(MAX_ROWS >= 20000)
})

// ---------------------------------------------------------------- readInChunks
test('readInChunks asks a long id list in parts and joins the rows', async () => {
  const rows = many(450, listing)
  const db = cappedDb({ tables: { listings: rows }, maxIds: 150 })
  const ids = rows.map(r => r.id)
  // One request with every id is refused (the address is too long).
  const plain = await db.from('listings').select('*').in('id', ids)
  assert.ok(plain.error)
  const out = await listingsByIds(db, [...ids, ids[0], null, ''])
  assert.equal(out.error, null)
  assert.equal(out.data.length, 450)
  assert.deepEqual(db.calls.slice(1).map(c => c.ids), [100, 100, 100, 100, 50])
  assert.equal(ID_CHUNK, 100)
  assert.deepEqual(await readInChunks([], () => { throw new Error('not called') }), { data: [], error: null })
  db.failOn(2)
  const failed = await listingsByIds(db, ids)
  assert.equal(failed.data, null)
  assert.ok(failed.error)
})

// ---------------------------------------------------------------- an agent's dashboard
test('dashboard: every listing of a poster with more than 1,000, newest first', async () => {
  const db = cappedDb({ tables: { listings: [...many(1200, listing), ...many(30, i => listing(5000 + i, { poster_id: 'someone-else' }))] } })
  const out = await posterListings(db, 'p1')
  assert.equal(out.data.length, 1200)
  assert.equal(out.truncated, false)
  assert.equal(out.data[0].id, idOf(1200, 'l'))
  assert.ok(out.data.every(l => l.poster_id === 'p1'))
  assert.ok(db.calls.every(c => c.ordered && c.counted && c.from !== null), 'each page is ordered, counted and ranged')
  const team = await listingsOfPosters(db, ['p1', 'someone-else'])
  assert.equal(team.data.length, 1230)
  assert.deepEqual(await listingsOfPosters(db, []), { data: [], error: null, truncated: false, count: 0 })
  assert.ok(DASHBOARD_MAX_LISTINGS >= 5000)
})

test('dashboard: the per-listing numbers cover every listing, not the first 1,000', async () => {
  const ids = many(1300, i => idOf(i, 'l'))
  const db = cappedDb({ rpcs: { listing_stats: ({ p_listing_ids }) => (p_listing_ids || ids).map(id => ({ listing_id: id, views_7d: 1, saves: 2 })) } })
  const plain = await db.rpc('listing_stats', { p_listing_ids: ids })
  assert.equal(plain.data.length, 1000, 'one request loses 300 listings')
  const out = await listingStatsFor(db, ids)
  assert.equal(out.error, null)
  assert.equal(out.data.length, 1300)
  assert.equal(out.data.reduce((sum, r) => sum + r.views_7d, 0), 1300)
  const all = await listingStatsFor(db, null)
  assert.equal(all.data.length, 1300)
})

test('dashboard: every lead is counted, and past the ceiling the answer says so', async () => {
  const leads = many(2300, i => ({ inquiry_id: idOf(i, 'q'), listing_id: idOf(i % 7, 'l'), status: i % 2 ? 'new' : 'replied', created_at: minute(i) }))
  const db = cappedDb({ rpcs: { poster_inquiry_contacts: () => leads } })
  const out = await posterLeads(db)
  assert.equal(out.data.length, 2300)
  assert.equal(out.truncated, false)
  assert.equal(out.data.filter(l => l.status === 'new').length, 1150)
  assert.equal(out.data[0].inquiry_id, idOf(2300, 'q'), 'newest first')
  const big = cappedDb({ rpcs: { poster_inquiry_contacts: () => many(LEADS_MAX + 40, i => ({ inquiry_id: idOf(i, 'q'), created_at: minute(i) })) } })
  const cut = await posterLeads(big)
  assert.equal(cut.data.length, LEADS_MAX)
  assert.equal(cut.truncated, true)
  assert.equal(cutNote({ shown: cut.data.length, total: cut.count, noun: 'leads' }), 'Showing the newest 5,000 of 5,040 leads.')
})

// ---------------------------------------------------------------- market medians
test('market: the prices of every active listing, and the database\'s own total', async () => {
  const db = cappedDb({ tables: { listings: [...many(3400, listing), ...many(50, i => listing(9000 + i, { status: 'rented' }))] } })
  const out = await activeListingPrices(db)
  assert.equal(out.error, null)
  assert.equal(out.data.length, 3400)
  assert.equal(out.count, 3400)
})

test('market: past the ceiling there is an error, not a median of part of the homes', async () => {
  const db = cappedDb({ tables: { listings: many(MEDIAN_MAX_ROWS + 5, listing) } })
  const out = await activeListingPrices(db)
  assert.equal(out.data, null)
  assert.ok(out.error)
  assert.equal(out.truncated, true)
})

// ---------------------------------------------------------------- quiz results
test('quiz: reads on until it has enough, and stops there', async () => {
  // The newest 1,500 homes are all in one place; the wanted ones are older.
  const rows = [...many(600, i => listing(i, { neighborhood: 'Ridgewood' })), ...many(1500, i => listing(600 + i, { neighborhood: 'Astoria' }))]
  const db = cappedDb({ tables: { listings: rows } })
  const enough = (all) => all.filter(l => l.neighborhood === 'Ridgewood').length >= 3
  const plain = await db.from('listings').select('*').in('status', ['active']).eq('listing_type', 'rent').order('created_at', { ascending: false })
  assert.equal(plain.data.filter(l => l.neighborhood === 'Ridgewood').length, 0, 'one request never reaches them')
  const out = await quizListings(db, { statuses: ['active', 'in_contract'], listingType: 'rent', enough })
  assert.equal(out.error, null)
  assert.ok(out.data.filter(l => l.neighborhood === 'Ridgewood').length >= 3)
  assert.equal(out.truncated, false)
  assert.equal(db.calls.length, 3, 'the plain read plus two pages, not all of them')
  // The caller's price and bedroom filters reach the database.
  const narrowed = await quizListings(cappedDb({ tables: { listings: rows } }), { statuses: ['active'], listingType: 'rent', narrow: q => q.lte('price', 2010), enough: () => false })
  assert.equal(narrowed.data.length, 10)
  assert.ok(QUIZ_MAX_ROWS >= 5000)
})

// ---------------------------------------------------------------- conversations
test('a long thread shows its newest messages, oldest first', async () => {
  const messages = many(700, i => ({ id: idOf(i, 'm'), conversation_id: 'c1', body: 'message ' + i, created_at: minute(i) }))
  const db = cappedDb({ tables: { conversation_messages: [...messages, { id: 'other', conversation_id: 'c2', created_at: minute(9999) }] } })
  // The old read: oldest first with a limit. The newest message is not in it.
  const old = await db.from('conversation_messages').select('*').eq('conversation_id', 'c1').order('created_at', { ascending: true }).limit(500)
  assert.ok(!old.data.some(m => m.id === idOf(700, 'm')))
  const out = await newestOf(db, 'conversation_messages', { columns: 'id, body, created_at', match: { conversation_id: 'c1' }, limit: 500 })
  assert.equal(out.error, null)
  assert.equal(out.data.length, 500)
  assert.equal(out.data[499].id, idOf(700, 'm'), 'the newest message is last')
  assert.equal(out.data[0].id, idOf(201, 'm'))
  assert.equal(out.earlier, true)
  const short = await newestOf(db, 'conversation_messages', { columns: 'id', match: { conversation_id: 'c2' }, limit: 500 })
  assert.equal(short.earlier, false)
  // review: a thread of exactly the limit is whole, and one more message makes it not.
  const exact = cappedDb({ tables: { conversation_messages: many(500, i => ({ id: idOf(i, 'm'), conversation_id: 'c1', created_at: minute(i) })) } })
  const whole500 = await newestOf(exact, 'conversation_messages', { columns: 'id', match: { conversation_id: 'c1' }, limit: 500 })
  assert.deepEqual([whole500.data.length, whole500.earlier, whole500.data[0].id], [500, false, idOf(1, 'm')])
  const over = cappedDb({ tables: { conversation_messages: many(501, i => ({ id: idOf(i, 'm'), conversation_id: 'c1', created_at: minute(i) })) } })
  const cut501 = await newestOf(over, 'conversation_messages', { columns: 'id', match: { conversation_id: 'c1' }, limit: 500 })
  assert.deepEqual([cut501.data.length, cut501.earlier, cut501.data[0].id, cut501.data[499].id], [500, true, idOf(2, 'm'), idOf(501, 'm')])
  // The two inbox threads say so in one line at the top.
  assert.match(read('src/lib/messaging.js'), /export const EARLIER_LINE = 'Earlier messages are not shown\.'/)
  for (const file of ['src/components/inbox/Thread.jsx', 'src/components/OutsideThread.jsx']) {
    assert.match(read(file), /\{earlier && <p className="ms-day">\{EARLIER_LINE\}<\/p>\}/, file)
    assert.match(read(file), /setEarlier\(earlier === true\)/, file)
  }
  assert.deepEqual(newestFirstToOldest({ data: null, error: { message: 'x' } }, 10), { data: null, error: { message: 'x' }, earlier: false })
})

// ---------------------------------------------------------------- admin
test('admin posters: one screen and the real total, so the list can say it is not everyone', async () => {
  const posters = many(1350, i => ({ id: idOf(i, 'u'), role: 'poster', verified: true, created_at: minute(i) }))
  const db = cappedDb({ tables: { profiles: [...posters, { id: 'renter', role: 'renter', verified: false, created_at: minute(1) }] } })
  const out = await adminPosters(db, { verified: true })
  assert.equal(out.data.length, ADMIN_PAGE)
  assert.equal(out.count, 1350)
  assert.equal(out.data[0].id, idOf(1350, 'u'), 'newest first')
  assert.equal(cutNote({ shown: out.data.length, total: out.count, noun: 'posters' }), 'Showing the newest 200 of 1,350 posters.')
  const none = await adminPosters(db, { verified: false })
  assert.deepEqual([none.data.length, none.count], [0, 0])
  db.failOn(1)
  const failed = await adminPosters(db, { verified: true })
  assert.equal(failed.data, null)
  assert.ok(failed.error)
})

test('admin reports and flags: the newest 200 and the real total', async () => {
  const reports = many(1400, i => ({ id: idOf(i, 'r'), status: 'resolved', created_at: minute(i) }))
  const db = cappedDb({ rpcs: { admin_listing_reports: ({ p_status }) => reports.filter(r => r.status === p_status) } })
  const out = await adminRpcPage(db, 'admin_listing_reports', { p_status: 'resolved' })
  assert.equal(out.data.length, ADMIN_PAGE)
  assert.equal(out.count, 1400)
  assert.equal(out.data[0].id, idOf(1400, 'r'))
  const open = await adminRpcPage(db, 'admin_listing_reports', { p_status: 'open' })
  assert.deepEqual([open.data.length, open.count], [0, 0])
  for (const [lib, fn] of [['src/lib/reports.js', 'admin_listing_reports'], ['src/lib/listingFlags.js', 'admin_listing_flags']]) {
    assert.match(read(lib), new RegExp(`adminRpcPage\\(supabase, '${fn}'`), lib)
  }
  for (const panel of ['src/components/admin/AdminReports.jsx', 'src/components/admin/AdminFlags.jsx']) {
    assert.match(read(panel), /total > rows\.length && total > ADMIN_PAGE - 1/, panel)
  }
})

test('review: "Show more" on the admin lists reaches every row, past the first screen and past 1,000', async () => {
  const posters = many(1350, i => ({ id: idOf(i, 'u'), role: 'poster', verified: false, created_at: minute(i) }))
  const reports = many(1400, i => ({ id: idOf(i, 'r'), status: 'open', created_at: minute(i) }))
  const db = cappedDb({ tables: { profiles: posters }, rpcs: { admin_listing_reports: ({ p_status }) => reports.filter(r => r.status === p_status) } })
  // Each press asks for 200 more.
  assert.deepEqual([moreAdminRows(ADMIN_PAGE), moreAdminRows(1200), moreAdminRows(undefined)], [400, 1400, ADMIN_PAGE])
  const second = await adminPosters(db, { verified: false, limit: moreAdminRows(ADMIN_PAGE) })
  assert.deepEqual([second.data.length, second.count, second.limit], [400, 1350, 400])
  assert.equal(second.data[399].id, idOf(951, 'u'))
  // Past the server's 1,000 rows a request: still the number asked for, in order, no row twice.
  const big = await adminPosters(db, { verified: false, limit: 1200 })
  assert.equal(big.data.length, 1200)
  assert.equal(new Set(big.data.map(p => p.id)).size, 1200)
  assert.deepEqual([big.data[0].id, big.data[1199].id], [idOf(1350, 'u'), idOf(151, 'u')])
  // Asked for more than there are: everyone, and the one who waited longest is the last row.
  const all = await adminPosters(db, { verified: false, limit: 1400 })
  assert.equal(all.data.length, 1350)
  assert.equal(all.data.at(-1).id, idOf(1, 'u'))
  assert.equal(cutNote({ shown: all.data.length, total: all.count, noun: 'posters' }), '')
  // The same for a list that comes from a database function.
  const r = await adminRpcPage(db, 'admin_listing_reports', { p_status: 'open' }, { limit: 1400 })
  assert.deepEqual([r.data.length, r.count, r.data.at(-1).id], [1400, 1400, idOf(1, 'r')])
  // A page that fails part way answers an error, never the first part.
  db.failOn(2)
  const failed = await adminPosters(db, { verified: false, limit: 1200 })
  assert.deepEqual([failed.data, !!failed.error], [null, true])
  // Every read was ordered, counted and asked with .range(): no bare limit.
  assert.ok(db.calls.every(c => c.ordered && c.counted && c.from !== null && c.limit === null))

  // The three screens have the button, keep the rows on screen while more
  // load, and say so when that fails.
  assert.match(read('src/lib/reports.js'), /adminListReports\(status = 'open', limit\)/)
  assert.match(read('src/lib/listingFlags.js'), /adminListFlags\(open = true, limit\)/)
  const shared = read('src/components/admin/shared.jsx')
  assert.match(shared, /export function ShowMore\(\{ shown, total, noun, busy, onMore \}\)/)
  assert.match(shared, /if \(total === null \|\| total === undefined \|\| total <= shown\) return null/)
  assert.match(shared, />Show more<\/Button>/)
  for (const [file, noun, call] of [
    ['src/components/admin/AdminReports.jsx', 'reports', /adminListReports\(status, next\)/],
    ['src/components/admin/AdminFlags.jsx', 'flags', /adminListFlags\(open, next\)/],
    ['src/pages/Admin.jsx', 'posters', /adminPosters\(supabase, \{ verified: tab === 'verified', limit: next \}\)/],
  ]) {
    const code = read(file)
    assert.match(code, new RegExp(`<ShowMore shown=\\{\\w+\\.length\\} total=\\{\\w+\\} noun="${noun}"`), file)
    assert.match(code, call, file)
    assert.match(code, /const next = moreAdminRows\(\w+\)/, file)
    assert.match(code, /Could not load more\. Try again\./, file)
  }
  // A person approved or revoked leaves the total too, so no "1 not shown" appears.
  assert.match(read('src/pages/Admin.jsx'), /function dropPoster\(id\) \{\s*setPosters\(prev => prev\.filter\(p => p\.id !== id\)\)\s*setPostersTotal\(t => \(t === null \? t : Math\.max\(0, t - 1\)\)\)/)
  assert.match(read('src/styles/pages/admin.css'), /\.ad-more \{[^}]*var\(--space-3\)[^}]*\}/)
})

// ---------------------------------------------------------------- words
test('the "showing the first N" lines are plain and only appear when something was left out', () => {
  assert.equal(cutNote({ shown: 12, total: 12, noun: 'posters' }), '')
  assert.equal(cutNote({ shown: 12, total: 9, noun: 'posters' }), '')
  assert.equal(cutNote({ shown: 5000, total: null, noun: 'listings' }), 'Showing the newest 5,000 listings.')
  assert.equal(cutNote({ shown: 100, total: 250, noun: 'homes', order: 'first' }), 'Showing the first 100 of 250 homes.')
  assert.equal(mapPinNote(0, 500), 'No homes on the map yet')
  assert.equal(mapPinNote(1, 500), '1 home on the map')
  assert.equal(mapPinNote(42, 500), '42 homes on the map')
  assert.equal(mapPinNote(500, 500), 'Showing 500 homes on the map. Narrow your search to see them all.')
  // The read came back full and three of those homes were hidden since: still not everything.
  assert.equal(mapPinNote(497, 500, 500), 'Showing 497 homes on the map. Narrow your search to see them all.')
  // review: the read gave 495 rows, all there are. Homes hidden earlier under
  // another search do not make the map say it is cut.
  assert.equal(mapPinNote(495, 500, 495), '495 homes on the map')
  assert.equal(mapPinNote(490, 500, 495), '490 homes on the map')
  for (const line of [cutNote({ shown: 1, total: 2 }), mapPinNote(500, 500)]) assert.ok(!/[—–]/.test(line), 'no dashes')
})

// ---------------------------------------------------------------- the real library files, with a stand-in client
// swipes.js, market.js and listingsForNeighborhood.js import the browser's
// Supabase client. They are bundled here with that one import swapped for
// the capped stand-in, so the code under test is the code that ships.
const STUBS = {
  'lib/supabase': `export const supabase = { from: (...a) => globalThis.__cutoffDb.from(...a), rpc: (...a) => globalThis.__cutoffDb.rpc(...a) }`,
}
const ENTRY = `
  export { getMySwipes, getSaveCounts } from './src/lib/swipes.js'
  export { cunaListingMedians } from './src/lib/market.js'
  export { fetchListingsForNeighborhoods, groupByNeighborhood } from './src/lib/listingsForNeighborhood.js'
  export { listingStats } from './src/lib/stats.js'
  export { fetchLeads } from './src/lib/leads.js'
  export { teamListings } from './src/lib/teams.js'
`
let built = null
async function libs(db) {
  if (!built) {
    const { build } = await import('esbuild')
    const dir = mkdtempSync(join(tmpdir(), 'cutoffs-'))
    const out = join(dir, 'libs.mjs')
    const names = Object.keys(STUBS)
    await build({
      stdin: { contents: ENTRY, resolveDir: root, loader: 'js', sourcefile: 'entry.js' },
      bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent',
      define: { 'import.meta.env.DEV': 'false' },
      plugins: [{
        name: 'stand-ins',
        setup(b) {
          b.onResolve({ filter: /^\.\.?\// }, (args) => {
            if (args.namespace === 'stub') return null
            const full = resolve(args.resolveDir, args.path).replace(/\.jsx?$/, '')
            const hit = names.find(n => full.endsWith('/src/' + n))
            return hit ? { path: hit, namespace: 'stub' } : null
          })
          b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: STUBS[args.path], loader: 'js', resolveDir: root }))
        },
      }],
    })
    built = { dir, mod: await import(pathToFileURL(out).href) }
  }
  globalThis.__cutoffDb = db
  return built.mod
}
test.after(() => { if (built) rmSync(built.dir, { recursive: true, force: true }) })

test('swipes.js: a renter past 1,000 saved and hidden homes gets every row back', async () => {
  const swipes = [
    ...many(1600, i => ({ id: idOf(i, 's'), renter_id: 'r1', listing_id: idOf(i, 'l'), liked: i % 4 === 0, hidden: i % 4 !== 0, swiped_at: minute(i) })),
    ...many(20, i => ({ id: idOf(i, 'x'), renter_id: 'r2', listing_id: idOf(i, 'l'), liked: true, hidden: false, swiped_at: minute(i) })),
  ]
  const db = cappedDb({ tables: { swipes } })
  const { getMySwipes } = await libs(db)
  // What Feed.jsx asks for on mount: the frozen hidden list comes from this.
  const feed = await getMySwipes('r1', 'listing_id, liked, hidden')
  assert.equal(feed.error, null)
  assert.equal(feed.data.length, 1600)
  assert.equal(feed.data.filter(s => s.hidden).length, 1200, 'every hidden home, so none comes back in Browse')
  assert.equal(new Set(feed.data.map(s => s.listing_id)).size, 1600)
  assert.deepEqual(Object.keys(feed).sort(), ['data', 'error'], 'the same answer shape as before')
  assert.ok(db.calls.every(c => c.table === 'swipes' && c.ordered && c.from !== null))
  assert.equal(db.calls.length, 2)
  // What Saved asks for: newest first.
  const saved = await getMySwipes('r1', '*', { orderBy: 'swiped_at', ascending: false })
  assert.equal(saved.data.length, 1600)
  assert.equal(saved.data[0].id, idOf(1600, 's'))
  assert.equal(saved.data[1599].id, idOf(1, 's'))
  // A short list is still one request.
  const few = cappedDb({ tables: { swipes: swipes.slice(0, 40) } })
  await (await libs(few)).getMySwipes('r1', 'listing_id, liked')
  assert.equal(few.calls.length, 1)
  // A failure is an error with no rows, as before.
  const bad = cappedDb({ tables: { swipes } })
  bad.failOn(2)
  const failed = await (await libs(bad)).getMySwipes('r1')
  assert.equal(failed.data, null)
  assert.ok(failed.error)
})

test('review: a read that met the ceiling is an error for a caller that can only hand on { data, error }', async () => {
  // whole(): a cut answer becomes an error; a whole one and a failed one pass through.
  const cut = whole({ data: [1, 2], error: null, truncated: true, count: 9 }, 'things')
  assert.deepEqual([cut.data, cut.error.message, cut.truncated, cut.count], [null, 'Too many things to read in one go.', true, 9])
  const fine = { data: [1], error: null, truncated: false, count: 1 }
  assert.equal(whole(fine), fine)
  const bad = { data: null, error: { message: 'x' }, truncated: false, count: null }
  assert.equal(whole(bad), bad)
  // Through the real ceiling: 20,001 rows of one list.
  const rows = many(MAX_ROWS + 1, i => ({ listing_id: idOf(i, 'l'), saves: 1 }))
  const db = cappedDb({ rpcs: { listing_stats: () => rows } })
  const stats = await listingStatsFor(db, null)
  assert.equal(stats.data, null)
  assert.match(stats.error.message, /Too many listing stats/)
  // The three callers that drop `truncated` all go through whole().
  const swipes = read('src/lib/swipes.js')
  assert.equal((swipes.match(/whole\(await readAll\(/g) || []).length, 2, 'getMySwipes and the all-listings save counts')
  assert.match(read('src/lib/bigReads.js'), /whole\(await readAll\(\(from, to\) => client\s*\.rpc\('listing_stats'/)
})

test('swipes.js: save counts for more than 1,000 listings', async () => {
  const ids = many(1250, i => idOf(i, 'l'))
  const db = cappedDb({ rpcs: { listing_save_counts: ({ p_listing_ids }) => (p_listing_ids || ids).map(id => ({ listing_id: id, saves: 3 })) } })
  const { getSaveCounts } = await libs(db)
  const out = await getSaveCounts(ids)
  assert.equal(out.error, null)
  assert.equal(out.data.length, 1250)
  assert.deepEqual(db.calls.map(c => c.args.p_listing_ids.length), [500, 500, 250])
  const all = await getSaveCounts(null)
  assert.equal(all.data.length, 1250)
})

test('market.js: medians come from every live listing, and the total is the real one', async () => {
  // 1,000 cheap homes are read first (lowest ids); 1,500 dear ones follow.
  const rows = [
    ...many(1000, i => listing(i, { neighborhood: 'Astoria', city: 'Queens', price: 2000 })),
    ...many(1500, i => listing(1000 + i, { neighborhood: 'Astoria', city: 'Queens', price: 4000 })),
    ...many(9, i => listing(5000 + i, { neighborhood: 'Tiny', city: 'Queens', price: 1 })),
  ]
  const db = cappedDb({ tables: { listings: rows } })
  const { cunaListingMedians } = await libs(db)
  const out = await cunaListingMedians()
  assert.equal(out.total, 2509)
  const astoria = out.rows.find(r => r.neighborhood === 'Astoria')
  assert.equal(astoria.n, 2500)
  assert.equal(astoria.median, 4000, 'the first 1,000 rows alone would say 2,000')
  assert.ok(!out.rows.some(r => r.neighborhood === 'Tiny'), 'under 10 listings: no median')
  const bad = cappedDb({ tables: { listings: rows } })
  bad.failOn(2)
  await assert.rejects((await libs(bad)).cunaListingMedians())
})

test('listingsForNeighborhood.js: a neighborhood whose homes are older than the newest 1,000 still gets its previews', async () => {
  const rows = [
    ...many(5, i => listing(i, { neighborhood: 'Park Slope', zip_code: '11215' })),
    ...many(1400, i => listing(100 + i, { neighborhood: 'Astoria', zip_code: '11102' })),
  ]
  const db = cappedDb({ tables: { listings: rows } })
  const { fetchListingsForNeighborhoods, groupByNeighborhood } = await libs(db)
  const grouped = await fetchListingsForNeighborhoods(['park-slope', 'astoria'], { tenure: 'rent' })
  assert.equal(grouped['astoria'].length, 3)
  assert.equal(grouped['park-slope'].length, 3, 'found on the second page')
  assert.equal(grouped['astoria'][0].id, idOf(1500, 'l'), 'newest first, as before')
  assert.equal(db.calls.length, 2)
  // Everything filled on the first page: one request.
  const quick = cappedDb({ tables: { listings: rows } })
  await (await libs(quick)).fetchListingsForNeighborhoods(['astoria'], { tenure: 'rent' })
  assert.equal(quick.calls.length, 1)
  assert.deepEqual(await (await libs(quick)).fetchListingsForNeighborhoods([], {}), {})
  assert.deepEqual(Object.keys(groupByNeighborhood([], new Set(['astoria']))), ['astoria'])
  const bad = cappedDb({ tables: { listings: rows } })
  bad.failOn(1)
  await assert.rejects((await libs(bad)).fetchListingsForNeighborhoods(['astoria'], { tenure: 'rent' }))
})

test('stats.js, leads.js and teams.js hand the paged answers through', async () => {
  const ids = many(1100, i => idOf(i, 'l'))
  const db = cappedDb({
    tables: { listings: many(1100, i => listing(i, { poster_id: 'agent-1' })) },
    rpcs: {
      listing_stats: ({ p_listing_ids }) => (p_listing_ids || ids).map(id => ({ listing_id: id })),
      poster_inquiry_contacts: () => many(1100, i => ({ inquiry_id: idOf(i, 'q'), created_at: minute(i) })),
    },
  })
  const m = await libs(db)
  assert.equal((await m.listingStats(ids)).data.length, 1100)
  assert.equal((await m.fetchLeads()).data.length, 1100)
  assert.equal((await m.teamListings(['agent-1'])).data.length, 1100)
  assert.deepEqual((await m.teamListings([])).data, [])
})

// ---------------------------------------------------------------- the source keeps to the rule
const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : /\.(js|jsx)$/.test(e.name) ? [join(dir, e.name)] : [])
const SOURCES = [...walk('src'), ...walk('api')]

test('no read asks for more than 1,000 rows in one request', () => {
  for (const file of SOURCES) {
    // Comments may name the old limits; only code counts.
    const code = read(file).replace(/\/\/.*$/gm, '')
    for (const m of code.matchAll(/\.limit\((\d[\d_]*)\)/g)) {
      assert.ok(Number(m[1].replace(/_/g, '')) <= 1000, `${file}: .limit(${m[1]}) is never honoured past 1,000 rows. Use readAll().`)
    }
  }
})

test('every read of swipes is still in src/lib/swipes.js', () => {
  for (const file of SOURCES) {
    if (file === join('src', 'lib', 'swipes.js')) continue
    assert.ok(!/\.from\(\s*['"`]swipes['"`]\s*\)/.test(read(file)), `${file} reads swipes directly`)
  }
  const swipes = read('src/lib/swipes.js')
  assert.match(swipes, /readAll\(\(from, to\) => \{[\s\S]*?\.from\('swipes'\)[\s\S]*?\{ count: 'exact' \}[\s\S]*?\.order\('listing_id', \{ ascending: true \}\)\.range\(from, to\)/)
  assert.ok(!/direction/.test(swipes.replace(/\/\/.*$/gm, '')), 'the dead direction column is not read or written')
})

test('the feed still freezes its hidden list and pages with range, untouched', () => {
  const feed = read('src/pages/Feed.jsx')
  assert.equal((feed.match(/\bgetMySwipes\([^)]/g) || []).length, 2)
  assert.match(feed, /mapPinNote\(points\.length, MAP_PIN_LIMIT, pointsCount\)/)
  // The number kept is the read's own row count, taken before this visit's hidden homes come off.
  assert.match(feed, /setPointsCount\(\(data \|\| \[\]\)\.length\)/)
  assert.match(read('src/lib/search.js'), /export const MAP_PIN_LIMIT = 500/)
  assert.match(read('src/lib/search.js'), /\.range\(from, from \+ pageSize - 1\)/)
})

test('the pages use the paged reads, and say so when a list is cut', () => {
  const saved = read('src/pages/SwipeHistory.jsx')
  assert.match(saved, /listingsByIds\(supabase, ids\)/)
  assert.ok(!/\.from\('listings'\)/.test(saved), 'Saved no longer reads every home in one request')
  assert.match(saved, /Showing \{Math\.min\(limit, matching\.length\)\.toLocaleString\('en-US'\)\} of \{matching\.length\.toLocaleString\('en-US'\)\}\./)
  assert.match(saved, /Some homes didn't load/)
  assert.match(saved, /Homes you hid \(\{passedCount\}\)/)
  const dash = read('src/pages/PosterDashboard.jsx')
  assert.match(dash, /posterListings\(supabase, user\.id\)/)
  assert.match(dash, /await fetchLeads\(\)/)
  assert.ok(!/rpc\('poster_inquiry_contacts'\)/.test(dash))
  assert.match(dash, /cutNote\(\{ \.\.\.listingsCut, noun: 'listings' \}\)/)
  const admin = read('src/pages/Admin.jsx')
  assert.match(admin, /adminPosters\(supabase, \{ verified: tab === 'verified' \}\)/)
  assert.match(admin, /cutNote\(\{ shown: posters\.length, total: postersTotal, noun: 'posters' \}\)/)
  assert.match(read('src/components/LeadInbox.jsx'), /listingsByIds\(supabase, ids, 'id, address, listing_type'\)/)
  assert.match(read('src/pages/Team.jsx'), /truncated: cut/)
  for (const [file, name] of [['src/lib/messaging.js', 'conversation_messages'], ['src/lib/outside.js', 'outside_messages'], ['src/lib/chatStore.js', 'ai_chat_messages']]) {
    assert.match(read(file), new RegExp(`newestOf\\(supabase, '${name}'`), file)
  }
})

test('the helpers stay pure: no Supabase import, no env, so they run in /api and under Node', () => {
  for (const file of ['src/lib/readAll.js', 'src/lib/bigReads.js']) {
    const code = read(file).replace(/\/\/.*$/gm, '')
    assert.ok(!/import\.meta/.test(code), file)
    assert.ok(!/from '\.\/supabase'|@supabase/.test(code), file)
    assert.ok(!/[—]/.test(read(file)), file + ': no em dashes')
  }
  assert.ok(!/\.from\(\s*['"`]swipes/.test(read('src/lib/bigReads.js')))
})
