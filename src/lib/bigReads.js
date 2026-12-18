// The reads that can outgrow one request, in one place.
//
// Each of these used to be a plain query. A plain query stops at 1,000 rows
// without a word (see readAll.js), and each of these lists or sums is wrong
// from the 1,001st row on. Every function here takes the Supabase client as
// its first argument, reads no import.meta.env and imports no Supabase, so
// it runs under plain Node with a fake client (tests/listings-cutoffs).
//
// Reads of `swipes` are NOT here: every one of those stays in swipes.js.
//
// Answers are { data, error } like Supabase's own, plus `truncated` (the
// safety ceiling was met, so `data` is the first part only) and `count` (the
// database's own total, when it was asked for). A caller that can meet the
// ceiling says so on the screen.

import { readAll, readInChunks, newestFirstToOldest, whole } from './readAll.js'

// ---------------------------------------------------------------- listings

// Listings for a list of ids, asked 100 ids at a time. One .in() with a few
// hundred ids is an address too long for the server, and the request fails.
export function listingsByIds(client, ids, columns = '*') {
  return readInChunks(ids, part => client.from('listings').select(columns).in('id', part))
}

// A poster's dashboard is every listing they ever posted, in every status.
// The ceiling is far above any agent today; past it the page says so.
export const DASHBOARD_MAX_LISTINGS = 5000

export function posterListings(client, posterId, columns = '*') {
  return readAll((from, to) => client
    .from('listings').select(columns, { count: 'exact' })
    .eq('poster_id', posterId)
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(from, to), { maxRows: DASHBOARD_MAX_LISTINGS })
}

// The team owner's view: the listings of the team's agents.
export function listingsOfPosters(client, posterIds, columns = '*') {
  if (!posterIds?.length) return Promise.resolve({ data: [], error: null, truncated: false, count: 0 })
  return readAll((from, to) => client
    .from('listings').select(columns, { count: 'exact' })
    .in('poster_id', posterIds)
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(from, to), { maxRows: DASHBOARD_MAX_LISTINGS })
}

// listing_stats() answers one row per listing. With ids: asked in parts.
// Without: every listing of the caller, page after page.
const STATS_CHUNK = 500

export async function listingStatsFor(client, listingIds = null) {
  if (listingIds?.length) {
    return readInChunks(listingIds, part => client.rpc('listing_stats', { p_listing_ids: part }), { chunk: STATS_CHUNK })
  }
  const { data, error } = whole(await readAll((from, to) => client
    .rpc('listing_stats', { p_listing_ids: null }, { count: 'exact' })
    .order('listing_id', { ascending: true }).range(from, to)), 'listing stats')
  return { data, error }
}

// ---------------------------------------------------------------- leads

// Every tour request and question on the caller's listings, newest first.
// poster_inquiry_contacts() is pinned to the caller in the database; this
// only reads it in pages. inquiry_id breaks ties so pages never overlap.
export const LEADS_MAX = 5000

export function posterLeads(client) {
  return readAll((from, to) => client
    .rpc('poster_inquiry_contacts', {}, { count: 'exact' })
    .order('created_at', { ascending: false }).order('inquiry_id', { ascending: false })
    .range(from, to), { maxRows: LEADS_MAX })
}

// ---------------------------------------------------------------- market

// The four columns the "listed on Cuna now" medians are worked out from,
// for EVERY active listing. A median over the first thousand rows is a
// median of something else, so past the ceiling this answers an error and
// the page shows no figure in place of a wrong one.
export const MEDIAN_MAX_ROWS = 20000

export async function activeListingPrices(client) {
  const out = await readAll((from, to) => client
    .from('listings').select('neighborhood, city, listing_type, price', { count: 'exact' })
    .eq('status', 'active')
    .order('id', { ascending: true })
    .range(from, to), { maxRows: MEDIAN_MAX_ROWS })
  if (out.error) return out
  if (out.truncated) return { data: null, error: new Error('Too many live listings to summarise in the browser.'), truncated: true, count: out.count }
  return out
}

// ---------------------------------------------------------------- quiz results

// Newest public listings for the quiz's result cards, read a page at a time
// until `enough(rows)` says every neighborhood has its previews, or there
// are no more. `narrow(query)` adds the caller's price and bedroom filters.
// At most QUIZ_MAX_ROWS are read; `truncated` says when that was not all.
export const QUIZ_MAX_ROWS = 5000
export const QUIZ_COLUMNS = 'id, address, city, state, neighborhood, zip_code, price, bedrooms, bathrooms, photos, listing_type, sqft, status, created_at'

export function quizListings(client, { statuses, listingType, narrow = q => q, enough }) {
  return readAll((from, to) => narrow(client
    .from('listings').select(QUIZ_COLUMNS, { count: 'exact' })
    .in('status', statuses)
    .eq('listing_type', listingType))
    // Stable order so the same previews show on every render.
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(from, to), { maxRows: QUIZ_MAX_ROWS, until: enough })
}

// ---------------------------------------------------------------- conversations

// The newest `limit` rows of a thread, handed back oldest first. Asked the
// other way round (oldest first, limit) a long thread shows its first
// messages for ever and never the newest one.
// -> { data, error, earlier }: `earlier` is true when older rows exist that
// were not read. One row more than `limit` is asked for and not handed back:
// it is how a thread of exactly `limit` rows is told from a longer one, so
// the screen only says "Earlier messages are not shown" when that is true.
export async function newestOf(client, table, { columns, match, limit, timeColumn = 'created_at' }) {
  let query = client.from(table).select(columns)
  for (const [column, value] of Object.entries(match || {})) query = query.eq(column, value)
  const out = await query.order(timeColumn, { ascending: false }).limit(limit + 1)
  if (!out || out.error) return newestFirstToOldest(out, limit)
  const rows = Array.isArray(out.data) ? out.data : []
  return { ...newestFirstToOldest({ ...out, data: rows.slice(0, limit) }, limit), earlier: rows.length > limit }
}

// ---------------------------------------------------------------- admin

// One screen of a list an admin scrolls, with the database's own total, so
// the screen can say "the newest 200 of 1,350". Never a silent thousand.
// "Show more" on the screen asks again with a bigger `limit` (moreAdminRows),
// so every row can be reached: the person waiting longest, the oldest open
// report. The rows are read with .range() pages, so a limit past 1,000 is
// still honoured.
export const ADMIN_PAGE = 200
export const moreAdminRows = (limit) => (Math.max(0, Math.floor(Number(limit)) || 0) + ADMIN_PAGE)

const adminLimit = (limit) => Math.max(1, Math.floor(Number(limit)) || ADMIN_PAGE)
const adminAnswer = ({ data, error, count }, limit) => (error
  ? { data: null, error, count: null, limit }
  : { data: data || [], error: null, count: Number.isFinite(count) ? count : null, limit })

export async function adminPosters(client, { verified, limit = ADMIN_PAGE } = {}) {
  const max = adminLimit(limit)
  return adminAnswer(await readAll((from, to) => client
    .from('profiles').select('*', { count: 'exact' })
    .eq('role', 'poster').eq('verified', Boolean(verified))
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(from, to), { maxRows: max }), max)
}

// The same for an admin list that comes from a database function (listing
// reports, listing flags): the newest `limit` rows and the total.
// -> { data, error, count, limit }
export async function adminRpcPage(client, name, args = {}, { limit = ADMIN_PAGE } = {}) {
  const max = adminLimit(limit)
  return adminAnswer(await readAll((from, to) => client
    .rpc(name, args, { count: 'exact' })
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(from, to), { maxRows: max }), max)
}
