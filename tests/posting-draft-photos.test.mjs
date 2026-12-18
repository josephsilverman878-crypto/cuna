// The photos of a half-finished listing are kept on the device with the
// typed draft (src/lib/listingDraftPhotos.js), and the dashboard can tell
// that a draft exists (draftSummary). No browser, no network: the store is a
// Map, and the page is read as text.
//   npm run test:posting
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  PHOTO_DRAFT_MAX_FILES, PHOTO_DRAFT_PREFIX, clearAllPhotoDrafts, clearPhotoDraft, loadPhotoDraft, photoDraftKey, prunePhotoDrafts,
  savePhotoDraft, browserPhotoStore,
} from '../src/lib/listingDraftPhotos.js'
import { DRAFT_MAX_AGE_DAYS, DRAFT_PREFIX, draftKey, draftSummary } from '../src/lib/listingDraft.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const DAY = 86400000

function fakeStore(broken = false) {
  const map = new Map()
  const guard = () => { if (broken) throw new Error('blocked') }
  return {
    map,
    get: async (k) => { guard(); return map.get(k) },
    set: async (k, v) => { guard(); map.set(k, v) },
    del: async (k) => { guard(); map.delete(k) },
    keys: async () => { guard(); return [...map.keys()] },
  }
}
const pic = (name, type = 'image/jpeg') => new File(['x'.repeat(10)], name, { type })

test('pictures come back for the same person, in the same order', async () => {
  const s = fakeStore()
  assert.equal(await savePhotoDraft(s, 'user-1', { photos: [pic('a.jpg'), pic('b.jpg'), pic('c.jpg')], plans: [pic('plan.png', 'image/png')] }), true)
  const back = await loadPhotoDraft(s, 'user-1')
  assert.deepEqual(back.photos.map(f => f.name), ['a.jpg', 'b.jpg', 'c.jpg'], 'the first photo is still the cover')
  assert.deepEqual(back.plans.map(f => [f.name, f.type]), [['plan.png', 'image/png']])
  assert.ok(back.photos.every(f => f instanceof File && f.size === 10))
  assert.equal(photoDraftKey('user-1'), PHOTO_DRAFT_PREFIX + 'user-1')
})

test('they belong to one person, and only picture files are kept', async () => {
  const s = fakeStore()
  await savePhotoDraft(s, 'user-1', { photos: [pic('a.jpg'), pic('notes.txt', 'text/plain'), null, 'blob:1', { name: 'x', type: 'image/png' }, new File([], 'empty.jpg', { type: 'image/jpeg' })] })
  assert.deepEqual((await loadPhotoDraft(s, 'user-1')).photos.map(f => f.name), ['a.jpg'])
  assert.equal(await loadPhotoDraft(s, 'user-2'), null)
  assert.equal(await loadPhotoDraft(s, ''), null)
  assert.equal(await savePhotoDraft(s, undefined, { photos: [pic('a.jpg')] }), false, 'nothing is kept for nobody')
  assert.equal(s.map.size, 1)
  // No more than the cap, however many are handed in.
  await savePhotoDraft(s, 'user-1', { photos: Array.from({ length: PHOTO_DRAFT_MAX_FILES + 5 }, (_, i) => pic(i + '.jpg')) })
  assert.equal((await loadPhotoDraft(s, 'user-1')).photos.length, PHOTO_DRAFT_MAX_FILES)
})

test('removing every picture removes the entry, and so do Start over and sign-out', async () => {
  const s = fakeStore()
  await savePhotoDraft(s, 'user-1', { photos: [pic('a.jpg')] })
  assert.equal(await savePhotoDraft(s, 'user-1', { photos: [], plans: [] }), true)
  assert.equal(s.map.size, 0)
  await savePhotoDraft(s, 'user-1', { photos: [pic('a.jpg')] })
  await savePhotoDraft(s, 'user-2', { plans: [pic('p.png', 'image/png')] })
  s.map.set('something-else', 1)
  await clearPhotoDraft(s, 'user-1')
  assert.equal(await loadPhotoDraft(s, 'user-1'), null)
  assert.ok(await loadPhotoDraft(s, 'user-2'))
  await clearAllPhotoDrafts(s)
  assert.deepEqual([...s.map.keys()], ['something-else'], 'only its own entries go')
})

test('kept as long as the typed draft, then removed, whoever it belonged to', async () => {
  const s = fakeStore()
  const t0 = Date.parse('2026-12-17T15:00:00Z')
  await savePhotoDraft(s, 'user-1', { photos: [pic('a.jpg')] }, t0)
  await savePhotoDraft(s, 'gone-user', { photos: [pic('b.jpg')] }, t0 - 5 * DAY)
  assert.ok(await loadPhotoDraft(s, 'user-1', t0 + (DRAFT_MAX_AGE_DAYS - 1) * DAY))
  await prunePhotoDrafts(s, t0 + (DRAFT_MAX_AGE_DAYS - 1) * DAY)
  assert.deepEqual([...s.map.keys()], [photoDraftKey('user-1')], 'the older one went, the newer one stayed')
  assert.equal(await loadPhotoDraft(s, 'user-1', t0 + (DRAFT_MAX_AGE_DAYS + 1) * DAY), null)
  assert.equal(s.map.size, 0, 'an old entry is removed when it is read')
  s.map.set(photoDraftKey('odd'), { photos: 'nonsense' })
  await prunePhotoDrafts(s, t0)
  assert.equal(s.map.size, 0, 'an entry with no time is removed')
})

test('blocked storage never throws: the form works without kept pictures', async () => {
  const s = fakeStore(true)
  assert.equal(await savePhotoDraft(s, 'u', { photos: [pic('a.jpg')] }), false)
  assert.equal(await loadPhotoDraft(s, 'u'), null)
  await assert.doesNotReject(clearPhotoDraft(s, 'u'))
  await assert.doesNotReject(clearAllPhotoDrafts(s))
  await assert.doesNotReject(prunePhotoDrafts(s))
  assert.equal(await savePhotoDraft(null, 'u', { photos: [pic('a.jpg')] }), false)
  assert.equal(await loadPhotoDraft(null, 'u'), null)
  assert.equal(browserPhotoStore(), null, 'no window, no store')
})

test('the pictures stay on the device: the module has no network and no database', () => {
  const lib = read('src/lib/listingDraftPhotos.js').replace(/^\s*\/\/.*$/gm, '')
  assert.ok(!/fetch\(|supabase|XMLHttpRequest|sendBeacon|localStorage/.test(lib))
  assert.match(lib, /idb\.open\(DB_NAME, 1\)/)
})

test('the dashboard can tell a draft exists without the form', () => {
  const map = new Map()
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
  const t0 = Date.parse('2026-12-17T15:00:00Z')
  assert.equal(draftSummary(storage, 'user-1', t0), null)
  map.set(draftKey('user-1'), JSON.stringify({ savedAt: t0, form: { address: '  31-10 23rd Ave #2 ', price: '3200' } }))
  assert.deepEqual(draftSummary(storage, 'user-1', t0 + DAY), { address: '31-10 23rd Ave #2', savedAt: t0 })
  assert.equal(draftSummary(storage, 'user-2', t0), null, 'one person\'s draft is nobody else\'s')
  assert.equal(draftSummary(storage, 'user-1', t0 + (DRAFT_MAX_AGE_DAYS + 1) * DAY), null, 'too old')
  assert.equal(map.size, 1, 'it reads, it never removes')
  map.set(draftKey('user-3'), JSON.stringify({ savedAt: t0, form: { price: '3200' } }))
  assert.deepEqual(draftSummary(storage, 'user-3', t0), { address: '', savedAt: t0 }, 'a draft with no address yet')
  map.set(draftKey('user-4'), 'not json')
  assert.equal(draftSummary(storage, 'user-4', t0), null)
  assert.equal(draftSummary(null, 'user-1', t0), null)
  assert.equal(draftSummary({ getItem() { throw new Error('blocked') } }, 'user-1', t0), null)
  assert.ok(draftKey('x').startsWith(DRAFT_PREFIX))
})

test('Post listing keeps, restores and clears the pictures in step with the typed draft', () => {
  const post = read('src/pages/PostListing.jsx')
  // Read first, save after: a save before the read would wipe what was kept.
  assert.match(post, /if \(!photoStore \|\| !photosRead \|\| draftDone\.current\) return/)
  assert.match(post, /const kept = await loadPhotoDraft\(photoStore, user\?\.id\)/)
  // One save at a time, in order.
  assert.match(post, /photoSaves\.current = photoSaves\.current\s*\.then\(\(\) => \(draftDone\.current \? true : savePhotoDraft\(photoStore, user\?\.id, files\)\)\)/)
  // Cleared with the typed draft: once the row exists (before the upload), and on Start over.
  const insertAt = post.indexOf('createdId = listing.id')
  const clearAt = post.indexOf('clearPhotoDraft(photoStore, user.id)')
  const uploadAt = post.indexOf('await uploadPhotos(listing.id)')
  assert.ok(insertAt > 0 && clearAt > insertAt && uploadAt > clearAt)
  assert.match(post, /clearDraft\(browserStorage\(\), user\?\.id\)\n\s*clearPhotoDraft\(photoStore, user\?\.id\)/)
  assert.match(read('src/context/AuthContext.jsx'), /clearAllPhotoDrafts\(browserPhotoStore\(\)\)/, 'sign-out clears kept pictures')
  // The page only promises what the browser is doing.
  assert.match(post, /photosLost \? 'This is what you typed last time\. Photos are not kept, so add them again\.' : 'This is what you had last time\. Any photos you added are here too\.'/)
  assert.match(post, /photosTouched \|\| \(photosLost && pictureCount > 0\)/, 'an untouched restored draft is already kept: no question on leaving')
  // The pictures are uploaded by the one upload the page always had, which
  // now lives in src/lib/photoUpload.js (it also stores the card-size copy).
  assert.equal((post.match(/\.upload\(/g) || []).length, 0)
  assert.equal((post.match(/uploadListingImages\(\{/g) || []).length, 1)
})
