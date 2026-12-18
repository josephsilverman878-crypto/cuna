// Recorded sales for one tax lot (BBL) from NYC public records only:
//   - DOF Rolling Sales (NYC Open Data usep-8jbt): closed sales, with unit
//   - ACRIS (NYC Open Data): Real Property Legals (8h5j-fqxa) -> Master
//     (bnx9-e6tj), deed-type documents with an amount
// GET /api/recorded-sales?bbl=3010110023
// (The same file also answers link previews and the listings sitemap; see
// the note in the handler and api/_share.js.)
//
// Nobody signs in to use this route, so it is kept narrow on purpose:
//   - GET (or HEAD) with exactly ?bbl=<10 digits> and nothing else
//     (api/_query.js), so one lot has one address and the CDN's copy of the
//     answer cannot be side-stepped by spelling the question differently.
//   - Only a lot that has a listing on Cuna is looked up. Any other lot is
//     answered 404 after one small database read: no call to the city, and
//     nothing stored. Without this, each made-up lot number cost up to six
//     calls to NYC Open Data and one database row.
//   - "Has a listing" counts only the statuses anyone can already find by
//     lot (LOT_STATUSES below). The 200 or 404 is itself an answer to "is
//     there a listing here?", and it must not say more than the public
//     pages do: an Off-market or De-listed listing is not shown by lot
//     anywhere, so it does not count here either.
//   - The answer for a lot that IS on Cuna is stored, an empty one too (for
//     a day, not a week). Only listed lots get this far, so the table cannot
//     be filled with made-up ones, and a lot with no recorded sales (common
//     for co-ops) does not send Cuna back to the city on every request the
//     CDN does not answer.
//
// Results are cached per BBL in public.recorded_sales_cache (service role;
// no client role can read it) for 7 days. The page shows "Source: NYC
// Department of Finance, as of <date>", where the date is the newest
// sale_date / good_through_date the datasets returned. Co-op sales are
// share transfers that often never reach these records; the page says so.
//
// Env vars (Vercel, server-side only): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Production does not look anything up without them (the lot cannot be
// checked). A preview without the service key checks the lot as any visitor
// could (the public key, which sees Active and In-contract listings only),
// then looks up and stores nothing. A Vercel deployment with no key at all
// looks nothing up. Only a run on a developer's own machine, with no
// database configured, skips the check.
import { createClient } from '@supabase/supabase-js'
import { OPEN_DATA_TIMEOUT_MS, timedFetch } from './_outbound.js'
import { exactQuery, readOnly } from './_query.js'
import { shareRequest, handleShare } from './_share.js'

const DOF = 'https://data.cityofnewyork.us/resource/usep-8jbt.json'
const ACRIS_LEGALS = 'https://data.cityofnewyork.us/resource/8h5j-fqxa.json'
const ACRIS_MASTER = 'https://data.cityofnewyork.us/resource/bnx9-e6tj.json'
const DEED_TYPES = ['DEED', 'DEEDO', 'DEED, LE', 'DEED, RC', 'DEED, TS']
const CACHE_DAYS = 7
// A stored answer with no sales in it is asked for again after a day: a sale
// recorded since then should not wait a week to show.
const EMPTY_CACHE_DAYS = 1
// The listing statuses that already show by lot to anyone: Active and In
// contract (building pages, src/lib/building.js) and Rented and Sold
// (past_listings_at, 45-wave3-sales.sql).
export const LOT_STATUSES = ['active', 'in_contract', 'rented', 'sold']
// How long "this lot has no listing on Cuna" may be repeated without asking again.
const UNKNOWN_LOT_SECONDS = 300
const BBL = /^[1-5][0-9]{9}$/
// One lot can take up to six calls to the city, one after another. Each has
// its own time limit and all of them share this one, so the request ends
// well inside the function's own limit whatever the city's servers do.
export const LOOKUP_BUDGET_MS = 20000

function splitBbl(bbl) {
  return { borough: String(Number(bbl.slice(0, 1))), block: String(Number(bbl.slice(1, 6))), lot: String(Number(bbl.slice(6, 10))) }
}

// `ctx`: { fetchImpl, timeoutMs, deadline }. A call that would start after
// the deadline is not made.
async function soda(url, params, ctx = {}) {
  const qs = new URLSearchParams(params).toString()
  const perCall = ctx.timeoutMs || OPEN_DATA_TIMEOUT_MS
  const left = ctx.deadline ? ctx.deadline - Date.now() : perCall
  if (left <= 0) throw new Error('NYC Open Data: out of time')
  const res = await timedFetch(`${url}?${qs}`, { headers: { Accept: 'application/json' } }, {
    fetchImpl: ctx.fetchImpl, timeoutMs: Math.min(perCall, left), label: 'NYC Open Data',
  })
  if (!res.ok) throw new Error(`${url} ${res.status}`)
  return res.json()
}

async function fetchDof(bbl, ctx) {
  const { borough, block, lot } = splitBbl(bbl)
  const rows = await soda(DOF, {
    $where: `borough='${borough}' AND block='${block}' AND lot='${lot}'`,
    $order: 'sale_date DESC', $limit: '50',
  }, ctx)
  const sales = rows
    .filter(r => Number(r.sale_price) > 0)
    .map(r => ({
      source: 'dof', date: (r.sale_date || '').slice(0, 10), price: Number(r.sale_price),
      address: r.address || null, unit: (r.apartment_number || '').trim() || null,
      building_class: r.building_class_category || null, units: r.total_units ? Number(r.total_units) : null,
    }))
  const asOf = rows.reduce((m, r) => (r.sale_date && r.sale_date > m ? r.sale_date : m), '')
  return { sales, asOf: asOf ? asOf.slice(0, 10) : null }
}

async function fetchAcris(bbl, ctx) {
  const { borough, block, lot } = splitBbl(bbl)
  const legals = await soda(ACRIS_LEGALS, {
    $where: `borough='${borough}' AND block='${block}' AND lot='${lot}'`,
    $select: 'document_id,unit,street_number,street_name,good_through_date', $limit: '400',
  }, ctx)
  if (!legals.length) return { sales: [], asOf: null }
  const unitOf = new Map(legals.map(l => [l.document_id, (l.unit || '').trim() || null]))
  const ids = [...unitOf.keys()]
  const sales = []
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100).map(id => `'${id.replace(/'/g, '')}'`).join(',')
    const docs = await soda(ACRIS_MASTER, {
      $where: `document_id in(${chunk}) AND doc_type in(${DEED_TYPES.map(t => `'${t}'`).join(',')}) AND document_amt > 0`,
      $select: 'document_id,doc_type,document_amt,document_date,recorded_datetime', $limit: '400',
    }, ctx)
    for (const d of docs) {
      sales.push({
        source: 'acris', date: ((d.document_date || d.recorded_datetime) || '').slice(0, 10), price: Number(d.document_amt),
        unit: unitOf.get(d.document_id) || null, doc_type: d.doc_type, document_id: d.document_id,
        recorded: (d.recorded_datetime || '').slice(0, 10),
      })
    }
  }
  sales.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  const asOf = legals.reduce((m, l) => (l.good_through_date && l.good_through_date > m ? l.good_through_date : m), '')
  return { sales: sales.slice(0, 50), asOf: asOf ? asOf.slice(0, 10) : null }
}

// Does a listing that anyone can already find by lot sit on this tax lot?
// true, false, or null when the database could not say.
async function lotOnCuna(supabase, bbl) {
  const { data, error } = await supabase.from('listings').select('id').eq('bbl', bbl).in('status', LOT_STATUSES).limit(1)
  if (error) { console.error('Recorded sales: the lot could not be checked:', error.code || 'error'); return null }
  return Array.isArray(data) && data.length > 0
}

// `deps` is for the tests ({ supabase, visitor, fetchImpl, timeoutMs, budgetMs,
// env }); Vercel calls the route with (req, res) only.
export default async function handler(req, res, deps = {}) {
  if (!readOnly(req, res)) return
  // Two more public read-only answers share this route file, because all 12
  // of Vercel Hobby's routes are taken: the link preview for /listing/:id
  // and /sitemap-listings.xml (vercel.json sends them here; api/_share.js
  // answers them). Neither looks up a lot or calls the city.
  const share = shareRequest(req)
  if (share) return handleShare(req, res, share, deps.share)
  const asked = exactQuery(req, { bbl: BBL })
  if (!asked.ok && asked.problem === 'unknown') return res.status(400).json({ error: 'Only ?bbl=<10 digits> is accepted' })
  const bbl = asked.ok ? asked.values.bbl || '' : ''
  if (!BBL.test(bbl)) return res.status(400).json({ error: 'bbl must be 10 digits' })
  const env = deps.env || process.env
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY
  const client = (k) => createClient(url, k, { auth: { persistSession: false, autoRefreshToken: false } })
  // The service role: checks the lot, and reads and writes the stored answers.
  const supabase = deps.supabase !== undefined ? deps.supabase : url && key ? client(key) : null
  // Without it, outside Production: the public key, for the lot check only.
  const publicKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY
  const visitor = supabase || env.VERCEL_ENV === 'production' ? null
    : deps.visitor !== undefined ? deps.visitor
      : url && publicKey ? client(publicKey) : null

  let known = true
  let cached = null
  if (supabase) {
    const [onCuna, stored] = await Promise.all([
      lotOnCuna(supabase, bbl),
      supabase.from('recorded_sales_cache').select('dof, acris, dof_as_of, acris_as_of, fetched_at').eq('bbl', bbl).maybeSingle(),
    ])
    known = onCuna
    cached = stored?.data || null
  } else if (visitor) {
    known = await lotOnCuna(visitor, bbl)
  } else if (env.VERCEL_ENV) {
    // Deployed, and nothing to check the lot with: nothing is looked up.
    return res.status(503).json({ error: 'Not set up' })
  }
  // Could not be checked: nothing is looked up on a guess.
  if (known === null) return res.status(503).json({ error: 'Not available right now' })
  if (!known) {
    res.setHeader('Cache-Control', `public, max-age=${UNKNOWN_LOT_SECONDS}`)
    return res.status(404).json({ error: 'No Cuna listing on this lot' })
  }
  if (cached) {
    const empty = !(cached.dof?.length > 0) && !(cached.acris?.length > 0)
    const age = Date.now() - new Date(cached.fetched_at).getTime()
    if (age < (empty ? EMPTY_CACHE_DAYS : CACHE_DAYS) * 86400000) {
      res.setHeader('Cache-Control', 'public, max-age=3600')
      return res.status(200).json({ bbl, dof: cached.dof, acris: cached.acris, dof_as_of: cached.dof_as_of, acris_as_of: cached.acris_as_of, cached: true })
    }
  }

  let dof = { sales: [], asOf: null }, acris = { sales: [], asOf: null }
  const errors = []
  const ctx = { fetchImpl: deps.fetchImpl, timeoutMs: deps.timeoutMs, deadline: Date.now() + (deps.budgetMs || LOOKUP_BUDGET_MS) }
  try { dof = await fetchDof(bbl, ctx) } catch (err) { errors.push('dof'); console.error('DOF fetch failed:', err.message) }
  try { acris = await fetchAcris(bbl, ctx) } catch (err) { errors.push('acris'); console.error('ACRIS fetch failed:', err.message) }
  if (errors.length === 2) return res.status(502).json({ error: 'NYC Open Data did not answer' })

  // Stored only when both sources answered (an answer with one source
  // missing is asked for again next time). "No recorded sales" is stored too.
  if (supabase && errors.length === 0) {
    const { error } = await supabase.from('recorded_sales_cache').upsert({
      bbl, dof: dof.sales, acris: acris.sales, dof_as_of: dof.asOf, acris_as_of: acris.asOf, fetched_at: new Date().toISOString(),
    })
    if (error) console.error('recorded_sales_cache write failed:', error.message)
  }
  res.setHeader('Cache-Control', 'public, max-age=3600')
  return res.status(200).json({ bbl, dof: dof.sales, acris: acris.sales, dof_as_of: dof.asOf, acris_as_of: acris.asOf, cached: false, partial: errors })
}
