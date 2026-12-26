import { supabase } from './supabase'

// Feed search: filters, sort, map selection, and the search_listings RPC
// (42-wave1-search.sql). The RPC is SECURITY INVOKER, so the listings RLS
// still decides what the caller can see; it only narrows by the filters and
// by location (neighborhood ids and/or a drawn GeoJSON polygon).
//
// Paging goes through PostgREST's range on the RPC result, so the ORDER BY
// must be stable: every sort ends with id as the tiebreaker.

// The sort list, the filter options and the pure helpers (normalizeFilters,
// countActiveFilters, filtersForServer, describeFilters, activeFilterChips,
// sortOptions, the price and bedroom rules, resultsHeading, placeLabel) and
// the search-in-the-address helpers (SEARCH_PARAMS, hasSearchParams,
// searchFromParams, searchToParams, browsePath, sameSearchAddress) live in
// ./searchFilters.js and are re-exported here.
export * from './searchFilters.js'
import { SORTS, filtersForServer } from './searchFilters.js'
import { mergeIntoState } from './searchPrefs.js'

function rpcParams({ filters, neighborhoodIds, area, exclude }) {
  const f = filtersForServer(filters)
  return {
    p_listing_type: f.listing_type === 'sale' ? 'sale' : 'rent',
    p_price_basis: f.price_basis === 'net' ? 'net' : 'gross',
    p_neighborhood_ids: (neighborhoodIds || []).length ? neighborhoodIds : null,
    p_area: area ? JSON.stringify(area) : null,
    p_price_min: f.price_min ?? null,
    p_price_max: f.price_max ?? null,
    p_beds_min: f.beds_min ?? null,
    p_baths_min: f.baths_min ?? null,
    p_sqft_min: f.sqft_min ?? null,
    p_amenities: f.amenities || null,
    p_pets: f.pets || null,
    p_exclude: (exclude || []).length ? exclude : null,
  }
}

// Filters the function has no parameter for (a bedroom top, a move-in
// date). They run in the database, on the function's result, so paging and
// the count stay true. Never do these in the browser: `.range()` offsets and
// the feed's hasMore assume the database did all the narrowing. And never
// add a p_ parameter the function does not have: the whole request fails.
// A Cuna with no date still shows.
// Every caller keeps NARROW_COLS in its select list: this project's
// PostgREST has refused an ORDER on an RPC column that was not selected, so
// a filter never names a column outside the select either.
const NARROW_COLS = ['bedrooms', 'available_date']
function narrow(query, filters) {
  const f = filtersForServer(filters)
  let q = query
  if (f.beds_max !== undefined) q = q.lte('bedrooms', f.beds_max)
  if (f.move_in) q = q.or(`available_date.is.null,available_date.lte.${f.move_in}`)
  return q
}

// One page of listings. Returns Supabase's { data, error }.
// PostgREST can only ORDER an RPC result by columns that are in the select
// list, so the sort column and id are added to a narrowed `columns`.
export async function searchListings({ filters, neighborhoodIds, area, sort, exclude, page = 0, pageSize = 10, columns = '*' }) {
  const s = SORTS.find(x => x.id === sort) || SORTS[0]
  const from = page * pageSize
  let select = columns
  if (columns !== '*') {
    const cols = columns.split(',').map(c => c.trim()).filter(Boolean)
    for (const c of [s.col, 'id', ...NARROW_COLS]) if (!cols.includes(c)) cols.push(c)
    select = cols.join(', ')
  }
  return narrow(supabase.rpc('search_listings', rpcParams({ filters, neighborhoodIds, area, exclude })), filters)
    .select(select)
    .order(s.col, { ascending: s.asc, nullsFirst: false })
    .order('id', { ascending: false })
    .range(from, from + pageSize - 1)
}

// Every matching listing's point, for the map pins, up to MAP_PIN_LIMIT.
// The map is a page, not the whole list: when it holds MAP_PIN_LIMIT pins
// the feed says so (mapPinNote) and never calls that number the total.
// No ORDER BY: pins have no order, and ordering an RPC by an unselected
// column fails.
export const MAP_PIN_LIMIT = 500

export async function searchListingPoints({ filters, neighborhoodIds, area, exclude, limit = MAP_PIN_LIMIT }) {
  return narrow(supabase.rpc('search_listings', rpcParams({ filters, neighborhoodIds, area, exclude })), filters)
    .select('id, lat, lng, price, bedrooms, available_date, address, neighborhood')
    .not('lat', 'is', null)
    .limit(limit)
}

// How many listings match, for "Show 42 Cunas" on the filter sheet and the
// heading over the results. Same RPC, the same parameters and the same
// narrow() as the list (pass the ids the list leaves out as `exclude`, so
// the number matches what the list can show). A POST, so a
// long id list or a drawn polygon never ends up in the address. Asks for one
// row and reads the total from the count. Returns { count, error }; count is
// null when it could not be read, so the caller shows the button without a
// number instead of a wrong one.
export async function countListings({ filters, neighborhoodIds, area, exclude } = {}) {
  try {
    const { count, error } = await narrow(supabase.rpc('search_listings', rpcParams({ filters, neighborhoodIds, area, exclude }), { count: 'exact' }), filters)
      .select('id, bedrooms, available_date')
      .limit(1)
    if (error) return { count: null, error }
    return { count: Number.isFinite(count) ? count : null, error: null }
  } catch (error) {
    return { count: null, error }
  }
}

// Last-used feed state, kept on renter_profiles.search_state.
export async function loadSearchState(userId) {
  const { data, error } = await supabase
    .from('renter_profiles')
    .select('search_state, budget_min, budget_max, bedrooms, sqft_min, neighborhoods')
    .eq('id', userId)
    .maybeSingle()
  if (error) return { state: null, prefs: null, error }
  return { state: data?.search_state || null, prefs: data || null, error: null }
}

export async function saveSearchState(userId, state) {
  return supabase
    .from('renter_profiles')
    .update({ search_state: state })
    .eq('id', userId)
}

// "Save this to your profile?" in Ask Cuna: the person's own tap, their own
// row, ONE column. It is the same row and column Browse writes just above,
// with one difference: it asks for the changed row back, so "no row was
// changed" is never mistaken for a save. The row is never created here.
// -> { error, noRow, replacedArea, state }
//    error: the read or the write failed, or the search held nothing to save
//    noRow: nothing failed and no row was changed (the profile is not set up)
//    state: what was written, on success only
export async function saveSearchPrefs(userId, search) {
  const fail = (error) => ({ error, noRow: false, replacedArea: false, state: null })
  if (!userId) return fail(new Error('Not signed in'))
  try {
    const old = await loadSearchState(userId)
    if (old.error) return fail(old.error)
    const { state, replacedArea } = mergeIntoState(old.state, search)
    if (!state) return fail(new Error('Nothing to save'))
    const { data, error } = await supabase
      .from('renter_profiles')
      .update({ search_state: state })
      .eq('id', userId)
      .select('id')
    if (error) return fail(error)
    if (!Array.isArray(data) || data.length === 0) return { error: null, noRow: true, replacedArea: false, state: null }
    return { error: null, noRow: false, replacedArea, state }
  } catch (error) {
    return fail(error)
  }
}
