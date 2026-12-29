// Found in review of the broker round: each test here is a real bug that was
// confirmed and fixed. No network, no browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { needsPhotosFirst, NEEDS_PHOTOS_MESSAGE } from '../src/lib/listingStatus.js'
import { addNotes, pickImages, resizePhoto, resizePhotos } from '../src/lib/photoResize.js'
import { boroughLabel, boroughOptions, duplicatePattern } from '../src/components/post/formHelpers.js'
import { clearLocalTraces } from '../src/lib/deleteAccount.js'
import { draftKey } from '../src/lib/listingDraft.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const before = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0, 'missing: ' + a); assert.ok(j >= 0, 'missing: ' + b); return i < j }

test('a listing with no photos cannot be made Active or In contract from anywhere', () => {
  for (const photos of [[], null, undefined, 'x']) {
    assert.equal(needsPhotosFirst({ photos }, 'active'), true)
    assert.equal(needsPhotosFirst({ photos }, 'in_contract'), true)
  }
  assert.equal(needsPhotosFirst({ photos: ['a.jpg'] }, 'active'), false)
  // Taking a listing down never needs photos.
  for (const s of ['off_market', 'rented', 'sold', 'delisted']) assert.equal(needsPhotosFirst({ photos: [] }, s), false, s)
  assert.ok(!/[!—]/.test(NEEDS_PHOTOS_MESSAGE))

  // The dashboard ("Relist" and the status menu both go through setStatus),
  // the Team page and Edit listing all ask before they write.
  const dash = read('src/pages/PosterDashboard.jsx')
  assert.ok(before(dash, 'if (needsPhotosFirst(listing, newStatus))', ".update({ status: newStatus })"), 'dashboard checks before the write')
  assert.match(dash, /\{needsPhotosFirst\(listing, 'active'\) \? \(\s*<Button [^\n]*navigate\(`\/edit-listing\/\$\{listing\.id\}`\)\}>\s*Add photos/, 'no Relist button on a listing with no photos')
  const team = read('src/pages/Team.jsx')
  assert.ok(before(team, 'if (needsPhotosFirst(listing, newStatus))', ".update({ status: newStatus })"), 'Team checks before the write')
  assert.match(read('src/lib/teams.js'), /status_changed_at, photos'/, 'Team rows carry photos, or every row would look empty')
  assert.match(read('src/pages/EditListing.jsx'), /if \(needsPhotosFirst\(\{ photos: new Array\(loaded\.current\.photoCount\) \}, newStatus\)\)/)
  // Nothing else in src/ writes a status the poster picked.
  // The dashboard reads its rows in pages (src/lib/bigReads.js), every column.
  assert.match(dash, /posterListings\(supabase, user\.id\)/, 'dashboard rows carry photos')
  assert.match(read('src/lib/bigReads.js'), /export function posterListings\(client, posterId, columns = '\*'\)/, 'dashboard rows carry photos')
})

test('the dashboard says what the database kept, not what was asked for', () => {
  const dash = read('src/pages/PosterDashboard.jsx')
  // A listing held for a check keeps its old status: no "Marked active" then.
  assert.ok(before(dash, 'if (data.status !== newStatus) { toast(REVIEW_MESSAGE', 'toast.success(`Marked ${statusLabel(data.status)'), 'the held case is told first')
  assert.doesNotMatch(dash, /Marked \$\{statusLabel\(newStatus\)/)
  // The row menu holds only status changes; Edit and Stats are buttons on the row.
  assert.doesNotMatch(dash, /label: 'Edit listing'|label: 'View listing'|'Show stats'/)
  // No tiles of zeros for an account with no listings.
  assert.match(dash, /\{listings\.length > 0 && \(\s*<ul className="pd-stats"/)
})

test('in a draft, only the four parts are left to do: the fair housing tick waits for posting', () => {
  const post = read('src/pages/PostListing.jsx')
  // The ticks under the parts are not on a draft's "Still to do" list...
  assert.match(post, /const ticks = gate \? \[\] : \[/)
  // ...and the draft's bar goes by the parts alone.
  assert.match(post, /const draftTodo = next\n/)
  assert.match(post, /const next = left\[0\]/)
  assert.match(post, /const left = parts\.filter\(part => todo\[part\.id\]\.length > 0\)/)
})

test('a status chosen on Edit listing is not overridden when photos are saved', () => {
  const edit = read('src/pages/EditListing.jsx')
  assert.match(edit, /const goLive = held && status === 'off_market' && allPhotos\.length > 0/)
  assert.match(edit, /\{held && status === 'off_market' && \(/)
})

test('a duplicate address is refused before anything is saved or uploaded', () => {
  assert.equal(duplicatePattern('  342  9th Street   #3 '), '342 9th Street #3')
  assert.equal(duplicatePattern('100% Main_St'), '100\\% Main\\_St', 'wildcards are taken literally')
  assert.equal(duplicatePattern('12 Main * St'), '', 'cannot be asked safely: left to the database')
  assert.equal(duplicatePattern(''), '')
  assert.equal(duplicatePattern(null), '')
  const post = read('src/pages/PostListing.jsx')
  assert.ok(before(post, ".in('status', ['active', 'in_contract']).ilike('address', twin)", '.insert({'), 'asked before the insert')
  assert.ok(before(post, "ilike('address', twin)", 'await uploadPhotos(listing.id)'), 'and before any upload')
  // The later refusal by the database is still handled.
  assert.match(post, /const duplicate = isDuplicateAddressError\(updateError\)/)
  assert.match(post, /Add the unit, then set it to Active/)
})

test('after a failure the saved listing is read back, and the message says what is really there', () => {
  const post = read('src/pages/PostListing.jsx')
  assert.match(post, /select\('status, photos'\)\.eq\('id', createdId\)/)
  assert.match(post, /row\?\.status === 'active' && hasPhotos/)
  assert.match(post, /const why = !row \? 'unknown' : hasPhotos \? 'status' : 'photos'/)
  for (const line of ['SAVED_NOT_LIVE', 'SAVED_UNCHECKED']) assert.match(post, new RegExp(`const ${line} = '[^'!—]+'`))
})

test('Post and Save wait while photos are still being made smaller', () => {
  // (A listing made from a lead also waits for its own tick: tests/claim-listing.test.mjs.)
  assert.match(read('src/pages/PostListing.jsx'), /disabled=\{!fhAck \|\| \(Boolean\(leadClaim\) && !claimAuth\) \|\| Boolean\(preparing\)\}/)
  assert.match(read('src/pages/EditListing.jsx'), /disabled=\{!fhAck \|\| Boolean\(preparing\)\}/)
})

test('nothing picked is dropped without a word', async () => {
  const f = (name, type) => ({ name, type })
  const files = [f('a.jpg', 'image/jpeg'), f('lease.pdf', 'application/pdf'), f('b.HEIC', ''), f('c.png', 'image/png'), f('notes.txt', '')]
  assert.deepEqual(pickImages(files, 10), { files: [files[0], files[2], files[3]], notImages: 2, extra: 0 })
  assert.deepEqual(pickImages(files, 2), { files: [files[0], files[2]], notImages: 2, extra: 1 })
  assert.deepEqual(pickImages(files, 0), { files: [], notImages: 2, extra: 3 })
  assert.deepEqual(pickImages(null, 3), { files: [], notImages: 0, extra: 0 })

  assert.deepEqual(addNotes({ added: 3, max: 10 }), [])
  assert.deepEqual(addNotes({ extra: 2, added: 10, max: 10 }), ['Only the first 10 were added. A Cuna holds up to 10 photos.'])
  assert.deepEqual(addNotes({ extra: 1, added: 1, max: 4, what: 'floor plans' }), ['Only the first 1 was added. A Cuna holds up to 4 floor plans.'])
  assert.deepEqual(addNotes({ extra: 3, added: 0, max: 10 }), ['You can add up to 10 photos.'])
  assert.deepEqual(addNotes({ notImages: 1, max: 10 }), ['One file was not a picture, so it was not added.'])
  assert.deepEqual(addNotes({ unopened: [f('IMG_2.HEIC')], max: 10 }), ['We could not open IMG_2.HEIC. It was added as it is. If it looks broken, remove it and use a JPG or PNG.'])
  assert.match(addNotes({ unopened: [f('a'), f('b'), f('c')], max: 10 })[0], /^We could not open a and b and 1 more\. They were added as they are\./)
  for (const n of addNotes({ notImages: 2, extra: 1, added: 2, unopened: [f('x')], max: 10 })) assert.ok(!/[!—]/.test(n), n)

  // The resize tells the page which files the browser could not open, and still hands them back.
  const heic = { name: 'IMG_2.HEIC', type: 'image/heic', size: 5000 }
  const seen = []
  const out = await resizePhotos([heic], { open: async () => { throw new Error('cannot decode') }, draw: async () => null, onUnopened: x => seen.push(x) })
  assert.deepEqual(out, [heic])
  assert.deepEqual(seen, [heic])
  const none = []
  await resizePhoto(heic, { open: async () => ({ width: 0, height: 0 }), draw: async () => null, onUnopened: x => none.push(x) })
  assert.equal(none.length, 1)

  for (const page of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    const src = read(page)
    assert.match(src, /pickImages\(files, MAX_PHOTOS/)
    assert.match(src, /addNotes\(\{ \.\.\.picked, added: newPhotos\.length, unopened, what: 'photos', max: MAX_PHOTOS \}\)/)
    assert.match(src, /onUnopened: f => unopened\.push\(f\)/)
  }
})

test('leaving Post listing asks only when something would be lost', () => {
  const post = read('src/pages/PostListing.jsx')
  // A restored draft that was not touched is already kept: no question.
  assert.match(post, /const baseline = useRef\(draft0 \|\| EMPTY_FORM\)/)
  assert.match(post, /isDirty\(form, baseline\.current\)/)
  assert.match(post, /baseline\.current = EMPTY_FORM/)
  // Storage blocked or full: the page stops promising a draft and asks before leaving.
  assert.match(post, /setDraftLost\(!kept && isDirty\(form, EMPTY_FORM\)\)/)
  assert.match(post, /This browser does not keep drafts\. Leave now and it is lost\./)
})

test('an old city that is not a borough says so in the list', () => {
  assert.equal(boroughLabel('Queens'), 'Queens')
  assert.equal(boroughLabel('The Bronx'), 'The Bronx')
  assert.equal(boroughLabel('Astoria'), 'Astoria (choose a borough)')
  assert.deepEqual(boroughOptions('Astoria').map(boroughLabel).slice(-1), ['Astoria (choose a borough)'])
  assert.match(read('src/components/post/ListingSections.jsx'), /<option key=\{b\} value=\{b\}>\{boroughLabel\(b\)\}<\/option>/)
})

test('deleting the account removes a kept listing draft too', () => {
  const data = new Map([[draftKey('u1'), '{}'], ['sb-abc-auth-token', 'x'], ['theme', 'dark']])
  const local = {
    get length() { return data.size }, key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => { data.delete(k) }, getItem: (k) => data.get(k) ?? null,
  }
  clearLocalTraces({ local, session: null })
  assert.deepEqual([...data.keys()], ['theme'])
})
