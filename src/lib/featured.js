// The front page's "On Cuna now" row: Cuna's own active rentals, highest
// rent first. One anonymous read of columns the public pages already read
// (the same narrow row as fetchListingsIn in neighborhoodPage.js, plus the
// two the net effective line needs). No new SQL.
//
// The row is live data and there is never a stand-in: no rows, an error or
// a read still under way all mean the section draws nothing at all.
// Takes the Supabase client as an argument, so it runs under plain Node.

export const FEATURED_MAX = 6
export const FEATURED_COLUMNS = 'id, address, price, listing_type, property_type, bedrooms, bathrooms, sqft, status, photos, neighborhood, months_free, lease_term_months, city, created_at'

// How many rows are read, so that homes without photos can be passed over
// and six still remain.
export const FEATURED_READ = 24

// Pure: whatever came back, keep only active rentals with a rent and at
// least one photo, highest rent first, six at most. Sales never fill this
// row, and a home with no pictures never leads the front page.
const hasPhoto = (l) => Array.isArray(l.photos) && l.photos.some(p => typeof p === 'string' ? p.trim() : p && typeof p === 'object')
export function pickFeatured(rows, max = FEATURED_MAX) {
  if (!Array.isArray(rows)) return []
  return rows
    .filter(l => l && l.id && l.status === 'active' && l.listing_type === 'rent' && Number(l.price) > 0 && hasPhoto(l))
    .sort((a, b) => Number(b.price) - Number(a.price))
    .slice(0, max)
}

// Never throws: a failed read is an empty row, and the page shows nothing.
export async function fetchFeatured(client, max = FEATURED_MAX) {
  try {
    const { data, error } = await client.from('listings')
      .select(FEATURED_COLUMNS)
      .eq('status', 'active').eq('listing_type', 'rent')
      .order('price', { ascending: false }).limit(Math.max(max, FEATURED_READ))
    if (error) { console.error('Featured homes could not load:', error.code || error.message); return [] }
    return pickFeatured(data, max)
  } catch (err) {
    console.error('Featured homes could not load:', err?.message || err)
    return []
  }
}
