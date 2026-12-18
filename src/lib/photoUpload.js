// Uploading a listing's photos and floor plans: the one place that writes to
// the listing-photos bucket (Post a listing and Edit a listing both call it).
//
// For a PHOTO it stores two files when it can (src/lib/photoSizes.js):
//   <user id>/<listing id>/<stamp>-<i>-card.jpg   the card-size copy, first
//   <user id>/<listing id>/<stamp>-<i>-full.<ext> the photo itself
// and returns the address of the photo itself, which is what the listing row
// keeps. The copy goes up FIRST: a "-full" name is a promise that its copy
// exists. When the copy cannot be made or its upload is refused, the photo
// goes up alone under the old name ("<stamp>-<i>.<ext>") and every card shows
// it as before. A FLOOR PLAN is never given a copy (it is only ever opened
// full size).
//
// Both files are in the poster's own folder, which is what the storage rules
// check (09-stage2a.sql), and "Delete my account" removes everything under
// that folder, the copy included (src/lib/deleteAccount.js, unchanged).
//
// The Supabase storage client is handed in, so tests can hand in a fake
// (tests/posting-card-photos.test.mjs).

import { cardCopy } from './photoResize.js'
import { PHOTO_CACHE_SECONDS, extensionOf, photoNames } from './photoSizes.js'

export const PHOTO_BUCKET = 'listing-photos'

//   items      [{ file }]  already made smaller by resizePhotos()
//   folder     '' for photos, 'floorplans/' for floor plans
//   withCards  true for photos
//   onProgress(i, total) before each one
// Returns the public addresses, in order. Throws the storage error when a
// photo itself cannot be uploaded (the page shows it), exactly as before.
export async function uploadListingImages({
  storage, userId, listingId, items, folder = '', withCards = false,
  makeCard = cardCopy, now = Date.now, onProgress,
}) {
  const list = Array.isArray(items) ? items : []
  const bucket = storage.from(PHOTO_BUCKET)
  const options = { cacheControl: PHOTO_CACHE_SECONDS, upsert: false }
  const urls = []
  for (let i = 0; i < list.length; i++) {
    onProgress?.(i, list.length)
    const { file } = list[i]
    const dir = `${userId}/${listingId}/${folder}`
    const stamp = now()
    const ext = extensionOf(file?.name)

    // The card-size copy, when one can be made and stored.
    let cardPath = null
    if (withCards) {
      let small = null
      try { small = await makeCard(file) } catch { small = null }
      if (small) {
        const path = dir + photoNames(stamp, i, ext, true).card
        try {
          const { error } = await bucket.upload(path, small, { ...options, contentType: 'image/jpeg' })
          if (!error) cardPath = path
        } catch { /* no copy: the photo goes up alone */ }
      }
    }

    const path = dir + photoNames(stamp, i, ext, Boolean(cardPath)).full
    let failure = null
    try {
      const { error } = await bucket.upload(path, file, options)
      failure = error || null
    } catch (err) { failure = err }
    if (failure) {
      // The photo did not go up, so its copy has nothing to belong to.
      // Best effort: it is in the poster's own folder either way.
      if (cardPath) { try { await bucket.remove([cardPath]) } catch { /* left for account deletion */ } }
      throw failure
    }
    urls.push(bucket.getPublicUrl(path).data.publicUrl)
  }
  return urls
}
