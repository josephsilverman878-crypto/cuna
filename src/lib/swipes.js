import { supabase } from './supabase'
import { readAll, readInChunks, whole } from './readAll.js'

// Every read and write to the `swipes` table goes through this file.
//
// UNIQUE(renter_id, listing_id) means one row per renter per listing. `liked` and
// `hidden` are independent flags, and each function here touches only its own.
// Leaving the other flag out of the upsert payload is what preserves it, so never
// "complete" a payload by adding the other flag. `direction` is dead: never read
// or write it.
//
// Every function returns Supabase's { data, error } unchanged. Callers own the
// error handling, toasts, and state updates.

// All of a renter's swipe rows: every one, however many. One request gives
// at most 1,000 rows and says nothing when it stops there, so this reads
// page after page (readAll). A renter past 1,000 saved and hidden homes
// would otherwise see hidden homes come back in Browse and saved hearts go
// empty. Pass `orderBy` to sort. listing_id is always the last sort key: it
// is unique per renter (UNIQUE(renter_id, listing_id), which is also the
// index this read uses), and pages need one fixed order.
// Returns { data, error } like the plain query did.
export async function getMySwipes(renterId, columns = '*', { orderBy, ascending = true } = {}) {
  // Past readAll's ceiling (20,000 rows for one renter) this answers an
  // error, not the first part of the list.
  const { data, error } = whole(await readAll((from, to) => {
    let query = supabase
      .from('swipes')
      .select(columns, { count: 'exact' })
      .eq('renter_id', renterId)
    if (orderBy) query = query.order(orderBy, { ascending })
    return query.order('listing_id', { ascending: true }).range(from, to)
  }), 'saved and hidden homes')
  return { data, error }
}

// The renter's row for one listing, or null data if there isn't one.
export async function getMySwipe(renterId, listingId) {
  return supabase
    .from('swipes')
    .select('id, liked')
    .eq('renter_id', renterId)
    .eq('listing_id', listingId)
    .maybeSingle()
}

// `hidden` is deliberately absent from the payload, so liking never disturbs a hide.
export async function setLiked(renterId, listingId, value) {
  return supabase
    .from('swipes')
    .upsert({
      renter_id: renterId,
      listing_id: listingId,
      liked: value,
    }, { onConflict: 'renter_id,listing_id' })
}

// `liked` is deliberately absent from the payload, so hiding never unsaves.
export async function setHidden(renterId, listingId, value) {
  return supabase
    .from('swipes')
    .upsert({
      renter_id: renterId,
      listing_id: listingId,
      hidden: value,
    }, { onConflict: 'renter_id,listing_id' })
}

// Deletes the row outright, which clears both flags.
export async function removeSwipe(renterId, listingId) {
  return supabase
    .from('swipes')
    .delete()
    .eq('renter_id', renterId)
    .eq('listing_id', listingId)
}

const SAVE_COUNT_CHUNK = 500

// The ONE place poster-side swipe access happens. Posters see aggregate
// interest only, never who saved: listing_save_counts() (46-wave4-broker-
// tools.sql) is SECURITY DEFINER, counts liked rows for the calling poster's
// own listings and returns [{ listing_id, saves }]. The two poster SELECT
// policies on swipes are gone, so a direct row read returns nothing here.
export async function getSaveCounts(listingIds) {
  if (!listingIds?.length) {
    const { data, error } = whole(await readAll((from, to) => supabase
      .rpc('listing_save_counts', { p_listing_ids: null }, { count: 'exact' })
      .order('listing_id', { ascending: true }).range(from, to)), 'save counts')
    return { data, error }
  }
  // One row comes back per listing, so a long id list is asked in parts: an
  // answer past 1,000 rows would be cut without a word.
  return readInChunks(listingIds, part => supabase.rpc('listing_save_counts', { p_listing_ids: part }), { chunk: SAVE_COUNT_CHUNK })
}
