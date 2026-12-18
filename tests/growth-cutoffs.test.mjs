// The daily job and the assistant's city figures, against a client that
// cuts every request at 1,000 rows without a word, the way Supabase's API
// does (tests/cutoff-fakes.mjs). No network, no database, no email.
// Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FRESHNESS_MAX_LISTINGS, plan, readActiveListings, run as runFreshness } from '../api/_freshness.js'
import { DIGEST_ROWS } from '../api/_daily-job.js'
import { CITY_MAX_LISTINGS, readCityListings, readCityStations } from '../api/_ai-city.js'
import { cappedDb, idOf, many, minute } from './cutoff-fakes.mjs'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const code = (p) => read(p).replace(/\/\/.*$/gm, '')
const active = (i, more = {}) => ({ id: idOf(i, 'l'), poster_id: 'p1', address: i + ' Example St', status: 'active', created_at: minute(i), ...more })

test('freshness: every active listing is read, oldest first, not the first 1,000', async () => {
  const db = cappedDb({ tables: { listings: [...many(2600, active), ...many(40, i => active(9000 + i, { status: 'rented' }))] } })
  const plain = await db.from('listings').select('*').eq('status', 'active').order('created_at', { ascending: true }).limit(2000)
  assert.equal(plain.data.length, 1000, 'what the old read really got')
  const rows = await readActiveListings(db)
  assert.equal(rows.length, 2600)
  assert.deepEqual([rows[0].id, rows[2599].id], [idOf(1, 'l'), idOf(2600, 'l')])
  assert.equal(new Set(rows.map(r => r.id)).size, 2600)
  assert.ok(rows.every(r => r.status === 'active'))
  assert.ok(db.calls.slice(1).every(c => c.ordered && c.counted && c.from !== null))
  assert.ok(FRESHNESS_MAX_LISTINGS >= 50000)
})

test('freshness: a page that cannot be read stops the run; half a list is never used', async () => {
  const db = cappedDb({ tables: { listings: many(2600, active) } })
  db.failOn(2)
  await assert.rejects(readActiveListings(db), /boom/)
})

test('freshness: the 1,001st listing is asked "still available?" like the first', async () => {
  const NOW = Date.parse('2026-12-17T14:05:00Z')
  // 1,200 active listings, all posted long ago and never asked.
  const listings = many(1200, i => active(i, { created_at: new Date(NOW - 40 * 86400000 + i * 1000).toISOString() }))
  const db = cappedDb({ tables: { listings } })
  const asked = []
  const store = {
    activeListings: () => readActiveListings(db),
    async freshness() { return new Map() },
    async poster() { return { id: 'p1', name: 'Pat Poster', email: 'pat@brokerage.example' } },
    async setAsked(id) { asked.push(id) },
    async expire() {},
  }
  assert.ok(plan(listings[1100], undefined, NOW), 'the late listing is due')
  const out = await runFreshness({
    store, send: async () => true, now: NOW, cap: 5000,
    env: { LISTING_FRESHNESS_ENABLED: 'true', LINK_SIGNING_SECRET: 'test-secret-test-secret-test-secret', VERCEL_ENV: 'production', PUBLIC_BASE_URL: 'https://hellocuna.com' },
  })
  assert.equal(out.checked, 1200)
  assert.ok(asked.includes(idOf(1200, 'l')), 'the newest listing was asked too')
  assert.equal(asked.length, 1200)
})

test('assistant city figures: every active listing and every station', async () => {
  const listings = [
    ...many(3200, i => ({ id: idOf(i, 'l'), neighborhood_id: 'n' + (i % 5), price: 3000, bedrooms: 1, listing_type: 'rent', status: 'active' })),
    ...many(10, i => ({ id: idOf(8000 + i, 'l'), neighborhood_id: null, price: 1, status: 'active' })),
    ...many(10, i => ({ id: idOf(9000 + i, 'l'), neighborhood_id: 'n1', price: 1, status: 'off_market' })),
  ]
  const stations = many(1100, i => ({ gtfs_stop_id: idOf(i, 's'), name: 'Station ' + i, routes: ['A'], lat: 40.7, lng: -73.9 }))
  const db = cappedDb({ tables: { listings, subway_stations: stations } })
  const l = await readCityListings(db)
  assert.equal(l.error, null)
  assert.equal(l.data.length, 3200)
  const s = await readCityStations(db)
  assert.equal(s.data.length, 1100)
  const big = cappedDb({ tables: { listings: many(CITY_MAX_LISTINGS + 3, i => ({ id: idOf(i, 'l'), neighborhood_id: 'n1', status: 'active' })) } })
  const cut = await readCityListings(big)
  assert.equal(cut.data, null, 'no figures in place of wrong ones')
  assert.ok(cut.error)
})

test('the server files no longer carry a limit the API never honoured', () => {
  assert.ok(!/\.limit\(2000\)/.test(code('api/_freshness.js')))
  assert.ok(!/\.limit\((2000|5000)\)/.test(code('api/_ai-city.js')))
  assert.match(code('api/_freshness.js'), /activeListings: \(\) => readActiveListings\(db\)/)
  assert.match(code('api/_ai-city.js'), /readCityStations\(db\),\s*readCityListings\(db\),/)
  // The digest reads a page on purpose: oldest first, the rest go out with
  // the next run. That page is under the cutoff.
  assert.ok(DIGEST_ROWS <= 1000)
  assert.match(code('api/_daily-job.js'), /\.is\('emailed_at', null\)\.order\('created_at', \{ ascending: true \}\)\.limit\(limit\)/)
})
