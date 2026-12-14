// "Similar homes" at the bottom of the listing page (/listing/:id).
//
// No new database work: it asks the same search the feed uses
// (searchListings in src/lib/search.js, the search_listings function), so it
// works signed out and only ever returns Active and In-contract homes.
//
// First try: the same kind of listing (rent or sale) in the same
// neighborhood, one bedroom either side, price within 20%.
// If that finds nothing it widens ONCE: same neighborhood, any bedrooms,
// price within 40%. A listing with no neighborhood on record has nothing to
// narrow by, so it makes one city-wide try with the first numbers.
//
// This file is pure (no Supabase import) so it loads in plain Node. The
// component hands in the search function:
//   import { searchListings } from '../../../lib/search'
//   const { rows, widened, error } = await loadSimilar(listing, searchListings)

export const SIMILAR_COUNT = 6
export const SIMILAR_PRICE_BAND = 0.2
export const SIMILAR_WIDE_PRICE_BAND = 0.4
export const SIMILAR_BEDS_BAND = 1
// The search has a bedroom minimum but no maximum, so a few more rows are
// read and the ones with too many bedrooms are dropped here.
const READ_ROWS = 18

function finite(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function priceRange(price, band) {
  const p = finite(price)
  if (p === null || p <= 0) return {}
  return { price_min: Math.round(p * (1 - band)), price_max: Math.round(p * (1 + band)) }
}

// The one or two searches to run, in order. Each is
// { filters, neighborhoodIds, bedsMax, widened }.
export function similarSteps(listing) {
  if (!listing?.id) return []
  const type = listing.listing_type === 'sale' ? 'sale' : 'rent'
  const beds = finite(listing.bedrooms)
  const hood = listing.neighborhood_id || null
  const narrow = {
    listing_type: type,
    price_basis: 'gross',
    ...priceRange(listing.price, SIMILAR_PRICE_BAND),
    ...(beds === null ? {} : { beds_min: Math.max(0, beds - SIMILAR_BEDS_BAND) }),
  }
  const bedsMax = beds === null ? null : beds + SIMILAR_BEDS_BAND
  if (!hood) return [{ filters: narrow, neighborhoodIds: [], bedsMax, widened: false }]
  return [
    { filters: narrow, neighborhoodIds: [hood], bedsMax, widened: false },
    {
      filters: { listing_type: type, price_basis: 'gross', ...priceRange(listing.price, SIMILAR_WIDE_PRICE_BAND) },
      neighborhoodIds: [hood], bedsMax: null, widened: true,
    },
  ]
}

// Keeps the rows that fit, never this listing itself, at most `count`.
export function pickSimilar(rows, listing, bedsMax = null, count = SIMILAR_COUNT) {
  const out = []
  for (const row of rows || []) {
    if (!row?.id || row.id === listing?.id) continue
    if (bedsMax !== null && finite(row.bedrooms) !== null && Number(row.bedrooms) > bedsMax) continue
    if (out.some(r => r.id === row.id)) continue
    out.push(row)
    if (out.length >= count) break
  }
  return out
}

// search: searchListings from src/lib/search.js (returns { data, error }).
// Returns { rows, widened, error }. An error is passed on so the page can
// offer "Try again"; nothing found is rows: [] with no error.
export async function loadSimilar(listing, search) {
  const steps = similarSteps(listing)
  let widened = false
  for (const step of steps) {
    widened = step.widened
    let result
    try {
      result = await search({
        filters: step.filters, neighborhoodIds: step.neighborhoodIds, exclude: [listing.id],
        sort: 'newest', page: 0, pageSize: READ_ROWS,
      })
    } catch (error) {
      return { rows: [], widened, error }
    }
    if (result?.error) return { rows: [], widened, error: result.error }
    const rows = pickSimilar(result?.data, listing, step.bedsMax)
    if (rows.length > 0) return { rows, widened, error: null }
  }
  return { rows: [], widened, error: null }
}
