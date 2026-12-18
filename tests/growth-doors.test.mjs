// The two public routes nobody signs in to use (/api/market and
// /api/recorded-sales), held to what they are for: one spelling of each
// question, and recorded sales only for a lot that has a listing on Cuna.
// Fake database, fake fetch. No network.  Run: npm run test:growth
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exactQuery, readOnly } from '../api/_query.js'
import market from '../api/market.js'
import recordedSales, { LOT_STATUSES } from '../api/recorded-sales.js'

const LOT = '3010110023'      // a lot with a listing on Cuna
const STRANGER = '1000010001' // a real-looking lot with none

function fakeRes() {
  return {
    code: 0, body: null, headers: {},
    status(c) { this.code = c; return this }, json(b) { this.body = b; return this }, setHeader(k, v) { this.headers[k] = v },
  }
}
function quiet() {
  const logged = []
  const real = console.error
  console.error = (...a) => logged.push(a.join(' '))
  return { logged, restore() { console.error = real } }
}

// The city's servers. `sales: false` answers every query with no rows.
function city({ sales = true } = {}) {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    let rows = []
    if (sales && url.includes('usep-8jbt')) {
      rows = [{ sale_date: '2026-05-01T00:00:00.000', sale_price: '900000', address: '1 EXAMPLE ST', apartment_number: ' 2A ' }]
    }
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return { calls, fetchImpl }
}

// The two tables the route touches: listings (is this lot on Cuna?) and
// recorded_sales_cache. `reads` and `writes` are what was asked of it.
// `lots`: the lots with a listing, each with that listing's status
// (a plain list means Active).
function fakeDb({ lots = [LOT], cache = {}, listingsError = null } = {}) {
  const db = { reads: [], writes: [], cache: { ...cache } }
  const statusOf = Array.isArray(lots) ? Object.fromEntries(lots.map(l => [l, 'active'])) : lots
  db.from = (table) => {
    if (table === 'listings') {
      return {
        select: (columns) => ({
          eq: (column, value) => ({
            in: (inColumn, allowed) => ({
              limit: async (n) => {
                db.reads.push(['listings', columns, column, value, n, inColumn, allowed])
                if (listingsError) return { data: null, error: listingsError }
                return { data: inColumn === 'status' && allowed.includes(statusOf[value]) ? [{ id: 'l1' }] : [], error: null }
              },
            }),
          }),
        }),
      }
    }
    if (table === 'recorded_sales_cache') {
      return {
        select: () => ({ eq: (column, value) => ({ maybeSingle: async () => { db.reads.push(['cache', value]); return { data: db.cache[value] || null, error: null } } }) }),
        upsert: async (row) => { db.writes.push(row); db.cache[row.bbl] = row; return { error: null } },
      }
    }
    throw new Error('unexpected table: ' + table)
  }
  return db
}

const ask = async (handler, req, deps) => { const res = fakeRes(); await handler(req, res, deps); return res }

// ---------------------------------------------------------------- one spelling
test('exactQuery: only the named parameters, each once, and no second way to write the address', () => {
  const borough = { borough: /^[1-5]$/ }
  assert.deepEqual(exactQuery({ query: {} }, borough), { ok: true, values: {} })
  assert.deepEqual(exactQuery({ query: { borough: '3' } }, borough), { ok: true, values: { borough: '3' } })
  assert.deepEqual(exactQuery({ query: { borough: '3' }, url: '/api/market?borough=3' }, borough), { ok: true, values: { borough: '3' } })
  assert.deepEqual(exactQuery({ query: {}, url: '/api/market' }, borough), { ok: true, values: {} })
  // A request with no query object at all.
  assert.deepEqual(exactQuery({}, borough), { ok: true, values: {} })

  const no = (req) => exactQuery(req, borough)
  // An extra parameter, known or not.
  assert.deepEqual(no({ query: { borough: '3', z: '1' } }), { ok: false, problem: 'unknown' })
  assert.deepEqual(no({ query: { z: '1' } }), { ok: false, problem: 'unknown' })
  assert.deepEqual(no({ query: { __proto__: null, constructor: 'x' } }), { ok: false, problem: 'unknown' })
  // A bad value, an empty one, the same one twice.
  assert.deepEqual(no({ query: { borough: '6' } }), { ok: false, problem: 'borough' })
  assert.deepEqual(no({ query: { borough: '' } }), { ok: false, problem: 'borough' })
  assert.deepEqual(no({ query: { borough: ['3', '3'] } }), { ok: false, problem: 'borough' })
  // The same question written another way: each of these would be a new
  // address to the CDN, so each is refused even though it parses the same.
  for (const url of [
    '/api/market?borough=3&', '/api/market?&borough=3', '/api/market?borough=%33', '/api/market?borough=3&borough=3',
    '/api/market?borough=3#x', '/api/market?borough=3&z', '/api/market?Borough=3', '/api/market??borough=3',
  ]) {
    assert.deepEqual(no({ query: { borough: '3' }, url }), { ok: false, problem: 'unknown' }, url)
  }
  for (const url of ['/api/market?', '/api/market?&', '/api/market?=']) {
    assert.deepEqual(no({ query: {}, url }), { ok: false, problem: 'unknown' }, url)
  }
})

test('readOnly: GET and HEAD only', () => {
  for (const method of ['GET', 'HEAD', 'get', undefined]) {
    const res = fakeRes()
    assert.equal(readOnly({ method }, res), true)
    assert.equal(res.code, 0)
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const res = fakeRes()
    assert.equal(readOnly({ method }, res), false)
    assert.equal(res.code, 405)
    assert.equal(res.headers.Allow, 'GET, HEAD')
  }
})

// ---------------------------------------------------------------- /api/market
test('/api/market: an unknown or extra parameter is refused before the city is asked anything', async () => {
  const { calls, fetchImpl } = city()
  const refused = [
    [{ method: 'GET', query: { borough: '1', z: '1' }, url: '/api/market?borough=1&z=1' }, 400, 'Only ?borough=1-5 is accepted'],
    [{ method: 'GET', query: { z: String(Math.random()) }, url: '/api/market?z=0.1' }, 400, 'Only ?borough=1-5 is accepted'],
    [{ method: 'GET', query: { borough: '1' }, url: '/api/market?borough=1&' }, 400, 'Only ?borough=1-5 is accepted'],
    [{ method: 'GET', query: {}, url: '/api/market?' }, 400, 'Only ?borough=1-5 is accepted'],
    [{ method: 'GET', query: { borough: '' }, url: '/api/market?borough=' }, 400, 'borough must be 1-5'],
    [{ method: 'GET', query: { borough: '6' }, url: '/api/market?borough=6' }, 400, 'borough must be 1-5'],
    [{ method: 'GET', query: { borough: "1' OR '1'='1" } }, 400, 'borough must be 1-5'],
    [{ method: 'GET', query: { borough: ['1', '2'] } }, 400, 'borough must be 1-5'],
    // A POST is never kept by the CDN, so it would reach the city every time.
    [{ method: 'POST', query: { borough: '1' }, url: '/api/market?borough=1' }, 405, 'Method not allowed'],
  ]
  for (const [req, code, error] of refused) {
    const res = await ask(market, req, { fetchImpl })
    assert.deepEqual([res.code, res.body], [code, { error }], JSON.stringify(req))
    assert.equal(res.headers['Cache-Control'], undefined)
  }
  assert.equal(calls.length, 0)

  // The six questions it does answer, each with three queries, kept for a day.
  for (const req of [
    { method: 'GET', query: {}, url: '/api/market' },
    ...['1', '2', '3', '4', '5'].map(b => ({ method: 'GET', query: { borough: b }, url: '/api/market?borough=' + b })),
    { method: 'HEAD', query: { borough: '3' }, url: '/api/market?borough=3' },
  ]) {
    const before = calls.length
    const res = await ask(market, req, { fetchImpl })
    assert.equal(res.code, 200, req.url)
    assert.equal(calls.length - before, 3)
    assert.match(res.headers['Cache-Control'], /s-maxage=86400/)
  }
  // The borough reaches the city's query, and only as the digit it is.
  assert.ok(decodeURIComponent(calls.at(-1)).includes("borough='3'"))
  assert.ok(!decodeURIComponent(calls[0]).includes('borough='))
})

// ---------------------------------------------------------------- /api/recorded-sales
test('/api/recorded-sales: a lot with no listing on Cuna costs one small read. The city is not asked and nothing is stored', async () => {
  const { calls, fetchImpl } = city()
  const db = fakeDb()
  // A script walking through made-up lot numbers.
  for (let i = 0; i < 50; i++) {
    const bbl = String(1000010001 + i)
    const res = await ask(recordedSales, { method: 'GET', query: { bbl }, url: '/api/recorded-sales?bbl=' + bbl }, { supabase: db, fetchImpl })
    assert.deepEqual([res.code, res.body], [404, { error: 'No Cuna listing on this lot' }])
    assert.equal(res.headers['Cache-Control'], 'public, max-age=300')
  }
  assert.equal(calls.length, 0)
  assert.deepEqual(db.writes, [])
  // What was asked of the database: is there a listing on this lot that
  // anyone can already find by lot (one row, the id only).
  assert.deepEqual(db.reads.filter(r => r[0] === 'listings')[0], ['listings', 'id', 'bbl', '1000010001', 1, 'status', ['active', 'in_contract', 'rented', 'sold']])

  // A row stored for such a lot earlier (the route used to store them) is not served either.
  const old = fakeDb({ cache: { [STRANGER]: { dof: [], acris: [], dof_as_of: null, acris_as_of: null, fetched_at: new Date().toISOString() } } })
  const res = await ask(recordedSales, { method: 'GET', query: { bbl: STRANGER } }, { supabase: old, fetchImpl })
  assert.equal(res.code, 404)
  assert.equal(calls.length, 0)
})

test('/api/recorded-sales: a lot on Cuna is looked up, and its sales are stored for next time', async () => {
  const { calls, fetchImpl } = city()
  const db = fakeDb()
  const req = { method: 'GET', query: { bbl: LOT }, url: '/api/recorded-sales?bbl=' + LOT }
  const first = await ask(recordedSales, req, { supabase: db, fetchImpl })
  assert.equal(first.code, 200)
  assert.equal(first.body.cached, false)
  assert.deepEqual(first.body.dof, [{ source: 'dof', date: '2026-05-01', price: 900000, address: '1 EXAMPLE ST', unit: '2A', building_class: null, units: null }])
  assert.deepEqual(first.body.partial, [])
  assert.equal(first.headers['Cache-Control'], 'public, max-age=3600')
  assert.equal(calls.length, 2) // DOF, and the ACRIS list (which had nothing)
  assert.equal(db.writes.length, 1)
  assert.equal(db.writes[0].bbl, LOT)
  // The second request is answered from the stored row: no call to the city.
  const second = await ask(recordedSales, req, { supabase: db, fetchImpl })
  assert.deepEqual([second.code, second.body.cached, second.body.dof.length], [200, true, 1])
  assert.equal(calls.length, 2)
  assert.equal(db.writes.length, 1)
  assert.ok(db.reads.filter(r => r[0] === 'listings').every(r => r[2] === 'bbl' && r[5] === 'status'))
})

test('/api/recorded-sales: only a listing anyone can already find by lot counts, so the answer is no yes/no probe for the rest', async () => {
  // Active and In contract show on building pages, Rented and Sold in past
  // listings. Off-market and De-listed (which includes what is kept after an
  // account is deleted) show by lot nowhere, so they must not show here.
  assert.deepEqual(LOT_STATUSES, ['active', 'in_contract', 'rented', 'sold'])
  const { calls, fetchImpl } = city()
  for (const status of ['off_market', 'delisted']) {
    const db = fakeDb({ lots: { [LOT]: status } })
    const res = await ask(recordedSales, { method: 'GET', query: { bbl: LOT }, url: '/api/recorded-sales?bbl=' + LOT }, { supabase: db, fetchImpl })
    // Exactly what a lot with no listing at all answers.
    assert.deepEqual([res.code, res.body, res.headers['Cache-Control']], [404, { error: 'No Cuna listing on this lot' }, 'public, max-age=300'], status)
    assert.deepEqual(db.writes, [])
  }
  assert.equal(calls.length, 0)
  for (const status of LOT_STATUSES) {
    const res = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: fakeDb({ lots: { [LOT]: status } }), fetchImpl })
    assert.equal(res.code, 200, status)
  }
})

test('/api/recorded-sales: a listed lot with no recorded sales is stored too, for a day, so the city is not asked again on every request', async () => {
  const { calls, fetchImpl } = city({ sales: false })
  const db = fakeDb()
  const req = { method: 'GET', query: { bbl: LOT }, url: '/api/recorded-sales?bbl=' + LOT }
  const res = await ask(recordedSales, req, { supabase: db, fetchImpl })
  assert.equal(res.code, 200)
  assert.deepEqual([res.body.dof, res.body.acris, res.body.cached, res.body.partial], [[], [], false, []])
  assert.equal(res.headers['Cache-Control'], 'public, max-age=3600')
  assert.equal(calls.length, 2)
  assert.equal(db.writes.length, 1)
  assert.deepEqual([db.writes[0].bbl, db.writes[0].dof, db.writes[0].acris], [LOT, [], []])
  // A loop on that lot (say, with a header that makes the CDN step aside):
  // every request is answered from the stored row.
  for (let i = 0; i < 50; i++) {
    const again = await ask(recordedSales, req, { supabase: db, fetchImpl })
    assert.deepEqual([again.code, again.body.cached, again.body.dof, again.body.acris], [200, true, [], []])
  }
  assert.equal(calls.length, 2)
  assert.equal(db.writes.length, 1)
  // An empty answer is good for a day, one with sales for a week.
  const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString()
  const row = (fetched_at, dof = []) => ({ dof, acris: [], dof_as_of: null, acris_as_of: null, fetched_at })
  const sale = [{ source: 'dof', date: '2026-05-01', price: 900000 }]
  for (const [stored, cached] of [
    [row(hoursAgo(23)), true], [row(hoursAgo(25)), false],
    [row(hoursAgo(25), sale), true], [row(hoursAgo(6 * 24), sale), true], [row(hoursAgo(8 * 24), sale), false],
  ]) {
    const before = calls.length
    const old = fakeDb({ cache: { [LOT]: stored } })
    const out = await ask(recordedSales, req, { supabase: old, fetchImpl })
    assert.deepEqual([out.code, out.body.cached, calls.length - before, old.writes.length], [200, cached, cached ? 0 : 2, cached ? 0 : 1])
  }
  // An answer with one source missing is still not stored (as before).
  const { logged, restore } = quiet()
  try {
    const half = async (url) => {
      if (url.includes('8h5j-fqxa')) return new Response('{}', { status: 500 })
      return city().fetchImpl(url)
    }
    const fresh = fakeDb()
    const partial = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: fresh, fetchImpl: half })
    assert.deepEqual([partial.code, partial.body.partial, partial.body.dof.length], [200, ['acris'], 1])
    assert.deepEqual(fresh.writes, [])
  } finally { restore() }
  assert.equal(logged.length, 1)
})

test('/api/recorded-sales: when the lot cannot be checked nothing is looked up', async () => {
  const { calls, fetchImpl } = city()
  const { logged, restore } = quiet()
  try {
    // The database did not answer the question.
    const down = fakeDb({ listingsError: { code: '57014', message: 'canceling statement due to statement timeout for 12 Example St' } })
    const res = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: down, fetchImpl })
    assert.deepEqual([res.code, res.body], [503, { error: 'Not available right now' }])
    assert.deepEqual(down.writes, [])
    // Production with no database set up: the same.
    const bare = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: null, fetchImpl, env: { VERCEL_ENV: 'production' } })
    assert.deepEqual([bare.code, bare.body], [503, { error: 'Not set up' }])
    assert.equal(calls.length, 0)
    // A preview with no service key: the lot is checked with the public key
    // (what any visitor may read), so a made-up lot still costs the city nothing.
    const visitor = fakeDb()
    for (let i = 0; i < 20; i++) {
      const bbl = String(1000010001 + i)
      const res404 = await ask(recordedSales, { method: 'GET', query: { bbl } }, { supabase: null, visitor, fetchImpl, env: { VERCEL_ENV: 'preview' } })
      assert.deepEqual([res404.code, res404.body], [404, { error: 'No Cuna listing on this lot' }])
    }
    assert.equal(calls.length, 0)
    // A listed lot is looked up there, and nothing is stored or read from the
    // stored answers (the public key may not touch that table).
    const preview = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: null, visitor, fetchImpl, env: { VERCEL_ENV: 'preview' } })
    assert.deepEqual([preview.code, preview.body.cached], [200, false])
    assert.equal(calls.length, 2)
    assert.deepEqual(visitor.writes, [])
    assert.ok(visitor.reads.every(r => r[0] === 'listings'))
    // The public client that cannot answer: nothing is looked up.
    const blind = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: null, visitor: fakeDb({ listingsError: { code: '42501', message: 'x' } }), fetchImpl, env: { VERCEL_ENV: 'preview' } })
    assert.equal(blind.code, 503)
    // Any Vercel deployment with no key at all: nothing is looked up either.
    for (const where of ['preview', 'development']) {
      const none = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: null, fetchImpl, env: { VERCEL_ENV: where } })
      assert.deepEqual([none.code, none.body], [503, { error: 'Not set up' }], where)
    }
    // Production never falls back to the public key.
    const prod = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: null, visitor, fetchImpl, env: { VERCEL_ENV: 'production' } })
    assert.equal(prod.code, 503)
    assert.equal(calls.length, 2)
    // Only a run on a developer's own machine, with no database at all, skips the check.
    const local = await ask(recordedSales, { method: 'GET', query: { bbl: LOT } }, { supabase: null, fetchImpl, env: {} })
    assert.deepEqual([local.code, local.body.cached], [200, false])
    assert.equal(calls.length, 4)
  } finally { restore() }
  // The log has the error's code and none of its words.
  assert.deepEqual(logged, ['Recorded sales: the lot could not be checked: 57014', 'Recorded sales: the lot could not be checked: 42501'])
})

test('/api/recorded-sales: one spelling of the question, GET or HEAD only', async () => {
  const { calls, fetchImpl } = city()
  const db = fakeDb()
  const refused = [
    [{ method: 'GET', query: {} }, 400, 'bbl must be 10 digits'],
    [{ method: 'GET', query: { bbl: '301011002' } }, 400, 'bbl must be 10 digits'],
    [{ method: 'GET', query: { bbl: '6010110023' } }, 400, 'bbl must be 10 digits'],
    [{ method: 'GET', query: { bbl: LOT + ' ' } }, 400, 'bbl must be 10 digits'],
    [{ method: 'GET', query: { bbl: [LOT, LOT] } }, 400, 'bbl must be 10 digits'],
    [{ method: 'GET', query: { bbl: LOT, z: '1' }, url: `/api/recorded-sales?bbl=${LOT}&z=1` }, 400, 'Only ?bbl=<10 digits> is accepted'],
    [{ method: 'GET', query: { bbl: LOT }, url: `/api/recorded-sales?bbl=${LOT}&` }, 400, 'Only ?bbl=<10 digits> is accepted'],
    [{ method: 'GET', query: { bbl: LOT }, url: `/api/recorded-sales?bbl=%33${LOT.slice(1)}` }, 400, 'Only ?bbl=<10 digits> is accepted'],
    [{ method: 'POST', query: { bbl: LOT }, url: `/api/recorded-sales?bbl=${LOT}` }, 405, 'Method not allowed'],
    [{ method: 'DELETE', query: { bbl: LOT } }, 405, 'Method not allowed'],
  ]
  for (const [req, code, error] of refused) {
    const res = await ask(recordedSales, req, { supabase: db, fetchImpl })
    assert.deepEqual([res.code, res.body], [code, { error }], JSON.stringify(req))
  }
  // None of them reached the database or the city.
  assert.deepEqual([db.reads.length, db.writes.length, calls.length], [0, 0, 0])
  const head = await ask(recordedSales, { method: 'HEAD', query: { bbl: LOT }, url: `/api/recorded-sales?bbl=${LOT}` }, { supabase: db, fetchImpl })
  assert.equal(head.code, 200)
})
