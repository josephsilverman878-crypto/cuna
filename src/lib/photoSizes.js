// Two sizes of one listing photo, and which one to ask for.
//
// A card is about 400 pixels wide; the stored photo is up to 2000. Since this
// file, a new upload stores a second, card-size copy next to the large one
// (src/lib/photoUpload.js), and cards, thumbnails and the inbox ask for that.
//
// The name says whether a copy exists, so nothing is ever guessed:
//
//   <user id>/<listing id>/1766000000000-0-full.jpg   the large photo
//   <user id>/<listing id>/1766000000000-0-card.jpg   its card-size copy
//
// Only the large photo's address is saved on the listing (listings.photos),
// exactly as before. A photo saved before this change is named
// "1766000000000-0.jpg" with no "-full", so it has no copy and is asked for
// as it is: no request is made for a file that is not there. A link from a
// bulk upload (another site's address) is never rewritten either.
//
// Both files sit in the poster's own folder, so the existing storage rules
// cover them (09-stage2a.sql upload, 58-delete-account.sql removal) and
// "Delete my account" finds the copy without being told about it.
//
// Pure: no browser, no network. Tested in tests/posting-card-photos.test.mjs.

export const CARD_SIDE = 800
export const CARD_QUALITY = 0.8
// Stored photos never change once uploaded (every name carries the time it
// was made, and uploads never overwrite), so a browser may keep one a year.
export const PHOTO_CACHE_SECONDS = '31536000'

export const FULL_MARK = '-full'
export const CARD_MARK = '-card'
// The public address of a file in the listing-photos bucket, on any host.
const BUCKET_PATH = '/storage/v1/object/public/listing-photos/'
// "...-full.jpg" at the very end of the path: the mark and a short extension.
const FULL_FILE = /-full\.([a-z0-9]{1,5})$/i

// "IMG_0042.HEIC" -> "heic". A name with no dot, or an odd one, is "jpg" (the
// browser has already turned almost every photo into a JPEG by now).
export function extensionOf(name) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(name || '').trim())
  return m ? m[1].toLowerCase() : 'jpg'
}

// The file names for one upload.
//   withCard false -> { full: "<stamp>-<i>.<ext>", card: null }   (the old name)
//   withCard true  -> { full: "<stamp>-<i>-full.<ext>", card: "<stamp>-<i>-card.jpg" }
export function photoNames(stamp, i, ext, withCard) {
  const base = `${stamp}-${i}`
  const e = extensionOf('x.' + ext)
  if (!withCard) return { full: `${base}.${e}`, card: null }
  return { full: `${base}${FULL_MARK}.${e}`, card: `${base}${CARD_MARK}.jpg` }
}

// Splits an address into the part before "?" or "#" and the rest.
function split(url) {
  const s = typeof url === 'string' ? url.trim() : ''
  const cut = s.search(/[?#]/)
  return cut === -1 ? [s, ''] : [s.slice(0, cut), s.slice(cut)]
}

// Does this photo have a card-size copy? Only a file in Cuna's own photo
// bucket whose name ends in "-full.<ext>".
export function hasCardCopy(url) {
  const [path] = split(url)
  return path.includes(BUCKET_PATH) && FULL_FILE.test(path)
}

// The address to ask for on a card: the copy when there is one, otherwise
// the same address back, untouched.
export function cardUrl(url) {
  if (!hasCardCopy(url)) return typeof url === 'string' ? url : ''
  const [path, rest] = split(url)
  return path.replace(FULL_FILE, `${CARD_MARK}.jpg`) + rest
}

// What an <img> on a card should do with one photo:
//   src       ask for this first
//   fallback  if that fails, ask for this instead (null: there is nothing
//             else to try, show the quiet "Photo unavailable" tile)
// The copy can be missing even when the name promises it (a removed file, a
// storage hiccup), so the large photo is always the second try.
export function cardSources(url) {
  const original = typeof url === 'string' ? url.trim() : ''
  const small = cardUrl(original)
  return small && small !== original ? { src: small, fallback: original } : { src: original, fallback: null }
}
