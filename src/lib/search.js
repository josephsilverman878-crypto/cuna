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
// sortOptions) and the search-in-the-address helpers (SEARCH_PARAMS,
// hasSearchParams, searchFromParams, searchToParams, browsePath) live in
// ./searchFilters.js and are re-exported here.
export * from './searchFilters.js'
import { SORTS, filtersForServer } from './searchFilters.js'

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

// One page of listings. Returns Supabase's { data, error }.
// PostgREST can only ORDER an RPC result by columns that are in the select
// list, so the sort column and id are added to a narrowed `columns`.
export async function searchListings({ filters, neighborhoodIds, area, sort, exclude, page = 0, pageSize = 10, columns = '*' }) {
  const s = SORTS.find(x => x.id === sort) || SORTS[0]
  const from = page * pageSize
  let select = columns
  if (columns !== '*') {
    const cols = columns.split(',').map(c => c.trim()).filter(Boolean)
    for (const c of [s.col, 'id']) if (!cols.includes(c)) cols.push(c)
    select = cols.join(', ')
  }
  return supabase
    .rpc('search_listings', rpcParams({ filters, neighborhoodIds, area, exclude }))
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
  return supabase
    .rpc('search_listings', rpcParams({ filters, neighborhoodIds, area, exclude }))
    .select('id, lat, lng, price, bedrooms, address, neighborhood')
    .not('lat', 'is', null)
    .limit(limit)
}

// How many listings match, for "Show 42 homes" on the filter sheet. Same RPC
// and the same parameters as the list (pass the feed's frozen hiddenIds as
// `exclude`, so the number matches what the list can show). A POST, so a
// long id list or a drawn polygon never ends up in the address. Asks for one
// row and reads the total from the count. Returns { count, error }; count is
// null when it could not be read, so the caller shows the button without a
// number instead of a wrong one.
export async function countListings({ filters, neighborhoodIds, area, exclude } = {}) {
  try {
    const { count, error } = await supabase
      .rpc('search_listings', rpcParams({ filters, neighborhoodIds, area, exclude }), { count: 'exact' })
      .select('id')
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
