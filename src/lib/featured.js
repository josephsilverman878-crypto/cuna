// The read behind the front page's "Most desirable" row
// (src/components/landing/MostDesirable.jsx): Cuna's own active rentals,
// highest rent first. One anonymous read of columns the public pages already read
// (the same narrow row as fetchListingsIn in neighborhoodPage.js, plus the
// two the net effective line needs). When that read finds no rental, one
// more small read asks whether any home is active at all. No new SQL.
//
// The row is live data and there is never a stand-in home. fetchFeatured
// answers three ways, so the page never has to guess:
//   [home, ...]  homes to show
//   []           both reads worked and Cuna has no active home at all,
//                for rent or for sale
//   null         nothing to show, and no ground to say Cuna has no homes:
//                a read failed, the rentals found have no photo, or the
//                only active homes are for sale
// One case no read from the browser can tell apart: if the database hides
// listings from a signed-out visitor, both reads come back empty with no
// error and the answer is []. Check that a visitor can read `listings`
// before trusting an empty answer (see the grant check). The front page
// draws nothing for both [] and null.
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

// Never throws: a failed read is null (see the top of this file).
export async function fetchFeatured(client, max = FEATURED_MAX) {
  try {
    const { data, error } = await client.from('listings')
      .select(FEATURED_COLUMNS)
      .eq('status', 'active').eq('listing_type', 'rent')
      .order('price', { ascending: false }).limit(Math.max(max, FEATURED_READ))
    if (error) { console.error('Featured homes could not load:', error.code || error.message); return null }
    if (!Array.isArray(data)) return null
    if (data.length === 0) {
      // No rental. "Cuna is new" is true only if nothing is for sale either.
      const any = await client.from('listings').select('id').eq('status', 'active').limit(1)
      if (any.error) { console.error('Featured homes could not load:', any.error.code || any.error.message); return null }
      return Array.isArray(any.data) && any.data.length === 0 ? [] : null
    }
    const picked = pickFeatured(data, max)
    return picked.length > 0 ? picked : null
  } catch (err) {
    console.error('Featured homes could not load:', err?.message || err)
    return null
  }
}
