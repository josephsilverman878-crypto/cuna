// Photos are made smaller in the browser before they are uploaded. A phone
// photo is 4000 pixels wide and several megabytes; a listing page never shows
// more than about 2000. Smaller files upload on a weak signal and load faster
// for every renter afterwards.
//
// The rules (the pure half is tested in tests/posting-photos.test.mjs):
//   - longest side at most MAX_SIDE; a smaller photo is never made bigger
//   - saved as JPEG; the picture is drawn the right way up (the browser reads
//     the camera's rotation), on white so a see-through PNG does not go black
//   - if the browser cannot open the file (some HEIC photos outside Safari),
//     or anything else goes wrong, the ORIGINAL file is used untouched
//   - if the result is not smaller than a JPEG, PNG or WebP that already
//     fits, the original is used
// Nothing here uploads anything; the page does that.

import { CARD_QUALITY, CARD_SIDE } from './photoSizes.js'

export const MAX_SIDE = 2000
export const JPEG_QUALITY = 0.82
const WEB_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// The size to draw at: scaled down so the longest side is `max`, never up.
export function fitWithin(width, height, max = MAX_SIDE) {
  const w = Math.max(1, Math.round(Number(width) || 0)), h = Math.max(1, Math.round(Number(height) || 0))
  const longest = Math.max(w, h)
  if (longest <= max) return { width: w, height: h, scaled: false }
  const k = max / longest
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)), scaled: true }
}

// "IMG_0042.HEIC" -> "IMG_0042.jpg"
export function jpegName(name) {
  const base = String(name || 'photo').replace(/\.[^./\\]*$/, '').trim() || 'photo'
  return `${base}.jpg`
}

// After encoding: use the new file, or keep the original?
//   original { type, size }, scaled (was it made smaller), newSize (bytes)
export function keepOriginal({ type, size }, scaled, newSize) {
  if (!newSize) return true
  // A file every browser can show, already small enough, and re-saving it
  // did not make it lighter: leave it alone.
  return !scaled && WEB_TYPES.includes(String(type || '').toLowerCase()) && newSize >= size
}

// The browser half, behind two small functions so the rules above can be
// tested without a browser.
//   open(file)  -> { width, height, source, close() }
//   draw(source, width, height, quality) -> Blob (JPEG) or null
async function openInBrowser(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close?.() }
    } catch { /* fall through to <img>, which opens a few formats createImageBitmap does not */ }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('cannot open image')); img.src = url })
    return { width: img.naturalWidth, height: img.naturalHeight, source: img, close: () => URL.revokeObjectURL(url) }
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
}

function drawInBrowser(source, width, height, quality) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
}

// file -> a smaller JPEG File, or the same file when it cannot or need not
// be made smaller. Never throws.
// onUnopened(file) is told when the browser could not open the picture at all
// (some HEIC, a damaged file): it is still added, and the page says so.
export async function resizePhoto(file, { max = MAX_SIDE, quality = JPEG_QUALITY, open = openInBrowser, draw = drawInBrowser, onUnopened } = {}) {
  let opened = null
  try {
    try { opened = await open(file) } catch { opened = null }
    if (!opened?.width || !opened?.height) { onUnopened?.(file); return file }
    const size = fitWithin(opened.width, opened.height, max)
    const blob = await draw(opened.source, size.width, size.height, quality)
    if (!blob || blob.type !== 'image/jpeg') return file
    if (keepOriginal(file, size.scaled, blob.size)) return file
    return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified || Date.now() })
  } catch {
    return file
  } finally {
    try { opened?.close?.() } catch { /* nothing to free */ }
  }
}

// The card-size copy of a photo that is about to be uploaded (see
// src/lib/photoSizes.js): a JPEG whose longest side is at most CARD_SIDE.
// Returns null, and the page uploads the photo alone under its old name, when
// a copy would not help or cannot be made:
//   - the photo already fits a card (nothing to shrink)
//   - the browser cannot open it (some HEIC outside Safari), or the drawing
//     failed
//   - the copy came out no lighter than the photo itself
// Never throws.
export async function cardCopy(file, { max = CARD_SIDE, quality = CARD_QUALITY, open = openInBrowser, draw = drawInBrowser } = {}) {
  let opened = null
  try {
    try { opened = await open(file) } catch { opened = null }
    if (!opened?.width || !opened?.height) return null
    const size = fitWithin(opened.width, opened.height, max)
    if (!size.scaled) return null
    const blob = await draw(opened.source, size.width, size.height, quality)
    if (!blob || blob.type !== 'image/jpeg' || !blob.size) return null
    if (file?.size && blob.size >= file.size) return null
    return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified || Date.now() })
  } catch {
    return null
  } finally {
    try { opened?.close?.() } catch { /* nothing to free */ }
  }
}

// Several files, one at a time (a phone runs out of memory doing ten at
// once). onProgress(done, total) is called before each one.
export async function resizePhotos(files, { onProgress, ...options } = {}) {
  const list = Array.from(files || [])
  const out = []
  for (let i = 0; i < list.length; i++) {
    onProgress?.(i, list.length)
    out.push(await resizePhoto(list[i], options))
  }
  return out
}

// What a poster picked or dropped, cut down to what can be added:
//   files      the pictures to add, at most `room` of them
//   notImages  how many were not pictures at all (a PDF dropped on the box)
//   extra      how many pictures did not fit
// A file with no type is kept when its name says it is a picture (some phones
// hand over HEIC that way).
const IMAGE_NAME = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i
export function pickImages(files, room) {
  const all = Array.from(files || [])
  const images = all.filter(f => (f?.type ? String(f.type).toLowerCase().startsWith('image/') : IMAGE_NAME.test(String(f?.name || ''))))
  const keep = images.slice(0, Math.max(0, room))
  return { files: keep, notImages: all.length - images.length, extra: images.length - keep.length }
}

// The plain sentences to show after adding: nothing is dropped without a word.
//   what: 'photos' or 'floor plans'; max: how many a listing holds
export function addNotes({ notImages = 0, extra = 0, added = 0, unopened = [], what = 'photos', max }) {
  const notes = []
  if (notImages > 0) notes.push(notImages === 1 ? 'One file was not a picture, so it was not added.' : `${notImages} files were not pictures, so they were not added.`)
  if (extra > 0) notes.push(added > 0
    ? `Only the first ${added} ${added === 1 ? 'was' : 'were'} added. A listing holds up to ${max} ${what}.`
    : `You can add up to ${max} ${what}.`)
  if (unopened.length > 0) {
    const names = unopened.slice(0, 2).map(f => f?.name || 'a file').join(' and ')
    notes.push(`We could not open ${names}${unopened.length > 2 ? ` and ${unopened.length - 2} more` : ''}. ${unopened.length === 1 ? 'It was added as it is. If it looks broken, remove it' : 'They were added as they are. If they look broken, remove them'} and use a JPG or PNG.`)
  }
  return notes
}

// The order photos are saved in when a listing already has some: the saved
// ones, then the new ones, unless the poster made a new photo the cover.
export function orderPhotos(saved, fresh, newFirst = false) {
  if (!newFirst || fresh.length === 0) return [...saved, ...fresh]
  return [fresh[0], ...saved, ...fresh.slice(1)]
}

// A copy of the list with item i moved to the front (the cover).
export function moveToFront(list, i) {
  if (i <= 0 || i >= list.length) return list
  return [list[i], ...list.slice(0, i), ...list.slice(i + 1)]
}
